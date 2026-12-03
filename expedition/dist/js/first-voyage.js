import { worldMap } from "./maps.js";
import { distanceKm } from "./itinerary-geo.js";
import { displayLanguage } from "./display-language.js";

const vi = displayLanguage() === "vi";
const t = (english, vietnamese) => (vi ? vietnamese : english);
const byId = (id) => document.getElementById(id);
const fmt = new Intl.NumberFormat(vi ? "vi" : "en", {
  maximumFractionDigits: 0,
});
const go = (id) => {
  const el = byId(id);
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest" });
};
document.documentElement.lang = vi ? "vi" : "en";
if (vi) {
  for (const el of document.querySelectorAll("[data-vi]"))
    el.textContent = el.dataset.vi;
  document.title = "Chuyến khám phá · Atlas by Road";
  byId("bay-photo").alt =
    "Thuyền nhỏ trên mặt nước xanh giữa các đảo đá phủ cây.";
  byId("language").textContent = "English";
  byId("language").lang = "en";
  byId("language").href = "?lang=en";
  byId("home").href = "entry-vi.html";
  byId("next").href = "challenge.html?lang=vi";
}
const world = byId("world");
let place,
  svg,
  pin,
  locked = false,
  km;
async function json(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error(path);
  return response.json();
}
function xy([lat, lon]) {
  return [(lon + 180) * 2, (82 - lat) * 2];
}
function shape(tag, attrs) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val);
  svg.append(el);
  return el;
}
function mark(point, kind) {
  const [cx, cy] = xy(point);
  return shape("circle", { cx, cy, r: 6, class: kind });
}
function move(point) {
  pin = [
    Math.max(-90, Math.min(90, point[0])),
    Math.max(-180, Math.min(180, point[1])),
  ];
  svg.querySelector(".pin")?.remove();
  mark(pin, "pin");
  byId("coordinates").textContent =
    t("Your pin", "Ghim của bạn") +
    " · " +
    pin.map((n) => n.toFixed(1) + "°").join(", ");
  byId("confirm").disabled = false;
}
async function prepareMap() {
  world.setAttribute("aria-busy", "true");
  try {
    const [, places] = await Promise.all([
      worldMap(world, [], () => {}),
      json("data/places.json"),
    ]);
    place = places.find((p) => p.id === "ha-long-bay");
    svg = world.querySelector("svg");
    svg.setAttribute("viewBox", "0 -16 720 360");
    svg.setAttribute("tabindex", "0");
    svg.setAttribute("role", "group");
    svg.setAttribute(
      "aria-label",
      t(
        "World map. Click to place a pin, or use the arrow keys.",
        "Bản đồ thế giới. Chạm để ghim hoặc dùng phím mũi tên.",
      ),
    );
    svg.addEventListener("click", (event) => {
      if (locked) return;
      const pos = new DOMPoint(event.clientX, event.clientY).matrixTransform(
        svg.getScreenCTM().inverse(),
      );
      if (pos.x >= 0 && pos.x <= 720 && pos.y >= -16 && pos.y <= 344)
        move([82 - pos.y / 2, pos.x / 2 - 180]);
    });
    svg.addEventListener("keydown", (event) => {
      if (locked) return;
      const step = event.shiftKey ? 1 : 5;
      const deltas = {
        ArrowUp: [step, 0],
        ArrowDown: [-step, 0],
        ArrowRight: [0, step],
        ArrowLeft: [0, -step],
      };
      if (deltas[event.key]) {
        event.preventDefault();
        const at = pin ?? [0, 0],
          delta = deltas[event.key];
        move([at[0] + delta[0], at[1] + delta[1]]);
      } else if ((event.key === "Enter" || event.key === " ") && pin) {
        event.preventDefault();
        byId("confirm").click();
      }
    });
  } catch {
    const retry = document.createElement("button");
    retry.textContent = t("Reload map", "Tải lại bản đồ");
    retry.onclick = prepareMap;
    world.replaceChildren(retry);
  } finally {
    world.setAttribute("aria-busy", "false");
  }
}
prepareMap();
byId("confirm").onclick = () => {
  if (locked || !pin) return;
  locked = true;
  const actual = [place.lat, place.lon],
    a = xy(pin),
    b = xy(actual);
  km = fmt.format(distanceKm(pin, actual));
  const segment = shape("line", {
    x1: a[0],
    y1: a[1],
    x2: b[0],
    y2: b[1],
    stroke: "#f3e1a8",
    "stroke-width": 2,
    "stroke-dasharray": "5 4",
  });
  svg.insertBefore(segment, svg.querySelector(".pin"));
  mark(actual, "target");
  byId("headline").textContent = t(
    "Hạ Long Bay, Vietnam",
    "Vịnh Hạ Long, Việt Nam",
  );
  byId("map-title").textContent = km + " km";
  byId("instruction").textContent = t(
    "from your pin to Hạ Long Bay. Take the helm for a short passage between the islands.",
    "từ ghim của bạn đến vịnh Hạ Long. Hãy cầm lái một đoạn giữa các đảo.",
  );
  byId("coordinates").textContent = t(
    "Orange · your guess     Green · the bay",
    "Cam · ghim của bạn     Xanh · vị trí của vịnh",
  );
  byId("map-key").hidden = true;
  byId("confirm").hidden = true;
  byId("sail").hidden = false;
  go("sail");
};
const sharedURL = new URL("/first-voyage", location.origin);
if (vi) sharedURL.searchParams.set("lang", "vi");
const note = t(
  "Look at the limestone towers ahead. They once stood on land. When the sea flooded the valleys between them, the peaks became islands.",
  "Nhìn những tháp đá vôi phía trước. Chúng từng nằm trên đất liền. Khi biển tràn vào các thung lũng, những đỉnh núi trở thành đảo.",
);
let audioContext,
  recording,
  source,
  audioVersion = 0,
  audioDuration = 10;
