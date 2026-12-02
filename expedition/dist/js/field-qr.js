export async function qrCanvas(url, label, correction="M") {
  const { default: qrCode } = await import("../vendor/qrcode.mjs");
  const qr = qrCode(0, correction);
  qr.addData(url);
  qr.make();
  const side = qr.getModuleCount();
  const canvas = document.createElement("canvas");
  const scale = 8;
  canvas.dataset.moduleScale=String(scale);
  canvas.width = canvas.height = (side + 8) * scale;
  canvas.setAttribute("aria-label", label);
  canvas.setAttribute("role", "img");
  const pen = canvas.getContext("2d");
  pen.fillStyle = "white";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = "black";
  for (let row = 0; row < side; row++)
    for (let col = 0; col < side; col++)
      if (qr.isDark(row, col)) pen.fillRect((col + 4) * scale, (row + 4) * scale, scale, scale);
  return canvas;
}

export async function displayReportQR(container, url) {
  const canvas = await qrCanvas(url, "Mã QR chứa liên kết phiếu kết quả");
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = "atlas-phieu-qr.png";
  link.textContent = "Lưu ảnh QR";
  container.replaceChildren(canvas, link);
}

export function scanReports({ filter, parse, modal, title, safe, finish }) {
  modal(title("SỔ KẾT QUẢ", "Thu phiếu bằng QR") +
    "<p>" + (filter ? "Chuyến " + safe(filter) + ". " : "") +
    "Đưa lần lượt mã của các nhóm vào khung hình hoặc chọn các ảnh QR. Thiết bị giải mã tại chỗ.</p>" +
    '<div class="field-links"><button id="qr-camera" class="outline">Mở camera</button>' +
    '<label class="outline" for="qr-images">Chọn ảnh QR</label><input id="qr-images" type="file" accept="image/*" multiple></div>' +
    '<video id="qr-preview" muted playsinline hidden></video><p id="qr-status" role="status">Mỗi ảnh chứa một phiếu.</p>' +
    '<p id="qr-count">0 phiếu chờ kiểm tra</p><button class="primary" id="qr-done">Về bước kiểm tra và lưu</button></div>');
  const dialog = document.querySelector("#dialog");
  const camera = dialog.querySelector("#qr-camera"), video = dialog.querySelector("video");
  const file = dialog.querySelector("#qr-images"), done = dialog.querySelector("#qr-done");
  const status = dialog.querySelector("#qr-status"), count = dialog.querySelector("#qr-count");
  const pending = new Set();
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let stream, timer, generation = 0, active = true, decodePromise;
  function decoder() {
    return decodePromise ||= import("../vendor/jsQR.js").then(() => globalThis.jsQR)
      .catch(error => { decodePromise = null; throw error; });
  }
  function stop() {
    generation++;
    clearTimeout(timer);
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    video.srcObject = null;
    video.hidden = true;
    camera.disabled = false;
    camera.textContent = "Mở camera";
  }
  function dispose() {
    if (!active) return;
    active = false;
    stop();
    observer.disconnect();
    dialog.removeEventListener("close", closed);
    window.removeEventListener("pagehide", dispose);
    document.removeEventListener("visibilitychange", visibility);
  }
  const closed = () => { if (!dialog.open) dispose(); };
  const visibility = () => { if (document.hidden) stop(); };
  const observer = new MutationObserver(() => { if (!camera.isConnected) dispose(); });
  observer.observe(document.querySelector("#dialog-body"), { childList: true });
  dialog.addEventListener("close", closed);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", dispose);
  function read(image, width, height, decode) {
    const scale = Math.min(1, 1400 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return decode(pixels.data, pixels.width, pixels.height, { inversionAttempts: "dontInvert" })?.data;
  }
  function accept(value) {
    const hash = value?.indexOf("#report=") ?? -1;
    const report = hash < 0 ? null : parse(value.slice(hash + 8));
    if (!report) return "Mã chưa phải phiếu Atlas hợp lệ.";
    if (filter && report.group !== filter) return "Phiếu thuộc chuyến " + report.group + ".";
    if (pending.has(report.raw)) return "Đã quét phiếu này.";
    pending.add(report.raw);
    count.textContent = pending.size + " phiếu chờ kiểm tra";
    return "Đã đọc phiếu " + report.id + ".";
  }
  camera.onclick = async () => {
    if (stream) { stop(); status.textContent = "Đã tắt camera."; return; }
    const request = ++generation;
    camera.disabled = true;
    try {
      const decode = await decoder();
      if (!active || request !== generation) return;
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      if (!active || request !== generation || !dialog.open) {
        media.getTracks().forEach(t => t.stop()); return;
      }
      stream = media;
      video.srcObject = stream;
      video.hidden = false;
      await video.play();
      if (!active || request !== generation) return;
      camera.textContent = "Tắt camera";
      camera.disabled = false;
      status.textContent = "Đưa mã QR của nhóm vào khung.";
      function frame() {
        if (!active || request !== generation) return;
        try {
          if (video.readyState >= 2 && video.videoWidth) {
            const value = read(video, video.videoWidth, video.videoHeight, decode);
            if (value) status.textContent = accept(value);
          }
        } catch { stop(); status.textContent = "Chưa đọc được khung hình. Bạn có thể chọn ảnh QR."; return; }
        timer = setTimeout(frame, 240);
      }
      frame();
    } catch {
      if (active && request === generation) {
        stop(); status.textContent = "Chưa mở được camera. Bạn có thể chọn nhiều ảnh QR hoặc dán liên kết.";
      }
    }
  };
  file.onchange = async () => {
    const files = [...file.files];
    file.disabled = done.disabled = true;
    let unread = 0;
    try {
      const decode = await decoder();
      for (const item of files) {
        if (!active) break;
        const url = URL.createObjectURL(item);
        try {
          const img = new Image();
          img.src = url;
          await img.decode();
          if (!active) break;
          const value = read(img, img.naturalWidth, img.naturalHeight, decode);
          const previous = pending.size;
          const message = accept(value);
          if (previous === pending.size && message !== "Đã quét phiếu này.") unread++;
        } catch { unread++; }
        finally { URL.revokeObjectURL(url); }
      }
      status.textContent = "Đã kiểm tra " + files.length + " ảnh. " + unread + " ảnh chưa có phiếu phù hợp.";
    } catch { status.textContent = "Chưa mở được bộ đọc QR. Hãy dùng liên kết phiếu."; }
    finally { file.disabled = done.disabled = false; file.value = ""; }
  };
  done.onclick = () => { dispose(); finish([...pending]); };
}
