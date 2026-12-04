"""Build georeferenced expedition imagery and height fields from public COGs.

Python 3.12+, pip install rasterio numpy pillow requests certifi.
Run python tools/build_terrain.py from anywhere after generating data/places.json.
Pass --ids ha-long-bay,sella-pass for a subset. Existing entries are retained.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from io import BytesIO
import json
import math
from pathlib import Path
import time

import certifi
import numpy as np
from PIL import Image, ImageFilter
from build_route_previews import set_overview
import rasterio
from rasterio.enums import Resampling
from rasterio.windows import from_bounds
from rasterio.transform import from_bounds as grid_transform
from rasterio.vrt import WarpedVRT
import requests


DIST = Path(__file__).resolve().parents[1] / "dist"
TERRAIN = DIST / "assets" / "terrain"
INDEX = TERRAIN / "scenes.json"
CC_BY = "https://creativecommons.org/licenses/by/4.0/"
SAT_SOURCE = {
    "name": "ESA WorldCover Sentinel-2 RGB 2021",
    "url": "https://esa-worldcover.org/en/data-access",
    "license": "CC BY 4.0",
    "licenseUrl": CC_BY,
    "credit": "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.",
    "changes": "Cropped and resampled. Surface reflectance converted to display RGB.",
}
DEM_SOURCE = {
    "name": "Copernicus Digital Elevation Model",
    "url": "https://registry.opendata.aws/copernicus-dem/",
    "license": "Copernicus DEM GLO-30 and GLO-90 public licence",
    "licenseUrl": "https://dataspace.copernicus.eu/sites/default/files/media/files/2025-06/copernicus_contributing_mission_data_access_v2_cop_dem_licenses.pdf",
    "credit": "Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.",
    "changes": "Geographic crop, bilinear resampling and metre quantization.",
}
ORTHO_URL = "https://geoservices.buergernetz.bz.it/mapproxy/p_bz-Orthoimagery/wms"
NAIP_URL = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer"
ORTHO_SOURCE = {
    "name": "South Tyrol orthophoto 2023",
    "url": "https://data.civis.bz.it/dataset/ortofoto-2023",
    "license": "CC BY 4.0",
    "licenseUrl": CC_BY,
    "credit": "© Provincia autonoma di Bolzano – Alto Adige.",
    "changes": "Resampled and composited over Sentinel-2 within available coverage.",
}
ROAD_SOURCE = {
    "name": "OpenStreetMap road geometry via OSRM",
    "license": "Open Database License 1.0",
    "licenseUrl": "https://www.openstreetmap.org/copyright",
    "credit": "© OpenStreetMap contributors",
    "changes": "Driveable route centerline through the scenic area.",
}
DRIVES = {
    "sella-pass": "11.77102,46.50042;11.75762,46.50871",
    "angkor-wat": "103.8596,13.3955;103.8567,13.4125",
    "avenue-baobabs": "44.413,-20.266;44.421,-20.242",
    "uluru": "131.013,-25.334;131.02,-25.355",
    "twelve-apostles": "143.037,-38.63;143.066,-38.655",
    "meteora": "21.624,39.708;21.638,39.715",
    "machu-picchu": "-72.5415,-13.1559;-72.5435,-13.1628",
    "rano-raraku": "-109.3,-27.135;-109.292,-27.126",
    "pyramids": "31.1231,29.965;31.135,29.9787",
    "ait-benhaddou": "-7.139,31.042;-7.135,31.063",
    "delicate-arch": "-109.5317,38.7319;-109.503,38.7365",
    "table-mountain": "18.4033,-33.9481;18.418,-33.9538",
}
# Sea-level passages authored against the satellite image and checked against the DEM.
# The fractions run west-to-east and north-to-south within each exported image.
CRUISES = {
    "geirangerfjord": [(0.28,.55),(.36,.545),(.46,.51),(.54,.465),(.60,.40),(.65,.34),(.70,.26),(.735,.20)],
    "milford-sound": [(.16,.32),(.25,.365),(.34,.388),(.45,.428),(.51,.51),(.57,.575),(.67,.626)],
    "bora-bora": [(.165,.70),(.16,.765),(.19,.835),(.25,.87),(.33,.90),(.405,.90),(.46,.85)],
    "whitehaven": [(.50,.23),(.53,.32),(.575,.408),(.62,.495),(.696,.55),(.765,.59),(.83,.61)],
    "pitons": [(.47,.83),(.44,.75),(.41,.69),(.40,.62),(.37,.575),(.318,.535),(.284,.50),(.286,.47),(.324,.427),(.386,.39),(.422,.343)],
}


def route_metres(route):
    total = 0
    for (lon1, lat1), (lon2, lat2) in zip(route, route[1:]):
        east = (lon2 - lon1) * 111320 * math.cos(math.radians((lat1+lat2)/2))
        total += math.hypot(east, (lat2-lat1) * 111132)
    return round(total)


def set_route(slug, scene, road=None):
    west, south, east, north = scene["bounds"]
    if slug in DRIVES:
        url = ("https://routing.openstreetmap.de/routed-car/route/v1/driving/" + DRIVES[slug]
               + "?geometries=geojson&overview=full")
        if road is None:
            response = requests.get(url, timeout=45)
            response.raise_for_status()
            road = response.json()["routes"][0]["geometry"]["coordinates"]
        path = [pt for i,pt in enumerate(road) if i == 0 or pt != road[i-1]]
        if slug == "pyramids":
            # Join the eastbound plateau road with Khafre and Khufu already in view.
            anchor = (31.12570, 29.97791)
            start = min(range(len(path)), key=lambda i: math.dist(anchor, path[i]))
            if start:
                scene["roadApproach"] = path[max(0, start-6):start]
            path = path[start:]
        if slug == "meteora":
            # Start in the upper, monastery-lined portion of the approach from Kalambaka.
            remaining = 0
            for index in range(len(path)-2, -1, -1):
                remaining += route_metres(path[index:index+2])
                if remaining >= 3600:
                    path = path[index:]
                    break
        if not all(west < x < east and south < y < north for x,y in path):
            raise ValueError(f"Drive outside the terrain bounds for {slug}")
        scene.update(vehicle="car", startAltitude=1.6, route=path)
        scene["sources"] = [source for source in scene["sources"] if source["name"] != ROAD_SOURCE["name"]]
        scene["sources"].append(dict(ROAD_SOURCE, url=url))
    if slug in CRUISES:
        route = [[round(west+u*(east-west),7), round(north-v*(north-south),7)] for u,v in CRUISES[slug]]
        scene.update(vehicle="boat", startAltitude=3.2, route=route)
    if slug == "taj-mahal":
        scene.update(startAltitude=112, route=[
            [78.04150,27.17140], [78.04295,27.17418], [78.04341,27.17582],
            [78.04340,27.17910], [78.04192,27.18320], [78.03840,27.18720],
            [78.03280,27.19060],
        ])
    if slug in {"pyramids", "taj-mahal"}:
        scene["buildings"] = f"data/{slug}-buildings.json"
        name = "OpenStreetMap · kiến trúc 3D"
        scene["sources"] = [item for item in scene["sources"] if item["name"] != name]
        scene["sources"].append(dict(name=name, url="https://www.openstreetmap.org/",
            credit="Đường bao và chiều cao của © OpenStreetMap contributors. Các chi tiết bề mặt được dựng thêm.",
            license="Open Database License 1.0", licenseUrl="https://www.openstreetmap.org/copyright",
            tiles=[scene["buildings"]]))
    scene["distanceMeters"] = route_metres(scene["route"])
    return scene


def size_metres(bounds):
    west, south, east, north = bounds
    return [round((east - west) * 111320 * math.cos(math.radians((north + south) / 2))),
            round((north - south) * 111132)]


def air_config(lat, lon, span=6800):
    dy = span / 2 / 111132
    dx = span / 2 / (111320 * math.cos(math.radians(lat)))
    bounds = [lon-dx, lat-dy, lon+dx, lat+dy]
    offsets = [(-.42, -.36), (-.23, -.18), (0, 0), (.19, .15), (.39, .20)]
    route = [[round(lon+x*dx, 6), round(lat+y*dy, 6)] for x,y in offsets]
    return dict(bounds=bounds, vehicle="plane", startAltitude=480, route=route,
                textureSize=704, gridSize=129)


def scene_config(place):
    slug = place["id"]
    if slug == "ha-long-bay":
        return dict(bounds=[107.045, 20.815, 107.141, 20.889], vehicle="boat",
                    startAltitude=3.2, gridSize=321, textureSize=1100,
                    route=[[107.0945238,20.8409392],[107.0957937,20.8412328],[107.0969365,20.8412328],
                           [107.0975714,20.8409392],[107.0976984,20.8402540],[107.0975714,20.8391772],
                           [107.0969365,20.8378069],[107.0960476,20.8367302],[107.0949048,20.8349683],
                           [107.0936349,20.8337937],[107.0917302,20.8333042],[107.0894444,20.8329127]])
    if slug == "sella-pass":
        return dict(bounds=[11.703, 46.478, 11.827, 46.551], vehicle="car",
                    startAltitude=1.6, gridSize=253, textureSize=3072, route=None)
    if slug == "grand-canyon":
        # A corridor extending north from the South Rim near Mather Point.
        return dict(bounds=[-112.19, 36.025, -112.01, 36.163], vehicle="plane",
                    startAltitude=620, gridSize=253, textureSize=1650,
                    route=[[-112.109,36.068],[-112.105,36.075],[-112.096,36.092],
                           [-112.092,36.11],[-112.081,36.128],[-112.066,36.142]])
    return air_config(place["lat"], place["lon"])


def tile_urls(lat, lon, kind):
    ns = f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}"
    ew = f"{'E' if lon >= 0 else 'W'}{abs(lon):03d}"
    if kind == "color":
        base = "https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021"
        return [f"{base}/{ns}/ESA_WorldCover_10m_2021_v200_{ns}{ew}_S2RGBNIR.tif"]
    urls = []
    for metres, resolution in [(30, 10), (90, 30)]:
        name = f"Copernicus_DSM_COG_{resolution}_{ns}_00_{ew}_00_DEM"
        urls.append(f"https://copernicus-dem-{metres}m.s3.eu-central-1.amazonaws.com/{name}/{name}.tif")
    return urls


def read_cog(url, box, width, height, bands, resampling=Resampling.bilinear):
    for attempt in range(3):
        try:
            with rasterio.open(url) as src:
                return src.read(bands, window=from_bounds(*box, src.transform),
                                out_shape=(len(bands), height, width),
                                resampling=resampling, boundless=True, fill_value=0)
        except rasterio.errors.RasterioIOError as err:
            if "404" in str(err):
                return None
            if attempt == 2:
                raise
            time.sleep(1 + attempt)


def geographic_crop(box, width, height, kind):
    """Partition by integer degree so crops crossing source tiles stay aligned."""
    west, south, east, north = box
    dx, dy = (east - west) / width, (north - south) / height
    bands = [1,2,3] if kind == "color" else [1]
    mosaic = np.zeros((len(bands), height, width), dtype=np.float32)
    urls = []
    for lat in range(math.floor(south), math.ceil(north)):
        y0 = max(0, round((north - lat - 1) / dy))
        y1 = min(height, round((north - lat) / dy))
        for lon in range(math.floor(west), math.ceil(east)):
            x0 = max(0, round((lon - west) / dx))
            x1 = min(width, round((lon + 1 - west) / dx))
            if x0 >= x1 or y0 >= y1:
                continue
            tile_box = [west+x0*dx, north-y1*dy, west+x1*dx, north-y0*dy]
            for url in tile_urls(lat, lon, kind):
                tile = read_cog(url, tile_box, x1-x0, y1-y0, bands)
                if tile is not None:
                    mosaic[:, y0:y1, x0:x1] = tile
                    urls.append(url)
                    break
    return mosaic, urls


def set_landcover(slug, scene):
    if slug == "lemaire-channel":
        return scene
    west,south,east,north = scene["bounds"]
    pixels = min(1536, math.ceil(max(size_metres(scene["bounds"]))/10))
    dx,dy = (east-west)/pixels,(north-south)/pixels
    mask = np.zeros((pixels,pixels), dtype=np.uint8)
    urls = []
    for lat in range(math.floor(south/3)*3,math.ceil(north/3)*3,3):
        for lon in range(math.floor(west/3)*3,math.ceil(east/3)*3,3):
            x0 = max(0,round((lon-west)/dx))
            x1 = min(pixels,round((lon+3-west)/dx))
            y0 = max(0,round((north-lat-3)/dy))
            y1 = min(pixels,round((north-lat)/dy))
            if x0>=x1 or y0>=y1:
                continue
            ns = f"{'N' if lat>=0 else 'S'}{abs(lat):02d}"
            ew = f"{'E' if lon>=0 else 'W'}{abs(lon):03d}"
            url = ("https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
                   f"ESA_WorldCover_10m_2021_v200_{ns}{ew}_Map.tif")
            bounds = [west+x0*dx,north-y1*dy,west+x1*dx,north-y0*dy]
            with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",CURL_CA_BUNDLE=certifi.where(),
                              GDAL_HTTP_CONNECTTIMEOUT="12",GDAL_HTTP_TIMEOUT="40"):
                image = read_cog(url,bounds,x1-x0,y1-y0,[1],Resampling.nearest)
            if image is not None:
                mask[y0:y1,x0:x1] = image[0]
                urls.append(url)
    if not urls:
        return scene
    name = f"{slug}-cover.png"
    Image.fromarray(mask).save(TERRAIN/name,optimize=True)
    scene["landcover"] = f"assets/terrain/{name}"
    source = dict(SAT_SOURCE, name="ESA WorldCover 2021 land cover", tiles=urls,
                  changes="Cropped at nearest-neighbour intervals to place representative vegetation.")
    scene["sources"] = [s for s in scene["sources"] if s["name"] != source["name"]]
    scene["sources"].append(source)
    return scene


def height_grid(bounds, grid):
    west, south, east, north = bounds
    # COG sampling uses pixel centres. Mesh vertices instead include the four bounds.
    half_w = (east-west)/(grid-1)/2
    half_h = (north-south)/(grid-1)/2
    return geographic_crop([west-half_w,south-half_h,east+half_w,north+half_h],
                           grid, grid, "height")


def reflectance_to_rgb(channels):
    # Linear reflectance to sRGB under a common daylight exposure for all three bands.
    linear = np.maximum(channels, 0) * .00029
    srgb = np.where(linear < .0031308, 12.92*linear, 1.055*linear**(1/2.4)-.055)
    return Image.fromarray(np.moveaxis(np.uint8(np.rint(255*np.clip(srgb,0,1))),0,2))


def sella_ortho(base, box):
    # Four quadrants keep WMS image dimensions below the server's request limit.
    w, s, e, n = box
    mx, my = (w+e)/2, (s+n)/2
    half = base.width//2
    tiles = [(0,0,[w,my,mx,n]), (half,0,[mx,my,e,n]),
             (0,half,[w,s,mx,my]),(half,half,[mx,s,e,my])]
    overlay = Image.new("RGBA", base.size)
    for x,y,tilebox in tiles:
        query = dict(REQUEST="GetMap", SERVICE="WMS", VERSION="1.1.1",
                     LAYERS="Aerial-2023-RGB", SRS="CRS:84", STYLES="",
                     WIDTH=half, HEIGHT=half, BBOX=",".join(map(str,tilebox)),
                     FORMAT="image/png", TRANSPARENT="true")
        reply = requests.get(ORTHO_URL, params=query, timeout=75)
        reply.raise_for_status()
        layer = Image.open(BytesIO(reply.content)).convert("RGBA")
        overlay.paste(layer, (x,y))
    # Feather only inside the valid orthophoto footprint, including tile boundaries.
    valid = overlay.getchannel("A")
    weight = valid.filter(ImageFilter.MinFilter(17)).filter(ImageFilter.GaussianBlur(8))
    weight = Image.fromarray(np.minimum(np.asarray(weight), np.asarray(valid)))
    return Image.composite(overlay.convert("RGB"), base, weight)


def sentinel_visual(url, bounds, pixels):
    with rasterio.open(url) as src:
        transform = grid_transform(*bounds, pixels, pixels)
        with WarpedVRT(src, crs="EPSG:4326", transform=transform, width=pixels, height=pixels,
                       resampling=Resampling.bilinear) as crop:
            rgb = crop.read([1,2,3])
    return Image.fromarray(np.moveaxis(rgb,0,2))


def naip_ortho(bounds, pixels):
    west,south,east,north = bounds
    width = pixels // 2
    urls = []
    image = Image.new("RGB", (pixels,pixels))
    for row in range(2):
        for col in range(2):
            tile = [west+(east-west)*col/2, north-(north-south)*(row+1)/2,
                    west+(east-west)*(col+1)/2, north-(north-south)*row/2]
            query = dict(bbox=",".join(map(str,tile)), bboxSR=4326, imageSR=4326,
                         size=f"{width},{width}", format="jpg", compressionQuality=92,
                         adjustAspectRatio="false", f="image")
            for attempt in range(3):
                try:
                    result = requests.get(NAIP_URL+"/exportImage", params=query, timeout=45)
                    result.raise_for_status()
                    break
                except requests.RequestException:
                    if attempt == 2:
                        raise
                    time.sleep(2+attempt)
            part = Image.open(BytesIO(result.content)).convert("RGB")
            if part.size != (width,width):
                raise ValueError(f"Unexpected NAIP tile dimensions {part.size}")
            image.paste(part,(col*width,row*width))
            urls.append(result.url)
    source = dict(name="National Agriculture Imagery Program", url=NAIP_URL,
                  license="Public domain (United States)", licenseUrl=NAIP_URL,
                  credit="USGS, USDA, The National Map: Orthoimagery.",
                  changes="Geographic crop, downsampled and encoded as JPEG.",
                  tiles=urls)
    return image, source


def build(place):
    slug = place["id"]
    config = scene_config(place)
    bounds = config["bounds"]
    grid = config.pop("gridSize")
    pixels = config.pop("textureSize")
    fills = json.loads(Path(__file__).with_name("terrain_sentinel_fills.json").read_text())
    sources = []
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT="45",
                      CURL_CA_BUNDLE=certifi.where(), VSI_CACHE="FALSE"):
        heights, dem_urls = height_grid(bounds, grid)
        if slug in {"grand-canyon", "delicate-arch"}:
            surface, imagery_source = naip_ortho(bounds, 3072)
            sources.append(imagery_source)
        elif slug == "lemaire-channel":
            surface = None
        else:
            reflectance, rgb_urls = geographic_crop(bounds, pixels, pixels, "color")
            if not rgb_urls or not np.any(reflectance):
                raise ValueError(f"No WorldCover imagery for {slug}")
            surface = reflectance_to_rgb(reflectance)
            sources.append(dict(SAT_SOURCE, tiles=rgb_urls))
        if slug in fills:
            url = fills[slug]
            alternate = sentinel_visual(url, bounds, pixels)
            if surface is None:
                surface = alternate
            else:
                missing = Image.fromarray((np.max(reflectance, axis=0) < 2).astype("uint8") * 255)
                surface.paste(alternate, (0,0), missing)
            year = url.split("/")[-4]
            sources.append(dict(name="Sentinel-2 Level-2A true colour", url=url, tiles=[url],
                                credit=f"Contains modified Copernicus Sentinel data ({year}).",
                                license="Copernicus Sentinel Data Legal Notice",
                                licenseUrl="https://dataspace.copernicus.eu/terms-and-conditions",
                                changes="Reprojected to geographic coordinates and cropped."))
    if not dem_urls:
        raise ValueError(f"No public DEM tile for {slug}")
    sources.append(dict(DEM_SOURCE, tiles=dem_urls))
    if slug == "sella-pass":
        surface = sella_ortho(surface, bounds)
        sources.append(ORTHO_SOURCE)
    dem = np.rint(heights[0]).astype("<i2")
    entry = dict(config, size=size_metres(bounds), grid=[grid,grid],
                 heightmap=f"assets/terrain/{slug}.i16", texture=f"assets/terrain/{slug}.jpg", sources=sources)
    set_route(slug, entry)
    set_landcover(slug, entry)
    if slug == "ha-long-bay" and "landcover" in entry:
        # A 30 m radar sample on the edge of a tower can straddle rock and open water.
        # Constrain low mixed pixels in the 10 m mapped water footprint to sea level.
        with Image.open(DIST / entry["landcover"]) as cover:
            sea = np.asarray(cover.resize((grid,grid),Image.Resampling.NEAREST)) == 80
        dem[sea & (dem>0) & (dem<35)] = 0
        for source in sources:
            if source["name"] == DEM_SOURCE["name"]:
                source["changes"] += " Low mixed shoreline samples constrained to the WorldCover open-water extent."
    dem.tofile(TERRAIN / f"{slug}.i16")
    surface.save(TERRAIN / f"{slug}.jpg", quality=89, optimize=True)
    footprints = DIST / "assets" / "footprints" / (slug + ".json")
    if footprints.exists():
        entry["footprints"] = footprints.relative_to(DIST).as_posix()
    settlement = DIST / "assets" / "settlements" / (slug + ".json")
    if settlement.exists():
        entry["settlement"] = settlement.relative_to(DIST).as_posix()
    aerial_manifest = DIST/"assets/orthophotos/sources.json"
    if aerial_manifest.exists():
        aerial = json.loads(aerial_manifest.read_text("utf8")).get(slug)
        if aerial:
            entry["detailTexture"] = f"assets/orthophotos/{slug}.webp"
            entry["sources"].append(aerial["source"])
    core_manifest = DIST / "assets" / "visual-core" / "index.json"
    if core_manifest.exists():
        detail = json.loads(core_manifest.read_text(encoding="utf-8")).get(slug)
        if detail:
            entry["visualCore"] = {name: detail[name] for name in ("grid", "scale")}
    set_overview(DIST, entry)
    entry["elevationRange"] = [int(dem.min()), int(dem.max())]
    return entry


def verify_scenes(places, scenes):
    """Catch missing assets, inverted ranges and passages that cross dry land."""
    if set(scenes) != {place["id"] for place in places}:
        raise ValueError("Terrain IDs do not match the landmark catalogue")
    for slug, scene in scenes.items():
        cols, rows = scene["grid"]
        heights = np.fromfile(DIST / scene["heightmap"], dtype="<i2").reshape(rows,cols)
        if [int(heights.min()), int(heights.max())] != scene["elevationRange"]:
            raise ValueError(f"Elevation metadata mismatch for {slug}")
        with Image.open(DIST / scene["texture"]) as texture:
            texture.verify()
        route = scene["route"]
        west,south,east,north = scene["bounds"]
        if not (len(route) >= 2 and route_metres(route) == scene["distanceMeters"] and
                all(west < x < east and south < y < north for x,y in route)):
            raise ValueError(f"Invalid route in {slug}")
        if scene["vehicle"] != "boat":
            continue
        for start, end in zip(route,route[1:]):
            samples = np.linspace(start,end,max(2,math.ceil(route_metres([start,end])/5)))
            u = (samples[:,0]-west)/(east-west)*(cols-1)
            v = (north-samples[:,1])/(north-south)*(rows-1)
            x = u.astype(int)
            y = v.astype(int)
            fx,fz = u-x,v-y
            north_row = (1-fx)*heights[y,x]+fx*heights[y,x+1]
            south_row = (1-fx)*heights[y+1,x]+fx*heights[y+1,x+1]
            z = (1-fz)*north_row+fz*south_row
            if float(np.max(z)) > .5:
                raise ValueError(f"Cruise crosses land in {slug} near {samples[np.argmax(z)]}")
    print(f"Verified {len(scenes)} local terrain packs and all routes.")


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--places", type=Path, default=DIST / "data" / "places.json")
    args.add_argument("--ids", default="")
    args.add_argument("--workers", type=int, default=4)
    args.add_argument("--missing-only", action="store_true")
    args.add_argument("--verify", action="store_true", help="Check local assets and routes without network access")
    args.add_argument("--cover-only", action="store_true", help="Refresh vegetation masks for existing terrain")
    options = args.parse_args()
    TERRAIN.mkdir(parents=True, exist_ok=True)
    entries = json.loads(INDEX.read_text(encoding="utf-8")) if INDEX.exists() else {}
    selected = set(filter(None, options.ids.split(",")))
    if options.places.exists():
        places = json.loads(options.places.read_text(encoding="utf-8"))
    else:
        places = [{"id":s} for s in ["ha-long-bay","sella-pass","grand-canyon"]]
    if options.verify:
        verify_scenes(places, entries)
        return
    jobs = [p for p in places if (not selected or p["id"] in selected)
            and (not options.missing_only or p["id"] not in entries)]
    errors = []
    with ThreadPoolExecutor(max_workers=options.workers) as pool:
        futures = {(pool.submit(set_landcover,p["id"],entries[p["id"]]) if options.cover_only
                    else pool.submit(build,p)): p["id"] for p in jobs}
        for future in as_completed(futures):
            slug = futures[future]
            try:
                entries[slug] = future.result()
                pending = INDEX.with_suffix(".tmp")
                pending.write_text(json.dumps(entries, ensure_ascii=False, separators=(",",":")),
                                   encoding="utf-8")
                pending.replace(INDEX)
                print("Built", slug, entries[slug]["elevationRange"], flush=True)
            except Exception as err:
                errors.append(slug)
                print("FAILED", slug, repr(err), flush=True)
    if errors:
        raise SystemExit("Could not build " + ", ".join(errors))


if __name__ == "__main__":
    main()
