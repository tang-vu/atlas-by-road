"""Render multi-angle tree impostors from CC0 Poly Haven models.

Requires ModernGL, NumPy, Pillow and an OpenGL context. No model or web
service is needed at runtime. Each square has the same orthographic scale.
"""
from io import BytesIO
import json
import math
from pathlib import Path
from urllib.request import Request, urlopen

import moderngl
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[1]/"dist/assets/terrain"
SPECIMENS = [("fir_tree_01",2),("fir_tree_01",1),("tree_small_02",0),("island_tree_01",0)]
SIZE, DIRECTIONS = 192, 8
ELEVATIONS = (0,28,56,84)
VERTEX = """
#version 330
uniform mat4 projection, sunlight;
in vec3 position, normal;
in vec2 uv;
out vec2 coords;
out vec3 n, shadowPoint;
void main() {
    gl_Position=projection*vec4(position,1);
    shadowPoint=(sunlight*vec4(position,1)).xyz*.5+.5;
    coords=uv;
    n=normal;
}
"""
FRAGMENT = """
#version 330
uniform sampler2D diffuse, shadowMap;
uniform bool depthOnly;
in vec2 coords;
in vec3 n, shadowPoint;
out vec4 color;
void main() {
    vec4 leaf=texture(diffuse,coords);
    if(leaf.a<.36) discard;
    if(depthOnly){color=vec4(1); return;}
    float available = 0.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) {
        available += step(shadowPoint.z-.0018,texture(shadowMap,shadowPoint.xy+vec2(x,y)/750.).r)/9.;
    }
    float sky=.71+.16*max(normalize(n).y,0.)+.20*available;
    color=vec4(leaf.rgb*sky,1.);
}
"""


def read(url, interval=None):
    headers={"User-Agent":"AtlasByRoad/1.0 (atlas.tangvu.dev)"}
    if interval:
        headers["Range"]=f"bytes={interval[0]}-{interval[1]-1}"
    with urlopen(Request(url,headers=headers),timeout=90) as res:
        data=res.read()
        if interval and res.status==200:
            data=data[interval[0]:interval[1]]
        if interval and len(data)!=interval[1]-interval[0]:
            raise ValueError("Incomplete model range")
        return data


def projection(center,diameter,yaw,elevation):
    yaw,pitch=math.radians(yaw),math.radians(elevation)
    eye=np.array([math.sin(yaw)*math.cos(pitch),math.sin(pitch),math.cos(yaw)*math.cos(pitch)])
    right=np.array([math.cos(yaw),0,-math.sin(yaw)])
    axes=np.stack([right,np.cross(eye,right),-eye])*2/diameter
    matrix=np.eye(4)
    matrix[:3,:3]=axes
    matrix[:3,3]=-axes@center
    return matrix.T.astype("f4").tobytes()


