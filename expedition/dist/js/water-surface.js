import * as T from "three";

// The open cockpit can sit below sea level. Remove only the portion of the
// water plane displaced by this hull, projected onto its measured waterline.
export function displaceWater(water, vehicle, stations) {
  if (!water || !stations) return;
  const inverse = new T.Matrix4(),
    shader = water.material;
  shader.uniforms.hullFromWorld = { value: inverse };
  shader.uniforms.hullStations = {
    value: stations.map(([z, w]) => new T.Vector2(z, w)),
  };
  const count = stations.length;
  shader.fragmentShader = shader.fragmentShader.replace(
    "void main() {",
    `
    uniform mat4 hullFromWorld;
    uniform vec2 hullStations[${count}];
    void main() {
      vec3 localPoint = (hullFromWorld * worldPosition).xyz;
      if (localPoint.z > hullStations[0].x && localPoint.z < hullStations[${count - 1}].x) {
        for (int i=1;i<${count};i++) {
          vec2 a = hullStations[i-1], b = hullStations[i];
          if (localPoint.z >= a.x && localPoint.z <= b.x) {
            float halfBeam = mix(a.y,b.y,(localPoint.z-a.x)/(b.x-a.x));
            if (abs(localPoint.x) < halfBeam-.028) discard;
          }
        }
      }
  `,
  );
  shader.needsUpdate = true;
  return () => {
    vehicle.updateWorldMatrix(true, false);
    inverse.copy(vehicle.matrixWorld).invert();
  };
}

// Slopes of a periodic, directional wave field, at several wavelengths. The integer
// wave vectors tile exactly. Precomputed sine tables keep startup cheap on phones.
export function rippleNormals() {
  const n = 256;
  const sx = new Float32Array(n * n),
    sz = new Float32Array(n * n);
  let seed = 1729;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (const [frequency, slope] of [
    [3, 0.09],
    [7, 0.11],
    [14, 0.085],
    [30, 0.059],
    [52, 0.034],
  ]) {
    for (let wave = 0; wave < 7; wave++) {
      const angle = 0.66 + (random() - 0.5) * 2.35;
      const cycles = frequency * (0.7 + random() * 0.6);
      const kx = Math.round(Math.cos(angle) * cycles),
        kz = Math.round(Math.sin(angle) * cycles);
      const length = Math.hypot(kx, kz),
        phase = random() * Math.PI * 2;
      const xs = new Float32Array(n),
        xc = new Float32Array(n);
      for (let x = 0; x < n; x++) {
        const p = (x / n) * Math.PI * 2 * kx + phase;
        xs[x] = Math.sin(p);
        xc[x] = Math.cos(p);
      }
      for (let z = 0; z < n; z++) {
        const q = (z / n) * Math.PI * 2 * kz,
          sin = Math.sin(q),
          cos = Math.cos(q);
        for (let x = 0; x < n; x++) {
          const i = z * n + x,
            d = (xc[x] * cos - xs[x] * sin) * slope;
          sx[i] += (d * kx) / length;
          sz[i] += (d * kz) / length;
        }
      }
    }
  }
  const bytes = new Uint8Array(n * n * 4);
  for (let i = 0; i < sx.length; i++) {
    const inv = 1 / Math.hypot(sx[i], sz[i], 1);
    bytes[i * 4] = Math.round(127.5 * (1 + sx[i] * inv));
    bytes[i * 4 + 1] = Math.round(127.5 * (1 + sz[i] * inv));
    bytes[i * 4 + 2] = Math.round(127.5 * (1 + inv));
    bytes[i * 4 + 3] = 255;
  }
  const normal = new T.DataTexture(bytes, n, n);
  normal.wrapS = normal.wrapT = T.RepeatWrapping;
  normal.magFilter = T.LinearFilter;
  normal.minFilter = T.LinearMipmapLinearFilter;
  normal.generateMipmaps = true;
  normal.anisotropy = 4;
  normal.needsUpdate = true;
  return normal;
}

export const surfaceNoise = `
  vec4 getNoise(vec2 uv) {
    vec2 turn = vec2(dot(uv,vec2(.87,.49)), dot(uv,vec2(-.49,.87)));
    vec2 drift=texture2D(normalSampler,uv/109.+time*vec2(.001,-.0013)).rg-.5;
    vec3 swell = texture2D(normalSampler,uv/47.+drift*.11+time*vec2(-.009,.004)).rgb;
    vec3 chop = texture2D(normalSampler,turn/13.+drift*.07+time*vec2(.009,-.006)).rgb;
    vec3 ripple = texture2D(normalSampler,(uv+turn*.18)/3.6+time*vec2(-.012,.017)).rgb;
    return vec4(2.*(.32*swell+.40*chop+.28*ripple)-1.,1.);
  }
`;

export const wakeFragment = `
  varying vec2 vUv;
  varying vec2 seaPoint;
  uniform float time;
  uniform float strength;
  float hash(vec2 p) {
    vec3 q = fract(p.xyx*vec3(.1031,.11369,.13787));
    q += dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
  }
  float noise(vec2 p) {
    vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
  }
  void main() {
    float x=abs(vUv.x*2.0-1.0), age=vUv.y;
    vec2 p=seaPoint*.95+vec2(time*.09,-time*.06);
    float chop=.56*noise(p*1.3)+.3*noise(p*4.6)+.14*noise(p*13.0);
    float ridge=exp(-pow((x-.68-.20*(chop-.5))*5.5,2.0));
    float churn=exp(-x*x*3.5)*exp(-age*4.0);
    float foam=smoothstep(.22,.74,chop+.20*churn);
    float alpha=(ridge*.87+churn*.78)*(1.0-smoothstep(.15,1.0,age))*foam*strength;
    gl_FragColor=vec4(mix(vec3(.45,.69,.64),vec3(.92,.96,.91),foam),clamp(alpha,0.0,.87));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
