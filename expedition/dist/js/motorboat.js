import * as T from "three";

// The source bowrider has marine fittings, a split windscreen, a tilting drive and a
// complete open cockpit. All additional helm geometry below is in metres, bow at -Z.
const TAU = Math.PI * 2;
const calibration = { angleStart: -2.25, angleEnd: 2.25 };
const clamp = T.MathUtils.clamp;

function finish(color, roughness, metalness = 0) {
  return new T.MeshStandardMaterial({ color, roughness, metalness });
}

function part(parent, geometry, material, x, y, z) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function deckPanel(width, height, depth, radius) {
  const x = width / 2,
    y = height / 2,
    r = Math.min(radius, x, y);
  const outline = new T.Shape();
  outline.moveTo(-x + r, -y);
  outline.lineTo(x - r, -y);
  outline.quadraticCurveTo(x, -y, x, -y + r);
  outline.lineTo(x, y - r);
  outline.quadraticCurveTo(x, y, x - r, y);
  outline.lineTo(-x + r, y);
  outline.quadraticCurveTo(-x, y, -x, y - r);
  outline.lineTo(-x, -y + r);
  outline.quadraticCurveTo(-x, -y, -x + r, -y);
  const geometry = new T.ExtrudeGeometry(outline, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geometry.translate(0, 0, -depth);
  return geometry;
}

function axialCylinder(parent, radius, depth, material, x, y, z, sides = 32) {
  const mesh = part(
    parent,
    new T.CylinderGeometry(radius, radius, depth, sides),
    material,
    x,
    y,
    z,
  );
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}

function imageTexture(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return { ctx: canvas.getContext("2d"), texture };
}

function dialFace(unit, maximum) {
  const { ctx, texture } = imageTexture(256, 256);
  ctx.translate(128, 128);
  const dial = ctx.createRadialGradient(-28, -37, 5, 0, 0, 124);
  dial.addColorStop(0, "#425151");
  dial.addColorStop(0.8, "#1c292b");
  dial.addColorStop(1, "#0b1012");
  ctx.fillStyle = dial;
  ctx.fillRect(-128, -128, 256, 256);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const major = 6;
  for (let i = 0; i <= major * 5; i++) {
    const fraction = i / (major * 5);
    const theta = T.MathUtils.lerp(
      calibration.angleStart,
      calibration.angleEnd,
      fraction,
    );
    const dx = Math.sin(theta),
      dy = -Math.cos(theta);
    const big = i % 5 === 0;
    ctx.strokeStyle = unit === "RPM" && fraction > 0.86 ? "#e47d64" : "#e2e6dc";
    ctx.lineWidth = big ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(dx * (big ? 88 : 95), dy * (big ? 88 : 95));
    ctx.lineTo(dx * 102, dy * 102);
    ctx.stroke();
    if (big) {
      ctx.fillStyle = "#f7f5e6";
      ctx.font = "600 23px sans-serif";
      ctx.fillText(String(Math.round(maximum * fraction)), dx * 73, dy * 73);
    }
  }
  ctx.fillStyle = "#cad4ca";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText(unit === "RPM" ? "RPM ×1000" : "KNOTS", 0, 39);
  texture.needsUpdate = true;
  return texture;
}

function analogGauge(parent, x, y, unit, maximum, chrome, dark) {
  const r = 0.059;
  axialCylinder(parent, r + 0.006, 0.012, chrome, x, y, 0.009, 40);
  const texture = dialFace(unit, maximum);
  const surface = new T.MeshBasicMaterial({ map: texture, toneMapped: false });
  part(parent, new T.CircleGeometry(r, 40), surface, x, y, 0.016);
  const pivot = new T.Group();
  pivot.position.set(x, y, 0.019);
  parent.add(pivot);
  const tip = new T.BufferGeometry();
  tip.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        -0.0038, -0.009, 0, 0.0038, -0.009, 0, 0.001, 0.049, 0, -0.0038, -0.009,
        0, 0.001, 0.049, 0, -0.001, 0.049, 0,
      ],
      3,
    ),
  );
  const needleMaterial = new T.MeshBasicMaterial({
    color: 0xff8863,
    side: T.DoubleSide,
  });
  part(pivot, tip, needleMaterial, 0, 0, 0);
  axialCylinder(pivot, 0.006, 0.003, dark, 0, 0, 0.002);
  return (value) => {
    const fraction = clamp(value / maximum, 0, 1);
    pivot.rotation.z = -T.MathUtils.lerp(
      calibration.angleStart,
      calibration.angleEnd,
      fraction,
    );
  };
}

