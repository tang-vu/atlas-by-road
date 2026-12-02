import { groupPrefix } from "./field-ledger.js";

const pilotPrefix = "atlas-field-pilot-v1-";
const intentions = {
  undecided: "Chưa quyết định",
  yes: "Muốn giao một chuyến nữa",
  no: "Chưa muốn giao thêm",
};
const adjustments = {
  unanswered: "Chưa ghi nhận",
  ready: "Có thể dùng lại như hiện tại",
  time: "Cần rút ngắn thời gian chuẩn bị",
  devices: "Cần hỗ trợ thiết bị hoặc mạng yếu",
  curriculum: "Cần câu hỏi sát chương trình hơn",
  returns: "Cần cách thu phiếu thuận tiện hơn",
};
const packInterest = {
  unasked: "Chưa trao đổi",
  free: "Chỉ cần các chuyến miễn phí",
  preview: "Muốn xem thử một bộ học liệu theo chủ đề",
  budget: "Muốn trao đổi ngân sách với nhà trường",
};
const $ = selector => document.querySelector(selector);

export function pilotEvidence(lesson, next, reports, teacherInput) {
  const count = assignment => reports.filter(r =>
    r.group === assignment.group && r.p.id === assignment.place).length;
  return {
    format: "atlas-classroom-debrief-v1",
    teacherInput,
    localLedger: {
      firstTrip: { destination: lesson.place, savedAttempts: count(lesson) },
      followUp: next ? { destination: next.place, savedAttempts: count(next) } : null,
    },
  };
}

