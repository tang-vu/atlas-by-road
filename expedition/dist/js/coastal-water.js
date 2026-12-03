import * as T from "three";
import { surfaceNoise } from "./water-surface.js";

export function setCoastalWater(water, coast, scene, sky) {
  const material = water.material,
    uniforms = material.uniforms;
  uniforms.coastMap = { value: coast };
  uniforms.coastSize = { value: new T.Vector2(...scene.size) };
  uniforms.sunDirection.value.set(...sky.sun).normalize();
  material.fragmentShader = material.fragmentShader
    .replace(
      "uniform float time;",
      "uniform float time; uniform sampler2D coastMap; uniform vec2 coastSize;",
    )
    .replace(/vec4 getNoise\([\s\S]*?(?=void sunLight)/, surfaceNoise)
    .replace("float rf0 = 0.3;", "float rf0 = 0.022;")
    .replace(
      "vec3 outgoingLight = albedo;",
      `
      vec2 surveyUv=vec2(.5+worldPosition.x/coastSize.x,.5-worldPosition.z/coastSize.y);
      vec4 shore=texture2D(coastMap,clamp(surveyUv,0.,1.));
      float edge=min(min(surveyUv.x,surveyUv.y),min(1.-surveyUv.x,1.-surveyUv.y));
      float local=smoothstep(-.035,.03,edge);
      float offshore=clamp((shore.a-.25)/.75,0.,1.)*180.;
      vec3 scatterColor=mix(waterColor*.60,shore.rgb*.76,local*.88);
      float facing=clamp(dot(surfaceNormal,normalize(sunDirection))*.42+.62,.25,1.);
      vec3 body=scatterColor*(.72+.36*facing);
      vec3 outgoingLight=mix(body,reflectionSample,clamp(reflectance*.96,0.,.96));
      outgoingLight+=min(specularLight,vec3(8.))*.28;
      // A narrow irregular swash band follows this survey's shoreline; fjords stay largely still.
      float chop=texture2D(normalSampler,worldPosition.xz*.08+time*.009).r;
      float ripple=.5+.5*sin(offshore*1.30-time*1.8+chop*6.);
      float foam=(1.-smoothstep(.4,6.,offshore))*smoothstep(.56,.90,ripple)*local;
      outgoingLight=mix(outgoingLight,vec3(.59,.68,.61),foam*.26);
    `,
    );
}
