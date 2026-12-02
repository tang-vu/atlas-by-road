import * as T from "three";

const { clamp, degToRad } = T.MathUtils;

function standard(color, metalness, roughness) {
  return new T.MeshStandardMaterial({ color, metalness, roughness });
}

function canvasMap(width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  paint?.(context);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, context };
}

function wovenMaterial() {
  const { texture } = canvasMap(64, 64, (context) => {
    context.fillStyle = "#141619";
    context.fillRect(0, 0, 64, 64);
    for (let row = -4; row < 12; row++) {
      for (let column = -1; column < 9; column++) {
        const x = column * 8;
        const y = row * 8 + (column % 2) * 8;
        const thread = context.createLinearGradient(x, y, x + 8, y);
        thread.addColorStop(0, "#121418");
        thread.addColorStop(0.46, "#545960");
        thread.addColorStop(1, "#202328");
        context.fillStyle = thread;
        context.fillRect(x, y, 7.8, 13.7);
      }
    }
  });
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.rotation = Math.PI / 4;
  return new T.MeshPhysicalMaterial({
    color: 0x999b9f,
    map: texture,
    roughness: 0.39,
    metalness: 0.22,
    clearcoat: 0.78,
    clearcoatRoughness: 0.3,
  });
}

// A very shallow, millimetre-scale ripple breaks up the clear lacquer's highlight.
// Bake the slopes once so the hood costs a single mipmapped lookup per pixel.
function lacquerNormal() {
  const size = 64, data = new Uint8Array(size * size * 4);
  const noise = new Float32Array(size * size), smooth = new Float32Array(noise.length);
  const at = (x, y) => ((x + size) % size) + size * ((y + size) % size);
  let seed = 5487;
  for (let i = 0; i < noise.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    noise[i] = seed / 4294967296;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    smooth[at(x, y)] = (4 * noise[at(x, y)] + noise[at(x - 1, y)] +
      noise[at(x + 1, y)] + noise[at(x, y - 1)] + noise[at(x, y + 1)]) / 8;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = smooth[at(x - 1, y)] - smooth[at(x + 1, y)];
    const dy = smooth[at(x, y - 1)] - smooth[at(x, y + 1)];
    const inv = 1 / Math.hypot(dx, dy, 1), i = at(x, y) * 4;
    data.set([127.5 * (1 + dx * inv), 127.5 * (1 + dy * inv), 127.5 * (1 + inv), 255], i);
  }
  const map = new T.DataTexture(data, size, size);
  map.channel = 1;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function paintCoordinates(geometry) {
  const { position, normal } = geometry.attributes, uv = [];
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(normal.getX(i)), y = Math.abs(normal.getY(i)), z = Math.abs(normal.getZ(i));
    // The source paint has constant UVs. Project each panel in local metres onto
    // its most face-on plane and give the clearcoat its own UV channel.
    if (x >= y && x >= z) uv.push(position.getZ(i), position.getY(i));
    else if (y > z) uv.push(position.getX(i), position.getZ(i));
    else uv.push(position.getX(i), position.getY(i));
  }
  geometry.setAttribute("uv1", new T.Float32BufferAttribute(uv.map(v => v / 0.105), 2));
}

