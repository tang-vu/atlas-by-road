import * as T from "three";

let fieldIndex;
function fieldSources() {
  fieldIndex ??= fetch("assets/field-materials/index.json").then(r=>{
    if (!r.ok) throw Error("Field materials unavailable");
    return r.json();
  }).catch(error=>{fieldIndex=null;throw error;});
  return fieldIndex;
}

function habitatWeights(cover) {
  const canvas=document.createElement("canvas");
  canvas.width=cover?.image.width??1;canvas.height=cover?.image.height??1;
  const ctx=canvas.getContext("2d");
  if(cover)ctx.drawImage(cover.image,0,0);
  const bytes=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const shrubAndGrass=new Set([10,20,30,40,90,95]);
  for(let i=0;i<bytes.length;i+=4) {
    const code=bytes[i];
    bytes[i]=code===10||code===95?255:0;
    bytes[i+1]=shrubAndGrass.has(code)?255:0;
    bytes[i+2]=code===60||code===100?255:0;
    bytes[i+3]=code===80?255:0;
  }
  const map=new T.DataTexture(new Uint8Array(bytes.buffer),canvas.width,canvas.height);
  map.flipY=true;map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

async function loadScans() {
  const image = await new T.ImageLoader().loadAsync("assets/materials/survey-scans.webp");
  const size = image.width;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, size, image.height).data;
  // Separate array layers have independent repeat wrapping and mip chains,
  // including at grazing angles and on very distant mountain faces.
  const scans = new T.DataArrayTexture(new Uint8Array(pixels.buffer), size, size, 8);
  scans.wrapS = scans.wrapT = T.RepeatWrapping;
  scans.minFilter = T.LinearMipmapLinearFilter;
  scans.magFilter = T.LinearFilter;
  scans.generateMipmaps = true;
  scans.anisotropy = 4;
  scans.needsUpdate = true;
  return scans;
}

const names = new Set([
  "ha-long-bay",
  "bora-bora",
  "whitehaven",
  "milford-sound",
  "geirangerfjord",
  "pitons",
]);
export async function loadSurface(loader, scene) {
  const id = scene.heightmap
    .split("/")
    .pop()
    .replace(/\.i16$/, "");
  const images = await Promise.all([
    loader.loadAsync("assets/surface/" + id + ".png"),
    scene.landcover ? loader.loadAsync(scene.landcover) : Promise.resolve(null),
    loader.loadAsync("assets/materials/ground-relief.webp"),
    loader.loadAsync("assets/materials/cliff-relief.webp"),
    names.has(id)
      ? loader.loadAsync("assets/surface/" + id + "-coast.png")
      : Promise.resolve(null),
    loadScans(),
    fieldSources(),
    loader.loadAsync("assets/field-materials/"+id+".webp"),
  ]);
  const [light, habitat, ground, cliff, coast, scans, fields, field] = images;
  const weights=habitatWeights(habitat);
  // Textures carry scalar fields, not display colours. Antarctica has no WorldCover tile.
  const cover =
    habitat ?? new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  cover.minFilter = cover.magFilter = T.NearestFilter;
  cover.generateMipmaps = false;
  cover.needsUpdate = true;
  for (const tex of [ground, cliff, field]) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 4;
  }
  if (coast) coast.colorSpace = T.SRGBColorSpace;
  field.colorSpace = T.SRGBColorSpace;
  const neutral = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  neutral.needsUpdate = true;
  return {
    id,
    light,
    cover,
    ground,
    cliff,
    coast,
    scans,
    field,
    weights,
    sample: fields[id],
    time: { value: 0 },
    canopy: neutral,
    dispose() {
      neutral.dispose();
      if (this.canopy !== neutral) this.canopy.dispose();
      for (const tex of [light, cover, ground, cliff, coast, scans, field, weights]) tex?.dispose();
    },
  };
}

