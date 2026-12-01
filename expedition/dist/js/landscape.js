import * as T from "three";
import { Water } from "../vendor/Water.js";
import { addRockDetail, addVegetation } from "./scenic-detail.js";
import { installMonuments } from "./monuments.js";

const clamp = T.MathUtils.clamp;
export async function landscape(s, renderer) {
  const loader = new T.TextureLoader();
  const [raw, texture, sky, buildings] = await Promise.all([
    fetch(s.heightmap).then((r) => {
      if (!r.ok) throw Error("Không tải được địa hình.");
      return r.arrayBuffer();
    }),
    loader.loadAsync(s.texture),
    loader.loadAsync("assets/sky.webp"),
    s.buildings &&
      fetch(s.buildings).then((response) => {
        if (!response.ok) throw Error("Không tải được dữ liệu công trình.");
        return response.json();
      }),
  ]);
  const heights = new Int16Array(raw),
    [cols, rows] = s.grid,
    [width, depth] = s.size;
  if (heights.length !== cols * rows)
    throw Error("Dữ liệu độ cao không đầy đủ.");
  const group = new T.Group(),
    anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  sky.colorSpace = T.SRGBColorSpace;
  sky.mapping = T.EquirectangularReflectionMapping;
  function ground(x, z) {
    const u = clamp((x / width + 0.5) * (cols - 1), 0, cols - 1),
      v = clamp((z / depth + 0.5) * (rows - 1), 0, rows - 1),
      i = Math.min(cols - 2, Math.floor(u)),
      j = Math.min(rows - 2, Math.floor(v)),
      fx = u - i,
      fz = v - j;
    return T.MathUtils.lerp(
      T.MathUtils.lerp(heights[j * cols + i], heights[j * cols + i + 1], fx),
      T.MathUtils.lerp(
        heights[(j + 1) * cols + i],
        heights[(j + 1) * cols + i + 1],
        fx,
      ),
      fz,
    );
  }
  const structureTop = installMonuments(group, s, buildings, heights, ground);
  const geom = new T.PlaneGeometry(width, depth, cols - 1, rows - 1);
  geom.rotateX(-Math.PI / 2);
  for (let i = 0; i < heights.length; i++)
    geom.attributes.position.setY(i, heights[i]);
  geom.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({
    map: texture,
    roughness: 1,
    metalness: 0,
  });
  group.add(new T.Mesh(geom, mat));
  const [west, south, east, north] = s.bounds;
  const project = ([lon, lat]) =>
    new T.Vector3(
      ((lon - west) / (east - west) - 0.5) * width,
      0,
      ((north - lat) / (north - south) - 0.5) * depth,
    );
  const route = s.route.map(project);
  let water;
  if (s.vehicle === "boat") {
    const n = 256,
      data = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = (i / n) * Math.PI * 2,
          y = (j / n) * Math.PI * 2,
          idx = (j * n + i) * 4;
        const a =
            Math.sin(11 * x + 9 * y + 2 * Math.sin(3 * y - 2 * x)) * 0.25 +
            Math.sin(25 * x - 17 * y + Math.sin(8 * y + 3 * x)) * 0.14 +
            Math.sin(49 * x + 32 * y) * 0.065,
          b =
            Math.cos(7 * x + 13 * y + 2 * Math.sin(2 * x + 5 * y)) * 0.26 +
            Math.sin(19 * y - 24 * x + Math.sin(3 * x)) * 0.12;
        data[idx] = 128 + a * 190;
        data[idx + 1] = 128 + b * 190;
        data[idx + 2] = 244;
        data[idx + 3] = 255;
      }
    const normal = new T.DataTexture(data, n, n);
    normal.wrapS = normal.wrapT = T.RepeatWrapping;
    normal.magFilter = T.LinearFilter;
    normal.minFilter = T.LinearMipmapLinearFilter;
    normal.generateMipmaps = true;
    normal.needsUpdate = true;
    water = new Water(new T.PlaneGeometry(width * 1.35, depth * 1.35), {
      textureWidth: 768,
      textureHeight: 512,
      waterNormals: normal,
      sunDirection: new T.Vector3(-0.5, 0.65, -0.4).normalize(),
      sunColor: 0xffeac3,
      waterColor: 0x286e61,
      distortionScale: 0.73,
      alpha: 1,
      fog: true,
    });
    // Fresnel reflectivity for water at normal incidence is approximately 0.02.
    water.material.fragmentShader = water.material.fragmentShader
      .replace("float rf0 = 0.3;", "float rf0 = 0.022;")
      .replace(
        "vec3 outgoingLight = albedo;",
        "vec3 body = waterColor * (0.72 + 0.28 * surfaceNormal.y); vec3 outgoingLight = mix(body, reflectionSample * 0.85, min(0.76, reflectance)) + specularLight * 0.16;",
      );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 1.15;
    water.material.uniforms.size.value = 2.25;
    group.add(water);
  }
  const road =
    s.vehicle === "car"
      ? buildRoad(
          group,
          route,
          ground,
          geom,
          s,
          (s.roadApproach || []).map(project),
        )
      : null;
  await Promise.all([
    addRockDetail(mat, loader, s),
    addVegetation(group, s, texture, loader, route, geom),
  ]);
  const haze = s.vehicle === "boat" ? 0xa5c9c7 : 0xc8d2d4;
  return {
    group,
    ground,
    structureTop,
    route,
    road,
    sky,
    water,
    haze,
    normal: water?.material.uniforms.normalSampler?.value,
  };
}
// Refine only the DEM cells touched by a road. A narrow bench supports the asphalt,
// with a smooth cut or embankment that rejoins the measured hillside on both sides.
function gradeRoadbed(group, terrain, spec, points, ground) {
  const [cols, rows] = spec.grid,
    [width, depth] = spec.size,
    dx = width / (cols - 1),
    dz = depth / (rows - 1);
  const cells = new Map(),
    radius = 14;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      loX = clamp(
        Math.floor((Math.min(a.x, b.x) - radius + width / 2) / dx),
        0,
        cols - 2,
      ),
      hiX = clamp(
        Math.floor((Math.max(a.x, b.x) + radius + width / 2) / dx),
        0,
        cols - 2,
      );
    const loZ = clamp(
        Math.floor((Math.min(a.z, b.z) - radius + depth / 2) / dz),
        0,
        rows - 2,
      ),
      hiZ = clamp(
        Math.floor((Math.max(a.z, b.z) + radius + depth / 2) / dz),
        0,
        rows - 2,
      );
    for (let j = loZ; j <= hiZ; j++)
      for (let x = loX; x <= hiX; x++) {
        const id = j * (cols - 1) + x;
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id).push(i);
      }
  }
  const base = terrain.index.array,
    keep = [];
  for (let cell = 0; cell < base.length / 6; cell++)
    if (!cells.has(cell))
      for (let k = 0; k < 6; k++) keep.push(base[cell * 6 + k]);
  terrain.setIndex(keep);
  const vertices = [],
    uv = [],
    index = [],
    sx = clamp(Math.ceil(dx / 2.4), 4, 19),
    sz = clamp(Math.ceil(dz / 2.4), 4, 19);
  for (const [id, candidates] of cells) {
    const col = id % (cols - 1),
      row = Math.floor(id / (cols - 1)),
      begin = vertices.length / 3;
    for (let j = 0; j <= sz; j++)
      for (let i = 0; i <= sx; i++) {
        const u = (col + i / sx) / (cols - 1),
          v = (row + j / sz) / (rows - 1),
          x = (u - 0.5) * width,
          z = (v - 0.5) * depth,
          h = ground(x, z);
        let distance = radius,
          bed = h;
        for (const k of candidates) {
          const a = points[k - 1],
            b = points[k],
            vx = b.x - a.x,
            vz = b.z - a.z,
            f = clamp(
              ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1),
              0,
              1,
            ),
            px = a.x + f * vx,
            pz = a.z + f * vz,
            d = Math.hypot(x - px, z - pz);
          if (d < distance) {
            distance = d;
            bed = ground(px, pz) + 0.32;
          }
        }
        const blend = T.MathUtils.smoothstep(distance, 5.2, radius);
        vertices.push(x, T.MathUtils.lerp(bed, h, blend), z);
        uv.push(u, 1 - v);
        if (i < sx && j < sz) {
          const n = begin + j * (sx + 1) + i;
          index.push(n, n + sx + 1, n + 1, n + 1, n + sx + 1, n + sx + 2);
        }
      }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const material = group.children.find((o) => o.geometry === terrain).material;
  group.add(new T.Mesh(g, material));
}
function buildRoad(group, route, ground, terrain, spec, approach) {
  const edge = 4.25,
    pts = [];
  route = [...approach, ...route];
  let startIndex = 0;
  for (let i = 1; i < route.length; i++) {
    if (i === approach.length + 1) startIndex = pts.length;
    const from = route[i - 1],
      to = route[i],
      len = from.distanceTo(to),
      n = Math.max(1, Math.ceil(len / 4));
    for (let k = 0; k < n; k++) pts.push(from.clone().lerp(to, k / n));
  }
  pts.push(route.at(-1).clone());
  gradeRoadbed(group, terrain, spec, pts, ground);
  let walked = 0,
    lastPost = -30;
  const strips = [
    { left: -edge - 0.7, right: edge + 0.7, color: 0x88816a },
    { left: -edge, right: edge, color: 0xa3a4a2 },
    { left: -edge + 0.23, right: -edge + 0.37, color: 0xd6d2bc },
    { left: edge - 0.37, right: edge - 0.23, color: 0xd6d2bc },
    { left: -0.072, right: 0.072, color: 0xe8e1be, dash: true },
  ].map((s) => ({ ...s, v: [], idx: [] }));
  const posts = [];
  const loader = new T.TextureLoader(),
    asphalt = loader.load("assets/materials/asphalt.jpg"),
    normal = loader.load("assets/materials/asphalt-normal.jpg");
  asphalt.colorSpace = T.SRGBColorSpace;
  for (const t of [asphalt, normal]) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
  }
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      prev = pts[Math.max(0, i - 1)],
      next = pts[Math.min(pts.length - 1, i + 1)],
      dx = next.x - prev.x,
      dz = next.z - prev.z,
      len = Math.hypot(dx, dz) || 1,
      rx = -dz / len,
      rz = dx / len;
    walked += p.distanceTo(prev);
    const y = ground(p.x, p.z) + 0.55;
    strips.forEach((s, j) => {
      for (const side of [s.left, s.right]) {
        const x = p.x + rx * side,
          z = p.z + rz * side;
        const h = y + j * 0.015;
        s.v.push(x, h, z);
      }
      if (i && (!s.dash || Math.floor(walked / 6) % 2 === 0)) {
        const k = 2 * i;
        s.idx.push(k - 2, k, k - 1, k, k + 1, k - 1);
      }
    });
    if (walked - lastPost > 26) {
      for (const side of [-1, 1])
        posts.push([p.x + rx * side * 4.88, y, p.z + rz * side * 4.88]);
      lastPost = walked;
    }
  }
  strips.forEach((s, j) => {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(s.v, 3));
    g.setIndex(s.idx);
    g.computeVertexNormals();
    const material = new T.MeshStandardMaterial({
      color: s.color,
      side: T.DoubleSide,
      roughness: 1,
    });
    if (j === 1 || s.slope) {
      const uv = [];
      for (let i = 0; i < s.v.length; i += 3)
        uv.push(s.v[i] * 0.24, s.v[i + 2] * 0.24);
      g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      material.map = asphalt;
      material.normalMap = normal;
      material.normalScale.set(0.4, 0.4);
    }
    group.add(new T.Mesh(g, material));
  });
  function markers(h, width, yOffset, color) {
    const mesh = new T.InstancedMesh(
      new T.BoxGeometry(width, h, width),
      new T.MeshStandardMaterial({ color }),
      posts.length,
    );
    posts.forEach(([x, y, z], i) =>
      mesh.setMatrixAt(i, new T.Matrix4().makeTranslation(x, y + yOffset, z)),
    );
    group.add(mesh);
  }
  markers(0.78, 0.13, 0.38, 0xedecdc);
  markers(0.21, 0.143, 0.55, 0x242925);
  return pts.slice(startIndex);
}