function materials() {
  const lens = new T.MeshPhysicalMaterial({
    color: 0xb9d0d5,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
    metalness: 0.04,
    roughness: 0.11,
    clearcoat: 0.65,
    clearcoatRoughness: 0.08,
    side: T.DoubleSide,
    forceSinglePass: true,
  });
  const brake = new T.MeshPhysicalMaterial({
    color: 0x92101a,
    roughness: 0.22,
    metalness: 0.16,
    clearcoat: 1,
    emissive: 0xff1410,
    emissiveIntensity: 0.14,
  });
  const rearLens = brake.clone();
  const shiftLight = standard(0x671716, 0.12, 0.34);
  shiftLight.emissive.setHex(0xff4e23);
  const satin = standard(0xb8bfbe, 0.86, 0.25);
  const carbon = wovenMaterial();
  return {
    Body_Color: new T.MeshPhysicalMaterial({
      color: 0xbb231d,
      roughness: 0.22,
      metalness: 0.48,
      clearcoat: 1,
      clearcoatRoughness: 0.07,
      clearcoatNormalMap: lacquerNormal(),
      clearcoatNormalScale: new T.Vector2(0.038, 0.038),
      envMapIntensity: 1.14,
    }),
    Leather_red: standard(0x955637, 0.02, 0.7),
    Leather: standard(0x29292a, 0.01, 0.81),
    Interior_dark: standard(0x292a2b, 0.05, 0.68),
    Interior_light: standard(0x373738, 0.09, 0.6),
    plastic_gray: standard(0x28292b, 0.05, 0.61),
    metal_gray: satin,
    Glass_Gray: lens,
    Carbon_Fiber: carbon,
    metal_chrome: standard(0xd2d7d7, 0.93, 0.1),
    Carpet: standard(0x27272a, 0.0, 0.98),
    Tires: standard(0x292a2a, 0.02, 0.91),
    Taillight_Glass: rearLens,
    Projector_Glass: new T.MeshPhysicalMaterial({
      color: 0xd5e0ea,
      metalness: 0.52,
      roughness: 0.14,
      clearcoat: 1,
      emissive: 0xdce9ff,
      emissiveIntensity: 0.5,
    }),
    Turn_Signal_LED: new T.MeshStandardMaterial({
      color: 0xfff6db,
      emissive: 0xfff1d6,
      emissiveIntensity: 1.2,
      roughness: 0.25,
    }),
    Ferrari_Yellow: standard(0xefb322, 0.18, 0.27),
    _0098_DodgerBlue: standard(0x3878a7, 0.14, 0.37),
    rim: standard(0x858d92, 0.85, 0.24),
    rotor: standard(0x626565, 0.7, 0.55),
    wheelBarrel: standard(0x41464b, 0.75, 0.35),
    caliper: standard(0xde9d29, 0.35, 0.31),
    brake,
    rearLens,
    shiftLight,
  };
}

function refinish(root, palette) {
  root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    let finish = palette[mesh.material.name];
    if (finish === palette.Body_Color) paintCoordinates(mesh.geometry);
    if (mesh.name.startsWith("rim_")) finish = palette.rim;
    if (/^wheel(?:_\d+)?$/.test(mesh.name)) finish = palette.wheelBarrel;
    if (/^brake(?:_\d+)?$/.test(mesh.name)) finish = palette.rotor;
    if (/^nuts(?:_\d+)?$/.test(mesh.name)) finish = palette.metal_chrome;
    if (mesh.name === "brakes") finish = palette.brake;
    if (mesh.name === "steering_red_lights") finish = palette.shiftLight;
    if (finish) mesh.material = finish;
  });
}

function installHubs(root, palette) {
  return ["fl", "fr", "rl", "rr"].map((code) => {
    const wheel = root.getObjectByName("wheel_" + code);
    const hub = new T.Group();
    hub.name = "axle_" + code;
    hub.position.copy(wheel.position);
    wheel.parent.add(hub);
    hub.add(wheel);
    wheel.position.set(0, 0, 0);

    // A caliper stays with its upright as the disc, rim, nuts and tire spin inside it.
    const side = code.endsWith("l") ? -1 : 1;
    const caliper = new T.Mesh(
      new T.CapsuleGeometry(0.041, 0.11, 4, 12),
      palette.caliper,
    );
    caliper.scale.set(0.72, 1, 0.92);
    caliper.position.set(side * 0.058, 0.035, 0.17);
    caliper.rotation.x = 0.22;
    hub.add(caliper);
    return {
      hub,
      wheel,
      baseAngle: wheel.rotation.x,
      front: code[0] === "f",
      side,
    };
  });
}

