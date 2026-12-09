# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "pillow==13.0.0", "shapely==2.2.0"]
# ///
"""Build the globe's Natural Earth textures and ETOPO regional relief."""

import argparse
import json
from math import cos, radians, sin
from pathlib import Path
from shutil import copyfileobj
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageDraw
from shapely import make_valid
from shapely.geometry import box, shape

ASSETS = Path(__file__).resolve().parents[1] / "assets"
VECTORS = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson"
RELIEF = "SR_HR"
ETOPO_ROOT = "https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/15s_surface_elev_gtif"
# This footprint covers the plains, Indus approaches and western Himalaya.
# Keep the full regional texture extent unchanged for globe.mjs.
ELEVATION_BOUNDS = (62, 24, 88, 40)
ELEVATION_FEATHER = 2
ELEVATION_TILES = {
    (west, north): f"ETOPO_2022_v1_15s_N{north:02}E{west:03}_surface.tif"
    for north in (30, 45)
    for west in (60, 75)
}
TEXTURES = (
    ("globe-relief", (-180, -90, 180, 90), (4096, 2048)),
    # These bounds match the regional texture in src/globe.mjs.
    ("globe-detail", (59, 21, 93, 42), (3400, 2100)),
)
SOURCES = {
    f"{RELIEF}.zip": f"https://naciscdn.org/naturalearth/10m/raster/{RELIEF}.zip",
    **{f"ne_10m_{layer}.geojson": f"{VECTORS}/ne_10m_{layer}.geojson" for layer in ("land", "lakes")},
    **{tile: f"{ETOPO_ROOT}/{tile}" for tile in ELEVATION_TILES.values()},
}


def polygon_parts(geometry):
    if geometry.is_empty:
        return
    if geometry.geom_type == "Polygon":
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from polygon_parts(part)


def land_mask(source, bounds, size):
    west, south, east, north = bounds
    region = box(*bounds)
    width, height = (dimension * 2 for dimension in size)
    mask = Image.new("L", (width, height))
    draw = ImageDraw.Draw(mask)

    def pixels(ring):
        return [((lon - west) * width / (east - west) - .5,
                 (north - lat) * height / (north - south) - .5)
                for lon, lat in ring.coords]

    for layer, fill in (("land", 255), ("lakes", 0)):
        path = source / f"ne_10m_{layer}.geojson"
        features = json.loads(path.read_text(encoding="utf-8"))["features"]
        polygons = []
        for feature in features:
            if layer == "lakes" and feature["properties"].get("featurecla") == "Reservoir":
                continue
            geometry = shape(feature["geometry"])
            if geometry.intersects(region):
                polygons.extend(polygon_parts(make_valid(geometry).intersection(region)))
        for polygon in sorted(polygons, key=lambda item: item.area, reverse=True):
            draw.polygon(pixels(polygon.exterior), fill=fill)
            for hole in polygon.interiors:
                draw.polygon(pixels(hole), fill=255 - fill)
    return mask.resize(size, Image.Resampling.LANCZOS)


def shaded_relief(image, world_file, bounds, size):
    west, south, east, north = bounds
    dx, rotate_y, rotate_x, dy, x, y = world_file
    if rotate_x or rotate_y or dx <= 0 or dy >= 0:
        raise ValueError("The relief raster must have an unrotated, north-up grid")
    # The world file gives the centre of the first pixel. Resampling from its
    # edges keeps both textures aligned to the coast mask and the globe's UVs.
    x_edge = x - dx / 2
    y_edge = y - dy / 2
    left, right = ((lon - x_edge) / dx for lon in (west, east))
    top, bottom = ((lat - y_edge) / dy for lat in (north, south))
    tolerance = 1e-4  # Allow for rounding in the published world file.
    if not (-tolerance <= left < right <= image.width + tolerance
            and -tolerance <= top < bottom <= image.height + tolerance):
        raise ValueError("The relief raster does not cover the requested geographic extent")
    window = (max(0, left), max(0, top), min(image.width, right), min(image.height, bottom))
    return image.resize(size, Image.Resampling.BICUBIC, box=window)


def elevation_grid(source, bounds, size):
    """Resample geographic 15 arc-second GeoTIFF windows to a continuous grid."""
    west, south, east, north = bounds
    width, height = size
    x_scale = width / (east - west)
    y_scale = height / (north - south)
    grid = np.full((height, width), np.nan, dtype=np.float32)
    for (tile_west, tile_north), filename in ELEVATION_TILES.items():
        left = max(west, tile_west)
        right = min(east, tile_west + 15)
        top = min(north, tile_north)
        bottom = max(south, tile_north - 15)
        if left >= right or bottom >= top:
            continue
        with Image.open(source / filename) as tile:
            scale = tile.tag_v2.get(33550, ())
            tiepoint = tile.tag_v2.get(33922, ())
            if (tile.size != (3600, 3600) or tile.mode != "F"
                    or len(scale) < 2 or not np.allclose(scale[:2], (1 / 240, 1 / 240))
                    or tuple(tiepoint[:5]) != (0, 0, 0, tile_west, tile_north)):
                raise ValueError(f"Unexpected ETOPO grid in {filename}")
            window = (
                (left - tile_west) * 240,
                (tile_north - top) * 240,
                (right - tile_west) * 240,
                (tile_north - bottom) * 240,
            )
            x0, x1 = (round((lon - west) * x_scale) for lon in (left, right))
            y0, y1 = (round((north - lat) * y_scale) for lat in (top, bottom))
            grid[y0:y1, x0:x1] = np.asarray(
                tile.resize((x1 - x0, y1 - y0), Image.Resampling.BICUBIC, box=window)
            )
    if not np.all(np.isfinite(grid)) or grid.min() < -12000:
        raise ValueError("ETOPO tiles did not provide complete elevations")
    return grid


