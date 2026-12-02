import { endpointsTitle } from "./itinerary-overview.js";
import { icon } from "./icons.js";

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className, text, action) {
  const control = element("button", className, text);
  control.type = "button";
  control.onclick = action;
  return control;
}

function glyph(name) {
  const span = element("span", "shelf-icon");
  span.innerHTML = icon(name);
  return span;
}

function searchText(value) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").trim();
}

export function showItineraryShelf({ modal, entries, activeId, places, en, onOpen, onNew, onRemove, onBack, onTransfer }) {
  const t = (vi, english) => en ? english : vi;
  const heading = t("Lịch trình của tôi", "My itineraries");
  // The main dialog takes its accessible name from the initial h2.
  modal('<section class="modal-content" id="itinerary-library"><h2>' + heading + '</h2></section>');
  const root = document.getElementById("itinerary-library");
  const title = root.querySelector("h2");
  const byId = new Map(places.map(place => [place.id, place]));
  const back = button("shelf-back", t("Về lịch trình đang mở", "Back to current itinerary"), () => onBack());
  back.id = "library-back";
  back.prepend(glyph("left"));
  const create = button("shelf-new", t("Tạo lịch trình", "New itinerary"), () => onNew());
  create.id = "library-new";
  const head = element("header", "shelf-heading");
  head.append(title, create);
  const transfer = button("outline", t("Chuyển lịch trình sang thiết bị khác", "Move itineraries between devices"), onTransfer);
  transfer.id = "library-transfer";
  root.append(back, head, transfer);

  const list = element("ul", "shelf-trips");
  list.setAttribute("aria-label", heading);
  const rows = [];
  let pending;

  function dismiss(restoreFocus = false) {
    if (!pending) return;
    const { panel, trigger } = pending;
    pending = undefined;
    panel.remove();
    trigger.setAttribute("aria-expanded", "false");
    trigger.removeAttribute("aria-controls");
    if (restoreFocus && trigger.isConnected) trigger.focus();
  }

  function askRemove(row, trigger, id, plan, name) {
    if (pending?.trigger === trigger) { dismiss(true); return; }
    dismiss();
    const panel = element("div", "shelf-confirm");
    panel.id = "library-remove-question";
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-labelledby", "library-remove-title");
    const question = element("strong", "", t("Xóa lịch trình “", "Delete “") + name + "”?");
    question.id = "library-remove-title";
    const consequence = element("p", "", t(
      "Danh sách điểm dừng, ghi chú và tiến độ của lịch trình này sẽ bị xóa.",
      "This removes the itinerary’s stop list, notes and progress."
    ));
    consequence.id = "library-remove-detail";
    panel.setAttribute("aria-describedby", consequence.id);
    const actions = element("div", "shelf-confirm-actions");
    const cancel = button("shelf-cancel", t("Hủy", "Cancel"), () => dismiss(true));
    cancel.id = "library-cancel-remove";
    const confirm = button("shelf-delete", t("Xóa lịch trình", "Delete itinerary"), () => {
      if (pending?.panel !== panel) return;
      dismiss(true);
      onRemove(id, plan);
    });
    confirm.id = "library-confirm-remove";
    actions.append(cancel, confirm);
    panel.append(question, consequence, actions);
    row.append(panel);
    pending = { panel, trigger };
    trigger.setAttribute("aria-expanded", "true");
    trigger.setAttribute("aria-controls", panel.id);
    cancel.focus();
  }

  root.addEventListener("keydown", event => {
    if (pending && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      dismiss(true);
    }
  });

  for (const [i, { id, plan, durable }] of entries.entries()) {
    const stops = plan.stops.map(stop => byId.get(stop)).filter(Boolean);
    const done = new Set(plan.done);
    const finished = stops.filter(place => done.has(place.id)).length;
    const next = stops.find(place => !done.has(place.id));
    const name = plan.title || endpointsTitle(stops) || t("Lịch trình chưa đặt tên", "Untitled itinerary");
    const row = element("li", "shelf-trip");
    const open = button("shelf-open", undefined, () => onOpen(id));
    open.dataset.libraryOpen = id;
    open.setAttribute("aria-label", t("Mở lịch trình ", "Open itinerary ") + name);
    const photo = element("span", "shelf-photo");
    photo.setAttribute("aria-hidden", "true");
    photo.append(glyph("route"));
    if (stops.length) {
      const image = element("img");
      image.alt = "";
      image.loading = i < 2 ? "eager" : "lazy";
      image.decoding = "async";
      image.onerror = () => image.remove();
      image.src = new URL("../assets/place-cards/" + encodeURIComponent(stops[0].id) + ".webp", import.meta.url);
      photo.append(image);
    }
    const info = element("span", "shelf-info");
    const states = element("span", "shelf-states");
    if (id === activeId) {
      row.dataset.current = "true";
      open.setAttribute("aria-current", "true");
      states.append(element("span", "shelf-current", t("Đang mở", "Current itinerary")));
    }
    if (durable === false) states.append(element("span", "shelf-session", t("Chỉ trong phiên này", "This session only")));
    const nextText = next ? t("Điểm tiếp theo · ", "Next stop · ") + next.name :
      stops.length ? t("Đã hoàn thành mọi điểm dừng", "All stops complete") : t("Chưa có điểm dừng", "No stops yet");
    const nextLine = element("span", "shelf-next", nextText);
    nextLine.id = "shelf-next-" + i;
    const descriptions = [nextLine.id];
    if (states.childElementCount) {
      states.id = "shelf-state-" + i;
      descriptions.push(states.id);
      info.append(states);
    }
    info.append(element("strong", "shelf-name", name), nextLine);
    open.append(photo, info, glyph("right"));
    row.append(open);

    const footer = element("div", "shelf-footer");
    const progress = element("div", "shelf-progress");
    if (stops.length) {
      const count = t("Đã hoàn thành " + finished + "/" + stops.length + " điểm dừng",
        finished + " of " + stops.length + (stops.length === 1 ? " stop complete" : " stops complete"));
      const caption = element("span", "", count);
      caption.id = "shelf-progress-" + i;
      descriptions.push(caption.id);
      const meter = element("progress");
      meter.max = stops.length;
      meter.value = finished;
      meter.setAttribute("aria-labelledby", caption.id);
      progress.append(caption, meter);
    }
    const remove = button("shelf-remove", t("Xóa", "Delete"), () => askRemove(row, remove, id, plan, name));
    remove.dataset.libraryRemove = id;
    remove.setAttribute("aria-label", t("Xóa lịch trình ", "Delete itinerary ") + name);
    remove.setAttribute("aria-expanded", "false");
    open.setAttribute("aria-describedby", descriptions.join(" "));
    footer.append(progress, remove);
    row.append(footer);
    list.append(row);
    rows.push({ row, query: searchText([name, ...stops.flatMap(place => [place.name, place.country])].join(" ")) });
  }

  if (entries.length >= 5) {
    const label = element("label", "shelf-filter", t("Tìm theo tên hoặc địa danh", "Find by itinerary or place name"));
    const input = element("input");
    input.type = "search";
    input.id = "library-filter";
    label.htmlFor = input.id;
    label.append(input);
    const status = element("p", "shelf-filter-status");
    status.setAttribute("role", "status");
    input.oninput = () => {
      dismiss();
      const query = searchText(input.value);
      let visible = 0;
      for (const { row, query: keywords } of rows) {
        row.hidden = !keywords.includes(query);
        if (!row.hidden) visible++;
      }
      status.textContent = query ? (visible ? t(visible + " lịch trình phù hợp", visible + (visible === 1 ? " matching itinerary" : " matching itineraries")) :
        t("Không tìm thấy lịch trình phù hợp.", "No matching itineraries.")) : "";
    };
    root.append(label, status);
  }
  if (entries.length) root.append(list);
  else root.append(element("p", "shelf-empty", t("Chưa có lịch trình. Tạo một lịch trình để thêm điểm dừng từ bản đồ.",
    "Your library is empty. Create an itinerary to add stops from the atlas.")));
}
