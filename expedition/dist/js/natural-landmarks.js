import * as T from "three";

const sites = new Set(["avenue-baobabs","niagara","victoria-falls","iguazu","gullfoss","plitvice"]);
let locations;
function records() {
  locations ??= fetch("assets/terrain/natural-landmarks.json").then(r=>{
    if(!r.ok)throw Error("Natural features unavailable");
    return r.json();
  }).catch(error=>{ locations=null; throw error; });
  return locations;
}

async function baobabs(group,features,project,ground,loader) {
  const [bark,leaves]=await Promise.all(["baobab-bark","baobab-crown"].map(name=>
    loader.loadAsync("assets/materials/"+name+".webp")));
  bark.colorSpace=leaves.colorSpace=T.SRGBColorSpace;
  bark.wrapS=bark.wrapT=T.MirroredRepeatWrapping;
  bark.repeat.set(4,2);
  const profile=[[.11,0],[.089,.055],[.077,.24],[.065,.57],[.054,.71],[.039,.77],[.01,.81]];
  const trunk=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),20);
  const pos=trunk.attributes.position;
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i),a=Math.atan2(pos.getZ(i),pos.getX(i));
    const fluting=1.+(.035+.11*Math.exp(-y*27))*Math.sin(5*a+.35*y);
    pos.setXYZ(i,pos.getX(i)*fluting+.021*y*y,pos.getY(i),pos.getZ(i)*fluting+.012*Math.sin(y*4));
  }
  trunk.computeVertexNormals();
  const stems=new T.InstancedMesh(trunk,new T.MeshStandardMaterial({map:bark,roughness:.96}),features.length);
  const crownMaterial=new T.MeshBasicMaterial({map:leaves,side:T.DoubleSide,alphaTest:.25,alphaToCoverage:true});
  crownMaterial.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace("#include <project_vertex>",`
      vec3 centre=instanceMatrix[3].xyz;
      vec3 eye=normalize(cameraPosition-centre);
      vec3 right=normalize(vec3(eye.z,0.,-eye.x)+vec3(.0001,0.,0.));
      vec3 up=cross(eye,right);
      vec3 p=centre+right*position.x*instanceMatrix[0].x+up*position.y*instanceMatrix[1].y;
      vec4 mvPosition=viewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*mvPosition;
    `);
  };
  const crowns=new T.InstancedMesh(new T.PlaneGeometry(1,1),crownMaterial,features.length);
  crowns.frustumCulled=false;
  const object=new T.Object3D(),trees=[];
  for (const [i,f] of features.entries()) {
    const p=project(f.path[0]), y=ground(p.x,p.z);
    const seed=Math.abs(Math.sin(Number(f.osm.slice(1))*.037));
    const h=f.height ?? (17+seed*9), width=h*(.62+.21*seed);
    object.position.set(p.x,y-.32,p.z);object.rotation.set(0,i*2.4,0);
    object.scale.setScalar(h);object.updateMatrix();stems.setMatrixAt(i,object.matrix);
    object.position.y=y+h*.866-.32;object.rotation.set(0,0,0);
    object.scale.set(width*(i%2?1:-1),h*.30,1);object.updateMatrix();crowns.setMatrixAt(i,object.matrix);
    trees.push({x:p.x,z:p.z,height:h,width});
  }
  stems.name="Mapped Adansonia trunks";crowns.name="Baobab crowns";
  group.add(stems,crowns);
  return trees;
}

