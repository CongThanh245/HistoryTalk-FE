"""Rebuild public/data/{vietnam-land,vietnam-land-detail,neighbors}.geojson (see src/components/historical-map/basemap.ts).

Sources, put in <osm_dir>:
  vn_rel.json  Overpass: [out:json];relation(49915);out geom;                       (Việt Nam boundary)
  c*.json      Overpass: [out:json];way["natural"="coastline"](S,W,N,E);out geom;   tiles covering DETAIL below
  ne/land/ne_10m_land.shp, ne/countries/ne_10m_admin_0_countries.shp                 (naturalearthdata.com, 10m)
OSM data © OpenStreetMap contributors, ODbL — keep the attribution on the map.

usage: pip install shapely pyshp && python -I scripts/build-basemap.py <osm_dir> public/data
"""
import json
import sys
from pathlib import Path

import shapefile  # pyshp
import shapely
from shapely.geometry import LineString, MultiPolygon, Polygon, box, mapping, shape
from shapely.ops import linemerge, polygonize, unary_union

OSM = Path(sys.argv[1])
OUT = Path(sys.argv[2])

# Detailed (OSM) window — coastline was downloaded for exactly this box.
DETAIL = box(102.0, 8.0, 111.3, 23.6)
# Map extent (MAP_BOUNDS + margin so panning never shows an edge).
WORLD = box(95.0, 3.5, 119.5, 26.5)
# What a wide screen shows at the smallest zoom: land out here is drawn coarsely, only so the view has no
# straight cut-off edge (Myanmar's west, Fujian, Borneo's south).
OUTER = box(80.0, -5.0, 135.0, 35.0)
# Hoàng Sa / Trường Sa are drawn by the app; no foreign-coloured land may be kept there.
ARCHIPELAGO_ZONE = box(109.6, 6.8, 116.5, 17.6)


def load_osm(name):
    data = json.loads((OSM / name).read_text(encoding="utf-8"))
    if "remark" in data:
        raise SystemExit(f"{name}: incomplete download: {data['remark']}")
    return data["elements"]


def polygons(geom):
    if geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [geom]
    if isinstance(geom, MultiPolygon):
        return list(geom.geoms)
    return [g for part in getattr(geom, "geoms", []) for g in polygons(part)]


def as_multi(geom):
    return MultiPolygon(polygons(geom))


# ── Việt Nam (OSM relation 49915) ────────────────────────────
def vietnam_area():
    (rel,) = [e for e in load_osm("vn_rel.json") if e["type"] == "relation"]
    rings = {"outer": [], "inner": []}
    for m in rel["members"]:
        if m["type"] == "way" and m.get("role") in rings and "geometry" in m:
            rings[m["role"]].append(LineString([(p["lon"], p["lat"]) for p in m["geometry"]]))
    outer = unary_union(list(polygonize(unary_union(rings["outer"]))))
    inner = unary_union(list(polygonize(unary_union(rings["inner"])))) if rings["inner"] else Polygon()
    return outer.difference(inner)


# ── Land from OSM coastline inside DETAIL ───────────────────
def coastline_land():
    ways = {}
    for name in sorted(OSM.glob("c*.json")):
        for e in load_osm(name.name):
            if e["type"] == "way" and "geometry" in e:
                ways[e["id"]] = [(p["lon"], p["lat"]) for p in e["geometry"]]
    print("coastline ways", len(ways), "points", sum(map(len, ways.values())))

    # Directed segments: OSM coastline keeps land on the LEFT.
    directed = set()
    for pts in ways.values():
        for a, b in zip(pts, pts[1:]):
            directed.add((a, b))

    lines = [LineString(p) for p in ways.values() if len(p) > 1]
    clipped = [g for g in (l.intersection(DETAIL) for l in lines) if not g.is_empty]
    noded = unary_union(clipped + [DETAIL.exterior])
    faces = list(polygonize(noded))
    print("faces", len(faces))

    land = []
    unknown = 0
    for face in faces:
        verdict = classify(shapely.geometry.polygon.orient(face, 1.0), directed)
        if verdict is None:
            unknown += 1
            # Only open sea is bounded by nothing but the window edge.
            continue
        if verdict:
            land.append(face)
    print("land faces", len(land), "unclassified", unknown)
    return unary_union(land)


