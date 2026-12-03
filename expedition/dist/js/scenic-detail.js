import * as T from 'three';

// Real-world cover determines the habitat. Individual trunks and crowns are representative.
const forestClasses = new Set([10, 95]);
const groundClasses = new Set([20, 30, 90]);
const canopyFile = 'assets/terrain/canopies.webp';

function pixelsAt(image, dimension) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = dimension;
  const ctx = canvas.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image,0,0,dimension,dimension);
  const bytes = ctx.getImageData(0,0,dimension,dimension).data;
  return {bytes, index(u,v) {
    const x = T.MathUtils.clamp(Math.floor(u*dimension),0,dimension-1);
    const y = T.MathUtils.clamp(Math.floor(v*dimension),0,dimension-1);
    return 4*(y*dimension+x);
  }};
}

function randomFor(key) {
  let state = 2166136261;
  for(const ch of key) state = Math.imul(state ^ ch.charCodeAt(0),16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Each card has a perpendicular partner showing a different render of the same tree.
function canopyGeometry() {
  const vertices = [-.5,0,0, .5,0,0, .5,1,0, -.5,1,0, 0,0,-.5, 0,0,.5, 0,1,.5, 0,1,-.5];
  const uv = [0,0,1,0,1,1,0,1,0,0,1,0,1,1,0,1];
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute('treeSide',new T.Float32BufferAttribute([0,0,0,0,1,1,1,1],1));
  geometry.setIndex([0,1,2,0,2,3,4,5,6,4,6,7]);
  return geometry;
}

function routedArea(route, random) {
  const spans = [];
  let length = 0;
  for(let i=1;i<route.length;i++) {
    const from = route[i-1], to = route[i];
    const dx = to.x-from.x, dz = to.z-from.z, metres = Math.hypot(dx,dz);
    if(metres < .01) continue;
    spans.push({from,dx,dz,metres,begin:length});
    length += metres;
  }
  return (minOffset, maxOffset) => {
    const at = random()*length;
    const span = spans.find(item => at<item.begin+item.metres) || spans.at(-1);
    const t = (at-span.begin)/span.metres;
    const side = (minOffset+(maxOffset-minOffset)*random())*(random()<.5?-1:1);
    return [span.from.x+t*span.dx-side*span.dz/span.metres,span.from.z+t*span.dz+side*span.dx/span.metres];
  };
}

function roadBuffer(route) {
  const cells = new Map();
  const key = (x,z) => Math.floor(x/16)+','+Math.floor(z/16);
  for(let i=1;i<route.length;i++) {
    const a=route[i-1], b=route[i], steps=Math.ceil(a.distanceTo(b)/4);
    for(let j=0;j<steps;j++) {
      const x=T.MathUtils.lerp(a.x,b.x,j/steps),z=T.MathUtils.lerp(a.z,b.z,j/steps);
      const k=key(x,z);
      if(!cells.has(k))cells.set(k,[]);
      cells.get(k).push([x,z]);
    }
  }
  return (x,z) => {
    for(let row=-1;row<=1;row++)for(let col=-1;col<=1;col++){
      const bucket=cells.get(key(x+col*16,z+row*16));
      if(bucket?.some(([ax,az])=>(ax-x)**2+(az-z)**2<7.2**2))return true;
    }
    return false;
  };
}

function grassGeometry() {
  const random=randomFor('alpine-verge'), positions=[], colors=[];
  for(let i=0;i<14;i++) {
    const az=random()*Math.PI*2, dx=Math.cos(az), dz=Math.sin(az);
    const spread=random()*.33, x=dx*spread, z=dz*spread;
    const width=.027+random()*.024, h=.20+random()*.48, bend=.06+random()*.22;
    const points=[[x-dz*width,0,z+dx*width],[x+dz*width,0,z-dx*width],
      [x+dx*bend*.32-dz*width*.56,h*.62,z+dz*bend*.32+dx*width*.56],
      [x+dx*bend*.32+dz*width*.56,h*.62,z+dz*bend*.32-dx*width*.56],
      [x+dx*bend,h,z+dz*bend]];
    for(const k of [0,1,2,2,1,3,2,3,4]) {
      positions.push(...points[k]);
      const light=k<2?.45:k===4?1:.83;
      colors.push(light*.14,light*.19,light*.055);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geometry;
}

export async function addVegetation(group, scene, terrainTexture, loader, route, terrain, surface, sky, golden, visualGround) {
  if(!scene.landcover)return;
  const cover = pixelsAt(surface.cover.image, surface.cover.image.width);
  const lighting = pixelsAt(surface.light.image, surface.light.image.width);
  const colour=pixelsAt(terrainTexture.image,256);
  const [width,depth]=scene.size;
  const [columns,rows]=scene.grid,points=terrain.attributes.position;
  // Read the final graded triangle plane, including the approach to a switchback.
  function ground(x,z) {
    if(visualGround)return visualGround(x,z);
    const u=T.MathUtils.clamp((x/width+.5)*(columns-1),0,columns-1);
    const v=T.MathUtils.clamp((z/depth+.5)*(rows-1),0,rows-1);
    const i=Math.min(columns-2,Math.floor(u)),j=Math.min(rows-2,Math.floor(v));
    const fx=u-i, fz=v-j, a=i+j*columns;
    const b=points.getY(a+columns),d=points.getY(a+1);
    if(fx+fz<=1)return points.getY(a)*(1-fx-fz)+b*fz+d*fx;
    return b*(1-fx)+d*(1-fz)+points.getY(a+columns+1)*(fx+fz-1);
  }
  const random=randomFor(scene.heightmap);
  const nearRoute=routedArea(route,random);
  const driving=scene.vehicle==='car', cruising=scene.vehicle==='boat';
  const isRoad=driving?roadBuffer(route):()=>false;
  const karst=scene.heightmap.endsWith('/ha-long-bay.i16');
  const alpine=scene.heightmap.endsWith('/sella-pass.i16');
  const conifers=alpine || /(?:moraine-lake|matterhorn|grand-canyon|geirangerfjord|neuschwanstein)/.test(scene.heightmap);
  const small=window.matchMedia('(pointer:coarse)').matches;
  const limit=karst?(small?7200:13500):(small?2800:4700);
  const trees=[];
  function habitat(x,z) {
    const u=x/width+.5,v=z/depth+.5;
    if(u<.01||u>.99||v<.01||v>.99)return 0;
    return cover.bytes[cover.index(u,v)];
  }
  function addTree(x,z) {
    const type=habitat(x,z);
    if(!forestClasses.has(type) || isRoad(x,z))return;
    const y=ground(x,z);
    if(cruising && y<3.4)return;
    const slope=Math.hypot(ground(x+7,z)-ground(x-7,z),ground(x,z+7)-ground(x,z-7))/14;
    if(slope>(karst?1.42:1.05))return;
    const pixel=colour.index(x/width+.5,z/depth+.5);
    const [r,g,b]=colour.bytes.subarray(pixel,pixel+3);
    if(r>195&&g>193&&b>188 || g<r*.74 || g<b*.83)return;
    const height=karst?6.5+random()*9:alpine?4+random()*8.5:7+random()*12;
    const kind=(conifers ? 0 : 2)+Number(random()>(karst?.27:.50));
    const u=x/width+.5,v=z/depth+.5;
    const pixelLight=lighting.index(u,v);
    const skyline=lighting.bytes[pixelLight+(golden?2:1)]/255;
    const visible=T.MathUtils.smoothstep(Math.asin(sky.sun[1])/(Math.PI/2),skyline-.045,skyline+.045);
    const openness=lighting.bytes[pixelLight]/255;
    const shade=(.74+.38*random())*(.74+.26*visible)*(.79+.21*openness)*(golden?.83:1.);
    // Use the mapped canopy colour to break up stands, keeping the photographed leaves visible.
    const treeTone=[.74+.26*r/Math.max(g,65),.88+.14*g/150,.73+.23*b/Math.max(g,65)];
    trees.push({x,y:y-height*(karst?.21:.09),z,azimuth:random()*Math.PI,height,
      width:height*(karst?1.04+random()*.62:.72+random()*.44),kind,shade,treeTone});
  }
  if(karst) {
    // A jittered stand follows the observed continuous canopy around this narrow waterway.
    const xs=route.map(p=>p.x),zs=route.map(p=>p.z),margin=1050,step=small?15:11;
    for(let z=Math.min(...zs)-margin;z<Math.max(...zs)+margin&&trees.length<limit;z+=step){
      for(let x=Math.min(...xs)-margin;x<Math.max(...xs)+margin&&trees.length<limit;x+=step){
        addTree(x+(random()-.5)*step,z+(random()-.5)*step);
      }
    }
  }
  for(let i=0;i<3500 && trees.length<limit;i++) {
    const position = random()<.72 ? nearRoute(driving?10:30,cruising?900:600)
      : [(random()-.5)*width,(random()-.5)*depth];
    if(!forestClasses.has(habitat(...position)))continue;
    const radius=20+random()*56,count=8+Math.floor(random()*23);
    for(let j=0;j<count && trees.length<limit;j++) {
      const azimuth=random()*Math.PI*2, r=radius*Math.sqrt(random());
      addTree(position[0]+r*Math.cos(azimuth),position[1]+r*Math.sin(azimuth));
    }
  }
  if(trees.length) {
    surface.canopy=canopyShadow(trees,width,depth,sky,small);
    const atlas=await loader.loadAsync(canopyFile);
    atlas.colorSpace=T.SRGBColorSpace;
    const geometry=canopyGeometry();
    const choices=Float32Array.from(trees.map(tree=>tree.kind));
    geometry.setAttribute('treeKind',new T.InstancedBufferAttribute(choices,1));
    const material=new T.MeshBasicMaterial({map:atlas,alphaTest:.38,side:T.DoubleSide,alphaToCoverage:true});
    material.onBeforeCompile=shader=>{
      shader.vertexShader='attribute float treeKind; attribute float treeSide; varying float crownHeight;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncrownHeight=position.y;');
      shader.fragmentShader='varying float crownHeight;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        diffuseColor.rgb*=mix(vec3(.48,.54,.53),vec3(1.04,1.03,.96),smoothstep(.06,.88,crownHeight));
      `);
      shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
        #include <uv_vertex>
        vMapUv = (vMapUv + vec2(treeKind, treeSide)) / vec2(4.0,2.0);
      `);
    };
    const mesh=new T.InstancedMesh(geometry,material,trees.length),object=new T.Object3D();
    trees.forEach((tree,index)=>{
      object.position.set(tree.x,tree.y,tree.z);
      object.rotation.y=tree.azimuth;
      object.scale.set(tree.width,tree.height,tree.width);
      object.updateMatrix();
      mesh.setMatrixAt(index,object.matrix);
      mesh.setColorAt(index,new T.Color(...tree.treeTone).multiplyScalar(tree.shade));
    });
    mesh.name='Representative canopy from ESA WorldCover';
    group.add(mesh);
  }
  if(!driving)return;
  const tufts=[];
  for(let i=0;i<(small?1800:3500);i++){
    const [x,z]=nearRoute(7.6,31.5);
    const type=habitat(x,z);
    if(!groundClasses.has(type) && !forestClasses.has(type))continue;
    if(isRoad(x,z))continue;
    const p=colour.index(x/width+.5,z/depth+.5);
    const [r,g,b]=colour.bytes.subarray(p,p+3);
    if(g<r*.87 || g<b*.93 || Math.max(r,g,b)>210)continue;
    const scale=.55+random()*1.3;
    tufts.push([x,ground(x,z)-.015,z,scale,random()*Math.PI*2]);
  }
  if(tufts.length){
    const material=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true});
    const mesh=new T.InstancedMesh(grassGeometry(),material,tufts.length),object=new T.Object3D();
    tufts.forEach(([x,y,z,scale,angle],i)=>{
      object.position.set(x,y,z);object.scale.setScalar(scale);object.rotation.y=angle;object.updateMatrix();
      mesh.setMatrixAt(i,object.matrix);
    });
    mesh.name='Road verge vegetation';
    group.add(mesh);
  }
}

