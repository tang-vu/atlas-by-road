import { icon, decorate } from "./icons.js";
import { drawRoute, routeMeters, worldMap } from "./maps.js";
import { getDailyTour } from "./tapeout.js";
import { createFieldDesk } from "./field.js";
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
const escapeHTML = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const safe = (s) => escapeHTML(s),
  normalize = (s) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase();
const modes = { car: "Ô tô", boat: "Tàu thủy", plane: "Máy bay" },
  vehicleNames = {
    car: "Ferrari 458 Italia",
    boat: "Ca nô Bowrider",
    plane: "Cessna 172P",
  },
  region = {
    "ha-long-bay": "Hạ Long, Việt Nam",
    "sella-pass": "Dolomites, Ý",
    "grand-canyon": "Arizona, Hoa Kỳ",
  };
const flagship = {
    boat: "ha-long-bay",
    car: "sella-pass",
    plane: "grand-canyon",
  },
  slides = Object.values(flagship);
const descriptions = {
  "ha-long-bay":
    "Lướt giữa những đảo đá vôi trên làn nước xanh của vịnh Bắc Bộ.",
  "sella-pass": "Cầm vô lăng qua những khúc cua tay áo dưới vách đá Dolomites.",
  "grand-canyon":
    "Nghiêng cánh trên những lớp đá đỏ và dòng Colorado sâu dưới hẻm núi.",
};
let places = [],
  scenes = {},
  panos = [],
  photoRoutes = {},
  slide = 0,
  filter = "Tất cả",
  worldReady = false,
  currentPage = "home",
  currentPlace,
  drive,
  launchToken = 0,
  noticeTimer,
  toastTimer,
  dayRun = null,
  dialogAfter = null;
