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
  signal,
  onExit,
  onArrival,
}) {
  if (signal?.aborted) return;
  const section = document.createElement("dialog");
  section.className = "photo-experience";
  // The photo surface uses the whole viewport, including inside the cockpit.
  section.style.cssText =
    "width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;border-radius:0";
  section.setAttribute("aria-label", title);
  section.innerHTML =
    '<div class="photo-stage"></div><div class="photo-head"><button class="dark-btn photo-exit" autofocus>Đóng</button><div><b></b><small></small></div></div><div class="photo-caption" role="status">Đang tải ảnh…</div><div class="photo-drive-hud"><button class="dark-btn photo-slow" aria-label="Giảm tốc độ">−</button><button class="primary photo-motion">Khởi hành</button><button class="dark-btn photo-fast" aria-label="Tăng tốc độ">＋</button><output aria-live="off"></output></div><div class="photo-foot"><span></span><a target="_blank" rel="noopener">Nguồn ảnh</a></div>';
  document.body.append(section);
  section.showModal();
  const get = (s) => section.querySelector(s),
    stage = get(".photo-stage"),
    caption = get(".photo-caption"),
    motion = get(".photo-motion"),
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
    last = 0,
    dirty = true,
    stopped = false,
    drag = null,
    texture = null,
    finished = false;
  const previousOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  function discard(i) {
    const entry = cache.get(i);
    cache.delete(i);
    if (!entry.image.complete) entry.image.removeAttribute("src");
  }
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
    for (const i of cache.keys()) discard(i);
    section.close();
    section.remove();
    document.body.style.overflow = previousOverflow;
    onExit?.();
  }
  get(".photo-exit").onclick = close;
  section.addEventListener(
    "cancel",
    (e) => {
      e.preventDefault();
      close();
    },
    opts,
  );
  section.addEventListener("close", close, opts);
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
      geometry?.dispose();
      material?.dispose();
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer = null;
      camera = null;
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
    invalidate();
  });
  resize.observe(stage);
  signal?.addEventListener("abort", close, { ...opts, once: true });
  function preload(i) {
    if (i < 0 || i >= images.length) return null;
    if (!cache.has(i)) {
      const im = new Image();
      im.decoding = "async";
      im.src = images[i].image;
      const entry = { image: im };
      entry.ready = im.decode()
        .then(() => im)
        .catch((err) => {
          if (cache.get(i) === entry) cache.delete(i);
          throw err;
        });
      cache.set(i, entry);
    }
    return cache.get(i).ready;
  }
  async function show(i) {
    const token = ++latest;
    index = i;
    if (caption.childElementCount) caption.textContent = "Đang tải ảnh…";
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
      caption.textContent = finished ? "Đã đến cuối tuyến · " + title : "";
      invalidate();
      const ahead = projection === "equirectangular" ? 2 : 3;
      for (const j of cache.keys()) if (j < i - 1 || j > i + ahead) discard(j);
      for (let j = i + 1; j <= i + ahead; j++) preload(j)?.catch(() => {});
    } catch {
      if (stopped || token !== latest) return;
      playing = false;
      state();
      const retry = document.createElement("button");
      retry.className = "text-btn";
      retry.textContent = "Thử tải lại";
      retry.onclick = () => {
        (moving ? motion : get(".photo-exit")).focus({ preventScroll: true });
        show(i);
      };
      caption.replaceChildren("Chưa tải được ảnh. ", retry);
    }
  }
  function state() {
    const action = finished ? "Lái lại" : playing ? "Dừng xe" : "Khởi hành";
    if (motion.textContent !== action) motion.textContent = action;
    const reading =
      (playing ? kmh : 0) +
      " km/h · " +
      Math.round(at) +
      " / " +
      Math.round(distance) +
      " m";
    if (out.value !== reading) out.value = reading;
  }
  function startMotion() {
    if (!playing) last = performance.now();
    playing = true;
    schedule();
  }
  function toggle() {
    if (finished) {
      at = 0;
      finished = false;
      caption.textContent = "";
      show(0);
    }
    if (playing) playing = false;
    else startMotion();
    state();
  }
  function throttle(d) {
    kmh = clamp(kmh + d, 5, 55);
    if (!finished) startMotion();
    state();
  }
  motion.onclick = toggle;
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
      invalidate();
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
        invalidate();
      }
    },
    { ...opts, passive: false },
  );
  section.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Space" && e.target.closest("button, a")) return;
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
        if (["KeyA", "ArrowLeft"].includes(e.code)) {
          yaw -= 0.09;
          invalidate();
        } else if (["KeyD", "ArrowRight"].includes(e.code)) {
          yaw += 0.09;
          invalidate();
        } else if (moving) {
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
        cancelAnimationFrame(frame);
        frame = 0;
        state();
      } else invalidate();
    },
    opts,
  );
  state();
  if (moving) motion.focus({ preventScroll: true });
  function schedule() {
    if (!frame && !stopped && !document.hidden)
      frame = requestAnimationFrame(render);
  }
  function invalidate() {
    dirty = true;
    schedule();
  }
  function render(now) {
    frame = 0;
    if (stopped) return;
    if (playing && moving) {
      const dt = clamp((now - last) / 1000, 0, 0.1);
      last = now;
      at = Math.min(distance, at + (kmh / 3.6) * dt);
      let next = index;
      while (next + 1 < images.length && images[next + 1].distanceMeters <= at)
        next++;
      if (next !== index) show(next);
      if (at >= distance) {
        playing = false;
        finished = true;
        caption.textContent = "Đã đến cuối tuyến · " + title;
        onArrival?.();
      }
      state();
      if (playing) schedule();
    }
    if (!dirty || stopped) return;
    dirty = false;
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
  await Promise.race([
    show(0),
    new Promise((resolve) =>
      abort.signal.addEventListener("abort", resolve, { once: true }),
    ),
  ]);
  return close;
}
