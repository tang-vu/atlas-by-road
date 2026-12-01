import * as T from "three";

const clamp = T.MathUtils.clamp;
// The camera travels between actual recorded positions. Width-limited frames permit
// a small crop; only a true spherical capture permits a full turn of the head.
export async function openPhotoExperience({
  title,
  subtitle,
  images,
  projection,
  distance = 0,
  credit,
  onExit,
  onArrival,
}) {
  const section = document.createElement("section");
  section.className = "photo-experience";
  section.setAttribute("aria-label", title);
  section.innerHTML =
    '<div class="photo-stage"></div><div class="photo-head"><button class="dark-btn photo-exit">Đóng</button><div><b></b><small></small></div></div><div class="photo-caption"></div><div class="photo-drive-hud"><button class="dark-btn photo-slow">−</button><button class="primary photo-motion">Khởi hành</button><button class="dark-btn photo-fast">＋</button><output></output></div><div class="photo-foot"><span></span><a target="_blank" rel="noopener">Nguồn ảnh</a></div>';
  document.body.append(section);
  const get = (s) => section.querySelector(s),
    stage = get(".photo-stage"),
    out = get("output"),
    moving = images.length > 1;
  get(".photo-head b").textContent = title;
  get(".photo-head small").textContent = subtitle;
  get(".photo-foot a").href = credit;
  get(".photo-foot span").textContent =
    projection === "equirectangular"
      ? "Kéo để nhìn 360° · Cuộn để thu phóng"
      : "Kéo để nhìn quanh khung ảnh";
  get(".photo-drive-hud").hidden = !moving;
  const abort = new AbortController(),
    opts = { signal: abort.signal },
    cache = new Map();
  let renderer,
    camera,
    scene,
    geometry,
    material,
    picture,
    yaw = 0,
    pitch = 0.015,
    zoom = 68,
    kmh = 24,
    playing = false,
    at = 0,
    index = -1,
    latest = 0,
    frame = 0,
    stopped = false,
    drag = null,
    texture = null,
    finished = false;
  let previousOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  function close() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    abort.abort();
    resize.disconnect();
    texture?.dispose();
    material?.dispose();
    geometry?.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
    cache.clear();
    section.remove();
    document.body.style.overflow = previousOverflow;
    onExit?.();
  }
  get(".photo-exit").onclick = close;
  if (projection === "equirectangular") {
    try {
      renderer = new T.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "low-power",
      });
      renderer.setPixelRatio(Math.min(1.7, devicePixelRatio));
      renderer.outputColorSpace = T.SRGBColorSpace;
      camera = new T.PerspectiveCamera(zoom, 1, 0.1, 30);
      scene = new T.Scene();
      geometry = new T.SphereGeometry(10, 80, 48);
      geometry.scale(-1, 1, 1);
      material = new T.MeshBasicMaterial({ color: 0xffffff });
      scene.add(new T.Mesh(geometry, material));
      stage.append(renderer.domElement);
    } catch {
      renderer = null;
    }
  }
  if (!renderer) {
    if (projection === "equirectangular")
      get(".photo-foot span").textContent = "Ảnh trải phẳng · Kéo để đổi khung nhìn";
    picture = new Image();
    picture.draggable = false;
    picture.alt = title;
    stage.append(picture);
  }
  const resize = new ResizeObserver(() => {
    if (renderer) {
      renderer.setSize(stage.clientWidth, stage.clientHeight, false);
      camera.aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
      camera.updateProjectionMatrix();
    }
  });
  resize.observe(stage);
  function preload(i) {
    if (i < 0 || i >= images.length) return null;
    if (!cache.has(i)) {
      const im = new Image();
      im.decoding = "async";
      im.src = images[i].image;
      cache.set(
        i,
        im.decode().then(() => im),
      );
    }
    return cache.get(i);
  }
  async function show(i) {
    const token = ++latest;
    index = i;
    try {
      const im = await preload(i);
      if (stopped || token !== latest) return;
      if (renderer) {
        texture?.dispose();
        texture = new T.Texture(im);
        texture.colorSpace = T.SRGBColorSpace;
        texture.needsUpdate = true;
        material.map = texture;
        material.needsUpdate = true;
      } else picture.src = im.src;
      if (!finished) get(".photo-caption").textContent = "";
      for (let j = i + 1; j <= i + 4; j++) preload(j)?.catch(() => {});
      for (const j of cache.keys()) if (Math.abs(j - i) > 6) cache.delete(j);
    } catch {
      if (!stopped)
        get(".photo-caption").textContent =
          "Ảnh này chưa tải được. Mở lại điểm ngắm để thử lại.";
    }
  }
  await show(0);
  if (stopped) return;
  function state() {
    get(".photo-motion").textContent = finished
      ? "Lái lại"
      : playing
        ? "Dừng xe"
        : "Khởi hành";
    out.value =
      (playing ? kmh : 0) +
      " km/h · " +
      Math.round(at) +
      " / " +
      Math.round(distance) +
      " m";
  }
  function toggle() {
    if (finished) {
      at = 0;
      finished = false;
    }
    playing = !playing;
    state();
  }
  function throttle(d) {
    kmh = clamp(kmh + d, 5, 55);
    if (!finished) playing = true;
    state();
  }
  get(".photo-motion").onclick = toggle;
  get(".photo-slow").onclick = () => throttle(-5);
  get(".photo-fast").onclick = () => throttle(5);
  stage.addEventListener(
    "pointerdown",
    (e) => {
      drag = [e.clientX, e.clientY];
      stage.setPointerCapture(e.pointerId);
    },
    opts,
  );
  stage.addEventListener(
    "pointermove",
    (e) => {
      if (!drag) return;
      yaw -= (e.clientX - drag[0]) * 0.004;
      pitch = clamp(pitch + (e.clientY - drag[1]) * 0.004, -1.38, 1.38);
      drag = [e.clientX, e.clientY];
    },
    opts,
  );
  for (const type of ["pointerup", "pointercancel"])
    stage.addEventListener(type, () => (drag = null), opts);
  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoom = clamp(zoom + e.deltaY * 0.035, 35, 94);
      if (camera) {
        camera.fov = zoom;
        camera.updateProjectionMatrix();
      }
    },
    { ...opts, passive: false },
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
        return;
      }
      if (
        [
          "KeyW",
          "KeyS",
          "ArrowUp",
          "ArrowDown",
          "Space",
          "KeyA",
          "KeyD",
          "ArrowLeft",
          "ArrowRight",
        ].includes(e.code)
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (["KeyA", "ArrowLeft"].includes(e.code)) yaw -= 0.09;
        else if (["KeyD", "ArrowRight"].includes(e.code)) yaw += 0.09;
        else if (moving) {
          if (e.code === "Space" && !e.repeat) toggle();
          else if (["KeyW", "ArrowUp"].includes(e.code)) throttle(1);
          else if (["KeyS", "ArrowDown"].includes(e.code)) throttle(-1);
        }
      }
    },
    { ...opts, capture: true },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        playing = false;
        state();
      }
    },
    opts,
  );
  state();
  get(".photo-exit").focus();
  let last = performance.now();
  function render(now) {
    if (stopped) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    frame = requestAnimationFrame(render);
    if (playing && moving) {
      at = Math.min(distance, at + (kmh / 3.6) * dt);
      let next = index;
      while (next + 1 < images.length && images[next + 1].distanceMeters <= at)
        next++;
      if (next !== index) show(next);
      if (at >= distance) {
        playing = false;
        finished = true;
        get(".photo-caption").textContent = "Đã đến cuối tuyến · " + title;
        onArrival?.();
      }
      state();
    }
    if (renderer) {
      camera.lookAt(
        -Math.cos(pitch) * Math.cos(yaw),
        Math.sin(pitch),
        -Math.cos(pitch) * Math.sin(yaw),
      );
      renderer.render(scene, camera);
    } else {
      yaw = clamp(yaw, -0.32, 0.32);
      pitch = clamp(pitch, -0.19, 0.19);
      picture.style.transform =
        "scale(1.12) translate(" + -yaw * 15 + "%, " + pitch * 20 + "%)";
    }
  }
  frame = requestAnimationFrame(render);
  return close;
}
