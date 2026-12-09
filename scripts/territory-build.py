# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2,<3", "shapely==2.2.0"]
# ///
"""Build the atlas's regional territory layer from Cliopatria and Natural Earth."""

import argparse
import json
import re
import unicodedata
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from shapely import coverage_is_valid, coverage_simplify, make_valid, set_precision, union_all
from shapely.geometry import Point, Polygon, box, shape

ROOT = Path(__file__).resolve().parents[1]
FOCUS = box(65, 23, 83, 39)
FRAME = box(48, 12, 101, 49)
DATA_YEAR = 2024
ONGOING = 9999

# The western and eastern groups describe map placement and color families.
# They do not describe ethnicity, alignment, or descent.
GROUPS = {
    "western": (
        "Median Kingdom", "Achaemenid Empire", "Janapada of Gandhāra", "Janapada of Kamboja",
        "Macedonian Empire", "Seleucid Empire", "Greco-Bactrian Kingdom", "Indo-Greeks",
        "Indo-Scythians", "Indo-Parthians", "Parthian Empire", "Kushan Empire", "Eastern Kushans",
        "Western Kushans", "Sasanian Empire", "Indo-Sasanian Empire", "Kidarites", "Hephthalites",
        "Turk Shahis", "Rashidun Caliphate", "Umayyad Caliphate", "Abbasid Caliphate",
        "Sind-Habbari Dynasty", "Saffarid Dynasty", "Samanid Empire", "Ghaznavid Empire",
        "Great Seljuk Empire", "Ghurid Dynasty", "Khwarezmid Empire", "Khwarezmid Dynasty",
        "Ilkhanate", "Kartids", "Sind-Samma Dynasty", "Timurid Empire", "Safavid Dynasty",
        "Hotaki Dynasty", "Afsharid Iran", "Durrani Empire", "Durrani Dynasty", "Talpur Dynasty",
        "Emirate of Afghanistan", "Kingdom of Afghanistan", "Republic of Afghanistan", "Afghanistan",
    ),
    "eastern": (
        "Janapada of Avanti", "Janapada of Kuru", "Janapada of Kosala", "Janapada of Matsya",
        "Janapada of Surasena", "Janapada of Pañcāla", "Janapada of Vatsa", "Nanda Empire",
        "Magadha - Haryanka Dynasty", "Magadha - Shaishunaga Dynasty", "Maurya Empire",
        "Shunga Empire", "Satavahana Dynasty", "Western Satraps", "Yaudheya Republic",
        "Gupta Empire", "Maitraka Dynasty", "Maukhari Dynasty", "Harsha's Empire", "Pala Empire",
        "Gurjara-Pratihara Dynasty", "Kannauj-Varman Dynasty", "Chaulukya Dynasty",
        "Chandela Kingdom", "Paramara Dynasty", "Chauhan Dynasty", "Gahadavala Dynasty",
        "Mamluk Dynasty", "Khalji Dynasty", "Tughlaq Dynasty", "Sayyid Dynasty", "Lodi Dynasty",
        "Jaunpur Sultanate", "Mughal Empire", "Sur Empire", "Nawab of Awadh", "Maratha Empire",
    ),
    "context": (
        "Karkota Dynasty", "Kashmir", "Utpala Dynasty", "Lohara Dynasty", "Kashmiri Sultanate",
        "Kashmir and Jammu", "Yuezhi", "Western Göktürks", "Tang Dynasty",
        "Tibetan Empire", "Tibetans", "Tibet", "Kingdom of Khotan",
        "Kara-Khanids", "Kara-Khitans", "Mongol Empire", "Yuan Dynasty", "Chagatai Khanate",
        "Moghulistan", "Kapisa", "Khanate of Bukhara", "Eastern Moghulistan", "Western Moghulistan",
        "Gorkha Kingdom", "Dzungar Khanate", "Qing Dynasty", "Kingdom of Nepal", "Nepal",
        "Russian Empire", "Union of Soviet Socialist Republics", "Republic of China",
    ),
    "sikh": ("Sikhs", "Sikh Confederacy", "Sikh Empire"),
    "colonial": ("British East India Company", "British Raj"),
    "modern": (
        "Republic of India", "Islamic Republic of Pakistan", "People's Republic of China",
        "Republic of Tajikistan", "Kyrgyzstan", "Republic of Uzbekistan", "Turkmenistan",
    ),
}

