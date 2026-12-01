"""Extract the OSM footprints and height tags used in the Giza and Agra scenes."""

import argparse
import json
from pathlib import Path
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

DATA = Path(__file__).resolve().parents[1] / "dist" / "data"
SITES = {
    "pyramids": ("31.1263,29.9706,31.1374,29.9815", {
        "pyramid": [4420396, 4420397, 4420398],
    }, {}),
    "taj-mahal": ("78.0394,27.1697,78.0448,27.1765", {
        "terrace": [695684926], "mausoleum": [375377794], "drum": [383059880],
        "great-dome": [383059882], "finial": [383059866],
        "cupola": [375263821, 375268420, 375352705, 375352706],
        "balcony": [375263823, 375268421, 375268422, 375268423],
    }, {
        "shaft": [5585054], "balcony": [5585052, 5585053, 5585055, 5585056],
        "column": [5585251, 5585556, 5586850, 5586851, 5699257],
        "eave": [5699258, 5699260], "cupola": [5699259],
    }),
}


def extract(slug, xml=None):
    bbox, singles, relations = SITES[slug]
    url = "https://api.openstreetmap.org/api/0.6/map?bbox=" + bbox
    if xml:
        root = ET.parse(xml).getroot()
    else:
        request = Request(url, headers={"User-Agent": "AtlasByRoad/1.0 (OSM landmark attribution)"})
        with urlopen(request, timeout=45) as response:
            root = ET.parse(response).getroot()
    nodes = {n.get("id"): [float(n.get("lon")), float(n.get("lat"))] for n in root.findall("node")}
    ways = {w.get("id"): w for w in root.findall("way")}
    parts = []

    def append(kind, way, owner):
        tags = {tag.get("k"): tag.get("v") for tag in owner.findall("tag")}
        ring = [nodes[n.get("ref")] for n in way.findall("nd")]
        if len(ring) < 4 or ring[0] != ring[-1]:
            raise ValueError(f"Open footprint in {way.get('id')}")
        part = dict(kind=kind, way=int(way.get("id")), version=int(way.get("version")),
                    height=float(tags["height"]), ring=ring[:-1])
        if way is not owner:
            part.update(relation=int(owner.get("id")), relationVersion=int(owner.get("version")))
        if "min_height" in tags:
            part["bottom"] = float(tags["min_height"])
        if "roof:height" in tags:
            part["roofHeight"] = float(tags["roof:height"])
        parts.append(part)

    for kind, ids in singles.items():
        for identifier in ids:
            way = ways[str(identifier)]
            append(kind, way, way)
    for kind, ids in relations.items():
        for identifier in ids:
            owner = root.find(f"relation[@id='{identifier}']")
            for member in owner.findall("member"):
                if member.get("role") == "outer":
                    append(kind, ways[member.get("ref")], owner)
    result = dict(attribution="© OpenStreetMap contributors", license="ODbL-1.0",
                  licenseUrl="https://www.openstreetmap.org/copyright", source=url, parts=parts)
    if slug == "taj-mahal":
        result["garden"] = []
        for way in ways.values():
            tags = {t.get("k"): t.get("v") for t in way.findall("tag")}
            kind = ("lawn" if tags.get("landuse") == "grass" else
                    "pool" if tags.get("water") == "pond" else
                    "walk" if tags.get("highway") in {"footway", "steps"} else None)
            if not kind:
                continue
            path = [nodes[n.get("ref")] for n in way.findall("nd")]
            if not all(78.04022 < x < 78.04397 and 27.17035 < y < 27.17491 for x, y in path):
                continue
            result["garden"].append(dict(kind=kind, way=int(way.get("id")),
                                         version=int(way.get("version")), path=path))
    (DATA / f"{slug}-buildings.json").write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{slug}: {len(parts)} closed footprints")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", choices=SITES)
    parser.add_argument("--xml", type=Path, help="Use an existing OSM API map extract")
    args = parser.parse_args()
    extract(args.site, args.xml)
