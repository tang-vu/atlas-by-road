import * as T from "three";
import { mergeGeometries } from "../vendor/BufferGeometryUtils.js";

// Footprints use WGS84. Height tags are metres above local ground.
function bounds(points) {
  const xs = points.map((p) => p.x),
    zs = points.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs);
  const top = Math.min(...zs),
    bottom = Math.max(...zs);
  return {
    x: (left + right) / 2,
    z: (top + bottom) / 2,
    halfX: (right - left) / 2,
    halfZ: (bottom - top) / 2,
  };
}

function levelFoundation(box, samples, scene, ground) {
  const { x, z, halfX, halfZ } = box;
  const [nx, nz] = scene.grid,
    [width, depth] = scene.size;
  const cell = Math.max(width / (nx - 1), depth / (nz - 1));
  const rim = [];
  for (const t of [-1, -0.5, 0, 0.5, 1]) {
    for (const sign of [-1, 1]) {
      rim.push(ground(x + sign * (halfX + cell), z + t * halfZ));
      rim.push(ground(x + t * halfX, z + sign * (halfZ + cell)));
    }
  }
  rim.sort((a, b) => a - b);
  const floor = rim[Math.floor(rim.length * 0.4)];
  for (let row = 0; row < nz; row++) {
    for (let col = 0; col < nx; col++) {
      const dx = Math.abs((col / (nx - 1) - 0.5) * width - x) - halfX;
      const dz = Math.abs((row / (nz - 1) - 0.5) * depth - z) - halfZ;
      const d = Math.max(dx, dz);
      if (d > cell * 1.7) continue;
      const i = row * nx + col;
      samples[i] = Math.round(
        T.MathUtils.lerp(
          floor,
          samples[i],
          T.MathUtils.smoothstep(d, cell * 0.64, cell * 1.7),
        ),
      );
    }
  }
  return floor;
}