NAMES = {
    "Janapada of Gandhāra": "Gandhara", "Janapada of Kamboja": "Kamboja",
    "Janapada of Kuru": "Kuru", "Janapada of Matsya": "Matsya", "Janapada of Pañcāla": "Panchala",
    "Janapada of Avanti": "Avanti", "Janapada of Kosala": "Kosala",
    "Janapada of Surasena": "Surasena", "Janapada of Vatsa": "Vatsa",
    "Khwarezmid Dynasty": "Khwarazmian dynasty", "Khwarezmid Empire": "Khwarazmian Empire",
    "Mamluk Dynasty": "Delhi Sultanate · Mamluks", "Khalji Dynasty": "Delhi Sultanate · Khaljis",
    "Tughlaq Dynasty": "Delhi Sultanate · Tughlaqs", "Sayyid Dynasty": "Delhi Sultanate · Sayyids",
    "Lodi Dynasty": "Delhi Sultanate · Lodis", "Sind-Habbari Dynasty": "Habbarid Sindh",
    "Sind-Samma Dynasty": "Samma Sindh", "Kashmir and Jammu": "Jammu and Kashmir princely state",
    "Sikhs": "Khalsa under Banda Singh Bahadur", "Talpur Dynasty": "Talpur Sindh",
    "Islamic Republic of Pakistan": "Pakistan", "Republic of India": "India",
    "People's Republic of China": "China", "Republic of Tajikistan": "Tajikistan",
    "Republic of Uzbekistan": "Uzbekistan",
}

ADMIN1 = {
    "PAK-1113": ("punjab-pakistan", "Punjab · Pakistan", 1970, [72.80, 30.90]),
    "IND-3249": ("punjab-india", "Punjab · India", 1966, [75.36, 30.90]),
    "PAK-1114": ("sindh", "Sindh", 1970, [68.90, 26.10]),
    "PAK-1108": ("balochistan", "Balochistan", 1970, [65.60, 28.50]),
    "IND-3250": ("rajasthan", "Rajasthan", 1956, [73.80, 26.60]),
    "IND-2430": ("haryana", "Haryana", 1966, [76.26, 29.44]),
    "IND-2429": ("himachal-pradesh", "Himachal Pradesh", 1966, [77.40, 32.05]),
    "IND-2427": ("chandigarh", "Chandigarh", 1966, [76.79, 30.73]),
    "IND-3254": ("uttarakhand", "Uttarakhand", 2007, [79.13, 30.19]),
    "IND-3253": ("uttar-pradesh", "Uttar Pradesh", 2000, [80.30, 27.55]),
    "IND-2428": ("delhi", "Delhi", 1956, [77.22, 28.67]),
}

GROUP_BY_NAME = {name: group for group, names in GROUPS.items() for name in names}
MODERN_DISPLAY = {"Afghanistan", "Nepal", *GROUPS["modern"]}

# Manually read intersections of the printed meridians and parallels on each
# public-domain plate. The source PNG/JPG dimensions are listed in the credits.
GAZETTEER_CONTROLS = {
    1765: [
        (198, 236, 68, 36), (162, 568, 68, 32), (124, 895, 68, 28), (88, 1238, 68, 24),
        (471, 253, 72, 36), (443, 585, 72, 32), (417, 917, 72, 28), (392, 1252, 72, 24),
        (744, 262, 76, 36), (730, 597, 76, 32), (711, 931, 76, 28), (694, 1264, 76, 24),
        (1003, 932, 80, 28), (997, 1265, 80, 24),
    ],
    1909: [
        (103, 50, 70, 34), (94, 279, 70, 32), (87, 506, 70, 30), (80, 736, 70, 28),
        (677, 54, 76, 34), (873, 278, 78, 32), (880, 735, 78, 28), (483, 513, 74, 30),
    ],
}

