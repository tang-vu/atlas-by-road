import * as T from "three";

// Decorative sightseeing junks are positioned on navigable water near the route.
export function addHaLongFleet(scene, route, ground) {
  const master = new T.Group();
  const finish = (color, roughness = 0.65) =>
    new T.MeshStandardMaterial({ color, roughness, side: T.DoubleSide });
  const timber = finish(0x5d3826),
    hull = finish(0x402c26),
    cream = finish(0xe5d6ab),
    slats = finish(0x815332),
    glass = finish(0x253b3c, 0.23),
    canvas = finish(0xa64621),
    ropes = finish(0x6c6045);
  function mesh(g, m, x, y, z) {
    const o = new T.Mesh(g, m);
    o.position.set(x, y, z);
    master.add(o);
    return o;
  }
  function box(x, y, z, w, h, d, m) {
    return mesh(new T.BoxGeometry(w, h, d), m, x, y, z);
  }
  function pole(a, b, r, m) {
    const v = new T.Vector3(...b).sub(new T.Vector3(...a)),
      mid = new T.Vector3(...a).addScaledVector(v, 0.5);
    const o = mesh(
      new T.CylinderGeometry(r, r, v.length(), 6),
      m,
      mid.x,
      mid.y,
      mid.z,
    );
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
  }
  const xyz = [],
    idx = [];
  const stations = [
    [-10, 0.12, 1.4],
    [-8.2, 1.7, 1.1],
    [-6.2, 2.45, 0.94],
    [3.9, 2.55, 0.86],
    [8.2, 1.86, 1.14],
    [9.3, 0.63, 1.55],
  ];
  for (const [i, [z, w, h]] of stations.entries()) {
    for (const [x, y] of [
      [-w, h],
      [-w * 0.82, -0.03],
      [-w * 0.3, -0.55],
      [w * 0.3, -0.55],
      [w * 0.82, -0.03],
      [w, h],
      [-w, h],
    ])
      xyz.push(x, y, z);
    for (let j = 0; i && j < 6; j++) {
      const k = (i - 1) * 7 + j;
      idx.push(k, k + 7, k + 1, k + 1, k + 7, k + 8);
    }
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  shape.setIndex(idx);
  shape.computeVertexNormals();
  mesh(shape, hull, 0, 0, 0);
  box(0, 1.65, 2.76, 3.9, 1.61, 8.15, cream);
  box(0, 2.57, 2.76, 4.5, 0.22, 8.68, timber);
  box(0, 2.96, 4, 3.17, 0.67, 3.9, cream);
  box(0, 3.37, 4, 3.58, 0.18, 4.32, timber);
  for (const side of [-1, 1]) {
    for (let z = -0.6; z < 6.66; z += 1.05) {
      box(side * 1.959, 1.81, z, 0.05, 0.88, 0.69, glass);
      box(side * 1.998, 1.82, z, 0.05, 0.06, 0.71, slats);
    }
    pole([side * 2.13, 1.36, -6.5], [side * 2.13, 1.37, 0.3], 0.04, cream);
  }
  function sail(mastZ, base, height, length) {
    pole([0, 1.04, mastZ], [0, height + base + 0.22, mastZ], 0.106, timber);
    const vertices = [],
      tri = [];
    const bands = 8,
      slices = 10;
    for (let i = 0; i <= bands; i++) {
      const t = i / bands,
        width = length * (0.96 + 0.13 * Math.sin(t * Math.PI) - 0.71 * t * t),
        y = base + t * height,
        endZ = mastZ + width;
      for (let j = 0; j <= slices; j++) {
        const u = j / slices;
        vertices.push(
          0.27 +
            Math.sin(u * Math.PI) * (0.62 + 0.25 * Math.sin((i * Math.PI) / 2)),
          y - u * (1 - t) * 0.62 + Math.sin(u * Math.PI) * 0.14,
          mastZ + (endZ - mastZ) * u,
        );
        if (i && j) {
          const k = i * (slices + 1) + j;
          tri.push(k - 12, k - 11, k, k - 12, k, k - 1);
        }
      }
      pole([0.27, y, mastZ], [0.27, y - (1 - t) * 0.62, endZ], 0.04, slats);
      if (i === bands)
        pole([0.27, y, endZ], [0, 2.2, mastZ + length * 0.6], 0.021, ropes);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    g.setIndex(tri);
    g.computeVertexNormals();
    mesh(g, canvas, 0, 0, 0);
  }
  sail(-6.2, 2.1, 8.9, 5.8);
  sail(-0.72, 3.0, 11.6, 7.1);
  const start = route[0],
    end = route[1],
    forward = end.clone().sub(start).normalize(),
    right = new T.Vector3(-forward.z, 0, forward.x);
  const boats = [];
  for (const [along, side, rotation] of [
    [83, 30, 0.74],
    [185, -55, 1.72],
    [390, 70, 2.53],
    [630, -94, 0.42],
    [890, 55, 1.03],
  ]) {
    const p = start
      .clone()
      .addScaledVector(forward, along)
      .addScaledVector(right, side);
    if (ground(p.x, p.z) > 1.6) continue;
    const object = master.clone(true);
    object.rotation.y = Math.atan2(forward.x, forward.z) + rotation;
    object.position.set(p.x, 1.02, p.z);
    scene.add(object);
    boats.push(object);
  }
  return (time) =>
    boats.forEach((o, i) => {
      o.position.y = 1.03 + 0.07 * Math.sin(time * 0.7 + i * 1.6);
      o.rotation.z = 0.009 * Math.sin(time * 0.6 + i);
    });
}