function canopyShadow(trees,width,depth,sky,mobile){
  // Rasterize canopy footprints once. Thousands of trees share one atlased
  // draw call and their shade remains available outside the vehicle shadow camera.
  const dim=mobile?512:768;
  const canvas=document.createElement("canvas");canvas.width=canvas.height=dim;
  const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,dim,dim);
  const stamp=document.createElement("canvas");stamp.width=stamp.height=48;
  const pen=stamp.getContext("2d"),shade=pen.createRadialGradient(24,24,0,24,24,24);
  shade.addColorStop(0,"rgba(0,0,0,.71)");shade.addColorStop(.58,"rgba(0,0,0,.46)");shade.addColorStop(1,"rgba(0,0,0,0)");
  pen.fillStyle=shade;pen.fillRect(0,0,48,48);
  const sx=dim/width,sz=dim/depth;
  for(const tree of trees){
    const shadowLength=Math.min(2.2,1/sky.sun[1])*.31*tree.height;
    const x=(tree.x-sky.sun[0]*shadowLength)*sx+dim/2;
    const z=(tree.z-sky.sun[2]*shadowLength)*sz+dim/2;
    const rx=Math.max(.58,tree.width*.67*sx),rz=Math.max(.58,tree.width*.67*sz);
    ctx.drawImage(stamp,x-rx,z-rz,rx*2,rz*2);
  }
  return new T.CanvasTexture(canvas);
}
