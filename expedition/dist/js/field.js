import { evaluateFieldScore } from "./tapeout.js";

const $ = (selector) => document.querySelector(selector);
const targets = { car: 55, boat: 70, plane: 230 };
const groupPattern = /^[A-Z0-9]{4,12}$/;
const reportPrefix = "atlas-field-report-v1-";
const groupPrefix = "atlas-field-group-v1-";

function newCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(5)), (n) =>
    n.toString(16).padStart(2, "0"),
  )
    .join("")
    .toUpperCase();
}

function recordUrl(place, group) {
  const u = new URL("./", location.href);
  u.searchParams.set("field", place);
  u.searchParams.set("group", group);
  return u.href;
}

function shareUrl(report) {
  const u = new URL("./", location.href);
  u.hash = "report=" + report;
  return u.href;
}

function readEntries(prefix) {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .map((k) => localStorage.getItem(k));
  } catch {
    return [];
  }
}

function put(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function wireCopy(selector, value, toast) {
  const input = $(selector);
  input.value = value;
  input.nextElementSibling.onclick = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast("Đã sao chép liên kết.");
    } catch {
      input.focus();
      input.select();
      toast("Liên kết đã được chọn. Bạn có thể sao chép từ ô này.");
    }
  };
}

export function createFieldDesk({
  places,
  scenes,
  modes,
  safe,
  modal,
  toast,
  launch,
  leave,
  pause,
  lightChoice,
}) {
  const byId = new Map(places.map((p) => [p.id, p]));
  let activity = null,
    notesRequest;
  const observe = $("#field-observe");
  const title = (kicker, heading) =>
    '<div class="modal-content field-panel"><span class="eyebrow">' +
    safe(kicker) +
    "</span><h2>" +
    safe(heading) +
    "</h2>";
  const copyBox = (id, label) =>
    '<label class="field-label" for="' +
    id +
    '">' +
    label +
    '</label><div class="field-copy"><input id="' +
    id +
    '" readonly spellcheck="false"><button class="outline">Sao chép</button></div>';
  const placePhoto = (p) =>
    '<img class="field-photo" src="' +
    safe(p.image) +
    '" alt="' +
    safe(p.name) +
    '">';
  const target = (p) => targets[scenes[p.id].vehicle];
  const source = (note) =>
    '<a href="' +
    safe(note.source) +
    '" target="_blank" rel="noopener">Đọc nguồn địa lý ↗</a>';
  function notes() {
    if (!notesRequest)
      notesRequest = fetch("data/field-notes.json")
        .then((r) => {
          if (!r.ok) throw Error();
          return r.json();
        })
        .catch((err) => {
          notesRequest = null;
          throw err;
        });
    return notesRequest;
  }

  function parse(raw) {
    if (typeof raw !== "string" || raw.length > 120) return null;
    const parts = raw.split(".");
    const [version, place, group, id, meters, answer] = parts;
    const p = byId.get(place);
    if (
      parts.length !== 6 ||
      version !== "1" ||
      !p ||
      !groupPattern.test(group) ||
      !/^[0-9A-F]{10}$/.test(id) ||
      !/^(0|[1-9]\d{0,2})$/.test(meters) ||
      Number(meters) > target(p) ||
      !/^[012]$/.test(answer)
    )
      return null;
    return {
      raw,
      p,
      group,
      id,
      manual: Number(meters),
      answer: Number(answer),
    };
  }

  function points(r, n) {
    return {
      navigation: 30 + Math.round((30 * r.manual) / target(r.p)),
      observation: r.answer === n.answer ? 40 : 0,
    };
  }

  function teacher(selected = "ha-long-bay", activeGroup = null) {
    history.replaceState(null, "", new URL("./?classroom=1", location.href));
    const known = readEntries(groupPrefix)
      .map((s) => s?.split("."))
      .filter(
        (a) => a?.length === 2 && byId.has(a[0]) && groupPattern.test(a[1]),
      );
    modal(
      title("BÀN GIÁO VIÊN", "Tạo chuyến thực địa") +
        "<p>Chọn điểm đến và gửi liên kết cho lớp. Học sinh khảo sát tuyến đường rồi trả lời một câu hỏi từ ảnh thực địa.</p>" +
        '<label class="field-label" for="field-place">Điểm khảo sát</label><select id="field-place">' +
        places
          .map(
            (p) =>
              '<option value="' +
              safe(p.id) +
              '"' +
              (p.id === selected ? " selected" : "") +
              ">" +
              safe(p.name + " · " + modes[scenes[p.id].vehicle]) +
              "</option>",
          )
          .join("") +
        '</select><button class="primary" id="field-new">Tạo liên kết cho lớp</button><div id="field-assignment"></div>' +
        '<div class="field-links"><button class="text-btn" id="field-ledger">Sổ kết quả</button>' +
        '<a href="field-guide.html" target="_blank" rel="noopener">Phiếu dạy học ↗</a>' +
        '<a href="./#offline">Tải atlas ngoại tuyến</a></div>' +
        (known.length
          ? "<details><summary>Chuyến đã tạo (" +
            known.length +
            ')</summary><div class="field-list">' +
            known
              .map(
                ([pid, g]) =>
                  '<button data-lesson="' +
                  pid +
                  "." +
                  g +
                  '">' +
                  safe(byId.get(pid).name) +
                  " · " +
                  g +
                  "</button>",
              )
              .join("") +
            "</div></details>"
          : "") +
        "</div>",
    );
    const select = $("#field-place");
    const assignment = (pid, group) => {
      activeGroup = group;
      $("#field-assignment").innerHTML =
        copyBox("field-url", "Liên kết chuyến " + group) +
        '<button class="text-btn" id="field-preview">Mở như học sinh →</button>';
      wireCopy("#field-url", recordUrl(pid, group), toast);
      $("#field-preview").onclick = () => brief(pid, group);
    };
    if (activeGroup) assignment(selected, activeGroup);
    select.onchange = () => {
      activeGroup = null;
      $("#field-assignment").replaceChildren();
    };
    $("#field-new").onclick = () => {
      const g = newCode();
      if (!put(groupPrefix + g, select.value + "." + g))
        toast("Thiết bị chưa lưu được chuyến. Hãy giữ liên kết.");
      teacher(select.value, g);
    };
    $("#field-ledger").onclick = () => ledger(activeGroup || "");
    document.querySelectorAll("[data-lesson]").forEach((btn) => {
      btn.onclick = () => teacher(...btn.dataset.lesson.split("."));
    });
  }

  function invalid() {
    modal(
      title("THỰC ĐỊA", "Liên kết chưa hợp lệ") +
        "<p>Kiểm tra xem bạn đã sao chép đủ liên kết chuyến đi hoặc phiếu kết quả chưa.</p>" +
        '<button class="primary" id="field-back">Mở bàn giáo viên</button></div>',
    );
    $("#field-back").onclick = () => teacher();
  }

  function brief(pid, group) {
    const p = byId.get(pid);
    group = group ?? "ATLAS";
    if (!p || !groupPattern.test(group)) {
      invalid();
      return;
    }
    history.replaceState(null, "", recordUrl(pid, group));
    const goal = target(p);
    modal(
      placePhoto(p) +
        title("CHUYẾN THỰC ĐỊA · " + group, p.name) +
        "<p>" +
        safe(p.clue) +
        '</p><div class="field-facts"><span>Phương tiện<b>' +
        safe(modes[scenes[pid].vehicle]) +
        "</b></span><span>Quãng khảo sát<b>" +
        goal +
        " m</b></span></div><p>Đi dọc tuyến để mở phiếu quan sát (30 điểm). Giữ phím lái hoặc nút cảm ứng để nhận thêm tối đa 30 điểm. Bạn có thể bật trợ lái. Câu trả lời đúng được 40 điểm.</p>" +
        lightChoice() +
        '<button class="primary" id="field-start">Bắt đầu khảo sát</button></div>',
    );
    $("#field-start").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const n = (await notes())[pid];
        if (!n) throw Error();
        if (!btn.isConnected || !$("#dialog").open) return;
        activity = { p, group, n, goal, done: 0, manual: 0, id: newCode() };
        progress({ surveyMeters: 0, manualSurveyMeters: 0 });
        launch(p);
      } catch {
        btn.disabled = false;
        toast("Chưa tải được phiếu quan sát. Hãy thử mở lại chuyến.");
      }
    };
  }

  function reset() {
    activity = null;
    observe.hidden = true;
    observe.disabled = true;
  }

  function progress({ surveyMeters, manualSurveyMeters }) {
    const a = activity;
    if (!a) return;
    if (a.done < a.goal) {
      const increment = surveyMeters - (a.previousTotal || 0);
      const hand = manualSurveyMeters - (a.previousManual || 0);
      if (increment > 0)
        a.manual +=
          Math.max(0, hand) * Math.min(1, (a.goal - a.done) / increment);
      a.done = Math.min(a.goal, surveyMeters);
      a.previousTotal = surveyMeters;
      a.previousManual = manualSurveyMeters;
    }
    observe.hidden = false;
    observe.disabled = a.done < a.goal;
    observe.textContent = observe.disabled
      ? "Khảo sát · " + Math.floor(a.done) + " / " + a.goal + " m"
      : "Mở phiếu quan sát →";
  }

  function quiz() {
    const a = activity;
    if (!a || a.done < a.goal) return;
    pause(true);
    modal(
      '<button id="field-image-view" aria-expanded="false" aria-label="Xem toàn bộ ảnh thực địa">' +
        placePhoto(a.p) +
        "<span>Xem toàn ảnh</span></button>" +
        title("PHIẾU QUAN SÁT · " + a.p.name, a.n.question) +
        '<div class="field-answers">' +
        a.n.options
          .map(
            (s, i) =>
              '<button data-answer="' +
              i +
              '"><b>' +
              "ABC"[i] +
              "</b>" +
              safe(s) +
              "</button>",
          )
          .join("") +
        "</div></div>",
      () => pause(false),
    );
    const imageButton = $("#field-image-view");
    imageButton.onclick = () => {
      const expanded = imageButton.getAttribute("aria-expanded") !== "true";
      imageButton.setAttribute("aria-expanded", String(expanded));
      imageButton.setAttribute(
        "aria-label",
        expanded ? "Thu gọn ảnh thực địa" : "Xem toàn bộ ảnh thực địa",
      );
      imageButton.querySelector("span").textContent = expanded
        ? "Thu gọn ảnh"
        : "Xem toàn ảnh";
    };
    document.querySelectorAll("[data-answer]").forEach((b) => {
      b.onclick = () => {
        const raw = [
          "1",
          a.p.id,
          a.group,
          a.id,
          Math.min(a.goal, Math.round(a.manual)),
          b.dataset.answer,
        ].join(".");
        leave();
        showReport(raw);
      };
    });
  }
  observe.onclick = quiz;

  async function showReport(raw) {
    const r = parse(raw);
    if (!r) {
      invalid();
      return;
    }
    history.replaceState(null, "", shareUrl(raw));
    modal(
      title("PHIẾU THỰC ĐỊA · " + r.group, r.p.name) +
        '<p id="field-loading">Đang đối chiếu điểm với mạch FabX #24…</p></div>',
    );
    const loading = $("#field-loading");
    try {
      const n = (await notes())[r.p.id];
      const { navigation, observation } = points(r, n);
      const pf = await evaluateFieldScore(navigation, observation);
      if (!loading.isConnected || !$("#dialog").open) return;
      modal(
        title("PHIẾU THỰC ĐỊA · " + r.group, r.p.name) +
          '<div class="field-score"><strong>' +
          pf.total +
          "<small>/100</small></strong><span>" +
          navigation +
          " điểm khảo sát<br>" +
          observation +
          " điểm quan sát</span></div>" +
          "<p><b>" +
          (observation ? "Trả lời đúng. " : "Đáp án đúng · ") +
          safe(n.options[n.answer]) +
          "</b><br>" +
          safe(n.explanation) +
          " " +
          source(n) +
          "</p>" +
          "<details><summary>" +
          (pf.mode === "live" ? "X Layer trực tiếp" : "Phát lại mạch đã lưu") +
          " · FabX #24</summary><p>Thiết bị ghi nhận " +
          target(r.p) +
          " m khảo sát, trong đó có " +
          r.manual +
          " m điều khiển bằng tay. Câu trả lời đã chọn · " +
          safe(n.options[r.answer]) +
          ". Mạch kiểm tra phép cộng " +
          navigation +
          " + " +
          observation +
          " = " +
          pf.total +
          ".</p><p>Đầu vào <code>" +
          safe(pf.input) +
          "</code> · Đầu ra <code>" +
          safe(pf.output) +
          '</code> · <a href="' +
          safe(pf.blockUrl) +
          '" target="_blank" rel="noopener">' +
          (pf.mode === "live" ? "Khối xác minh " : "Khối lưu mạch ") +
          pf.blockNumber +
          "</a></p></details>" +
          copyBox("field-report-url", "Liên kết kết quả gửi giáo viên") +
          '<button class="primary" id="field-save">Lưu vào sổ trên thiết bị này</button>' +
          '<div class="field-links"><button class="text-btn" id="field-ledger">Mở sổ kết quả</button>' +
          '<button class="text-btn" id="field-again">Khảo sát lại</button></div></div>',
      );
      wireCopy("#field-report-url", shareUrl(raw), toast);
      $("#field-save").onclick = () => {
        const key = reportPrefix + r.group + "-" + r.id;
        const prior = readEntries(reportPrefix)
          .map(parse)
          .find((v) => v?.group === r.group && v?.id === r.id);
        if (prior && prior.raw !== raw) {
          toast("Mã phiếu đã có dữ liệu khác trong sổ.");
          return;
        }
        if (put(key, raw)) {
          $("#field-save").textContent = "Đã lưu vào sổ";
          $("#field-save").disabled = true;
        } else toast("Bộ nhớ thiết bị chưa lưu được phiếu. Hãy giữ liên kết.");
      };
      $("#field-ledger").onclick = () => ledger(r.group);
      $("#field-again").onclick = () => brief(r.p.id, r.group);
    } catch {
      if (!loading.isConnected || !$("#dialog").open) return;
      loading.innerHTML =
        'Chưa đọc được phiếu. <button class="text-btn">Thử lại</button>';
      loading.querySelector("button").onclick = () => showReport(raw);
    }
  }

  async function ledger(filter = "") {
    if (filter && !groupPattern.test(filter)) {
      invalid();
      return;
    }
    const u = new URL("./?classroom=1", location.href);
    u.searchParams.set("ledger", filter);
    history.replaceState(null, "", u);
    const reports = readEntries(reportPrefix).map(parse).filter(Boolean);
    const groups = [...new Set([filter, ...reports.map((r) => r.group)])]
      .filter(Boolean)
      .sort();
    const rows = reports.filter((r) => !filter || r.group === filter);
    modal(
      title("BÀN GIÁO VIÊN", "Sổ kết quả") +
        "<p>Mở liên kết kết quả do học sinh gửi rồi chọn lưu vào sổ. Sổ nằm trên trình duyệt này.</p>" +
        '<label class="field-label" for="field-filter">Chuyến thực địa</label><select id="field-filter"><option value="">Tất cả các chuyến</option>' +
        groups
          .map(
            (g) =>
              "<option" +
              (g === filter ? " selected" : "") +
              ">" +
              g +
              "</option>",
          )
          .join("") +
        '</select><div id="field-rows"></div><div class="field-links"><button class="text-btn" id="field-teacher">Bàn giáo viên</button></div></div>',
    );
    $("#field-filter").onchange = (e) => ledger(e.target.value);
    $("#field-teacher").onclick = () => teacher();
    const container = $("#field-rows");
    if (!rows.length) {
      container.innerHTML =
        "<p>Chưa có phiếu nào trong sổ cho lựa chọn này.</p>";
      return;
    }
    try {
      const bank = await notes();
      if (!container.isConnected) return;
      const data = rows.map((r) => {
        const pt = points(r, bank[r.p.id]);
        return [
          r.group,
          r.id,
          r.p.name,
          r.manual,
          pt.navigation,
          pt.observation,
          pt.navigation + pt.observation,
        ];
      });
      container.innerHTML =
        '<div class="field-list">' +
        rows
          .map(
            (r, i) =>
              '<button data-row="' +
              i +
              '"><span>' +
              safe(r.p.name) +
              "<small>" +
              r.group +
              " · " +
              r.id +
              "</small></span><b>" +
              data[i][6] +
              "/100</b></button>",
          )
          .join("") +
        '</div><button class="outline" id="field-csv">Tải ' +
        rows.length +
        " phiếu (CSV)</button>";
      container.querySelectorAll("[data-row]").forEach((b) => {
        b.onclick = () => showReport(rows[Number(b.dataset.row)].raw);
      });
      $("#field-csv").onclick = () => {
        const table = [
          [
            "Chuyến",
            "Mã phiếu",
            "Địa danh",
            "Mét tự lái",
            "Điểm khảo sát",
            "Điểm quan sát",
            "Tổng",
          ],
          ...data,
        ];
        const csv = table
          .map((row) =>
            row
              .map((v) => '"' + String(v).replaceAll('"', '""') + '"')
              .join(","),
          )
          .join("\r\n");
        const u = URL.createObjectURL(
          new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
        );
        const a = document.createElement("a");
        a.href = u;
        a.download = "atlas-thuc-dia-" + (filter || "tat-ca") + ".csv";
        a.click();
        setTimeout(() => URL.revokeObjectURL(u), 1000);
      };
    } catch {
      container.innerHTML =
        '<p>Chưa tải được dữ liệu chấm điểm.</p><button class="outline">Thử lại</button>';
      container.querySelector("button").onclick = () => ledger(filter);
    }
  }

  return {
    teacher,
    brief,
    ledger,
    progress,
    reset,
    atFinish() {
      if (!activity) return false;
      if (activity.done < activity.goal) {
        reset();
        return false;
      }
      quiz();
      return true;
    },
    openReportHash() {
      if (!location.hash.startsWith("#report=")) return false;
      showReport(location.hash.slice(8));
      return true;
    },
  };
}
