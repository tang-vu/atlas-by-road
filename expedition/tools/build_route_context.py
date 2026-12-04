"""Extract nearby buildings and road finishes from OpenFreeMap's OSM planet.

Requires mapbox-vector-tile and Shapely. Tiles are read during the build only.
"""
from concurrent.futures import ThreadPoolExecutor
import gzip
import json
import math
from pathlib import Path
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import mapbox_vector_tile
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import transform, unary_union
from shapely.strtree import STRtree

from build_scenery_buildings import PROTECTED

DIST = Path(__file__).resolve().parents[1] / "dist"
PLANET = "https://tiles.openfreemap.org/planet/20261122_124456_pt"
ZOOM = 14
N = 2**ZOOM
DRIVABLE = {"motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service", "track"}


def tile_xy(lon, lat):
    return ((lon+180)/360*N, (1-math.asinh(math.tan(math.radians(lat)))/math.pi)*N/2)


def read_tile(xy):
    x, y = xy
    url = f"{PLANET}/{ZOOM}/{x}/{y}.pbf"
    request = Request(url, headers={"User-Agent": "AtlasByRoad/1.0 (atlas.tangvu.dev)"})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=32) as response:
                data = response.read()
            break
        except HTTPError as error:
            if error.code == 404:
                return xy, {}
            if attempt == 2 or error.code < 500:
                raise
            time.sleep(2**attempt)
    if data.startswith(bytes.fromhex("1f8b")):
        data = gzip.decompress(data)
    return xy, mapbox_vector_tile.decode(data, default_options={"y_coord_down": True})


def road_finishes(route, roads):
    lines = [line for _, line in roads]
    tree = STRtree(lines)
    finishes = []
    for a, b in zip(route, route[1:]):
        segment = LineString([a,b])
        mid = segment.interpolate(.5, normalized=True)
        best, finish = 9, "paved"
        for index in tree.query(mid.buffer(9)):
            line = lines[index]
            along = line.project(mid)
            p = line.interpolate(max(0,along-2))
            q = line.interpolate(min(line.length,along+2))
            alignment = abs((b[0]-a[0])*(q.x-p.x)+(b[1]-a[1])*(q.y-p.y)) / max(.001,segment.length*p.distance(q))
            score = line.distance(mid) + 6*(1-alignment)
            if alignment < .75 or score >= best:
                continue
            best = score
            tags = roads[index][0]
            finish = "earth" if tags.get("surface") == "unpaved" else (
                "unmarked" if tags["class"] in ("service","track") else "paved")
        finishes.append(finish)
    return finishes


def build(slug, scene, landmark, pool):
    west,south,east,north = scene["bounds"]
    width,depth = scene["size"]
    def local(lon,lat):
        return ((lon-west)/(east-west)*width, (north-lat)/(north-south)*depth)
    def geographic(x,z):
        return [round(west+x/width*(east-west),6), round(north-z/depth*(north-south),6)]
    route = [local(*p) for p in scene.get("roadApproach",[])+scene["route"]]
    track = LineString(route)
    focus = track.buffer(1050 if scene["vehicle"] == "plane" else 650).intersection(box(0,0,width,depth))
    minx,minz,maxx,maxz = focus.bounds
    xmin,ymin = tile_xy(*geographic(minx,minz))
    xmax,ymax = tile_xy(*geographic(maxx,maxz))
    tiles = [(x,y) for x in range(int(xmin),int(xmax)+1) for y in range(int(ymin),int(ymax)+1)]
    # Keep the original architectural survey and its exclusions at important sites.
    known = []
    if scene.get("footprints"):
        for f in json.loads((DIST/scene["footprints"]).read_text("utf8"))["features"]:
            known.append(Polygon([local(*p) for p in f["outer"]]).buffer(2))
    if scene.get("buildings"):
        for f in json.loads((DIST/scene["buildings"]).read_text("utf8"))["parts"]:
            known.append(Polygon([local(*p) for p in f["ring"]]).buffer(4))
    radius = max(PROTECTED.get(slug,0), 280 if scene.get("buildings") else 0)
    if radius:
        known.append(Point(local(*landmark)).buffer(radius))
    excluded = STRtree(known)
    fragments, roads = {}, []
    for (tx,ty), layers in pool.map(read_tile, tiles):
        for name in ["building"] + (["transportation"] if scene["vehicle"] == "car" else []):
            layer = layers.get(name,{})
            extent = layer.get("extent",4096)
            def convert(x,y):
                lon = (tx+x/extent)/N*360-180
                lat = math.degrees(math.atan(math.sinh(math.pi*(1-2*(ty+y/extent)/N))))
                return local(lon,lat)
            for f in layer.get("features",[]):
                properties = f["properties"]
                if name == "transportation" and properties.get("class") not in DRIVABLE:
                    continue
                geom = shape(f["geometry"])
                if geom.is_empty:
                    continue
                geom = transform(convert,geom)
                if not geom.intersects(focus):
                    continue
                if name == "transportation":
                    for line in getattr(geom,"geoms",[geom]):
                        if line.geom_type == "LineString" and line.length > .1:
                            roads.append((properties,line))
                elif geom.geom_type in ("Polygon","MultiPolygon"):
                    fragments.setdefault(f["id"],(properties,[]))[1].append(geom.buffer(0))

    features = []
    for osm,(tags,parts) in fragments.items():
        height = tags.get("render_height",4)
        bottom = tags.get("render_min_height",0)
        if not 1.5 <= height <= 300 or bottom >= height:
            continue
        merged = unary_union(parts)
        for polygon in getattr(merged,"geoms",[merged]):
            if polygon.geom_type != "Polygon" or polygon.area < 10 or not focus.covers(polygon.representative_point()):
                continue
            if len(excluded.query(polygon,predicate="intersects")):
                continue
            outline = polygon.simplify(.35,preserve_topology=True)
            ring = lambda r: [geographic(x,z) for x,z in list(r.coords)[:-1]]
            feature = dict(outer=ring(outline.exterior), height=height, osm=osm)
            if bottom:
                feature["bottom"] = bottom
            if outline.interiors:
                feature["holes"] = [ring(h) for h in outline.interiors]
            # Favour visible buildings over tiny distant sheds in dense urban scenes.
            priority = (height*math.sqrt(polygon.area)) / (100+track.distance(polygon))
            features.append((priority,feature))
    entries = [f for _, f in sorted(features,key=lambda p:-p[0])[:1200]]
    record = dict(attribution="OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors",
                  license="ODbL-1.0", source=PLANET, zoom=ZOOM, tiles=tiles, features=entries)
    if scene["vehicle"] == "car":
        record["finishes"] = road_finishes(route,roads)
    print(slug,len(entries),sorted(set(record.get("finishes",[]))),flush=True)
    return record


if __name__ == "__main__":
    scenes = json.loads((DIST/"assets/terrain/scenes.json").read_text("utf8"))
    places = {p["id"]:p for p in json.loads((DIST/"data/places.json").read_text("utf8"))}
    output = DIST/"assets/settlements"
    output.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        for slug,scene in scenes.items():
            p = places[slug]
            record = build(slug,scene,[p["lon"],p["lat"]],pool)
            if record["features"] or "finishes" in record:
                (output/(slug+".json")).write_text(json.dumps(record,separators=(",",":")),encoding="utf8")
                scene["settlement"] = f"assets/settlements/{slug}.json"
    (DIST/"assets/terrain/scenes.json").write_text(json.dumps(scenes,ensure_ascii=False,separators=(",",":")),encoding="utf8")