// The same geographic UVs are carried by the graded road cuts and the main terrain.
export function landscapeMaterial(material, surface, illumination, golden) {
  const karst = surface.id === "ha-long-bay";
  const polar =
    /^(lemaire-channel|matterhorn|moraine-lake|mount-fuji|perito-moreno|kilimanjaro|torres-paine|sella-pass)$/.test(
      surface.id,
    );
  const solarAngle = Math.asin(illumination.sun[1]) / (Math.PI / 2);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      lightSurvey: { value: surface.light },
      coverSurvey: { value: surface.cover },
      habitatMix: {value:surface.weights},
      canopyShade: { value: surface.canopy },
      groundRelief: { value: surface.ground },
      cliffRelief: { value: surface.cliff },
      scanTiles: { value: surface.scans },
      waterTime: surface.time,
      fieldColour: {value:surface.field},
      sampleMean: {value:new T.Vector3(...surface.sample.mean)},
      repeatMetres: {value:surface.sample.metres},
    });
    shader.vertexShader =
      "varying vec3 surveyPoint; varying vec3 surveyNormal;\n" +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `
      #include <begin_vertex>
      surveyPoint=position; surveyNormal=normal;
    `,
    );
    shader.fragmentShader =
      `
      uniform sampler2D lightSurvey, coverSurvey, canopyShade, groundRelief, cliffRelief;
      uniform highp sampler2DArray scanTiles;
      uniform float waterTime;
      uniform sampler2D fieldColour,habitatMix;
      uniform vec3 sampleMean;
      uniform float repeatMetres;
      varying vec3 surveyPoint, surveyNormal;
      float category(float code,float target){return 1.0-step(0.6,abs(code-target));}
      vec3 scan(vec2 uv, float layer) {
        return texture(scanTiles,vec3(uv,layer)).rgb;
      }
      vec3 cliffColour(vec3 p, vec3 blend, float layer) {
        return scan(p.zy,layer)*blend.x + scan(p.xz,layer)*blend.y + scan(p.xy,layer)*blend.z;
      }
      vec2 grainOffset(vec2 cell) {
        return fract(sin(vec2(dot(cell,vec2(17.1,61.7)),dot(cell,vec2(83.3,11.9))))*4375.71);
      }
      vec3 fieldGrain(vec2 uv) {
        // Mix three independently offset patches on a triangular lattice.
        // Crevasses, strata and forest crowns retain their native orientation.
        vec2 lattice=vec2(uv.x-.57735*uv.y,1.1547*uv.y)*.72;
        vec2 cell=floor(lattice), f=fract(lattice);
        float top=step(1.,f.x+f.y);
        vec2 t=mix(f,1.-f,top),corner=cell+top;
        vec2 dx=dFdx(uv),dy=dFdy(uv);
        return textureGrad(fieldColour,uv+grainOffset(corner),dx,dy).rgb*(1.-t.x-t.y)
             + textureGrad(fieldColour,uv+grainOffset(cell+vec2(1.-top,top)),dx,dy).rgb*t.x
             + textureGrad(fieldColour,uv+grainOffset(cell+vec2(top,1.-top)),dx,dy).rgb*t.y;
      }
      vec3 projectedStone(vec3 p,vec3 blend) {
        return texture2D(cliffRelief,p.yz).rgb*blend.x
             + texture2D(cliffRelief,p.xz).rgb*blend.y
             + texture2D(cliffRelief,p.xy).rgb*blend.z;
      }
    ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
      vec3 visibility=texture2D(lightSurvey,vMapUv).rgb;
      float skylineAngle=visibility.${golden ? "b" : "g"};
      float terrainSun=smoothstep(skylineAngle-.045,skylineAngle+.045,${solarAngle.toFixed(5)});
      vec3 uphill=normalize(surveyNormal);
      float incline=1.0-clamp(uphill.y,0.,1.);
      float metreDistance=distance(surveyPoint,cameraPosition);
      float nearDetail=1.-smoothstep(350.,4100.,metreDistance);
      float microHeight=0.;
      float coverCode=texture2D(coverSurvey,vMapUv).r*255.;
      vec2 footprint=fwidth(vMapUv)*vec2(textureSize(habitatMix,0));
      vec4 habitat=textureLod(habitatMix,vMapUv,max(1.2,log2(max(1.,max(footprint.x,footprint.y)))));
      float openWater=habitat.a*(1.-smoothstep(.003,.027,incline));
      float localRoughness=mix(.98,.16,openWater);
      if(nearDetail>.001) {
        float code=coverCode;
        float plant=habitat.g;
        float bare=habitat.b;
        float snow=max(category(code,70.),${polar ? "smoothstep(.31,.62,min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b)))" : "0."});
        float solid=1.-max(category(code,80.),category(code,50.));
        float stone=smoothstep(.035,.38,incline)*(1.-.82*snow);
        vec3 blend=pow(abs(uphill),vec3(4.));blend/=max(dot(blend,vec3(1.)),.001);
        vec2 groundUv=surveyPoint.xz;
        vec3 fine=texture2D(groundRelief,groundUv*.46).rgb;
        // The second pass at a different scale and rotation breaks long lines of repeated stones.
        vec2 rotated=vec2(dot(groundUv,vec2(.80,.60)),dot(groundUv,vec2(-.60,.80)));
        vec3 coarse=texture2D(groundRelief,rotated*.082).rgb;
        float sand=bare*(1.-smoothstep(.018,.16,incline));
        float soil=mix(fine.g,fine.r,plant*.90);
        float floorHeight=mix(soil,fine.b,sand)*.72+mix(coarse.g,coarse.b,sand)*.28;
        vec3 face=projectedStone(surveyPoint*.123,blend);
        vec3 blocks=projectedStone(surveyPoint*vec3(.025,.045,.025)+vec3(.37),blend);
        // Broad variations follow the survey. Resolve stones, leaves and fissures
        // between aerial pixels using metre-scaled colour from the matching scans.
        float groundLayer = plant>.5 ? 0. : (sand>.5 ? 2. : 1.);
        if(snow>.55)groundLayer=3.;
        vec2 detailUv=groundUv*.32;
        vec3 pigment=scan(detailUv,groundLayer)*.70+scan(rotated*.051+.38,groundLayer)*.30;
        float faceLayer=${karst ? "4." : "5."};
        vec3 crag=cliffColour(surveyPoint*vec3(.047,.077,.047),blend,faceLayer);
        vec3 strata=cliffColour(surveyPoint*vec3(.009,.023,.009)+.39,blend,faceLayer);
        vec3 rockPigment=mix(crag,strata,.37);
        vec3 granular=scan(detailUv,6.);
        float measuredRough=plant>.5?granular.r:mix(granular.g,granular.b,sand);
        vec3 highRough=scan(surveyPoint.xy*.077,7.);
        measuredRough=mix(measuredRough,highRough.r,snow);
        measuredRough=mix(measuredRough,${karst ? "highRough.g" : "highRough.b"},stone);
        localRoughness=mix(localRoughness,clamp(measuredRough,.34,.99),nearDetail*solid);
        float rockGrain=mix(face.b,face.g,${karst ? "0.86" : "0.48"})*.72+blocks.g*.28;
        float height=mix(mix(floorHeight,face.r,snow),rockGrain,stone)-.5;
        ${
          polar
            ? `
          // Snow clings to shoulders and ledges. Steep faces expose fractured rock;
          // the high-resolution photo still controls the range of snow-covered pixels.
          float cliff=smoothstep(.18,.62,incline+(blocks.b-.5)*.18);
          float exposed=cliff*snow*nearDetail;
          vec3 alpineRock=mix(vec3(.102,.113,.126),vec3(.29,.28,.255),clamp(.62*face.b+.38*blocks.g,0.,1.));
          diffuseColor.rgb=mix(diffuseColor.rgb,alpineRock,exposed*.78);
          height=mix(height,(rockGrain-.5)*1.15,cliff*snow);
        `
            : ""
        }
        float weather=(blocks.g-.5)*stone;
        diffuseColor.rgb*=1.+nearDetail*solid*(height*mix(.56,1.0,stone)+.30*weather);
        ${
          karst
            ? `
          // Satellite shoreline pixels include green water on the emerged foot
          // of the cliffs. Shade that band with the same wet limestone as the face.
          float waterTint=smoothstep(.002,.026,min(diffuseColor.g,diffuseColor.b)-diffuseColor.r);
          float emerged=smoothstep(1.,2.8,surveyPoint.y)*(1.-smoothstep(9.,24.,surveyPoint.y));
          float wall=max(smoothstep(.055,.42,incline),emerged*max(waterTint,habitat.a));
          float tidal=1.-smoothstep(2.4,8.+blocks.b*2.8,surveyPoint.y);
          vec3 limestone=mix(vec3(.065,.066,.062),vec3(.30,.28,.237),clamp(rockGrain*1.5-.25,0.,1.));
          diffuseColor.rgb=mix(diffuseColor.rgb,limestone*mix(.54,1.13,blocks.g),wall*nearDetail);
          diffuseColor.rgb*=1.-.44*tidal*wall;
        `
            : ""
        }
        microHeight=height*mix(.065,.43,stone)*nearDetail*solid;
        diffuseColor.rgb*=mix(vec3(1.),mix(pigment,rockPigment,stone)*2.5,nearDetail*solid*.87);
        ${surface.sample.kind==="masonry" ? "" : `
          vec3 fieldP=surveyPoint/repeatMetres;
          vec2 fieldUv=fieldP.xz;
          vec3 grain=fieldGrain(fieldUv);
          vec2 broadUv=mat2(.40,.38,-.38,.40)*fieldUv+.41;
          vec3 broad=texture2D(fieldColour,broadUv).rgb;
          ${surface.sample.kind==="rock" || surface.sample.kind==="ice" ? `
            // Sample the photographic strata on the exposed face, including
            // bedding on vertical walls that the nadir photograph cannot see.
            float facingX=blend.x/max(.0001,blend.x+blend.z);
            vec3 cliffGrain=fieldGrain(facingX>.5?fieldP.zy:fieldP.xy);
            vec3 broadCliff=mix(texture2D(fieldColour,fieldP.xy*vec2(-.53,.61)+.41).rgb,
                                texture2D(fieldColour,fieldP.zy*vec2(-.53,.61)+.41).rgb,facingX);
            grain=mix(grain,cliffGrain,smoothstep(.018,.13,incline));
            broad=mix(broad,broadCliff,smoothstep(.018,.13,incline));
          ` : ""}
          vec3 photographed=mix(grain,broad,.29);
          vec3 ratio=clamp(photographed/max(sampleMean,vec3(.009)),.22,2.7);
          float fieldMask=${{
            canopy:"habitat.r*(1.-smoothstep(.30,.60,incline))",
            ground:"plant*(1.-stone)", sand:"max(bare,category(code,20.)*.36)*(1.-stone)",
            rock:"max(stone,bare*.56)*(1.-.86*snow)",ice:"max(snow,category(code,70.))",
          }[surface.sample.kind]};
          float mappedLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
          float sampleLuma=dot(sampleMean,vec3(.2126,.7152,.0722));
          vec3 siteColour=mix(diffuseColor.rgb,sampleMean*clamp(mappedLuma/max(.012,sampleLuma),.55,1.65),
            ${surface.sample.kind==="canopy" ? ".82" : ".36"});
          float photographedDetail=fieldMask*nearDetail*${surface.sample.kind==="ice" ? ".57" : ".91"};
          diffuseColor.rgb=mix(diffuseColor.rgb,siteColour*ratio,photographedDetail);
          microHeight+=dot(ratio-1.,vec3(.24,.56,.20))*photographedDetail*min(.85,repeatMetres*.023);
        `}
        if(openWater>.0) {
          vec2 q=groundUv+waterTime*vec2(.51,-.29);
          microHeight+=openWater*nearDetail*(.09*sin(dot(q,vec2(.35,.21))) +
            .03*sin(dot(q,vec2(-.32,.77))+waterTime*.8));
        }
      }
    `,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      "#include <roughnessmap_fragment>\nroughnessFactor *= localRoughness;",
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      `
      #include <normal_fragment_maps>
      vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
      vec3 tangentX=cross(dy,normal),tangentY=cross(normal,dx);
      float det=dot(dx,tangentX);
      if(abs(det)>1e-9) normal=normalize(abs(det)*normal-sign(det)*(dFdx(microHeight)*tangentX+dFdy(microHeight)*tangentY));
    `,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `
      #include <lights_fragment_end>
      float crownLight=texture2D(canopyShade,vMapUv).r;
      reflectedLight.indirectDiffuse*=mix(.37,1.,visibility.r)*mix(.77,1.,crownLight);
      reflectedLight.directDiffuse*=mix(.16,1.,terrainSun)*mix(.57,1.,crownLight);
      reflectedLight.directSpecular*=terrainSun;
    `,
    );
  };
  material.customProgramCacheKey = () =>
    "survey-material-" + [karst, polar, golden, surface.sample.kind].join("-");
}

