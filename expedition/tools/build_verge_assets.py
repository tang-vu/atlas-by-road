"""Prepare CC0 Poly Haven ground cover for WebGL using NumPy and Pillow."""
from hashlib import md5
from io import BytesIO
import json
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[1] / "dist/assets/materials"
SIZE = 256


def fetch(url, checksum=None):
    request = Request(url, headers={"User-Agent":"AtlasByRoad/1.0 (atlas.tangvu.dev)"})
    with urlopen(request, timeout=45) as response:
        data = response.read()
    if checksum and md5(data).hexdigest() != checksum:
        raise ValueError(url)
    return data


def specimen(name, node, alpha=True):
    files = json.loads(fetch("https://api.polyhaven.com/files/"+name))
    def item(record):
        return fetch(record["url"], record["md5"])
    gltf = files["gltf"]["1k"]["gltf"]
    model = json.loads(item(gltf))
    data = item(gltf["include"][model["buffers"][0]["uri"]])
    def accessor(index):
        spec = model["accessors"][index]
        view = model["bufferViews"][spec["bufferView"]]
        components = {"SCALAR":1,"VEC2":2,"VEC3":3}[spec["type"]]
        dtype = {5123:"<u2",5125:"<u4",5126:"<f4"}[spec["componentType"]]
        return np.frombuffer(data,dtype,spec["count"]*components,
                             view.get("byteOffset",0)+spec.get("byteOffset",0)).reshape(-1,components)
    def photo(key,mode):
        return Image.open(BytesIO(item(files[key]["1k"]["jpg"]))).convert(mode)
    texture = photo("Diffuse","RGB").convert("RGBA")
    if alpha:
        texture.putalpha(photo("Alpha","L"))
    pieces = model["meshes"][model["nodes"][node]["mesh"]]["primitives"]
    positions,coords,normals,triangles = [],[],[],[]
    offset = 0
    for mesh in pieces:
        attr = mesh["attributes"]
        points = accessor(attr["POSITION"])
        positions.append(points)
        coords.append(accessor(attr["TEXCOORD_0"]))
        normals.append(accessor(attr["NORMAL"]))
        triangles.append(accessor(mesh["indices"]).reshape(-1,3).astype(int)+offset)
        offset += len(points)
    return tuple(np.concatenate(values) for values in [positions,coords,normals,triangles]) + (texture,)


def portrait(model, angle):
    vertices, uv, normals, faces, texture = model
    width = np.ptp(vertices[:,[0,2]],axis=0).max()*1.04
    height = np.ptp(vertices[:,1])*1.04
    v = vertices - (vertices.min(axis=0)+vertices.max(axis=0))/2
    # Orthographic views of the same plant share an anchor at ground level.
    right = np.array([np.cos(angle),0,np.sin(angle)])
    front = np.cross(right,[0,1,0])
    pixels = np.stack([(v@right/width+.5)*SIZE,(.5-v[:,1]/height)*SIZE,v@front],axis=1)
    texels = np.asarray(texture)
    output = np.zeros((SIZE,SIZE,4),dtype=np.uint8)
    depth = np.full((SIZE,SIZE),-np.inf)
    light = np.clip(.65+.28*normals[:,1]+.17*abs(normals@front),.48,1.08)
    for indices in faces:
        a,b,c = pixels[indices]
        minx,miny = np.maximum(0,np.floor(np.minimum(np.minimum(a,b),c)[:2])).astype(int)
        maxx,maxy = np.minimum(SIZE-1,np.ceil(np.maximum(np.maximum(a,b),c)[:2])).astype(int)
        if minx>maxx or miny>maxy:
            continue
        y,x = np.mgrid[miny:maxy+1,minx:maxx+1]
        det = (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
        if abs(det)<1e-8:
            continue
        bx = ((x+.5-a[0])*(c[1]-a[1])-(y+.5-a[1])*(c[0]-a[0]))/det
        cx = ((b[0]-a[0])*(y+.5-a[1])-(b[1]-a[1])*(x+.5-a[0]))/det
        weights = np.stack([1-bx-cx,bx,cx],axis=-1)
        z = weights@pixels[indices,2]
        coord = (weights@uv[indices])%1
        colour = texels[(coord[:,:,1]*texture.height).astype(int),(coord[:,:,0]*texture.width).astype(int)]
        use = (weights.min(axis=-1)>=0)&(z>depth[y,x])&(colour[:,:,3]>72)
        depth[y[use],x[use]] = z[use]
        lit = colour.copy()
        lit[:,:,:3] = np.clip(colour[:,:,:3]*(weights@light[indices])[:,:,None],0,255)
        output[y[use],x[use]] = lit[use]
    return Image.fromarray(output)


def stone():
    pos,uv,norm,faces,tex = specimen("rock_07",0,False)
    # Cluster vertices at pebble scale, retaining UV islands on opposite faces.
    cells = np.floor((pos-pos.min(axis=0))/np.ptp(pos,axis=0).max()*8)
    keys = np.column_stack([cells,np.floor(uv*6)])
    _, inverse = np.unique(keys,axis=0,return_inverse=True)
    count = np.bincount(inverse)[:,None]
    def average(attr):
        acc = np.zeros((len(count),attr.shape[1]))
        np.add.at(acc,inverse,attr)
        return acc/count
    v = average(pos)
    v -= [v[:,0].mean(),v[:,1].min(),v[:,2].mean()]
    v /= np.ptp(v,axis=0).max()
    indices = inverse[faces]
    indices = indices[(indices[:,0]!=indices[:,1])&(indices[:,0]!=indices[:,2])&(indices[:,1]!=indices[:,2])]
    mesh = dict(position=np.round(v,4).flatten().tolist(), uv=np.round(average(uv),4).flatten().tolist(),
                index=indices.flatten().tolist())
    (OUT/"verge-stone.json").write_text(json.dumps(mesh,separators=(",",":")),encoding="utf8")
    tex.convert("RGB").resize((512,512),Image.Resampling.LANCZOS).save(OUT/"verge-stone.webp",quality=85)


if __name__ == "__main__":
    sheet = Image.new("RGBA",(4*SIZE,2*SIZE))
    for column,(name,node) in enumerate([("grass_medium_01",9),("wild_rooibos_bush",0),("shrub_03",0),("shrub_02",1)]):
        model = specimen(name,node)
        for row,angle in enumerate([0,np.pi/2]):
            sheet.paste(portrait(model,angle),(column*SIZE,row*SIZE))
    sheet.save(OUT/"ground-cover.webp",quality=91,method=6)
    stone()