function chartplotter(parent, x, y, dark) {
  part(parent, deckPanel(0.201, 0.137, 0.016, 0.013), dark, x, y, 0.008);
  const { ctx, texture } = imageTexture(320, 188);
  const display = new T.MeshBasicMaterial({ map: texture, toneMapped: false });
  part(parent, new T.PlaneGeometry(0.181, 0.113), display, x, y, 0.014);
  let prior = "";
  return (heading, knots) => {
    const degrees =
      ((Math.round(T.MathUtils.radToDeg(heading)) % 360) + 360) % 360;
    const speed = knots.toFixed(1);
    const value = degrees + "/" + speed;
    if (value === prior) return;
    prior = value;
    ctx.fillStyle = "#0c2023";
    ctx.fillRect(0, 0, 320, 188);
    ctx.strokeStyle = "#335255";
    ctx.lineWidth = 1;
    for (let i = 0; i < 194; i += 24) {
      ctx.beginPath();
      ctx.moveTo(i, 22);
      ctx.lineTo(i, 174);
      ctx.stroke();
    }
    for (let i = 25; i < 178; i += 24) {
      ctx.beginPath();
      ctx.moveTo(4, i);
      ctx.lineTo(188, i);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(96, 97);
    ctx.rotate(-heading);
    for (const radius of [34, 60]) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TAU);
      ctx.strokeStyle = "#668c8a";
      ctx.stroke();
    }
    ctx.fillStyle = "#e6c67e";
    ctx.font = "600 15px sans-serif";
    ctx.textAlign = "center";
    for (const [letter, dx, dy] of [
      ["N", 0, -63],
      ["E", 68, 5],
      ["S", 0, 76],
      ["W", -68, 5],
    ]) {
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(heading);
      ctx.fillText(letter, 0, 0);
      ctx.restore();
    }
    ctx.restore();
    ctx.fillStyle = "#e5efe5";
    ctx.beginPath();
    ctx.moveTo(96, 70);
    ctx.lineTo(107, 112);
    ctx.lineTo(96, 105);
    ctx.lineTo(85, 112);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = "left";
    ctx.fillStyle = "#8dd1b7";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText("COMPASS", 8, 17);
    ctx.fillText("HDG", 209, 41);
    ctx.fillText("SOG · KT", 209, 116);
    ctx.fillStyle = "#edf5e9";
    ctx.font = "bold 36px monospace";
    ctx.fillText(String(degrees).padStart(3, "0") + "°", 206, 77);
    ctx.fillText(speed, 206, 152);
    texture.needsUpdate = true;
  };
}

function steeringAssembly(parent, chrome, rubber, ivory) {
  const column = new T.Group();
  column.position.set(0.6, 0.608, -0.483);
  column.rotation.x = -0.54;
  parent.add(column);
  axialCylinder(column, 0.05, 0.16, rubber, 0, 0, -0.06);
  const wheel = new T.Group();
  column.add(wheel);
  const ring = part(
    wheel,
    new T.TorusGeometry(0.163, 0.014, 12, 64),
    rubber,
    0,
    0,
    0.034,
  );
  ring.name = "Leather helm rim";
  part(wheel, new T.TorusGeometry(0.159, 0.0045, 8, 64), chrome, 0, 0, 0.026);
  for (const angle of [-1.2, 1.2, Math.PI]) {
    const spoke = new T.Shape();
    spoke.moveTo(-0.022, 0.022);
    spoke.lineTo(-0.014, 0.144);
    spoke.lineTo(0.013, 0.153);
    spoke.lineTo(0.021, 0.024);
    spoke.closePath();
    const opening = new T.Path();
    opening.absellipse(0, 0.09, 0.005, 0.028, 0, TAU, true, 0);
    spoke.holes.push(opening);
    const geo = new T.ExtrudeGeometry(spoke, {
      depth: 0.0065,
      bevelEnabled: false,
      curveSegments: 8,
    });
    const arm = part(wheel, geo, chrome, 0, 0, 0.0235);
    arm.rotation.z = angle;
  }
  axialCylinder(wheel, 0.044, 0.024, chrome, 0, 0, 0.031);
  axialCylinder(wheel, 0.035, 0.009, ivory, 0, 0, 0.048);
  return wheel;
}

