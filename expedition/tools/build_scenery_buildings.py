"""Extract mapped scenery footprints around selected route landmarks from the OSM map API.

Usage: python build_scenery_buildings.py --dist expedition/dist --output <directory>
Coordinates are WGS84 longitude/latitude and heights are metres above local ground.
OSM source objects retain their original IDs and versions. The resulting database is ODbL 1.0.
"""

import argparse
import concurrent.futures
import json
import math
import re
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

SITES = {
    "angkor-wat": 650,
    "borobudur": 470,
    "bagan": 900,
    "chichen-itza": 570,
    "tikal": 610,
    "neuschwanstein": 520,
    "mont-saint-michel": 390,
    "lalibela": 500,
    "ait-benhaddou": 560,
    "petra": 500,
    "sigiriya": 500,
    "machu-picchu": 510,
    "meteora": 700,
    "niagara": 600,
    "sella-pass": 650,
    "avenue-baobabs": 600,
    "geirangerfjord": 730,
    "milford-sound": 600,
    "bromo": 650,
    "great-wall": 650,
    "pitons": 550,
    "moraine-lake": 500,
    "victoria-falls": 580,
    "rano-raraku": 450,
    "table-mountain": 520,
    "plitvice": 580,
    "iguazu": 550,
    "mount-fuji": 480,
    "gullfoss": 650,
    "giants-causeway": 700,
    "twelve-apostles": 700,
}
PROTECTED = {
    "angkor-wat": 250,
    "borobudur": 150,
    "bagan": 140,
    "chichen-itza": 270,
    "tikal": 260,
    "lalibela": 200,
    "petra": 330,
    "sigiriya": 250,
    "machu-picchu": 320,
    "great-wall": 260,
}
FINE = {
    "cathedral",
    "church",
    "chapel",
    "temple",
    "shrine",
    "pagoda",
    "stupa",
    "monastery",
    "castle",
    "mosque",
    "tower",
}
EXCLUDED = {
    "no",
    "ruins",
    "ruin",
    "construction",
    "collapsed",
    "destroyed",
    "demolished",
    "abandoned",
    "roof",
    "wall",
    "historic",
    "foundation",
    "container",
    "courtyard",
    "canopy",
}


def tags(elem):
    return {x.get("k"): x.get("v") for x in elem.findall("tag")}


def source(slug, center, radius):
    lon, lat = center
    dx = radius / (111320 * math.cos(math.radians(lat)))
    dy = radius / 110900
    return "https://api.openstreetmap.org/api/0.6/map?bbox=" + ",".join(
        f"{v:.6f}" for v in [lon - dx, lat - dy, lon + dx, lat + dy]
    )


def download(url, target):
    for attempt in range(3):
        try:
            req = Request(
                url,
                headers={
                    "User-Agent": "AtlasByRoad/1.0 (small landmark scenery excerpts; https://atlas.tangvu.dev/)"
                },
            )
            with urlopen(req, timeout=35) as result:
                data = result.read()
            root = ET.fromstring(data)
            if root.tag != "osm":
                raise RuntimeError("Response was not an OSM map")
            target.write_bytes(data)
            return
        except Exception as error:
            if attempt == 2:
                raise
            if isinstance(error, HTTPError) and error.code in (400, 403):
                raise
            time.sleep(2 ** (attempt + 1))


def number(value):
    match = re.fullmatch(
        r"\s*(\d+(?:[.,]\d+)?)\s*(m|meters|metres|ft|feet|')?\s*",
        str(value or ""),
        re.I,
    )
    if not match:
        return None
    unit = match[2] or ""
    return float(match[1].replace(",", ".")) * (
        0.3048 if unit in {"ft", "feet", "'"} else 1
    )


def point_in(ring, p):
    inside = False
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (
            b[1] - a[1]
        ) + a[0]:
            inside = not inside
    return inside


def assemble(edges):
    remaining = [list(e) for e in edges if len(e) > 1]
    rings = []
    while remaining:
        chain = remaining.pop()
        while chain[0] != chain[-1]:
            found = False
            for i, e in enumerate(remaining):
                if chain[-1] in (e[0], e[-1]):
                    tail = remaining.pop(i)
                    chain.extend((tail if tail[0] == chain[-1] else tail[::-1])[1:])
                elif chain[0] in (e[0], e[-1]):
                    head = remaining.pop(i)
                    chain = (head if head[-1] == chain[0] else head[::-1])[:-1] + chain
                else:
                    continue
                found = True
                break
            if not found:
                break
        if len(chain) >= 4 and chain[0] == chain[-1]:
            rings.append(chain[:-1])
    return rings