function unlockAudio() {
  try {
    audioContext ??= new AudioContext();
    audioContext.resume().catch(() => {});
    recording ??= fetch("assets/bay-field-guide.mp3")
      .then((r) => {
        if (!r.ok) throw Error();
        return r.arrayBuffer();
      })
      .then((bytes) => audioContext.decodeAudioData(bytes))
      .catch(() => {
        recording = null;
        return null;
      });
  } catch {}
}
async function guideAudio() {
  narratedAt = performance.now();
  const version = ++audioVersion;
  source?.stop();
  source = null;
  byId("subtitles").textContent = note;
  byId("subtitles").hidden = false;
  const clip = await recording;
  if (
    !clip ||
    version !== audioVersion ||
    audioContext.state !== "running" ||
    document.hidden
  )
    return;
  source = audioContext.createBufferSource();
  source.buffer = clip;
  source.connect(audioContext.destination);
  audioDuration = clip.duration;
  source.start();
}
let engine,
  controller,
  completed = false,
  narratedAt = null,
  routeData,
  bootTimer,
  driven = 0,
  cardUrl,
  cardFile;
const finishMeters = 180;
const cruise = byId("cruise"),
  listen = byId("listen");
const releasePads = [];
function setCruise(on) {
  cruise.setAttribute("aria-pressed", String(on));
}
function stopDrive() {
  clearTimeout(bootTimer);
  releasePads.forEach((release) => release());
  engine?.dispose();
  engine = null;
  controller?.abort();
}
async function launch(mapOnly = false) {
  stopDrive();
  const attempt = (controller = new AbortController());
  const loading = byId("loading"),
    fallback = byId("use-map");
  loading.hidden = false;
  fallback.hidden = true;
  byId("helm").hidden = true;
  byId("load-message").textContent = t(
    "Preparing the boat…",
    "Đang chuẩn bị thuyền…",
  );
  if (!mapOnly)
    bootTimer = setTimeout(() => {
      fallback.hidden = false;
    }, 4500);
  try {
    routeData ??= await json("assets/terrain/scenes.json");
    const scene = routeData["ha-long-bay"];
    const start = mapOnly
      ? (await import("./map-drive.js")).startMapDrive
      : (await import("./drive.js")).startDrive;
    attempt.signal.throwIfAborted();
    const callbacks = {
      hud,
      guide: setCruise,
      notice: () => {},
      finish: () => {
        if (engine) arrive();
      },
    };
    const built = await start({
      container: byId("sea"),
      scene,
      place: {
        ...place,
        name: t("Hạ Long Bay", "Vịnh Hạ Long"),
        country: t("Vietnam", "Việt Nam"),
      },
      en: !vi,
      callbacks,
      sound: false,
      signal: attempt.signal,
      startFraction: 0.18,
    });
    if (attempt.signal.aborted) {
      built.dispose();
      return;
    }
    engine = built;
    if (!mapOnly) engine.view();
    engine.guide(true);
    clearTimeout(bootTimer);
    loading.hidden = true;
    byId("helm").hidden = false;
    byId("radar").hidden = mapOnly;
    byId("port").hidden = byId("starboard").hidden = mapOnly;
    byId("help").textContent = mapOnly
      ? t(
          "Satellite view · Hold Throttle to set your own pace, or let Cruise follow the route.",
          "Bản đồ vệ tinh · Giữ Tăng ga để tự lái hoặc bật Trợ lái để theo tuyến.",
        )
      : t(
          "At the helm · Hold Throttle and steer, or let Cruise take you to the lookout.",
          "Ở buồng lái · Giữ Tăng ga và lái trái, phải hoặc dùng Trợ lái để đến điểm ngắm cảnh.",
        );
    if (document.hidden) engine.pause(true);
  } catch {
    if (attempt.signal.aborted) return;
    clearTimeout(bootTimer);
    if (!mapOnly) {
      return launch(true);
    }
    byId("load-message").textContent = t(
      "The boat could not load.",
      "Chưa tải được thuyền.",
    );
    fallback.textContent = t("Retry satellite view", "Thử lại bản đồ vệ tinh");
    fallback.hidden = false;
  }
}
byId("use-map").onclick = () => launch(true);
byId("sail").onclick = async () => {
  unlockAudio();
  byId("guess").hidden = true;
  byId("sailing").hidden = false;
  byId("geology").hidden = false;
  window.scrollTo(0, 0);
  const { bindDrivePad } = await import("./drive-controls.js");
  for (const button of document.querySelectorAll("[data-key]"))
    releasePads.push(bindDrivePad(button, () => engine));
  launch();
};
cruise.onclick = () => {
  if (engine) engine.guide(!engine.guided);
};
listen.onclick = () => {
  unlockAudio();
  guideAudio();
};
function hud() {
  if (!engine || completed) return;
  driven = Math.max(driven, engine.checkpoint().travelled);
  byId("log-distance").textContent =
    Math.min(finishMeters, Math.floor(driven)) + " / " + finishMeters + " m";
  if (driven >= 42 && narratedAt === null) guideAudio();
  if (
    driven >= finishMeters &&
    narratedAt !== null &&
    performance.now() - narratedAt > Math.max(6500, 1000 * audioDuration + 450)
  )
    arrive();
}
const fieldFilm=byId("field-film"), recordingView=byId("field-recording");
let fieldOpened=0;
byId("field-film-open").onclick=()=>{
  if(!engine||completed)return;
  releasePads.forEach(release=>release());engine.pause(true);
  fieldOpened=performance.now();audioContext?.suspend().catch(()=>{});
  fieldFilm.showModal();recordingView.src ||= "assets/ha-long-cruise.mp4";
  recordingView.play().catch(()=>{});
};
byId("field-film-close").onclick=()=>fieldFilm.close();
fieldFilm.addEventListener("close",()=>{
  recordingView.pause();
  if(narratedAt!==null)narratedAt+=performance.now()-fieldOpened;
  if(engine&&!completed&&!document.hidden){engine.pause(false);audioContext?.resume().catch(()=>{});}
});
document.addEventListener("visibilitychange", () => {
  if(fieldFilm.open){if(document.hidden)recordingView.pause();return;}
  if (!engine || completed) return;
  releasePads.forEach((release) => release());
  engine.pause(document.hidden);
  if (document.hidden) audioContext?.suspend().catch(() => {});
  else audioContext?.resume().catch(() => {});
});
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) {
    stopDrive();
    audioContext?.close().catch(() => {});
  }
});
async function arrive() {
  if (completed) return;
  completed = true;
  // Finish outside the renderer's frame callback, after it has scheduled its next frame.
  queueMicrotask(stopDrive);
  audioVersion++;
  source?.stop();
  source = null;
  byId("sailing").hidden = true;
  byId("finish").hidden = false;
  byId("log-summary").textContent = t(
    "You sailed the bay. Your guess was " + km + " km from the landmark.",
    "Bạn đã lái thuyền qua vịnh. Ghim của bạn cách địa danh " + km + " km.",
  );
  go("finish-title");
  await renderCard();
}
async function renderCard() {
  try {
    const { voyageCard } = await import("./first-voyage-card.js");
    const blob = await voyageCard({
      km,
      meters: finishMeters,
      vi,
      url: sharedURL.href,
    });
    if (typeof File === "function")
      cardFile = new File([blob], "atlas-ha-long-bay.png", {
        type: "image/png",
      });
    cardUrl = URL.createObjectURL(blob);
    byId("card").src = cardUrl;
    byId("download").href = cardUrl;
    byId("download").hidden = false;
    byId("send-card").hidden = !(
      cardFile && navigator.canShare?.({ files: [cardFile] })
    );
  } catch {
    byId("card").src = byId("bay-photo").src;
    const retry = document.createElement("button");
    retry.textContent = t("Prepare postcard again", "Tạo lại bưu thiếp");
    retry.onclick = () => {
      retry.remove();
      renderCard();
    };
    byId("download").after(retry);
  }
}
byId("share").onclick = async () => {
  const text = t(
    "Can you find this bay and sail to its limestone towers?",
    "Bạn có thể đoán vị trí của vịnh rồi lái thuyền đến những tháp đá không?",
  );
  try {
    if (navigator.share) {
      const data = { title: "Atlas by Road", text, url: sharedURL.href };
      await navigator.share(data);
    } else {
      await navigator.clipboard.writeText(sharedURL.href);
      byId("share-status").textContent = t(
        "Invitation link copied.",
        "Đã chép liên kết mời bạn.",
      );
    }
  } catch (error) {
    if (error.name !== "AbortError")
      byId("share-status").textContent = sharedURL.href;
  }
};
byId("send-card").onclick = async () => {
  try {
    await navigator.share({
      files: [cardFile],
      title: t("A postcard from Hạ Long", "Bưu thiếp từ Hạ Long"),
    });
  } catch (error) {
    if (error.name !== "AbortError")
      byId("share-status").textContent = t(
        "Use Save postcard to keep or send the image.",
        "Bạn có thể lưu bưu thiếp rồi gửi ảnh.",
      );
  }
};
