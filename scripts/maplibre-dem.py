"""Pack the atlas ETOPO elevation cache as a local Terrarium texture."""

import argparse
from pathlib import Path
from runpy import run_path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    builder = run_path(str(ROOT / "scripts/globe-build.py"))
    width, height = 2600, 1600
    grid = builder["elevation_grid"](args.sources, builder["ELEVATION_BOUNDS"], (width, height))
    columns, rows = np.arange(width) + .5, np.arange(height) + .5
    edge = np.minimum(np.minimum(rows, height - rows)[:, None], np.minimum(columns, width - columns)) / 100
    blend = np.clip(edge / builder["ELEVATION_FEATHER"], 0, 1)
    heights = np.rint(np.maximum(0, grid) * blend**2 * (3 - 2 * blend)).astype(np.uint16) + 32768
    rgb = np.stack((heights >> 8, heights & 255, np.zeros_like(heights)), axis=-1).astype(np.uint8)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgb).save(args.output, optimize=True)


if __name__ == "__main__":
    main()