function tachometerFace(context) {
  const center = 256,
    radius = 251;
  const angle = (value) => Math.PI * (0.77 + value * 0.146);
  const face = context.createLinearGradient(0, 0, 0, 512);
  face.addColorStop(0, "#ffd65b");
  face.addColorStop(1, "#ce9422");
  context.fillStyle = face;
  context.beginPath();
  context.arc(center, center, radius, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#302313";
  context.lineWidth = 7;
  context.stroke();
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let tick = 0; tick <= 50; tick++) {
    const value = tick / 5;
    const a = angle(value);
    const major = tick % 5 === 0;
    const end = major ? 189 : 207;
    context.strokeStyle = value >= 8.5 ? "#a71716" : "#211c18";
    context.lineWidth = major ? 6 : 3;
    context.beginPath();
    context.moveTo(center + Math.cos(a) * 225, center + Math.sin(a) * 225);
    context.lineTo(center + Math.cos(a) * end, center + Math.sin(a) * end);
    context.stroke();
    if (major) {
      context.font = "bold 39px Arial";
      context.fillStyle = context.strokeStyle;
      context.fillText(
        String(value),
        center + Math.cos(a) * 155,
        center + Math.sin(a) * 155,
      );
    }
  }
  context.font = "bold 23px Arial";
  context.fillStyle = "#372a20";
  context.fillText("RPM × 1000", center, 362);
}

function displayMaterial(texture) {
  return new T.MeshBasicMaterial({ map: texture, toneMapped: false });
}