// Bake a small limestone course pattern. UV distances are metres on each face.
function stoneCourses() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#997d56";
  ctx.fillRect(0, 0, 512, 256);
  let state = 42;
  const random = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let row = 0; row < 8; row++) {
    const shift = row % 2 ? 32 : 0;
    for (let col = -1; col < 9; col++) {
      const x = col * 64 + shift,
        y = row * 32;
      const light = Math.round(58 + random() * 10);
      ctx.fillStyle = "hsl(36 36% " + light + "%)";
      ctx.fillRect(x + 1, y + 1, 62, 30);
      ctx.fillStyle = "rgba(255,248,215,.24)";
      ctx.fillRect(x + 2, y + 1, 59, 2);
      for (let j = 0; j < 40; j++) {
        ctx.fillStyle =
          random() < 0.5 ? "rgba(72,53,34,.1)" : "rgba(255,249,222,.16)";
        ctx.fillRect(x + random() * 62, y + random() * 30, 1 + random() * 4, 1);
      }
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function pyramid(part, floor, material) {
  const { points, box, height } = part;
  const position = [],
    uv = [],
    colors = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    const uAxis = b.clone().sub(a).normalize();
    const distance = (p) => p.x * uAxis.x + p.y * uAxis.y;
    const at = (p, t) =>
      new T.Vector2(
        T.MathUtils.lerp(p.x, box.x, t),
        T.MathUtils.lerp(p.y, box.z, t),
      );
    // The pale surviving casing near the summit distinguishes Khafre.
    const casing = part.way===4420396 ? .775 : 1;
    const courses = Math.ceil(height*casing/.82);
    function band(lowerWidth,lowerY,upperWidth,upperY,tint) {
      for (const [corner,widthAt,yAt] of [
        [a,lowerWidth,lowerY],[b,lowerWidth,lowerY],[a,upperWidth,upperY],
        [a,upperWidth,upperY],[b,lowerWidth,lowerY],[b,upperWidth,upperY],
      ]) {
        const p=at(corner,widthAt);
        position.push(p.x,floor+yAt*height,p.y);
        uv.push(distance(p)/23,yAt*height/23);
        const shade=tint;
        colors.push(shade,shade,shade);
      }
    }
    for (let j=0;j<courses;j++) {
      const t=casing*j/courses, next=casing*(j+1)/courses;
      const edge=t+.23*(next-t);
      const tint=.91+.12*Math.sin(j*4.18+i*.3);
      band(t,t,edge,next,tint);
      band(edge,next,next,next,tint*.91);
    }
    if(casing<1)band(casing,casing,1,1,1.3);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new T.Mesh(geometry, material);
}

function pointedArch(ctx, x, bottom, width, height) {
  const left = x - width / 2,
    right = x + width / 2,
    spring = bottom - height * 0.55;
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(left, spring);
  ctx.bezierCurveTo(
    left,
    spring - height * 0.2,
    x - width * 0.2,
    bottom - height * 0.85,
    x,
    bottom - height,
  );
  ctx.bezierCurveTo(
    x + width * 0.2,
    bottom - height * 0.85,
    right,
    spring - height * 0.2,
    right,
    spring,
  );
  ctx.lineTo(right, bottom);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

// Representative marble inlay and recessed iwans on the measured mausoleum envelope.
function marbleElevation(chamfer) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#e6decf";
  ctx.fillRect(0, 0, 512, 384);
  for (let y = 0; y < 384; y += 9) {
    ctx.fillStyle = "rgba(120,115,103,.12)";
    ctx.fillRect(0, y, 512, 1);
    for (let x = (y % 2) * 17; x < 512; x += 35) ctx.fillRect(x, y, 1, 9);
  }
  function recess(x, bottom, w, h) {
    ctx.strokeStyle = "#9d8e76";
    ctx.lineWidth = 3;
    ctx.strokeRect(x - w * 0.57, bottom - h * 1.08, w * 1.14, h * 1.09);
    ctx.fillStyle = "#b3a693";
    pointedArch(ctx, x, bottom, w, h);
    ctx.strokeStyle = "#f2e7d1";
    ctx.lineWidth = 4;
    ctx.fillStyle = "#968977";
    pointedArch(ctx, x, bottom, w * 0.86, h * 0.91);
    ctx.strokeStyle = "#d2c4ae";
    ctx.lineWidth = 2;
    ctx.fillStyle = "#484842";
    pointedArch(ctx, x, bottom, w * 0.39, h * 0.55);
  }
  if (chamfer) {
    recess(256, 351, 228, 122);
    recess(256, 202, 198, 112);
  } else {
    recess(256, 352, 175, 267);
    for (const x of [65, 447]) {
      recess(x, 351, 78, 116);
      recess(x, 208, 79, 103);
    }
  }
  for (const y of [17, 23, 365, 375]) {
    ctx.fillStyle = "#aaa08c";
    ctx.fillRect(0, y, 512, 3);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

function architecture(parts, floor) {
  const batches = new Map();
  const marble = new T.MeshStandardMaterial({
    color: 0xe5dfd0,
    roughness: 0.76,
    side: T.DoubleSide,
  });
  const stone = new T.MeshStandardMaterial({
    color: 0xc9c1ae,
    side: T.DoubleSide,
  });
  const gold = new T.MeshStandardMaterial({
    color: 0xa48955,
    metalness: 0.45,
    roughness: 0.45,
  });
  const facades = [false, true].map(
    (narrow) =>
      new T.MeshStandardMaterial({
        map: marbleElevation(narrow),
        roughness: 0.8,
        side: T.DoubleSide,
      }),
  );
  function emit(geometry, material, x, y, z) {
    geometry.translate(x, y + floor, z);
    if (!batches.has(material)) batches.set(material, []);
    batches
      .get(material)
      .push(geometry.index ? geometry.toNonIndexed() : geometry);
    if (geometry.index) geometry.dispose();
  }
  function profile(part, levels, material, segments = 32) {
    const { x, z, halfX, halfZ } = part.box;
    const geometry = new T.LatheGeometry(
      levels.map(([r, y]) => new T.Vector2(r, y)),
      segments,
    );
    geometry.scale(halfX, 1, halfZ);
    emit(geometry, material, x, 0, z);
  }
  function envelope(part, base, roof) {
    const { x, z } = part.box;
    const shape = new T.Shape(
      part.points.map((p) => new T.Vector2(p.x - x, z - p.y)),
    );
    const geometry = new T.ExtrudeGeometry(shape, {
      depth: roof - base,
      bevelEnabled: false,
    });
    geometry.rotateX(-Math.PI / 2);
    emit(geometry, marble, x, base, z);
  }
  for (const p of parts) {
    const { kind, height: h, box } = p;
    if (kind === "terrace") {
      envelope(p, -1, h);
    } else if (kind === "mausoleum") {
      envelope(p, 5, h);
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i],
          b = p.points[(i + 1) % p.points.length],
          length = a.distanceTo(b);
        if (length < 2) continue;
        const mid = a.clone().add(b).multiplyScalar(0.5);
        const offset = mid
          .clone()
          .sub(new T.Vector2(box.x, box.z))
          .normalize()
          .multiplyScalar(0.07);
        const plane = new T.PlaneGeometry(length, h - 5);
        plane.rotateY(-Math.atan2(b.y - a.y, b.x - a.x));
        emit(
          plane,
          facades[Number(length < 16)],
          mid.x + offset.x,
          (h + 5) / 2,
          mid.y + offset.y,
        );
      }
    } else if (kind === "great-dome" || kind === "cupola") {
      const start = h - p.roofHeight,
        rise = p.roofHeight;
      const curve = [
        [0, 0],
        [0.92, 0],
        [1, 0.12],
        [1.02, 0.28],
        [0.93, 0.48],
        [0.75, 0.65],
        [0.49, 0.8],
        [0.19, 0.93],
        [0, 1],
      ];
      profile(
        p,
        curve.map(([r, t]) => [r, start + t * rise]),
        marble,
        kind === "great-dome" ? 64 : 24,
      );
    } else if (kind === "finial") {
      profile(
        p,
        [
          [0.5, 59],
          [1, 60],
          [0.3, 61],
          [0.65, 62],
          [0.2, 63],
          [0.4, 64],
          [0, h],
        ],
        gold,
      );
    } else {
      const base =
        p.bottom ?? { drum: 30, eave: h - 0.65, column: 30 }[kind] ?? 0;
      const shaft = kind === "shaft";
      profile(
        p,
        [
          [0, base],
          [1, base],
          [shaft ? 0.68 : 1, h],
          [0, h],
        ],
        kind === "balcony" || kind === "eave" ? stone : marble,
        shaft ? 28 : 16,
      );
    }
  }
  const group = new T.Group();
  for (const [material, geometries] of batches) {
    group.add(new T.Mesh(mergeGeometries(geometries), material));
    for (const geometry of geometries) geometry.dispose();
  }
  return group;
}

// Rasterise the mapped garden at walking-path resolution, on the DEM's own triangles.
function gardenSurface(features, project, scene, ground) {
  const paths = features.map(({ kind, path }) => ({
    kind,
    points: path.map(project),
  }));
  const extent = bounds(paths.flatMap((path) => path.points));
  const [width, depth] = scene.size,
    [cols, rows] = scene.grid;
  const dx = width / (cols - 1),
    dz = depth / (rows - 1);
  const left =
    Math.floor((extent.x - extent.halfX + width / 2) / dx) * dx - width / 2;
  const right =
    Math.ceil((extent.x + extent.halfX + width / 2) / dx) * dx - width / 2;
  const north =
    Math.floor((extent.z - extent.halfZ + depth / 2) / dz) * dz - depth / 2;
  const south =
    Math.ceil((extent.z + extent.halfZ + depth / 2) / dz) * dz - depth / 2;
  const w = right - left,
    h = south - north,
    canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = Math.round((1024 * h) / w);
  const ctx = canvas.getContext("2d"),
    scale = canvas.width / w;
  ctx.scale(scale, canvas.height / h);
  ctx.translate(-left, -north);
  for (const kind of ["lawn", "walk", "pool"]) {
    for (const layer of paths.filter((p) => p.kind === kind)) {
      ctx.beginPath();
      layer.points.forEach((p, i) =>
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
      );
      if (kind === "walk") {
        ctx.lineWidth = 2.8;
        ctx.lineCap = ctx.lineJoin = "round";
        ctx.strokeStyle = "#b99b7e";
        ctx.stroke();
      } else {
        ctx.closePath();
        ctx.fillStyle = kind === "pool" ? "#598e94" : "#577145";
        ctx.fill();
        ctx.lineWidth = kind === "pool" ? 1.2 : 0.8;
        ctx.strokeStyle = kind === "pool" ? "#c8b49e" : "#747c56";
        ctx.stroke();
      }
    }
    if (kind === "lawn") {
      ctx.save();
      ctx.globalCompositeOperation = "source-atop";
      let seed = 1750;
      const random = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      for (let i = 0; i < 42000; i++) {
        ctx.fillStyle = i % 2 ? "rgba(205,189,105,.15)" : "rgba(21,43,24,.16)";
        ctx.fillRect(
          left + random() * w,
          north + random() * h,
          1 + random() * 2,
          1 + random() * 2,
        );
      }
      ctx.restore();
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const geo = new T.PlaneGeometry(w, h, Math.round(w / dx), Math.round(h / dz));
  geo.rotateX(-Math.PI / 2);
  geo.translate((left + right) / 2, 0, (north + south) / 2);
  const positions = geo.attributes.position;
  for (let i = 0; i < positions.count; i++)
    positions.setY(i, ground(positions.getX(i), positions.getZ(i)) + 0.1);
  geo.computeVertexNormals();
  return new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      map,
      transparent: true,
      depthWrite: false,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
}

export function installMonuments(group, scene, data, samples, ground, surface) {
  if (!data) return;
  const [west, south, east, north] = scene.bounds,
    [width, depth] = scene.size;
  const project = ([lon, lat]) =>
    new T.Vector2(
      ((lon - west) / (east - west) - 0.5) * width,
      ((north - lat) / (north - south) - 0.5) * depth,
    );
  const parts = data.parts.map((part) => {
    const points = part.ring.map(project);
    return { ...part, points, box: bounds(points) };
  });
  const pyramids = parts[0].kind === "pyramid";
  let solids;
  if (pyramids) {
    const material = new T.MeshStandardMaterial({
      map: surface?.sample.kind === "masonry" ? surface.field : stoneCourses(),
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 1,
    });
    if (surface?.sample.kind==="masonry") {
      material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
          vec2 courses=vMapUv;
          float row=floor(courses.y*8.);
          courses.x+=fract(sin(row*13.42)*153.7);
          vec3 grain=texture2D(map,courses).rgb;
          vec3 large=texture2D(map,vec2(-.51*courses.x,.68*courses.y)+.27).rgb;
          diffuseColor.rgb*=mix(vec3(.39,.307,.208),mix(grain,large,.35),.67);
        `);
      };
    }
    for (const p of parts) {
      p.floor = levelFoundation(p.box, samples, scene, ground);
      group.add(pyramid(p, p.floor, material));
    }
    solids = parts;
  } else {
    const terrace = parts.find((p) => p.kind === "terrace");
    const floor = levelFoundation(terrace.box, samples, scene, ground);
    group.add(architecture(parts, floor));
    if (data.garden?.length)
      group.add(gardenSurface(data.garden, project, scene, ground));
    solids = parts.filter((p) =>
      ["mausoleum", "shaft", "great-dome", "finial", "cupola"].includes(p.kind),
    );
    for (const p of solids) p.floor = floor;
  }
  return (x, z) => {
    let top = -Infinity;
    for (const p of solids) {
      const u = Math.abs((x - p.box.x) / p.box.halfX),
        v = Math.abs((z - p.box.z) / p.box.halfZ);
      if (Math.max(u, v) >= 1) continue;
      const height = pyramids ? p.height * (1 - Math.max(u, v)) : p.height;
      top = Math.max(top, p.floor + height);
    }
    return top;
  };
}
