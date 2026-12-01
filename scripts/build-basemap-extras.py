"""Province borders + labels (34 units since 1/7/2025) and Hoàng Sa / Trường Sa shapes, from OSM.

Run after scripts/build-basemap.py (it reads <out_dir>/vietnam-land.geojson). OSM data © OpenStreetMap contributors, ODbL.

usage: python -I scripts/build-basemap-extras.py <osm_dir> public/data
  provinces.json  Overpass: area(3600049915)->.vn;rel(area.vn)["boundary"="administrative"]["admin_level"="4"];out geom;
  islands.json    Overpass: natural=coastline|reef|shoal|beach ways + reef/shoal relations in the two archipelagos, out geom;
"""
import json
import re
import sys
from pathlib import Path

import shapely
from shapely.geometry import LineString, MultiPolygon, Polygon, mapping, shape
from shapely.ops import linemerge, polygonize, polylabel, unary_union

OSM = Path(sys.argv[1])
OUT = Path(sys.argv[2])


def load(name):
    d = json.loads((OSM / name).read_text(encoding="utf-8"))
    if "remark" in d:
        raise SystemExit(f"{name}: incomplete: {d['remark']}")
    return d["elements"]


def polys(g):
    if g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    return [p for part in getattr(g, "geoms", []) for p in polys(part)]


def relation_area(rel):
    rings = {"outer": [], "inner": []}
    for m in rel["members"]:
        if m["type"] == "way" and m.get("role", "outer") in ("outer", "inner", "") and "geometry" in m:
            rings[m.get("role") or "outer"].append(LineString([(p["lon"], p["lat"]) for p in m["geometry"]]))
    outer = unary_union(list(polygonize(unary_union(rings["outer"])))) if rings["outer"] else Polygon()
    inner = unary_union(list(polygonize(unary_union(rings["inner"])))) if rings["inner"] else Polygon()
    return outer.difference(inner).buffer(0)


def rounded(g, nd):
    return mapping(shapely.set_precision(g, 10 ** -nd, mode="pointwise"))


def short_name(name):
    return re.sub(r"^(Tỉnh|Thành phố)\s+", "", name).strip()


def provinces(vn_land):
    inside = vn_land.buffer(-0.004)
    features, borders = [], []
    for rel in load("provinces.json"):
        if rel["type"] != "relation":
            continue
        area = relation_area(rel)
        name = rel["tags"].get("name:vi") or rel["tags"].get("name", "")
        land = area.intersection(vn_land)
        if land.is_empty:
            print("no land:", name)
            continue
        biggest = max(polys(land), key=lambda p: p.area)
        label = polylabel(biggest, tolerance=0.005)
        features.append({"type": "Feature", "properties": {"kind": "label", "name": short_name(name)},
                         "geometry": rounded(label, 3)})
        borders.append(area.boundary)
    lines = linemerge(unary_union(borders).intersection(inside))
    lines = lines.simplify(0.0015)
    print("provinces", len(features), "border pts", shapely.get_num_coordinates(lines))
    features.insert(0, {"type": "Feature", "properties": {"kind": "border"}, "geometry": rounded(lines, 4)})
    return features


FOREIGN_COAST_GAP = 0.54  # degrees ≈ 60 km


def keep_offshore(geom, near_foreign):
    """Drops the parts of `geom` that touch the zone near foreign land; returns (kept, dropped count)."""
    parts = polys(geom)
    kept = [p for p in parts if not p.intersects(near_foreign)]
    return unary_union(kept), len(parts) - len(kept)


def islands():
    land, reefs = [], []
    for e in load("islands.json"):
        tag = e.get("tags", {}).get("natural")
        if e["type"] == "way" and "geometry" in e:
            pts = [(p["lon"], p["lat"]) for p in e["geometry"]]
            if len(pts) < 4 or pts[0] != pts[-1]:
                continue
            g = Polygon(pts).buffer(0)
            (land if tag == "coastline" else reefs).append(g)
        elif e["type"] == "relation":
            reefs.append(relation_area(e))
    land_u = unary_union(land)
    reef_u = unary_union(reefs).difference(land_u)
    print("islands", len(land), "reefs", len(reefs))
    # The download boxes reach the Sabah (Malaysia) and Balabac / Palawan (Philippines) coasts: their coastal
    # islands and reefs (0–27 km offshore) must not be drawn as part of Trường Sa. Every Trường Sa feature lies
    # more than 75 km from foreign land (the nearest, Bãi Trăng Khuyết, ~110 km), so a 60 km cut separates them.
    foreign = [f for f in json.loads((OUT / "neighbors.geojson").read_text(encoding="utf-8"))["features"]
               if f["properties"].get("kind") == "land"]
    near_foreign = unary_union([shape(f["geometry"]) for f in foreign]).buffer(FOREIGN_COAST_GAP)
    land_u, dropped_land = keep_offshore(land_u, near_foreign)
    reef_u, dropped_reef = keep_offshore(reef_u, near_foreign)
    print("dropped near foreign coasts: islands", dropped_land, "reefs", dropped_reef)
    return [
        {"type": "Feature", "properties": {"kind": "reef"}, "geometry": rounded(reef_u.simplify(0.0002), 4)},
        {"type": "Feature", "properties": {"kind": "island"}, "geometry": rounded(land_u.simplify(0.0001), 5)},
    ]


def write(name, features):
    text = json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":"), ensure_ascii=False)
    (OUT / name).write_text(text, encoding="utf-8")
    print(f"{name}: {len(text.encode()) / 1024:.0f} KB")


vn = unary_union([shape(f["geometry"]) for f in json.loads((OUT / "vietnam-land.geojson").read_text(encoding="utf-8"))["features"]])
write("provinces.geojson", provinces(vn))
write("archipelagos.geojson", islands())
