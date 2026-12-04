"""Crop national aerial photography to the existing route footprints (Pillow)."""
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
import math
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlencode

from PIL import Image, ImageChops, ImageFilter

DIST=Path(__file__).resolve().parents[1]/"dist"
SIZE=3072
SERVICES={
    "matterhorn":("https://wms.geo.admin.ch/","ch.swisstopo.swissimage","Federal Office of Topography swisstopo · SWISSIMAGE",
                  "https://www.swisstopo.admin.ch/en/terms-of-use","swisstopo open government data"),
    "mont-saint-michel":("https://data.geopf.fr/wms-r","ORTHOIMAGERY.ORTHOPHOTOS","IGN France · Orthophotographie",
                         "https://www.etalab.gouv.fr/licence-ouverte-open-licence/","Licence Ouverte 2.0"),
    "neuschwanstein":("https://geoservices.bayern.de/od/wms/dop/v1/dop40","by_dop40c",
                      "Bayerische Vermessungsverwaltung · Digitales Orthophoto",
                      "https://creativecommons.org/licenses/by/4.0/","CC BY 4.0"),
    "niagara":("https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer",
               "NAIP","USGS, USDA, The National Map · National Agriculture Imagery Program",
               "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer","Public domain (United States)"),
    "mount-fuji":("https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto","GSI",
                  "Geospatial Information Authority of Japan · GSI seamless aerial photographs",
                  "https://www.gsi.go.jp/ENGLISH/page_e30236.html","GSI website terms of use"),
}


def download(url):
    data=subprocess.check_output(["curl","--fail","--silent","--show-error","--location",
        "--max-time","45","--retry","2","--user-agent","AtlasByRoad/1.0 (atlas.tangvu.dev)",url])
    return Image.open(BytesIO(data)).convert("RGBA")


def merc(lon,lat):
    return 6378137*math.radians(lon), 6378137*math.asinh(math.tan(math.radians(lat)))