export function openPilot(options) {
  const { lesson, places, assignments, reports, newCode, modal, title, safe,
    ledger, copyBox, wireCopy, toast, recordUrl, download } = options;
  const url = new URL("./?classroom=1", location.href);
  url.searchParams.set("pilot", lesson.group);
  history.replaceState(null, "", url);
  const key = pilotPrefix + lesson.group;
  let stored;
  try { stored = JSON.parse(localStorage.getItem(key)); } catch { /* Form remains usable. */ }
  const getNext = () => assignments().find(a => a.parent === lesson.group);
  const next = getNext();
  const parent = lesson.parent && assignments().find(a => a.group === lesson.parent);
  const placeName = id => places.find(p => p.id === id)?.name || id;
  const numeric = (id, name, value, min, max) =>
    '<label class="field-label" for="' + id + '">' + name + '</label><input type="number" inputmode="numeric" id="' +
    id + '" min="' + min + '" max="' + max + '" step="1" value="' +
    (Number.isInteger(value) && value >= min && value <= max ? value : "") + '">';
  const select = (id, name, values, value) =>
    '<label class="field-label" for="' + id + '">' + name + '</label><select id="' + id + '">' +
    Object.entries(values).map(([k, v]) => '<option value="' + safe(k) + '"' +
      (k === value ? ' selected' : '') + '>' + safe(v) + '</option>').join("") + '</select>';
  const evidence = pilotEvidence(lesson, next, reports(), null).localLedger;
  const nextProgress = next
    ? '<p><b>' + safe(placeName(next.place)) + '</b> · Đã tạo liên kết chuyến thứ hai. Sổ hiện có <b>' +
      evidence.followUp.savedAttempts + ' phiếu</b> của chuyến này.</p>' +
      copyBox("pilot-link", "Liên kết chuyến thứ hai") +
      '<button type="button" class="text-btn" id="pilot-next-ledger">Thu phiếu chuyến thứ hai</button>'
    : select("pilot-destination", "Điểm đến cho buổi sau", Object.fromEntries(
        places.filter(p => p.id !== lesson.place).map(p => [p.id, p.name])),
        lesson.place === "mount-fuji" ? "ha-long-bay" : "mount-fuji") +
      '<button type="button" class="outline" id="pilot-next">Tạo liên kết chuyến thứ hai</button>';
  modal(title("BÀN GIÁO VIÊN · " + lesson.group, "Tổng kết buổi dạy") +
    '<p><b>' + safe(placeName(lesson.place)) + '</b> · Sổ trên thiết bị đã nhận <b>' +
    evidence.firstTrip.savedAttempts + ' phiếu</b>. Mỗi lần làm lại có thể tạo thêm một phiếu.</p>' +
    '<form id="pilot-form"><fieldset><legend>Ghi nhận của giáo viên</legend>' +
    '<div class="pilot-pair"><div>' + numeric("pilot-invited", "Số cặp được giao bài", stored?.invitedPairs, 1, 1000) +
    '</div><div>' + numeric("pilot-minutes", "Phút chuẩn bị thực tế", stored?.preparationMinutes, 0, 1440) + '</div></div>' +
    select("pilot-intent", "Bạn có muốn giao chuyến nữa?", intentions, stored?.repeatIntent) +
    select("pilot-adjustment", "Điều quan trọng nhất cho buổi sau", adjustments, stored?.adjustment) +
    select("pilot-interest", "Nhu cầu học liệu của giáo viên", packInterest, stored?.packInterest) +
    '<button type="submit" class="outline">Lưu ghi nhận</button><p id="pilot-status" role="status"></p></fieldset></form>' +
    '<h3>Chuyến tiếp theo</h3>' + nextProgress +
    '<p>Bản tổng kết chỉ xuất địa danh, số lượt làm bài và các lựa chọn ở trên. Bạn quyết định có chia sẻ tệp hay không.</p>' +
    '<div class="field-links"><button class="primary" id="pilot-text">Tải tổng kết để chia sẻ (.txt)</button>' +
    '<button class="text-btn" id="pilot-export">Xuất số liệu (.json)</button>' +
    '<button class="text-btn" id="pilot-back">Về sổ chuyến này</button>' +
    (parent ? '<button class="text-btn" id="pilot-parent">Xem tổng kết chuyến trước</button>' : '') + '</div></div>');
  const form = $("#pilot-form"), status = $("#pilot-status");
  function values() {
    const number = id => $(id).value === "" ? null : $(id).valueAsNumber;
    return {
      invitedPairs: number("#pilot-invited"), preparationMinutes: number("#pilot-minutes"),
      repeatIntent: $("#pilot-intent").value, adjustment: $("#pilot-adjustment").value,
      packInterest: $("#pilot-interest").value,
    };
  }
  function save() {
    if (!form.reportValidity()) return false;
    try {
      localStorage.setItem(key, JSON.stringify(values()));
      status.textContent = "Đã lưu trên thiết bị.";
      return true;
    } catch {
      status.textContent = "Chưa lưu được trên thiết bị. Bạn vẫn có thể tải tệp tổng kết.";
      return false;
    }
  }
  form.onsubmit = e => { e.preventDefault(); save(); };
  form.onchange = save;
  if (next) {
    wireCopy("#pilot-link", recordUrl(next.place, next.group), toast);
    $("#pilot-next-ledger").onclick = () => ledger(next.group);
  } else {
    $("#pilot-next").onclick = async e => {
      const btn = e.currentTarget;
      if (!save()) return;
      btn.disabled = true;
      const place = $("#pilot-destination").value;
      const create = () => {
        const existing = getNext();
        if (existing) return existing;
        let group = newCode();
        while (localStorage.getItem(groupPrefix + group) !== null) group = newCode();
        // One key records both the assignment and its parent, even if storage fills up.
        localStorage.setItem(groupPrefix + group, [place, group, lesson.group].join("."));
        return { place, group };
      };
      try {
        const locks = navigator.locks;
        if (locks) await locks.request(key, create);
        else create();
        if (btn.isConnected) openPilot(options);
      } catch {
        status.textContent = "Chưa tạo được chuyến trên thiết bị này.";
        btn.disabled = false;
      }
    };
  }
  function exportDebrief(format) {
    if (!form.reportValidity()) return;
    const result = pilotEvidence(lesson, getNext(), reports(), values());
    const filename = "atlas-tong-ket-" + lesson.place;
    if (format === "json") {
      download(JSON.stringify(result, null, 2) + "\n", "application/json", filename + ".json");
      return;
    }
    const { firstTrip, followUp } = result.localLedger;
    const input = result.teacherInput;
    const text = [
      "Atlas by Road · Tổng kết buổi dạy", placeName(firstTrip.destination), "",
      "Giáo viên ghi nhận",
      "Số cặp được giao bài: " + (input.invitedPairs ?? "Chưa ghi"),
      "Số phút chuẩn bị: " + (input.preparationMinutes ?? "Chưa ghi"),
      "Dự định giao lại: " + intentions[input.repeatIntent],
      "Điều cần cho buổi sau: " + adjustments[input.adjustment],
      "Nhu cầu học liệu: " + packInterest[input.packInterest], "",
      "Số liệu trong sổ trên thiết bị",
      "Lượt làm bài đã nhận ở chuyến đầu: " + firstTrip.savedAttempts,
      followUp ? "Đã tạo liên kết chuyến thứ hai: " + placeName(followUp.destination) +
        ". Lượt làm bài đã nhận: " + followUp.savedAttempts : "Chưa tạo liên kết cho chuyến thứ hai.",
      "", "Sổ đếm lượt làm bài. Một cặp có thể làm nhiều lần.",
    ];
    download("\uFEFF" + text.join("\r\n"), "text/plain;charset=utf-8", filename + ".txt");
  }
  $("#pilot-export").onclick = () => exportDebrief("json");
  $("#pilot-text").onclick = () => exportDebrief("txt");
  $("#pilot-back").onclick = () => ledger(lesson.group);
  if (parent) $("#pilot-parent").onclick = () => openPilot({ ...options, lesson: parent });
}
