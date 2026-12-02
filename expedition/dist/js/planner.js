import { icon } from "./icons.js";

const key = "atlas-itinerary-v1";
export function createPlanner({
  places,
  modal,
  safe,
  toast,
  launch,
  navigate,
  changed,
}) {
  const catalog = new Map(places.map((p) => [p.id, p]));
  const valid = (ids) =>
    Array.isArray(ids) ? [...new Set(ids.filter((id) => catalog.has(id)))] : [];
  let state = { stops: [], done: [] };
  function read() {
    try {
      const data = JSON.parse(localStorage.getItem(key) || "{}");
      const stops = valid(data.stops);
      state = {
        stops,
        done: valid(data.done).filter((id) => stops.includes(id)),
      };
    } catch {
      /* Use the in-memory itinerary when storage is unavailable. */
    }
  }
  read();
  function save(stops, done) {
    state = { stops, done: done.filter((id) => stops.includes(id)) };
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      toast(
        "Lịch trình chỉ được giữ trong lần mở này. Bạn có thể sao chép liên kết.",
      );
    }
    changed();
  }
  function toggle(id) {
    const { stops, done } = state;
    save(
      stops.includes(id) ? stops.filter((s) => s !== id) : [...stops, id],
      done,
    );
  }
  function next() {
    return catalog.get(state.stops.find((id) => !state.done.includes(id)));
  }
  function open(shared) {
    const preview = shared !== undefined;
    const stops = preview ? shared.split(",") : state.stops;
    if (
      preview &&
      (stops.length > catalog.size || valid(stops).length !== stops.length)
    ) {
      modal(
        '<div class="modal-content"><h2>Liên kết lịch trình chưa hợp lệ</h2><p>Hãy kiểm tra lại liên kết đã nhận.</p><button class="primary" data-nav="atlas">Mở bản đồ</button></div>',
      );
      return;
    }
    const rows = stops
      .map((id, i) => {
        const p = catalog.get(id);
        const button = (action, label, symbol, disabled = false) =>
          '<button class="plan-tool" data-plan-action="' +
          action +
          '" aria-label="' +
          label +
          " " +
          safe(p.name) +
          '" ' +
          (disabled ? "disabled" : "") +
          ">" +
          symbol +
          "</button>";
        const controls = preview
          ? ""
          : '<div class="plan-tools">' +
            button("up", "Xếp sớm hơn", "↑", i === 0) +
            button("down", "Xếp muộn hơn", "↓", i === stops.length - 1) +
            button("remove", "Bỏ điểm", icon("close")) +
            "</div>";
        return (
          '<li data-stop="' +
          id +
          '"><img src="assets/place-cards/' +
          id +
          '.webp" alt="">' +
          "<span><b>" +
          safe(p.name) +
          "</b><small>" +
          safe(p.country) +
          (!preview && state.done.includes(id) ? " · Đã hoàn thành" : "") +
          "</small></span>" +
          controls +
          "</li>"
        );
      })
      .join("");
    const allDone = stops.length && !next();
    const launchLabel = state.done.length
      ? allDone
        ? "Đi lại từ đầu"
        : "Tiếp tục lịch trình"
      : "Khởi hành";
    const different = preview && stops.join(",") !== state.stops.join(",");
    modal(
      '<div class="modal-content plan-panel"><span class="eyebrow">SỔ HÀNH TRÌNH</span><h2>' +
        (preview ? "Lịch trình được chia sẻ" : "Lịch trình của tôi") +
        "</h2>" +
        (stops.length
          ? "<p>" +
            stops.length +
            " điểm đến · " +
            (preview
              ? new Set(stops.map((id) => catalog.get(id).continent)).size +
                " châu lục"
              : state.done.length + " chặng đã hoàn thành") +
            '</p><ol class="plan-list">' +
            rows +
            "</ol>"
          : "<p>Chọn một địa danh trên bản đồ rồi nhấn “Thêm vào lịch trình”. Các chặng sẽ được lưu trên trình duyệt này.</p>") +
        (preview && different && state.stops.length
          ? "<p>Lưu lịch trình này sẽ thay thế lịch trình đang có trên thiết bị.</p>"
          : "") +
        '<div class="plan-actions">' +
        (stops.length
          ? '<button class="primary" id="plan-start">' +
            icon(preview ? "passport" : "play") +
            (preview
              ? different
                ? "Dùng lịch trình này"
                : "Mở lịch trình của tôi"
              : launchLabel) +
            "</button>"
          : "") +
        (!preview
          ? '<button class="outline" data-nav="atlas">Chọn điểm đến</button>' +
            (stops.length
              ? '<button class="outline" id="plan-share">Chia sẻ liên kết</button>'
              : "")
          : "") +
        '</div><div id="plan-link"></div></div>',
    );
    document.querySelector(".plan-list")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-plan-action]");
      if (!btn) return;
      const id = btn.closest("[data-stop]").dataset.stop;
      const order = [...state.stops],
        i = order.indexOf(id);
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
      const remaining =
        document.querySelector('[data-stop="' + id + '"]') ||
        document.querySelectorAll("[data-stop]")[Math.min(i, order.length - 1)];
      (
        remaining?.querySelector(
          '[data-plan-action="' + action + '"]:enabled',
        ) ||
        remaining?.querySelector("button:enabled") ||
        document.querySelector(".plan-actions button")
      )?.focus();
    });
    const start = document.getElementById("plan-start");
    if (start)
      start.onclick = () => {
        if (preview) {
          if (different) save(stops, []);
          history.replaceState(null, "", new URL("./#atlas", location.href));
          navigate("atlas");
          open();
          return;
        }
        if (!next()) save(stops, []);
        launch(next());
      };
    const share = document.getElementById("plan-share");
    if (share)
      share.onclick = async () => {
        const url = new URL("./", location.href);
        url.searchParams.set("trip", stops.join(","));
        const box = document.getElementById("plan-link");
        box.innerHTML =
          '<label>Liên kết lịch trình<input type="text" readonly></label>';
        const input = box.querySelector("input");
        input.value = url.href;
        try {
          await navigator.clipboard.writeText(url.href);
          toast("Đã sao chép liên kết lịch trình.");
        } catch {
          input.focus();
          input.select();
        }
      };
  }
  window.addEventListener("storage", (e) => {
    if (e.key === key || e.key === null) {
      read();
      changed();
      if (document.querySelector("#dialog[open] #plan-share")) open();
    }
  });
  return {
    open,
    toggle,
    next,
    count: () => state.stops.length,
    has: (id) => state.stops.includes(id),
    complete(id) {
      if (state.stops.includes(id) && !state.done.includes(id))
        save(state.stops, [...state.done, id]);
      return next();
    },
  };
}
