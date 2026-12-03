import { encodeStory } from "./planner.js";
import { passportLog } from "./passport-log.js";

const keyFor = (voyage, stop) => "atlas-voyage-v1/" + voyage.id + "/" + stop.place;
const progressInMemory = new Set();
const q = selector => document.querySelector(selector);

export function createVoyages({ catalog, getPlace, scenes, en, safe, modal, launch, leave, pause, lightChoice, toast, driveJournal }) {
  const text = (vi, english) => en ? english : vi;
  const title = v => en ? v.enTitle : v.title;
  const description = v => en ? v.enDescription : v.description;
  const name = s => en ? s.enPlace || getPlace(s.place).name : getPlace(s.place).name;
  const note = s => en ? s.enNote : s.note;
  const button = q("#voyage-sighting");
  let active, storageAvailable = true;
  const seen = (v, stop) => {
    const key = keyFor(v, stop);
    return progressInMemory.has(key) || passportLog.sawLookout(v.id,stop.place);
  };
  const count = v => v.stops.filter(s => seen(v, s)).length;
  const nextStop = v => v.stops.findIndex(s => !seen(v, s));
  const legKey = (v, s) => v.id + "/" + s.place;
  const goalFor = s => scenes[s.place].vehicle === "plane" ? 180 : 65;
  const parkedAt = (v, s) => s && driveJournal.read(legKey(v, s), scenes[s.place]);
  function progressLabel(stop, parked) {
    if (!parked) return "";
    const goal = goalFor(stop);
    return name(stop) + " · " + Math.min(goal, Math.floor(parked.state.survey.meters)) + " / " + goal + " m";
  }
  function href(v) {
    const url = new URL("./", location.href);
    url.searchParams.set("voyage", v.id);
    url.searchParams.set("lang", en ? "en" : "vi");
    return url;
  }
  function card(v) {
    const first = getPlace(v.stops[0].place);
    return '<a class="voyage-card" href="' + safe(href(v).href) + '"><img loading="lazy" alt="" src="' +
      'assets/place-cards/'+safe(first.id)+'.webp"><div><h3>' + safe(title(v)) + '</h3><p>' +
      v.stops.map(s => safe(name(s))).join(" · ") + '</p><small data-voyage-progress="' + safe(v.id) + '" hidden></small></div></a>';
  }
  function refresh() {
    for (const label of document.querySelectorAll("[data-voyage-progress]")) {
      const v = catalog.find(story => story.id === label.dataset.voyageProgress);
      if (!v) continue;
      const stop = v.stops[nextStop(v)];
      const partial = progressLabel(stop, parkedAt(v, stop));
      label.hidden = !partial;
      label.textContent = partial ? text("Tiếp tục ở ", "Continue at ") + partial : "";
    }
  }
  function gallery() {
    q("#voyage-grid").innerHTML = catalog.length ? catalog.map(card).join("") :
      '<p>' + text("Chưa tải được bộ hành trình.","The expeditions haven’t loaded.") + ' <a href="">' +
      text("Tải lại","Reload") + '</a></p>';
    refresh();
  }
  function journal() {
    const entries = catalog.map(v => {
      const recorded = count(v), stop = v.stops[nextStop(v)];
      const partial = progressLabel(stop, parkedAt(v, stop));
      if (!recorded && !partial) return "";
      return '<a href="' + safe(href(v).href) + '"><b>' + safe(title(v)) +
        '</b><span>' + recorded + '/' + v.stops.length + ' ' + text("điểm đã ghi","sightings") +
        (partial ? ' · ' + safe(partial) : '') + '</span></a>';
    }).join("");
    if (!entries) return "";
    return '<section class="voyage-journal"><h2>' + text("Nhật ký thám hiểm","Expedition journal") +
      '</h2>' + entries + '</section>';
  }
  function reset() {
    active = null;
    button.hidden = true;
    button.disabled = true;
  }
  function start(v) {
    const index = nextStop(v);
    if (index < 0) { if (active) leave(); open(v.id); return; }
    const stop = v.stops[index];
    const p = getPlace(stop.place);
    const checkpoint = parkedAt(v, stop)?.state;
    const engine = q('.voyage-options [data-trip-engine]')?.dataset.tripEngine ?? checkpoint?.preferredEngine ?? checkpoint?.engine;
    active = { v, index, goal:goalFor(stop), meters:0 };
    button.hidden = false;
    progress(checkpoint?.survey.meters);
    launch(p, {kind:"voyage", voyageId:v.id, engine, preferred:engine, checkpoint,
      voyageWriter:driveJournal.begin(legKey(v, stop), scenes[p.id])});
  }
  function progress(meters) {
    if (!active) return;
    active.meters = Math.min(active.goal, Math.max(active.meters, Math.floor(meters || 0)));
    button.disabled = active.meters < active.goal;
    const label = button.disabled ? text("Điểm quan sát","Lookout") + " · " + active.meters + " / " + active.goal + " m"
      : text("Mở điểm quan sát","Open lookout");
    if (button.textContent !== label) button.textContent = label;
  }
  function open(id) {
    const v = catalog.find(story => story.id === id);
    if (!v) {
      modal('<div class="modal-content"><h2>' + text("Chưa tìm thấy hành trình","Voyage unavailable") +
        '</h2><a class="primary" href="./' + (en ? '?lang=en' : '?lang=vi') + '#voyages">' + text("Xem các chuyến khác","Browse voyages") + '</a></div>');
      return;
    }
    const recorded = count(v);
    let index = nextStop(v);
    const complete = index < 0;
    if (complete) index = 0;
    const target = v.stops[index];
    const parked = !complete && parkedAt(v, target);
    const continuing = recorded || parked;
    const remix = new URL("./", location.href);
    remix.searchParams.set("trip", v.stops.map(s => s.place).join(","));
    remix.searchParams.set("story", encodeStory({ title: title(v), notes: Object.fromEntries(v.stops.map(s => [s.place,note(s)])) }));
    remix.searchParams.set("lang", en ? "en" : "vi");
    modal('<div class="voyage-cover"><img src="' + safe(getPlace(target.place).image) +
      '" alt=""></div><div class="modal-content voyage-panel"><span class="eyebrow">' +
      text("NHẬT KÝ THÁM HIỂM","EXPEDITION JOURNAL") + ' · ' + recorded + '/' + v.stops.length + '</span><h2>' +
      safe(title(v)) + '</h2><p>' + safe(description(v)) + '</p>' +
      (complete ? '<button id="voyage-postcard" class="primary">' + text("Tải bưu thiếp hành trình","Download voyage postcard") + '</button>' :
        '<button id="voyage-start" class="primary">' + text(continuing ? "Tiếp tục ở " : "Khởi hành tại ", continuing ? "Continue at " : "Set out for ") + safe(name(target)) + '</button>') +
      '<p class="voyage-hint">' + (complete ? text("Ba điểm quan sát đã được ghi vào nhật ký của bạn.","All three sightings are in your journal.")
        : parked ? safe(progressLabel(target, parked)) + ' · ' + (parked.durable ? text("Đã lưu trên thiết bị này.", "Saved on this device.") : text("Đã lưu trong lần mở này.", "Saved for this visit."))
        : text("Trợ lái đưa bạn đến điểm quan sát đầu tuyến. Bạn có thể tự cầm lái bất cứ lúc nào.",
          "Cruise follows the route to a lookout. Take the controls whenever you like.")) + '</p>' +
      '<ol class="voyage-list">' + v.stops.map((s, i) => {
        const done = seen(v, s);
        return '<li><div><b>' + safe(name(s)) + '</b><small>' + safe(en ? s.enCountry || "" : getPlace(s.place).country) +
          '</small></div>' + (done ? '<button data-revisit="' + i + '" class="text-btn">' + text("Đã ghi · Xem lại","Recorded · Revisit") +
          '</button>' : '<span>' + (i === index ? text("Chặng kế tiếp","Up next") : text("Chặng " + (i + 1),"Leg " + (i + 1))) + '</span>') + '</li>';
      }).join("") + '</ol><details class="voyage-options"><summary>' + text("Tùy chọn hành trình","Travel options") + '</summary>' +
      lightChoice("voyage", parked?.state?.preferredEngine ?? parked?.state?.engine) + '</details><div class="voyage-share"><button id="voyage-share" class="outline">' +
      text("Gửi hành trình này","Share this voyage") + '</button><a id="voyage-remix" href="' + safe(remix.href) + '">' +
      text("Tạo phiên bản của bạn","Make your own version") + '</a><a href="./' + (en ? '?lang=en' : '?lang=vi') + '#voyages">' +
      text("Chọn chuyến khác","Browse voyages") + '</a></div><div id="voyage-link"></div></div>');
    if (!complete) q("#voyage-start").onclick = () => start(v);
    for (const b of document.querySelectorAll("[data-revisit]")) b.onclick = () => readStop(v, Number(b.dataset.revisit), false);
    if (complete) q("#voyage-postcard").onclick = () => postcard(v);
    q("#voyage-share").onclick = async () => {
      const panel = q("#voyage-link");
      const url = href(v).href;
      try {
        if (navigator.share) { await navigator.share({title:title(v), url}); return; }
        await navigator.clipboard.writeText(url);
        toast(text("Đã sao chép liên kết.","Voyage link copied."));
      } catch (error) {
        if (error.name === "AbortError" || !panel.isConnected) return;
        panel.innerHTML = '<label>' + text("Liên kết hành trình","Voyage link") + '<input readonly></label>';
        panel.querySelector("input").value = url;
        panel.querySelector("input").select();
      }
    };
  }
  function readStop(v, index, traveling) {
    const stop = v.stops[index], p = getPlace(stop.place);
    const next = nextStop(v);
    const action = traveling && next >= 0;
    const back = () => { if (traveling) leave(); open(v.id); };
    modal('<div class="voyage-cover"><img src="' + safe(p.image) + '" alt="' + safe(name(stop)) + '"></div>' +
      '<div class="modal-content voyage-panel"><span class="eyebrow">' + safe(title(v)) + ' · ' + (index + 1) + '/' +
      v.stops.length + '</span><h2>' + safe(name(stop)) + '</h2><p class="sighting-note">' + safe(note(stop)) +
      '</p><a href="' + safe(stop.source) + '" target="_blank" rel="noopener">' + safe(stop.sourceName) + '</a> · <a href="credits.html#' +
      safe(stop.place) + '" target="_blank" rel="noopener">' + text("Nguồn ảnh","Photo credit") + '</a><p>' +
      (storageAvailable ? text("Đã ghi vào nhật ký trên thiết bị.","Recorded in this device’s journal.") :
        text("Nhật ký được giữ trong lần mở này. Bộ nhớ thiết bị chưa khả dụng.","This visit is saved for this session. Device storage is unavailable.")) +
      '</p><button class="primary" id="voyage-forward">' +
      (action ? text("Đi tiếp đến ","Travel to ") + safe(name(v.stops[next])) : text("Xem nhật ký hành trình","View voyage journal")) +
      '</button>' + (action ? '<button class="text-btn" id="voyage-rest">' + text("Dừng tại đây","Stop here") + '</button>' : '') + '</div>', back);
    q("#voyage-forward").onclick = action ? () => start(v) : back;
    if (action) q("#voyage-rest").onclick = back;
  }
  function record() {
    if (!active || active.meters < active.goal || active.recorded) return;
    active.recorded = true;
    pause(true);
    const {v, index} = active, key = keyFor(v, v.stops[index]);
    progressInMemory.add(key);
    storageAvailable = passportLog.recordLookout(v.id,v.stops[index].place,new Date().toISOString());
    driveJournal.begin(legKey(v, v.stops[index]), scenes[v.stops[index].place]).finish();
    readStop(v, index, true);
  }
  button.onclick = record;
  async function postcard(v) {
    const control = q("#voyage-postcard");
    control.disabled = true;
    try {
      const { voyagePostcard } = await import("./voyage-postcard.js");
      const blob = await voyagePostcard({ v, getPlace, name, title: title(v), en });
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = "atlas-" + v.id + ".png"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch { toast(text("Chưa tạo được bưu thiếp. Hãy thử lại.","Could not create the postcard. Try again.")); }
    finally { control.disabled = false; }
  }
  return { gallery, refresh, open, journal, reset, progress, active: () => active,
    finish() { if (!active) return false; progress(active.goal); record(); return true; } };
}