def dist(a, b, metres):
    return math.hypot((a[0] - b[0]) * metres[0], (a[1] - b[1]) * metres[1])


def centroid(r):
    return tuple(sum(p[i] for p in r) / len(r) for i in [0, 1])


def area(r, scale):
    origin = r[0]
    return (
        abs(
            sum(
                (a[0] - origin[0]) * (b[1] - origin[1])
                - (a[1] - origin[1]) * (b[0] - origin[0])
                for a, b in zip(r, r[1:] + r[:1])
            )
        )
        / 2
        * scale[0]
        * scale[1]
    )


def profile(tag, slug, near):
    value = tag.get("building:part", tag.get("building", ""))
    if not value or value in EXCLUDED:
        return
    if (
        tag.get("ruins") not in (None, "no")
        or tag.get("historic")
        in {"ruins", "archaeological_site", "city_gate", "citywalls", "fort"}
        or any(
            k.startswith(
                ("ruins:", "demolished:", "abandoned:building", "construction:")
            )
            for k in tag
        )
    ):
        return
    if tag.get("location") == "underground" or tag.get("tunnel") == "yes":
        return
    if slug == "lalibela" and (
        value in FINE or tag.get("amenity") == "place_of_worship"
    ):
        return
    special = (
        value in FINE
        or tag.get("historic") in {"castle", "monastery", "temple", "monument", "tower"}
        or tag.get("amenity") == "place_of_worship"
        or "tower:type" in tag
    )
    total = number(tag.get("height"))
    levels = number(tag.get("building:levels"))
    bottom = number(tag.get("min_height")) or 0
    if not bottom:
        bottom = (number(tag.get("building:min_level")) or 0) * 3
    roof = tag.get("roof:shape", "")
    roofh = number(tag.get("roof:height"))
    known = total is not None or levels is not None
    if not known and (
        special or "building:part" in tag or near < PROTECTED.get(slug, 0)
    ):
        return
    if (
        roof in {"dome", "onion", "pyramidal", "cone", "spire"}
        and not roofh
        and special
    ):
        return
    if total is not None:
        mode = "height"
    elif levels is not None:
        total = levels * 3 + (roofh or 0)
        mode = "levels"
    else:
        total = {
            "garage": 3,
            "garages": 3,
            "shed": 2.8,
            "hut": 2.8,
            "cabin": 3.2,
            "house": 4.8,
            "apartments": 8,
            "hotel": 7,
            "commercial": 5,
            "industrial": 5,
            "warehouse": 5,
            "residential": 5,
            "retail": 4,
        }.get(value, 4)
        mode = "estimated"
    if not bottom + 1 <= total <= 250:
        return
    result = {"height": round(total, 2), "basis": mode}
    if bottom:
        result["bottom"] = round(bottom, 2)
    if roof in {
        "flat",
        "gabled",
        "hipped",
        "pyramidal",
        "dome",
        "onion",
        "skillion",
        "cone",
        "half-hipped",
        "mansard",
        "round",
        "spire",
    }:
        result["roof"] = roof
    direction = number(tag.get("roof:direction"))
    if direction is not None and 0 <= direction <= 360:
        result["roofDirection"] = direction % 360
    orientation = tag.get("roof:orientation")
    if orientation in ("along", "across"):
        result["roofOrientation"] = orientation
    if roofh and roofh < total - bottom:
        result["roofHeight"] = round(roofh, 2)
    for k, f in [
        ("building:material", "material"),
        ("roof:material", "roofMaterial"),
        ("roof:colour", "roofColour"),
        ("building:colour", "colour"),
    ]:
        if k in tag and len(tag[k]) < 32:
            result[f] = tag[k]
    if value not in ("yes", "building"):
        result["kind"] = value
    if "name:en" in tag:
        result["name"] = tag["name:en"][:90]
    if "name" in tag and "name" not in result:
        result["name"] = tag["name"][:90]
    return result