function rearviewMirror(root) {
  // Extract the existing mirror face from the shared chrome mesh, retaining its curved outline.
  const chrome = root.getObjectByName("chrome");
  const source = chrome.geometry;
  const toRoot = new T.Matrix4()
    .copy(root.matrixWorld)
    .invert()
    .multiply(chrome.matrixWorld);
  const indexed = source.index;
  const count = indexed?.count ?? source.attributes.position.count;
  const positions = [],
    uvs = [];
  const corners = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  for (let i = 0; i < count; i += 3) {
    corners.forEach((p, j) =>
      p
        .fromBufferAttribute(
          source.attributes.position,
          indexed ? indexed.getX(i + j) : i + j,
        )
        .applyMatrix4(toRoot),
    );
    if (
      !corners.every(
        (p) =>
          Math.abs(p.x) < 0.18 &&
          p.y > 1.05 &&
          p.y < 1.24 &&
          p.z > -0.65 &&
          p.z < -0.15,
      )
    )
      continue;
    for (const p of corners) {
      positions.push(p.x, p.y, p.z + 0.0007);
      uvs.push(1 - (p.x + 0.1263) / 0.2383, (p.y - 1.0633) / 0.0562);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  const target = new T.WebGLRenderTarget(256, 64);
  const surface = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({ map: target.texture }),
  );
  surface.name = "rearview_glass";
  surface.visible = false;
  root.add(surface);
  const camera = new T.PerspectiveCamera(22, 4, 0.12, 18000);
  const gaze = new T.Vector3();
  let time = 0,
    lastUpdate = -Infinity;
  surface.onBeforeRender = (renderer, scene) => {
    if (time >= lastUpdate && time - lastUpdate < 0.25) return;
    lastUpdate = time;
    // Place the rear camera at the mirror, looking through the opening between the seats.
    camera.position.set(0, 1.106, -0.28).applyMatrix4(root.matrixWorld);
    camera.up.setFromMatrixColumn(root.matrixWorld, 1).normalize();
    camera.lookAt(gaze.set(0.0, 1.16, 3).applyMatrix4(root.matrixWorld));
    const previousTarget = renderer.getRenderTarget();
    const updateShadows = renderer.shadowMap.autoUpdate;
    surface.visible = false;
    renderer.shadowMap.autoUpdate = false;
    try {
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(previousTarget);
      renderer.shadowMap.autoUpdate = updateShadows;
      surface.visible = true;
    }
  };
  return {
    surface,
    update(state) {
      if (state.cockpit && !surface.visible) lastUpdate = -Infinity;
      surface.visible = Boolean(state.cockpit);
      time = state.elapsed || 0;
    },
    dispose() {
      target.dispose();
    },
  };
}

function wheelMedallion(steering) {
  const badge = steering.getObjectByName("steering_centre");
  const geometry = badge.geometry.clone();
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const vertex = geometry.attributes.position,
    uv = [];
  for (let i = 0; i < vertex.count; i++) {
    uv.push(
      (vertex.getX(i) - min.x) / (max.x - min.x),
      (vertex.getZ(i) - min.z) / (max.z - min.z),
    );
  }
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const { texture } = canvasMap(160, 160, (context) => {
    context.fillStyle = "#e5b736";
    context.fillRect(0, 0, 160, 160);
    context.strokeStyle = "#685320";
    context.lineWidth = 5;
    context.beginPath();
    context.arc(80, 80, 70, 0, 2 * Math.PI);
    context.stroke();
    context.font = "italic bold 62px Georgia";
    context.textAlign = "center";
    context.fillStyle = "#292c2b";
    context.fillText("GT", 78, 99);
  });
  badge.geometry = geometry;
  badge.material = new T.MeshStandardMaterial({
    map: texture,
    roughness: 0.32,
    metalness: 0.18,
  });
}

function instrumentPanel(root) {
  // These three faces sit inside the separate gauge openings in the original instrument binnacle.
  const gauge = new T.Group();
  gauge.position.set(-0.345, 0.826, -0.672);
  gauge.rotation.x = -0.17;
  root.add(gauge);
  const dial = new T.Mesh(
    new T.CircleGeometry(0.0523, 56),
    displayMaterial(canvasMap(512, 512, tachometerFace).texture),
  );
  gauge.add(dial);
  const needleOutline = new T.Shape();
  needleOutline.moveTo(-0.0065, -0.0027);
  needleOutline.lineTo(0.043, -0.0009);
  needleOutline.lineTo(0.043, 0.0009);
  needleOutline.lineTo(-0.0065, 0.0027);
  needleOutline.closePath();
  const needle = new T.Mesh(
    new T.ShapeGeometry(needleOutline),
    new T.MeshBasicMaterial({ color: 0xbe1816 }),
  );
  needle.position.z = 0.0011;
  gauge.add(needle);
  const cap = new T.Mesh(
    new T.CircleGeometry(0.0047, 20),
    standard(0x302e29, 0.33, 0.4),
  );
  cap.position.z = 0.0018;
  gauge.add(cap);
  const displays = [-0.477, -0.213].map((x) => {
    const screen = canvasMap(360, 192);
    const mesh = new T.Mesh(
      new T.PlaneGeometry(0.097, 0.057),
      displayMaterial(screen.texture),
    );
    mesh.position.set(x, 0.787, -0.6595);
    mesh.rotation.x = -0.17;
    root.add(mesh);
    return screen;
  });
  let previousHeading, previousSpeed;
  function textScreen(screen, heading, value, unit) {
    const c = screen.context;
    c.fillStyle = "#111b1d";
    c.fillRect(0, 0, 360, 192);
    c.fillStyle = "#69a99a";
    c.fillRect(18, 45, 324, 3);
    c.font = "bold 28px Arial";
    c.fillStyle = "#abd2bd";
    c.fillText(heading, 17, 36);
    c.fillStyle = "#f1f5e8";
    c.font = "bold 95px Arial";
    c.fillText(value, 16, 148);
    c.font = "bold 27px Arial";
    c.fillStyle = "#b8ccbc";
    c.textAlign = "right";
    c.fillText(unit, 341, 174);
    c.textAlign = "left";
    screen.texture.needsUpdate = true;
  }
  return ({ speed, heading }) => {
    const kmh = Math.max(0, Math.round(speed * 3.6));
    const bearing =
      ((Math.round(T.MathUtils.radToDeg(heading)) % 360) + 360) % 360;
    if (kmh !== previousSpeed) {
      textScreen(displays[1], "VELOCITÀ", String(kmh), "km/h");
      previousSpeed = kmh;
    }
    if (bearing !== previousHeading) {
      const cardinal = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][
        Math.round(bearing / 45) % 8
      ];
      textScreen(
        displays[0],
        "BUSSOLA",
        String(bearing).padStart(3, "0") + "°",
        cardinal,
      );
      previousHeading = bearing;
    }
    // An automatic upshift drops the tach needle as the road speed crosses a gear boundary.
    const gear = clamp(1 + Math.floor(kmh / 35), 1, 7);
    const rpm = clamp(900 + (kmh / gear) * 144, 900, 9000);
    needle.rotation.z = -Math.PI * (0.77 + rpm * 0.000146);
    return rpm;
  };
}

