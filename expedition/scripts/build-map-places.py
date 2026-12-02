"""Build the offline map finder from the pinned Natural Earth GeoJSON release.

Run with an optional directory of downloaded source files, or fetch them directly.
"""

import argparse
from collections import Counter
from hashlib import sha256
import json
import math
from pathlib import Path
from urllib.request import urlopen


REVISION = "f1890d9f152c896d250a77557a5751a93d494776"
FILES = {
    "ne_10m_admin_0_countries": "239eec57ac17f100a11e2536cffc56752c318b50ae765b0918ff7aab4ce8f255",
    "ne_10m_populated_places": "9b8e3de09048ef00dfc70357dbb9fa324493f214b5e0ae4daf1aa79a8d10116b",
}
OUTPUT = Path(__file__).resolve().parents[1] / "dist/data/map-places.json"


def features(name, directory):
    filename = name + ".geojson"
    if directory:
        raw = (directory / filename).read_bytes()
    else:
        url = f"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/{REVISION}/geojson/{filename}"
        with urlopen(url, timeout=90) as response:
            raw = response.read()
    if sha256(raw).hexdigest() != FILES[name]:
        raise ValueError(f"Unexpected checksum for {filename}")
    return json.loads(raw)["features"]


def viewport_zoom(geometry):
    # Frame the largest exterior ring. A remote island or the date line should
    # not force the user out to a world view around the chosen label point.
    polygons = geometry["coordinates"]
    if geometry["type"] == "Polygon":
        polygons = [polygons]
    def extent(polygon):
        xs, ys = zip(*(pt[:2] for pt in polygon[0]))
        xs = sorted(x % 360 for x in xs)
        gaps = [b - a for a, b in zip(xs, xs[1:])] + [360 + xs[0] - xs[-1]]
        return 360 - max(gaps), max(ys) - min(ys)
    width, height = max(map(extent, polygons), key=lambda wh: wh[0] * wh[1])
    return min(16, max(2, math.floor(min(280 / max(1, width), 135 / max(1, height)))))


def build(directory):
    regions = {}
    by_code = {}
    for feature in features("ne_10m_admin_0_countries", directory):
        p = feature["properties"]
        code = p["ADM0_A3"]
        item = dict(en=p["NAME_EN"], vi=p["NAME_VI"], lat=round(p["LABEL_Y"], 4),
                    lon=round(p["LABEL_X"], 4), zoom=viewport_zoom(feature["geometry"]))
        iso = [p["ISO_A2_EH"], p["ISO_A3_EH"]]
        aliases = [s for s in [*iso, p["ADMIN"], p["NAME_LONG"]] if s and s != "-99"]
        if code == "USA":
            aliases.extend(["Mỹ", "Hoa Kì"])
        if code == "GBR":
            aliases.extend(["UK", "Vương quốc Anh"])
        item["aliases"] = sorted(set(aliases) - {item["en"], item["vi"], code})
        regions[code] = item
        for s in iso:
            if s != "-99":
                by_code[s] = code
    settlements = features("ne_10m_populated_places", directory)
    duplicate_names = Counter((f["properties"]["ADM0_A3"], f["properties"]["NAME_EN"]) for f in settlements)
    places = []
    for feature in settlements:
        p = feature["properties"]
        raw_code = p["ADM0_A3"]
        region = raw_code if raw_code in regions else by_code.get(raw_code, raw_code)
        lon, lat = feature["geometry"]["coordinates"][:2]
        item = dict(id=p["NE_ID"], region=region, en=p["NAME_EN"], lat=round(lat, 4),
                    lon=round(lon, 4), rank=p["SCALERANK"])
        if p["NAME_VI"] != item["en"]:
            item["vi"] = p["NAME_VI"]
        aliases = {p["NAME"], p["NAMEASCII"]} - {None, item["en"], p["NAME_VI"]}
        if raw_code == "VNM" and p["NAME"] == "Ho Chi Minh City":
            aliases.update(["HCMC", "Sài Gòn", "Saigon", "TPHCM"])
        if aliases:
            item["aliases"] = sorted(aliases)
        if region not in regions:
            item["parent"] = p["ADM0NAME"]
        if duplicate_names[raw_code, item["en"]] > 1 and p["ADM1NAME"]:
            item["area"] = p["ADM1NAME"]
        if "station" in p["FEATURECLA"].lower():
            item["kind"] = "station"
        elif p["FEATURECLA"] == "Historic place":
            item["kind"] = "historic"
        places.append(item)
    return {"revision": REVISION, "regions": dict(sorted(regions.items())),
            "places": sorted(places, key=lambda x: x["id"])}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, nargs="?")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    catalog = build(args.directory)
    content = json.dumps(catalog, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != content:
            raise SystemExit("Regenerate the map finder catalog")
    else:
        OUTPUT.write_bytes(content.encode("utf-8"))
    print(f"{len(catalog['regions'])} regions, {len(catalog['places'])} other named locations")