def classify(face, directed):
    """True = land (coastline runs counter-clockwise around it), False = sea, None = no coastline edge."""
    ext = list(face.exterior.coords)
    for a, b in zip(ext, ext[1:]):
        if (a, b) in directed:
            return True
        if (b, a) in directed:
            return False
    # Exterior is all window edge; holes are islands (land CCW => hole edges run reversed here).
    for ring in face.interiors:
        pts = list(ring.coords)  # orient(…, 1) makes holes clockwise
        for a, b in zip(pts, pts[1:]):
            if (b, a) in directed:
                return False  # hole is land => this face is sea
            if (a, b) in directed:
                return True
    return None


# ── Natural Earth 10m ────────────────────────────────────────
def ne_shapes(path):
    r = shapefile.Reader(str(path))
    fields = [f[0] for f in r.fields[1:]]
    for sr in r.iterShapeRecords():
        yield dict(zip(fields, sr.record)), shape(sr.shape.__geo_interface__)


def main():
    vn = vietnam_area().buffer(0)
    print("VN relation area", round(vn.area, 3))

    land_detail = coastline_land().buffer(0)
    ne_land = unary_union([g.intersection(WORLD) for _, g in ne_shapes(OSM / "ne/land/ne_10m_land.shp")])
    land = unary_union([land_detail, ne_land.difference(DETAIL)]).buffer(0)

    vn_land = land.intersection(vn).buffer(0)
    # Keep only Việt Nam's mainland and coastal islands: the archipelagos are drawn as symbols by the app.
    vn_land = as_multi(unary_union([p for p in polygons(vn_land) if p.representative_point().x < 109.6]))

    neighbors = land.difference(vn).buffer(0)
    neighbors = as_multi(unary_union([
        p for p in polygons(neighbors)
        if not (ARCHIPELAGO_ZONE.contains(p.representative_point()) and p.area < 0.2)
    ]))

    # Land borders between neighbours (not Việt Nam's: its own stroke draws those).
    borders = []
    inland = ne_land.buffer(-0.03)
    vn_halo = vn.buffer(0.12)
    for rec, g in ne_shapes(OSM / "ne/countries/ne_10m_admin_0_countries.shp"):
        if rec.get("ADM0_A3") == "VNM" or not g.intersects(WORLD):
            continue
        line = g.boundary.intersection(inland).difference(vn_halo)
        if not line.is_empty:
            borders.append(line)
    border_lines = linemerge(unary_union(borders))

    outer_land = unary_union([g.intersection(OUTER) for _, g in ne_shapes(OSM / "ne/land/ne_10m_land.shp")])
    far_land = outer_land.difference(WORLD).buffer(0).simplify(0.03)
    far_land = as_multi(unary_union([p for p in polygons(far_land) if p.area >= 0.01]))

    write_levels(vn_land, neighbors, border_lines, far_land)


def round_geom(geom, nd):
    return shapely.set_precision(geom, 10 ** -nd, mode="pointwise")


def write(name, features):
    fc = {"type": "FeatureCollection", "features": features}
    text = json.dumps(fc, separators=(",", ":"))
    (OUT / name).write_text(text, encoding="utf-8")
    print(f"{name}: {len(text) / 1024:.0f} KB")


def feature(geom, nd, **props):
    g = mapping(round_geom(geom, nd))
    return {"type": "Feature", "properties": props, "geometry": g}


def write_levels(vn_land, neighbors, border_lines, far_land):
    OUT.mkdir(parents=True, exist_ok=True)
    # Simplify Việt Nam and its neighbours as one coverage so the shared land border stays shared.
    for suffix, tol, nd, min_area in (("", 0.004, 3, 2e-5), ("-detail", 0.0004, 4, 2e-7)):
        vn_s, nb_s = shapely.coverage_simplify([vn_land, neighbors], tol)
        vn_s = as_multi(unary_union([p for p in polygons(vn_s) if p.area >= min_area]))
        nb_s = as_multi(unary_union([p for p in polygons(nb_s) if p.area >= min_area]))
        print(suffix or "base", "vn pts", shapely.get_num_coordinates(vn_s), "nb pts", shapely.get_num_coordinates(nb_s))
        write(f"vietnam-land{suffix}.geojson", [feature(vn_s, nd, name="Việt Nam")])
        if suffix == "":
            # Beyond WORLD: coarse land for the smallest zoom, merged in (slightly grown so the two meet) so no
            # outline is drawn along WORLD's straight edge.
            grown = far_land.buffer(0.02, quad_segs=1, join_style="mitre").simplify(0.01)
            land = as_multi(unary_union([nb_s, grown]).buffer(0))
            write("neighbors.geojson", [
                feature(land, nd, kind="land"),
                feature(border_lines.simplify(0.01), 3, kind="border"),
            ])


main()
