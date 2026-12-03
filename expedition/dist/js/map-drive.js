import { engineAudio } from "./engine-audio.js";
import { gateSpacing, nextRouteGate } from "./drive-journal.js";

// Work in metres east and south of the scene's north-west corner so the
// distance, course, satellite image and scale bar use the same projection.
export function surveyTrack(scene) {
  const [west, south, east, north] = scene.bounds;
  const [width, height] = scene.size;
  const points = [];
  for (const [lon, lat] of scene.route) {
    const x = ((lon - west) / (east - west)) * width;
    const y = ((north - lat) / (north - south)) * height;
    const last = points.at(-1);
    const length = last ? Math.hypot(x - last.x, y - last.y) : 0;
    if (last && !length) continue;
    points.push({ x, y, meters: (last?.meters ?? 0) + length });
  }
  const total = points.at(-1).meters;
  function at(meters) {
    const distance = Math.max(0, Math.min(total, meters));
    let lo = 0,
      hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      if (points[mid].meters <= distance) lo = mid;
      else hi = mid;
    }
    const a = points[lo],
      b = points[hi];
    const fraction = (distance - a.meters) / (b.meters - a.meters);
    return {
      x: a.x + (b.x - a.x) * fraction,
      y: a.y + (b.y - a.y) * fraction,
      heading: Math.atan2(b.x - a.x, a.y - b.y),
      segment: lo,
    };
  }
  return { points, total, at };
}

