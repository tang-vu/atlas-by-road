"""Extract mapped waterfall lips and documented baobabs. Optional argument: XML cache."""
import json
import math
from pathlib import Path
import sys
from urllib.request import Request,urlopen
from xml.etree import ElementTree as ET

from PIL import Image, ImageDraw, ImageChops

DIST=Path(__file__).resolve().parents[1]/"dist"
SITES=("avenue-baobabs","niagara","victoria-falls","iguazu","gullfoss","plitvice")


def extract(slug,place,cache):
    x,y=place["lon"],place["lat"]
    radius=1700 if slug=="avenue-baobabs" else 1400
    dx,dy=radius/(111320*math.cos(math.radians(y))),radius/111100
    url="https://api.openstreetmap.org/api/0.6/map?bbox="+",".join(
        f"{v:.6f}" for v in (x-dx,y-dy,x+dx,y+dy))
    path=cache/(slug+".osm") if cache else None
    if path and path.is_file():
        root=ET.parse(path).getroot()
    else:
        with urlopen(Request(url,headers={"User-Agent":"AtlasByRoad/1.0 (atlas.tangvu.dev)"}),timeout=45) as r:
            root=ET.fromstring(r.read())
    nodes={n.get("id"):[float(n.get("lon")),float(n.get("lat"))] for n in root.findall("node")}
    ways={w.get("id"):w for w in root.findall("way")}
    items={}
    for e in root:
        tags={t.get("k"):t.get("v") for t in e.findall("tag")}
        tree=tags.get("natural")=="tree" and (tags.get("genus")=="Adansonia" or "Adansonia" in tags.get("species",""))
        if not tree and tags.get("waterway")!="waterfall":
            continue
        objects=[e]
        if e.tag=="relation":
            objects=[ways[m.get("ref")] for m in e.findall("member") if m.get("type")=="way"
                     and m.get("role") in ("outer","") and m.get("ref") in ways]
        for obj in objects:
            key=obj.tag[0]+obj.get("id")
            shape=([nodes[obj.get("id")]] if obj.tag=="node" else
                   [nodes[n.get("ref")] for n in obj.findall("nd") if n.get("ref") in nodes])
            if not shape: continue
            item=dict(osm=key,version=int(obj.get("version")),path=shape)
            if tags.get("name"):item["name"]=tags["name"]
            if tree:item["species"]=tags.get("species","Adansonia")
            try:item["height"]=float(tags["height"].split()[0])
            except (KeyError,ValueError):pass
            items[key]=item
    return dict(source=url,features=list(items.values()))


def baobab_textures():
    photo=Image.open(DIST/"assets/places/avenue-baobabs.webp").convert("RGB")
    sx,sy=photo.width/820,photo.height/388
    def scaled(coords):return tuple(round(v*(sy if i%2 else sx)) for i,v in enumerate(coords))
    # A single photographed crown above the horizon, excluding adjacent trees.
    mask=Image.new("L",photo.size)
    outline=[(360,144),(370,121),(398,118),(418,99),(451,95),(461,101),(485,102),
             (506,108),(514,121),(543,132),(543,147),(513,152),(492,148),(474,154),
             (459,168),(443,178),(426,175),(421,166),(394,171),(372,159)]
    ImageDraw.Draw(mask).polygon([scaled(p) for p in outline],fill=255)
    sky=photo.convert("L").point(lambda p:max(0,min(255,(160-p)*8)))
    crown=photo.convert("RGBA")
    crown.putalpha(ImageChops.darker(mask,sky))
    crown.crop(scaled((358,93,545,180))).save(DIST/"assets/materials/baobab-crown.webp",quality=94)
    bark=photo.crop(scaled((264,83,312,236)))
    bark.save(DIST/"assets/materials/baobab-bark.webp",quality=93)


if __name__=="__main__":
    places={p["id"]:p for p in json.loads((DIST/"data/places.json").read_text("utf8"))}
    result={slug:extract(slug,places[slug],Path(sys.argv[1]) if len(sys.argv)>1 else None) for slug in SITES}
    result["attribution"]="© OpenStreetMap contributors, ODbL 1.0"
    (DIST/"assets/terrain/natural-landmarks.json").write_text(json.dumps(result,ensure_ascii=False,separators=(",",":")),encoding="utf8")
    baobab_textures()