let fieldDesk;
let saved = { stamps: {}, photos: [], tours: {}, sound: false };
try {
  Object.assign(
    saved,
    JSON.parse(localStorage.getItem("atlas-road-v1") || "{}"),
  );
} catch {}
if (!saved.stamps || typeof saved.stamps !== "object") saved.stamps = {};
if (!Array.isArray(saved.photos)) saved.photos = [];
if (!saved.tours || typeof saved.tours !== "object") saved.tours = {};
function persist() {
  try {
    localStorage.setItem("atlas-road-v1", JSON.stringify(saved));
    return true;
  } catch {
    toast("Bộ nhớ thiết bị đã đầy. Bạn vẫn có thể tải bưu thiếp.");
    return false;
  }
}
function toast(s) {
  $("#toast").textContent = s;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 3300);
}
function notice(s) {
  $("#game-notice").textContent = s;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($("#game-notice").textContent = ""), 4800);
}
function dist(m) {
  return m >= 1000
    ? (m / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " km"
    : Math.round(m) + " m";
}
function coords(p) {
  return (
    Math.abs(p.lat).toFixed(3) +
    "°" +
    (p.lat >= 0 ? "N" : "S") +
    "  /  " +
    Math.abs(p.lon).toFixed(3) +
    "°" +
    (p.lon >= 0 ? "E" : "W")
  );
}
const getPlace = (id) => places.find((p) => p.id === id);
function modal(html, after = null) {
  const d = $("#dialog");
  d._request = null;
  $("#dialog-body").innerHTML = html;
  dialogAfter = after;
  if (!d.open) d.showModal();
  $(".dialog-close").focus({ preventScroll: true });
}
function closeModal() {
  if ($("#dialog").open) $("#dialog").close();
}
$("#dialog").addEventListener("close", () => {
  $("#dialog").classList.remove("lookout-wide");
  const fn = dialogAfter;
  dialogAfter = null;
  fn?.();
});
$(".dialog-close").onclick = closeModal;
$("#dialog").onclick = (e) => {
  if (e.target === $("#dialog")) {
    const r = e.target.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      closeModal();
  }
};
function page(which, scroll = true) {
  if (!["home", "atlas", "passport"].includes(which)) which = "home";
  currentPage = which;
  for (const id of ["home", "atlas", "passport"])
    $("#" + id).hidden = id !== which;
  all("nav [data-nav]").forEach((b) => {
    b.classList.toggle("active", b.dataset.nav === which);
    if (b.dataset.nav === which) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  document.title =
    "Atlas by Road · " +
    { home: "Khởi hành", atlas: "Bản đồ thế giới", passport: "Hộ chiếu" }[
      which
    ];
  if (which === "atlas") {
    renderAtlas();
    if (!worldReady) {
      worldReady = true;
      worldMap($("#world-map"), places, detail).catch(() => {
        worldReady = false;
        $("#world-map").hidden = true;
      });
    }
  }
  if (which === "passport") passport();
  if (scroll) window.scrollTo(0, 0);
}
function navigate(which) {
  if (location.hash === "#" + which) page(which);
  else location.hash = which;
}
window.addEventListener("hashchange", () => {
  if (drive || !$("#game").hidden) leave();
  if (fieldDesk?.openReportHash()) return;
  page(location.hash.slice(1));
});
document.addEventListener("click", (e) => {
  const nav = e.target.closest("[data-nav]");
  if (nav) {
    closeModal();
    navigate(nav.dataset.nav);
  }
});
function showSlide(n) {
  slide = (n + slides.length) % slides.length;
  const p = getPlace(slides[slide]),
    s = scenes[p.id];
  $("#hero-img").src = p.image;
  $("#hero-img").alt = p.name + " · " + p.country;
  $("#hero-loc").textContent =
    p.country.toLocaleUpperCase("vi") +
    "  /  " +
    p.continent.toLocaleUpperCase("vi");
  $("#hero-title").textContent = p.name;
  $("#hero-desc").textContent = descriptions[p.id];
  $("#hero-coords").textContent = coords(p);
  $("#route-km").textContent = dist(routeMeters(s));
  $("#slide-index").textContent = "0" + (slide + 1);
  $(".pager-track b").style.width = ((slide + 1) / 3) * 100 + "%";
  drawRoute($("#preview-map"), s);
}
function fleet() {
  const cont = $("#fleet-cards");
  cont.innerHTML = ["car", "boat", "plane"]
    .map(
      (m) =>
        '<button class="fleet-card" data-mode="' +
        m +
        '"><img src="assets/fleet/ingame-' +
        m +
        '.webp" alt=""><span class="mode-tag">' +
        icon(m) +
        '</span><span class="card-text"><span><b>' +
        vehicleNames[m] +
        "</b><small>" +
        region[flagship[m]] +
        '</small></span><i class="launch">' +
        icon("play") +
        "</i></span></button>",
    )
    .join("");
  cont.onclick = (e) => {
    const card = e.target.closest("[data-mode]");
    if (card) detail(getPlace(flagship[card.dataset.mode]));
  };
}
function detail(p) {
  const spec = scenes[p.id];
  modal(
    '<img class="modal-img" src="' +
      safe(p.image) +
      '" alt="' +
      safe(p.name) +
      '"><div class="modal-content"><span class="eyebrow">' +
      safe(p.country.toUpperCase()) +
      " · " +
      safe(p.continent.toUpperCase()) +
      "</span><h2>" +
      safe(p.name) +
      "</h2><p>" +
      safe(p.fact) +
      '</p><div class="control-row"><span>Phương tiện</span><b>' +
      vehicleNames[spec.vehicle] +
      '</b></div><div class="control-row"><span>Chiều dài lộ trình</span><b>' +
      dist(routeMeters(spec)) +
      "</b></div>" +
      lightChoice() +
      '<p class="links"><a href="credits.html#' +
      p.id +
      '" target="_blank" rel="noopener">Ảnh và nguồn địa danh</a> · <a href="data-credits.html#' +
      p.id +
      '" target="_blank" rel="noopener">Dữ liệu địa hình</a></p><button class="primary" id="detail-go">' +
      icon("play") +
      "Cầm lái</button></div>",
  );
  $("#detail-go").onclick = () => launch(p);
  addExperiences(p);
}
function lightChoice() {
  return (
    '<label class="light-bar">Ánh sáng khởi hành<select data-light><option value="day">Ban ngày</option><option value="golden"' +
    (saved.light === "golden" ? " selected" : "") +
    ">Hoàng hôn</option></select></label>"
  );
}
document.addEventListener("change", (event) => {
  if (!event.target.matches("[data-light]")) return;
  saved.light = event.target.value === "golden" ? "golden" : "day";
  all("[data-light]").forEach((s) => {
    s.value = saved.light;
  });
  persist();
});
function tile(p) {
  return (
    '<button class="place-card" data-place="' +
    p.id +
    '"><img loading="lazy" src="' +
    safe(p.image) +
    '" alt=""><span class="card-text"><span><b>' +
    safe(p.name) +
    "</b><small>" +
    safe(p.country) +
    " · " +
    modes[scenes[p.id].vehicle] +
    "</small></span></span></button>"
  );
}
function placeClicks(el) {
  el.onclick = (e) => {
    const b = e.target.closest("[data-place]");
    if (b) detail(getPlace(b.dataset.place));
  };
}
function addExperiences(p) {
  const go = $("#detail-go"),
    group = document.createElement("div");
  group.className = "experience-actions";
  go.replaceWith(group);
  group.append(go);
  function add(label, fn) {
    const b = document.createElement("button");
    b.className = "outline";
    b.textContent = label;
    b.onclick = fn;
    group.append(b);
  }
  if (photoRoutes[p.id]) add("Lái qua ảnh thực địa", () => photoRoad(p.id));
  if (p.id === "ha-long-bay") add("Xem hải trình từ boong tàu", cruiseFilm);
  if (panos.some((v) => v.placeId === p.id))
    add("Ngắm ảnh toàn cảnh 360°", () => lookout(p));
}
async function photoRoad(id) {
  const track = photoRoutes[id];
  if (!track) return;
  const p = getPlace(id);
  dialogAfter = null;
  closeModal();
  drive?.pause(true);
  const { openPhotoExperience } = await import("./photo-drive.js");
  await openPhotoExperience({
    title: track.title,
    subtitle: "Ảnh đường phố · " + (p?.country || ""),
    images: track.frames,
    projection: track.projection,
    distance: track.distanceMeters,
    credit: "roadview-credits.html#" + id,
    onExit: () => drive?.pause(false),
    onArrival: () => {
      if (p) {
        saved.stamps[id] = {
          date: new Date().toISOString(),
          distance: Math.round(track.distanceMeters),
        };
        persist();
        if (currentPage === "passport") passport();
      }
    },
  });
}
function photoAtlas() {
  const keys = Object.keys(photoRoutes);
  if (!keys.length) return;
  const section = document.createElement("section");
  section.className = "photo-dispatch section-pad";
  section.innerHTML =
    '<div class="section-heading"><div><span class="eyebrow"><i></i>ẢNH ĐƯỜNG PHỐ</span><h2>Lái qua ảnh thực địa</h2></div></div><div class="photo-route-cards"></div>';
  $(".daily").before(section);
  for (const id of keys) {
    const s = photoRoutes[id],
      p = getPlace(id),
      b = document.createElement("button");
    b.className = "place-card";
    b.innerHTML =
      '<img loading="lazy" src="' +
      safe(s.frames[Math.floor(s.frames.length * 0.4)].image) +
      '" alt=""><span class="card-text"><span><b>' +
      safe(s.title) +
      "</b><small>" +
      safe(p?.country || "") +
      " · " +
      dist(s.distanceMeters) +
      (s.projection === "equirectangular" ? " · 360°" : "") +
      "</small></span>" +
      icon("play") +
      "</span>";
    b.onclick = () => photoRoad(id);
    section.querySelector(".photo-route-cards").append(b);
  }
}
async function lookout(p) {
  drive?.pause(true);
  const pano = panos.find((v) => v.placeId === p.id);
  if (p.id === "ha-long-bay") {
    cruiseFilm();
    return;
  }
  if (pano) {
    dialogAfter = null;
    closeModal();
    const { openPhotoExperience } = await import("./photo-drive.js");
    await openPhotoExperience({
      title: p.name,
      subtitle: "Ảnh toàn cảnh thực địa · " + p.country,
      images: [pano],
      projection: "equirectangular",
      credit: "credits.html#pano-" + p.id,
      onExit: () => drive?.pause(false),
    });
    return;
  }
  $("#dialog").classList.add("lookout-wide");
  modal(
    '<img class="modal-img" src="' +
      safe(p.image) +
      '" alt="' +
      safe(p.name) +
      '"><div class="modal-content"><span class="eyebrow">ẢNH CHỤP THỰC ĐỊA · ' +
      safe(p.country.toUpperCase()) +
      "</span><h2>" +
      safe(p.name) +
      "</h2><p>" +
      safe(p.fact) +
      '</p><a class="links" href="credits.html#' +
      p.id +
      '" target="_blank" rel="noopener">' +
      safe(p.photo.author) +
      " · " +
      safe(p.photo.license) +
      "</a></div>",
    () => drive?.pause(false),
  );
}
$("#lookout").onclick = () => {
  if (drive) lookout(currentPlace);
};
function cruiseFilm() {
  drive?.pause(true);
  $("#dialog").classList.add("lookout-wide");
  modal(
    '<video class="field-film" controls autoplay muted playsinline src="assets/ha-long-cruise.mp4"></video><div class="modal-content"><span class="eyebrow">PHIM THỰC ĐỊA · VIỆT NAM</span><h2>Hạ Long từ boong tàu</h2><p>Bản quay tua nhanh của L. Shyamal ghi lại hải trình ngày 1 tháng 8 năm 2022. Chọn tốc độ để ngắm kỹ đoạn vịnh bạn thích.</p><div class="film-rates" aria-label="Tốc độ phát">' +
      [0.25, 0.5, 1, 1.5]
        .map(
          (n) =>
            '<button class="outline" data-rate="' +
            n +
            '" aria-pressed="' +
            (n === 1) +
            '">' +
            n +
            "×</button>",
        )
        .join("") +
      '</div><p class="links"><a href="field-film.html" target="_blank" rel="noopener">L. Shyamal · CC BY-SA 4.0</a></p></div>',
    () => {
      const v = $(".field-film");
      if (v) {
        v.pause();
        v.removeAttribute("src");
        v.load();
      }
      drive?.pause(false);
    },
  );
  all("[data-rate]").forEach(
    (b) =>
      (b.onclick = () => {
        const v = $(".field-film");
        v.playbackRate = Number(b.dataset.rate);
        all("[data-rate]").forEach((x) =>
          x.setAttribute("aria-pressed", String(x === b)),
        );
        v.play().catch(() => {});
      }),
  );
}
function renderAtlas() {
  const fs = ["Tất cả", ...new Set(places.map((p) => p.continent))];
  $("#atlas-filters").innerHTML = fs
    .map(
      (f) =>
        '<button class="' +
        (f === filter ? "active" : "") +
        '" aria-pressed="' +
        (f === filter) +
        '">' +
        safe(f) +
        "</button>",
    )
    .join("");
  const query = normalize($("#place-search").value.trim()),
    found = places.filter(
      (p) =>
        (filter === "Tất cả" || p.continent === filter) &&
        normalize(
          p.name + " " + p.country + " " + modes[scenes[p.id].vehicle],
        ).includes(query),
    );
  $("#atlas-count").textContent = found.length + " điểm đến";
  $("#atlas-grid").innerHTML = found.length
    ? found.map(tile).join("")
    : '<p class="muted">Thử tên địa danh, quốc gia hoặc phương tiện khác.</p>';
  const ids = new Set(found.map((p) => p.id));
  all("#world-map .point").forEach((dot) => {
    dot.style.display = ids.has(dot.dataset.place) ? "" : "none";
  });
}
$("#atlas-filters").onclick = (e) => {
  if (e.target.tagName === "BUTTON") {
    filter = e.target.textContent;
    renderAtlas();
  }
};
$("#place-search").oninput = renderAtlas;
placeClicks($("#atlas-grid"));
function passport() {
  const visited = places.filter((p) => saved.stamps[p.id]);
  const post = $("#passport-content");
  post.innerHTML =
    '<div class="passport-summary"><strong>' +
    visited.length +
    " / " +
    places.length +
    "</strong><div><b>Dấu hành trình</b><p>" +
    new Set(visited.map((p) => p.continent)).size +
    " châu lục đã ghé · " +
    Object.keys(saved.tours).length +
    " hành trình ngày đã hoàn thành</p></div></div>" +
    (visited.length
      ? '<h2 class="collection-title">Điểm đã đến</h2><div class="place-grid" id="visited">' +
        visited.map(tile).join("") +
        "</div>"
      : '<div class="empty-state"><h2>Dấu đầu tiên của bạn</h2><p class="muted">Lái đến cuối một tuyến để đóng dấu địa danh vào hộ chiếu trên thiết bị này.</p><button class="primary" data-nav="home">' +
        icon("compass") +
        "Chọn hành trình</button></div>") +
    (saved.photos.length
      ? '<h2 class="collection-title">Bưu thiếp đã chụp</h2><div class="postcard-grid">' +
        saved.photos
          .map(
            (p, i) =>
              '<button data-picture="' +
              i +
              '"><img src="' +
              safe(p.image) +
              '" alt="Bưu thiếp trong chuyến đi"><span>' +
              safe(getPlace(p.id)?.name || "Bưu thiếp") +
              "</span></button>",
          )
          .join("") +
        "</div>"
      : "");
  if ($("#visited")) placeClicks($("#visited"));
  post
    .querySelectorAll("[data-picture]")
    .forEach(
      (b) =>
        (b.onclick = () => postcard(saved.photos[+b.dataset.picture], false)),
    );
}
function paintSound() {
  all(".sound").forEach((b) => {
    b.innerHTML = icon(saved.sound ? "sound" : "mute");
    b.setAttribute("aria-label", saved.sound ? "Tắt âm thanh" : "Bật âm thanh");
    b.setAttribute("aria-pressed", String(saved.sound));
    b.title = saved.sound ? "Tắt âm thanh" : "Bật âm thanh";
  });
}
all(".sound").forEach(
  (b) =>
    (b.onclick = () => {
      saved.sound = !saved.sound;
      paintSound();
      persist();
      drive?.setSound(saved.sound);
      if (!drive)
        toast(
          saved.sound ? "Âm thanh sẽ phát khi cầm lái." : "Đã tắt âm thanh.",
        );
    }),
);
function guideLabel(on) {
  $("#cruise").classList.toggle("on", on);
  $("#cruise").setAttribute("aria-pressed", String(on));
  $("#cruise span").textContent = on ? "Đang trợ lái" : "Trợ lái";
}
function hud(v) {
  fieldDesk?.progress(v);
  $("#speed").textContent = v.speed;
  $(".meter span").style.width = v.ratio * 100 + "%";
  $("#bearing b").textContent = String(v.heading).padStart(3, "0") + "°";
  $("#drive-state").textContent =
    v.mode === "plane"
      ? Math.round(v.altitude).toLocaleString("vi-VN") + " m MSL"
      : modes[v.mode];
  $("#checkpoint").textContent = "Mốc " + v.gate + "/" + v.gates;
  $("#remaining").textContent = dist(v.distance);
}
async function launch(p, keepDay = false, keepField = false) {
  const token = ++launchToken;
  if (!keepDay) dayRun = null;
  if (!keepField) fieldDesk?.reset();
  drive?.dispose();
  drive = null;
  dialogAfter = null;
  closeModal();
  currentPlace = p;
  $("#game").hidden = false;
  document.body.classList.add("playing");
  $("#loading").hidden = false;
  $("#loading").innerHTML =
    '<div class="spinner"></div><p>Đang mở buồng lái…</p>';
  $("#game-title").textContent = p.name;
  $("#game-subtitle").textContent =
    p.country + " · " + vehicleNames[scenes[p.id].vehicle];
  $("#instrument-icon").innerHTML = icon(scenes[p.id].vehicle);
  all(".alt-btn").forEach((b) => (b.hidden = scenes[p.id].vehicle !== "plane"));
  $("#game-notice").textContent = "";
  guideLabel(false);
  try {
    const { startDrive } = await import("./drive.js");
    if (token !== launchToken) return;
    const game = await startDrive({
      container: $("#viewport"),
      scene: scenes[p.id],
      sound: saved.sound,
      light: saved.light === "golden" ? "golden" : "day",
      callbacks: { hud, guide: guideLabel, notice, finish: finished },
    });
    if (token !== launchToken) {
      game.dispose();
      return;
    }
    drive = game;
    $("#loading").hidden = true;
    notice(
      matchMedia("(pointer:coarse)").matches
        ? "Dùng các nút dưới màn hình để cầm lái. Kéo để ngắm cảnh."
        : "W/S tăng tốc, phanh · A/D đánh lái · Kéo chuột để ngắm cảnh",
    );
    $("#pause").focus({ preventScroll: true });
  } catch (e) {
    if (token !== launchToken) return;
    $("#loading").innerHTML =
      "<p>" +
      safe(e.message) +
      '</p><button id="retry" class="primary">Thử lại</button><button id="fail-exit" class="outline">Về điểm khởi hành</button>';
    $("#retry").onclick = () => launch(p, !!dayRun, keepField);
    $("#fail-exit").onclick = leave;
  }
}
function leave() {
  ++launchToken;
  fieldDesk?.reset();
  drive?.dispose();
  drive = null;
  dayRun = null;
  dialogAfter = null;
  closeModal();
  $("#game").hidden = true;
  $("#viewport").replaceChildren();
  document.body.classList.remove("playing");
  if (currentPage === "passport") passport();
}
function pauseMenu() {
  if (!drive) return;
  drive.pause(true);
  modal(
    '<div class="modal-content"><span class="eyebrow">' +
      safe(currentPlace.country.toUpperCase()) +
      "</span><h2>Tạm dừng hành trình</h2><p>" +
      safe(currentPlace.name) +
      '</p><button class="primary" id="resume">' +
      icon("play") +
      'Tiếp tục cầm lái</button><div class="control-row"><button class="text-btn" id="recover">' +
      icon("route") +
      'Trở lại lộ trình</button><button class="text-btn" id="quit">' +
      icon("exit") +
      "Rời buồng lái</button></div></div>",
    () => drive?.pause(false),
  );
  $("#resume").onclick = closeModal;
  $("#quit").onclick = leave;
  $("#recover").onclick = () => {
    drive.resetToRoute();
    closeModal();
  };
}
function controls() {
  drive?.pause(true);
  modal(
    '<div class="modal-content"><span class="eyebrow">BUỒNG LÁI</span><h2>Cách điều khiển</h2>' +
      [
        ["Tăng tốc / phanh", "W / S"],
        ["Rẽ trái / phải", "A / D"],
        ["Thay đổi độ cao khi bay", "R / F"],
        ["Nhìn quanh", "Kéo màn hình"],
        ["Thu gần / lùi xa ở góc ngoài", "Cuộn chuột / chụm hai ngón"],
        ["Góc sau / buồng lái / camera gắn ngoài", "C"],
        ["Chụp bưu thiếp", "P"],
        ["Tạm dừng", "Esc"],
      ]
        .map(
          ([a, b]) =>
            '<div class="control-row"><span>' +
            a +
            "</span><kbd>" +
            b +
            "</kbd></div>",
        )
        .join("") +
      "<p>Đi qua các mốc trên tuyến để nhận dấu hộ chiếu. Bật trợ lái khi muốn rảnh tay ngắm cảnh, hoặc mở thực đơn tạm dừng để trở lại lộ trình.</p></div>",
    () => drive?.pause(false),
  );
}
function postcard(card, resume) {
  modal(
    '<img class="modal-img postcard-image" src="' +
      safe(card.image) +
      '" alt="Bưu thiếp vừa chụp"><div class="modal-content"><span class="eyebrow">BƯU THIẾP</span><h2>' +
      safe(getPlace(card.id)?.name) +
      '</h2><div class="modal-actions"><a class="primary" download="atlas-' +
      safe(card.id) +
      '.jpg" href="' +
      safe(card.image) +
      '">Tải ảnh</a><button id="post-back" class="outline">Đóng</button></div></div>',
    resume ? () => drive?.pause(false) : null,
  );
  $("#post-back").onclick = closeModal;
}
function snap() {
  if (!drive) return;
  drive.pause(true);
  const card = {
    id: currentPlace.id,
    image: drive.photo(),
    date: new Date().toISOString(),
  };
  saved.photos.unshift(card);
  saved.photos = saved.photos.slice(0, 8);
  persist();
  postcard(card, true);
}
function finished(distance, seconds) {
  const p = currentPlace;
  saved.stamps[p.id] = {
    date: new Date().toISOString(),
    distance: Math.round(distance),
  };
  if (dayRun && dayRun.i === 2) saved.tours[dayRun.date] = true;
  persist();
  drive?.pause(true);
  if (fieldDesk?.atFinish()) return;
  const next = dayRun?.stops[dayRun.i + 1];
  modal(
    '<img class="modal-img" src="' +
      safe(p.image) +
      '" alt="' +
      safe(p.name) +
      '"><div class="modal-content"><span class="eyebrow">' +
      (dayRun && !next
        ? "HOÀN THÀNH HÀNH TRÌNH NGÀY"
        : "ĐÃ NHẬN DẤU HỘ CHIẾU") +
      "</span><h2>" +
      safe(p.name) +
      "</h2><p>" +
      safe(p.fact) +
      '</p><div class="control-row"><span>Quãng đường đã lái</span><b>' +
      dist(distance) +
      '</b></div><div class="control-row"><span>Thời gian cầm lái</span><b>' +
      Math.floor(seconds / 60) +
      "′ " +
      String(Math.floor(seconds % 60)).padStart(2, "0") +
      '″</b></div><button class="primary" id="after-finish">' +
      (next ? "Chặng tiếp · " + safe(next.name) : "Mở hộ chiếu") +
      "</button></div>",
    () => {
      leave();
      navigate("passport");
    },
  );
  $("#after-finish").onclick = () => {
    dialogAfter = null;
    if (next) {
      dayRun.i++;
      launch(next, true);
    } else {
      leave();
      navigate("passport");
    }
  };
}
async function daily() {
  const tag = Symbol();
  modal(
    '<div class="modal-content"><span class="eyebrow">TAPEOUT · X LAYER</span><h2>Hành trình hôm nay</h2><p>Đang đọc mạch FabX số 24…</p></div>',
  );
  $("#dialog")._request = tag;
  const tour = await getDailyTour(places);
  if (!$("#dialog").open || $("#dialog")._request !== tag) return;
  const pf = tour.proof;
  modal(
    '<div class="modal-content"><span class="eyebrow">TAPEOUT · ' +
      tour.date +
      " UTC</span><h2>Hành trình hôm nay</h2>" +
      tour.stops
        .map(
          (p, i) =>
            '<div class="daily-row"><img src="' +
            safe(p.image) +
            '" alt=""><span><b>' +
            safe(p.name) +
            "</b><small>" +
            safe(p.country) +
            "</small></span><small>0" +
            (i + 1) +
            "</small></div>",
        )
        .join("") +
      '<p class="links">' +
      (pf.mode === "live"
        ? "Đã đọc trực tiếp trên X Layer"
        : "Đang dùng bản lưu mạch đã xác minh") +
      ' · <a href="' +
      safe(pf.explorerUrl) +
      '" target="_blank" rel="noopener">FabX #24</a> · <a href="' +
      safe(pf.blockUrl) +
      '" target="_blank" rel="noopener">Khối ' +
      pf.block +
      '</a></p><button class="primary" id="tour-start">' +
      icon("play") +
      "Cầm lái chặng đầu</button></div>",
  );
  $("#tour-start").onclick = () => {
    dayRun = { ...tour, i: 0 };
    launch(tour.stops[0], true);
  };
}
$("#open-daily").onclick = daily;
$("#help").onclick = controls;
$("#game-help").onclick = controls;
$("#pause").onclick = pauseMenu;
$("#exit-game").onclick = pauseMenu;
$("#snap").onclick = snap;
$("#view-mode").onclick = () => {
  if (drive) notice(drive.view());
};
$("#cruise").onclick = () => {
  if (drive) {
    drive.guide(!drive.guided);
    notice(
      drive.guided
        ? "Trợ lái đang theo tuyến. Kéo màn hình để ngắm cảnh."
        : "Bạn đã tiếp quản tay lái.",
    );
  }
};
all("[data-key]").forEach((b) => {
  const up = () => drive?.input(b.dataset.key, false);
  b.onpointerdown = (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    drive?.input(b.dataset.key, true);
  };
  b.onpointerup = up;
  b.onpointercancel = up;
  b.onlostpointercapture = up;
});
window.addEventListener("keydown", (e) => {
  if (!drive || $("#dialog").open || $(".photo-experience") || e.repeat) return;
  if (e.code === "Escape") {
    e.preventDefault();
    pauseMenu();
  }
  if (e.code === "KeyC") $("#view-mode").click();
  if (e.code === "KeyP") snap();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && drive && !$("#dialog").open) pauseMenu();
});
$("#slide-prev").onclick = () => showSlide(slide - 1);
$("#slide-next").onclick = () => showSlide(slide + 1);
$("#route-preview").onclick = () => detail(getPlace(slides[slide]));
$("#depart").onclick = () => launch(getPlace(slides[slide]));
decorate();
$("#departure-light").value = saved.light === "golden" ? "golden" : "day";
paintSound();
try {
  [places, scenes, panos, photoRoutes] = await Promise.all(
    [
      "data/places.json",
      "assets/terrain/scenes.json",
      "data/panoramas.json",
      "data/roadview.json",
    ].map((url) =>
      fetch(url).then((r) => {
        if (!r.ok) {
          if (url.endsWith("panoramas.json")) return [];
          if (url.endsWith("roadview.json")) return {};
          throw Error();
        }
        return r.json();
      }),
    ),
  );
  showSlide(0);
  fleet();
  photoAtlas();
  $("#total-places").textContent = places.length + " điểm đến";
  page(location.hash.slice(1), false);
  const query = new URLSearchParams(location.search);
  fieldDesk = createFieldDesk({
    places,
    scenes,
    modes,
    safe,
    modal,
    toast,
    launch: (p) => launch(p, false, true),
    leave,
    lightChoice,
    pause: (value) => drive?.pause(value),
  });
  $("#open-field").onclick = () => fieldDesk.teacher();
  if (fieldDesk.openReportHash()) {
    /* the report owns the dialog */
  } else if (query.has("field"))
    fieldDesk.brief(query.get("field"), query.get("group"));
  else if (query.has("classroom") && query.has("ledger"))
    fieldDesk.ledger(query.get("ledger"));
  else if (query.has("classroom")) fieldDesk.teacher();
  else if (query.get("tour") === "daily") daily();
  else if (getPlace(query.get("place"))) detail(getPlace(query.get("place")));
} catch {
  modal(
    '<div class="modal-content"><h2>Không tải được bản đồ</h2><p>Mở trò chơi bằng máy chủ HTTP rồi tải lại trang.</p><button class="primary" id="reload">Tải lại</button></div>',
  );
  $("#reload").onclick = () => location.reload();
}