const topSpeed = { boat:20, car:43, plane:66 };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export async function startMapDrive({
  container,
  scene,
  callbacks,
  sound,
  signal,
  place,
  checkpoint,
  startFraction=null,
  survey,
  en,
}) {
  const track = surveyTrack(scene);
  const max = topSpeed[scene.vehicle], gate = gateSpacing[scene.vehicle];
  signal.throwIfAborted();
  let image=null, imagery="loading", loadingImages=false, fullReady=false;
  const imageController=new AbortController();
  const decoding=new Set();
  function stopImages() {
    imageController.abort();
    for(const pending of decoding)pending.removeAttribute("src");
    decoding.clear();
  }
  const canvas = document.createElement("canvas");
  canvas.setAttribute(
    "aria-label",
    (en ? "Route map and current position at " : "Bản đồ tuyến và vị trí hiện tại ở ") + place.name,
  );
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Trình duyệt chưa mở được bản đồ 2D.");
  container.append(canvas);
  const audio = engineAudio(scene.vehicle);
  const route = new Path2D();
  const xs = track.points.map((p) => p.x),
    ys = track.points.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs);
  const top = Math.min(...ys),
    bottom = Math.max(...ys);
  track.points.forEach((p, i) =>
    i ? route.lineTo(p.x, p.y) : route.moveTo(p.x, p.y),
  );
  const keys = new Set();
  const finalGate = Math.ceil(track.total / gate);
  const gateAhead = Math.min(track.total, (checkpoint?.gate ?? 1) * gate);
  const savedDistance = track.total * (checkpoint?.fraction ?? startFraction ?? 0);
  // A cockpit can stray beyond its next gate. Resume on the approach to that gate.
  const startDistance = checkpoint?.engine === '3d' && savedDistance >= gateAhead
    ? Math.max(0, gateAhead-Math.min(12,gate*0.04)-0.1) : savedDistance;
  let distance = startFraction===1 && !checkpoint ? track.total : Math.min(startDistance,track.total-0.1),
    travelled = checkpoint?.travelled ?? 0,
    surveyed = survey?.meters ?? 0,
    frontier = Math.max(distance, (survey?.frontier ?? 0) * track.total),
    manual = survey?.manual ?? 0,
    speed = 0,
    elapsed = checkpoint?.elapsed ?? 0;
  let guided = false,
    paused = false,
    ended = false,
    overview = checkpoint?.overview === true;
  let width = 1,
    height = 1,
    frame = 0,
    last = performance.now(),
    lastHud = -Infinity;

  function paint() {
    const pos = track.at(distance);
    const fit = Math.min(
      (width * 0.7) / Math.max(1, right - left),
      (height * 0.58) / Math.max(1, bottom - top),
    );
    const scale = overview
      ? fit
      : Math.max(
          fit,
          Math.min(width, height) / (scene.vehicle === "plane" ? 1800 : 590),
        );
    const centreX = overview ? (left + right) / 2 : pos.x;
    const centreY = overview ? (top + bottom) / 2 : pos.y;
    const originX = width / 2 - scale * centreX,
      originY = height / 2 - scale * centreY;
    const target = 85 / scale;
    const base = 10 ** Math.floor(Math.log10(target));
    const meters = (target / base >= 5 ? 5 : target / base >= 2 ? 2 : 1) * base;
    const bar = meters * scale;
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.fillStyle = "#192a24";
    ctx.fillRect(0, 0, width, height);
    if(!image){
      ctx.strokeStyle="#34463c";ctx.lineWidth=1;ctx.beginPath();
      for(let x=originX%bar;x<width;x+=bar){ctx.moveTo(x,0);ctx.lineTo(x,height);}
      for(let y=originY%bar;y<height;y+=bar){ctx.moveTo(0,y);ctx.lineTo(width,y);}
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(originX, originY);
    ctx.scale(scale, scale);
    if(image)ctx.drawImage(image, 0, 0, ...scene.size);
    ctx.fillStyle = "rgba(12,26,22,.19)";
    ctx.fillRect(0, 0, ...scene.size);
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.strokeStyle = "#233327";
    ctx.lineWidth = 7 / scale;
    ctx.stroke(route);
    ctx.strokeStyle = "#e2f6bf";
    ctx.lineWidth = 3 / scale;
    ctx.stroke(route);
    const traveled = new Path2D();
    for (let i = 0; i <= pos.segment; i++) {
      const p = track.points[i];
      if (i) traveled.lineTo(p.x, p.y);
      else traveled.moveTo(p.x, p.y);
    }
    traveled.lineTo(pos.x, pos.y);
    ctx.strokeStyle = "#a3ed49";
    ctx.stroke(traveled);
    ctx.restore();

    const goal = Math.min(
      track.total,
      (Math.floor(distance / gate) + 1) * gate,
    );
    const end = track.points.at(-1);
    const endX = originX + scale * end.x,
      endY = originY + scale * end.y;
    ctx.fillStyle = "#10221b";
    ctx.fillRect(endX - 2, endY - 23, 3, 24);
    ctx.fillStyle = "#f4f8ed";
    ctx.fillRect(endX + 1, endY - 23, 16, 10);
    ctx.fillStyle = "#213026";
    ctx.fillRect(endX + 1, endY - 23, 8, 5);
    ctx.fillRect(endX + 9, endY - 18, 8, 5);
    const next = track.at(goal);
    const px = originX + scale * next.x,
      py = originY + scale * next.y;
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, 2 * Math.PI);
    ctx.fillStyle = "#e0ff97";
    ctx.fill();
    ctx.strokeStyle = "#273b29";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#14241eee";
    const label = goal === track.total ? (en ? "Destination" : "Đích đến") :
      (en ? "Checkpoint " : "Mốc ") + Math.ceil(goal / gate);
    ctx.font = "bold 13px DM, sans-serif";
    const labelWidth = ctx.measureText(label).width + 18;
    ctx.fillRect(px - labelWidth / 2, py - 35, labelWidth, 22);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f2f7e9";
    ctx.fillText(label, px, py - 20);
    ctx.save();
    ctx.translate(originX + scale * pos.x, originY + scale * pos.y);
    ctx.rotate(pos.heading);
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fillStyle = "#172c23dd";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(8, 9);
    ctx.lineTo(0, 5);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fillStyle = "#cdff79";
    ctx.fill();
    ctx.restore();

    const x = width - bar - 27,
      y = height - (width <= 690 ? 190 : 110);
    ctx.fillStyle = "#13211de8";
    ctx.fillRect(x - 8, y - 22, bar + 16, 32);
    ctx.fillStyle = "#fff";
    ctx.font = "12px Plex, monospace";
    ctx.fillText(
      meters >= 1000 ? meters / 1000 + " km" : meters + " m",
      x + bar / 2,
      y - 6,
    );
    ctx.fillRect(x, y, bar, 2);
  }
  function resize() {
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    const dpr = Math.min(1.5, devicePixelRatio);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    paint();
  }
  function setImagery(value) {
    if(imagery===value)return;
    imagery=value;
    updateHud();
  }
  async function loadImages(retry=false) {
    if(loadingImages || fullReady || imageController.signal.aborted)return;
    loadingImages=true;
    setImagery(image?"preview":"loading");
    async function load(path,full) {
      const loaded=new Image();
      decoding.add(loaded);
      let url;
      try {
        // An ordinary image source can reuse the detail map's decoded image.
        // An explicit retry also revalidates a failed or corrupt response.
        if(retry){
          const res=await fetch(path,{signal:imageController.signal,cache:"reload"});
          if(!res.ok)return;
          const blob=await res.blob();
          if(imageController.signal.aborted || fullReady)return;
          url=URL.createObjectURL(blob);
        }
        loaded.src=url||path;
        await loaded.decode();
        if(imageController.signal.aborted || fullReady)return;
        image=loaded;
        fullReady=full;
        paint();
        setImagery(full?"ready":"preview");
      } catch { /* The surveyed route remains playable without its photograph. */ }
      finally { decoding.delete(loaded);if(url)URL.revokeObjectURL(url); }
    }
    const preview=scene.overviewTexture && !image ? load(scene.overviewTexture,false) : null;
    await Promise.all([preview,load(scene.texture,true)]);
    loadingImages=false;
    if(!imageController.signal.aborted && !fullReady)setImagery(image?"partial":"failed");
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  function guide(on) {
    guided = on;
    keys.clear();
    callbacks.guide(on);
    wake();
  }
  function input(code, on) {
    const k =
      { ArrowUp: "KeyW", ArrowDown: "KeyS", Space: "KeyS" }[code] || code;
    if (paused || ended || !["KeyW", "KeyS"].includes(k)) return;
    if (on) {
      if (guided) guide(false);
      keys.add(k);
      wake();
    } else keys.delete(k);
  }
  for (const event of ["keydown", "keyup"]) {
    window.addEventListener(
      event,
      (e) => {
        if (
          paused ||
          ended ||
          !["ArrowUp", "ArrowDown", "KeyW", "KeyS", "Space"].includes(e.code)
        )
          return;
        if (e.code === "Space" && e.target.closest?.("button")) {
          if (event === "keyup") input(e.code, false);
          return;
        }
        e.preventDefault();
        input(e.code, event === "keydown");
      },
      { signal },
    );
  }
  window.addEventListener("blur", () => keys.clear(), { signal });
  function updateHud() {
    const heading = track.at(distance).heading;
    callbacks.hud({
      speed: Math.round(speed * 3.6),
      ratio: speed / max,
      heading: (Math.round((heading * 180) / Math.PI) + 360) % 360,
      distance: track.total - distance,
      total: track.total,
      surveyMeters: surveyed,
      manualSurveyMeters: manual,
      gate: nextRouteGate(distance,track.total,gate),
      gates: finalGate,
      mode: scene.vehicle,
      map: true, imagery,
    });
  }
  function tick(now) {
    frame = 0;
    if (signal.aborted || paused || ended) return;
    const dt = clamp((now - last) / 1000, 0, 0.12);
    last = now;
    elapsed += dt;
    const gas = keys.has("KeyW"),
      brake = keys.has("KeyS");
    const target = brake ? 0 : gas ? max : guided ? max * 0.8 : 0;
    const change = dt * max * (brake ? 1.2 : gas || guided ? 0.55 : 0.25);
    speed += clamp(target - speed, -change, change);
    const step = Math.min(track.total - distance, speed * dt);
    distance += step;
    travelled += step;
    const newlyCovered = Math.max(0, Math.min(step, distance - frontier));
    frontier = Math.max(frontier, distance);
    surveyed += newlyCovered;
    if (!guided && (gas || brake)) manual += newlyCovered;
    if (step) paint();
    audio.tick(speed, max, gas || guided ? 1 : 0, false);
    if (now - lastHud >= 120 || speed === 0 || distance >= track.total) {
      updateHud();
      lastHud = now;
    }
    if (step>0 && distance >= track.total) {
      ended = true;
      callbacks.finish(travelled, elapsed);
      return;
    }
    if (speed > 0 || gas || guided) frame = requestAnimationFrame(tick);
  }
  function wake() {
    if (!frame && !paused && !ended) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  function pause(on) {
    paused = on || ended;
    keys.clear();
    cancelAnimationFrame(frame);
    frame = 0;
    audio.enable(sound && !paused).catch(() => {});
    wake();
  }
  updateHud();
  pause(false);
  signal.addEventListener("abort",stopImages,{once:true});
  loadImages();
  return {
    retryImagery(){return loadImages(true);},
    survey() { return {frontier:frontier/track.total, meters:surveyed, manual}; },
    checkpoint() {
      return {engine:'map',fraction:distance/track.total,travelled,elapsed,overview,
        gate:nextRouteGate(distance,track.total,gate)};
    },
    input,
    guide,
    pause,
    get guided() {
      return guided;
    },
    resetToRoute() {
      overview = false;
      guide(true);
      paint();
    },
    view() {
      overview = !overview;
      paint();
      return overview ? "Toàn tuyến" : "Theo phương tiện";
    },
    setSound(on) {
      sound = on;
      audio.enable(on && !paused).catch(() => {});
    },
    photo() {
      const card = document.createElement("canvas");
      const ratio = Math.min(1, 1152 / Math.max(canvas.width, canvas.height));
      card.width = Math.round(canvas.width * ratio);
      card.height = Math.round(canvas.height * ratio);
      const c = card.getContext("2d");
      c.drawImage(canvas, 0, 0, card.width, card.height);
      c.fillStyle = "#13251def";
      c.fillRect(0, card.height - 54, card.width, 54);
      c.font = "bold 18px DM, sans-serif";
      c.fillStyle = "#e2f5ce";
      c.fillText(
        place.name + " · " + (image ? place.country : en ? "Route map" : "Sơ đồ tuyến"),
        16,
        card.height - 21,
        card.width - 32,
      );
      return card.toDataURL("image/jpeg", 0.79);
    },
    dispose() {
      stopImages();
      signal.removeEventListener("abort",stopImages);
      image=null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      audio.stop();
      canvas.remove();
    },
  };
}
