"""Make periodic surface swatches from credited photographs of the 46 sites.

Boxes are fractions of the existing uncropped lookout photos, measured from
the upper left. The scale is representative, in metres per repeat.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

DIST=Path(__file__).resolve().parents[1]/"dist"
SAMPLES={
    "ha-long-bay":("canopy",42,(.11,.588,.235,.684)),
    "grand-canyon":("rock",110,(.645,.269,.80,.425)),
    "sella-pass":("rock",70,(.334,.169,.527,.33)),
    "mount-fuji":("rock",140,(.38,.568,.62,.681)),
    "borobudur":("masonry",5,(.28,.398,.372,.503)),
    "bagan":("canopy",75,(.574,.59,.715,.747)),
    "taj-mahal":("ground",14,(.057,.54,.26,.567)),
    "angkor-wat":("masonry",8,(.17,.48,.26,.505)),
    "sigiriya":("rock",34,(.385,.36,.581,.453)),
    "great-wall":("canopy",38,(.545,.705,.718,.861)),
    "bromo":("rock",85,(.604,.558,.765,.725)),
    "victoria-falls":("canopy",28,(.810,.603,.897,.709)),
    "petra":("rock",18,(.058,.334,.157,.602)),
    "pyramids":("masonry",23,(.35,.492,.445,.628)),
    "table-mountain":("rock",110,(.393,.473,.559,.542)),
    "sossusvlei":("sand",52,(.249,.36,.415,.537)),
    "kilimanjaro":("ground",23,(.033,.845,.238,.97)),
    "ait-benhaddou":("sand",10,(.64,.846,.855,.953)),
    "lalibela":("rock",9,(.041,.658,.143,.794)),
    "meteora":("rock",33,(.255,.407,.348,.568)),
    "mont-saint-michel":("masonry",7,(.402,.807,.528,.838)),
    "avenue-baobabs":("sand",4,(.581,.932,.632,.995)),
    "matterhorn":("rock",55,(.54,.515,.635,.656)),
    "plitvice":("canopy",15,(.655,.239,.753,.332)),
    "neuschwanstein":("canopy",22,(.024,.843,.184,.978)),
    "giants-causeway":("rock",8,(.39,.584,.603,.827)),
    "niagara":("canopy",32,(.053,.393,.222,.458)),
    "pitons":("canopy",36,(.223,.382,.438,.552)),
    "gullfoss":("ground",18,(.779,.472,.968,.69)),
    "chichen-itza":("masonry",9,(.385,.59,.493,.81)),
    "moraine-lake":("rock",65,(.38,.32,.55,.499)),
    "tikal":("canopy",18,(.184,.425,.294,.518)),
    "salar-uyuni":("sand",15,(.10,.824,.362,.974)),
    "delicate-arch":("rock",10,(.728,.385,.797,.573)),
    "machu-picchu":("rock",44,(.468,.178,.524,.478)),
    "perito-moreno":("ice",26,(.418,.566,.669,.761)),
    "iguazu":("canopy",23,(.489,.665,.598,.761)),
    "torres-paine":("rock",63,(.387,.379,.558,.499)),
    "rano-raraku":("ground",10,(.598,.692,.687,.815)),
    "twelve-apostles":("rock",15,(.788,.362,.92,.463)),
    "bora-bora":("canopy",52,(.688,.458,.793,.536)),
    "whitehaven":("sand",8,(.084,.869,.304,.977)),
    "milford-sound":("canopy",42,(.055,.207,.203,.433)),
    "uluru":("rock",33,(.471,.61,.586,.725)),
    "geirangerfjord":("canopy",30,(.847,.549,.978,.746)),
    "lemaire-channel":("ice",40,(.123,.481,.242,.546)),
}


def seamless(image):
    # Periodic-plus-smooth decomposition removes opposite-border discontinuities
    # without mirroring mountain strata or making clusters of identical crowns.
    a=np.array(image.resize((256,256),Image.Resampling.LANCZOS),dtype=float)
    b=np.zeros_like(a)
    b[0]=a[-1]-a[0]
    b[-1]=-b[0]
    b[:,0]+=a[:,-1]-a[:,0]
    b[:,-1]+=a[:,0]-a[:,-1]
    c=2*np.cos(2*np.pi*np.arange(256)/256)
    denom=c[:,None]+c[None,:]-4
    denom[0,0]=1
    smooth=np.fft.ifft2(np.fft.fft2(b,axes=(0,1))/denom[:,:,None],axes=(0,1)).real
    return Image.fromarray(np.rint(np.clip(a-smooth,0,255)).astype("uint8"))


if __name__=="__main__":
    output=DIST/"assets/field-materials"
    output.mkdir(exist_ok=True)
    places=json.loads((DIST/"data/places.json").read_text("utf8"))
    assert set(SAMPLES)=={p["id"] for p in places}
    sources={}
    for place in places:
        slug=place["id"]
        kind,scale,rect=SAMPLES[slug]
        with Image.open(DIST/"assets/places"/(slug+".webp")) as im:
            bounds=[round(v*im.size[i%2]) for i,v in enumerate(rect)]
            tile=seamless(im.convert("RGB").crop(bounds))
        tile.save(output/(slug+".webp"),quality=90,method=6)
        p=place["photo"]
        mean=np.mean((np.asarray(tile,dtype=float)/255)**2.2,axis=(0,1))
        sources[slug]=dict(kind=kind,metres=scale,mean=np.round(mean,5).tolist(),crop=rect,
                           title=p["title"],author=p["author"],source=p["url"],license=p["license"],
                           licenseUrl=p["licenseUrl"],changes="Cropped, made periodic and compressed as a representative material.")
    (output/"index.json").write_text(json.dumps(sources,ensure_ascii=False,indent=2),encoding="utf8")
