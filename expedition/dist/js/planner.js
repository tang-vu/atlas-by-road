import { icon } from "./icons.js";
import { shorterOrder } from "./itinerary-geo.js";
import { endpointsTitle, kmText, linkedLeg, setLinkedLeg, showTripOverview } from "./itinerary-overview.js";
import { createItineraryLibrary } from "./itinerary-library.js";
import { showItineraryShelf } from "./itinerary-shelf-view.js";
import { showTripTransfer } from "./itinerary-transfer-view.js";

const titleLimit = 72;
const noteLimit = 200;
const byteLimit = 4000;
const utf8 = new TextEncoder();

function cleanText(value) {
  return value.normalize("NFC").replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim();
}

function storyFor(stops, title, notes) {
  const text = typeof title === "string" ? cleanText(title) : "";
  const entries = [];
  for (const id of stops) {
    const value = notes && Object.hasOwn(notes, id) ? notes[id] : null;
    if (typeof value !== "string") continue;
    const note = cleanText(value);
    if (note && note.length <= noteLimit) entries.push([id, note]);
  }
  return { title: text.length <= titleLimit ? text : "", notes: Object.fromEntries(entries) };
}

export function encodeStory(story) {
  if (!story.title && !Object.keys(story.notes).length) return "";
  const bytes = utf8.encode(JSON.stringify(story));
  if (bytes.length > byteLimit) throw new RangeError("story-size");
  return "1." + btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeStory(payload, stops) {
  if (payload == null) return { title: "", notes: {} };
  if (typeof payload !== "string" || payload.length > 2 + Math.ceil(byteLimit * 4 / 3) ||
      !/^1\.[A-Za-z0-9_-]+$/.test(payload)) throw new Error("story-format");
  const bytes = Uint8Array.from(atob(payload.slice(2).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!value || typeof value !== "object" || typeof value.title !== "string" || value.title.length > titleLimit ||
      !value.notes || typeof value.notes !== "object" || Array.isArray(value.notes) ||
      Object.keys(value).some(k => k !== "title" && k !== "notes") ||
      Object.entries(value.notes).some(([id, note]) => !stops.includes(id) || typeof note !== "string" || note.length > noteLimit)) {
    throw new Error("story-fields");
  }
  return storyFor(stops, value.title, value.notes);
}

function knownStops(ids,catalog) {
  return Array.isArray(ids) ? [...new Set(ids.filter(id => catalog.has(id)))] : [];
}

export function normalizeItinerary(data,catalog) {
  const stops=knownStops(data.stops,catalog);
  return {stops,done:knownStops(data.done,catalog).filter(id=>stops.includes(id)),...storyFor(stops,data.title,data.notes)};
}

export function createPlanner({ places, modal, safe, toast, launch, navigate, changed, en = false }) {
  const t = (vi, english) => en ? english : vi;
  const catalog = new Map(places.map(p => [p.id, p]));
  const maxTripLength = places.reduce((length, p) => length + p.id.length + 1, 0);
  const empty = () => ({ stops: [], done: [], title: "", notes: {} });
  const storageFor=name=>{try{return globalThis[name]}catch{return null}};
  const normalize=data=>normalizeItinerary(data,catalog);
  const library=createItineraryLibrary({storage:storageFor("localStorage"),session:storageFor("sessionStorage"),normalize});
  let state=library.current(), driving=null;
  function read(){state=library.current()}
  function warnSession() {
    toast(t("Lịch trình chỉ còn trong thẻ này. Mở bộ sưu tập để tải tệp lưu tiến độ.",
      "This itinerary is held in this tab. Download a file from your library to keep your progress."));
  }
  function save(stops, done, story = state, id=library.id) {
    const updated = {
      stops, done: done.filter(id => stops.includes(id)),
      ...storyFor(stops, stops.length ? story.title : "", story.notes),
    };
    if(!library.save(id,updated))warnSession();
    if(id===library.id)state=updated;
    changed();
  }
  function toggle(id) {
    if (!catalog.has(id)) return;
    read();
    const { stops, done } = state;
    save(stops.includes(id) ? stops.filter(s => s !== id) : [...stops, id], done);
  }
  function next(plan=state) {
    return catalog.get(plan.stops.find(id => !plan.done.includes(id)));
  }
  function samePlan(stops, story, plan=state) {
    return stops.length === plan.stops.length && story.title === plan.title &&
      stops.every((id, i) => id === plan.stops[i] && (story.notes[id] || "") === (plan.notes[id] || ""));
  }
  function matching(stops,story) {
    const entries=library.entries();
    return entries.find(entry=>entry.id===library.id && samePlan(stops,story,entry.plan)) ??
      entries.find(entry=>samePlan(stops,story,entry.plan));
  }
  function placePicker(place,back) {
    const rows=library.entries().filter(entry=>entry.id!==library.id);
    modal('<div id="trip-place-picker" class="modal-content"><h2>'+t("Thêm vào lịch trình khác","Add to another trip")+
      '</h2><p></p><div class="trip-picker-rows"></div><button id="trip-picker-back" class="outline">'+
      t("Trở về địa danh","Back to place")+'</button><div role="status"></div></div>');
    const panel=document.querySelector("#trip-place-picker");
    panel.querySelector("p").textContent=place.name;
    for(const {id,plan} of rows) {
      const line=document.createElement("div"),name=document.createElement("b"),button=document.createElement("button");
      name.textContent=plan.title || endpointsTitle(plan.stops.map(s=>catalog.get(s))) || t("Lịch trình mới","New itinerary");
      button.type="button";button.className="outline";button.dataset.addToTrip=id;
      function paint(contains){
        button.disabled=contains;
        button.textContent=contains?t("Đã có","Added"):t("Thêm","Add");
        button.setAttribute("aria-label",button.textContent+" · "+name.textContent);
      }
      paint(plan.stops.includes(place.id));
      button.onclick=()=>{
        const latest=library.get(id);
        if(!latest){line.remove();panel.querySelector('[role="status"]').textContent=t("Lịch trình này đã được xóa.","This trip has been removed.");return;}
        if(!latest.stops.includes(place.id))save([...latest.stops,place.id],latest.done,latest,id);
        paint(true);
        panel.querySelector('[role="status"]').textContent=t("Đã thêm vào ","Added to ")+name.textContent;
      };
      line.append(name,button);panel.querySelector(".trip-picker-rows").append(line);
    }
    panel.querySelector("#trip-picker-back").onclick=back;
  }
  function shelf() {
    read();
    showItineraryShelf({modal,en,places,entries:library.entries(),activeId:library.id,
      onTransfer(){showTripTransfer({modal,library,catalog,normalize,en,onBack:shelf,onChange(){read();changed();}});},
      onOpen(id){
        if(!library.select(id)){shelf();return;}
        read();changed();open();
      },
      onNew(){
        const blank=library.entries().find(entry=>!entry.plan.stops.length);
        if(blank)library.select(blank.id);
        else if(!library.create(empty()).durable)warnSession();
        read();changed();open();
      },
      onRemove(id,expected){
        const result=library.remove(id,expected);
        if(result.removed && driving?.id===id)driving=null;
        read();changed();shelf();
        if(!result.removed)toast(result.durable===false ?
          t("Trình duyệt chưa xóa được lịch trình.","The browser could not remove this itinerary.") :
          t("Lịch trình đã thay đổi. Hãy xem lại trước khi xóa.","The itinerary changed. Review it before removing it."));
      }, onBack:()=>open()
    });
  }
  function reviewOrder() {
    const snapshot=state, originalId=library.id;
    const suggestion=shorterOrder(snapshot.stops.map(id=>catalog.get(id)),snapshot.done);
    if(!suggestion) {
      document.querySelector("#plan-order-status").textContent=t(
        "Không tìm được thứ tự nào rút ngắn ít nhất 1 km khi giữ các điểm cố định.",
        "No order found saves at least 1 km with these stops fixed.");
      return;
    }
    const proposed=suggestion.places.map(place=>place.id);
    const rows=suggestion.places.map((place,index)=>{
      const from=snapshot.stops.indexOf(place.id);
      let label=from===index ? "" : t("Trước đây là điểm ","Previously stop ")+(from+1);
      if(snapshot.done.includes(place.id))label=t("Đã hoàn thành","Completed");
      return '<li><b>'+safe(place.name)+'</b>'+(label?'<small>'+label+'</small>':'')+'</li>';
    }).join("");
    modal('<div class="modal-content plan-panel" id="plan-order-preview"><h2>'+t("Xem thứ tự đề xuất","Review suggested order")+
      '</h2><p>'+t("Giữ nguyên điểm đầu, điểm cuối và vị trí các điểm đã hoàn thành.",
        "The first, last and completed stops keep their positions.")+
      '</p><p class="order-distance"><b>'+kmText(suggestion.before,en)+' → '+kmText(suggestion.after,en)+'</b><br>'+
      t("Rút ngắn ","Saves ")+kmText(suggestion.before-suggestion.after,en)+t(" đường chim bay."," in great-circle distance.")+
      '</p><section class="trip-overview"></section><ol class="order-preview-list">'+rows+
      '</ol><div class="plan-actions"><button class="primary" id="plan-order-apply">'+t("Dùng thứ tự này","Use this order")+
      '</button><button class="outline" id="plan-order-cancel">'+t("Giữ thứ tự cũ","Keep current order")+'</button></div></div>');
    showTripOverview(document.querySelector("#plan-order-preview .trip-overview"),suggestion.places,en);
    document.querySelector("#plan-order-cancel").onclick=()=>{open();document.querySelector("#plan-shorten")?.focus()};
    document.querySelector("#plan-order-apply").onclick=()=>{
      read();
      const matches=library.id===originalId && samePlan(snapshot.stops,snapshot) && state.done.length===snapshot.done.length &&
        snapshot.done.every(id=>state.done.includes(id));
      if(matches)save(proposed,state.done);
      open();
      if(!matches)toast(t("Lịch trình đã đổi. Hãy xem lại thứ tự mới.","Your itinerary changed. Review its latest order."));
      document.querySelector("#plan-shorten")?.focus();
    };
  }
  function edit() {
    const snapshot = state;
    const originalId=library.id;
    const rows = snapshot.stops.map(id =>
      '<label>' + safe(catalog.get(id).name) + '<textarea rows="2" maxlength="' + noteLimit +
      '" data-story-stop="' + safe(id) + '"></textarea></label>').join("");
    modal('<div class="modal-content plan-panel"><h2>' + t("Viết câu chuyện hành trình", "Write your travel story") +
      '</h2><p>' + t("Đặt tên và thêm một điều bạn muốn người đi cùng nhìn thấy ở mỗi chặng. Có thể bỏ trống bất kỳ ô nào.",
        "Give the trip a name and share something to look for at each stop. Every field is optional.") +
      '</p><form id="plan-story-editor"><label>' + t("Tên hành trình", "Trip title") +
      '<input id="plan-title" type="text" maxlength="' + titleLimit + '"></label>' + rows +
      '<p id="plan-error" role="status"></p><div class="plan-actions"><button class="primary" type="submit">' +
      t("Lưu câu chuyện", "Save story") + '</button><button class="outline" type="button" id="plan-cancel">' +
      t("Quay lại", "Go back") + '</button></div></form></div>');
    const editor = document.querySelector("#plan-story-editor");
    const title = editor.querySelector("#plan-title");
    const inputs = [...editor.querySelectorAll("[data-story-stop]")];
    title.value = snapshot.title;
    for (const input of inputs) input.value = snapshot.notes[input.dataset.storyStop] || "";
    for (const field of [title, ...inputs]) {
      field.parentElement.style.cssText = "display:grid;gap:6px;margin:15px 0;color:var(--text)";
      field.style.cssText = "width:100%;min-width:0;box-sizing:border-box;padding:10px;color:inherit;background:var(--bg);border:1px solid var(--edge);border-radius:5px;font:inherit;resize:vertical";
    }
    editor.onsubmit = event => {
      event.preventDefault();
      const error = editor.querySelector("#plan-error");
      read();
      if (library.id!==originalId || !samePlan(snapshot.stops, snapshot)) {
        error.textContent = t("Lịch trình đã đổi ở một thẻ khác. Hãy quay lại để mở bản mới.",
          "Your itinerary changed in another tab. Go back to open the latest version.");
        return;
      }
      const notes = Object.fromEntries(inputs.map(input => [input.dataset.storyStop, input.value]));
      const story = storyFor(snapshot.stops, title.value, notes);
      try { encodeStory(story); } catch {
        error.textContent = t("Câu chuyện quá dài để chia sẻ bằng liên kết. Hãy rút ngắn vài ghi chú.",
          "This story is too long to share in a link. Shorten a few notes.");
        return;
      }
      save(state.stops, state.done, story);
      open();
      document.querySelector("#plan-edit")?.focus();
    };
    editor.querySelector("#plan-cancel").onclick = () => {
      open();
      document.querySelector("#plan-edit")?.focus();
    };
    title.focus();
  }
  function open(shared, payload, legParam) {
    read();
    const originalId=library.id;
    const preview = shared != null;
    let stops, story;
    try {
      if (preview && (typeof shared !== "string" || shared.length > maxTripLength))
        throw new Error("trip-size");
      stops = preview ? shared.split(",") : state.stops;
      if (preview && (stops.length > catalog.size || knownStops(stops,catalog).length !== stops.length))
        throw new Error("stops");
      story = preview ? decodeStory(payload, stops) : state;
    } catch {
      modal('<div class="modal-content"><h2>' + t("Liên kết lịch trình chưa hợp lệ", "This itinerary link is invalid") +
        '</h2><p>' + t("Hãy kiểm tra lại liên kết đã nhận.", "Check that you have the complete link.") +
        '</p><button class="primary" data-nav="atlas">' + t("Mở bản đồ", "Open map") + '</button></div>');
      return;
    }
    const rows = stops.map((id, i) => {
      const p = catalog.get(id);
      const button = (action, label, symbol, disabled = false) =>
        '<button class="plan-tool" data-plan-action="' + action + '" aria-label="' + label + " " + safe(p.name) +
        '" ' + (disabled ? "disabled" : "") + ">" + symbol + "</button>";
      const controls = preview ? "" : '<div class="plan-tools">' +
        button("up", t("Xếp sớm hơn", "Move up"), "↑", i === 0) +
        button("down", t("Xếp muộn hơn", "Move down"), "↓", i === stops.length - 1) +
        button("remove", t("Bỏ điểm", "Remove"), icon("close")) + "</div>";
      return '<li data-stop="' + safe(id) + '"><div class="plan-thumb"><img src="assets/place-cards/' + safe(id) +
        '.webp" alt=""><i aria-hidden="true">'+(i+1)+'</i></div><span><b>' + safe(p.name) + "</b><small>" + safe(p.country) +
        (!preview && state.done.includes(id) ? t(" · Đã hoàn thành", " · Completed") : "") +
        '</small><small data-plan-note style="overflow-wrap:anywhere" hidden></small></span>' + controls + "</li>";
    }).join("");
    const allDone = stops.length && !next();
    const launchLabel = state.done.length ? allDone ? t("Đi lại từ đầu", "Start again") :
      t("Tiếp tục lịch trình", "Continue itinerary") : t("Khởi hành", "Set off");
    const existing=preview && matching(stops,story);
    const canShorten=!preview && stops.slice(1,-1).filter(id=>!state.done.includes(id)).length>=2;
    const displayedPlaces=stops.map(id=>catalog.get(id));
    const defaultTitle = preview ? endpointsTitle(displayedPlaces) : t("Lịch trình của tôi", "My itinerary");
    const continents = new Set(stops.map(id => catalog.get(id).continent)).size;
    const summary = preview
      ? continents + t(" châu lục", continents === 1 ? " continent" : " continents")
      : state.done.length + t(" chặng đã hoàn thành", state.done.length === 1 ? " stop completed" : " stops completed");
    modal('<div class="modal-content plan-panel" data-plan-mode="' + (preview ? "preview" : "local") +
      '"><span class="eyebrow">' + (preview ? t("LỊCH TRÌNH ĐƯỢC CHIA SẺ", "SHARED ITINERARY") : t("SỔ HÀNH TRÌNH", "TRAVEL JOURNAL")) +
      '</span><h2 id="plan-heading" style="overflow-wrap:anywhere">' + safe(defaultTitle) + '</h2>' +
      (stops.length ? "<p>" + stops.length + t(" điểm đến · ", stops.length === 1 ? " destination · " : " destinations · ") + summary +
        '</p><section class="trip-overview"></section><ol class="plan-list">' + rows + "</ol>" :
        "<p>" + t("Chọn một địa danh trên bản đồ rồi nhấn “Thêm vào lịch trình”. Các chặng sẽ được lưu trên trình duyệt này.",
          "Open a place on the map and add it to your itinerary. Your stops are saved in this browser.") +
          '</p><p><a href="./?trip=mount-fuji,bora-bora,grand-canyon&amp;lang='+(en?"en":"vi")+'">'+
          t("Xem thử lịch trình xuyên Thái Bình Dương","Preview a Pacific itinerary")+'</a></p>') +
      '<div class="plan-actions">' + (stops.length ? '<button class="primary" id="plan-start">' +
        icon(preview ? "passport" : "play") + (preview ? existing ? t("Mở bản đã lưu", "Open saved itinerary") :
          t("Lưu vào bộ sưu tập", "Save to my trips") : launchLabel) + "</button>" : "") +
      (!preview ? '<button class="outline" data-nav="atlas">' + t("Chọn điểm đến", "Choose a destination") + "</button>" +
        (stops.length ? '<button class="outline" id="plan-edit">' + t("Sửa tên và ghi chú", "Edit title and notes") +
          '</button><button class="outline" id="plan-share">' + t("Chia sẻ liên kết", "Share link") + "</button>" : "") +
        (canShorten?'<button class="outline" id="plan-shorten">'+t("Tìm thứ tự ngắn hơn","Find a shorter order")+'</button>':"") : "") +
      '</div><p id="plan-order-status" role="status"></p><div id="plan-link"></div></div>');
    const libraryButton=document.createElement("button");
    libraryButton.type="button";libraryButton.id="plan-library";libraryButton.className="text-btn";
    libraryButton.textContent=t("Bộ sưu tập lịch trình","My saved trips");
    libraryButton.onclick=shelf;
    document.querySelector("#plan-heading").after(libraryButton);
    let overview;
    if(stops.length) {
      const focusedPair=library.pair(originalId);
      const initial=preview ? linkedLeg(legParam,stops.length) :
        Math.max(0,stops.findIndex((id,i)=>id===focusedPair[0] && stops[i+1]===focusedPair[1]));
      overview=showTripOverview(document.querySelector(".plan-panel .trip-overview"),displayedPlaces,en,{
        initial,onChange(index){
          if(preview)history.replaceState(history.state,"",setLinkedLeg(new URL(location.href),index));
          else {
            library.setPair(originalId,stops.slice(index,index+2));
            const input=document.querySelector("#plan-link input"),print=document.querySelector("#plan-link a");
            if(input)input.value=setLinkedLeg(new URL(input.value),index).href;
            if(print)print.href=setLinkedLeg(new URL(print.href),index).href;
          }
        }
      });
    }
    document.querySelector("#plan-shorten")?.addEventListener("click",reviewOrder);
    // Render the author's words verbatim after the app localizes the surrounding interface.
    if (story.title) {
      document.querySelector("#plan-heading").textContent = story.title;
      document.querySelector("#dialog")?.setAttribute("aria-label", story.title);
    }
    for (const node of document.querySelectorAll("[data-plan-note]")) {
      const note = story.notes[node.closest("[data-stop]").dataset.stop];
      if (note) { node.textContent = note; node.hidden = false; }
    }
    document.querySelector("#plan-edit")?.addEventListener("click", edit);
    document.querySelector(".plan-list")?.addEventListener("click", event => {
      const btn = event.target.closest("[data-plan-action]");
      if (!btn) return;
      read();
      if(library.id!==originalId || !samePlan(stops,story)){open();return;}
      const id = btn.closest("[data-stop]").dataset.stop;
      const order = [...state.stops], i = order.indexOf(id);
      if (i < 0) return;
      const action = btn.dataset.planAction;
      if (action === "remove") order.splice(i, 1);
      else {
        const j = i + (action === "up" ? -1 : 1);
        if (j < 0 || j >= order.length) return;
        [order[i], order[j]] = [order[j], order[i]];
      }
      save(order, state.done);
      open();
      const remaining = document.querySelector('[data-stop="' + id + '"]') ||
        document.querySelectorAll("[data-stop]")[Math.min(i, order.length - 1)];
      (remaining?.querySelector('[data-plan-action="' + action + '"]:enabled') ||
        remaining?.querySelector("button:enabled") || document.querySelector(".plan-actions button"))?.focus();
    });
    const start = document.querySelector("#plan-start");
    if (start) start.onclick = async () => {
      if (preview) {
        const adopt=()=>{
          if(!start.isConnected || !document.querySelector("#dialog")?.open)return false;
          const stored=matching(stops,story);
          if(stored)library.select(stored.id);
          else if(!library.create({stops:[...stops],done:[],...story}).durable)warnSession();
          library.setPair(library.id,stops.slice(overview.selected,overview.selected+2));
          return true;
        };
        start.disabled=true;
        let applied;
        try{applied=navigator.locks ? await navigator.locks.request("atlas-itinerary-adoption",adopt) : adopt();}
        catch{applied=adopt();}
        if(!applied){start.disabled=false;return;}
        read();changed();
        const url = new URL("./", location.href);
        if (en) url.searchParams.set("lang", "en");
        url.hash = "atlas";
        history.replaceState(null, "", url);
        navigate("atlas");
        open();
        return;
      }
      read();
      if(library.id!==originalId || !samePlan(stops,story)){open();return;}
      if (!next()) save(stops, []);
      driving={id:library.id};
      launch(next(),driving);
    };
    const share = document.querySelector("#plan-share");
    if (share) share.onclick = async () => {
      const url = new URL("./", location.href);
      url.searchParams.set("trip", stops.join(","));
      setLinkedLeg(url,overview.selected);
      let encoded;
      try { encoded = encodeStory(storyFor(stops, story.title, story.notes)); } catch {
        toast(t("Hãy rút ngắn ghi chú trước khi chia sẻ.", "Shorten your notes before sharing."));
        return;
      }
      if (encoded) url.searchParams.set("story", encoded);
      if (en) url.searchParams.set("lang", "en");
      const box = document.querySelector("#plan-link");
      box.innerHTML = '<label>' + t("Liên kết lịch trình", "Itinerary link") + '<input type="text" readonly></label>';
      const input = box.querySelector("input");
      input.value = url.href;
      const sheet = new URL("trail-card.html", location.href);
      sheet.search = url.search;
      const print = document.createElement("a");
      print.href = sheet.href;
      print.target = "_blank";
      print.rel = "noopener";
      print.className = "outline";
      print.textContent = t("Mở thẻ hành trình để in (QR)", "Open printable trail card (QR)");
      box.append(print);
      try {
        await navigator.clipboard.writeText(url.href);
        toast(t("Đã sao chép liên kết lịch trình.", "Itinerary link copied."));
      } catch {
        input.focus();
        input.select();
      }
    };
  }
  window.addEventListener("storage", event => {
    if(!library.acceptsEvent(event.key))return;
    if(event.newValue===null && (event.key===null || library.deletedTrip(event.key)===driving?.id))driving=null;
    if(event.newValue===null && library.deletedTrip(event.key)===library.id)library.select(library.entries()[0]?.id ?? "original");
    read();
    changed();
    if (document.querySelector('#dialog[open] #itinerary-library') && !document.querySelector('#library-confirm-remove'))shelf();
    else if (document.querySelector('#dialog[open] [data-plan-mode="local"]')) open();
    else if (document.querySelector('#dialog[open] [data-plan-mode="preview"]')) {
      const params = new URLSearchParams(location.search);
      if (params.has("trip")) open(params.get("trip"), params.get("story"),params.get("leg"));
    }
  });
  return {
    open, shelf, toggle, next, placePicker,
    hasOtherTrips:()=>library.entries().some(entry=>entry.id!==library.id),
    runIncludes:(run,id)=>run===driving && !!library.get(run.id)?.stops.includes(id),
    nextFor:run=>{const plan=run===driving && library.get(run.id);return plan?next(plan):undefined},
    count: () => state.stops.length,
    has: id => state.stops.includes(id),
    title: () => state.title,
    noteFor(id,run) {
      const plan=run ? (run===driving && library.get(run.id)) : state;
      return plan?.notes?.[id] || "";
    },
    complete(id,run) {
      if(run && run!==driving)return;
      const target=run?.id ?? library.id, plan=library.get(target);
      if(!plan || !plan.stops.includes(id))return;
      if(!plan.done.includes(id)) {
        plan.done=[...plan.done,id];
        save(plan.stops,plan.done,plan,target);
      }
      return next(plan);
    },
  };
}
