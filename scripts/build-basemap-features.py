"""Rivers, peaks, passes and mountain-range names for the historical map, from OSM.

OSM data © OpenStreetMap contributors, ODbL. Writes rivers.geojson, rivers-detail.geojson, relief.geojson.

usage: python -I scripts/build-basemap-features.py <osm_dir> public/data
  rivers.json  Overpass: area(3600049915)->.vn;way["waterway"="river"]["name"](area.vn);out tags geom;
  peaks.json   Overpass: area(3600049915)->.vn;(node["natural"="peak"]["name"](area.vn);
                         node["mountain_pass"="yes"]["name"](area.vn);node["natural"="saddle"]["name"](area.vn););out;

Rivers: each named river is merged into connected stretches and ranked by stretch length:
  tier 1  >= 150 km   main rivers, drawn from the country view
  tier 2  >= 35 km, or a river named in HISTORIC (battles were fought on it), drawn from zoom 8
  tier 3  >= 6 km     everything else worth naming, drawn from zoom 10
Relief:
  tier 1 (zoom 8+): every named pass, the best-known peaks, and anything above 2,900 m
  tier 2 (zoom 10+): other peaks above 1,000 m
"""
import json
import math
import re
import sys
from collections import defaultdict
from pathlib import Path

import shapely
from shapely.geometry import LineString, mapping
from shapely.ops import linemerge

sys.stdout.reconfigure(encoding="utf-8")
OSM = Path(sys.argv[1])
OUT = Path(sys.argv[2])
# Short rivers that still matter for the battles taught in class.
HISTORIC = {
    "Sông Bạch Đằng", "Sông Gianh", "Sông Bến Hải", "Rạch Gầm", "Sông Tô Lịch", "Sông Đuống", "Sông Hương",
    "Sông Thạch Hãn", "Sông Kinh Thầy", "Sông Chanh", "Sông Như Nguyệt", "Sông Cầu", "Sông Thương",
    "Sông Lục Nam", "Sông Hát", "Sông Đá Bạc", "Sông Cấm", "Sông Lô", "Sông Đáy", "Sông Hoàng Long",
    "Sông Xoài Mút", "Sông Tiền", "Sông Hậu", "Sông Vàm Cỏ Đông", "Sông Vàm Cỏ Tây", "Sông Nhật Lệ",
}


def km_length(line):
    pts = list(line.coords)
    return sum(
        111.2 * math.hypot((b[0] - a[0]) * math.cos(math.radians((a[1] + b[1]) / 2)), b[1] - a[1])
        for a, b in zip(pts, pts[1:])
    )


def tidy_name(tags):
    name = (tags.get("name:vi") or tags["name"]).strip()
    name = re.sub(r"\s+", " ", name)
    return name[0].upper() + name[1:]


def lines(g):
    if g.is_empty:
        return []
    if isinstance(g, LineString):
        return [g]
    return [p for part in g.geoms for p in lines(part)]


def mercator(lon, lat):
    return lon, math.degrees(math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)))


def label_points(name, tier, line, length):
    """A label candidate every ~45 km (the app keeps those that fit), turned along the river."""
    count = max(1, int(length // 45))
    out = []
    for i in range(count):
        f = (i + 0.5) / count
        a = line.interpolate(max(0.0, f - 0.02), normalized=True)
        b = line.interpolate(min(1.0, f + 0.02), normalized=True)
        mid = line.interpolate(f, normalized=True)
        (ax, ay), (bx, by) = mercator(a.x, a.y), mercator(b.x, b.y)
        # Screen y grows downwards; keep text upright (-90..90).
        angle = math.degrees(math.atan2(-(by - ay), bx - ax))
        if angle > 90:
            angle -= 180
        if angle < -90:
            angle += 180
        out.append({"type": "Feature", "properties": {"kind": "label", "name": name, "tier": tier, "angle": round(angle)},
                    "geometry": {"type": "Point", "coordinates": [round(mid.x, 4), round(mid.y, 4)]}})
    return out


def build_rivers():
    data = json.loads((OSM / "rivers.json").read_text(encoding="utf-8"))
    if "remark" in data:
        raise SystemExit("rivers.json incomplete: " + data["remark"])
    by_name = defaultdict(list)
    for e in data["elements"]:
        pts = [(p["lon"], p["lat"]) for p in e["geometry"]]
        if len(pts) > 1:
            by_name[tidy_name(e["tags"])].append(LineString(pts))

    tiers = {1: [], 2: [], 3: []}
    labels = []
    for name, parts in by_name.items():
        for stretch in lines(linemerge(parts)):
            length = km_length(stretch)
            if length >= 150:
                tier = 1
            elif length >= 35 or (name in HISTORIC and length >= 2):
                tier = 2
            elif length >= 6:
                tier = 3
            else:
                continue
            tiers[tier].append((name, stretch))
            # Tributaries split into many short stretches: name only the longer ones.
            if length >= 8 or name in HISTORIC:
                labels += label_points(name, tier, stretch, length)

    def features(tier, tol, nd):
        feats = []
        for name, line in tiers[tier]:
            g = shapely.set_precision(line.simplify(tol), 10 ** -nd, mode="pointwise")
            if not g.is_empty and g.length > 0:
                feats.append({"type": "Feature", "properties": {"kind": "river", "name": name, "tier": tier}, "geometry": mapping(g)})
        return feats

    for t in tiers:
        print("tier", t, len(tiers[t]), "stretches")
    # Overview file: main rivers + labels for tiers 1-2 (light). Detail file: everything, finer, loaded zoomed in.
    write("rivers.geojson", features(1, 0.004, 3) + features(2, 0.002, 3) + [l for l in labels if l["properties"]["tier"] < 3])
    write("rivers-detail.geojson", features(1, 0.0004, 4) + features(2, 0.0004, 4) + features(3, 0.0006, 4)
          + [l for l in labels if l["properties"]["tier"] == 3])


def write(name, features):
    text = json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":"), ensure_ascii=False)
    (OUT / name).write_text(text, encoding="utf-8")
    print(f"{name}: {len(features)} features, {len(text.encode()) / 1024:.0f} KB")