# Approximate hand traces of the existing boundaries on the two paper maps.
# The modern atlas does not embed the images or their annotation labels.
GAZETTEER_TRACES = {
    1765: {
        "sikh-confederacy": [
            [(648, 557), (628, 562), (602, 573), (586, 587), (577, 600), (574, 625),
             (584, 642), (605, 653), (631, 656), (652, 662), (656, 689), (658, 715),
             (670, 732), (694, 749), (721, 751), (743, 741), (753, 724), (760, 702),
             (759, 674), (756, 650), (746, 630), (732, 612), (711, 597), (690, 585),
             (665, 568)],
        ],
        "bahawalpur": [
            [(282, 871), (342, 831), (400, 803), (449, 775), (493, 736), (537, 721),
             (569, 706), (585, 687), (607, 683), (655, 660), (654, 691), (656, 719),
             (629, 735), (599, 754), (573, 777), (536, 815), (490, 853), (441, 896),
             (425, 922), (395, 916), (368, 920), (337, 929), (318, 918), (303, 897)],
        ],
    },
    1909: {
        "punjab-province": [
            [(33, 689), (52, 668), (38, 650), (40, 620), (53, 588), (47, 569), (62, 542),
             (76, 532), (74, 507), (91, 473), (97, 443), (107, 429), (96, 421), (111, 404),
             (126, 370), (159, 369), (165, 394), (178, 367), (190, 335), (195, 296),
             (205, 258), (218, 228), (211, 204), (215, 175), (229, 169), (254, 173), (273, 159),
             (280, 133), (290, 118), (299, 92), (313, 81), (326, 62), (349, 55), (377, 57),
             (394, 66), (417, 66), (436, 49), (448, 78), (451, 108), (456, 138), (464, 167),
             (481, 190), (503, 204), (529, 218), (548, 224), (555, 245), (590, 255), (621, 252),
             (655, 234), (671, 205), (664, 184), (700, 174), (727, 151), (754, 150), (776, 162),
             (781, 179), (805, 180), (839, 186), (859, 207), (879, 211), (907, 202), (912, 225),
             (896, 239), (918, 252), (919, 272), (944, 283), (962, 294), (959, 325), (968, 351),
             (974, 379), (950, 380), (925, 371), (908, 378), (883, 385), (863, 407), (857, 432),
             (844, 454), (832, 461), (825, 487), (806, 508), (787, 536), (789, 568), (786, 590),
             (804, 613), (816, 632), (817, 659), (829, 681), (827, 711), (838, 733), (839, 761),
             (850, 785), (820, 785), (797, 777), (771, 775), (750, 761), (721, 749), (707, 762),
             (685, 760), (670, 743), (662, 721), (659, 691), (647, 671), (648, 644), (635, 624),
             (609, 614), (588, 596), (553, 579), (540, 561), (544, 542), (527, 536), (526, 521),
             (500, 519), (475, 513), (474, 489), (439, 493), (418, 504), (391, 509), (363, 524),
             (339, 535), (316, 541), (290, 554), (265, 564), (238, 572), (204, 576), (172, 592),
             (140, 603), (112, 620), (83, 647), (68, 677)],
        ],
        "bahawalpur": [
            [(55, 707), (76, 679), (97, 648), (119, 622), (156, 600), (191, 583), (232, 573),
             (271, 567), (298, 550), (333, 539), (367, 521), (404, 511), (442, 496), (435, 520),
             (410, 538), (407, 561), (392, 582), (377, 608), (363, 630), (331, 649), (306, 668),
             (304, 683), (286, 704), (277, 725), (268, 749), (222, 756), (202, 764), (164, 773),
             (145, 762), (138, 738), (118, 738), (105, 731), (84, 739), (70, 725)],
        ],
        "patiala-state": [
            [(554, 432), (587, 444), (605, 434), (629, 446), (652, 452), (667, 460), (687, 450),
             (707, 457), (724, 447), (739, 461), (733, 480), (710, 499), (702, 516), (679, 528),
             (652, 540), (627, 553), (604, 552), (600, 533), (574, 534), (554, 512), (560, 489),
             (551, 463)],
        ],
        "jind-state": [
            [(659, 671), (683, 663), (701, 676), (705, 692), (728, 696), (720, 719), (698, 728),
             (684, 717), (670, 725), (668, 704)],
        ],
        "kapurthala-state": [
            [(586, 364), (600, 355), (617, 333), (633, 319), (643, 320), (637, 337), (625, 350),
             (607, 362), (599, 375), (590, 377)],
        ],
        "hill-states": [
            [(698, 177), (721, 166), (736, 151), (752, 153), (772, 169), (778, 188), (769, 207),
             (746, 223), (717, 224), (692, 214), (681, 198)],
            [(740, 335), (759, 318), (775, 293), (793, 306), (817, 327), (842, 314), (864, 323),
             (904, 300), (925, 302), (948, 318), (965, 350), (975, 380), (935, 376), (904, 376),
             (874, 395), (851, 422), (858, 448), (842, 459), (830, 477), (810, 460), (787, 461),
             (759, 441), (739, 413), (743, 388), (726, 363)],
        ],
    },
}


