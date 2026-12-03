import { bindDrivePad, driveHelp } from "./drive-controls.js";
import {cueDistance,cueLabel} from "./route-guide.js";
import { icon, decorate } from "./icons.js";
import { drawRoute, routeMeters } from "./maps.js";
import {landmarkTargets,sightText,vehicleMarker} from "./landmarks.js";
import { getDailyTour, validTourDate, tourReceipt, courseRecord } from "./tapeout.js";
import { receiptUrl } from "./course-receipt-link.js";
import { wireCopy } from "./copy-link.js";
import { createPlanner } from "./planner.js";
import { en, tr, localize, continentName, syncLanguageLink } from "./explorer-language.js";
import {atlasResultsUrl,indexDestinations,nearbyDestinations,readAtlasFilters,regionKeys,searchDestinations} from "./destination-search.js";
import {compassDirection,kmText,legText} from "./itinerary-overview.js";
import { passportLog } from "./passport-log.js";
import {quarterPercent,waypointPrefix,readRide,rideHref} from "./route-waypoints.js";
import {passportImportKey} from "./challenge-week.js";
import { draftPrefix } from "./challenge-draft.js";
import { scorecardPrefix } from "./match-journal.js";
import { createCameraAlbum } from "./camera-album.js";
import { checkpointPrefix, voyageCheckpointPrefix, createDriveJournal, sceneSignature, tripCheckpoint } from "./drive-journal.js";
import {capturePhotoView,photoViewUrl,readPhotoView} from "./photo-view.js";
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
const safe = (s) => escapeHTML(s);
const modes = { car: tr("Ô tô","Car"), boat: tr("Tàu thủy","Boat"), plane: tr("Máy bay","Plane") },
  vehicleNames = {
    car: "Ferrari 458 Italia",
    boat: tr("Ca nô Bowrider","Bowrider"),
    plane: "Cessna 172P",
  },
  region = {
    "ha-long-bay": tr("Hạ Long, Việt Nam","Hạ Long, Vietnam"),
    "sella-pass": tr("Dolomites, Ý","Dolomites, Italy"),
    "grand-canyon": tr("Arizona, Hoa Kỳ","Arizona, United States"),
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
  atlasRegion = "",
  atlasOrigin = null,
  destinationIndex = [],
  catalogMap,
  worldReady = false,
  currentPage = "home",
  currentPlace,
  drive,
  mapMode = false,
  driveController,
  switchController,
  photoController,
  photoData,
  planner,
  planRun = null,
  launchFocus,
  launchToken = 0,
  noticeTimer,
  toastTimer,
  dayRun = null,
  dialogAfter = null;
let fieldDesk,fieldRequest,coreReady=false;
let voyages, sourcePlaces, passportDesk, cameraAlbum, detachSurvey, refreshRide, voyageCatalog=[];
let voyageRequest,passportRequest,photoIndex,panoIndex;
let tripRun;
const driveStorage=(()=>{try{return window.localStorage}catch{return null}})();
const driveJournal=createDriveJournal(driveStorage);
const voyageJournal=createDriveJournal(driveStorage,voyageCheckpointPrefix);
const usingOfflinePack = () =>
  document.documentElement.hasAttribute("data-offline") ||
  (!navigator.onLine && !!navigator.serviceWorker?.controller);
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
function mergeProfile(raw,changedSetting) {
  let other;
  try { other=JSON.parse(raw); } catch { return; }
  if (!other || typeof other!=="object") return;
  for(const key of ["engine","sound","light"]) {
    if(key!==changedSetting && Object.hasOwn(other,key)) saved[key]=other[key];
  }
  for(const [id,s] of Object.entries(other.stamps||{})) {
    if(s?.date && (!saved.stamps[id] || saved.stamps[id].date<s.date)) saved.stamps[id]=s;
  }
  saved.tours={...other.tours,...saved.tours};
  if(Array.isArray(other.photos))saved.photos=other.photos;
}
function persist(changedSetting) {
  try {
    mergeProfile(localStorage.getItem("atlas-road-v1"),changedSetting);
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
  localize($("#game-notice"));
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($("#game-notice").textContent = ""), 4800);
}
function dist(m) {
  return m >= 1000
    ? (m / 1000).toLocaleString(en ? "en-GB" : "vi-VN", { maximumFractionDigits: 1 }) + " km"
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
const selectedSights=new Map();
function modal(html, after = null) {
  refreshRide=null;
  for (const release of padReleases) release();
  const d = $("#dialog");
  detachSurvey?.();detachSurvey=null;
  d._request = null;
  $("#dialog-body").innerHTML = html;
  localize($("#dialog-body"));
  d.setAttribute(
    "aria-label",
    $("#dialog-body h2")?.textContent || "Chi tiết hành trình",
  );
  d.scrollTop = 0;
  dialogAfter = after;
  if (!d.open) d.showModal();
  $(".dialog-close").focus({ preventScroll: true });
}
function closeModal() {
  if ($("#dialog").open) $("#dialog").close();
}
$("#dialog").addEventListener("close", () => {
  if ($("#dialog").open) return;
  refreshRide=null;
  detachSurvey?.();detachSurvey=null;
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
  syncLanguageLink();
  const offline = which === "offline";
  const album = which === "album";
  const transfer = which === "journal-transfer";
  const routePoints = which === "saved-points";
  const browseVoyages = which === "voyages";
  const library = which === "library";
  if(library)which="atlas";
  if (offline || album || transfer || routePoints) which = "passport";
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
    { home: tr("Khởi hành","Departure"), atlas: tr("Bản đồ thế giới","World atlas"), passport: tr("Hộ chiếu","Passport") }[
      which
    ];
  if (which === "atlas") {
    renderAtlas();
    if (!worldReady) {
      worldReady = true;
      import("./catalog-map.js").then(({mountCatalogMap})=>
        mountCatalogMap($("#world-map"),$("#atlas-map-extent"),places,detail,en))
        .then(map => {
          catalogMap=map;
          $("#world-map").hidden = false;
          map.setResults(foundIds,atlasOrigin?.id);
        })
        .catch(() => {
          worldReady = false;
          $("#world-map").hidden = true;
        });
    }
  }
  if (which === "passport") passport();
  if(library)planner?.shelf();
  if (offline) {
    $("#offline-atlas").focus({ preventScroll: true });
    $("#offline-atlas").scrollIntoView({ block: "center" });
  } else if(routePoints && $("#saved-points")) {
    const section=$("#saved-points");section.focus({preventScroll:true});section.scrollIntoView({block:"start"});
  } else if(transfer && $("#journal-transfer")) {
    const section=$("#journal-transfer");section.open=true;
    section.querySelector("summary").focus({preventScroll:true});section.scrollIntoView({block:"start"});
  } else if(album) {
    $("#camera-album").focus({preventScroll:true});$("#camera-album").scrollIntoView({block:"start"});
  } else if (browseVoyages) $("#voyages").scrollIntoView({ block: "start" });
  else if (scroll) window.scrollTo(0, 0);
}
function navigate(which) {
  if (which === "atlas") {
    const url=atlasResultsUrl(location.href,atlasFiltersState(),en?"en":"vi");
    if (url.href!==location.href) history.pushState(null,"",url);
    page(which);
  } else if (location.search) {
    history.pushState(null, "", new URL("./" + (en ? "?lang=en" : "?lang=vi") + "#" + which, location.href));
    page(which);
  } else if (location.hash === "#" + which) page(which);
  else location.hash = which;
}
function openURL(scroll = true) {
  photoController?.abort();
  if($("#ride-invite")||$("#ride-opening"))dialogAfter=null;
  if (drive || !$("#game").hidden) leave();
  closeModal();
  if (/^#(?:decision|report)=/.test(location.hash)) {openField(desk=>desk.openReportHash());return;}
  if (location.hash==="#atlas") {
    const filters=readAtlasFilters(new URL(location.href));
    atlasRegion=filters.region;
    atlasOrigin=getPlace(filters.near)??null;
    $("#place-search").value=filters.text;
    $("#atlas-vehicle").value=filters.vehicle;
  }
  page(location.hash.slice(1), scroll);
  if (location.hash) return;
  const query = new URLSearchParams(location.search);
  if(query.has("ride")){
    const p=query.getAll("place").length===1?getPlace(query.get("place")):null;
    openRideInvitation(p,readRide(query));
  }
  else if (query.has("view")) {
    const p=query.getAll("place").length===1?getPlace(query.get("place")):null;
    openPhotoLocation(p,query.getAll("view").length===1?query.get("view"):null);
  }
  else if (query.has("voyage")) openVoyage(query.get("voyage"));
  else if (query.has("field"))
    openField(desk=>desk.brief(query.get("field"), query.get("group")));
  else if (query.get("classroom") === "sample") openField(desk=>desk.sample());
  else if (query.has("classroom") && query.has("pilot"))
    openField(desk=>desk.openPilotGroup(query.get("pilot")));
  else if (query.has("classroom") && query.has("ledger"))
    openField(desk=>desk.ledger(query.get("ledger")));
  else if (query.has("classroom")) openField(desk=>desk.teacher(getPlace(query.get("place"))?.id));
  else if (query.has("trip")) planner.open(query.get("trip"), query.get("story"),query.get("leg"));
  else if (query.has("tour")) daily(query.get("tour"), query.get("receipt"));
  else if (getPlace(query.get("place"))) detail(getPlace(query.get("place")),query);
}
window.addEventListener("popstate", () => {
  if (coreReady) openURL();
});
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-plan-open]")) planner?.open();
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
  const hero=$("#hero-img");
  hero.srcset="assets/place-cards/"+p.id+".webp 480w, assets/hero/"+p.id+"-800.webp 800w, "+
    (p.id==="ha-long-bay"?"assets/hero/ha-long-bay-1200.webp 1200w, ":"")+p.image+" "+(p.id==="ha-long-bay"?1920:1280)+"w";
  hero.src = p.image;
  $("#hero-img").alt = p.name + " · " + p.country;
  $("#hero-loc").textContent =
    p.country.toLocaleUpperCase("vi") +
    "  /  " +
    continentName(p.continent).toUpperCase();
  $("#hero-title").textContent = p.name;
  $("#hero-desc").textContent = en ? {
    "ha-long-bay": "Take a boat between limestone towers in the Gulf of Tonkin.",
    "sella-pass": "Steer through hairpin bends beneath the cliffs of the Dolomites.",
    "grand-canyon": "Follow the Colorado River through the red rock of the Grand Canyon.",
  }[p.id] : descriptions[p.id];
  $("#hero-coords").textContent = coords(p);
  $("#route-km").textContent = dist(routeMeters(s));
  $("#slide-index").textContent = "0" + (slide + 1);
  $(".pager-track b").style.width = ((slide + 1) / 3) * 100 + "%";
  drawDeparturePreview();
}
function drawDeparturePreview() {
  const canvas=$("#preview-map"), scene=scenes[slides[slide]];
  if(scene && canvas.clientWidth && canvas.clientHeight)drawRoute(canvas,scene);
}
function fleet() {
  const cont = $("#fleet-cards");
  cont.innerHTML = ["car", "boat", "plane"]
    .map(
      (m) =>
        '<button class="fleet-card" data-mode="' +
        m +
        '"><img loading="lazy" src="assets/fleet/ingame-' +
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
function detail(p, routeQuery=null, routeEngine=null) {
  const spec = scenes[p.id];
  const parked=driveJournal.read(p.id,spec);
  modal(
    '<img class="modal-img" src="' +
      safe(p.image) +
      '" alt="' +
      safe(p.name) +
      '"><div class="modal-content"><span class="eyebrow">' +
      safe(p.country.toUpperCase()) +
      " · " +
      safe(continentName(p.continent).toUpperCase()) +
      "</span><h2>" +
      safe(p.name) +
      "</h2><p>" +
      safe(p.fact) +
      '</p><div class="control-row"><span>Phương tiện</span><b>' +
      vehicleNames[spec.vehicle] +
      '</b></div><div class="control-row"><span>Chiều dài lộ trình</span><b>' +
      dist(routeMeters(spec)) +
      "</b></div>" +
      '<canvas class="detail-route" width="720" height="210" aria-label="' + tr("Sơ đồ tuyến ", "Route map for ") +
      safe(p.name) +
      '"></canvas>' +
      lightChoice("free",routeEngine ?? parked?.state.preferredEngine ?? parked?.state.engine) +
      '<p class="links"><a href="credits.html#' +
      p.id +
      '" target="_blank" rel="noopener">Ảnh và nguồn địa danh</a> · <a href="data-credits.html#' +
      p.id +
      '" target="_blank" rel="noopener">Dữ liệu địa hình</a></p><button class="primary" id="detail-go">' +
      icon("play") +
      "Cầm lái</button></div>",
  );
  const engineChoice=$("#dialog [data-engine]");
  $("#detail-go").onclick = () => launch(p,{engine:engineChoice.value});
  if (parked) {
    const fresh=$("#detail-go"),resume=document.createElement("button");
    fresh.className="outline";
    fresh.textContent=tr("Đi lại từ đầu","Start from the beginning");
    resume.id="detail-resume";resume.className="primary";
    resume.textContent=tr("Đi tiếp từ ","Resume at ")+progressText(parked.state);
    resume.onclick=()=>resumeTrip(p,engineChoice.disabled?undefined:engineChoice.value);
    fresh.before(resume);
  }
  const routeMap=$(".detail-route");
  drawRoute(routeMap, spec);
  const lightSelect=$("#dialog [data-light]");
  const departureAt=percent=>({place:p.id,percent,signature:sceneSignature(spec),engine:engineChoice.value,
    light:lightSelect.value});
  import("./route-book.js").then(({attachRouteBook,surveyParam})=>{
    if(routeMap.isConnected && $("#dialog").open)
      detachSurvey=attachRouteBook({map:routeMap,scene:spec,place:p,en,initial:routeQuery ? surveyParam(routeQuery) : null,
        sightIndex:selectedSights.get(p.id),selectSight:index=>selectedSights.set(p.id,index),
        book:passportLog.waypoints,changed:()=>{if(currentPage==="passport")passport();},
        showSavedPoints:()=>{closeModal();navigate("saved-points");},
        invitationHref:percent=>rideHref(departureAt(percent),en).href,
        previewInvitation:percent=>{
          const invite=departureAt(percent);
          openRideInvitation(p,invite,()=>detail(p,new URLSearchParams({at:String(percent)}),invite.engine));
        },
        visit:percent=>launch(p,{kind:"viewpoint",engine:engineChoice.value,viewpoint:{percent}})});
  }).catch(()=>{if(routeMap.isConnected && $("#dialog").open)toast(tr("Chưa tải được khảo sát tuyến.","The route survey could not load."));});
  addExperiences(p);
  const group = $("#detail-go").parentElement;
  const save = document.createElement("button");
  save.className = "outline";
  function update() {
    save.textContent = planner.has(p.id)
      ? tr("Bỏ khỏi lịch trình","Remove from itinerary")
      : tr("Thêm vào lịch trình","Add to itinerary");
  }
  save.onclick = () => {
    planner.toggle(p.id);
    update();
  };
  update();
  group.append(save);
  if(planner.hasOtherTrips()){
    const picker=document.createElement("button");picker.type="button";picker.id="detail-trip-picker";picker.className="text-btn";
    picker.textContent=tr("Thêm vào lịch trình khác","Add to another trip");
    picker.onclick=()=>planner.placePicker(p,()=>{detail(p,routeQuery);$("#detail-trip-picker")?.focus()});
    group.append(picker);
  }
  const wish=document.createElement("button");wish.className="outline";wish.id="detail-wish";
  wish.dataset.wishPlace=p.id;
  wish.onclick=()=>{const stored=passportLog.setWish(p.id,!passportLog.wanted(p.id));paintWish(wish);if(currentPage==="passport")passport();if(!stored)toast(tr("Đã lưu cho lần mở này.","Saved for this visit."));};
  paintWish(wish);group.append(wish);
  const itinerary = document.createElement("button");
  itinerary.className = "text-btn";
  itinerary.textContent = tr("Mở lịch trình của tôi","Open my itinerary");
  itinerary.onclick = () => planner.open();
  group.after(itinerary);
  itinerary.after(nearbyLink(p));
}
function paintWish(button) {
  const wanted=passportLog.wanted(button.dataset.wishPlace);
  button.textContent=wanted?tr("Đã lưu vào nơi muốn đến","Saved to wishlist"):tr("Lưu để đi sau","Save for later");
  button.setAttribute("aria-pressed",String(wanted));
}
function preferredEngine(kind) {
  if (saved.engine === "map" || saved.engine === "3d") return saved.engine;
  return ["field","voyage"].includes(kind) && matchMedia("(max-width: 700px)").matches ? "map" : "3d";
}
function lightChoice(kind = "free", tripEngine) {
  const offline = usingOfflinePack();
  const mapped = (tripEngine ?? preferredEngine(kind)) === "map" || offline;
  return (
    '<div class="departure-options" data-kind="' + kind + '"'+(tripEngine?' data-trip-engine="'+tripEngine+'"':'')+'><label class="light-bar">Chế độ hành trình<select data-engine' +
    (offline ? " disabled" : "") +
    '><option value="3d">Buồng lái 3D</option><option value="map"' +
    (mapped ? " selected" : "") +
    ">Bản đồ vệ tinh 2D</option></select></label>" +
    '<label class="light-bar"' +
    (mapped ? " hidden" : "") +
    '>Ánh sáng khởi hành<select data-light><option value="day">Ban ngày</option><option value="golden"' +
    (saved.light === "golden" ? " selected" : "") +
    ">Hoàng hôn</option></select></label></div>"
  );
}
function syncEngine() {
  const offline = usingOfflinePack();
  const mapped = el => {
    const group=el.closest("[data-kind]")?.dataset;
    return offline || (group?.tripEngine ?? preferredEngine(group?.kind)) === "map";
  };
  all("[data-engine]").forEach((el) => {
    el.value = mapped(el) ? "map" : "3d";
    el.disabled = offline;
  });
  all("[data-light]").forEach((el) => {
    el.closest(".light-bar").hidden = mapped(el);
  });
}
document.addEventListener("change", (event) => {
  if (event.target.matches("[data-engine]")) {
    const group=event.target.closest("[data-trip-engine]");
    if(group)group.dataset.tripEngine=event.target.value;
    saved.engine = event.target.value;
    syncEngine();
    persist("engine");
    return;
  }
  if (!event.target.matches("[data-light]")) return;
  saved.light = event.target.value === "golden" ? "golden" : "day";
  all("[data-light]").forEach((s) => {
    s.value = saved.light;
  });
  persist("light");
});
function tile(p,leg=null) {
  return (
    '<button class="place-card" data-place="' +
    p.id +
    '"><img loading="lazy" src="' +
    "assets/place-cards/" +
    safe(p.id) +
    ".webp" +
    '" alt=""><span class="card-text"><span><b>' +
    safe(p.name) +
    "</b><small>" +
    safe(p.country) +
    " · " +
    modes[scenes[p.id].vehicle] +
    "</small>"+(leg?'<small class="from-origin" title="'+safe(legText(leg,en))+'">'+safe(nearbyDistance(leg))+"</small>":"")+
    "</span></span></button>"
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
  const end=document.createComment("end of photo controls");group.append(end);
  function add(label, fn) {
    const b = document.createElement("button");
    b.className = "outline";
    b.textContent = label;
    b.onclick = fn;
    group.insertBefore(b,end);
  }
  if (usingOfflinePack()) {
    add("Ngắm ảnh thực địa", () => lookout(p));
    return;
  }
  photoIndex.then(()=>{if(group.isConnected && photoRoutes[p.id])add(tr("Lái qua ảnh thực địa","Follow the street photography"), () => photoRoad(p.id));});
  if (p.id === "ha-long-bay") add(tr("Xem hải trình từ boong tàu","Watch from the boat deck"), cruiseFilm);
  panoIndex.then(()=>{if(group.isConnected && panos.some(v=>v.placeId===p.id))
    add(tr("Ngắm ảnh toàn cảnh 360°","Open the 360° panorama"), () => lookout(p));});
}
async function photoRoad(id) {
  const p = getPlace(id);
  if (!photoRoutes[id] || !p) return;
  await openPhotos(async () => {
    photoData ??= readJSON("data/roadview.json").catch((err) => {
      photoData = null;
      throw err;
    });
    const track = (await photoData)[id];
    return {
      title: track.title,
      subtitle: "Ảnh đường phố · " + (p?.country || ""),
      images: track.frames,
      projection: track.projection,
      distance: track.distanceMeters,
      credit: "roadview-credits.html#" + id,
      onArrival: () => {
        if (p) {
          saved.stamps[id] = {
            date: new Date().toISOString(),
            distance: Math.round(track.distanceMeters),
          };
          passportLog.stamp(id,saved.stamps[id]);
          persist();
          if (currentPage === "passport") passport();
        }
      },
    };
  });
}
async function openPhotos(options) {
  photoController?.abort();
  const controller = new AbortController();
  photoController = controller;
  const owner = drive;
  owner?.pause(true);
  modal(
    '<div class="modal-content"><h2>Đang mở ảnh thực địa…</h2></div>',
    () => {
      controller.abort();
      if (owner === drive) owner?.pause(false);
    },
  );
  try {
    const [settings, { openPhotoExperience }] = await Promise.all([
      options(),
      import("./photo-drive.js"),
    ]);
    if (controller.signal.aborted || !$("#dialog").open) return;
    dialogAfter = null;
    closeModal();
    await openPhotoExperience({
      ...settings,
      signal: controller.signal,
      onExit: () => {
        if (owner === drive && !document.hidden) owner?.pause(false);
      },
    });
  } catch {
    if (controller.signal.aborted) return;
    modal(
      '<div class="modal-content"><h2>Chưa mở được ảnh thực địa</h2><p>Kiểm tra kết nối rồi thử lại.</p><button class="primary" id="retry-photos">Thử lại</button></div>',
      () => {
        if (owner === drive) owner?.pause(false);
      },
    );
    $("#retry-photos").onclick = () => openPhotos(options);
  }
}
function photoAtlas() {
  const keys = Object.keys(photoRoutes);
  if (!keys.length) return;
  const section = document.createElement("section");
  section.className = "photo-dispatch section-pad";
  section.innerHTML =
    '<div class="section-heading"><div><span class="eyebrow"><i></i>ẢNH ĐƯỜNG PHỐ</span><h2>Lái qua ảnh thực địa</h2></div></div><div class="photo-route-cards"></div>';
  $(".fleet").after(section);
  for (const id of keys) {
    const s = photoRoutes[id],
      p = getPlace(id),
      b = document.createElement("button");
    b.className = "place-card";
    b.innerHTML =
      '<img loading="lazy" src="' +
      safe(s.cover) +
      '" alt=""><span class="card-text"><span><b>' +
      safe(en ? (id === "sella-pass" ? "Sella Pass road" : "Niagara riverside") : s.title) +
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
  localize(section);
}
async function lookout(p) {
  drive?.pause(true);
  const pano = panos.find((v) => v.placeId === p.id);
  if (p.id === "ha-long-bay" && !usingOfflinePack()) {
    cruiseFilm();
    return;
  }
  if (pano && !usingOfflinePack()) {
    await openPhotos(() => ({
      title: p.name,
      subtitle: "Ảnh toàn cảnh thực địa · " + p.country,
      images: [pano],
      projection: "equirectangular",
      credit: "credits.html#pano-" + p.id,
    }));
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
function atlasFilters() {
  const continents = ["Tất cả", ...new Set(places.map(p=>p.continent))];
  $("#atlas-filters").innerHTML = continents.map(label =>
    '<button data-region="'+(regionKeys[label] || "")+'">'+safe(continentName(label))+"</button>").join("");
  $("#share-atlas-results").textContent=tr("Chép liên kết kết quả","Copy results link");
  $("#reset-filters").textContent=tr("Xóa bộ lọc","Clear filters");
  $("#atlas-share-url").setAttribute("aria-label",tr("Liên kết kết quả tìm kiếm","Search results link"));
  $("#world-map").setAttribute("aria-label",tr("Bản đồ chọn điểm đến","Destination map"));
}
function atlasFiltersState() {
  return {text:$("#place-search").value,region:atlasRegion,vehicle:$("#atlas-vehicle").value,near:atlasOrigin?.id};
}
let foundIds = new Set();
function renderAtlas() {
  const {text,region,vehicle}=atlasFiltersState();
  const matches=searchDestinations(destinationIndex,text,region,vehicle);
  const legs=atlasOrigin?nearbyDestinations(atlasOrigin,matches):null;
  const found=legs?legs.map(leg=>leg.to):matches;
  $("#atlas-origin").hidden=!atlasOrigin;
  if(atlasOrigin){
    $("#origin-title").textContent=tr("Khám phá từ ","Explore from ")+atlasOrigin.name;
    $("#origin-help").textContent=tr("Các điểm đến được xếp theo khoảng cách đường chim bay. Vòng tròn kép đánh dấu điểm xuất phát.",
      "Destinations are ordered by great-circle distance. The double ring marks your starting point.");
    $("#clear-origin").textContent=tr("Bỏ điểm xuất phát","Clear starting point");
  }
  const key=$("#nearby-key");
  key.hidden=!legs?.length;key.replaceChildren();
  if(legs?.length){
    key.setAttribute("aria-label",tr("Các điểm gần nhất","Closest destinations"));
    legs.slice(0,3).forEach(({to,km},i)=>{
      const item=document.createElement("li"),button=document.createElement("button");
      button.type="button";button.textContent=(i+1)+". "+to.name+" · "+kmText(km,en);
      button.onclick=()=>detail(to);item.append(button);key.append(item);
    });
  }
  $("#atlas-count").textContent=en ? found.length+(found.length===1?" destination":" destinations") : found.length+" điểm đến";
  $("#atlas-grid").innerHTML=found.length ? found.map((p,i)=>tile(p,legs?.[i])).join("") :
    '<div class="empty-state"><p>'+tr("Chưa có điểm đến phù hợp. Hãy đổi từ khóa hoặc xóa bộ lọc.",
      "No matching destinations. Try another search or clear the filters.")+"</p></div>";
  foundIds=new Set(found.map(p=>p.id));
  catalogMap?.setResults(foundIds,atlasOrigin?.id);
  for (const button of all("#atlas-filters [data-region]")) {
    const selected=button.dataset.region===region;
    button.classList.toggle("active",selected);
    button.setAttribute("aria-pressed",String(selected));
  }
  const active=!!(text.trim() || region || vehicle || atlasOrigin);
  $("#share-atlas-results").hidden=$("#reset-filters").hidden=!active;
  $("#atlas-share-url").hidden=true;
}
function changeAtlasFilters() {
  renderAtlas();
  const url=atlasResultsUrl(location.href,atlasFiltersState(),en?"en":"vi");
  if (url.href!==location.href) history.replaceState(history.state,"",url);
  syncLanguageLink();
}
$("#atlas-filters").onclick = event => {
  const button=event.target.closest("button[data-region]");
  if (!button) return;
  atlasRegion=button.dataset.region;
  changeAtlasFilters();
};
$("#place-search").oninput=changeAtlasFilters;
$("#place-search").onkeydown=event=>{
  if (event.key!=="Enter" || event.isComposing || !foundIds.size) return;
  event.preventDefault();
  if (foundIds.size===1) detail(getPlace(foundIds.values().next().value));
  else $("#atlas-grid [data-place]").focus();
};
$("#atlas-vehicle").onchange=changeAtlasFilters;
$("#clear-origin").onclick=()=>{
  atlasOrigin=null;
  changeAtlasFilters();
  $("#place-search").focus();
};
$("#reset-filters").onclick=()=>{
  atlasRegion="";atlasOrigin=null;
  $("#place-search").value=$("#atlas-vehicle").value="";
  changeAtlasFilters();
  $("#place-search").focus();
};
$("#share-atlas-results").onclick=async()=>{
  const link=atlasResultsUrl(location.href,atlasFiltersState(),en?"en":"vi").href;
  try {
    await navigator.clipboard.writeText(link);
    toast(tr("Đã chép liên kết kết quả.","Results link copied."));
  } catch {
    if (currentPage!=="atlas" || link!==atlasResultsUrl(location.href,atlasFiltersState(),en?"en":"vi").href) return;
    const field=$("#atlas-share-url");
    field.value=link;field.hidden=false;field.focus();field.select();
    toast(tr("Liên kết đã được chọn để sao chép.","The results link is selected for copying."));
  }
};
placeClicks($("#atlas-grid"));
function passport() {
  if(!passportDesk){
    $("#passport-content").textContent=tr("Đang mở nhật ký hành trình…","Opening the travel journal…");
    if(voyages)loadPassport();else if(!voyageRequest)loadVoyages();
    cameraAlbum?.refresh();return;
  }
  const log=passportLog.capture(places,voyageCatalog,saved);
  const stamps=new Set(log.stamps.map(s=>s.id));
  const visited = places.filter((p) => stamps.has(p.id));
  passportDesk?.render(log);
  const post = $("#passport-content");
  post.innerHTML =
    '<div class="passport-summary"><strong>' +
    visited.length +
    " / " +
    places.length +
    "</strong><div><b>Dấu hành trình</b><p>" +
    new Set(visited.map((p) => p.continent)).size +
    tr(" châu lục đã ghé · "," continents visited · ") +
    log.dailyTours.length +
    tr(" hành trình ngày đã hoàn thành"," daily journeys completed") + "</p></div></div>" +
    (voyages?.journal() || "") +
    (visited.length
      ? '<h2 class="collection-title">Điểm đã đến</h2><div class="place-grid" id="visited">' +
        visited.map(p=>tile(p)).join("") +
        "</div>"
      : '<div class="empty-state"><h2>Dấu đầu tiên của bạn</h2><p class="muted">Lái đến cuối một tuyến để đóng dấu địa danh vào hộ chiếu trên thiết bị này.</p><button class="primary" data-nav="home">' +
        icon("compass") +
        "Chọn hành trình</button></div>");
  localize(post);
  if ($("#visited")) placeClicks($("#visited"));
  cameraAlbum?.refresh();
}
function paintSound() {
  all(".sound").forEach((b) => {
    b.innerHTML = icon(saved.sound ? "sound" : "mute");
    b.setAttribute("aria-label", saved.sound ? tr("Tắt âm thanh","Mute sound") : tr("Bật âm thanh","Enable sound"));
    b.setAttribute("aria-pressed", String(saved.sound));
    b.title = saved.sound ? "Tắt âm thanh" : "Bật âm thanh";
  });
}
all(".sound").forEach(
  (b) =>
    (b.onclick = () => {
      saved.sound = !saved.sound;
      paintSound();
      persist("sound");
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
  $("#cruise span").textContent = on ? tr("Đang trợ lái","Cruise on") : tr("Trợ lái","Cruise");
}
function progressText(state) {
  return Math.min(99,Math.floor(100*state.fraction))+"%";
}
function resumeTrip(place, selectedEngine) {
  const parked=driveJournal.read(place.id,scenes[place.id]);
  if (parked) return launch(place,{engine:selectedEngine ?? parked.state.preferredEngine ?? parked.state.engine,
    checkpoint:parked.state,preferred:selectedEngine});
  renderParkedTrips();
  detail(place);
}
function renderParkedTrips() {
  const panels=all("[data-parked-trips]");
  const entries=places.map(p=>({p,record:driveJournal.read(p.id,scenes[p.id])})).filter(x=>x.record)
    .sort((a,b)=>b.record.updated-a.record.updated || a.p.name.localeCompare(b.p.name));
  function row({p,record}) {
    const state=record.state,mode=(state.preferredEngine ?? state.engine)==="3d" && !usingOfflinePack()
      ? tr("Buồng lái 3D","3D cockpit") : tr("Bản đồ vệ tinh","Satellite map");
    const medium=record.durable?"":" · "+tr("Trong phiên này","This visit only");
    return '<li><button data-resume-place="'+safe(p.id)+'"><img alt="" loading="lazy" src="'+safe(p.image)+'"><span><b>'+
      safe(p.name)+'</b><small>'+safe(mode)+' · '+progressText(state)+medium+'</small></span><i aria-hidden="true">'+icon("play")+'</i></button></li>';
  }
  for(const panel of panels) {
    const expanded=!!panel.querySelector("details[open]");
    panel.hidden=!entries.length;
    panel.innerHTML=entries.length?'<h2>'+tr("Chuyến đang đi","Continue your trip")+'</h2><ul>'+row(entries[0])+'</ul>'+
      (entries.length>1?'<details'+(expanded?" open":"")+'><summary>'+tr("Các chuyến khác","Other trips")+' ('+(entries.length-1)+')</summary><ul>'+
      entries.slice(1).map(row).join("")+'</ul></details>':""):"";
  }
}
function saveDriveProgress() {
  if (!tripRun?.writer || !drive) return;
  const state=tripCheckpoint(drive.checkpoint(),tripRun.origin,tripRun.light,tripRun.preferred);
  if (tripRun.voyageId) {
    if (passportLog.sawLookout(tripRun.voyageId,currentPlace.id)) {
      tripRun.writer.finish();
      tripRun.writer=null;
      return;
    }
    state.survey=drive.survey();
    state.guided=drive.guided;
  }
  return tripRun.writer.save(state);
}
let imageryStatus;
function mapImageStatus(value) {
  if(value===imageryStatus)return;
  imageryStatus=value;
  const panel=$("#map-image-control"), retry=$("#map-image-retry");
  panel.hidden=!value || value==="ready";
  const messages={
    loading:tr("Đang tải ảnh…","Loading imagery…"), preview:tr("Đang tải ảnh chi tiết…","Loading detail…"),
    partial:tr("Ảnh tổng quan","Overview image"), failed:tr("Sơ đồ tuyến","Route outline")
  };
  $("#map-image-status").textContent=messages[value]||"";
  retry.hidden=value!=="partial" && value!=="failed";
}
$("#map-image-retry").textContent=tr("Tải lại ảnh","Retry imagery");
$("#map-image-retry").onclick=()=>{
  drive?.retryImagery?.();
  $("#viewport").focus({preventScroll:true});
};
const cuePanel=$("#route-cue"),cuePath=cuePanel.querySelector("path"),cueName=cuePanel.querySelector("strong"),
  cueRange=cuePanel.querySelector("small"),cueAnnouncement=$("#route-announcement");
const cuePaths={
  bend:"M6 21v-5q0-4 4-7l7-5m-6 0h6v6",sharp:"M6 21v-9q0-3 3-3h11m-5-5 5 5-5 5",
  hairpin:"M5 21V9a6 6 0 0 1 12 0v8m-4-4 4 4 4-4",reverse:"M5 21V9a6 6 0 0 1 12 0v8m-4-4 4 4 4-4",
  finish:"M6 21V3m0 1q4-3 8 0 3 2 6 0v9q-3 2-6 0-4-3-8 0",
  off:"M3 20l5-6m4-5 7-7m-5 15 6-6m-5 0h5v5",back:"M18 18v-4a5 5 0 0 0-5-5H4m5-5L4 9l5 5"
};
let announcedCue="";
function paintRouteCue(v) {
  const cue=v.cue;
  if(!cue){cuePanel.hidden=true;return;}
  const host=v.map?$(".route-progress"):$(".game-map");
  if(cuePanel.parentElement!==host)host.append(cuePanel);
  const label=cueLabel(cue,v.mode,en);
  const distance=cue.kind==="back"?"":cue.here?tr("Ngay đây","Here"):cueDistance(cue.metres,en);
  const key=[currentPlace.id,cue.kind,cue.index,cue.here].join("/");
  if(key!==announcedCue){
    announcedCue=key;cuePanel.dataset.kind=cue.kind;
    cuePath.setAttribute("d",cuePaths[cue.kind]);
    if(cue.side==="left"&&cue.kind!=="reverse")cuePath.setAttribute("transform","translate(24 0) scale(-1 1)");
    else cuePath.removeAttribute("transform");
    cueName.textContent=label;
    cueAnnouncement.textContent=[label,distance].filter(Boolean).join(" · ");
  }
  if(cueRange.textContent!==distance)cueRange.textContent=distance;
  cuePanel.hidden=false;
}
function hud(v) {
  mapImageStatus(v.imagery);
  paintRouteCue(v);
  fieldDesk?.progress(v);
  if (voyages?.active()) voyages.progress(v.surveyMeters);
  $("#speed").textContent = v.speed;
  $(".meter span").style.width = v.ratio * 100 + "%";
  $("#bearing b").textContent = String(v.heading).padStart(3, "0") + "°";
  $("#drive-state").textContent = v.map
    ? tr("Bản đồ vệ tinh","Satellite map")
    : v.mode === "plane"
      ? Math.round(v.altitude).toLocaleString(en ? "en-GB" : "vi-VN") + " m MSL"
      : modes[v.mode];
  $("#checkpoint").textContent = tr("Mốc ","Gate ") + v.gate + "/" + v.gates;
  $("#remaining").textContent = dist(v.distance);
  const total = v.total ?? routeMeters(scenes[currentPlace.id]);
  const percent = total ? Math.max(0, Math.min(100, (1 - v.distance / total) * 100)) : 0;
  $("#route-progress").value = percent;
  $("#radar-progress").value = percent;
  $("#progress-percent").textContent = Math.floor(percent) + "%";
  $("#progress-label").textContent = tr("Còn ","Remaining ") + dist(v.distance);
  if(tripRun?.writer && performance.now()-tripRun.lastSave>=4000) {
    tripRun.lastSave=performance.now();saveDriveProgress();
  }
}
function loadingDrive(on) {
  if (on) {
    for (const release of padReleases) release();
    announcedCue="";cuePanel.hidden=true;cueAnnouncement.textContent="";
  }
  const layer=$("#loading");
  layer.hidden=!on;
  for(const item of $("#game").children) if(item!==layer)item.inert=on;
}
function openingDrive(isMap, cancel, quickMap) {
  loadingDrive(true);
  const layer=$("#loading");
  layer.innerHTML='<div class="spinner"></div><p role="status"></p>'+
    (quickMap?'<button class="primary" id="quick-map"></button>':'')+
    '<button class="outline" id="cancel-launch"></button>';
  layer.querySelector("p").textContent=isMap?tr("Đang mở bản đồ vệ tinh…","Opening satellite map…"):tr("Đang mở buồng lái…","Opening cockpit…");
  if(quickMap) {
    $("#quick-map").textContent=tr("Dùng bản đồ vệ tinh ngay","Use the satellite map now");
    $("#quick-map").onclick=quickMap;
  }
  const button=$("#cancel-launch");
  button.textContent=switchController?tr("Giữ chế độ hiện tại","Keep current mode"):tr("Hủy khởi hành","Cancel departure");
  button.onclick=cancel;button.focus({preventScroll:true});
}
function showDriveMode(p, isMap) {
  mapMode=isMap;
  mapImageStatus(undefined);
  $("#game").classList.toggle("map-mode",mapMode);
  $("#game-title").textContent=p.name;
  $("#game-subtitle").textContent=p.country+" · "+(mapMode?tr("Bản đồ vệ tinh 2D","Satellite map"):vehicleNames[scenes[p.id].vehicle]);
  $("#instrument-icon").innerHTML=icon(scenes[p.id].vehicle);
  all(".alt-btn").forEach(b=>{b.hidden=mapMode || scenes[p.id].vehicle!=="plane";});
  const camera=mapMode?tr("Theo phương tiện / Toàn tuyến (C)","Chase view / route overview (C)"):tr("Đổi góc nhìn (C)","Change camera (C)");
  $("#view-mode").title=camera;$("#view-mode").setAttribute("aria-label",camera);
}
async function openDriveEngine(p, isMap, options) {
  const {signal} = options;
  const surface = document.createElement("div");
  surface.className = "drive-surface";
  const detach = () => surface.remove();
  $("#viewport").append(surface);
  signal.addEventListener("abort", detach, {once:true});
  try {
    const start = isMap ? (await import("./map-drive.js")).startMapDrive : (await import("./drive.js")).startDrive;
    signal.throwIfAborted();
    const game = await start({...options, container:surface, place:p, scene:scenes[p.id], sound:saved.sound, en});
    const dispose = game.dispose;
    game.dispose = () => {
      signal.removeEventListener("abort", detach);
      try { dispose(); } finally { detach(); }
    };
    if (signal.aborted) {
      game.dispose();
      signal.throwIfAborted();
    }
    return game;
  } catch(error) {
    signal.removeEventListener("abort", detach);
    detach();
    throw error;
  }
}
async function openPhotoLocation(place,code) {
  modal('<div class="modal-content" id="photo-view-opening" role="status">'+tr("Đang mở vị trí chụp…","Opening photo location…")+'</div>');
  const pending=$("#photo-view-opening");
  try {
    const {showPhotoView}=await import("./photo-view-panel.js");
    if(!pending.isConnected || !$("#dialog").open)return;
    showPhotoView({place,scene:place && scenes[place.id],code,en,modal,safe,offline:usingOfflinePack(),detail,
      visit:(engine,checkpoint,frame)=>launch(place,{kind:"viewpoint",engine,checkpoint,viewpoint:{code,frame}})});
  }catch{if(pending.isConnected)pending.textContent=tr("Chưa mở được vị trí chụp. Hãy thử tải lại.","Could not open the viewpoint. Try reloading.");}
}
function startInvitedRide(place,ride,invitation=ride){
  return launch(place,{kind:"viewpoint",engine:ride.engine,viewpoint:{percent:ride.percent,ride,invitation}});
}
async function openRideInvitation(place,ride,back=null,selection=null){
  modal('<div class="modal-content" id="ride-opening" role="status">'+tr("Đang mở lời mời…","Opening ride invitation…")+'</div>',back);
  const pending=$("#ride-opening");
  try{
    const {showRideInvitation}=await import("./ride-invite.js");
    if(!pending.isConnected||!$("#dialog").open)return;
    refreshRide=showRideInvitation({place,scene:place&&scenes[place.id],ride,en,modal,safe,offline:usingOfflinePack,detail,back,selection,
      start:settings=>startInvitedRide(place,settings,ride)});
  }catch{
    if(pending.isConnected)retrySection(pending,tr("Chưa mở được lời mời.","The ride invitation could not load."),()=>openRideInvitation(place,ride,back,selection));
  }
}
function returnToViewpoint(place,point) {
  const engine=mapMode?"map":"3d";
  leave();
  if(point.ride)openRideInvitation(place,point.invitation,null,point.ride);
  else if(point.percent!==undefined)detail(place,new URLSearchParams({at:String(point.percent)}),engine);
  else openPhotoLocation(place,point.code);
}
function backToPointLabel(point) {
  if(point.ride)return tr("Về lời mời","Back to invitation");
  return point.percent!==undefined ? tr("Về điểm đã chọn trên tuyến","Back to route survey") : tr("Về vị trí chụp","Back to photo location");
}
function paintPointButton(button) {
  const percent=Number(button.dataset.percent),kept=!!passportLog.waypoints.find(button.dataset.pointPlace,percent);
  button.textContent=(kept?tr("Đã lưu điểm","Point saved"):tr("Lưu điểm trên tuyến","Save route point"))+" · "+percent.toLocaleString(en?"en":"vi")+"%";
  button.disabled=kept;
}
function offerPoint(button,place,percent) {
  button.dataset.pointPlace=place.id;button.dataset.percent=String(percent);
  paintPointButton(button);
  button.onclick=()=>{
    const durable=passportLog.waypoints.keep(place.id,percent);
    paintPointButton(button);
    if(!durable)button.textContent=tr("Đã lưu cho lần mở này","Saved for this visit");
  };
}
function returnToVoyage(id) {
  leave();
  openVoyage(id);
}
function holdView(on,waypoint=false) {
  $("#game").classList.toggle("photo-still",on);
  $("#game").classList.toggle("waypoint-still",on && waypoint);
  $("#viewport").inert=on && !waypoint;
  $("#photo-view-hold").hidden=!on;
  $("#waypoint-view").hidden=!waypoint;
  $("#waypoint-sight").hidden=!waypoint;
  $("#waypoint-keep").hidden=!waypoint;
  if(!on){
    for(const id of ["#photo-view-go","#photo-view-back","#waypoint-view","#waypoint-keep"])$(id).onclick=null;
    delete $("#waypoint-keep").dataset.pointPlace;
  }
}
async function launch(p, { kind = "free", engine = preferredEngine(kind), checkpoint = null, itinerary = null, preferred, viewpoint, voyageId, voyageWriter } = {}) {
  if (!p) return;
  saveDriveProgress();
  const light=checkpoint?.light ?? viewpoint?.ride?.light ?? (saved.light==="golden"?"golden":"day");
  tripRun=null;
  holdView(false);
  const token = ++launchToken;
  switchController?.abort();switchController=null;
  photoController?.abort();
  driveController?.abort();
  driveController = new AbortController();
  const { signal } = driveController;
  if (kind !== "daily") dayRun = null;
  if (kind !== "field") fieldDesk?.reset();
  if (kind !== "voyage") voyages?.reset();
  $("#game").classList.toggle("in-voyage", kind === "voyage");
  planRun = kind === "plan" ? itinerary : null;
  mapMode = engine === "map" || usingOfflinePack();
  drive?.dispose();
  drive = null;
  dialogAfter = null;
  closeModal();
  currentPlace = p;
  if ($("#game").hidden) launchFocus = document.activeElement;
  all("body > header, body > main, body > footer").forEach((el) => {
    el.inert = true;
  });
  $("#game").hidden = false;
  showDriveMode(p,mapMode);
  document.body.classList.add("playing");
  const retryOptions={kind,engine,checkpoint,itinerary,preferred,viewpoint,voyageId,voyageWriter};
  const useMap=()=>launch(p,{...retryOptions,engine:"map",preferred:"map"});
  const exit=()=>voyageId?returnToVoyage(voyageId):viewpoint?returnToViewpoint(p,viewpoint):leave();
  openingDrive(mapMode,exit,mapMode?null:useMap);
  $("#game-notice").textContent = "";
  guideLabel(false);
  try {
    const writer=kind==="free"?driveJournal.begin(p.id,scenes[p.id]):voyageWriter;
    const game = await openDriveEngine(p,mapMode,{
      signal, light, checkpoint, survey:voyageId ? checkpoint?.survey : undefined, photoFrame:!mapMode && viewpoint?.frame,
      startFraction:viewpoint?.percent!==undefined ? viewpoint.percent/100 : null,
      callbacks: { hud, guide: guideLabel, notice, finish: finished },
    });
    if (token !== launchToken) {
      game.dispose();
      return;
    }
    drive = game;
    tripRun={kind,writer,light,departureEngine:mapMode?"map":"3d",resumedFree:kind==="free"&&!!checkpoint,
      preferred:preferred ?? checkpoint?.preferredEngine ?? checkpoint?.engine ?? (mapMode?"map":"3d"),
      origin:checkpoint,lastSave:performance.now(),viewpoint,voyageId};
    if (voyageId) game.guide(checkpoint?.guided ?? true);
    if(checkpoint)saveDriveProgress();
    loadingDrive(false);
    if(viewpoint && (!viewpoint.ride || viewpoint.percent===100)) {
      game.pause(true);
      const percent=viewpoint.percent;
      holdView(true,percent!==undefined);
      const caption=percent!==undefined ? tr("Điểm đã chọn","Selected waypoint")+" · "+percent.toLocaleString(en?"en":"vi")+"%" :
        mapMode && checkpoint?.engine==="3d" ? tr("Đoạn tuyến gần vị trí chụp","Route segment near the photo location") : tr("Góc chụp","Photo viewpoint");
      const captionEl=$("#photo-view-caption");
      const heading=caption+" · "+p.name;
      captionEl.textContent=heading+(percent!==undefined && !mapMode ? tr(" · Kéo để ngắm cảnh"," · Drag to look around") : "");
      if(percent!==undefined){
        offerPoint($("#waypoint-keep"),p,percent);
        const view=$("#waypoint-view");
        view.textContent=mapMode?tr("Xem toàn tuyến","Show full route"):tr("Đổi góc nhìn","Change camera");
        view.onclick=()=>{
          const name=game.view();
          if(mapMode)view.textContent=name==="Toàn tuyến"?tr("Xem gần phương tiện","Show vehicle"):tr("Xem toàn tuyến","Show full route");
          const label=document.createElement("span");label.textContent=name;localize(label);
          captionEl.replaceChildren(heading+" · ",label);
        };
      }
      const go=$("#photo-view-go");
      const fullRoute=percent===0 || percent===100;
      go.textContent=fullRoute?tr("Khởi hành từ đầu tuyến","Start a full route"):tr("Khám phá từ đây","Explore from here");
      go.onclick=fullRoute?()=>startFullRoute(p,viewpoint):()=>{holdView(false);game.pause(false);$("#viewport").focus({preventScroll:true});};
      $("#photo-view-back").textContent=backToPointLabel(viewpoint);
      $("#photo-view-back").onclick=exit;
      go.focus({preventScroll:true});
      return;
    }
    notice(voyageId ? (game.guided ? tr("Trợ lái đang bật. Khi đi đủ quãng đường, bấm Mở điểm quan sát.",
      "Cruise is on. Select Open lookout when you have covered the distance.") :
      tr("Bạn đang tự lái. Khi đi đủ quãng đường, bấm Mở điểm quan sát.","You are steering. Select Open lookout when you have covered the distance.")) :
      mapMode
        ? tr("Giữ Ga hoặc phím W để đi dọc tuyến. Trợ lái sẽ đưa bạn đến đích.","Hold Go or W to travel. Cruise follows the route for you.")
        : matchMedia("(pointer:coarse)").matches
          ? tr("Giữ Ga để tăng tốc. Kéo để ngắm cảnh.","Hold Go to accelerate. Drag to look around.")
          : tr("W/S tăng tốc, phanh · A/D đánh lái · Kéo chuột để ngắm cảnh","W/S accelerate and brake · A/D steer · Drag to look around"),
    );
    $("#viewport").focus({ preventScroll: true });
    if (document.hidden) pauseMenu();
  } catch (e) {
    if (token !== launchToken) return;
    $("#loading").innerHTML =
      "<p>" +
      safe(e.message || "Chưa tải được dữ liệu hành trình.") +
      "</p>" +
      (mapMode
        ? ""
        : '<button id="use-map" class="primary">Đi bằng bản đồ vệ tinh 2D</button>') +
      '<button id="retry" class="outline">Thử lại</button><button id="fail-exit" class="outline">Rời hành trình</button>';
    localize($("#loading"));
    if ($("#use-map")) $("#use-map").onclick = useMap;
    $("#retry").onclick = () => launch(p, retryOptions);
    $("#fail-exit").onclick = exit;
    ($("#use-map") || $("#retry")).focus();
  }
}
async function switchDriveMode() {
  if (!tripRun || !drive || switchController || (mapMode && usingOfflinePack())) return;
  const owner = drive, run = tripRun, p = currentPlace, toMap = !mapMode;
  const controller = new AbortController();
  switchController = controller;
  owner.pause(true);
  const checkpoint = tripCheckpoint(owner.checkpoint(), run.origin, run.light, run.preferred);
  const survey = owner.survey(), guided = owner.guided;
  dialogAfter = null;
  closeModal();
  function keep() {
    if (switchController !== controller) return;
    controller.abort();
    switchController = null;
    loadingDrive(false);
    if (document.hidden) pauseMenu();
    else {
      owner.pause(false);
      $("#viewport").focus({preventScroll:true});
    }
  }
  openingDrive(toMap,keep);
  // Keep the live engine paused until its replacement can render. A failed download can return to it.
  let firstHud, next, active = false;
  try {
    next = await openDriveEngine(p,toMap,{signal:controller.signal,light:run.light,checkpoint,survey,
      callbacks:{
        hud(value) {
          if (controller.signal.aborted) return;
          if (active) hud(value);
          else firstHud = value;
        },
        guide:guideLabel, notice, finish:finished
      }});
  } catch {
    if(switchController!==controller)return;
    $("#loading").innerHTML='<p role="status"></p><button id="keep-drive" class="primary"></button><button id="retry-switch" class="outline"></button>';
    $("#loading p").textContent=toMap?tr("Chưa mở được bản đồ vệ tinh.","The satellite map could not open."):
      tr("Chưa mở được buồng lái 3D.","The 3D cockpit could not open.");
    const back=$("#keep-drive");back.textContent=toMap?tr("Tiếp tục trong buồng lái","Continue in the cockpit"):
      tr("Tiếp tục trên bản đồ vệ tinh","Continue on the satellite map");
    back.onclick=keep;back.focus();
    const retry=$("#retry-switch");retry.textContent=tr("Thử lại","Try again");
    retry.onclick=()=>{controller.abort();switchController=null;switchDriveMode();};
    return;
  }
  if (switchController !== controller) {
    next.dispose();
    return;
  }
  driveController.abort();
  owner.dispose();
  driveController = controller;
  switchController = null;
  drive = next;
  run.origin = checkpoint;
  run.preferred = toMap ? "map" : "3d";
  showDriveMode(p,toMap);
  active = true;
  if (firstHud) hud(firstHud);
  next.guide(guided);
  saveDriveProgress();
  loadingDrive(false);
  notice(toMap ? tr("Đang đi tiếp trên bản đồ vệ tinh.","Continuing on the satellite map.") :
    tr("Đang đi tiếp trong buồng lái 3D.","Continuing in the 3D cockpit."));
  $("#viewport").focus({preventScroll:true});
  if (document.hidden) pauseMenu();
}
function leave() {
  for (const release of padReleases) release();
  saveDriveProgress();tripRun=null;
  holdView(false);
  ++launchToken;
  switchController?.abort();switchController=null;
  photoController?.abort();
  driveController?.abort();
  fieldDesk?.reset();
  voyages?.reset();
  drive?.dispose();
  drive = null;
  dayRun = null;
  planRun = null;
  dialogAfter = null;
  closeModal();
  $("#game").hidden = true;
  $("#viewport").replaceChildren();
  document.body.classList.remove("playing");
  all("body > header, body > main, body > footer").forEach((el) => {
    el.inert = false;
  });
  if (currentPage === "passport") passport();
  voyages?.refresh();
  renderParkedTrips();
  if (launchFocus?.isConnected) launchFocus.focus({ preventScroll: true });
}
function locateLandmark() {
  const owner=drive;
  const waypoint=$("#game").classList.contains("waypoint-still");
  if(!owner || !tripRun || switchController || (!$("#photo-view-hold").hidden && !waypoint) || $("#dialog").open)return;
  owner.pause(true);
  const place=currentPlace,scene=scenes[place.id],marker=vehicleMarker(scene,owner.checkpoint());
  const targets=landmarkTargets(scene,place,en);
  modal('<div class="modal-content sight-view"><h2>'+tr('Tìm địa danh','Locate a landmark')+'</h2>'+
    '<select id="sight-picker" aria-label="'+tr('Chọn địa danh','Choose a landmark')+'"></select>'+
    '<h3 id="sight-name"></h3><p id="sight-readout" role="status"></p>'+
    '<canvas id="sight-map" role="img"></canvas><img id="sight-photo" hidden>'+
    '<p id="sight-caption"></p><div class="region-actions"><button id="sight-view" class="outline"></button>'+
    '<button id="sight-resume" class="primary">'+(waypoint?tr('Về điểm đã chọn','Back to waypoint'):tr('Tiếp tục hành trình','Resume trip'))+'</button></div></div>',()=>{
      observer.disconnect();
      if(drive===owner){
        if(!waypoint)owner.pause(false);
        $(waypoint?"#waypoint-sight":"#bearing").focus({preventScroll:true});
      }
    });
  const picker=$("#sight-picker"),map=$("#sight-map"),photo=$("#sight-photo"),switchView=$("#sight-view");
  targets.forEach((target,index)=>picker.add(new Option(target.name,String(index))));
  picker.selectedIndex=selectedSights.get(place.id)??0;
  picker.hidden=targets.length===1;
  $("#sight-name").hidden=!picker.hidden;
  let showPhoto=false,failed=false;
  function draw() {
    if(!map.isConnected || map.hidden || !map.clientWidth)return;
    const ratio=Math.min(3,window.devicePixelRatio||1);
    map.width=Math.round(map.clientWidth*ratio);map.height=Math.round(map.clientHeight*ratio);
    drawRoute(map,scene,{...marker,landmark:targets[picker.selectedIndex]},ratio);
  }
  function update() {
    const target=targets[picker.selectedIndex];
    $("#sight-name").textContent=target.name;
    const line=sightText(scene,marker,target,en);
    $("#sight-readout").textContent=line;
    map.setAttribute('aria-label',target.name+' · '+line);
    if(showPhoto){
      try{
        const image=owner.landmarkPhoto(target);
        if(!image)throw Error();
        photo.src=image;photo.alt=tr('Góc nhìn về phía ','View facing ')+target.name;
      }catch{showPhoto=false;failed=true;}
    }
    map.hidden=showPhoto;photo.hidden=!showPhoto;
    switchView.hidden=!owner.landmarkPhoto || !target.inside || failed;
    switchView.textContent=showPhoto?tr('Xem bản đồ','View map'):tr('Nhìn về địa danh trong 3D','Look toward landmark in 3D');
    const legend=tr('Mũi tên chỉ vị trí và hướng của bạn. Ghim vàng đánh dấu địa danh.','The arrow shows your position and heading. The gold pin marks the landmark.');
    $("#sight-caption").textContent=showPhoto?tr('Góc nhìn từ phương tiện về phía ','View from your vehicle facing ')+target.name:
      legend+(!target.inside?tr(' Ghim nằm ngoài vùng địa hình của tuyến.',' The pin lies outside the terrain scene.'):
        failed?tr(' Chưa tải được góc nhìn 3D.',' The 3D view is unavailable.'):'');
    draw();
  }
  const observer=new ResizeObserver(draw);
  observer.observe(map);
  picker.onchange=()=>{selectedSights.set(place.id,picker.selectedIndex);failed=false;update();};
  switchView.onclick=()=>{showPhoto=!showPhoto;update();};
  $("#sight-resume").onclick=closeModal;
  update();
}
function pauseMenu() {
  if (!drive || !tripRun || switchController || !$("#photo-view-hold").hidden) return;
  drive.pause(true);
  const parked=saveDriveProgress();
  const savedMessage=parked===null ? tr("Điểm dừng ở địa danh này đã thay đổi trong một thẻ khác.","This place’s stopping point changed in another tab.") :
    parked===true ? tr("Đã lưu điểm dừng trên thiết bị này.","Your stopping point is saved on this device.") :
    parked===false ? tr("Điểm dừng chỉ được giữ trong lần mở này.","Your stopping point is available for this visit only.") : "";
  modal(
    '<div class="modal-content"><span class="eyebrow">' +
      safe(currentPlace.country.toUpperCase()) +
      "</span><h2>Tạm dừng hành trình</h2><p>" +
      safe(currentPlace.name) + (savedMessage?'<br><small>'+savedMessage+'</small>':"") +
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
  const pointButton=document.createElement("button");
  pointButton.id="pause-save-point";pointButton.type="button";pointButton.className="outline";
  offerPoint(pointButton,currentPlace,quarterPercent(drive.checkpoint().fraction));
  $("#resume").after(pointButton);
  const inviteButton=document.createElement("button");
  inviteButton.id="pause-invite";inviteButton.type="button";inviteButton.className="outline";
  inviteButton.textContent=tr("Mời bạn khởi hành từ đây","Invite a friend to start here");
  const invite={place:currentPlace.id,percent:quarterPercent(drive.checkpoint().fraction),
    signature:sceneSignature(scenes[currentPlace.id]),engine:mapMode?"map":"3d",light:tripRun.light};
  inviteButton.onclick=()=>openRideInvitation(currentPlace,invite,pauseMenu);
  pointButton.after(inviteButton);
  if(tripRun && (!mapMode || !usingOfflinePack())) {
    const change=document.createElement("button");
    change.id="switch-drive-mode";change.type="button";change.className="outline";
    change.textContent=mapMode?tr("Đi tiếp trong buồng lái 3D","Continue in the 3D cockpit"):
      tr("Đi tiếp trên bản đồ vệ tinh","Continue on the satellite map");
    change.onclick=switchDriveMode;
    $("#resume").after(change);
  }
  const point=tripRun?.viewpoint;
  const voyageId=tripRun?.voyageId;
  if(voyageId)$("#quit").lastChild.textContent=tr("Về nhật ký hành trình","Return to voyage journal");
  if(point)$("#quit").lastChild.textContent=backToPointLabel(point);
  $("#quit").onclick = voyageId?()=>returnToVoyage(voyageId):point?()=>returnToViewpoint(currentPlace,point):leave;
  $("#recover").onclick = () => {
    drive.resetToRoute();
    closeModal();
  };
}
function controls() {
  const engine = drive;
  const map = engine ? mapMode : usingOfflinePack() || preferredEngine("free") === "map";
  const plane = !map && (!engine || scenes[currentPlace.id].vehicle === "plane");
  engine?.pause(true);
  modal(driveHelp({map, plane, driving:!!engine, guided:engine?.guided}), () => engine?.pause(false));
  const go = $("#help-drive");
  if (go) go.onclick = () => {
    if (!engine.guided) engine.guide(true);
    // Return control immediately. The browser may dispatch "close" a frame later.
    dialogAfter = null;
    closeModal();
    engine.pause(false);
    $("#viewport").focus({preventScroll:true});
  };
}
function postcard(card, resume) {
  const place=getPlace(card.id);
  if (!place)return;
  const extension=card.image.startsWith('data:image/png;')?'png':'jpg';
  modal(
    '<img class="modal-img postcard-image" src="' +
      safe(card.image) +
      '" alt="'+safe(tr('Ảnh hành trình tại ','Travel photograph at ')+place.name)+'"><div class="modal-content"><span class="eyebrow">BƯU THIẾP</span><h2>' +
      safe(place.name) + '</h2><p>'+safe(place.country)+(card.date?' · '+safe(new Intl.DateTimeFormat(en?'en-GB':'vi-VN',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(card.date))):'')+
      '</p><div class="modal-actions"><a class="primary" download="atlas-' +
      safe(card.id) + '.'+extension+'" href="' +
      safe(card.image) +
      '">'+tr('Tải ảnh gốc','Download original')+'</a><button id="post-qr" class="outline">'+tr('Tạo bưu thiếp QR','Make QR postcard')+'</button>'+
      (!resume?'<button id="post-visit" class="outline">'+tr('Mở địa danh','Open this place')+'</button>':'')+'<button id="post-back" class="outline">Đóng</button></div></div>',
    resume ? () => drive?.pause(false) : null,
  );
  $("#post-back").onclick = closeModal;
  const createCard=$("#post-qr");
  createCard.onclick=async()=>{
    createCard.disabled=true;
    try{
      const {showCardExport}=await import("./photo-card.js");
      if(createCard.isConnected && $("#dialog").open)await showCardExport({card,place,scene:scenes[place.id],en,modal,back:()=>postcard(card,resume),after:resume?()=>drive?.pause(false):null});
    }catch{toast(tr('Chưa mở được bưu thiếp. Hãy thử lại.','Could not open the postcard. Try again.'));}
    finally{createCard.disabled=false;}
  };
  if(!resume)$("#post-visit").onclick=()=>detail(place);
  if(readPhotoView(card.view,place.id)) {
    const url=photoViewUrl(place.id,card.view,en?"en":"vi");
    const actions=document.createElement("div");actions.className="post-view-actions";
    actions.innerHTML='<a class="outline" id="post-view-open" target="_blank" rel="noopener">'+tr("Mở vị trí chụp","Open photo location")+
      '</a><button class="outline" id="post-view-copy">'+tr("Chép liên kết góc chụp","Copy viewpoint link")+'</button>'+
      '<input type="text" readonly hidden aria-label="'+tr("Liên kết góc chụp","Viewpoint link")+'"><small role="status"></small>';
    $("#post-back").closest(".modal-actions").before(actions);
    $("#post-view-open").href=url.href;
    const status=actions.querySelector("small"), field=actions.querySelector("input");
    status.textContent=tr("Liên kết mở vị trí trong Atlas. Bưu thiếp QR ghép ảnh và vị trí để gửi cùng nhau.",
      "The link opens this position in Atlas. A QR postcard carries the photo and viewpoint together.");
    $("#post-view-copy").onclick=async()=>{
      try {await navigator.clipboard.writeText(url.href);field.hidden=true;status.textContent=tr("Đã chép liên kết góc chụp.","Viewpoint link copied.");}
      catch {field.value=url.href;field.hidden=false;field.focus();field.select();status.textContent=tr("Sao chép liên kết đã chọn.","Copy the selected link.");}
    };
  }
}
function snap() {
  if (!drive) return;
  drive.pause(true);
  let card;
  try {card={id:currentPlace.id,image:drive.photo(),date:new Date().toISOString()};}
  catch {drive.pause(false);toast(tr('Chưa chụp được ảnh. Hãy thử lại.','The camera could not take a photo. Try again.'));return;}
  const view=capturePhotoView(card.id,scenes[card.id],drive.checkpoint(),tripRun?.light,drive.photoFrame?.());
  if(view)card.view=view;
  cameraAlbum.capture(card);
  postcard(card, true);
}
function startFullRoute(place,point){
  const engine=mapMode?"map":"3d";
  if(point.ride)return startInvitedRide(place,{...point.ride,engine,percent:0},point.invitation);
  return launch(place,{engine});
}
function nearbyDistance(leg) {
  const direction=compassDirection(leg.bearing,en);
  return kmText(leg.km,en)+(direction?" · "+direction:"");
}
function followAtlasLink(event) {
  if(event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return;
  event.preventDefault();
  const href=event.currentTarget.href;
  if(location.href!==href)history.pushState(null,"",href);
  openURL();
  if(location.hash==="#atlas")$("#origin-title").focus({preventScroll:true});
}
function nearbyLink(place) {
  const link=document.createElement("a");
  link.className="nearby-link text-btn";
  link.href=atlasResultsUrl(location.href,{near:place.id},en?"en":"vi").href;
  link.textContent=tr("Xem bản đồ quanh ","See the map around ")+place.name;
  link.onclick=followAtlasLink;
  return link;
}
function offerNearby(after,origin) {
  const section=document.createElement("section");
  section.className="onward";section.setAttribute("aria-labelledby","onward-title");
  const title=document.createElement("h3"),list=document.createElement("ol");
  title.id="onward-title";title.textContent=tr("Từ đây đi đâu tiếp?","Where to next?");
  const caption=document.createElement("p");
  caption.textContent=tr("Ba điểm gần nhất trong Atlas, theo đường chim bay từ ","The three closest places in Atlas, by great-circle distance from ")+origin.name+".";
  for(const leg of nearbyDestinations(origin,places).slice(0,3)){
    const place=leg.to,item=document.createElement("li"),link=document.createElement("a");
    const url=new URL("./",location.href);
    url.searchParams.set("place",place.id);url.searchParams.set("lang",en?"en":"vi");
    link.href=url.href;link.onclick=followAtlasLink;
    const photo=document.createElement("img");photo.src="assets/place-cards/"+place.id+".webp";photo.alt="";
    const label=document.createElement("span"),name=document.createElement("strong"),info=document.createElement("small");
    name.textContent=place.name;
    info.textContent=place.country+" · "+nearbyDistance(leg);
    info.title=legText(leg,en);
    label.append(name,info);link.append(photo,label);item.append(link);list.append(item);
  }
  section.append(title,caption,list,nearbyLink(origin));after.after(section);
}
function offerArrivalCard(after,place,departure,distance,seconds){
  const game=drive,details=document.createElement("details");
  details.id="arrival-card";
  details.innerHTML='<summary>'+tr("Tạo bưu thiếp về đích","Make an arrival postcard")+'</summary><div></div>';
  after.after(details);
  const container=details.querySelector("div");
  let opened=false;
  async function open(){
    if(!details.open||opened)return;
    opened=true;
    container.textContent=tr("Đang mở máy ảnh…","Opening camera…");
    try{
      const {showArrivalCard}=await import("./photo-card.js");
      if(!details.isConnected||!details.closest("dialog")?.open)return;
      await showArrivalCard(container,{place,scene:scenes[place.id],departure,distance,seconds,en,capture:()=>game.photo()});
    }catch{
      if(!details.isConnected)return;
      opened=false;retrySection(container,tr("Chưa mở được bưu thiếp.","The postcard could not open."),open);
    }
  }
  details.ontoggle=open;
}
function finished(distance, seconds) {
  const p = currentPlace;
  const freeArrival=tripRun?.kind==="free" || tripRun?.kind==="viewpoint";
  const point=tripRun?.viewpoint;
  const departure={percent:point?.percent??0,view:point?.code,engine:tripRun?.departureEngine??(mapMode?"map":"3d"),
    light:tripRun?.light??"day",resumed:!!tripRun?.resumedFree,stamped:!point||!!(point.ride&&point.percent===0)};
  if(!departure.stamped) {
    drive?.pause(true);
    const back=()=>returnToViewpoint(p,point);
    modal('<div class="modal-content"><h2>'+tr("Đã đến cuối tuyến","You reached the end of the route")+'</h2><p>'+
      (point.percent!==undefined ?
        tr("Bạn đã đi từ điểm đã chọn đến cuối tuyến. Khởi hành từ đầu tuyến để nhận dấu hộ chiếu.","You travelled from your selected point to the end. Start a full route to earn its passport stamp.") :
        tr("Bạn vừa khám phá từ vị trí chụp. Khởi hành từ đầu tuyến để nhận dấu hộ chiếu.","You explored from a photo location. Start a full route to earn its passport stamp."))+
      '</p><button class="primary" id="view-full">'+tr("Khởi hành từ đầu tuyến","Start a full route")+'</button>'+
      '<button class="outline" id="view-return">'+backToPointLabel(point)+'</button></div>',back);
    $("#view-full").onclick=()=>startFullRoute(p,point);
    $("#view-return").onclick=back;
    offerArrivalCard($("#view-return"),p,departure,distance,seconds);
    if(freeArrival)offerNearby($("#arrival-card"),p);
    return;
  }
  if(tripRun) {tripRun.writer?.finish();tripRun=null;}
  saved.stamps[p.id] = {
    date: new Date().toISOString(),
    distance: Math.round(distance),
  };
  passportLog.stamp(p.id,saved.stamps[p.id]);
  if (dayRun && dayRun.i === 2) {saved.tours[dayRun.date] = true;passportLog.completeTour(dayRun.date);}
  persist();
  drive?.pause(true);
  if (fieldDesk?.atFinish()) return;
  if (voyages?.finish()) return;
  if(planRun && !planner.runIncludes(planRun,p.id))planRun=null;
  const next = planRun ? planner.complete(p.id,planRun) : dayRun?.stops[dayRun.i + 1];
  modal(
    '<img class="modal-img" src="' +
      safe(p.image) +
      '" alt="' +
      safe(p.name) +
      '"><div class="modal-content"><span class="eyebrow">' +
      (planRun && !next
        ? "HOÀN THÀNH LỊCH TRÌNH"
        : dayRun && !next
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
      (next ? tr("Chặng tiếp · ","Next leg · ") + safe(next.name) : tr("Mở hộ chiếu","Open passport")) +
      "</button></div>",
    () => {
      leave();
      navigate("passport");
    },
  );
  if (planRun && planner.noteFor(p.id,planRun)) {
    const paragraph = document.createElement("p");
    paragraph.className = "paired-results";
    paragraph.textContent = planner.noteFor(p.id,planRun);
    $("#after-finish").before(paragraph);
  }
  const finishButton=$("#after-finish");
  offerArrivalCard(finishButton,p,departure,distance,seconds);
  if(freeArrival)offerNearby($("#arrival-card"),p);
  let displayedNext=next;
  finishButton.onclick = () => {
    const following=displayedNext && planRun ? planner.nextFor(planRun) : displayedNext;
    if(following?.id!==displayedNext?.id) {
      displayedNext=following;
      finishButton.textContent=following ? tr("Chặng tiếp · ","Next leg · ")+following.name : tr("Mở hộ chiếu","Open passport");
      toast(tr("Lịch trình đã thay đổi. Hãy xem lại chặng tiếp theo.","Your itinerary changed. Review the next leg."));
      return;
    }
    dialogAfter = null;
    if (following) {
      if (dayRun) dayRun.i++;
      launch(following, { kind: planRun ? "plan" : "daily",itinerary:planRun });
    } else {
      leave();
      navigate("passport");
    }
  };
}
async function daily(day = "daily", receipt = null) {
  if ((day !== "daily" && !validTourDate(day)) || (day === "daily" && receipt !== null)) {
    modal('<div class="modal-content"><h2>Ngày hành trình chưa hợp lệ</h2><p>Liên kết kiểm chứng cần một ngày UTC theo dạng YYYY-MM-DD.</p><a class="outline" href="./?tour=daily">Mở chuyến hôm nay</a></div>');
    return;
  }
  const tag = Symbol();
  modal(
    '<div class="modal-content"><span class="eyebrow">TAPEOUT · X LAYER</span><h2>Hành trình hôm nay</h2><p>Đang đọc mạch FabX số 24…</p></div>',
  );
  $("#dialog")._request = tag;
  let tour;
  try {
    tour = await getDailyTour(sourcePlaces, day === "daily" ? new Date() : day);
    tour = { ...tour, stops: tour.stops.map(p => getPlace(p.id)) };
  } catch {
    if ($("#dialog").open && $("#dialog")._request === tag)
      modal('<div class="modal-content"><h2>Chưa dựng được hành trình</h2><p>Hãy mở lại atlas để tải đủ danh mục điểm đến.</p></div>');
    return;
  }
  if (!$("#dialog").open || $("#dialog")._request !== tag) return;
  const pf = tour.proof;
  const computed = tourReceipt(tour);
  const matches = receipt === computed;
  const url = new URL("./", location.href);
  url.searchParams.set("tour", tour.date);
  url.searchParams.set("receipt", computed);
  url.searchParams.set("lang", en ? "en" : "vi");
  const status = receipt === null ? "" : matches
    ? '<p class="receipt-status" id="receipt-status">'+tr("Khớp · Cả ba kết quả mạch và địa danh đều khớp với lịch trình được chia sẻ.","Match · All three circuit outputs and stops match the shared itinerary.")+'</p>'
    : '<p class="receipt-status mismatch" id="receipt-status">'+tr("Không khớp · Mã đã chia sẻ khác kết quả tính lại. Bên dưới là các chặng do thiết bị này tính.","Mismatch · The shared key differs from the recomputed course. The stops below were selected on this device.")+'</p>';
  modal(
    '<div class="modal-content field-panel"><span class="eyebrow">TAPEOUT · ' +
      tour.date +
      " UTC</span><h2>" + (day === "daily" ? tr("Hành trình hôm nay","Today’s itinerary") : tr("Hành trình ngày ","Itinerary for ") + tour.date) + "</h2>" +
      status +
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
        ? tr("Đã đọc trực tiếp trên X Layer", "Read live on X Layer")
        : tr("Đang dùng bản lưu mạch đã xác minh", "Replayed the saved circuit")) +
      ' · <a href="' +
      safe(pf.explorerUrl) +
      '" target="_blank" rel="noopener">FabX #24</a> · <a href="' +
      safe(pf.blockUrl) +
      '" target="_blank" rel="noopener">' + tr("Khối ","Block ") +
      pf.block +
      '</a></p><button class="primary" id="tour-start">' +
      icon("play") +
      'Cầm lái chặng đầu</button><details id="tour-proof"' + (receipt === null ? "" : " open") + '><summary>Kiểm chứng hành trình · Verify itinerary</summary>' +
      '<p lang="en">Open the dated link on another device. It calculates the route again from the UTC date, FabX circuit 24 and the same 46-stop catalog.</p>' +
      '<p id="tour-mode">' + (pf.mode === "live"
        ? tr("Live X Layer · Đã đọc và đối chiếu tại khối ","Live X Layer · Read and checked at block ") + pf.block
        : tr("Offline replay · Chưa xác nhận được RPC. Máy chạy lại bản mạch đã lưu tại khối ","Offline replay · RPC unavailable. Replayed the circuit captured at block ") + pf.block) + '.</p>' +
      '<ol class="tour-rounds">' + pf.rounds.map((r, i) => '<li><b>' + safe(tour.stops[i].name) + '</b><code>' + safe(r.input) + ' → ' + safe(r.output) + '</code></li>').join("") + '</ol>' +
      '<label class="field-label" for="tour-link">Liên kết có ngày và kết quả để đối chiếu</label><div class="field-copy"><input id="tour-link" readonly spellcheck="false"><button class="outline">Sao chép</button></div>' +
      '<div class="field-links"><a id="tour-check" target="_blank" rel="noopener">Mở lại để kiểm chứng</a><a id="tour-json" download="atlas-tour-' + tour.date + '.json">Tải dữ liệu kiểm chứng (.json)</a>' +
      '<a id="tour-verify-block">' + tr("Đối chiếu đúng khối trên trình duyệt","Check this exact block in the browser") + '</a>' +
      '<a href="assets/verify-course.mjs" download>' + tr("Tải công cụ kiểm chứng","Download course verifier") + '</a></div>' +
      '<p>' + tr("Lưu cả hai tệp và chạy trên Node.js 22 trở lên.","Save both files and run with Node.js 22 or later.") +
      '</p><code>node verify-course.mjs atlas-tour-' + tour.date + '.json</code></details></div>',
  );
  wireCopy("#tour-link", url.href, toast);
  $("#tour-check").href = url.href;
  const record = courseRecord(tour);
  $("#tour-verify-block").href = receiptUrl(record,en).href;
  $("#tour-json").href = "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(record, null, 2));
  $("#tour-start").onclick = () => {
    dayRun = { ...tour, i: 0 };
    launch(tour.stops[0], { kind: "daily" });
  };
}
$("#open-daily").onclick = () => daily();
$("#help").onclick = controls;
$("#game-help").onclick = controls;
$("#pause").onclick = pauseMenu;
$("#bearing").onclick=locateLandmark;
$("#waypoint-sight").onclick=locateLandmark;
$("#waypoint-sight").textContent=tr("Tìm địa danh","Locate landmark");
$("#bearing span").textContent=tr("Tìm địa danh","Locate landmark");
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
        ? mapMode
          ? "Trợ lái đang theo tuyến vệ tinh."
          : "Trợ lái đang theo tuyến. Kéo màn hình để ngắm cảnh."
        : "Bạn đã tiếp quản tay lái.",
    );
  }
};
const padReleases = all(".touch-drive [data-key]").map(button => bindDrivePad(button, () => drive));
window.addEventListener("keydown", (e) => {
  if($("#dialog").open)return;
  if(!$("#photo-view-hold").hidden) {
    if(e.code==="Escape") {e.preventDefault();$("#photo-view-back").click();}
    return;
  }
  if (!drive || switchController || $(".photo-experience") || e.repeat) return;
  if (e.code === "Escape") {
    e.preventDefault();
    pauseMenu();
  }
  if (e.code === "KeyC") $("#view-mode").click();
  if (e.code === "KeyP") snap();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) saveDriveProgress();
  if (document.hidden && drive && !$("#dialog").open) pauseMenu();
});
window.addEventListener("pagehide",saveDriveProgress);
document.addEventListener("click",event=>{
  const button=event.target.closest("[data-resume-place]");
  if(button)resumeTrip(getPlace(button.dataset.resumePlace));
});
$("#slide-prev").onclick = () => showSlide(slide - 1);
$("#slide-next").onclick = () => showSlide(slide + 1);
$("#route-preview").onclick = () => detail(getPlace(slides[slide]));
$("#depart").onclick = () => launch(getPlace(slides[slide]));
decorate();
$("#departure-light").value = saved.light === "golden" ? "golden" : "day";
syncEngine();
paintSound();
async function readJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw Error("Chưa tải được dữ liệu hành trình.");
  return res.json();
}
function loadVoyages(){
  if(voyageRequest)return voyageRequest;
  const grid=$("#voyage-grid");
  grid.textContent=tr("Đang mở các chuyến thám hiểm…","Loading expeditions…");
  voyageRequest=Promise.all([readJSON("data/voyages.json"),import("./voyages.js")])
    .then(([stories,{createVoyages}])=>{
      if(!Array.isArray(stories)||!stories.length)throw Error("Voyages unavailable");
      voyageCatalog=stories;
      voyages=createVoyages({catalog:stories,getPlace,scenes,en,safe,modal,lightChoice,toast,
        launch,leave,driveJournal:voyageJournal,pause:value=>drive?.pause(value)});
      voyages.gallery();
      if(currentPage==="passport")loadPassport();
      return true;
    }).catch(()=>{
      voyageRequest=null;
      for(const target of [grid,...(currentPage==="passport"?[$("#passport-content")]:[])]){
        retrySection(target,tr("Chưa tải được bộ hành trình.","The expedition catalog could not load."),loadVoyages);
      }
      return false;
    });
  return voyageRequest;
}
function retrySection(target,message,action){
  const retry=document.createElement("button");retry.type="button";retry.className="text-btn";
  retry.textContent=tr("Thử lại","Retry");retry.onclick=action;
  target.replaceChildren(document.createTextNode(message+" "),retry);
}
function loadPassport(){
  if(passportRequest)return;
  passportRequest=import("./passport-desk.js").then(({createPassportDesk})=>{
    passportDesk=createPassportDesk({places,voyages:voyageCatalog,en,safe,openPlace:detail,legacy:()=>saved,modal,closeModal,refresh(){voyages?.refresh();passport();},toast});
    if(currentPage==="passport"){
      passport();
      if(["#journal-transfer","#saved-points"].includes(location.hash) && !$("#dialog").open)page(location.hash.slice(1),false);
    }
  }).catch(()=>{
    passportRequest=null;
    retrySection($("#passport-content"),tr("Chưa mở được hộ chiếu.","Could not open the passport."),loadPassport);
  });
}
async function deferredDialog(message,request,proceed){
  modal('<div class="modal-content"><p role="status">'+safe(message)+'</p></div>');
  const status=$("#dialog-body p");
  let ready=false;
  try{ready=await request();}catch{}
  if(!status.isConnected || !$("#dialog").open)return;
  if(ready){proceed();return;}
  status.textContent=tr("Chưa tải được nội dung. Bạn có thể thử lại.","This content could not load. Please try again.");
  const retry=document.createElement("button");retry.type="button";retry.className="outline";
  retry.textContent=tr("Thử lại","Retry");retry.onclick=()=>deferredDialog(message,request,proceed);status.after(retry);
}
function openVoyage(id){
  if(voyages){voyages.open(id);return;}
  deferredDialog(tr("Đang mở chuyến thám hiểm…","Opening expedition…"),loadVoyages,()=>voyages.open(id));
}
function openField(action){
  if(fieldDesk){action(fieldDesk);return;}
  deferredDialog(tr("Đang mở chuyến thực địa…","Opening field trip…"),()=>{
    fieldRequest??=import("./field.js").then(({createFieldDesk})=>{
      fieldDesk=createFieldDesk({places,scenes,modes,safe,modal,toast,launch:p=>launch(p,{kind:"field"}),leave,
        lightChoice,pause:value=>drive?.pause(value)});
      return true;
    }).catch(()=>{fieldRequest=null;return false;});
    return fieldRequest;
  },()=>action(fieldDesk));
}
{
  const [rawPlaces, rawScenes, englishPlaces] = await Promise.all([
    readJSON("data/places.json"),
    readJSON("assets/terrain/scenes.json"),
    en ? readJSON("data/challenge-en.json").catch(() => ({})) : {},
  ]);
  sourcePlaces = rawPlaces;
  places = en ? rawPlaces.map(p => ({...p, ...englishPlaces[p.id]})) : rawPlaces;
  destinationIndex=indexDestinations(places, rawScenes);
  cameraAlbum=createCameraAlbum({places,en,safe,legacy:()=>saved.photos,modal,closeModal,view:postcard,toast});
  if(saved.photos.length)cameraAlbum.migrate();
  $("#continent-passport").setAttribute("aria-label",tr("Hộ chiếu bảy châu lục","Seven-continent passport"));
  window.addEventListener("storage",event=>{
    if(!event.key || event.key===passportImportKey || event.key.startsWith(waypointPrefix))all("[data-point-place]").forEach(paintPointButton);
    const wish=$("#detail-wish");
    if(wish && (!event.key || event.key===passportImportKey || event.key==="atlas.passport.v1/wish/"+wish.dataset.wishPlace))paintWish(wish);
    if(event.key===null || event.key.startsWith(checkpointPrefix))renderParkedTrips();
    const voyageChanged=event.key===null || event.key.startsWith(voyageCheckpointPrefix) || event.key.startsWith("atlas-voyage-v1/") || event.key==="atlas.passport.v1/import";
    if(voyageChanged)voyages?.refresh();
    if(event.key==="atlas-road-v1" && event.newValue) {
      mergeProfile(event.newValue);
      if(!drive) {paintSound();syncEngine();}
    }
    if(event.key?.startsWith(draftPrefix) && event.oldValue && event.newValue){
      try{
        const previousEdit=JSON.parse(event.oldValue)?.edit;
        if(previousEdit && previousEdit===JSON.parse(event.newValue)?.edit)return;
      }catch{}
    }
    if(currentPage==="passport" && (voyageChanged || event.key==="atlas-road-v1" || event.key.startsWith("atlas.passport.v1/") ||
      event.key.startsWith("atlas.world-challenge.v1.")||event.key.startsWith(draftPrefix)||event.key.startsWith(scorecardPrefix)))passport();
  });
  scenes = rawScenes;
  function planBadges() {
    all("[data-plan-count]").forEach((el) => {
      el.textContent = planner.count();
    });
  }
  planner = createPlanner({
    en,
    places,
    safe,
    modal,
    toast,
    changed: planBadges,
    navigate,
    launch: (p,itinerary) => launch(p, { kind: "plan",itinerary }),
  });
  planBadges();
  atlasFilters();
  new ResizeObserver(drawDeparturePreview).observe($("#preview-map"));
  showSlide(0);
  fleet();
  const updateConnection = () => {
    const section = $(".photo-dispatch");
    if (section) section.hidden = usingOfflinePack();
    document.body.classList.toggle("offline-travel", usingOfflinePack());
    syncEngine();
    renderParkedTrips();
    refreshRide?.();
  };
  updateConnection();
  window.addEventListener("online", () => {
    document.documentElement.removeAttribute("data-offline");
    updateConnection();
  });
  window.addEventListener("offline", updateConnection);
  $("#total-places").textContent = places.length + tr(" điểm đến"," destinations");
  photoIndex=readJSON("data/roadview-index.json").then(data=>{
    photoRoutes=data;photoAtlas();
    const gallery=$(".photo-dispatch");if(gallery)gallery.hidden=usingOfflinePack();
  }).catch(()=>{});
  panoIndex=readJSON("data/panoramas.json").then(data=>{panos=data;}).catch(()=>{});
  loadVoyages();
  coreReady=true;
  openURL(false);
}