def mosaic(slug,box):
    service,layer,*_=SERVICES[slug]
    w,s,e,n=box
    left,bottom=merc(w,s)
    right,top=merc(e,n)
    urls=[]
    if layer=="GSI":
        zoom=16
        pixels=256*2**zoom
        radius=6378137*math.pi
        x0,y0=(1+left/radius)*pixels/2,(1-top/radius)*pixels/2
        x1,y1=(1+right/radius)*pixels/2,(1-bottom/radius)*pixels/2
        ix,iy=math.floor(x0/256),math.floor(y0/256)
        coords=[(x,y) for y in range(iy,math.ceil(y1/256)) for x in range(ix,math.ceil(x1/256))]
        urls=[f"{service}/{zoom}/{x}/{y}.jpg" for x,y in coords]
        sheet=Image.new("RGBA",((math.ceil(x1/256)-ix)*256,(math.ceil(y1/256)-iy)*256))
        with ThreadPoolExecutor(4) as pool:
            for (x,y),tile in zip(coords,pool.map(download,urls)):
                sheet.paste(tile,((x-ix)*256,(y-iy)*256))
        sheet=sheet.resize((SIZE,SIZE),Image.Resampling.LANCZOS,box=(x0-256*ix,y0-256*iy,x1-256*ix,y1-256*iy))
    else:
        sheet=Image.new("RGBA",(SIZE,SIZE))
        # Small WMS requests stay within published image-size limits.
        for row in range(2):
            for col in range(2):
                bounds=[left+(right-left)*col/2,top-(top-bottom)*(row+1)/2,
                        left+(right-left)*(col+1)/2,top-(top-bottom)*row/2]
                bbox=",".join(f"{v:.5f}" for v in bounds)
                params=dict(SERVICE="WMS",VERSION="1.3.0",REQUEST="GetMap",LAYERS=layer,STYLES="",
                            CRS="EPSG:3857",BBOX=bbox,WIDTH=SIZE//2,HEIGHT=SIZE//2,FORMAT="image/jpeg")
                if layer=="NAIP":
                    params=dict(bbox=bbox,bboxSR=3857,imageSR=3857,size=f"{SIZE//2},{SIZE//2}",
                                format="png32",adjustAspectRatio="false",f="image")
                url=service+("/exportImage" if layer=="NAIP" else "")+"?"+urlencode(params)
                tile=download(url)
                if tile.size!=(SIZE//2,SIZE//2):
                    raise ValueError(f"Unexpected imagery dimensions for {slug}")
                sheet.paste(tile,(col*SIZE//2,row*SIZE//2))
                urls.append(url)
                print(slug,"tile",len(urls),flush=True)
    # Convert equally spaced Mercator rows into the latitude rows of the DEM.
    strips=[]
    for y in range(0,SIZE,48):
        def source_y(row):
            return (top-merc(0,n+(s-n)*row/SIZE)[1])/(top-bottom)*SIZE
        a,b=source_y(y),source_y(y+48)
        strips.append(((0,y,SIZE,y+48),(0,a,0,b,SIZE,b,SIZE,a)))
    return sheet.transform((SIZE,SIZE),Image.Transform.MESH,strips,Image.Resampling.BICUBIC),urls


if __name__=="__main__":
    path=DIST/"assets/terrain/scenes.json"
    scenes=json.loads(path.read_text("utf8"))
    folder=DIST/"assets/orthophotos"
    folder.mkdir(exist_ok=True)
    catalog=folder/"sources.json"
    manifest=json.loads(catalog.read_text("utf8")) if catalog.exists() else {}
    selected=set(sys.argv[1:]) or SERVICES.keys()
    if selected-SERVICES.keys():
        raise ValueError("Unknown aerial survey")
    for slug,(url,layer,credit,licence_url,licence) in SERVICES.items():
        if slug not in selected:
            continue
        scene=scenes[slug]
        high,urls=mosaic(slug,scene["bounds"])
        r,g,b,alpha=high.split()
        # White/transparent or black no-data outside a national acquisition
        # gives way to the existing satellite survey at international boundaries.
        valid=ImageChops.lighter(ImageChops.lighter(r,g),b).point(lambda x: 255 if x>3 else 0)
        white=ImageChops.darker(ImageChops.darker(r,g),b).point(lambda x: 255 if x<254 else 0)
        valid=ImageChops.darker(alpha,ImageChops.darker(valid,white)).filter(ImageFilter.MinFilter(3))
        coverage=sum(valid.histogram()[128:])/(SIZE*SIZE)
        if coverage<.12:
            raise ValueError(f"Insufficient photographic coverage at {slug}")
        base=Image.open(DIST/scene["texture"]).convert("RGB").resize((SIZE,SIZE),Image.Resampling.LANCZOS)
        aerial=high.convert("RGB")
        if coverage<.97:
            # Retain fine roads and buildings up to the survey boundary. Blend
            # the acquisition's broad colour change over the next few hundred metres.
            coarse_mask=valid.resize((192,192),Image.Resampling.BOX)
            coarse_mask=coarse_mask.filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(3))
            weight=coarse_mask.resize(base.size,Image.Resampling.BILINEAR)
            detail=base.copy()
            detail.paste(aerial,mask=valid)
            def low_pass(image):
                return image.resize((96,96),Image.Resampling.BOX).resize(base.size,Image.Resampling.BICUBIC)
            shift=ImageChops.subtract(low_pass(base),low_pass(detail),scale=2,offset=128)
            matched=ImageChops.add(aerial,shift,offset=-128)
            aerial=Image.composite(aerial,matched,weight)
            valid=ImageChops.darker(valid,weight.point(lambda x:min(255,x*2)))
        base.paste(aerial,mask=valid.filter(ImageFilter.GaussianBlur(1)))
        base.save(folder/(slug+".webp"),quality=88,method=6)
        source=dict(name=credit,url=url if layer!="GSI" else "https://maps.gsi.go.jp/help/use.html",credit=credit,
                    license=licence,licenseUrl=licence_url,changes="Cropped, reprojected, and resampled by Atlas by Road.",
                    tiles=["assets/orthophotos/sources.json"])
        manifest[slug]=dict(source=source,bounds=scene["bounds"],coverage=round(coverage,4),requests=urls)
        scene["detailTexture"]="assets/orthophotos/"+slug+".webp"
        scene["sources"]=[s for s in scene["sources"] if s["name"]!=credit]+[source]
        print(slug,round(coverage,4),flush=True)
    catalog.write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf8")
    path.write_text(json.dumps(scenes,ensure_ascii=False,separators=(",",":")),encoding="utf8")
