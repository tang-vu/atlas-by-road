import * as T from 'three';

// Real-world cover determines the habitat. Individual trunks and crowns are representative.
const forestClasses = new Set([10, 95]);
const groundClasses = new Set([20, 30, 90]);
const canopyFile = 'assets/terrain/tree-views.webp';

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

function buildingMask(scene, structures) {
  if (!structures.length) return () => false;
  const dim = 1024, canvas = document.createElement("canvas");
  canvas.width = canvas.height = dim;
  const ctx = canvas.getContext("2d");
  const [west,south,east,north] = scene.bounds;
  for (const item of structures) {
    ctx.beginPath();
    for (const ring of [item.outer ?? item.ring,...(item.holes ?? [])]) {
      if (!ring) continue;
      ring.forEach(([lon,lat],i) => {
        const x=(lon-west)/(east-west)*dim, y=(north-lat)/(north-south)*dim;
        if (i) ctx.lineTo(x,y); else ctx.moveTo(x,y);
      });
      ctx.closePath();
    }
    ctx.fill("evenodd");
  }
  const data=ctx.getImageData(0,0,dim,dim).data;
  return (u,v) => data[4*(Math.floor(v*dim)*dim+Math.floor(u*dim))+3]>40;
}

async function addCrowns(group,trees,loader,surface,sky) {
  const [atlas,sizes]=await Promise.all([loader.loadAsync(canopyFile),
    fetch("assets/terrain/tree-views.json").then(r=>r.json())]);
  atlas.colorSpace=T.SRGBColorSpace;
  const geometry=new T.PlaneGeometry(1,1);
  geometry.setAttribute('species',new T.InstancedBufferAttribute(Float32Array.from(trees,t=>t.kind),1));
  const mat=new T.MeshBasicMaterial({map:atlas,alphaTest:.27,alphaToCoverage:true});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.diameters={value:sizes.diameters};
    shader.uniforms.windTime=surface.time;
    shader.uniforms.sunAxis={value:new T.Vector3(...sky.sun)};
    shader.vertexShader=`
      attribute float species;
      uniform float diameters[4],windTime;
      uniform vec3 sunAxis;
      varying float sideLight;
    `+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      vec3 base=instanceMatrix[3].xyz;
      float height=length(instanceMatrix[1].xyz);
      vec3 centre=base+vec3(0.,height*.5,0.);
      vec3 eye=normalize(cameraPosition-centre);
      vec3 right=normalize(vec3(eye.z,0.,-eye.x)+vec3(.00001,0.,0.));
      vec3 up=cross(eye,right);
      float az=atan(dot(eye,normalize(instanceMatrix[0].xyz)),dot(eye,normalize(instanceMatrix[2].xyz)));
      float col=mod(floor(az*(4./3.14159265)+.5),8.);
      float row=clamp(floor(degrees(asin(clamp(eye.y,0.,1.)))/28.+.5),0.,3.);
      vMapUv=(clamp(uv,.004,.996)+vec2(col,15.-species*4.-row))/vec2(8.,16.);
      float diameter=diameters[int(species)]*height;
      vec3 point=centre+(position.x*right+position.y*up)*diameter;
      point.x+=.012*height*uv.y*uv.y*sin(base.x*.042+base.z*.033+windTime*1.3);
      sideLight=.88+.16*dot(right,sunAxis)*position.x+.13*position.y;
      vec4 mvPosition=viewMatrix*vec4(point,1.);
      gl_Position=projectionMatrix*mvPosition;
    `);
    shader.fragmentShader='varying float sideLight;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.rgb*=sideLight;');
  };
  const mesh=new T.InstancedMesh(geometry,mat,trees.length),object=new T.Object3D();
  trees.forEach((tree,i)=>{
    object.position.set(tree.x,tree.y,tree.z);
    object.rotation.y=tree.azimuth;
    object.scale.setScalar(tree.height);
    object.updateMatrix();
    mesh.setMatrixAt(i,object.matrix);
    mesh.setColorAt(i,new T.Color(...tree.treeTone).multiplyScalar(tree.shade*(sky.fill+sky.strength*.55)));
  });
  mesh.name='Multi-angle forest canopy';
  mesh.frustumCulled=false;
  group.add(mesh);
}

function nearbyBatches(group,items,geometry,material,range,place,tagged) {
  const cells=new Map();
  for (const p of items) {
    const key=Math.floor(p.x/128)+','+Math.floor(p.z/128);
    if (!cells.has(key))cells.set(key,[]);
    cells.get(key).push(p);
  }
  const object=new T.Object3D(), batches=[];
  for (const list of cells.values()) {
    let geo=geometry;
    if (tagged) {
      geo=new T.BufferGeometry();
      geo.setIndex(geometry.index);
      for (const [key,attr] of Object.entries(geometry.attributes))geo.setAttribute(key,attr);
      geo.setAttribute('species',new T.InstancedBufferAttribute(Float32Array.from(list,p=>p.kind),1));
    }
    const mesh=new T.InstancedMesh(geo,material,list.length);
    list.forEach((p,i)=>{
      place(object,p);
      object.updateMatrix();mesh.setMatrixAt(i,object.matrix);mesh.setColorAt(i,p.tint);
    });
    mesh.computeBoundingSphere();
    mesh.visible=false;
    group.add(mesh);
    batches.push({mesh,reach:(range+mesh.boundingSphere.radius)**2});
  }
  return batches;
}

async function addUnderstorey(group,plants,rocks,loader,time) {
  const batches=[];
  if (plants.length) {
    const atlas=await loader.loadAsync('assets/materials/ground-cover.webp');
    atlas.colorSpace=T.SRGBColorSpace;
    const geo=canopyGeometry();

    const mat=new T.MeshBasicMaterial({map:atlas,side:T.DoubleSide,alphaTest:.24,alphaToCoverage:true});
    mat.onBeforeCompile=shader=>{
      shader.uniforms.windTime=time;
      shader.vertexShader='attribute float species,treeSide; uniform float windTime; varying float tip;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
        #include <uv_vertex>
        vMapUv=(vec2(species,treeSide)+clamp(uv,.003,.997))/vec2(4.,2.);
      `).replace('#include <begin_vertex>',`
        #include <begin_vertex>
        tip=position.y;
        transformed.x+=.07*tip*tip*sin(windTime*1.65+dot(instanceMatrix[3].xz,vec2(.22,.13)));
      `);
      shader.fragmentShader='varying float tip;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb*=mix(.49,1.12,smoothstep(0.,.72,tip));');
    };
    batches.push(...nearbyBatches(group,plants,geo,mat,280,(object,p)=>{
      object.position.set(p.x,p.y,p.z);
      object.rotation.y=p.angle;
      object.scale.set(p.width,p.height,p.width);
    },true));
  }
  if (!rocks.length) return batches;
  const [model,map]=await Promise.all([
    fetch('assets/materials/verge-stone.json').then(r=>r.json()),
    loader.loadAsync('assets/materials/verge-stone.webp'),
  ]);
  map.colorSpace=T.SRGBColorSpace;
  map.flipY=false;
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(model.position,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(model.uv,2));
  geo.setIndex(model.index);geo.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({map,roughness:.92});
  batches.push(...nearbyBatches(group,rocks,geo,mat,230,(object,p)=>{
    object.position.set(p.x,p.y,p.z);
    object.rotation.set(p.tilt,p.angle,0);
    object.scale.set(p.size,p.size*p.rise,p.size*.85);
  },false));
  return batches;
}

