"""Build the LV95 map asset from swisstopo and GLAMOS source files."""

import argparse
import json
import sqlite3
from pathlib import Path

import shapefile
from shapely import force_2d, from_wkb


GLACIER_IDS = {"B36-26", "B52-29", "B52-24", "B82-14", "B45-04"}


def outline(path):
    with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True) as db:
        crs, = db.execute(
            "SELECT srs_id FROM gpkg_contents WHERE table_name = 'tlm_landesgebiet'"
        ).fetchone()
        blob, = db.execute("SELECT geom FROM tlm_landesgebiet WHERE icc = 'CH'").fetchone()
    if crs != 2056 or blob[:2] != b"GP":
        raise ValueError("Expected an LV95 GeoPackage")
    envelope_size = (0, 32, 48, 48, 64)[(blob[3] >> 1) & 7]
    original = force_2d(from_wkb(blob[8 + envelope_size:]))
    simplified = original.simplify(500, preserve_topology=True)
    if not simplified.is_valid or abs(simplified.area / original.area - 1) > 0.005:
        raise ValueError("Simplification changed the boundary beyond tolerance")
    return original, simplified


def locations(path):
    projection = path.with_suffix(".prj").read_text()
    if "CH1903+_LV95" not in projection:
        raise ValueError("Expected GLAMOS locations in LV95")
    with shapefile.Reader(str(path), encoding="utf-8") as shapes:
        matches = [
            (row.record["sgi-id"], row.shape.points[0])
            for row in shapes.iterShapeRecords()
            if row.record["sgi-id"] in GLACIER_IDS
        ]
    if len(matches) != len(GLACIER_IDS) or {key for key, _ in matches} != GLACIER_IDS:
        raise ValueError("Each selected GLAMOS ID must have one inventory location")
    return dict(sorted(matches))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("boundary", type=Path)
    parser.add_argument("inventory", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    original, simplified = outline(args.boundary)
    parts = simplified.geoms if simplified.geom_type == "MultiPolygon" else [simplified]
    polygons = [
        [[[round(e), round(n)] for e, n in ring.coords] for ring in [part.exterior, *part.interiors]]
        for part in parts
    ]
    result = {"epsg": 2056, "polygons": polygons, "locations": locations(args.inventory)}
    args.output.write_text(json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(polygons)} polygons, {len(result['locations'])} glacier locations, "
          f"{100 * (simplified.area / original.area - 1):+.3f}% area change")


if __name__ == "__main__":
    main()
