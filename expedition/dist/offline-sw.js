const scope = self.registration.scope;
const prefix = "atlas-road-offline/" + scope + "/";
const metaName = prefix + "state";
const pointer = new URL("offline-pack-state", scope).href;
let job = null,
  removing = false;

async function activePack() {
  const record = await caches.match(pointer, { cacheName: metaName });
  return record ? record.json() : null;
}
async function prune(keep) {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((n) => n.startsWith(prefix + "pack-") && n !== keep)
      .map((n) => caches.delete(n)),
  );
}
async function broadcast(data) {
  const clients = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  for (const client of clients)
    if (client.url.startsWith(scope))
      client.postMessage({ atlasOffline: data });
}
async function download(task) {
  const old = await activePack();
  await prune(old?.name);
  const options = { cache: "reload", signal: task.controller.signal };
  const response = await fetch(
    new URL("data/offline-pack.json", scope),
    options,
  );
  if (!response.ok) throw Error("Chưa tải được danh mục ngoại tuyến.");
  const manifest = await response.json();
  if (old?.version === manifest.version && (await caches.has(old.name)))
    return old;
  const pack = {
    name: prefix + "pack-" + crypto.randomUUID(),
    version: manifest.version,
    bytes: manifest.bytes,
  };
  const cache = await caches.open(pack.name);
  const queue = manifest.files.values();
  let completed = 0;
  async function copy() {
    for (const path of queue) {
      const url = new URL(path, scope);
      if (!url.href.startsWith(scope))
        throw Error("Đường dẫn trong gói chưa hợp lệ.");
      const res = await fetch(url, options);
      if (
        !res.ok ||
        (!path.endsWith(".html") &&
          res.headers.get("Content-Type")?.includes("text/html"))
      ) {
        throw Error("Chưa tải được " + path);
      }
      await cache.put(url, res);
      completed++;
      const percent = Math.floor((100 * completed) / manifest.files.length);
      if (percent >= task.percent + 5) {
        task.percent = percent;
        await broadcast({ busy: true, percent });
      }
    }
  }
  try {
    // Join every reader before discarding a partial pack.
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, async () => {
        try {
          await copy();
        } catch (err) {
          task.controller.abort();
          throw err;
        }
      }),
    );
    const failure = results.find((r) => r.status === "rejected");
    if (failure) throw failure.reason;
    task.controller.signal.throwIfAborted();
    const meta = await caches.open(metaName);
    await meta.put(pointer, Response.json(pack));
  } catch (err) {
    await caches.delete(pack.name);
    throw err;
  }
  if (old) await caches.delete(old.name);
  return pack;
}
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("message", (event) => {
  const command = event.data?.atlasOffline;
  if (!["status", "install", "cancel", "remove"].includes(command)) return;
  const port = event.ports[0];
  event.waitUntil(
    (async () => {
      try {
        let message = "";
        if (command === "install" && !job && !removing) {
          const task = {
            controller: new AbortController(),
            percent: 0,
            canceled: false,
          };
          job = task;
          try {
            await broadcast({ busy: true, percent: 0 });
            await download(task);
            message = "Đã lưu bản đồ để dùng ngoại tuyến.";
          } catch {
            message = task.canceled
              ? "Đã hủy tải gói."
              : "Tải chưa hoàn tất. Kiểm tra kết nối và dung lượng rồi thử lại.";
          } finally {
            job = null;
          }
        } else if (command === "cancel" && job) {
          job.canceled = true;
          job.controller.abort();
        } else if (command === "remove" && !job && !removing) {
          removing = true;
          try {
            await caches.delete(metaName);
            await prune(null);
          } finally {
            removing = false;
          }
          message = "Đã gỡ gói bản đồ ngoại tuyến.";
        }
        const result = {
          pack: await activePack(),
          busy: !!job,
          percent: job?.percent || 0,
          message,
        };
        port?.postMessage(result);
        if (command !== "status") await broadcast(result);
      } catch {
        port?.postMessage({
          message: "Chưa truy cập được bộ nhớ ngoại tuyến.",
        });
      }
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.startsWith(scope)) return;
  event.respondWith(
    (async () => {
      let network;
      try {
        network = await fetch(req);
        if (network.status < 500) return network;
      } catch {
        /* Recover from the last fully downloaded pack. */
      }
      const pack = await activePack();
      if (pack) {
        const url = new URL(req.url);
        // Teacher, report and itinerary links all enter through the same shell.
        const isHome =
          req.mode === "navigate" &&
          [scope, new URL("index.html", scope).href].includes(
            url.origin + url.pathname,
          );
        const pagePath = url.origin + url.pathname;
        const offlineDocument = req.mode === "navigate" &&
          ["challenge.html","trail-card.html"].some(path => new URL(path, scope).href === pagePath);
        const cached = await caches.match(
          isHome ? new URL("index.html", scope).href : offlineDocument ? pagePath : req,
          { cacheName: pack.name },
        );
        if (cached && isHome) {
          // A device can stay connected to Wi-Fi while the host is unreachable.
          // Tell this particular navigation that it came from the offline pack.
          const html = (await cached.text()).replace(
            /<html\b/i,
            "<html data-offline",
          );
          const headers = new Headers(cached.headers);
          headers.delete("Content-Encoding");
          headers.delete("Content-Length");
          return new Response(html, { headers });
        }
        if (cached) return cached;
      }
      return network || Response.error();
    })(),
  );
});
