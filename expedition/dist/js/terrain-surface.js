import * as T from "three";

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
  ]);
  const [light, habitat, ground, cliff, coast] = images;
  // Textures carry scalar fields, not display colours. Antarctica has no WorldCover tile.
  const cover =
    habitat ?? new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  cover.minFilter = cover.magFilter = T.NearestFilter;
  cover.generateMipmaps = false;
  cover.needsUpdate = true;
  for (const tex of [ground, cliff]) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 4;
  }
  if (coast) coast.colorSpace = T.SRGBColorSpace;
  const neutral = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  neutral.needsUpdate = true;
  return {
    id,
    light,
    cover,
    ground,
    cliff,
    coast,
    canopy: neutral,
    dispose() {
      neutral.dispose();
      if (this.canopy !== neutral) this.canopy.dispose();
      for (const tex of [light, cover, ground, cliff, coast]) tex?.dispose();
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
      canopyShade: { value: surface.canopy },
      groundRelief: { value: surface.ground },
      cliffRelief: { value: surface.cliff },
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
      varying vec3 surveyPoint, surveyNormal;
      float category(float code,float target){return 1.0-step(0.6,abs(code-target));}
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
      float nearDetail=1.-smoothstep(180.,1700.,metreDistance);
      float microHeight=0.;
      if(nearDetail>.001) {
        float code=texture2D(coverSurvey,vMapUv).r*255.;
        float plant=category(code,10.)+category(code,20.)+category(code,30.)+category(code,40.)+category(code,90.)+category(code,95.);
        float bare=category(code,60.)+category(code,100.);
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
          float wall=smoothstep(.12,.49,incline)*smoothstep(1.3,6.,surveyPoint.y);
          float wetFoot=(1.-smoothstep(1.3,5.,surveyPoint.y))*wall;
          vec3 limestone=mix(vec3(.125,.132,.115),vec3(.32,.30,.246),clamp(rockGrain*1.38-.18,0.,1.));
          diffuseColor.rgb=mix(diffuseColor.rgb,limestone*mix(.67,1.15,blocks.g),wall*nearDetail*.78);
          diffuseColor.rgb*=1.-.23*wetFoot;
        `
            : ""
        }
        microHeight=height*mix(.065,.43,stone)*nearDetail*solid;
      }
    `,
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
    "survey-material-" + [karst, polar, golden].join("-");
}

export function roadMaterial(
  material,
  kind,
  asphalt,
  surface,
  scene,
  illumination,
  golden,
) {
  const sunAngle = Math.asin(illumination.sun[1]) / (Math.PI / 2);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      roadSurvey: { value: surface.light },
      wearMap: { value: asphalt },
      surveySize: { value: new T.Vector2(...scene.size) },
    });
    shader.vertexShader =
      "attribute vec2 lanePosition; varying vec2 onLane; varying vec2 roadPoint;\n" +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nonLane=lanePosition;roadPoint=position.xz;",
    );
    shader.fragmentShader =
      "uniform vec2 surveySize; uniform sampler2D roadSurvey,wearMap; varying vec2 onLane; varying vec2 roadPoint;\n" +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
      vec3 roadExposure=texture2D(roadSurvey,vec2(.5+roadPoint.x/surveySize.x,.5-roadPoint.y/surveySize.y)).rgb;
      float grime=texture2D(wearMap,roadPoint*.169).g;
      float track=1.-smoothstep(.08,.48,abs(abs(abs(onLane.x)-2.05)-.78));
      ${kind === "asphalt" ? "diffuseColor.rgb*=1.-.14*track;" : kind === "shoulder" ? "diffuseColor.rgb*=.63+2.2*grime;" : "diffuseColor.rgb*=.68+1.3*grime;"}
    `,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `
      #include <lights_fragment_end>
      float skyline=roadExposure.${golden ? "b" : "g"};
      reflectedLight.directDiffuse*=mix(.22,1.,smoothstep(skyline-.045,skyline+.045,${sunAngle.toFixed(5)}));
      reflectedLight.indirectDiffuse*=mix(.5,1.,roadExposure.r);
    `,
    );
  };
  material.customProgramCacheKey = () =>
    "road-surface-" + kind + "-" + sunAngle + "-" + golden;
}