def features(xml, slug, center, bounds, radius):
    root = ET.parse(xml).getroot()
    nodes = {
        x.get("id"): [round(float(x.get("lon")), 6), round(float(x.get("lat")), 6)]
        for x in root.findall("node")
    }
    ways = {
        x.get("id"): ([n.get("ref") for n in x.findall("nd")], x)
        for x in root.findall("way")
    }
    exclude = set()
    candidates = []
    for relation in root.findall("relation"):
        tag = tags(relation)
        if tag.get("type") != "multipolygon" or not (
            "building" in tag or "building:part" in tag
        ):
            continue
        members = [
            m
            for m in relation.findall("member")
            if m.get("type") == "way" and m.get("role") in ("", "outer", "inner")
        ]
        if any(m.get("ref") not in ways for m in members):
            continue
        outer = assemble(
            [ways[m.get("ref")][0] for m in members if m.get("role") != "inner"]
        )
        inner = assemble(
            [ways[m.get("ref")][0] for m in members if m.get("role") == "inner"]
        )
        if not outer:
            continue
        exclude.update(m.get("ref") for m in members)
        for ring in outer:
            if not all(i in nodes for i in ring):
                continue
            r = [nodes[i] for i in ring]
            holes = [
                [nodes[i] for i in h]
                for h in inner
                if all(i in nodes for i in h) and point_in(r, nodes[h[0]])
            ]
            candidates.append((relation, tag, r, holes))
    for key, (refs, w) in ways.items():
        if (
            key in exclude
            or len(refs) < 4
            or refs[0] != refs[-1]
            or not all(i in nodes for i in refs)
        ):
            continue
        tag = tags(w)
        if "building" not in tag and "building:part" not in tag:
            continue
        candidates.append((w, tag, [nodes[i] for i in refs[:-1]], []))
    scale = (111320 * math.cos(math.radians(center[1])), 110900)
    parsed = []
    for elem, tag, r, holes in candidates:
        c = centroid(r)
        near = dist(c, center, scale)
        if near > radius or not all(
            bounds[0] <= x <= bounds[2] and bounds[1] <= y <= bounds[3] for x, y in r
        ):
            continue
        if len(set(map(tuple, r))) < 3 or not 10 <= area(r, scale) <= 85000:
            continue
        profile_data = profile(tag, slug, near)
        if not profile_data:
            continue
        part = "building:part" in tag
        item = dict(
            osm=elem.tag[0] + elem.get("id"),
            version=int(elem.get("version")),
            outer=r,
            **profile_data,
        )
        if holes:
            item["holes"] = holes
        if part:
            item["part"] = True
        parsed.append((part, c, near, item))
    parts = [(p[1], p[3]["outer"]) for p in parsed if p[0]]
    selected = []
    for part, c, near, item in parsed:
        if not part and any(
            point_in(item["outer"], pc)
            and not any(point_in(h, pc) for h in item.get("holes", []))
            for pc, _ in parts
        ):
            continue
        selected.append((item["basis"] == "estimated", near, item))
    # Bound draw cost even for a dense town. Prefer mapped heights and the landmark surroundings.
    selected.sort(key=lambda v: (v[0], v[1]))
    return [v[2] for v in selected[:200]]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--cache", required=True, type=Path)
    a = parser.parse_args()
    places = {
        p["id"]: p
        for p in json.loads((a.dist / "data/places.json").read_text(encoding="utf8"))
    }
    scenes = json.loads(
        (a.dist / "assets/terrain/scenes.json").read_text(encoding="utf8")
    )
    a.cache.mkdir(parents=True, exist_ok=True)
    a.output.mkdir(parents=True, exist_ok=True)

    def build(item):
        slug, radius = item
        p = places[slug]
        center = (p["lon"], p["lat"])
        url = source(slug, center, radius)
        path = a.cache / (slug + ".osm")
        if not path.exists():
            download(url, path)
        fs = features(path, slug, center, scenes[slug]["bounds"], radius)
        if not fs:
            (a.output / (slug + ".json")).unlink(missing_ok=True)
            return slug, 0
        result = {
            "attribution": "© OpenStreetMap contributors",
            "license": "ODbL-1.0",
            "licenseUrl": "https://www.openstreetmap.org/copyright",
            "source": url,
            "features": fs,
        }
        (a.output / (slug + ".json")).write_text(
            json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
        return slug, len(fs)

    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        future = {pool.submit(build, item): item[0] for item in SITES.items()}
        for f in concurrent.futures.as_completed(future):
            try:
                print(*f.result(), flush=True)
            except Exception as e:
                print(future[f], "ERROR", str(e), flush=True)


if __name__ == "__main__":
    main()
