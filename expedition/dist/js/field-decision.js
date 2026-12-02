import { evaluateClassDecision } from "./tapeout.js";

const targets = [50, 75, 90, 100];
export function decisionFragment(source, place, votes, percent = 75, action = "open") {
  return "#decision=" + ["1", source, place, ...votes, percent, action].join(".");
}
export function parseDecision(fragment, places) {
  if (!fragment.startsWith("#decision=") || fragment.length > 180) return null;
  const parts = fragment.slice(10).split(".");
  const [version, source, id, ...rest] = parts;
  const values = rest.slice(0, 3);
  const votes = values.map(Number);
  const percent = Number(rest[3]), action = rest[4];
  if (parts.length !== 8 || version !== "1" || !["sample", "class"].includes(source) ||
      !places.has(id) || !values.every(v => /^(0|[1-9]\d{0,8})$/.test(v)) ||
      !votes.some(Boolean) || !targets.includes(percent) ||
      !["open", "review", "advance"].includes(action)) return null;
  return { place: places.get(id), source, votes, percent, action };
}

export async function viewDecision({ info, notes, modal, title, safe, copyBox, wireCopy, toast, download, invalid }) {
  if (!info) { invalid(); return; }
  const { place, source, votes, percent, action } = info;
  modal(title("FABX #81 · X LAYER", "Nên ôn lại hay chuyển bài?") +
    '<p id="decision-loading">Đang đối chiếu số phiếu với ngưỡng của giáo viên…</p></div>');
  const loading = document.querySelector("#decision-loading");
  try {
    const note = (await notes())[place.id];
    const attempts = votes.reduce((sum, n) => sum + n, 0);
    const result = await evaluateClassDecision(votes[note.answer], attempts, percent);
    if (!loading.isConnected || !document.querySelector("#dialog").open) return;
    const outcome = result.reached ? "advance" : "review";
    const link = new URL("./", location.href);
    link.hash = decisionFragment(source, place.id, votes, percent, outcome);
    const matches = action === "open" ? "" : action === outcome
      ? '<p class="receipt-status" id="decision-match">Khớp · Decision reproduced.</p>'
      : '<p class="receipt-status mismatch" id="decision-match">Không khớp · Kết luận trong liên kết khác kết quả tính lại.</p>';
    const guidance = result.reached
      ? "Cho các cặp vận dụng lời giải ở một địa danh mới và chỉ ra chi tiết khác biệt."
      : "Mở lại ảnh và yêu cầu mỗi cặp nêu một chi tiết ủng hộ đáp án “" + note.options[note.answer] + "”.";
    const proofMode = result.mode === "live" ? "X Layer trực tiếp · Live read" : "Phát lại mạch đã lưu · Offline replay";
    modal(title((source === "sample" ? "SỐ LIỆU MINH HỌA" : "SỐ LIỆU TỔNG HỢP") + " · FABX #81",
      result.reached ? "Lớp đã đạt ngưỡng" : "Ôn lại câu hỏi này") + matches +
      '<p><b>' + safe(place.name) + '</b> · ' + safe(note.question) + '</p>' +
      '<p class="decision-total"><strong>' + result.correct + '/' + attempts + '</strong> phiếu đúng. Cần <b>' +
      result.required + ' phiếu đúng</b> để đạt ' + percent + '%.</p>' +
      '<label class="field-label" for="decision-threshold">Ngưỡng giáo viên chọn</label><select id="decision-threshold">' +
      targets.map(n => '<option value="' + n + '"' + (n === percent ? ' selected' : '') + '>' + n + '%</option>').join("") +
      '</select><p>' + safe(guidance) + '</p><details><summary>Ảnh, lời giải và nguồn</summary><img class="field-photo" src="' +
      safe(place.image) + '" alt="' + safe(place.name) + '"><p>' + safe(note.explanation) + '</p><a target="_blank" rel="noopener" href="' +
      safe(note.source) + '">Nguồn địa lý</a></details>' +
      '<details id="decision-proof" open><summary>' + proofMode + ' · FabX #81</summary><p>Mạch so sánh số phiếu đúng với số cần đạt. Số phiếu do trình duyệt cung cấp. ' +
      '<a href="' + safe(result.blockUrl) + '" target="_blank" rel="noopener">Khối ' + result.block + '</a>.</p>' +
      result.rounds.map(r => '<code>' + safe(r.input) + ' → ' + safe(r.output) + '</code>').join(" · ") + '</details>' +
      copyBox("decision-link", "Kiểm tra trên thiết bị khác · Chỉ chia sẻ số phiếu tổng hợp") +
      '<div class="field-links"><button class="text-btn" id="decision-download">Tải dữ liệu kiểm chứng</button>' +
      '<a href="assets/verify-decision.mjs" download>Tải công cụ kiểm chứng (.mjs)</a>' +
      '<a href="landforms-unit.html">Học liệu Hạ Long – Phú Sĩ</a></div>' +
      '<details><summary>Kiểm tra độc lập trên máy tính</summary><p>Lưu hai tệp vào cùng thư mục. Với Node.js 22 trở lên, chạy</p>' +
      '<code>node verify-decision.mjs atlas-quyet-dinh-' + safe(place.id) + '.json</code></details></div>');
    wireCopy("#decision-link", link.href, toast);
    document.querySelector("#decision-download").onclick = () => download(JSON.stringify({
      format: "atlas-class-decision-v1", source, place: place.id, votes, result,
    }, null, 2), "application/json", "atlas-quyet-dinh-" + place.id + ".json");
    document.querySelector("#decision-threshold").onchange = e => {
      const next = Number(e.currentTarget.value);
      location.hash = decisionFragment(source, place.id, votes, next);
    };
  } catch {
    if (loading.isConnected) loading.innerHTML = 'Chưa đọc được dữ liệu. <button class="outline">Thử lại</button>';
    const retry = loading.querySelector("button");
    if (retry) retry.onclick = () => viewDecision({ info, notes, modal, title, safe, copyBox, wireCopy, toast, download, invalid });
  }
}
