import * as T from "three";

const materials = {
  stone: 0x99938a,
  sandstone: 0xb39670,
  brick: 0xa46f56,
  concrete: 0xa6a098,
  wood: 0x886c4f,
  slate: 0x626877,
  copper: 0x668779,
  glass: 0x799294,
};
const cross = (a, b, c) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
function cut(points, value, keepAbove) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length],
      da = value(a),
      db = value(b);
    if (keepAbove ? da >= 0 : da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0))
      out.push(a.clone().lerp(b, da / (da - db)));
  }
  return out;
}
function palette(value, tag, fallback) {
  return value && /^(#[\da-f]{3,6}|[a-z]+)$/i.test(value)
    ? new T.Color(value)
    : materials[tag]
      ? new T.Color(materials[tag])
      : fallback.clone();
}

// Build one batch. Projected OSM rings and holes define the silhouettes, including
// terraces built from nested mapped parts. Unspecified roofs are kept low and flat.
export function addFootprints(group, features, scene, ground, aerial, surface) {
  if (!features?.length) return;
  const [w, d] = scene.size,
    [west, south, east, north] = scene.bounds;
  const project = ([lon, lat]) =>
    new T.Vector2(
      ((lon - west) / (east - west) - 0.5) * w,
      ((north - lat) / (north - south) - 0.5) * d,
    );
  const sample = document.createElement("canvas");
  sample.width = sample.height = 256;
  const ctx = sample.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(aerial.image, 0, 0, 256, 256);
  const pixels = ctx.getImageData(0, 0, 256, 256).data,
    positions = [],
    colors = [],
    uv = [],
    stone = [], facades = [];
  function triangle(a, b, c, color, masonry = 0, bays = 0) {
    for (const p of [a, b, c]) {
      positions.push(p[0], p[1], p[2]);
      colors.push(color.r, color.g, color.b);
      uv.push(p[3] ?? p[0], p[4] ?? p[2]);
      stone.push(masonry);
      facades.push(bays);
    }
  }
  for (const f of features) {
    const outer = f.outer.map(project),
      holes = (f.holes ?? []).map((r) => r.map(project));
    const bounds = new T.Box2().setFromPoints(outer),
      center = bounds.getCenter(new T.Vector2()),
      span = bounds.getSize(new T.Vector2());
    if (!span.x || !span.y) continue;
    const pcol = Math.max(
        0,
        Math.min(255, Math.round((center.x / w + 0.5) * 255)),
      ),
      prow = Math.max(0, Math.min(255, Math.round((center.y / d + 0.5) * 255)));
    const ix = (prow * 256 + pcol) * 4;
    const photo = new T.Color().setRGB(
      pixels[ix] / 255,
      pixels[ix + 1] / 255,
      pixels[ix + 2] / 255,
      T.SRGBColorSpace,
    );
    const neutral = photo.clone().lerp(new T.Color(0x928778), 0.48);
    const wall = palette(f.colour, f.material, neutral),
      roof = palette(
        f.roofColour,
        f.roofMaterial,
        neutral.clone().lerp(photo, 0.35),
      );
    const baseSamples = [
      ground(center.x, center.y),
      ...outer.map((p) => ground(p.x, p.y)),
    ].sort((a, b) => a - b);
    const base = baseSamples[Math.floor(baseSamples.length * 0.35)],
      top = base + f.height;
    const roofShape = f.roof ?? "flat";
    const rise =
      roofShape === "flat"
        ? 0
        : Math.min(
            f.height - (f.bottom ?? 0),
            f.roofHeight ??
              Math.min(f.height * 0.22, Math.min(span.x, span.y) * 0.24),
          );
    const eave = top - rise;
    let axis = new T.Vector2(1, 0),
      longest = 0;
    for (let i = 0; i < outer.length; i++) {
      const line = outer[(i + 1) % outer.length].clone().sub(outer[i]),
        len = line.lengthSq();
      if (len > longest) {
        axis.copy(line).normalize();
        longest = len;
      }
    }
    if (f.roofOrientation !== "across") axis.set(-axis.y, axis.x);
    if (Number.isFinite(f.roofDirection)) {
      const a = T.MathUtils.degToRad(f.roofDirection);
      axis.set(Math.sin(a), -Math.cos(a));
    }
    const dots = outer.map((p) => p.dot(axis)),
      min = Math.min(...dots),
      max = Math.max(...dots);
    const along = (p) => (p.dot(axis) - min) / Math.max(0.01, max - min);
    const peak =
      (roofShape === "pyramidal" ||
        roofShape === "cone" ||
        roofShape === "hipped") &&
      !holes.length &&
      (outer.every(
        (p, i) => cross(p, outer[(i + 1) % outer.length], center) >= 0,
      ) ||
        outer.every(
          (p, i) => cross(p, outer[(i + 1) % outer.length], center) <= 0,
        ));
    const ridged = ["gabled", "round", "hipped"].includes(roofShape) && !peak;
    function height(p) {
      if (roofShape === "skillion") return top - rise * along(p);
      if (ridged) {
        const r = 1 - Math.abs(2 * along(p) - 1);
        return (
          eave +
          rise *
            (roofShape === "round" ? Math.sqrt(Math.max(0, r * (2 - r))) : r)
        );
      }
      return peak ? eave : top;
    }
    const at = (p, y) => [p.x, y, p.y];
    for (const ring of [outer, ...holes])
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i],
          b = ring[(i + 1) % ring.length];
        const bottom = (p) =>
          f.bottom ? base + f.bottom : Math.min(base, ground(p.x, p.y)) - 0.45;
        // Split an end wall at a roof ridge so the gable closes without a triangular gap.
        const splits = [a];
        const da = along(a) - 0.5,
          db = along(b) - 0.5;
        if (ridged && da * db < 0)
          splits.push(a.clone().lerp(b, da / (da - db)));
        splits.push(b);
        const masonry =
          f.material === "stone" ||
          f.material === "sandstone" ||
          f.material === "brick"
            ? 1
            : 0;
        for (let j = 1; j < splits.length; j++) {
          const p = splits[j - 1],
            q = splits[j],
            vert = (v, y) => [v.x, y, v.y, a.distanceTo(v), y - base];
          const lo = vert(p, bottom(p)),
            hi = vert(p, height(p)),
            lo2 = vert(q, bottom(q)),
            hi2 = vert(q, height(q));
          const bays = f.neighbourhood && a.distanceTo(b)>4.2 && eave-base>=3.2 ? 1 : 0;
          triangle(lo, hi, hi2, wall, masonry,bays);
          triangle(lo, hi2, lo2, wall, masonry,bays);
        }
      }
    if (peak) {
      for (let i = 0; i < outer.length; i++)
        triangle(
          at(outer[i], eave),
          at(center, top),
          at(outer[(i + 1) % outer.length], eave),
          roof,
        );
      continue;
    }
    const verts = [...outer, ...holes.flat()];
    for (const face of T.ShapeUtils.triangulateShape(outer, holes)) {
      const tri = face.map((i) => verts[i]);
      const slices = ridged
        ? roofShape === "round"
          ? [0, 0.25, 0.5, 0.75, 1]
          : [0, 0.5, 1]
        : [0, 1];
      for (let j = 1; j < slices.length; j++) {
        const polygon = ridged
          ? cut(
              cut(tri, (p) => along(p) - slices[j - 1], true),
              (p) => along(p) - slices[j],
              false,
            )
          : tri;
        for (let k = 2; k < polygon.length; k++)
          triangle(
            at(polygon[0], height(polygon[0])),
            at(polygon[k], height(polygon[k])),
            at(polygon[k - 1], height(polygon[k - 1])),
            roof,
          );
      }
    }
  }
  if (!positions.length) return;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("masonry", new T.Float32BufferAttribute(stone, 1));
  geometry.setAttribute("facade", new T.Float32BufferAttribute(facades, 1));
  geometry.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.91,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.cladding = {value:surface.scans};
    shader.uniforms.localStone={value:surface.field};
    shader.uniforms.stoneMean={value:new T.Vector3(...surface.sample.mean)};
    shader.vertexShader =
      "attribute float masonry,facade; varying vec4 wallCourse;\n" +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nwallCourse=vec4(uv,masonry,facade);",
    );
    shader.fragmentShader =
      "uniform highp sampler2DArray cladding; uniform sampler2D localStone; uniform vec3 stoneMean; varying vec4 wallCourse;\n" + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      `
      #include <color_fragment>
      vec2 p=wallCourse.xy*vec2(1.55,3.2);p.x+=.5*mod(floor(p.y),2.);
      vec2 seam=abs(fract(p+.5)-.5);vec2 aa=max(fwidth(p),vec2(.001));
      vec2 face=smoothstep(vec2(.02),aa+.027,seam);
      float closeView=1.-smoothstep(.2,.9,max(aa.x,aa.y));
      diffuseColor.rgb*=1.-wallCourse.z*closeView*.20*(1.-min(face.x,face.y));
      vec3 stoneGrain=texture(cladding,vec3(wallCourse.xy*.18,4.)).rgb*2.5;
      diffuseColor.rgb*=mix(vec3(1.),stoneGrain,.22+.32*wallCourse.z);
      ${surface.sample.kind==="masonry" ? `
        vec3 localPigment=texture2D(localStone,wallCourse.xy/${surface.sample.metres.toFixed(1)}).rgb;
        diffuseColor.rgb*=mix(vec3(1.),clamp(localPigment/max(stoneMean,vec3(.012)),.4,2.),wallCourse.z*.8);
      ` : ""}
      // Recessed window bays only on generalised neighbourhood envelopes.
      vec2 bay=wallCourse.xy/vec2(3.3,3.15);
      vec2 fw=max(fwidth(bay),.002);
      vec2 opening=1.-smoothstep(vec2(.245,.235)-fw,vec2(.245,.235)+fw,abs(fract(bay)-vec2(.5,.57)));
      float glass=opening.x*opening.y*wallCourse.w*(1.-smoothstep(.14,.5,max(fw.x,fw.y)));
      vec3 glazing=mix(vec3(.043,.064,.073),vec3(.16,.20,.21),fract(sin(dot(floor(bay),vec2(12.73,9.42)))*1357.5));
      diffuseColor.rgb=mix(diffuseColor.rgb,glazing,glass*.85);
    `,
    );
  };
  const mesh = new T.Mesh(geometry, mat);
  mesh.name = "OpenStreetMap building footprints";
  group.add(mesh);
  return mesh;
}
