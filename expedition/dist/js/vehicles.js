import * as T from "three";
import { GLTFLoader } from "../vendor/GLTFLoader.js";
import { DRACOLoader } from "../vendor/DRACOLoader.js";

const paint = (color, metalness = 0.1, roughness = 0.4) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
function modelKit() {
  const group = new T.Group();
  function mesh(geometry, material, x, y, z) {
    const obj = new T.Mesh(geometry, material);
    obj.position.set(x, y, z);
    group.add(obj);
    return obj;
  }
  function box(x, y, z, w, h, d, m) {
    return mesh(new T.BoxGeometry(w, h, d), m, x, y, z);
  }
  function oval(x, y, z, w, h, d, m) {
    const o = mesh(new T.SphereGeometry(1, 32, 20), m, x, y, z);
    o.scale.set(w, h, d);
    return o;
  }
  function rod(a, b, r, m) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b),
      v = end.clone().sub(start),
      mid = start.add(end).multiplyScalar(0.5);
    const o = mesh(
      new T.CylinderGeometry(r, r, v.length(), 10),
      m,
      mid.x,
      mid.y,
      mid.z,
    );
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
    return o;
  }
  return { group, mesh, box, oval, rod };
}
function boat() {
  const { group, mesh, box, oval, rod } = modelKit(),
    cream = paint(0xe9e4d1, 0.17, 0.26),
    navy = paint(0x164750, 0.35, 0.22),
    wood = paint(0xad6534, 0.18, 0.3),
    seam = paint(0x74452b),
    chrome = paint(0xbcc7c5, 0.8, 0.19),
    leather = paint(0xf1dcba, 0, 0.62);
  // Stations around a runabout hull, from transom to bow. Centreline runs along -Z.
  const stations = [
    [3.65, 0.95, 0.59],
    [3.3, 1.23, 0.66],
    [1.6, 1.45, 0.72],
    [-0.5, 1.44, 0.78],
    [-2, 1.22, 0.88],
    [-3.25, 0.72, 1.02],
    [-4.05, 0.04, 1.1],
  ];
  const grain = new T.TextureLoader().load("assets/materials/wood.jpg");
  grain.colorSpace = T.SRGBColorSpace;
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.anisotropy = 8;
  wood.map = grain;
  wood.color.setHex(0xd69865);
  wood.roughness = 0.27;
  function panels(ring, mat) {
    const xyz = [],
      uv = [],
      indices = [];
    stations.forEach(([z, w, h], i) => {
      for (const [x, y] of ring(w, h)) {
        xyz.push(x, y, z);
        uv.push((x + 1.5) * 0.71, (z + 4.05) * 0.21);
      }
      if (i) {
        const n = ring(w, h).length;
        for (let j = 0; j < n - 1; j++) {
          const k = (i - 1) * n + j;
          indices.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
        }
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    mat.side = T.DoubleSide;
    mesh(g, mat, 0, 0, 0);
  }
  panels(
    (w, h) => [
      [-w, h],
      [-w * 0.93, 0.07],
      [-w * 0.65, -0.31],
      [0, -0.48],
      [w * 0.65, -0.31],
      [w * 0.93, 0.07],
      [w, h],
    ],
    navy,
  );
  panels(
    (w, h) => [
      [-w, h - 0.17],
      [-w, h],
      [w, h],
      [w, h - 0.17],
    ],
    cream,
  );
  panels(
    (w, h) => [
      [-w * 0.94, h + 0.012],
      [w * 0.94, h + 0.012],
    ],
    wood,
  );
  box(0, 0.28, 3.62, 1.86, 0.63, 0.07, navy);
  for (const side of [-1, 1])
    for (let i = 1; i < stations.length; i++) {
      const [a, b] = [stations[i - 1], stations[i]];
      rod(
        [side * a[1], a[2] + 0.02, a[0]],
        [side * b[1], b[2] + 0.02, b[0]],
        0.025,
        chrome,
      );
    }
  for (let x = -1.05; x < 1.1; x += 0.13) {
    const end = -3.9 + Math.abs(x) * 1.45;
    rod([x, 0.795, -0.65], [x, 0.99, end], 0.009, seam);
  }
  box(0, 0.75, 1.45, 2.16, 0.12, 2.95, navy);
  const piping = paint(0xcab591, 0.07, 0.67);
  for (const x of [-0.59, 0.59]) {
    oval(x, 0.89, 0.28, 0.41, 0.13, 0.39, leather);
    const back = oval(x, 1.09, 0.61, 0.42, 0.35, 0.12, leather);
    back.rotation.x = 0.1;
    for (let k = -2; k <= 2; k++)
      rod(
        [x + k * 0.105, 0.9, 0.506],
        [x + k * 0.105, 1.37, 0.56],
        0.007,
        piping,
      );
  }
  oval(0, 0.89, 2.37, 1.05, 0.15, 0.43, leather);
  oval(0, 1.08, 2.72, 1.05, 0.3, 0.14, leather);
  for (let k = -6; k <= 6; k++)
    rod([k * 0.14, 0.96, 2.59], [k * 0.14, 1.25, 2.63], 0.008, piping);
  for (const x of [-1.15, 1.15]) {
    rod([x, 0.82, 1.75], [x, 1.01, 1.68], 0.033, chrome);
    rod([x, 1.01, 1.68], [x, 1.01, 0.84], 0.035, chrome);
    rod([x, 1.01, 0.84], [x, 0.82, 0.77], 0.033, chrome);
  }
  const glass = new T.MeshPhysicalMaterial({
    color: 0xb9e4de,
    transparent: true,
    opacity: 0.46,
    metalness: 0.32,
    roughness: 0.08,
    side: T.DoubleSide,
  });
  const wind = box(0, 1.21, -0.63, 2.46, 0.66, 0.039, glass);
  wind.rotation.x = -0.28;
  for (const x of [-1.22, 0, 1.22])
    rod([x, 0.85, -0.53], [x, 1.55, -0.72], 0.026, chrome);
  rod([-1.24, 1.55, -0.72], [1.24, 1.55, -0.72], 0.025, chrome);
  const helm = mesh(
    new T.TorusGeometry(0.17, 0.023, 8, 24),
    chrome,
    -0.58,
    1.02,
    -0.3,
  );
  helm.rotation.x = -0.38;
  box(0, 0.1, 3.95, 1.8, 0.09, 0.56, wood);
  for (const x of [-0.96, 0.96]) {
    oval(x, 0.7, 2.97, 0.1, 0.04, 0.16, chrome);
    rod([x, 0.75, 2.9], [x, 0.92, 2.49], 0.024, chrome);
  }
  return group;
}
function aircraft() {
  const { group, mesh, oval, rod } = modelKit(),
    cream = paint(0xf6e6c7, 0.3, 0.29),
    blue = paint(0x07505f, 0.38, 0.27),
    orange = paint(0xd9542d, 0.32, 0.24),
    black = paint(0x202525, 0.12, 0.51),
    chrome = paint(0xb8bec2, 0.76, 0.22),
    glass = paint(0x476c79, 0.7, 0.13);
  // Elliptic cross sections keep the cowling broad and taper the tail.
  const stations = [
    [-3.52, 0.36, 0.48, 0.03],
    [-3.17, 0.78, 0.78, 0.08],
    [-2.1, 0.85, 0.88, 0.1],
    [-0.7, 0.92, 0.92, 0.15],
    [1.15, 0.85, 0.8, 0.18],
    [2.5, 0.6, 0.59, 0.24],
    [4.9, 0.16, 0.24, 0.42],
    [5.43, 0.035, 0.11, 0.47],
  ];
  const pos = [],
    cols = [],
    idx = [];
  for (let j = 0; j < stations.length; j++) {
    const [z, w, h, y] = stations[j];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2,
        s = Math.sin(a);
      pos.push(w * Math.cos(a), y + s * h, z);
      const c = (j < 2 ? orange : s < -0.22 ? blue : cream).color;
      cols.push(c.r, c.g, c.b);
      if (i && j) {
        const k = j * 41 + i;
        idx.push(k - 42, k - 1, k, k - 42, k, k - 41);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  mesh(
    g,
    new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.2,
      roughness: 0.36,
      side: T.DoubleSide,
    }),
    0,
    1.28,
    0,
  );
  oval(0, 2.04, -0.55, 0.81, 0.56, 1.33, glass);
  for (const x of [-0.77, 0.77]) {
    rod([x, 1.82, -1.69], [x * 0.77, 2.5, -0.77], 0.045, cream);
    rod([x, 1.84, 0.52], [x * 0.82, 2.47, 0.1], 0.04, cream);
  }
  function wing(points, y, thickness, material) {
    const shape = new T.Shape();
    points.forEach(([x, z], i) =>
      i ? shape.lineTo(x, -z) : shape.moveTo(x, -z),
    );
    shape.closePath();
    const geom = new T.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelSize: 0.085,
      bevelThickness: 0.055,
      bevelSegments: 3,
    });
    const m = mesh(geom, material, 0, y, 0);
    m.rotation.x = -Math.PI / 2;
    return m;
  }
  for (const s of [-1, 1]) {
    wing(
      [
        [s * 0.3, -1.33],
        [s * 5.65, -0.89],
        [s * 6, -0.55],
        [s * 5.93, 0.23],
        [s * 5.48, 0.52],
        [s * 0.3, 0.81],
      ],
      2.48,
      0.09,
      cream,
    );
    wing(
      [
        [s * 5.55, -0.83],
        [s * 5.89, -0.57],
        [s * 5.82, 0.23],
        [s * 5.45, 0.43],
      ],
      2.58,
      0.012,
      orange,
    );
    rod([s * 0.68, 1.02, -0.27], [s * 3.75, 2.48, -0.35], 0.043, chrome);
    wing(
      [
        [0, 3.96],
        [s * 2.01, 4.65],
        [s * 2.07, 5],
        [s * 0.13, 4.99],
      ],
      1.84,
      0.055,
      cream,
    );
    rod([s * 0.55, 0.88, -0.8], [s * 1.39, 0.15, -0.65], 0.07, chrome);
    const tire = mesh(
      new T.TorusGeometry(0.27, 0.12, 12, 24),
      black,
      s * 1.39,
      0.12,
      -0.65,
    );
    tire.rotation.y = Math.PI / 2;
    oval(s * 1.39, 0.12, -0.65, 0.11, 0.16, 0.16, chrome);
  }
  const tail = oval(0, 2.41, 4.63, 0.09, 1.05, 0.73, orange);
  tail.rotation.x = 0.31;
  const prop = new T.Group();
  prop.position.set(0, 1.31, -3.55);
  group.add(prop);
  for (const s of [-1, 1]) {
    const blade = new T.Mesh(new T.SphereGeometry(1, 12, 8), black);
    blade.scale.set(0.12, 0.85, 0.04);
    blade.position.y = s * 0.76;
    prop.add(blade);
  }
  oval(0, 1.3, -3.57, 0.21, 0.21, 0.33, chrome);
  group.userData.prop = prop;
  return group;
}
export async function vehicleModel(mode) {
  if (mode === "boat") return boat();
  if (mode === "plane") return aircraft();
  const draco = new DRACOLoader().setDecoderPath("vendor/draco/");
  const loader = new GLTFLoader().setDRACOLoader(draco);
  try {
    const { scene } = await loader.loadAsync("assets/models/ferrari.glb");
    const model = scene.children[0];
    const body = model.getObjectByName("body");
    if (body)
      body.material = new T.MeshPhysicalMaterial({
        color: 0xc74824,
        metalness: 0.52,
        roughness: 0.26,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
      });
    const glass = model.getObjectByName("glass");
    if (glass)
      glass.material = new T.MeshPhysicalMaterial({
        color: 0x78989c,
        metalness: 0.4,
        roughness: 0.12,
        transparent: true,
        opacity: 0.46,
      });
    const group = new T.Group();
    group.add(model);
    const bounds = new T.Box3().setFromObject(model);
    model.position.y -= bounds.min.y;
    const front = model.getObjectByName("wheel_fl"),
      rear = model.getObjectByName("wheel_rl");
    if (
      front &&
      rear &&
      front.getWorldPosition(new T.Vector3()).z >
        rear.getWorldPosition(new T.Vector3()).z
    )
      group.rotation.y = Math.PI;
    const mount = new T.Group();
    mount.add(group);
    return mount;
  } finally {
    draco.dispose();
  }
}