export async function addVegetation(group, scene, terrainTexture, loader, route, surface, sky, golden, ground, structures,siteTrees) {
  if(!scene.landcover)return;
  const cover=pixelsAt(surface.cover.image,surface.cover.image.width);
  const lighting=pixelsAt(surface.light.image,surface.light.image.width);
  const colour=pixelsAt(terrainTexture.image,384);
  const [width,depth]=scene.size;
  const occupied=buildingMask(scene,structures);
  const random=randomFor(scene.heightmap);
  const nearRoute=routedArea(route,random);
  const driving=scene.vehicle==='car', cruising=scene.vehicle==='boat';
  const isRoad=driving?roadBuffer(route):()=>false;
  const karst=scene.heightmap.endsWith('/ha-long-bay.i16');
  const alpine=scene.heightmap.endsWith('/sella-pass.i16');
  const conifers=alpine || /(?:moraine-lake|matterhorn|grand-canyon|geirangerfjord|neuschwanstein)/.test(scene.heightmap);
  const small=window.matchMedia('(pointer:coarse)').matches;
  const limit=karst?(small?9200:16500):(small?6200:10500);
  const trees=[];
  function habitat(x,z) {
    const u=x/width+.5,v=z/depth+.5;
    if(u<.01||u>.99||v<.01||v>.99||occupied(u,v))return 0;
    return cover.bytes[cover.index(u,v)];
  }
  function addTree(x,z) {
    const type=habitat(x,z);
    if(!forestClasses.has(type) || isRoad(x,z))return;
    if(siteTrees.some(p=>(p.x-x)**2+(p.z-z)**2<p.width**2))return;
    const y=ground(x,z);
    if(cruising && y<4.5)return;
    const slope=Math.hypot(ground(x+7,z)-ground(x-7,z),ground(x,z+7)-ground(x,z-7))/14;
    if(slope>(karst?1.42:1.05))return;
    const pixel=colour.index(x/width+.5,z/depth+.5);
    const [r,g,b]=colour.bytes.subarray(pixel,pixel+3);
    if(r>195&&g>193&&b>188 || g<r*.74 || g<b*.83)return;
    const height=karst?5.5+random()*8:alpine?4+random()*8.5:7+random()*13;
    const kind=(conifers ? 0 : 2)+Number(random()>(karst?.27:.50));
    const u=x/width+.5,v=z/depth+.5;
    const pixelLight=lighting.index(u,v);
    const skyline=lighting.bytes[pixelLight+(golden?2:1)]/255;
    const visible=T.MathUtils.smoothstep(Math.asin(sky.sun[1])/(Math.PI/2),skyline-.045,skyline+.045);
    const openness=lighting.bytes[pixelLight]/255;
    const shade=(.74+.38*random())*(.74+.26*visible)*(.79+.21*openness)*(golden?.83:1.);
    // Use the mapped canopy colour to break up stands, keeping the photographed leaves visible.
    const treeTone=[.74+.26*r/Math.max(g,65),.88+.14*g/150,.73+.23*b/Math.max(g,65)];
    trees.push({x,y:y-height*(karst?.19:.045),z,azimuth:random()*Math.PI*2,height,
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
  const plants=[], rocks=[];
  const desert = /(?:uluru|sossusvlei|delicate-arch|pyramids|ait-benhaddou|petra)/.test(surface.id);
  const groups = driving ? (small?2400:4300) : (small?600:1100);
  const spread = cruising ? 450 : driving ? 130 : 680;
  for(let i=0;i<groups;i++) {
    const [cx,cz]=nearRoute(driving?6:12,spread*Math.pow(random(),2)+9);
    const count=driving?3+Math.floor(random()*9):4;
    for (let j=0;j<count;j++) {
      const x=cx+(random()-.5)*11, z=cz+(random()-.5)*11;
      const type=habitat(x,z);
      if(!type || isRoad(x,z) || [40,50,70,80].includes(type))continue;
      const y=ground(x,z);
      if(cruising && y<2.)continue;
      const pixel=colour.index(x/width+.5,z/depth+.5);
      const [r,g,b]=colour.bytes.subarray(pixel,pixel+3);
      if(Math.min(r,g,b)>188)continue;
      const bare=type===60||type===100;
      const open=bare||groundClasses.has(type);
      if(open && random()<(bare?.58:.07)) {
        const size=(.15+Math.pow(random(),3)*1.7)*(driving?1:2.5);
        // Sparse stones on bare ground, with more scree around exposed slopes.
        if (bare && random()>.35 && Math.abs(ground(x+4,z)-y)<.4)continue;
        const tint=new T.Color(.63+r/240,.60+g/240,.58+b/245);
        rocks.push({x,y:y-size*.19,z,size,rise:.58+random()*.5,tilt:(random()-.5)*.5,angle:random()*6.28,tint});
        continue;
      }
      if(bare && (!desert || g<r*1.025 || random()>.04))continue;
      if(!(bare || open || forestClasses.has(type)))continue;
      let kind=0;
      if(type===20 || bare)kind=desert || random()<.55?1:3;
      else if(random()<.20)kind=random()<.55?2:3;
      const shrub=kind===1||kind===3;
      const height=(shrub?.55:.22)+random()*(shrub?1.25:.54);
      const dry=desert||g<r*.94;
      const tint=new T.Color(dry?1.55:1.12,dry?1.26:1.3,dry?.89:1.05).multiplyScalar(sky.fill+.4*sky.strength);
      tint.multiplyScalar((golden?.89:1)*(.82+random()*.25));
      plants.push({x,y:y-height*.08,z,kind,height,width:height*(shrub?1.28:.85),angle:random()*6.28,tint});
    }
  }
  if (trees.length || siteTrees.length)surface.canopy=canopyShadow([...trees,...siteTrees],width,depth,sky,small);
  const [,batches]=await Promise.all([trees.length && addCrowns(group,trees,loader,surface,sky),
    addUnderstorey(group,plants,rocks,loader,surface.time)]);
  const previous=new T.Vector3(Infinity,Infinity,Infinity);
  return camera=>{
    if(previous.distanceToSquared(camera)<100)return;
    previous.copy(camera);
    for (const {mesh,reach} of batches)mesh.visible=mesh.boundingSphere.center.distanceToSquared(camera)<reach;
  };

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