// The lip follows the mapped geometry. Water and spray are representative motion.
function waterfalls(group,features,project,ground,time) {
  const positions=[],uv=[],spray=[];
  function plume(x,y,z,diameter) {
    if(spray.some(p=>(p.x-x)**2+(p.z-z)**2<(diameter*.28)**2))return;
    spray.push({x,y,z,diameter});
  }
  for(const feature of features) {
    const path=feature.path.map(project);
    if(path.length===1) {
      const p=path[0], size=T.MathUtils.clamp((feature.height??22)*1.15,12,70);
      plume(p.x,ground(p.x,p.z)+size*.16,p.z,size);
      continue;
    }
    let walked=0;
    for(let i=1;i<path.length;i++){
      const a=path[i-1], b=path[i], length=a.distanceTo(b);
      if(length<.1)continue;
      const nx=(b.z-a.z)/length,nz=-(b.x-a.x)/length;
      const step=12, parts=Math.ceil(length/step);
      function section(t) {
        const x=T.MathUtils.lerp(a.x,b.x,t),z=T.MathUtils.lerp(a.z,b.z,t);
        const across=18, h1=ground(x+nx*across,z+nz*across),h2=ground(x-nx*across,z-nz*across);
        const side=h1>h2?1:-1;
        return {high:[x+side*nx*across,Math.max(h1,h2)+1.7,z+side*nz*across],
          low:[x-side*nx*across,Math.min(h1,h2)+.7,z-side*nz*across]};
      }
      let last=section(0);
      for(let j=1;j<=parts;j++){
        const next=section(j/parts), delta=length/parts;
        if(next.high[1]-next.low[1]>3.) {
          for(const [p,u,v] of [[last.high,walked,1],[last.low,walked,0],[next.high,walked+delta,1],
            [next.high,walked+delta,1],[last.low,walked,0],[next.low,walked+delta,0]]) {
            positions.push(...p);uv.push(u,v);
          }
          const drop=next.high[1]-next.low[1], [x,y,z]=next.low;
          plume(x,y+drop*.24,z,T.MathUtils.clamp(drop*1.2,13,65));
        }
        last=next;walked+=delta;
      }
    }
  }
  const noise=`
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.54);}
    float noise(vec2 p){vec2 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(cell),hash(cell+vec2(1,0)),f.x),mix(hash(cell+vec2(0,1)),hash(cell+1.),f.x),f.y);}
  `;
  function mistMaterial(mist) {
    return new T.ShaderMaterial({uniforms:{time},transparent:true,depthWrite:false,side:T.DoubleSide,
      vertexShader:`varying vec2 vUv; varying float phase; uniform float time;
        void main(){ vUv=uv;phase=0.;
          ${mist?`vec4 origin=modelViewMatrix*instanceMatrix[3];
            phase=fract(dot(instanceMatrix[3].xz,vec2(.038,.018)))*23.;
            vec2 drift=vec2(sin(time*.31+phase)*.06,cos(time*.27+phase)*.035);
            origin.xy+=(position.xy+drift)*instanceMatrix[0].x;
            gl_Position=projectionMatrix*origin;`:`gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);`}
        }`,
      fragmentShader:`uniform float time;varying vec2 vUv;varying float phase;${noise}
        void main(){${mist?`
          vec2 p=vUv*2.-1.;
          float edge=1.-smoothstep(.19,1.,dot(p,p));
          float billow=.64*noise(vUv*4.+vec2(phase-time*.11,-time*.17))+
                       .36*noise(vUv*9.+vec2(phase,-time*.28));
          float alpha=edge*smoothstep(.18,.77,billow)*.30;
          gl_FragColor=vec4(.78,.86,.88,alpha);`:`
          float stream=noise(vec2(vUv.x*.93,vUv.y*3.+time*2.7));
          float foam=mix(stream,noise(vec2(vUv.x*.24,vUv.y*5.+time*1.9)),.42);
          gl_FragColor=vec4(mix(vec3(.22,.48,.47),vec3(.91,.96,.95),foam),.52+foam*.36);`}
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
  }
  if(positions.length){
    const geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
    geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    group.add(new T.Mesh(geo,mistMaterial(false)));
  }
  if(spray.length){
    const mist=new T.InstancedMesh(new T.PlaneGeometry(),mistMaterial(true),spray.length);
    const object=new T.Object3D();
    spray.forEach((p,i)=>{object.position.set(p.x,p.y,p.z);object.scale.setScalar(p.diameter);
      object.updateMatrix();mist.setMatrixAt(i,object.matrix);});
    mist.renderOrder=2;group.add(mist);
  }
}

export async function addNaturalLandmarks(group,surface,project,ground,loader) {
  if (!sites.has(surface.id))return [];
  const {features}=(await records())[surface.id];
  if(surface.id==="avenue-baobabs")return baobabs(group,features,project,ground,loader);
  waterfalls(group,features,project,ground,surface.time);
  return [];
}