def polygon_parts(geometry):
    if geometry.is_empty:
        return
    if geometry.geom_type == "Polygon":
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from polygon_parts(part)


def points(ring, precision):
    return [[round(x, precision), round(y, precision)] for x, y in ring.coords]


def polygons_and_label(geometry, tolerance, min_area, precision=3, *, snap=False):
    simplified = geometry.simplify(tolerance, preserve_topology=True) if tolerance else geometry
    if snap:
        simplified = set_precision(simplified, 10 ** -precision)
    parts = sorted(
        (part for part in polygon_parts(simplified) if part.area > min_area),
        key=lambda part: -part.area,
    )
    if not parts:
        return [], None
    polygons = [
        [points(part.exterior, precision), *[points(ring, precision) for ring in part.interiors]]
        for part in parts
    ]
    # Favor the territory inside the regional camera if the polity also extends far beyond it.
    focal = sorted(polygon_parts(geometry.intersection(FOCUS)), key=lambda part: -part.area)
    label = (focal[0] if focal else parts[0]).representative_point()
    return polygons, [round(label.x, 3), round(label.y, 3)]


def slug(name):
    value = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", value).strip("-")


def strip_disputed(geometry, disputed):
    return geometry.difference(disputed) if geometry.intersects(disputed) else geometry


def historical_features(source, disputed, displayed_dispute):
    features = []
    with ZipFile(source) as archive, archive.open("cliopatria.geojson") as content:
        records = json.load(content)["features"]

    for record in records:
        metadata = record["properties"]
        source_name = metadata["Name"]
        group = GROUP_BY_NAME.get(source_name)
        if not group or metadata["Type"] != "POLITY" or not record["geometry"]:
            continue
        geometry = shape(record["geometry"])
        if not geometry.intersects(FOCUS):
            continue
        geometry = make_valid(geometry).intersection(FRAME)
        start, end = metadata["FromYear"], metadata["ToYear"]
        # End the colonial layer at the end of 1946 because the annual 1947 atlas
        # frame is centered on the post-Partition settlement.
        if source_name in ("British Raj", "Kashmir and Jammu"):
            end = min(end, 1946)
        if source_name == "Ghaznavid Empire":
            end = min(end, 1185)
        if source_name == "Lodi Dynasty":
            end = min(end, 1525)
        if source_name == "Talpur Dynasty":
            end = min(end, 1842)
            geometry = geometry.intersection(box(65.5, 22, 71.7, 29.2))
        if end < start:
            continue
        if start >= 1947:
            geometry = strip_disputed(geometry, disputed)
            group = "modern"
        if end == DATA_YEAR and source_name in MODERN_DISPLAY:
            end = ONGOING

        # Keep historical source edges. Precision snapping avoids invalid rings
        # when nearby vertices round to the same exported coordinate.
        historical = start < 1947
        polygons, label = polygons_and_label(
            geometry, tolerance=0 if historical else 0.06, min_area=0.024, snap=historical,
        )
        if start >= 1947 and polygons:
            outline = shape({"type": "MultiPolygon", "coordinates": polygons})
            if outline.intersects(displayed_dispute):
                # Reapply the displayed mask after simplification. Keep intersection vertices
                # at higher precision to avoid putting sovereign fills back inside the mask.
                outline = make_valid(outline).difference(displayed_dispute)
                polygons, clipped_label = polygons_and_label(outline, tolerance=0, min_area=0.024, precision=6)
                if not outline.covers(Point(label)):
                    label = clipped_label
        if polygons:
            name = NAMES.get(source_name, source_name)
            features.append([slug(name), name, group, start, end, label, polygons])

    return sorted(features, key=lambda item: (item[3], item[0], item[4]))