FAMOUS = {
    "Phan Si Păng", "Đỉnh Tản Viên", "Núi Yên Tử", "Tam Đảo Bắc", "Núi Ngok Linh", "Núi Lang Biang",
    "Núi Hồng Lĩnh", "Núi Ngự Bình", "Núi Chư Yang Sin", "Núi Bà Đen", "Núi Sóc Lu", "Núi Tây Côn Lĩnh",
    "Núi Pù Hoạt", "Núi Bạch Mã", "Núi Ba Vì", "Núi Pú Luông",
}
# OSM spells some peaks the local way; show the name pupils know.
RENAME = {"Núi Ngok Linh": "Núi Ngọc Linh", "Tam Đảo Bắc": "Núi Tam Đảo"}
# Ranges have no single point in OSM; label positions chosen on the ridge line, angle along it.
# No "Dãy Trường Sơn": the range runs along the Việt–Lào border, so its name would always straddle it
# (the "Địa hình" basemap shows the range itself).
RANGES = [
    ("Dãy Hoàng Liên Sơn", 22.05, 103.95, -40),
    ("Dãy Bạch Mã", 16.1, 107.6, 0),
]
VIETNAMESE = re.compile(r"^[A-Za-zÀ-ỹĐđ0-9 '\-]+$")


def elevation(tags):
    try:
        return float(tags.get("ele", "0").replace(",", ".").split()[0])
    except ValueError:
        return 0.0


def build_relief():
    data = json.loads((OSM / "peaks.json").read_text(encoding="utf-8"))
    features = []
    for e in data["elements"]:
        tags = e["tags"]
        name = (tags.get("name:vi") or tags["name"]).strip()
        is_pass = tags.get("mountain_pass") == "yes" or tags.get("natural") == "saddle"
        # Drop foreign-script / English-only names (border nodes, e.g. "Pass", "Windy Peak").
        if not VIETNAMESE.match(name) or not re.match(r"^(Đèo|Dốc|Núi|Đỉnh|Hòn|Ải|Phan Si Păng|Tam Đảo|Lũng)", name):
            continue
        ele = elevation(tags)
        if is_pass:
            tier = 1
        elif name in FAMOUS or ele >= 2900:
            tier = 1
        elif ele >= 1000:
            tier = 2
        else:
            continue
        features.append({
            "type": "Feature",
            "properties": {"kind": "pass" if is_pass else "peak", "name": RENAME.get(name, name), "tier": tier,
                           **({"ele": round(ele)} if ele and not is_pass else {})},
            "geometry": {"type": "Point", "coordinates": [round(e["lon"], 4), round(e["lat"], 4)]},
        })
    for name, lat, lon, angle in RANGES:
        features.append({"type": "Feature", "properties": {"kind": "range", "name": name, "tier": 0, "angle": angle},
                         "geometry": {"type": "Point", "coordinates": [lon, lat]}})
    counts = {}
    for f in features:
        key = (f["properties"]["kind"], f["properties"]["tier"])
        counts[key] = counts.get(key, 0) + 1
    print(counts)
    text = json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":"), ensure_ascii=False)
    (OUT / "relief.geojson").write_text(text, encoding="utf-8")
    print(f"relief.geojson: {len(text.encode()) / 1024:.0f} KB")




build_rivers()
build_relief()