/** The Ferrari GLB is already in metres, with left at -X and the nose facing -Z. */
export async function carModel(loadGLB) {
  const { scene } = await loadGLB("assets/models/ferrari.glb");
  const root = scene.children[0].clone(true);
  const palette = materials();
  refinish(root, palette);
  const hubs = installHubs(root, palette);
  const steering = root.getObjectByName("steering_wheel");
  const rest = steering.quaternion.clone();
  const column = root.getObjectByName("steering_column");
  const fixed = new T.Group();
  fixed.position.copy(steering.position);
  fixed.quaternion.copy(rest);
  steering.parent.add(fixed);
  fixed.add(column);
  wheelMedallion(steering);
  root.updateWorldMatrix(true, true);
  const mirror = rearviewMirror(root);
  const updateDials = instrumentPanel(root);
  const group = new T.Group();
  group.add(root);
  // Tight vertex bounds matter because a transformed rim's bounding box extends past the rubber.
  root.position.y -= new T.Box3().setFromObject(root, true).min.y;
  group.userData.camera = {
    eye: [-0.345, 1.045, 0.095],
    chase: [0, 1.35, 4.85],
    tilt: -0.038,
  };
  let roll = 0;
  const spindle = new T.Vector3(0, 1, 0);
  const turn = new T.Quaternion();
  group.userData.updateVisual = (state) => {
    const normalized = clamp(state.steering, -1, 1);
    const central = normalized * degToRad(29);
    const radius =
      Math.abs(central) > 0.0001
        ? 2.65 / Math.tan(Math.abs(central))
        : Infinity;
    roll = (roll - (state.dt * state.speed) / 0.357) % (Math.PI * 2);
    for (const { hub, wheel, baseAngle, front, side } of hubs) {
      if (front)
        hub.rotation.y =
          -Math.sign(central) *
          Math.atan(2.65 / (radius - Math.sign(central) * side * 0.83));
      wheel.rotation.x = baseAngle + roll;
    }
    steering.quaternion
      .copy(rest)
      .multiply(turn.setFromAxisAngle(spindle, normalized * 2.15));
    mirror.update(state);
    const rpm = updateDials(state);
    palette.shiftLight.emissiveIntensity = clamp(
      (rpm - 5300) / 1600,
      0.04,
      1.7,
    );
    palette.brake.emissiveIntensity = state.braking ? 2.7 : 0.18;
    palette.rearLens.emissiveIntensity = state.braking ? 1.7 : 0.09;
  };
  group.userData.dispose = () => mirror.dispose();
  group.userData.rearMirror = mirror.surface;
  group.userData.updateVisual({
    dt: 0,
    speed: 0,
    steering: 0,
    heading: 0,
    braking: false,
  });
  return group;
}