def modern_features(source, disputed, reference):
    with source.open(encoding="utf-8") as content:
        records = json.load(content)["features"]

    features = []
    admin_geometry = {}
    for record in records:
        code = record["properties"]["adm1_code"]
        if code not in ADMIN1 and code not in {"PAK-1123", "PAK-1112"}:
            continue
        admin_geometry[code] = strip_disputed(make_valid(shape(record["geometry"])), disputed)

    # Simplify shared edges once across both countries and the neutral dispute area.
    # Snap first so the precision used in the exported coordinates preserves those joins.
    coverage = [set_precision(geometry, 0.001) for geometry in (*admin_geometry.values(), disputed)]
    if not coverage_is_valid(coverage):
        raise ValueError("Natural Earth regions and the Kashmir mask must share matching edges")
    *regions, dispute_region = coverage_simplify(coverage, tolerance=0.01)
    boundaries = dict(zip(admin_geometry, regions, strict=True))
    dispute_polygons, _ = polygons_and_label(dispute_region, tolerance=0, min_area=0.025)
    displayed_dispute = shape({"type": "MultiPolygon", "coordinates": dispute_polygons})

    for code, (id_, name, year, label) in ADMIN1.items():
        polygons, _ = polygons_and_label(boundaries[code], tolerance=0, min_area=0.005)
        if id_ == "uttarakhand":
            # The atlas uses calendar years for the 2000 creation and 2007 rename.
            features.append(["uttaranchal", "Uttaranchal", 2000, 2006, label, polygons])
        features.append([id_, name, year, ONGOING, label, polygons])

    frontier = boundaries["PAK-1123"]
    tribal_areas = boundaries["PAK-1112"]
    for id_, name, start, end, geometry, label in (
        ("north-west-frontier-modern", "North-West Frontier Province", 1970, 2009, frontier, [71.45, 34.5]),
        ("khyber-pakhtunkhwa", "Khyber Pakhtunkhwa", 2010, 2017, frontier, [71.45, 34.5]),
        ("fata", "Federally Administered Tribal Areas", 1970, 2017, tribal_areas, [70.20, 33.40]),
        ("khyber-pakhtunkhwa", "Khyber Pakhtunkhwa", 2018, ONGOING, frontier.union(tribal_areas), [71.45, 34.5]),
    ):
        polygons, interior_label = polygons_and_label(geometry, tolerance=0, min_area=0.005)
        if not geometry.covers(Point(label)):
            label = interior_label
        features.append([id_, name, start, end, label, polygons])

    bahawalpur = next(polygons for year, id_, _, polygons in reference if year == 1909 and id_ == "bahawalpur")
    bahawalpur_shape = make_valid(shape({"type": "MultiPolygon", "coordinates": bahawalpur}))
    # The archival trace crosses generalized edges away from their shared vertices.
    west_punjab = set_precision(boundaries["PAK-1113"], 0).difference(bahawalpur_shape)
    polygons, _ = polygons_and_label(west_punjab, tolerance=0, min_area=0.005, precision=6)
    features.append(["west-punjab", "West Punjab", 1947, 1954, [73.13, 31.05], polygons])
    features.append(["kashmir-disputed", "Kashmir · disputed", 1947, ONGOING, [75.18, 34.55], dispute_polygons])
    return sorted(features), displayed_dispute


