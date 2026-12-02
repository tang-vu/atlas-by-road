export function offlineAtlas(panel) {
  const en=document.documentElement.lang==="en", t=(vi,english)=>en?english:vi;
  // Existing offline workers also send these messages to updated clients.
  const messages={
    "Đã lưu bản đồ để dùng ngoại tuyến.":"The atlas is saved for offline use.",
    "Đã hủy tải gói.":"Download canceled.",
    "Tải chưa hoàn tất. Kiểm tra kết nối và dung lượng rồi thử lại.":"The download did not finish. Check your connection and storage, then retry.",
    "Đã gỡ gói bản đồ ngoại tuyến.":"Offline atlas removed.",
    "Chưa truy cập được bộ nhớ ngoại tuyến.":"Offline storage is unavailable."
  };
  const status = panel.querySelector("[role=status]");
  const get = panel.querySelector("[data-download]");
  const remove = panel.querySelector("[data-remove]");
  const cancel = panel.querySelector("[data-cancel]");
  const progress = panel.querySelector("progress");
  get.textContent=t("Tải bản đồ ngoại tuyến","Download offline atlas");
  cancel.textContent=t("Hủy tải","Cancel download");
  remove.textContent=t("Gỡ gói đã tải","Remove offline atlas");
  progress.setAttribute("aria-label",t("Đang tải gói ngoại tuyến","Offline download progress"));
  if (
    !isSecureContext ||
    !("serviceWorker" in navigator) ||
    !("caches" in window)
  ) {
    status.textContent =
      t("Tải ngoại tuyến cần trình duyệt hỗ trợ lưu bản đồ và kết nối HTTPS hoặc localhost.",
        "Offline downloads require a browser with offline storage and an HTTPS or localhost connection.");
    get.hidden = true;
    return;
  }
  let saved = null;
  function paint(state) {
    if ("pack" in state) saved = state.pack;
    progress.hidden = cancel.hidden = !state.busy;
    get.hidden = !!state.busy;
    remove.hidden = state.busy || !saved;
    progress.value = state.percent || 0;
    get.disabled = false;
    get.textContent = saved
      ? t("Kiểm tra bản cập nhật","Check for updates")
      : t("Tải bản đồ ngoại tuyến","Download offline atlas");
    const ready = saved ? t("Gói 46 điểm đến đã sẵn sàng.","All 46 destinations are ready offline.") : "";
    status.textContent = state.busy
      ? t("Đang tải bản đồ · ","Downloading atlas · ") + progress.value + "%"
      : state.message
        ? (en ? messages[state.message] || state.message : state.message) +
          (saved && !state.message.startsWith("Đã lưu") ? " " + ready : "")
        : ready;
  }
  function send(worker, command) {
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = (e) => {
        channel.port1.close();
        resolve(e.data);
      };
      worker.postMessage({ atlasOffline: command }, [channel.port2]);
    });
  }
  const service = navigator.serviceWorker;
  async function command(action) {
    try {
      let registration = await service.getRegistration(
        new URL("./", document.baseURI),
      );
      // Do not send Atlas commands to a worker belonging to a parent application.
      const script = new URL("offline-sw.js", document.baseURI).href;
      if (registration?.active?.scriptURL !== script) registration = null;
      if (!registration && action !== "install") return;
      if (!registration) {
        await service.register(script);
        registration = await service.ready;
      }
      paint(await send(registration.active, action));
    } catch {
      paint({
        message:
          t("Trình duyệt chưa lưu được gói. Kiểm tra kết nối hoặc quyền lưu trữ rồi thử lại.",
            "The atlas could not be saved. Check the connection and browser storage, then retry."),
      });
    }
  }
  service.addEventListener("message", (e) => {
    if (
      e.source?.scriptURL === new URL("offline-sw.js", document.baseURI).href &&
      e.data?.atlasOffline
    )
      paint(e.data.atlasOffline);
  });
  get.onclick = () => {
    get.disabled = true;
    status.textContent = t("Đang kiểm tra gói bản đồ…","Checking the offline atlas…");
    command("install");
  };
  cancel.onclick = () => command("cancel");
  remove.onclick = () => command("remove");
  command("status");
}
