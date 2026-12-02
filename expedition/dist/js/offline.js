export function offlineAtlas(panel) {
  const en=document.documentElement.lang==="en", t=(vi,english)=>en?english:vi;
  // Existing offline workers also send these messages to updated clients.
  const messages={
    "Đã lưu bản đồ để dùng ngoại tuyến.":"The atlas is saved for offline use.",
    "Đã hủy tải gói.":"Download canceled.",
    "Đã tạm dừng tải.":"Download paused.",
    "Đã có phiên bản mới. Hãy tải tiếp để nhận bản mới nhất.":"A newer atlas is available. Resume to get the latest version.",
    "Tải chưa hoàn tất. Kiểm tra kết nối và dung lượng rồi thử lại.":"The download did not finish. Check your connection and storage, then retry.",
    "Đã gỡ gói bản đồ ngoại tuyến.":"Offline atlas removed.",
    "Chưa truy cập được bộ nhớ ngoại tuyến.":"Offline storage is unavailable."
  };
  const status = panel.querySelector("[role=status]");
  const get = panel.querySelector("[data-download]");
  const remove = panel.querySelector("[data-remove]");
  const cancel = panel.querySelector("[data-cancel]");
  const discard = panel.querySelector("[data-discard]");
  const progress = panel.querySelector("progress");
  get.textContent=t("Tải bản đồ ngoại tuyến","Download offline atlas");
  cancel.textContent=t("Hủy tải","Cancel download");
  if(discard)discard.textContent=t("Xóa phần tải dở","Discard partial download");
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
  let saved = null, pending = null, resumable = false;
  const mb = new Intl.NumberFormat(en?"en":"vi",{maximumFractionDigits:1});
  function paint(state) {
    if ("pack" in state) saved = state.pack;
    if ("pending" in state) pending = state.pending;
    if ("resumable" in state) resumable = state.resumable;
    const stats = state.stats || pending;
    progress.hidden = !state.busy && !pending;
    cancel.hidden = !state.busy;
    cancel.disabled = !!state.stopping;
    cancel.textContent = resumable ? t("Tạm dừng","Pause download") : t("Hủy tải","Cancel download");
    if(discard)discard.hidden = state.busy || !pending;
    get.hidden = !!state.busy;
    remove.hidden = state.busy || !saved;
    remove.textContent = pending ? t("Gỡ cả hai gói","Remove both downloads") : t("Gỡ gói đã tải","Remove offline atlas");
    progress.value = state.percent || 0;
    get.disabled = false;
    get.textContent = pending ? t("Tải tiếp","Resume download") : saved
      ? t("Kiểm tra bản cập nhật","Check for updates")
      : t("Tải bản đồ ngoại tuyến","Download offline atlas");
    const ready = saved ? t("Gói 46 điểm đến đã sẵn sàng.","All 46 destinations are ready offline.") : "";
    const parts=[];
    if(state.busy){
      parts.push(state.stopping ? t("Đang tạm dừng…","Pausing…") : t("Đang tải bản đồ","Downloading atlas"));
      if(!stats)parts.push(progress.value+"%");
    }else if(state.message){
      parts.push(en ? messages[state.message] || state.message : state.message);
    }
    if(stats && (state.busy || pending)){
      parts.push(t("Đã lưu "+stats.files+"/"+stats.totalFiles+" tệp","Saved "+stats.files+" of "+stats.totalFiles+" files")+
        " · "+mb.format(stats.bytes/1e6)+" / "+mb.format(stats.totalBytes/1e6)+" MB.");
    }
    if(saved && (state.busy || pending)){
      parts.push(t("Bản đồ đã tải vẫn chơi được.","Your installed atlas is still playable."));
    }else if(saved && !state.message?.startsWith("Đã lưu"))parts.push(ready);
    status.textContent = parts.join(" ");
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
  cancel.onclick = () => command(resumable?"pause":"cancel");
  if(discard)discard.onclick = () => command("discard");
  remove.onclick = () => command("remove");
  command("status");
}
