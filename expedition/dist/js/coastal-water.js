import * as T from "three";
import { surfaceNoise } from "./water-surface.js";

export function setCoastalWater(water, coast, scene, sky, panorama) {
  const material = water.material,
    uniforms = material.uniforms;
  uniforms.coastMap = { value: coast };
  uniforms.coastSize = { value: new T.Vector2(...scene.size) };
  uniforms.sunDirection.value.set(...sky.sun).normalize();
  uniforms.skyImage = {value:panorama};
  uniforms.skyYaw = {value:sky.yaw};
  const lagoon=scene.texture.includes("bora-bora") || scene.texture.includes("whitehaven");
  const fjord=/geirangerfjord|milford-sound/.test(scene.texture);
  uniforms.basinColour={value:new T.Color(lagoon?0x167d86:fjord?0x244b4b:0x376c62)};
  uniforms.wind={value:fjord?.62:lagoon?.85:1.};
  material.fragmentShader = material.fragmentShader
    .replace(
      "uniform float time;",
      "uniform float time,skyYaw,wind; uniform sampler2D coastMap,skyImage; uniform vec2 coastSize; uniform vec3 basinColour;",
    )
    .replace(/vec4 getNoise\([\s\S]*?(?=void sunLight)/, surfaceNoise)
    .replace("float rf0 = 0.3;", "float rf0 = 0.022;")
    .replace("noise.xzy * vec3( 1.5, 1.0, 1.5 )", "noise.xzy * vec3(wind,1.,wind)")
    .replace(
      "vec3 outgoingLight = albedo;",
      `
      vec2 surveyUv=vec2(.5+worldPosition.x/coastSize.x,.5-worldPosition.z/coastSize.y);
      vec4 shore=texture2D(coastMap,clamp(surveyUv,0.,1.));
      float edge=min(min(surveyUv.x,surveyUv.y),min(1.-surveyUv.x,1.-surveyUv.y));
      float local=smoothstep(-.035,.03,edge);
      float offshore=clamp((shore.a-.25)/.75,0.,1.)*180.;
      float shallows=local*(1.-smoothstep(12.,125.,offshore));
      vec3 bed=mix(basinColour,shore.rgb,local*.64);
      float facing=clamp(dot(surfaceNormal,normalize(sunDirection)),0.,1.);
      vec3 body=bed*(.60+.38*facing)+shallows*shore.rgb*.23;
      vec3 reflected=reflect(-eyeDirection,surfaceNormal);
      vec2 skyUv=vec2(fract(.5+(atan(reflected.z,reflected.x)+skyYaw)/6.2831853),
                      .5+asin(clamp(reflected.y,0.,1.))/3.14159265);
      vec3 skyLight=texture2D(skyImage,skyUv).rgb;
      // Plane reflections resolve banks and cliffs. Higher rays see the sky in
      // their actual reflected direction, even when that direction is off screen.
      vec2 mirrorUv=mirrorCoord.xy/mirrorCoord.w + distortion*.46;
      vec2 blur=vec2(.0011,.0019)*(1.+2.*(1.-theta));
      vec3 banks=.5*texture2D(mirrorSampler,mirrorUv).rgb
                +.25*texture2D(mirrorSampler,mirrorUv+blur).rgb
                +.25*texture2D(mirrorSampler,mirrorUv-blur).rgb;
      vec3 reflectedLight=mix(banks,skyLight,smoothstep(.055,.44+shallows*.35,reflected.y));
      float fresnel=.024+.88*pow(1.-max(.065,theta),5.);
      vec3 outgoingLight=mix(body,reflectedLight,fresnel);
      outgoingLight+=min(specularLight,vec3(5.))*.23;
      // A narrow irregular swash band follows this survey's shoreline; fjords stay largely still.
      float chop=texture2D(normalSampler,worldPosition.xz*.08+time*.009).r;
      float ripple=.5+.5*sin(offshore*1.30-time*1.8+chop*6.);
      float foam=(1.-smoothstep(.4,6.,offshore))*smoothstep(.56,.90,ripple)*local;
      outgoingLight=mix(outgoingLight,vec3(.59,.68,.61),foam*.21);
    `,
    );
}
