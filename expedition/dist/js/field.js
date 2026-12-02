import { evaluateFieldScore } from "./tapeout.js";
import { openPilot } from "./field-pilot.js";
import { displayReportQR, scanReports } from "./field-qr.js";
import { decisionFragment, parseDecision, viewDecision } from "./field-decision.js";
import {
  groupPattern,
  groupPrefix,
  pairedAnswers,
  parseAssignment,
  parseReport,
  reportPrefix,
  reviewReports,
  saveReports,
  summarizeReports,
  surveyTarget,
} from "./field-ledger.js";

const $ = (selector) => document.querySelector(selector);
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

export function wireCopy(selector, value, toast) {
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
  const target = (p) => surveyTarget(scenes[p.id]);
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

  const parse = (raw) => parseReport(raw, byId, scenes);
  const assignments = () => readEntries(groupPrefix).map(parseAssignment)
    .filter(a => a && byId.has(a.place));
  const reports = () => readEntries(reportPrefix).map(parse).filter(Boolean);
  async function pilot(lesson) {
    modal(title("BÀN GIÁO VIÊN", "Tổng kết buổi dạy") + '<p id="pilot-loading" role="status">Đang mở sổ chuyến đi…</p></div>');
    const loading = $("#pilot-loading");
    const bank = await notes().catch(() => null);
    if (loading.isConnected && $("#dialog").open) openPilot({
      lesson, places, assignments, reports, newCode, modal, title, safe,
      ledger, copyBox, wireCopy, toast, recordUrl, download, bank,
    });
  }

  function points(r, n) {
    return {
      navigation: 30 + Math.round((30 * r.manual) / target(r.p)),
      observation: r.answer === n.answer ? 40 : 0,
    };
  }

  function teacher(selected = "ha-long-bay", activeGroup = null) {
    history.replaceState(null, "", new URL("./?classroom=1", location.href));
    const known = assignments();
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
        '<a href="landforms-unit.html">Chuyên đề Hạ Long – Phú Sĩ</a>' +
        '<a href="https://atlas-teacher-feedback.tang-vu.chatgpt.site/" target="_blank" rel="noopener noreferrer">Góp ý với nhóm Atlas</a>' +
        '<a href="./#offline">Tải atlas ngoại tuyến</a><button class="text-btn" id="field-sample">Xem sổ minh họa</button></div>' +
        (known.length
          ? "<details><summary>Chuyến đã tạo (" +
            known.length +
            ')</summary><div class="field-list">' +
            known
              .map(
                ({place: pid, group: g}) =>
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
        '<div class="field-links"><button class="text-btn" id="field-preview">Mở như học sinh</button>' +
        (known.some(a => a.group === group) ? '<button class="text-btn" id="field-pilot">Tổng kết buổi dạy</button>' : '') + '</div>';
      wireCopy("#field-url", recordUrl(pid, group), toast);
      $("#field-preview").onclick = () => brief(pid, group);
      if ($("#field-pilot")) $("#field-pilot").onclick = () => pilot(known.find(a => a.group === group));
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
    $("#field-sample").onclick = sample;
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
      title("CHUYẾN THỰC ĐỊA · " + group, p.name) +
        '<div class="field-facts"><span>Phương tiện<b>' +
        safe(modes[scenes[pid].vehicle]) +
        "</b></span><span>Quãng khảo sát<b>" +
        goal +
        ' m</b></span></div><div id="field-prediction-box" aria-live="polite"></div>' +
        '<button class="primary" id="field-start">Bắt đầu khảo sát</button>' +
        '<details class="field-setup"><summary>Chế độ lái và cách tính điểm</summary>' + lightChoice("field") +
        '<p>Hoàn thành quãng khảo sát được 30 điểm, tự lái được thêm tối đa 30 điểm. Đáp án cuối đúng được 40 điểm.</p></details></div>',
    );
    const box = $("#field-prediction-box");
    notes().then(bank => {
      if (!box.isConnected) return;
      const n = bank[pid];
      box.innerHTML = '<label class="field-label" for="field-prediction">Dự đoán trước khi đi</label><p>' +
        safe(n.question) + '</p><select id="field-prediction"><option value="">Chưa dự đoán</option>' +
        n.options.map((s, i) => '<option value="' + i + '">' + safe(s) + '</option>').join("") +
        '</select><small>Có thể bỏ qua. Sau khi quan sát, em sẽ chọn đáp án tính điểm.</small>';
    }).catch(() => { if (box.isConnected) box.textContent = "Chưa tải được câu hỏi. Nhấn bắt đầu để thử tải lại."; });
    $("#field-start").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const n = (await notes())[pid];
        if (!n) throw Error();
        if (!btn.isConnected || !$("#dialog").open) return;
        const prediction = $("#field-prediction")?.value;
        activity = { p, group, n, goal, done: 0, manual: 0, id: newCode(),
          prediction: prediction === undefined || prediction === "" ? null : Number(prediction) };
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
          a.prediction === null ? "1" : "2",
          a.p.id,
          a.group,
          a.id,
          Math.min(a.goal, Math.round(a.manual)),
          b.dataset.answer,
          ...(a.prediction === null ? [] : [a.prediction]),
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
          (r.prediction === null ? "" : '<p class="paired-results"><b>Dự đoán trước khảo sát</b><br>' +
            safe(n.options[r.prediction]) + '<br><b>Đáp án sau khảo sát</b><br>' + safe(n.options[r.answer]) + '</p>') +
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
          '<details id="report-qr"><summary>Hiện mã QR để nộp phiếu</summary><div class="report-qr-image"></div></details>' +
          copyBox("field-report-url", "Liên kết kết quả gửi giáo viên") +
          '<button class="primary" id="field-save">Lưu vào sổ trên thiết bị này</button>' +
          '<div class="field-links"><button class="text-btn" id="field-ledger">Mở sổ kết quả</button>' +
          '<button class="text-btn" id="field-again">Khảo sát lại</button></div></div>',
      );
      wireCopy("#field-report-url", shareUrl(raw), toast);
      const qr = $("#report-qr");
      qr.ontoggle = async () => {
        if (!qr.open || qr.querySelector("canvas")) return;
        const image = qr.querySelector("div");
        try { await displayReportQR(image, shareUrl(raw)); }
        catch { image.textContent = "Chưa mở được QR. Bạn có thể dùng liên kết bên dưới."; }
      };
      $("#field-save").onclick = async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        try {
          const result = await saveReports(shareUrl(raw), parse, localStorage);
          if (result.issues.length) toast(result.issues[0].reason);
          else if (!result.pending) {
            button.textContent = "Đã lưu vào sổ";
            return;
          } else
            toast("Bộ nhớ thiết bị chưa lưu được phiếu. Hãy giữ liên kết.");
        } catch {
          toast("Chưa đọc được sổ trên thiết bị. Hãy giữ liên kết.");
        }
        button.disabled = false;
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

  function importPanel(filter, draft = "") {
    modal(
      title("SỔ KẾT QUẢ", "Nhập nhiều phiếu") +
        "<p>" +
        (filter
          ? "Chỉ nhập phiếu của chuyến <b>" + safe(filter) + "</b>."
          : "Phiếu sẽ được xếp theo mã chuyến.") +
        " Dán các liên kết học sinh gửi hoặc mở tệp liên kết đã xuất từ sổ.</p>" +
        '<button class="outline" id="field-scan">Thu bằng QR hoặc ảnh</button>' +
        '<label class="field-label" for="batch-text">Liên kết kết quả</label>' +
        '<textarea id="batch-text" rows="5" spellcheck="false" placeholder="Dán danh sách liên kết vào đây"></textarea>' +
        '<label class="field-label" for="batch-file">Thêm từ tệp văn bản</label><input id="batch-file" type="file" accept=".txt,text/plain">' +
        '<div id="batch-preview" aria-live="polite"></div><div id="batch-issues"></div>' +
        '<div class="field-links"><button class="primary" id="batch-save" disabled>Lưu phiếu mới</button>' +
        '<button class="text-btn" id="batch-back">Về sổ kết quả</button></div><p role="status" id="batch-status"></p></div>',
    );
    const input = $("#batch-text"),
      file = $("#batch-file"),
      button = $("#batch-save");
    const status = $("#batch-status"),
      preview = $("#batch-preview"),
      issues = $("#batch-issues");
    let writing = false;
    input.value = draft;
    $("#field-scan").onclick = () => {
      const keep = input.value;
      scanReports({ filter, parse, modal, title, safe, finish: raws =>
        importPanel(filter, [keep, ...raws.map(raw => "#report=" + raw)].filter(Boolean).join("\n")) });
    };
    function refresh() {
      if (writing || !input.isConnected) return;
      try {
        const result = reviewReports(input.value, parse, localStorage, filter);
        preview.textContent = input.value.trim()
          ? result.ready.length +
            " phiếu mới · " +
            result.duplicates +
            " trùng · " +
            result.issues.length +
            " cần kiểm tra"
          : "";
        issues.innerHTML = result.issues.length
          ? "<details><summary>Xem dòng cần kiểm tra</summary><ul>" +
            result.issues
              .map(
                (i) => "<li>Dòng " + i.line + " · " + safe(i.reason) + "</li>",
              )
              .join("") +
            "</ul></details>"
          : "";
        button.disabled = !result.ready.length;
        button.textContent = result.ready.length
          ? "Lưu " + result.ready.length + " phiếu mới"
          : "Lưu phiếu mới";
      } catch {
        preview.textContent = "Chưa truy cập được bộ nhớ của trình duyệt.";
        button.disabled = true;
      }
    }
    input.oninput = () => {
      status.textContent = "";
      refresh();
    };
    file.onchange = async () => {
      const selected = file.files[0];
      if (!selected) return;
      file.disabled = input.disabled = button.disabled = true;
      try {
        const content = await selected.text();
        input.value += (input.value.trim() ? "\n" : "") + content;
        status.textContent = "";
      } catch {
        status.textContent =
          "Chưa đọc được tệp. Bạn có thể dán liên kết vào ô trên.";
      } finally {
        file.value = "";
        file.disabled = input.disabled = false;
        refresh();
      }
    };
    button.onclick = async () => {
      writing = true;
      button.disabled = file.disabled = input.disabled = true;
      try {
        const result = await saveReports(
          input.value,
          parse,
          localStorage,
          filter,
        );
        status.textContent =
          "Đã lưu " +
          result.saved +
          " phiếu mới." +
          (result.pending
            ? " Còn " +
              result.pending +
              " phiếu chưa lưu. Kiểm tra dung lượng rồi thử lại."
            : "");
      } catch {
        status.textContent =
          "Chưa lưu được phiếu. Danh sách liên kết vẫn ở trong ô nhập.";
      } finally {
        writing = false;
        input.disabled = file.disabled = false;
        refresh();
      }
    };
    $("#batch-back").onclick = () => ledger(filter);
    refresh();
    if (!draft) input.focus();
  }

  function summaryHTML(rows, bank, expanded = false) {
    const { count, correct, average, questions } = summarizeReports(
      rows,
      bank,
      points,
    );
    const metric = (label, value) =>
      "<div><dt>" + label + "</dt><dd>" + value + "</dd></div>";
    const pair = pairedAnswers(rows, bank);
    const beforeAfter = pair.pairedAttempts
      ? '<section class="paired-results"><h3>Trước và sau khảo sát</h3><p>Trong cùng <b>' + pair.pairedAttempts +
        ' phiếu</b>, số đáp án đúng là <b>' + pair.initiallyCorrect + '</b> trước khi đi và <b>' +
        pair.finallyCorrect + '</b> sau khi quan sát.</p><p><b>' + pair.correctedAttempts +
        '</b> lượt đổi từ sai sang đúng · <b>' + pair.lostCorrectAttempts + '</b> lượt đổi từ đúng sang sai.</p>' +
        (count > pair.pairedAttempts ? '<small>' + (count - pair.pairedAttempts) + ' phiếu khác chỉ có đáp án cuối.</small>' : '') + '</section>'
      : '<p class="paired-results">Chưa có phiếu ghi cả hai đáp án. Học sinh có thể chọn dự đoán trước khi bắt đầu chuyến đi.</p>';
    return (
      '<dl class="ledger-metrics">' +
      metric("Phiếu đã nhận", count) +
      metric("Quan sát đúng", correct + "/" + count) +
      metric("Điểm trung bình", average.toLocaleString("vi") + "/100") +
      "</dl>" + beforeAfter +
      '<details class="ledger-questions"' + (expanded ? " open" : "") + '><summary>Câu trả lời theo địa danh</summary>' +
      questions
        .map(
          ({ place, note, votes, misses }) =>
            "<section><h3>" +
            safe(place.name) +
            "</h3><p>" +
            safe(note.question) +
            "</p>" +
            "<ul>" +
            note.options
              .map(
                (option, i) =>
                  "<li><span>" +
                  safe(option) +
                  (i === note.answer ? " <strong>· Đáp án đúng</strong>" : "") +
                  "</span><b>" +
                  votes[i] +
                  " phiếu</b></li>",
              )
              .join("") +
            "</ul><small>" +
            (misses
              ? misses + " phiếu chọn đáp án khác"
              : "Tất cả phiếu đều trả lời đúng") +
            '</small><div class="field-links"><a class="outline" data-class-decision href="./' +
            decisionFragment(expanded ? "sample" : "class", place.id, votes) + '">Chọn ngưỡng và kiểm chứng với FabX</a></div>' +
            '<details class="reteach"><summary>Xem ảnh và lời giải để chữa bài</summary>' +
            '<img loading="lazy" class="field-photo" src="' + safe(place.image) + '" alt="' + safe(place.name) + '">' +
            '<p>' + safe(note.explanation) + '</p>' + source(note) + '</details></section>',
        )
        .join("") +
      "</details>"
    );
  }

  function download(content, mime, name) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function sample() {
    history.replaceState(null, "", new URL("./?classroom=sample", location.href));
    modal(title("SỔ MINH HỌA · SAMPLE CLASSROOM", "Hạ Long · 8 phiếu minh họa") +
      '<p id="sample-results" role="status">Đang mở sổ minh họa…</p></div>');
    const loading = $("#sample-results");
    try {
      const bank = await notes();
      if (!loading.isConnected || !$("#dialog").open) return;
      const predictions = [1, 0, 0, 0, 0, null, null, 1];
      const rows = [0, 0, 1, 0, 1, 0, 0, 1].map((answer, i) => {
        const initial = predictions[i];
        return parse([initial === null ? 1 : 2, "ha-long-bay", "SAMPLE",
          String(i + 1).padStart(10, "0"), 70, answer, ...(initial === null ? [] : [initial])].join("."));
      });
      modal(title("SỔ MINH HỌA · SAMPLE CLASSROOM", "Hạ Long · 8 phiếu minh họa") +
        '<p lang="en">Five of eight example reports chose basalt. Revisit the photograph with the class and ask how water shapes limestone towers.</p>' +
        summaryHTML(rows, bank, true) +
        '<p>Đây là dữ liệu giả lập để xem thử. Sổ lớp của bạn được lưu riêng trên thiết bị.</p>' +
        '<div class="field-links"><button class="primary" id="sample-teacher">Tạo chuyến cho lớp thật</button>' +
        '<a href="field-guide.html">Phiếu dạy học</a></div></div>');
      $("#sample-teacher").onclick = () => teacher();
    } catch {
      if (loading.isConnected) {
        loading.innerHTML = 'Chưa tải được câu hỏi. <button class="outline">Thử lại</button>';
        loading.querySelector("button").onclick = sample;
      }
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
    const allReports = reports();
    const known = assignments();
    const lesson = known.find(a => a.group === filter);
    const groups = [
      ...new Set([filter, ...known.map(a => a.group), ...allReports.map((r) => r.group)]),
    ]
      .filter(Boolean)
      .sort();
    const rows = allReports.filter((r) => !filter || r.group === filter);
    modal(
      title("BÀN GIÁO VIÊN", "Sổ kết quả") +
        "<p>Sổ lưu phiếu trên trình duyệt này. Bạn có thể nhập các liên kết học sinh gửi trong một lượt.</p>" +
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
        '</select><button class="primary" id="field-import">Nhập nhiều phiếu</button>' +
        (lesson ? '<div class="field-links"><button class="outline" id="ledger-pilot">Tổng kết buổi dạy</button></div>' : '') +
        '<div id="field-rows"></div><div class="field-links"><button class="text-btn" id="field-teacher">Bàn giáo viên</button></div></div>',
    );
    $("#field-import").onclick = () => importPanel(filter);
    $("#field-filter").onchange = (e) => ledger(e.target.value);
    $("#field-teacher").onclick = () => teacher();
    if (lesson) $("#ledger-pilot").onclick = () => pilot(lesson);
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
          r.prediction === null ? "" : bank[r.p.id].options[r.prediction],
          bank[r.p.id].options[r.answer],
        ];
      });
      container.innerHTML =
        summaryHTML(rows, bank) +
        '<div class="field-links"><button class="outline" id="field-csv">Tải ' +
        rows.length +
        ' phiếu (CSV)</button><button class="text-btn" id="field-export-links">Xuất liên kết (.txt)</button></div>' +
        "<details><summary>Danh sách phiếu (" +
        rows.length +
        ')</summary><div class="field-list">' +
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
        "</div></details>";
      const filename = "atlas-thuc-dia-" + (filter || "tat-ca");
      $("#field-export-links").onclick = () =>
        download(
          rows.map((r) => shareUrl(r.raw)).join("\r\n") + "\r\n",
          "text/plain;charset=utf-8",
          filename + ".txt",
        );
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
            "Dự đoán trước khảo sát",
            "Đáp án sau khảo sát",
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
        download("\uFEFF" + csv, "text/csv;charset=utf-8", filename + ".csv");
      };
    } catch {
      container.innerHTML =
        '<p>Chưa tải được dữ liệu chấm điểm.</p><button class="outline">Thử lại</button>';
      container.querySelector("button").onclick = () => ledger(filter);
    }
  }

  return {
    teacher,
    sample,
    openPilotGroup(group) {
      const lesson = assignments().find(a => a.group === group);
      if (lesson) pilot(lesson);
      else teacher();
    },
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
      if (location.hash.startsWith("#decision=")) {
        viewDecision({ info: parseDecision(location.hash, byId), notes, modal, title, safe, copyBox, wireCopy, toast, download, invalid });
        return true;
      }
      if (!location.hash.startsWith("#report=")) return false;
      showReport(location.hash.slice(8));
      return true;
    },
  };
}