function throttleAssembly(parent, chrome, leather, dark) {
  const throttle = new T.Group();
  throttle.position.set(1.005, 0.596, -0.225);
  parent.add(throttle);
  const mount = part(
    throttle,
    deckPanel(0.08, 0.255, 0.035, 0.025),
    dark,
    0,
    -0.029,
    -0.02,
  );
  mount.rotation.x = -Math.PI / 2;
  const lever = new T.Group();
  throttle.add(lever);
  part(
    lever,
    new T.CylinderGeometry(0.008, 0.011, 0.13, 12),
    chrome,
    0,
    0.065,
    0,
  );
  const grip = part(
    lever,
    new T.SphereGeometry(1, 16, 12),
    leather,
    0,
    0.144,
    0,
  );
  grip.scale.set(0.032, 0.03, 0.046);
  return lever;
}

function meshFrom(vertices, indices, uv) {
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  if (uv) geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

function tube(parent, path, radius, material, closed = false) {
  const curve = new T.CatmullRomCurve3(
    path.map((p) => new T.Vector3(...p)),
    closed,
  );
  const geo = new T.TubeGeometry(
    curve,
    Math.max(12, path.length * 3),
    radius,
    7,
    closed,
  );
  return part(parent, geo, material, 0, 0, 0);
}

function instrumentPod(parent, x, coaming, dash, dark, chrome) {
  // Loft the helm from cockpit sole to instrument binnacle, narrowing the footwell at the base.
  const rings = [
    [0.053, 0.285, -0.51, -1.11],
    [0.22, 0.31, -0.525, -1.12],
    [0.43, 0.351, -0.59, -1.12],
    [0.68, 0.375, -0.733, -1.13],
    [0.83, 0.37, -0.81, -1.1],
    [0.867, 0.342, -0.87, -1.07],
  ];
  const positions = [],
    indices = [];
  for (const [y, w, front, rear] of rings) {
    const r = 0.047;
    for (const [dx, z] of [
      [-w + r, front],
      [w - r, front],
      [w, front - r],
      [w, rear + r],
      [w - r, rear],
      [-w + r, rear],
      [-w, rear + r],
      [-w, front - r],
    ])
      positions.push(x + dx, y, z);
  }
  for (let j = 1; j < rings.length; j++)
    for (let k = 0; k < 8; k++) {
      const a = (j - 1) * 8 + k,
        b = (j - 1) * 8 + ((k + 1) % 8),
        c = a + 8,
        d = b + 8;
      indices.push(a, b, c, c, b, d);
    }
  const top = 8 * (rings.length - 1);
  for (let i = 1; i < 7; i++) indices.push(top, top + i + 1, top + i);
  coaming.side = T.DoubleSide;
  part(parent, meshFrom(positions, indices), coaming, 0, 0, 0);
  const brow = new T.Group();
  brow.position.set(x, 0.868, -0.947);
  parent.add(brow);
  const cap = part(brow, deckPanel(0.691, 0.215, 0.03, 0.048), dash, 0, 0, 0);
  cap.rotation.x = -Math.PI / 2;
  if (x < 0) {
    const locker = new T.Group();
    locker.position.set(x, 0.59, -0.646);
    locker.rotation.x = -0.46;
    parent.add(locker);
    part(locker, deckPanel(0.54, 0.145, 0.012, 0.035), dash, 0, 0, 0);
    part(locker, deckPanel(0.09, 0.018, 0.008, 0.007), chrome, 0, 0.033, 0.012);
    tube(
      parent,
      [
        [x - 0.185, 0.482, -0.602],
        [x - 0.173, 0.459, -0.566],
        [x - 0.134, 0.45, -0.551],
        [x + 0.135, 0.45, -0.551],
        [x + 0.174, 0.461, -0.567],
        [x + 0.185, 0.482, -0.602],
      ],
      0.011,
      chrome,
    );
  } else {
    // Fuse the steering column to the molded pod.
    tube(
      parent,
      [
        [x, 0.65, -0.742],
        [x, 0.618, -0.6],
        [x, 0.606, -0.48],
      ],
      0.043,
      dark,
    );
  }
}

function cockpitSole(parent, wood, edge, chrome) {
  // The sole rests above the static waterplane and follows the taper of the bow seating well.
  const stations = [
    [-2.7, 0.15],
    [-2.48, 0.31],
    [-2.18, 0.49],
    [-1.76, 0.71],
    [-1.38, 0.87],
    [-0.93, 0.97],
    [-0.42, 1.039],
    [0.36, 1.073],
    [1.14, 1.073],
    [2.05, 1.046],
    [2.64, 0.962],
    [2.85, 0.865],
  ];
  const positions = [],
    uv = [],
    indices = [];
  for (let i = 0; i < stations.length; i++) {
    const [z, w] = stations[i];
    positions.push(-w, 0.108, z, w, 0.108, z);
    uv.push(z * 0.3 + 0.17, -w * 1.32, z * 0.3 + 0.17, w * 1.32);
    if (i) {
      const k = i * 2;
      indices.push(k - 2, k, k - 1, k, k + 1, k - 1);
    }
  }
  part(parent, meshFrom(positions, indices, uv), wood, 0, 0, 0);
  for (const side of [-1, 1])
    tube(
      parent,
      stations.map(([z, w]) => [w * side, 0.11, z]),
      0.014,
      edge,
    );
  // Aft boarding platform, its teak cap and visible stainless rungs.
  const platform = new T.Group();
  platform.position.set(0, 0.105, 3.29);
  parent.add(platform);
  const base = part(
    platform,
    deckPanel(2.1, 0.64, 0.088, 0.125),
    edge,
    0,
    -0.054,
    0,
  );
  base.rotation.x = -Math.PI / 2;
  const xy = [
    [-0.97, -0.252],
    [0.97, -0.252],
    [1.018, -0.202],
    [1.018, 0.178],
    [0.975, 0.242],
    [-0.975, 0.242],
    [-1.018, 0.178],
    [-1.018, -0.202],
  ];
  const pv = [],
    pu = [],
    pi = [];
  xy.forEach(([x, z]) => {
    pv.push(x, -0.044, z);
    pu.push(z * 0.3 + 0.07, x * 1.32);
  });
  for (let j = 1; j < xy.length - 1; j++) pi.push(0, j + 1, j);
  part(platform, meshFrom(pv, pi, pu), wood, 0, 0, 0);
  for (const x of [-0.79, -0.49]) {
    tube(
      platform,
      [
        [x, -0.042, 0.08],
        [x, -0.015, 0.19],
        [x, -0.022, 0.29],
        [x, -0.075, 0.31],
        [x, -0.25, 0.31],
      ],
      0.012,
      chrome,
    );
  }
  tube(
    platform,
    [
      [-0.79, -0.165, 0.31],
      [-0.49, -0.165, 0.31],
    ],
    0.014,
    chrome,
  );
}

function transomHardware(parent, chrome, dark) {
  const lettering = imageTexture(512, 112);
  lettering.ctx.fillStyle = "#dddfce";
  lettering.ctx.textAlign = "center";
  lettering.ctx.font = "italic 600 69px Georgia,serif";
  lettering.ctx.fillText("Atlas", 256, 84);
  lettering.texture.needsUpdate = true;
  const badge = new T.MeshBasicMaterial({
    map: lettering.texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  part(parent, new T.PlaneGeometry(0.48, 0.11), badge, 0, 0.223, 3.108);
  const vent = deckPanel(0.235, 0.07, 0.006, 0.027);
  for (const sign of [-1, 1]) {
    const x = sign * 0.71;
    part(parent, vent, chrome, x, 0.349, 3.109);
    part(parent, deckPanel(0.209, 0.05, 0.005, 0.018), dark, x, 0.349, 3.116);
    for (let row = -1; row <= 1; row++) {
      const slat = part(
        parent,
        new T.BoxGeometry(0.179, 0.0045, 0.006),
        chrome,
        x,
        0.349 + row * 0.013,
        3.121,
      );
      slat.rotation.x = -0.36;
    }
    axialCylinder(parent, 0.032, 0.016, chrome, sign * 0.45, 0.117, 3.109);
    axialCylinder(parent, 0.022, 0.006, dark, sign * 0.45, 0.117, 3.123);
    tube(
      parent,
      [
        [sign * 0.635, 0.511, 3.103],
        [sign * 0.654, 0.551, 3.141],
        [sign * 0.684, 0.563, 3.156],
        [sign * 0.842, 0.563, 3.156],
        [sign * 0.871, 0.554, 3.144],
        [sign * 0.892, 0.511, 3.103],
      ],
      0.0105,
      chrome,
    );
  }
  // The mooring line is coiled on the sole, clear of the two seated crew.
  const hemp = finish(0x9c8664, 0.91);
  const loop = [];
  for (let i = 0; i <= 105; i++) {
    const phase = (i / 105) * TAU * 4.65,
      radius = 0.038 + (i / 105) * 0.108;
    loop.push([
      -0.824 + Math.cos(phase) * radius,
      0.117 + (i / 105) * 0.013,
      1.22 + Math.sin(phase) * radius * 1.36,
    ]);
  }
  loop.push([-0.73, 0.12, 1.31], [-0.66, 0.117, 1.36], [-0.63, 0.115, 1.42]);
  tube(parent, loop, 0.006, hemp);
}

function softCushion(parent, sx, sy, sz, material, x, y, z) {
  const g = new T.SphereGeometry(1, 32, 18),
    pos = g.attributes.position;
  const soften = (v) => Math.sign(v) * Math.abs(v) ** 0.59;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      soften(pos.getX(i)) * sx,
      soften(pos.getY(i)) * sy,
      soften(pos.getZ(i)) * sz,
    );
  }
  g.computeVertexNormals();
  return part(parent, g, material, x, y, z);
}

function bucketSeat(parent, x, cream, tan, welt, chrome) {
  const seat = new T.Group();
  seat.position.set(x, 0.0, -0.04);
  parent.add(seat);
  part(
    seat,
    new T.CylinderGeometry(0.116, 0.14, 0.025, 30),
    chrome,
    0,
    0.126,
    0,
  );
  part(
    seat,
    new T.CylinderGeometry(0.067, 0.08, 0.195, 24),
    chrome,
    0,
    0.237,
    0,
  );
  softCushion(seat, 0.277, 0.069, 0.264, cream, 0, 0.383, 0);
  softCushion(seat, 0.209, 0.053, 0.22, tan, 0, 0.412, -0.038);
  const sides = 24,
    levels = 12,
    positions = [],
    indices = [],
    rim = [];
  function surface(u, t, back) {
    const side = Math.abs(u);
    const x = u * (0.268 + 0.022 * Math.sin(Math.PI * t) - 0.016 * t * t);
    const y = 0.395 + t * (0.442 - 0.137 * side ** 3);
    const z =
      0.174 +
      0.079 * t -
      0.228 * side ** 2.7 -
      0.036 * Math.sin(t * Math.PI) +
      (back ? 0.069 : 0);
    return [x, y, z];
  }
  // Two joined skin surfaces fold around the driver and end at the upholstered top seam.
  for (let skin = 0; skin < 2; skin++)
    for (let j = 0; j <= levels; j++)
      for (let i = 0; i <= sides; i++) {
        positions.push(...surface((i * 2) / sides - 1, j / levels, skin));
      }
  const edge = sides + 1,
    span = edge * (levels + 1);
  for (let skin = 0; skin < 2; skin++)
    for (let j = 0; j < levels; j++)
      for (let i = 0; i < sides; i++) {
        const a = skin * span + j * edge + i,
          b = a + 1,
          c = a + edge,
          d = c + 1;
        if (skin) indices.push(a, b, c, c, b, d);
        else indices.push(a, c, b, c, d, b);
      }
  for (let i = 0; i < sides; i++) {
    const a = levels * edge + i;
    indices.push(a, a + 1, a + span, a + 1, a + span + 1, a + span);
  }
  for (const i of [0, sides])
    for (let j = 0; j < levels; j++) {
      const a = j * edge + i;
      indices.push(a, a + edge, a + span, a + edge, a + edge + span, a + span);
    }
  cream.side = T.DoubleSide;
  part(seat, meshFrom(positions, indices), cream, 0, 0, 0);
  for (let i = 0; i <= sides; i++) rim.push(surface((i * 2) / sides - 1, 1, 0));
  tube(seat, rim, 0.005, welt);
  const insert = softCushion(seat, 0.195, 0.157, 0.045, tan, 0, 0.62, 0.13);
  insert.rotation.x = 0.15;
  for (const offset of [-0.13, -0.067, 0, 0.067, 0.13]) {
    const strand = [];
    for (let j = 0; j <= 9; j++) {
      const v = -0.88 + j * 0.18;
      const u = offset / 0.195;
      const depth =
        0.045 *
        Math.max(0.001, 1 - Math.abs(u) ** 3.4 - Math.abs(v) ** 3.4) **
          (1 / 3.4);
      const y = v * 0.157,
        z = -depth;
      strand.push([
        offset,
        0.62 + y * Math.cos(0.15) - z * Math.sin(0.15),
        0.128 + y * Math.sin(0.15) + z * Math.cos(0.15),
      ]);
    }
    tube(seat, strand, 0.0013, welt);
  }
}

async function deckTimber() {
  const timber = await new T.TextureLoader().loadAsync(
    "assets/materials/wood.jpg",
  );
  timber.wrapS = timber.wrapT = T.RepeatWrapping;
  timber.anisotropy = 6;
  timber.colorSpace = T.SRGBColorSpace;
  const mat = new T.MeshStandardMaterial({
    map: timber,
    color: 0xffebb9,
    roughness: 0.45,
  });
  mat.side = T.DoubleSide;
  return mat;
}

function trimMaterials(scene) {
  const touched = new Set();
  scene.traverse((node) => {
    if (!node.isMesh) return;
    for (const m of [].concat(node.material)) {
      if (touched.has(m)) continue;
      touched.add(m);
      if (m.name === "Windscreen") {
        m.color.setHex(0x94b8bd);
        m.opacity = 0.2;
        m.depthWrite = false;
        m.roughness = 0.095;
      } else if (m.name === "Gelcoat_White") {
        m.color.setHex(0xf3f0de);
        m.roughness = 0.205;
        // The painted topsides sit below a fine boot stripe, clear of the cream cockpit.
        m.onBeforeCompile = (shader) => {
          shader.vertexShader =
            "varying vec3 hullPos; varying vec3 hullNormal;\n" +
            shader.vertexShader.replace(
              "#include <begin_vertex>",
              "#include <begin_vertex>\nhullPos=position;hullNormal=normal;",
            );
          shader.fragmentShader =
            "varying vec3 hullPos; varying vec3 hullNormal;\n" +
            shader.fragmentShader.replace(
              "#include <map_fragment>",
              `#include <map_fragment>
              float exterior=smoothstep(.04,.26,abs(hullNormal.x)+abs(hullNormal.z)-abs(hullNormal.y)*.42);
              float sheer=1.025+.029*pow(max(hullPos.z,0.),2.);
              float shell=smoothstep(.72,.93,abs(hullPos.x))+step(hullPos.z,-3.075)+smoothstep(1.9,3.,hullPos.z);
              float paint=clamp(shell,0.,1.)*exterior*(1.-smoothstep(sheer-.003,sheer+.003,hullPos.y));
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.015,.052,.061),paint);
              float stripe=1.-smoothstep(.0025,.0065,abs(hullPos.y-sheer+.023));
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.65,.52,.33),stripe*clamp(shell,0.,1.)*exterior);`,
            );
        };
      } else if (m.name === "Lamp_Red" || m.name === "Lamp_Green") {
        // Source geometry faces +Z and rotates 180° in-game. Exchange the
        // original lens positions so red is to port and green to starboard.
        node.position.x += m.name === "Lamp_Red" ? 0.20 : -0.20;
        m.emissiveIntensity = 0.48;
      } else if (m.name === "Deck") {
        // A recessed, diamond-moulded foothold on the existing foredeck. The
        // deck tapers forward in the source mesh's +Z direction.
        m.onBeforeCompile = (shader) => {
          shader.vertexShader = "varying vec3 deckPoint; varying float deckUp;\n" +
            shader.vertexShader.replace("#include <begin_vertex>",
              "#include <begin_vertex>\ndeckPoint=position; deckUp=normal.y;");
          shader.fragmentShader = "varying vec3 deckPoint; varying float deckUp;\n" +
            shader.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
              float z = deckPoint.z;
              float halfBeam = mix(.39, .125, smoothstep(2.84, 3.38, z));
              float border = max(abs(deckPoint.x)-halfBeam, max(2.84-z, z-3.38));
              float tread = (1.-smoothstep(-.002,.002,border))*smoothstep(.8,.95,deckUp);
              vec2 lattice = vec2(deckPoint.x*86.+z*56., deckPoint.x*86.-z*56.);
              vec2 ridge = abs(fract(lattice)-.5);
              float groove = 1.-smoothstep(.04,.21,min(ridge.x,ridge.y));
              float visible = 1.-smoothstep(.18,.65,max(fwidth(lattice.x),fwidth(lattice.y)));
              diffuseColor.rgb *= 1.-tread*(.14+.19*groove*visible);
              float rim = (1.-smoothstep(.002,.005,abs(border+.009)))*tread;
              diffuseColor.rgb *= 1.-.33*rim;`)
            .replace("#include <roughnessmap_fragment>",
              "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.78,tread);");
        };
      } else if (m.name === "Gelcoat_Navy" || m.name === "Gelcoat_Teal") {
        m.color.setHex(m.name === "Gelcoat_Navy" ? 0x102c3a : 0x2f6866);
        m.roughness = 0.18;
      } else if (m.name === "Vinyl_Beige" || m.name === "Vinyl_White") {
        // Long sewn channels on the centre panels of the marine upholstery.
        m.color.setHex(m.name === "Vinyl_Beige" ? 0xb58c63 : 0xe7dfc9);
        m.roughness = 0.54;
        if (m.name === "Vinyl_Beige") {
          m.onBeforeCompile = (shader) => {
            shader.vertexShader =
              "varying vec3 fabricCoord;\n" +
              shader.vertexShader.replace(
                "#include <begin_vertex>",
                "#include <begin_vertex>\nfabricCoord=position;",
              );
            shader.fragmentShader =
              "varying vec3 fabricCoord;\n" +
              shader.fragmentShader.replace(
                "#include <map_fragment>",
                `#include <map_fragment>
                float edge=abs(fract(fabricCoord.x*12.5+.23)-.5);
                float stitch=1.0-smoothstep(.003,max(.016,fwidth(edge)*1.1),edge);
                float shadow=1.0-smoothstep(.006,.10,edge);
                float crown=1.0-smoothstep(.07,.41,edge);
                diffuseColor.rgb *= 1.0-.18*shadow-.20*stitch+.036*crown;`,
              );
          };
        }
      } else if (m.name === "Stainless") m.roughness = 0.23;
    }
  });
}

export async function boatModel(loadGLB) {
  const [{ scene }, wood] = await Promise.all([
    loadGLB("assets/models/boat-bowrider.glb"),
    deckTimber(),
  ]);
  const boat = new T.Group();
  boat.name = "Bowrider 7.5";
  scene.rotation.y = Math.PI;
  scene.position.y = -0.64;
  trimMaterials(scene);
  boat.add(scene);
  const interior = new T.Group();
  interior.position.y = 0.1;
  boat.add(interior);
  const dashboard = new T.Group();
  dashboard.name = "Marine instruments";
  dashboard.position.set(0.612, 0.768, -0.745);
  dashboard.rotation.x = -0.48;
  interior.add(dashboard);
  const dark = finish(0x192328, 0.65),
    chrome = finish(0xc2c9c4, 0.24, 0.92);
  const rubber = finish(0x282620, 0.63),
    ivory = finish(0xb49874, 0.47, 0.06);
  const coaming = finish(0xe9e7d8, 0.35),
    cream = finish(0xeae2d1, 0.5);
  const tan = finish(0xab835f, 0.57),
    welt = finish(0x936f50, 0.66);
  cockpitSole(interior, wood, coaming, chrome);
  transomHardware(interior, chrome, dark);
  for (const x of [-0.6, 0.6]) {
    instrumentPod(interior, x, coaming, rubber, dark, chrome);
    bucketSeat(interior, x, cream, tan, welt, chrome);
  }
  for (const x of [-0.66, 0, 0.66]) {
    softCushion(interior, 0.317, 0.06, 0.276, cream, x, 0.662, 2.761);
    softCushion(interior, 0.264, 0.023, 0.233, tan, x, 0.704, 2.768);
  }
  part(dashboard, deckPanel(0.754, 0.219, 0.139, 0.046), dark, 0, 0, 0);
  part(
    dashboard,
    deckPanel(0.693, 0.17, 0.008, 0.04),
    finish(0x3e4140, 0.38, 0.32),
    0,
    -0.007,
    0.003,
  );
  const speedDial = analogGauge(
    dashboard,
    -0.222,
    -0.008,
    "KT",
    60,
    chrome,
    dark,
  );
  const revDial = analogGauge(
    dashboard,
    -0.075,
    -0.008,
    "RPM",
    6,
    chrome,
    dark,
  );
  const chart = chartplotter(dashboard, 0.136, -0.007, dark);
  const wheel = steeringAssembly(interior, chrome, rubber, ivory);
  const throttle = throttleAssembly(interior, chrome, rubber, dark);
  const drive = scene.getObjectByName("Drive"),
    propeller = scene.getObjectByName("Propeller");
  let wheelAngle = 0,
    shownKnots = 0,
    lastDraw = -1;
  speedDial(0);
  revDial(0.75);
  chart(0, 0);
  boat.userData.camera = {
    eye: [0.6, 1.21, 0.27],
    chase: [0, 2.65, 8.05],
    tilt: -0.18,
    focusHeight: 0.71,
  };
  boat.userData.waterline = [
    [-2.696, 0],
    [-2.5, 0.105],
    [-2, 0.333],
    [-1.5, 0.542],
    [-1.25, 0.904],
    [-1, 0.908],
    [0, 0.93],
    [1.5, 0.93],
    [2.2, 0.928],
    [3.1, 0.922],
  ];
  boat.userData.updateVisual = (state) => {
    const dt = Math.min(0.15, Math.max(0, state.dt));
    const load = clamp(Math.abs(state.speed) / (state.maxSpeed || 1), 0, 1);
    const ease = 1 - Math.exp(-7 * dt);
    wheelAngle = T.MathUtils.lerp(
      wheelAngle,
      clamp(state.steering, -1, 1) * 1.8,
      ease,
    );
    wheel.rotation.z = -wheelAngle;
    if (drive) drive.rotation.y = wheelAngle * 0.26;
    if (propeller) propeller.rotation.z -= dt * (4 + load * 58);
    throttle.rotation.x = -0.12 - 0.58 * load + (state.braking ? 0.14 : 0);
    const knots = Math.abs(state.speed) * 1.943844;
    shownKnots = T.MathUtils.lerp(shownKnots, knots, ease);
    speedDial(shownKnots);
    revDial(0.72 + 4.68 * Math.sqrt(load));
    if (
      state.cockpit &&
      (state.elapsed - lastDraw > 0.11 || state.elapsed < lastDraw)
    ) {
      chart(state.heading, shownKnots);
      lastDraw = state.elapsed;
    }
  };
  return boat;
}
