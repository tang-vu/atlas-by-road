// SPDX-License-Identifier: GPL-2.0-only
// Atlas by Road animation adapter for the FlightGear C172P.
// Model credits and corresponding source: ../assets/models/aircraft-source.html
import * as THREE from "three";

const radians = Math.PI / 180;
const speedScale = [
  [0, 0],
  [35, 27],
  [40, 41],
  [60, 91],
  [80, 143],
  [100, 197],
  [120, 240],
  [140, 282],
  [160, 324],
  [190, 331],
];
const tachScale = [
  [0, 16],
  [300, 18],
  [500, 30],
  [1000, 68],
  [1500, 106],
  [2000, 144],
  [2500, 182],
  [3000, 220],
];

function dialAngle(scale, value) {
  const upper = scale.findIndex(([reading]) => reading >= value);
  if (upper < 0) return scale.at(-1)[1] * radians;
  if (!upper) return scale[0][1] * radians;
  const [low, start] = scale[upper - 1];
  const [high, end] = scale[upper];
  return (
    THREE.MathUtils.lerp(start, end, (value - low) / (high - low)) * radians
  );
}

// Integrate the two-blade silhouette over the simulated exposure. The spinner
// stays solid and the original blades take over below the running threshold.
function propellerBlur() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.translate(128, 128);
  for (let sample = 0; sample < 72; sample++) {
    ctx.save();
    ctx.rotate((sample * Math.PI) / 72);
    for (let blade = 0; blade < 2; blade++) {
      ctx.rotate(Math.PI);
      ctx.fillStyle = "rgba(25,31,34,0.014)";
      ctx.beginPath();
      ctx.moveTo(-3, 9);
      ctx.bezierCurveTo(-15, 40, -13, 89, -4, 119);
      ctx.lineTo(1, 122);
      ctx.bezierCurveTo(6, 112, 10, 48, 4, 10);
      ctx.fill();
      ctx.fillStyle = "rgba(225,223,216,0.018)";
      ctx.fillRect(-4, 112, 6, 8);
    }
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 1.96), material);
  disc.name = "Running propeller";
  disc.position.set(0.00127, 1.3161, -1.825);
  return disc;
}

function radioReadout(activeCom, standbyCom, activeNav, standbyNav, height) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 38;
  const context = canvas.getContext("2d");
  context.font = "bold 32px monospace";
  context.fillStyle = "#fa9f4a";
  context.textBaseline = "middle";
  for (const [index, frequency] of [
    activeCom,
    standbyCom,
    activeNav,
    standbyNav,
  ].entries()) {
    context.fillText(frequency, index * 128, 20, 114);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const readout = new THREE.Mesh(
    new THREE.PlaneGeometry(0.139, 0.011),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  readout.position.set(0.109, height, -0.346);
  return readout;
}

export async function aircraftModel(loadGLB) {
  const { scene } = await loadGLB("assets/models/aircraft.glb");
  const plane = new THREE.Group();
  plane.name = "Cessna 172P Skyhawk";
  plane.add(scene);
  const hinges = new Map();
  scene.traverse((node) => {
    if (node.userData.axis) {
      hinges.set(node.name, {
        node,
        axis: new THREE.Vector3(...node.userData.axis),
      });
    }
    if (node.isMesh) {
      const materials = Array.isArray(node.material)
        ? node.material
        : [node.material];
      for (const mat of materials) {
        if (mat.transparent) mat.depthWrite = false;
      }
      node.castShadow = materials.every((mat) => !mat.transparent);
      node.receiveShadow = true;
    }
  });
  const rotate = (name, angle) => {
    const hinge = hinges.get(name);
    if (hinge) hinge.node.quaternion.setFromAxisAngle(hinge.axis, angle);
  };
  const disc = propellerBlur();
  plane.add(disc);
  plane.add(radioReadout("123.45", "122.80", "113.10", "110.50", 1.4677));
  plane.add(radioReadout("120.20", "121.70", "116.80", "112.60", 1.4139));
  // Left seat at the source's fore/aft position, with a 6 cm seat-height
  // adjustment for sightseeing. Coordinates are metres, nose toward -Z.
  plane.userData.camera = {
    eye: [-0.21, 1.701, 0.36],
    chase: [0, 4.8, 13.8],
    tilt: -7 * radians,
  };
  let previousHeight;
  let climbRate = 0;
  let propAngle = 0;
  let wheelAngle = 0;
  plane.userData.updateVisual = (state) => {
    const {
      dt,
      elapsed,
      speed,
      maxSpeed,
      steering,
      pitch,
      bank,
      altitude,
      heading,
    } = state;
    const throttle = THREE.MathUtils.clamp(speed / Math.max(1, maxSpeed), 0, 1);
    const engineRpm = 650 + throttle * 1950;
    propAngle = (propAngle + (engineRpm * dt * Math.PI) / 30) % (Math.PI * 2);
    rotate("spinner", propAngle);
    rotate("propeller", propAngle);
    const running = engineRpm > 850;
    disc.visible = running;
    hinges.get("propeller").node.visible = !running;
    disc.rotation.z = propAngle * 0.07;
    if (state.onGround) wheelAngle += (Math.min(speed, 35) * dt) / 0.18;
    for (const wheel of ["wheelL", "wheelR", "wheelN"])
      rotate(wheel, wheelAngle);

    rotate("portAileron", steering * 0.29);
    rotate("starboardAileron", -steering * 0.29);
    rotate("rudder", steering * 0.18);
    const elevator = THREE.MathUtils.clamp(pitch * 1.2, -0.32, 0.32);
    rotate("portElevator", elevator);
    rotate("starboardElevator", elevator);
    rotate("flaps", THREE.MathUtils.clamp((0.39 - throttle) * 1.1, 0, 0.43));
    rotate("yokeL", -steering * 0.82);
    rotate("yokeR", -steering * 0.82);

    // The analog scales are in knots, feet, feet/minute and crankshaft rpm.
    const feet = altitude / 0.3048;
    if (previousHeight !== undefined && dt > 0) {
      const vertical = THREE.MathUtils.clamp(
        ((altitude - previousHeight) / dt) * 196.8504,
        -2000,
        2000,
      );
      climbRate = THREE.MathUtils.damp(climbRate, vertical, 2.3, dt);
    }
    previousHeight = altitude;
    rotate("airspeed", dialAngle(speedScale, speed * 1.94384));
    rotate("rpm", dialAngle(tachScale, engineRpm));
    rotate("alt100", feet * 0.36 * radians);
    rotate("alt1000", feet * 0.036 * radians);
    rotate("alt10000", feet * 0.0036 * radians);
    rotate("climb", climbRate * 0.088 * radians);
    rotate("heading", -heading);
    rotate("attitude", -bank);
    rotate("turn", -bank * 0.7);
    rotate("clockMinutes", (elapsed / 3600) * Math.PI * 2);
    rotate("clockHours", (elapsed / 43200) * Math.PI * 2);
  };
  return plane;
}