def render(ctx,program,frame,depth,shadow_fbo,spec,node):
    files=json.loads(read("https://api.polyhaven.com/files/"+spec))
    gltf=files["gltf"]["1k"]["gltf"]
    model=json.loads(read(gltf["url"]))
    mesh=model["meshes"][model["nodes"][node]["mesh"]]
    primitives=mesh["primitives"]
    selected=[a for p in primitives for a in [p["indices"],*p["attributes"].values()]]
    views=[model["bufferViews"][model["accessors"][a]["bufferView"]] for a in selected]
    start=min(v.get("byteOffset",0) for v in views)
    end=max(v.get("byteOffset",0)+v["byteLength"] for v in views)
    blob=read(gltf["include"][model["buffers"][0]["uri"]]["url"],(start,end))
    items,resources=[],[]
    lo=np.full(3,np.inf)
    hi=-lo
    def array(index):
        a=model["accessors"][index]
        view=model["bufferViews"][a["bufferView"]]
        kind={5126:"<f4",5123:"<u2",5125:"<u4"}[a["componentType"]]
        width={"SCALAR":1,"VEC2":2,"VEC3":3}[a["type"]]
        return np.frombuffer(blob,kind,width*a["count"],view.get("byteOffset",0)+a.get("byteOffset",0)-start).reshape(-1,width)
    for p in primitives:
        attr=p["attributes"]
        points=array(attr["POSITION"])
        lo=np.minimum(lo,points.min(axis=0))
        hi=np.maximum(hi,points.max(axis=0))
        uv=array(attr["TEXCOORD_0"]) if "TEXCOORD_0" in attr else np.zeros((len(points),2))
        vbo=ctx.buffer(np.column_stack((points,array(attr["NORMAL"]),uv)).astype("f4"))
        indices=array(p["indices"])
        ibo=ctx.buffer(indices)
        vao=ctx.vertex_array(program,[(vbo,"3f 3f 2f","position","normal","uv")],ibo,indices.dtype.itemsize)
        mat=model["materials"][p["material"]]
        index=mat["pbrMetallicRoughness"]["baseColorTexture"]["index"]
        path=model["images"][model["textures"][index]["source"]]["uri"]
        image=Image.open(BytesIO(read(gltf["include"][path]["url"]))).convert("RGBA")
        if mat.get("alphaMode") in ("BLEND","MASK"):
            key="twig_alpha" if "twig" in path else "leaves_alpha"
            alpha=Image.open(BytesIO(read(files[key]["1k"]["jpg"]["url"]))).convert("L")
            image.putalpha(alpha)
        texture=ctx.texture(image.size,4,image.tobytes())
        texture.build_mipmaps()
        items.append((vao,texture))
        resources.extend([vao,ibo,vbo,texture])
    centre=(lo+hi)/2
    diameter=0.
    for p in primitives:
        diameter=max(diameter,np.max(np.linalg.norm(array(p["attributes"]["POSITION"])-centre,axis=1))*2.03)
    sunlight=projection(centre,diameter,310,62)
    program["sunlight"].write(sunlight)
    program["projection"].write(sunlight)
    program["depthOnly"].value=True
    shadow_fbo.use()
    shadow_fbo.clear()
    for vao,texture in items:
        texture.use(0)
        vao.render()
    program["depthOnly"].value=False
    frame.use()
    depth.use(1)
    sheet=Image.new("RGBA",(SIZE*DIRECTIONS,SIZE*len(ELEVATIONS)))
    for row,angle in enumerate(ELEVATIONS):
        for col in range(DIRECTIONS):
            program["projection"].write(projection(centre,diameter,360*col/DIRECTIONS,angle))
            frame.clear(0,0,0,0)
            for vao,texture in items:
                texture.use(0)
                vao.render()
            image=Image.frombytes("RGBA",frame.size,frame.read(components=4)).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            sheet.paste(image.resize((SIZE,SIZE),Image.Resampling.LANCZOS),(col*SIZE,row*SIZE))
    for item in resources:
        item.release()
    return sheet,round(diameter/(hi[1]-lo[1]),5)


if __name__=="__main__":
    ctx=moderngl.create_standalone_context()
    ctx.enable(moderngl.DEPTH_TEST)
    program=ctx.program(vertex_shader=VERTEX,fragment_shader=FRAGMENT)
    program["diffuse"].value=0
    program["shadowMap"].value=1
    frame=ctx.simple_framebuffer((SIZE*2,SIZE*2),components=4)
    depth=ctx.depth_texture((1024,1024))
    depth.compare_func=""
    shadow_fbo=ctx.framebuffer(depth_attachment=depth)
    atlas=Image.new("RGBA",(DIRECTIONS*SIZE,len(ELEVATIONS)*len(SPECIMENS)*SIZE))
    scales=[]
    for i,(spec,node) in enumerate(SPECIMENS):
        sheet,scale=render(ctx,program,frame,depth,shadow_fbo,spec,node)
        atlas.paste(sheet,(0,i*len(ELEVATIONS)*SIZE))
        scales.append(scale)
        print(spec,node,scale,flush=True)
    atlas.save(OUT/"tree-views.webp",quality=87,method=6)
    (OUT/"tree-views.json").write_text(json.dumps(dict(diameters=scales)),encoding="utf8")