def kashmir_disputed(admin1, source):
    with source.open(encoding="utf-8") as content:
        border_areas = json.load(content)["features"]
    with admin1.open(encoding="utf-8") as content:
        subdivisions = json.load(content)["features"]

    # The Natural Earth claims layer supplies Chinese-administered disputed
    # areas, while Admin 1 supplies Indian- and Pakistani-administered areas.
    # Dissolving these footprints removes competing sovereignty fills.
    shapes = [
        make_valid(shape(record["geometry"]))
        for record in subdivisions
        if record["properties"]["adm1_code"] in {"IND-20012", "IND-2431", "PAK-1111", "PAK-1109"}
    ]
    for record in border_areas:
        name = record["properties"]["BRK_NAME"]
        if name in {"Aksai Chin", "Siachen Glacier", "Shaksam Valley"}:
            shapes.append(make_valid(shape(record["geometry"])))
    return union_all(shapes)


def pixel_terms(x, y):
    x, y = x / 1000, y / 1000
    return [1, x, y, x * x, x * y, y * y]


def reference_features():
    features = []
    for year, traces in GAZETTEER_TRACES.items():
        controls = GAZETTEER_CONTROLS[year]
        matrix = np.asarray([pixel_terms(x, y) for x, y, _, _ in controls])
        coordinates = np.asarray([(lon, lat) for _, _, lon, lat in controls])
        transform, _, _, _ = np.linalg.lstsq(matrix, coordinates, rcond=None)
        georeferenced = {
            id_: union_all([make_valid(Polygon(np.asarray([pixel_terms(x, y) for x, y in ring]) @ transform)) for ring in shapes])
            for id_, shapes in traces.items()
        }
        if year == 1909:
            province = georeferenced["punjab-province"]
            princely = union_all([geometry for id_, geometry in georeferenced.items() if id_ != "punjab-province"])
            georeferenced["punjab-province"] = province.difference(princely)
        for id_, geometry in georeferenced.items():
            polygons, label = polygons_and_label(geometry, tolerance=0.018, min_area=0.004)
            if polygons:
                features.append([year, id_, label, polygons])
    return features


def write_module(output, historical, modern, reference):
    with output.open("w", encoding="utf-8") as target:
        target.write("// Generated by scripts/territory-build.py. See assets/territory-sources.md.\n")
        for name, features in (
            ("historicalTerritoryGeometry", historical), ("modernTerritoryGeometry", modern),
            ("referenceTerritoryGeometry", reference),
        ):
            target.write(f"export const {name} = [\n")
            for feature in features:
                target.write(f"  {json.dumps(feature, separators=(',', ':'), ensure_ascii=False)},\n")
            target.write("];\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cliopatria", required=True, type=Path)
    parser.add_argument("--admin1", required=True, type=Path)
    parser.add_argument("--disputed", required=True, type=Path)
    args = parser.parse_args()
    disputed = kashmir_disputed(args.admin1, args.disputed)
    if disputed.is_empty:
        raise ValueError("Could not reconstruct the disputed Kashmir mask")
    reference = reference_features()
    modern, displayed_dispute = modern_features(args.admin1, disputed, reference)
    historical = historical_features(args.cliopatria, disputed, displayed_dispute)
    write_module(ROOT / "assets/territory-geometry.mjs", historical, modern, reference)
    print(f"Wrote {len(historical)} historical slices, {len(modern)} modern regions and {len(reference)} gazetteer traces")


if __name__ == "__main__":
    main()
