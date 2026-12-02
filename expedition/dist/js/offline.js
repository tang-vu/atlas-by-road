export function offlineAtlas(panel) {
  const status = panel.querySelector("[role=status]");
  const get = panel.querySelector("[data-download]");
  const remove = panel.querySelector("[data-remove]");
  const cancel = panel.querySelector("[data-cancel]");
  const progress = panel.querySelector("progress");
  if (
    !isSecureContext ||
    !("serviceWorker" in navigator) ||
    !("caches" in window)
  ) {
    status.textContent =
      "Tải ngoại tuyến cần trình duyệt hỗ trợ lưu bản đồ và kết nối HTTPS hoặc localhost.";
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
      ? "Kiểm tra bản cập nhật"
      : "Tải bản đồ ngoại tuyến";
    const ready = saved ? "Gói 46 điểm đến đã sẵn sàng." : "";
    status.textContent = state.busy
      ? "Đang tải bản đồ · " + progress.value + "%"
      : state.message
        ? state.message +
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
          "Trình duyệt chưa lưu được gói. Kiểm tra kết nối hoặc quyền lưu trữ rồi thử lại.",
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
    status.textContent = "Đang kiểm tra gói bản đồ…";
    command("install");
  };
  cancel.onclick = () => command("cancel");
  remove.onclick = () => command("remove");
  command("status");
}