export function roadMaterial(
  material,
  kind,
  asphalt,
  surface,
  scene,
  illumination,
  golden,
  aerial,
) {
  const sunAngle = Math.asin(illumination.sun[1]) / (Math.PI / 2);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      roadSurvey: { value: surface.light },
      wearMap: { value: asphalt },
      surveySize: { value: new T.Vector2(...scene.size) },
      scanTiles: {value: surface.scans},
      routeImage: {value: aerial},
      roadsideShade: {value: surface.canopy},
    });
    shader.vertexShader =
      "attribute vec2 lanePosition; varying vec2 onLane; varying vec2 roadPoint;\n" +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nonLane=lanePosition;roadPoint=position.xz;",
    );
    shader.fragmentShader =
      "uniform vec2 surveySize; uniform sampler2D roadSurvey,wearMap,routeImage,roadsideShade; uniform highp sampler2DArray scanTiles; varying vec2 onLane; varying vec2 roadPoint;\n" +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
      vec2 mappedUv=vec2(.5+roadPoint.x/surveySize.x,.5-roadPoint.y/surveySize.y);
      vec3 roadExposure=texture2D(roadSurvey,mappedUv).rgb;
      float grime=texture2D(wearMap,roadPoint*.169).g;
      float track=1.-smoothstep(.08,.48,abs(abs(abs(onLane.x)-2.05)-.78));
      ${kind === "earth" || kind === "shoulder" ? `
        vec3 aggregate=texture(scanTiles,vec3(roadPoint*.42,1.)).rgb*2.5;
        vec3 soilColour=texture2D(routeImage,mappedUv).rgb;
        diffuseColor.rgb=mix(diffuseColor.rgb,soilColour,.72)*(.32+.68*aggregate);
        diffuseColor.rgb*=1.-.19*track;
      ` : kind === "asphalt" ? "diffuseColor.rgb*=1.-.16*track;" : "diffuseColor.rgb*=.65+1.8*grime;"}
    `,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `
      #include <lights_fragment_end>
      float skyline=roadExposure.${golden ? "b" : "g"};
      reflectedLight.directDiffuse*=mix(.22,1.,smoothstep(skyline-.045,skyline+.045,${sunAngle.toFixed(5)}));
      reflectedLight.indirectDiffuse*=mix(.5,1.,roadExposure.r);
      reflectedLight.directDiffuse*=mix(.47,1.,texture2D(roadsideShade,mappedUv).r);
    `,
    );
  };
  material.customProgramCacheKey = () =>
    "road-surface-" + kind + "-" + sunAngle + "-" + golden;
}