def elevation_shade(elevations, bounds):
    """Shade slopes with a northwest key light and soft cross-light."""
    west, south, east, north = bounds
    height, width = elevations.shape
    dx, dy = (east - west) / width, (north - south) / height
    latitudes = north - (np.arange(height) + .5) * dy
    # Longitude has less ground distance per degree this far from the equator.
    south_slope, east_slope = np.gradient(elevations)
    east_normal = -1.65 * east_slope / (111195 * dx * np.cos(np.deg2rad(latitudes[:, None])))
    north_normal = 1.65 * south_slope / (111195 * dy)
    magnitude = np.sqrt(1 + east_normal**2 + north_normal**2)
    illumination = np.zeros_like(elevations)
    for bearing, altitude, weight in ((315, 36, .65), (280, 58, .20), (35, 42, .15)):
        bearing, altitude = radians(bearing), radians(altitude)
        light = (
            east_normal * (sin(bearing) * cos(altitude))
            + north_normal * (cos(bearing) * cos(altitude))
            + sin(altitude)
        ) / magnitude
        illumination += weight * (np.maximum(light, 0) - sin(altitude))

    # Match the neighbouring Natural Earth plains while increasing contrast
    # on ridges and adding a small elevation cue on the high plateaux.
    elevation_tone = 7 * np.clip(elevations / 5000, 0, 1)
    return np.clip(207 + 154 * illumination + elevation_tone, 0, 255)


def regional_relief(gray, source, bounds):
    west, south, east, north = bounds
    detail_west, detail_south, detail_east, detail_north = ELEVATION_BOUNDS
    dx = (east - west) / gray.width
    dy = (north - south) / gray.height
    x0, x1 = (round((lon - west) / dx) for lon in (detail_west, detail_east))
    y0, y1 = (round((north - lat) / dy) for lat in (detail_north, detail_south))
    size = (x1 - x0, y1 - y0)
    elevations = elevation_grid(source, ELEVATION_BOUNDS, size)
    terrain = elevation_shade(elevations, ELEVATION_BOUNDS)
    x = np.arange(size[0]) + .5
    y = np.arange(size[1]) + .5
    edge_x = np.minimum(x, size[0] - x) * dx
    edge_y = np.minimum(y, size[1] - y) * dy
    blend = np.clip(np.minimum(edge_y[:, None], edge_x) / ELEVATION_FEATHER, 0, 1)
    blend = blend * blend * (3 - 2 * blend)
    natural = np.asarray(gray.crop((x0, y0, x1, y1)))
    merged = np.rint(natural + .90 * blend * (terrain - natural)).astype(np.uint8)
    gray.paste(Image.fromarray(merged), (x0, y0))
    return gray


def build(source, temporary, output):
    output.mkdir(parents=True, exist_ok=True)
    with ZipFile(source / f"{RELIEF}.zip") as archive:
        world_file = list(map(float, archive.read(f"{RELIEF}.tfw").split()))
        raster = archive.extract(f"{RELIEF}.tif", temporary)

    # The 21600 × 10800 relief supplies the world image and a shared base for
    # the regional image. Both levels use the same coast and lake outlines.
    Image.MAX_IMAGE_PIXELS = 21600 * 10800
    with Image.open(raster) as image:
        for name, bounds, size in TEXTURES:
            alpha = land_mask(source, bounds, size)
            gray = shaded_relief(image, world_file, bounds, size)
            if name == "globe-detail":
                gray = regional_relief(gray, source, bounds)
            texture = Image.merge("RGBA", (gray, gray, gray, alpha))
            texture.save(output / f"{name}.webp", quality=87, method=6)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", type=Path, help="Use cached Natural Earth source files in this directory")
    parser.add_argument("--output", type=Path, default=ASSETS, help="Texture output directory")
    args = parser.parse_args()
    with TemporaryDirectory() as folder:
        temporary = Path(folder)
        source = args.sources or temporary
        if not args.sources:
            for filename, url in SOURCES.items():
                with urlopen(url, timeout=90) as response, (source / filename).open("wb") as destination:
                    copyfileobj(response, destination)
        build(source, temporary, args.output)
