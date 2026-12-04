import * as T from "three";
import { engineAudio } from "./engine-audio.js";
import { landscape } from "./landscape.js";
import { vehicleModel } from "./vehicles.js";
import { lightVehicle } from "./vehicle-lighting.js";
import { wakeFragment, displaceWater } from "./water-surface.js";
import { drawRoute } from "./maps.js";
import { gateSpacing, nextRouteGate } from "./drive-journal.js";
import {routeGuide,routeCue} from "./route-guide.js";
import { addHaLongFleet } from "./harbour.js";

const clamp = T.MathUtils.clamp,
  rad = T.MathUtils.degToRad;
const settings = {
  boat: {
    max: 20,
    initial: 4.4,
    acc: 3.8,
    brake: 6,
    yaw: 0.51,
    eye: [0, 1.65, 0.33],
    chase: [0, 3.8, 10.5],
  },
  car: {
    max: 43,
    initial: 2.4,
    acc: 6.3,
    brake: 15,
    yaw: 0.94,
    eye: [-0.31, 1.01, -0.1],
    chase: [0, 2.65, 7.1],
  },
  plane: {
    max: 66,
    initial: 49,
    acc: 2.5,
    brake: 3.8,
    yaw: 0.14,
    eye: [0, 2.7, -1.74],
    chase: [0, 5.3, 17.5],
  },
};
const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
function collectDistances(route) {
  const lengths = [0];
  for (let i = 1; i < route.length; i++)
    lengths.push(lengths[i - 1] + route[i].distanceTo(route[i - 1]));
  return lengths;
}
function closest(route, lengths, x, z, hint, maxReach = 18) {
  let best = { distance: Infinity, index: hint },
    start = Math.max(0, hint - maxReach),
    end = Math.min(route.length - 2, hint + maxReach);
  for (let i = start; i <= end; i++) {
    const a = route[i],
      b = route[i + 1],
      dx = b.x - a.x,
      dz = b.z - a.z,
      len2 = dx * dx + dz * dz,
      t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (len2 || 1), 0, 1),
      px = a.x + t * dx,
      pz = a.z + t * dz,
      d = Math.hypot(x - px, z - pz);
    if (d < best.distance)
      best = {
        distance: d,
        index: i,
        along: lengths[i] + t * (lengths[i + 1] - lengths[i]),
        x: px,
        z: pz,
      };
  }
  return best;
}
function segmentAt(lengths,d) {
  let lo = 0,
    hi = lengths.length - 1;
  while (lo + 1 < hi) {
    const m = (lo + hi) >> 1;
    if (lengths[m] < d) lo = m;
    else hi = m;
  }
  return lo;
}
function trackPoint(route, lengths, d) {
  const lo = segmentAt(lengths,d), hi = lo + 1;
  return route[lo]
    .clone()
    .lerp(
      route[hi],
      clamp((d - lengths[lo]) / (lengths[hi] - lengths[lo] || 1), 0, 1),
    );
}
export async function startDrive({
  container,
  scene: spec,
  callbacks,
  sound,
  signal,
  light = "day",
  checkpoint,
  startFraction=null,
  survey,
  photoFrame,
}) {
  const mode = spec.vehicle,
    cfg = settings[mode];
  let renderer;
  try {
    renderer = new T.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch {
    throw new Error(
      "Buồng lái cần WebGL 2. Hãy bật tăng tốc đồ họa trong trình duyệt và thử lại.",
    );
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(58, 1, 0.075, 36000),
    keys = new Set(),
    audio = engineAudio(mode);
  let env, model;
  function releaseScene() {
    const resources = new Set();
    model?.userData.dispose?.();
    scene.traverse((o) => {
      if (o.geometry) resources.add(o.geometry);
      for (const m of [].concat(o.material || [])) {
        resources.add(m);
        for (const val of Object.values(m))
          if (val?.isTexture) resources.add(val);
      }
    });
    if (env?.sky) resources.add(env.sky);
    if (env?.normal) resources.add(env.normal);
    env?.surface?.dispose();
    env?.staticShadows?.dispose();
    for (const r of resources) r.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }
  try {
    const [terrain, vehicle] = await Promise.allSettled([
      landscape(spec, renderer, light, signal),
      vehicleModel(mode, signal),
    ]);
    if (terrain.status === "fulfilled") {
      env = terrain.value;
      scene.add(env.group);
    }
    if (vehicle.status === "fulfilled") {
      model = vehicle.value;
      scene.add(model);
    }
    signal?.throwIfAborted();
    if (terrain.status === "rejected") throw terrain.reason;
    if (vehicle.status === "rejected") throw vehicle.reason;
  } catch (err) {
    releaseScene();
    throw err;
  }
  camera.far=Math.max(36000,Math.max(...spec.size)*3.8);
  camera.updateProjectionMatrix();
  scene.backgroundRotation.y=scene.environmentRotation.y=env.illumination.yaw;
  scene.background = env.sky;
  scene.environment = env.sky;
  scene.backgroundIntensity = env.golden ? 1.12 : 1.03;
  scene.environmentIntensity = env.golden ? 0.50 : 0.60;
  const fogRange = Math.max(...spec.size);
  scene.fog = new T.FogExp2(
    env.golden ? 0xd6b99c : env.haze,
    env.illumination.density/Math.max(7200,fogRange*(mode==="plane"?1.8:1.2)),
  );
  // Match distant air to the photographed band just above this sky's horizon.
  const strip=document.createElement("canvas");
  strip.width=48;strip.height=1;
  const skyPixels=strip.getContext("2d");
  const skyImage=env.sky.image;
  skyPixels.drawImage(skyImage,0,skyImage.height*.479,skyImage.width,skyImage.height*.016,0,0,48,1);
  const skyBand=skyPixels.getImageData(0,0,48,1).data;
  const air=new T.Color(0);
  for(let p=0;p<skyBand.length;p+=4)
    air.add(new T.Color().setRGB(skyBand[p]/255,skyBand[p+1]/255,skyBand[p+2]/255,T.SRGBColorSpace));
  scene.fog.color.lerp(air.multiplyScalar(1/48),.83);
  if(mode==="plane") {
    // Surveyed terrain fades into air at the visibility limit. Use that air
    // colour below the horizon instead of the underside of the sky photograph.
    const veil=new T.Mesh(new T.SphereGeometry(1,32,16),new T.ShaderMaterial({
      side:T.BackSide,transparent:true,depthWrite:false,
      uniforms:{airColour:{value:scene.fog.color}},
      vertexShader:`varying vec3 direction;
        void main(){direction=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
          gl_Position.z=gl_Position.w;}`,
      fragmentShader:`uniform vec3 airColour;varying vec3 direction;
        void main(){float elevation=normalize(direction).y;
          gl_FragColor=vec4(airColour,1.-smoothstep(-.018,.045,elevation));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    veil.frustumCulled=false;veil.renderOrder=-100;
    scene.add(veil);
  }
  const skyLight = env.golden
    ? new T.HemisphereLight(0xc3d5ec, 0x946949, env.illumination.fill)
    : new T.HemisphereLight(0xd7e9ff, 0x8a796b, env.illumination.fill);
  scene.add(skyLight);
  const sun = new T.DirectionalLight(
    env.golden ? 0xffcc90 : 0xfff1d9,
    env.illumination.strength,
  );
  if (env.golden) {
    // Centroid of the sun in the uncompressed HDR panorama, after aligning west.
    sun.position.set(-0.789, 0.168, 0.591);
    if (env.water) {
      const { sunDirection, sunColor, waterColor } =
        env.water.material.uniforms;
      sunDirection.value.copy(sun.position).normalize();
      sunColor.value.copy(sun.color).multiplyScalar(2.8);
      waterColor.value.setHex(0x2f514d);
    }
  } else {
    sun.position.set(...env.illumination.sun);
  }
  scene.add(sun);
  const harbour = spec.texture.includes("ha-long-bay")
    ? addHaLongFleet(scene, env.route, env.ground)
    : null;
  const vehicle = new T.Group();
  vehicle.add(model);
  scene.add(vehicle);
  const rig = model.userData.camera ?? cfg;
  const dimensions = new T.Box3().setFromObject(model).getSize(new T.Vector3());
  const hull = model.userData.waterline;
  const waterMask = displaceWater(env.water, vehicle, hull);
  const sternZ = hull?.at(-1)[0] ?? 3.3;
  const seat = new T.Vector3(...rig.eye);
  const mountSpecs = {
    car: {
      eye: [0, 0.96, -1.12],
      tilt: -0.055,
      yaw: 0,
      label: "Camera trên nắp ca-pô",
    },
    boat: {
      eye: [0, 1.04, -1.32],
      tilt: -0.1,
      yaw: 0,
      label: "Camera ở mũi ca nô",
    },
    plane: {
      eye: [3.85, 2.58, 1.65],
      tilt: -0.19,
      yaw: 0.17,
      label: "Camera trên cánh phải",
    },
  };
  const mount = mountSpecs[mode],
    mountEye = new T.Vector3(...mount.eye);
  const headRotation = new T.Euler(0, 0, 0, "YXZ");
  const headQuaternion = new T.Quaternion();
  const worldUp = new T.Vector3(0, 1, 0);
  const route = env.road || env.route,
    lengths = collectDistances(route),
    total = lengths.at(-1);
  const roadbook=routeGuide(spec);
  // Leave camera room on the measured asphalt behind the starting car.
  const defaultStart =
    mode === "car" && !spec.roadApproach?.length
      ? Math.min(14, total * 0.03)
      : 0;
  const gateStep = Math.min(total,gateSpacing[mode]);
  const gatesTotal = Math.ceil(total/gateStep);
  const savedAlong = checkpoint ? total*checkpoint.fraction : startFraction===null ? defaultStart : total*startFraction;
  let gateIndex = checkpoint ? Math.min(checkpoint.gate ?? 1,gatesTotal) : nextRouteGate(savedAlong,total,gateStep);
  let nextGate = Math.min(total,gateStep*gateIndex);
  const pose = checkpoint?.pose;
  const view = pose ?? checkpoint?.view;
  const onSurface = pose && pose.surface === env.revision &&
    Math.abs(pose.x) <= spec.size[0]*0.485 && Math.abs(pose.z) <= spec.size[1]*0.485 &&
    (mode !== 'boat' || env.ground(pose.x,pose.z) <= 2.5) &&
    (mode !== 'car' || !(env.structureTop?.(pose.x,pose.z) > env.ground(pose.x,pose.z)+0.7));
  if (photoFrame && !onSurface) {
    releaseScene();
    throw Error("Địa hình tại vị trí chụp đã thay đổi. Hãy xem đoạn tuyến trên bản đồ vệ tinh.");
  }
  let stillFrame=photoFrame, readyForResize=false;
  const startDistance = checkpoint && !onSurface && savedAlong >= nextGate
    ? Math.max(0,Math.min(savedAlong,nextGate-Math.min(12,gateStep*0.04)-0.1)) : savedAlong;
  const start = trackPoint(route, lengths, startDistance);
  let x = onSurface ? pose.x : start.x,
    z = onSurface ? pose.z : start.z,
    track = closest(route, lengths, x, z, segmentAt(lengths,startDistance), 0),
    speed = checkpoint && mode !== 'plane' ? 0 : cfg.initial,
    heading = 0,
    altitude = 0,
    pitch = 0,
    bank = 0,
    paused = false,
    guided = false,
    cockpit = view?.camera === 'cockpit',
    mounted = view?.camera === 'mount',
    ended = false,
    disposed = false;
  let frame = 0,
    last = performance.now(),
    elapsed = checkpoint?.elapsed ?? 0,
    hudTime = 0,
    camYaw = view?.yaw ?? 0,
    camPitch = view?.pitch ?? 0,
    zoom = view?.zoom ?? 1,
    lastWarn = 0,
    travelled = checkpoint?.travelled ?? 0,
    surveyFrontier = Math.max(startDistance, (survey?.frontier ?? 0) * total),
    surveyMeters = survey?.meters ?? 0,
    manualSurveyMeters = survey?.manual ?? 0,
    lastSteer = 0;
  const lookAhead = trackPoint(route,lengths,startDistance + (mode === "car" ? 4 : 24));
  const from = startDistance>=total ? trackPoint(route,lengths,total-1) : start;
  heading = onSurface ? pose.heading : Math.atan2(lookAhead.x - from.x, -(lookAhead.z - from.z));
  altitude = env.ground(x, z) + spec.startAltitude;
  if (mode === "car" && track.distance < 4.5) {
    altitude = env.roadHeight(track.index,x,z)+.62;
    pitch = roadPitch();
  }
  if (onSurface && mode === 'plane') altitude = clamp(pose.altitude,
    Math.max(env.ground(x,z)+35,(env.structureTop?.(x,z) ?? -Infinity)+4),Math.max(...spec.elevationRange)+3800);
  const lighting = lightVehicle(
    renderer,
    scene,
    model,
    env,
    sun,
    new T.Vector3(x, altitude, z),
    mode,
  );
  const gate = new T.Group(),
    ring = new T.Mesh(
      new T.TorusGeometry(
        mode === "plane" ? 30 : mode === "boat" ? 4.5 : 2.8,
        mode === "plane" ? 0.65 : 0.09,
        6,
        64,
      ),
      new T.MeshBasicMaterial({
        color: 0xd9ff95,
        transparent: true,
        opacity: 0.67,
        depthWrite: false,
      }),
    );
  gate.add(ring);
  scene.add(gate);
  function gateAt() {
    const p = trackPoint(route, lengths, nextGate);
    const ahead = trackPoint(route, lengths, Math.min(total, nextGate + 8));
    gate.position.set(
      p.x,
      mode === "plane"
        ? Math.max(env.ground(p.x, p.z) + 90, altitude)
        : mode === "boat"
          ? 5.7
          : env.ground(p.x, p.z) + 3.15,
      p.z,
    );
    gate.rotation.y = Math.atan2(ahead.x - p.x, ahead.z - p.z);
  }
  gateAt();
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 128;
  const sc = shadowCanvas.getContext("2d"),
    sg = sc.createRadialGradient(64, 64, 5, 64, 64, 64);
  sg.addColorStop(0, "rgba(0,0,0,.7)");
  sg.addColorStop(1, "transparent");
  sc.fillStyle = sg;
  sc.fillRect(0, 0, 128, 128);
  let shadow, wake;
  const wakeLength = 48,
    wakeTrail = [];
  if (mode === "car") {
    shadow = new T.Mesh(
      new T.PlaneGeometry(3.2, 5.5),
      new T.MeshBasicMaterial({
        map: new T.CanvasTexture(shadowCanvas),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    scene.add(shadow);
  }
  if (mode === "boat") {
    const geom = new T.BufferGeometry(),
      v = new Float32Array(wakeLength * 2 * 3),
      uv = [],
      indices = [];
    for (let i = 0; i < wakeLength; i++) {
      uv.push(0, i / (wakeLength - 1), 1, i / (wakeLength - 1));
      if (i) {
        const k = 2 * i;
        indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    }
    geom.setAttribute(
      "position",
      new T.BufferAttribute(v, 3).setUsage(T.DynamicDrawUsage),
    );
    geom.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geom.setIndex(indices);
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { time: { value: 0 }, strength: { value: 1 } },
      vertexShader:
        "varying vec2 vUv; varying vec2 seaPoint; void main(){vUv=uv;seaPoint=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: wakeFragment,
    });
    wake = new T.Mesh(geom, mat);
    wake.frustumCulled = false;
    scene.add(wake);
  }
  container.replaceChildren(renderer.domElement);
  function resize() {
    renderer.setSize(container.clientWidth, container.clientHeight, false);
    camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
    camera.updateProjectionMatrix();
    if(readyForResize && (paused || stillFrame))renderer.render(scene,camera);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  const abort = new AbortController(),
    events = { signal: abort.signal };
  const pointers = new Map();
  const pinchDistance = () => {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  function zoomBy(factor) {
    if (!cockpit && !mounted) zoom = clamp(zoom * factor, 0.64, 1.8);
  }
  renderer.domElement.addEventListener(
    "pointerdown",
    (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      renderer.domElement.setPointerCapture(e.pointerId);
    },
    events,
  );
  renderer.domElement.addEventListener(
    "pointermove",
    (e) => {
      const previous = pointers.get(e.pointerId);
      if (!previous) return;
      const span = pointers.size === 2 ? pinchDistance() : 0;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (span) {
        zoomBy(span / Math.max(1, pinchDistance()));
      } else if (pointers.size === 1) {
        camYaw -= (e.clientX - previous.x) * 0.006;
        camPitch = clamp(
          camPitch + (e.clientY - previous.y) * 0.004,
          -0.65,
          1.05,
        );
      }
      if(paused && !stillFrame)visual(0,true);
    },
    events,
  );
  renderer.domElement.addEventListener(
    "pointerup",
    (e) => pointers.delete(e.pointerId),
    events,
  );
  renderer.domElement.addEventListener(
    "pointercancel",
    (e) => pointers.delete(e.pointerId),
    events,
  );
  renderer.domElement.addEventListener(
    "wheel",
    (e) => {
      if (cockpit || mounted) return;
      e.preventDefault();
      const pixels =
        e.deltaY *
        (e.deltaMode === 1
          ? 16
          : e.deltaMode === 2
            ? container.clientHeight
            : 1);
      zoomBy(Math.exp(clamp(pixels, -600, 600) * 0.0009));
      if(paused && !stillFrame)visual(0,true);
    },
    { ...events, passive: false },
  );
  const norm = (k) =>
    ({
      ArrowUp: "KeyW",
      ArrowDown: "KeyS",
      ArrowLeft: "KeyA",
      ArrowRight: "KeyD",
    })[k] || k;
  function input(code, on) {
    const k = norm(code);
    if (on) {
      if (paused || ended) return;
      keys.add(k);
      if (guided && (["KeyA", "KeyD", "KeyW", "KeyS", "Space"].includes(k) ||
          (mode === "plane" && (k === "KeyR" || k === "KeyF")))) {
        guided = false;
        callbacks.guide(false);
      }
    } else keys.delete(k);
  }
  window.addEventListener(
    "keydown",
    (e) => {
      if (paused || document.querySelector("dialog[open]")) return;
      if (e.code === "Space" && e.target.closest?.("button")) return;
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "KeyF",
          "KeyR",
          "Space",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
        ].includes(e.code)
      ) {
        e.preventDefault();
        input(e.code, true);
      }
    },
    events,
  );
  window.addEventListener("keyup", (e) => input(e.code, false), events);
  window.addEventListener("blur", () => keys.clear(), events);
  function guide(on) {
    guided = on;
    keys.clear();
    callbacks.guide(on);
  }
  function roadPitch() {
    const dx=Math.sin(heading)*2, dz=-Math.cos(heading)*2;
    function wheelHeight(px,pz) {
      if(track.distance>=4.5)return env.ground(px,pz);
      const wheel=closest(route,lengths,px,pz,track.index,4);
      return env.roadHeight(wheel.index,px,pz);
    }
    return Math.atan2(wheelHeight(x+dx,z+dz)-wheelHeight(x-dx,z-dz),4);
  }
  function resetToRoute() {
    const p = trackPoint(route, lengths, track.along || 0),
      t = trackPoint(route, lengths, Math.min(total, (track.along || 0) + 10));
    x = p.x;
    z = p.z;
    heading = Math.atan2(t.x - x, -(t.z - z));
    speed = cfg.initial;
    if (mode === "plane") altitude = env.ground(x, z) + spec.startAltitude;
    camYaw = camPitch = 0;
    guide(true);
  }
  function advance(dt) {
    let steering = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0);
    const gas = keys.has("KeyW"),
      brake = keys.has("KeyS") || keys.has("Space");
    if (guided) {
      const lead =
        mode === "car"
          ? clamp(speed * 0.76, 5, 19)
          : mode === "boat"
            ? 35 + speed * 2
            : 200 + speed * 1.3;
      const target = trackPoint(
          route,
          lengths,
          Math.min(total, track.along + lead),
        ),
        desired = Math.atan2(target.x - x, -(target.z - z)),
        err = angleDelta(desired, heading);
      const desiredSpeed =
        mode === "car"
          ? clamp(24 - Math.abs(err) * 23, 5, 24)
          : mode === "boat"
            ? 16
            : 53;
      speed = T.MathUtils.damp(speed, desiredSpeed, 1.4, dt);
      steering = clamp(err * (mode === "car" ? 3.6 : 2), -1, 1);
      // Pursuit curvature scales with speed so hairpins remain driveable at high frame times.
      const rate =
        mode === "car"
          ? Math.min(2.5, (2 * Math.max(speed, 5)) / lead)
          : mode === "boat"
            ? 1.2
            : 0.72;
      heading += clamp(err * rate, -cfg.yaw * 2.8, cfg.yaw * 2.8) * dt;
    } else {
      const dragLoss = gas || brake ? 0 : mode === "plane" ? 0.04 : 0.1;
      speed = clamp(
        speed + (brake ? -cfg.brake : gas ? cfg.acc : -dragLoss) * dt,
        mode === "plane" ? 24 : 0,
        cfg.max,
      );
      const turn =
        cfg.yaw *
        (mode === "car"
          ? clamp(speed / 5, 0, 1) * clamp(12 / Math.max(12, speed), 0.38, 1)
          : clamp(speed / 5, 0.05, 1));
      heading += steering * turn * dt;
    }
    lastSteer = T.MathUtils.damp(lastSteer, steering, 5, dt);
    let nx = x + Math.sin(heading) * speed * dt,
      nz = z - Math.cos(heading) * speed * dt;
    const bx = spec.size[0] * 0.485,
      bz = spec.size[1] * 0.485;
    const wall =
      mode === "car" &&
      env.structureTop &&
      env.structureTop(nx, nz) > env.ground(nx, nz) + 0.7;
    const blocked =
      Math.abs(nx) > bx ||
      Math.abs(nz) > bz ||
      wall ||
      (mode === "boat" && env.ground(nx, nz) > 2.5);
    if (blocked) {
      if (elapsed - lastWarn > 3) {
        callbacks.notice(
          wall
            ? "Phía trước là chân kim tự tháp. Bật trợ lái để về đường."
            : "Đã tới bờ hoặc rìa bản đồ. Bật trợ lái để trở lại tuyến.",
        );
        lastWarn = elapsed;
      }
      speed = Math.min(speed, 2.6);
      if (guided) {
        resetToRoute();
      } else {
        nx = x;
        nz = z;
      }
    } else {
      x = nx;
      z = nz;
      travelled += speed * dt;
    }
    track = closest(
      route,
      lengths,
      x,
      z,
      track.index,
      mode === "car" ? 22 : Math.min(30, route.length),
    );
    const forward = Math.max(0, track.along - surveyFrontier);
    surveyFrontier = Math.max(surveyFrontier, track.along);
    if (
      !blocked &&
      track.distance < (mode === "car" ? 11 : mode === "boat" ? 65 : 280)
    ) {
      const covered = Math.min(forward, speed * dt);
      surveyMeters += covered;
      if (
        !guided &&
        (gas || brake || steering || keys.has("KeyR") || keys.has("KeyF"))
      )
        manualSurveyMeters += covered;
    }
    const base = env.ground(x, z);
    if (mode === "plane") {
      const change = (keys.has("KeyR") ? 1 : 0) - (keys.has("KeyF") ? 1 : 0);
      if (guided)
        altitude = T.MathUtils.damp(
          altitude,
          Math.max(
            base + spec.startAltitude,
            env.ground(
              x + Math.sin(heading) * 220,
              z - Math.cos(heading) * 220,
            ) + 130,
          ),
          0.65,
          dt,
        );
      else
        altitude = clamp(
          altitude + change * (change > 0 ? 3.6 : 6.5) * dt,
          Math.max(base + 35, (env.structureTop?.(x, z) ?? -Infinity) + 4),
          Math.max(...spec.elevationRange) + 3800,
        );
      pitch = T.MathUtils.damp(
        pitch,
        Math.atan2(change * (change > 0 ? 3.6 : 6.5), speed),
        2,
        dt,
      );
      bank = T.MathUtils.damp(bank, -lastSteer * 0.48, 2, dt);
    }
    if (mode === "car") {
      const onRoad = track.distance < 4.5;
      if (!onRoad && speed > 10) speed -= 8 * dt;
      pitch = T.MathUtils.damp(pitch, roadPitch(), 8, dt);
      altitude = onRoad ? env.roadHeight(track.index,x,z) + 0.62 : base + 0.07;
      bank = lastSteer * 0.025;
    }
    if (mode === "boat") {
      const phase = x * 0.068 + z * 0.093 - elapsed * 1.42;
      const cross = x * 0.13 - z * 0.07 - elapsed * 0.92;
      const planing = T.MathUtils.smoothstep(speed, 2, 12);
      altitude =
        1.15 +
        0.054 * Math.sin(phase) +
        0.031 * Math.sin(cross) +
        0.085 * planing;
      pitch =
        0.014 * Math.cos(phase) + 0.007 * Math.cos(cross) + 0.042 * planing;
      bank = -lastSteer * 0.105 * planing + 0.013 * Math.sin(cross);
    }
    if (
      dt > 0 && speed > 0 && !blocked &&
      track.along >= nextGate - Math.min(12, gateStep * 0.04) &&
      track.distance < (mode === "plane" ? 280 : mode === "boat" ? 65 : 11)
    ) {
      if (nextGate >= total - 0.01 && !ended) {
        ended = true;
        paused = true;
        callbacks.finish(travelled, elapsed);
      } else {
        gateIndex++;
        nextGate = Math.min(total, nextGate + gateStep);
        gateAt();
      }
    }
  }
  function visual(dt, first = false) {
    harbour?.(elapsed);
    env.surface.time.value = elapsed;
    vehicle.position.set(x, altitude, z);
    vehicle.rotation.order = "YXZ";
    vehicle.rotation.set(pitch, -heading, bank, "YXZ");
    waterMask?.();
    model.userData.updateVisual?.({
      dt,
      elapsed,
      speed,
      maxSpeed: cfg.max,
      steering: lastSteer,
      pitch,
      bank,
      altitude,
      heading,
      braking: keys.has("KeyS") || keys.has("Space"),
      cockpit,
    });
    lighting.follow();
    if (shadow) {
      shadow.position.set(x, altitude + 0.01, z);
      shadow.rotation.order = "YXZ";
      shadow.rotation.set(-Math.PI / 2 + pitch, -heading, 0, "YXZ");
    }
    if (env.water) env.water.material.uniforms.time.value = elapsed * 0.55;
    if (wake) {
      const back = new T.Vector3(0, 0, sternZ).applyAxisAngle(
        new T.Vector3(0, 1, 0),
        -heading,
      );
      const stern = [x + back.x, z + back.z, heading];
      if (
        !wakeTrail.length ||
        Math.hypot(wakeTrail[0][0] - stern[0], wakeTrail[0][1] - stern[1]) >
          0.48
      ) {
        wakeTrail.unshift(stern);
        if (wakeTrail.length > wakeLength) wakeTrail.pop();
      }
      const a = wake.geometry.attributes.position;
      for (let i = 0; i < wakeLength; i++) {
        const [px, pz, hd] = wakeTrail[Math.min(i, wakeTrail.length - 1)],
          w = 1 + i * 0.106;
        for (let side = 0; side < 2; side++) {
          const s = side * 2 - 1;
          a.setXYZ(
            2 * i + side,
            px + Math.cos(hd) * s * w,
            1.22,
            pz + Math.sin(hd) * s * w,
          );
        }
      }
      a.needsUpdate = true;
      wake.material.uniforms.time.value = elapsed;
      wake.material.uniforms.strength.value = clamp(speed / 8, 0, 1);
    }
    const yaw = -heading + camYaw;
    if (cockpit || mounted) {
      camera.position
        .copy(mounted ? mountEye : seat)
        .applyQuaternion(vehicle.quaternion)
        .add(vehicle.position);
      headRotation.set(
        camPitch + (mounted ? mount.tilt : (rig.tilt ?? 0)),
        camYaw + (mounted ? mount.yaw : 0),
        0,
        "YXZ",
      );
      camera.quaternion
        .copy(vehicle.quaternion)
        .multiply(headQuaternion.setFromEuler(headRotation));
    } else {
      const horizontalSpan =
        dimensions.x * Math.abs(Math.cos(camYaw)) +
        dimensions.z * Math.abs(Math.sin(camYaw));
      const framingDistance =
        horizontalSpan /
        (2 * Math.tan(rad(camera.fov) * 0.5) * camera.aspect * 0.88);
      const range = Math.max(rig.chase[2], framingDistance) * zoom,
        angle = camPitch + 0.18;
      const off = new T.Vector3(
        rig.chase[0] * zoom,
        rig.chase[1] * zoom + Math.sin(angle) * range * 0.75,
        range * Math.cos(angle),
      ).applyAxisAngle(worldUp, yaw);
      const target = vehicle.position.clone().add(off);
      target.y = Math.max(target.y, env.ground(target.x, target.z) + 1.05);
      camera.position.lerp(target, first ? 1 : 1 - Math.exp(-dt * 9));
      if (mode === "car") {
        const shoulder = altitude + 0.95;
        // At a hairpin the camera may cross a road cut between the smoothed
        // eye and the car. Clear the whole sightline after interpolation.
        for (let i = 1; i <= 8; i++) {
          const t = i / 8;
          const groundHeight =
            env.ground(
              T.MathUtils.lerp(x, camera.position.x, t),
              T.MathUtils.lerp(z, camera.position.z, t),
            ) + 0.65;
          camera.position.y = Math.max(
            camera.position.y,
            shoulder + (groundHeight - shoulder) / t,
          );
        }
      }
      camera.up.set(0, 1, 0);
      const focus = new T.Vector3(
        0,
        rig.focusHeight ??
          (mode === "plane" ? 1.4 : mode === "boat" ? 1.15 : 0.85),
        -range * 0.55,
      )
        .applyAxisAngle(worldUp, yaw)
        .add(vehicle.position);
      camera.lookAt(focus);
    }
    if(stillFrame) {
      camera.position.fromArray(stillFrame.offset).add(vehicle.position);
      camera.quaternion.fromArray(stillFrame.rotation).normalize();
    }
    // A navigation cue should recede as the real scenery fills the windshield.
    env.updateScenery?.(camera.position);
    const gateDistance = camera.position.distanceTo(gate.position);
    const gateRadius = ring.geometry.parameters.radius;
    ring.material.opacity = .56 * T.MathUtils.smoothstep(gateDistance, 4 * gateRadius, 17 * gateRadius);
    renderer.render(scene, camera);
  }
  function updateHud() {
    callbacks.hud({
      // The driving centreline and survey both measure the horizontal route.
      cue:routeCue(roadbook,track.along,{offset:track.distance,yaw:heading}),
      speed: Math.round(speed * 3.6),
      ratio: speed / cfg.max,
      heading: ((Math.round(T.MathUtils.radToDeg(heading)) % 360) + 360) % 360,
      distance: Math.max(0, total - track.along),
      total,
      surveyMeters,
      manualSurveyMeters,
      gate: Math.min(gateIndex, gatesTotal),
      gates: gatesTotal,
      guided,
      altitude,
      mode,
    });
    drawRoute(document.getElementById("radar"), spec, {
      u: x / spec.size[0] + 0.5,
      v: z / spec.size[1] + 0.5,
      heading,
    });
  }
  function render(now) {
    if (disposed || paused) return;
    const dt = Math.min((now - last) / 1000, 0.09);
    last = now;
    elapsed += dt;
    let remaining = dt;
    while (remaining > 0.00001 && !paused) {
      const step = Math.min(remaining, 1 / 60);
      advance(step);
      remaining -= step;
    }
    visual(dt);
    const throttle = guided ? 0.6 : keys.has("KeyW") ? 1 : 0;
    audio.tick(speed, cfg.max, throttle, cockpit);
    if (now - hudTime > 120) {
      hudTime = now;
      updateHud();
    }
    if (!paused && !disposed) frame = requestAnimationFrame(render);
  }
  // Position the craft on its physical surface before drawing the first frame.
  advance(0);
  if(stillFrame){pitch=stillFrame.pitch;bank=stillFrame.bank;altitude=pose.altitude;}
  visual(0, true);
  readyForResize=true;
  updateHud();
  frame = requestAnimationFrame(render);
  if (sound) audio.enable(true).catch(() => {});
  function captureFrame() {
    const c=document.createElement("canvas");
    c.width=Math.min(1152,renderer.domElement.width);
    c.height=Math.round(c.width*renderer.domElement.height/renderer.domElement.width);
    c.getContext("2d").drawImage(renderer.domElement,0,0,c.width,c.height);
    return c.toDataURL("image/jpeg",0.79);
  }
  return {
    landmarkPhoto(target) {
      if(!paused || stillFrame || !target.inside)return null;
      const sx=(target.u-0.5)*spec.size[0],sz=(target.v-0.5)*spec.size[1];
      const ground=env.ground(sx,sz);
      const top=target.way?env.structureTop?.(sx,sz):null;
      const height=Number.isFinite(top)?ground+0.68*(top-ground):ground+1;
      const lens=camera.clone();
      lens.position.set(x,altitude+dimensions.y+1,z);
      lens.up.set(0,1,0);
      lens.lookAt(sx,height,sz);
      const vehicleVisible=vehicle.visible;
      try {
        // When the aircraft looks straight down the player's wing covers the pin.
        vehicle.visible=false;
        renderer.render(scene,lens);
        return captureFrame();
      } finally {
        vehicle.visible=vehicleVisible;
        renderer.render(scene,camera);
      }
    },
    photoFrame() {
      return {offset:camera.position.clone().sub(vehicle.position).toArray(),rotation:camera.quaternion.toArray(),pitch,bank};
    },
    survey() { return {frontier:surveyFrontier/total, meters:surveyMeters, manual:manualSurveyMeters}; },
    checkpoint() {
      return {engine:'3d',fraction:clamp(track.along/total,0,1),gate:gateIndex,travelled,elapsed,
        pose:{x,z,heading,altitude,surface:env.revision,camera:cockpit?'cockpit':mounted?'mount':'chase',yaw:camYaw,pitch:camPitch,zoom}};
    },
    input,
    get guided() {
      return guided;
    },
    guide,
    resetToRoute,
    view() {
      const toMount = cockpit;
      cockpit = !cockpit && !mounted;
      mounted = toMount;
      camYaw = camPitch = 0;
      visual(0, true);
      return cockpit
        ? "Góc nhìn buồng lái"
        : mounted
          ? mount.label
          : "Góc nhìn phía sau";
    },
    sound: (on) => audio.enable(on).catch(() => {}),
    pause(on) {
      paused = on || ended;
      if(!paused)stillFrame=null;
      keys.clear();
      cancelAnimationFrame(frame);
      if (!paused) {
        last = performance.now();
        frame = requestAnimationFrame(render);
      }
      audio.enable(sound && !paused).catch(() => {});
    },
    setSound(on) {
      sound = on;
      audio.enable(on && !paused).catch(() => {});
    },
    photo() {
      visual(0);
      return captureFrame();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      abort.abort();
      observer.disconnect();
      audio.stop();
      lighting.dispose();
      releaseScene();
    },
  };
}
