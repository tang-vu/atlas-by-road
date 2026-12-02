const commonHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const json = (data, status = 200) => Response.json(data, { status, headers: commonHeaders });
const html = (body, status = 200) => new Response(body, { status, headers: {
  ...commonHeaders, "Content-Type": "text/html;charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
}});
const options = {
  experience: ["class", "preview"],
  followStatus: ["unknown", "none", "created", "returned"],
  repeatIntent: ["undecided", "yes", "no"],
  adjustment: ["unanswered", "ready", "time", "devices", "curriculum", "returns"],
  packInterest: ["unasked", "free", "preview", "budget"],
};
const ranges = { invitedPairs: [1, 1000], preparationMinutes: [0, 1440],
  firstAttempts: [0, 999999], followAttempts: [0, 999999],
  pairedAttempts: [0, 999999], correctedAttempts: [0, 999999], lostCorrectAttempts: [0, 999999] };
const offerChoices = {
  offerDecision: ["unasked", "decline", "need_sample", "seek_approval", "would_buy"],
  buyerRole: ["unanswered", "teacher", "department", "budget_holder", "other"],
};
const fields = new Set(["token", "consent", "firstPlace", "followPlace", ...Object.keys(options), ...Object.keys(offerChoices), ...Object.keys(ranges)]);
const places = new Set("angkor-wat bagan borobudur bromo great-wall ha-long-bay mount-fuji petra sigiriya taj-mahal ait-benhaddou avenue-baobabs kilimanjaro lalibela pyramids sossusvlei table-mountain victoria-falls geirangerfjord giants-causeway gullfoss matterhorn meteora mont-saint-michel neuschwanstein plitvice sella-pass chichen-itza delicate-arch grand-canyon moraine-lake niagara pitons tikal iguazu machu-picchu perito-moreno salar-uyuni torres-paine bora-bora milford-sound rano-raraku twelve-apostles uluru whitehaven lemaire-channel".split(" "));
const validToken = value => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
function clean(data) {
  if (data.consent !== true || !validToken(data.token) || Object.keys(data).some(k => !fields.has(k))) return null;
  const result = {};
  for (const [key, choices] of Object.entries(options)) {
    if (!choices.includes(data[key])) return null;
    result[key] = data[key];
  }
  for (const key of ["firstPlace", "followPlace"]) {
    const value = data[key] ?? null;
    if (value !== null && !places.has(value)) return null;
    result[key] = value;
  }
  for (const [key, choices] of Object.entries(offerChoices)) {
    const value = Object.hasOwn(data, key) ? data[key] : choices[0];
    if (!choices.includes(value)) return null;
    result[key] = value;
  }
  result.offerId = result.offerDecision === "unasked" ? null : "geo3-v1";
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const n = data[key] ?? null;
    if (n !== null && (!Number.isInteger(n) || n < min || n > max)) return null;
    result[key] = n;
  }
  if (["none","unknown"].includes(result.followStatus) && (result.followPlace !== null || result.followAttempts !== null)) return null;
  if (result.followStatus === "returned" && result.followAttempts === 0) return null;
  if (result.followStatus === "created" && result.followAttempts > 0) return null;
  const { pairedAttempts, correctedAttempts, lostCorrectAttempts, firstAttempts } = result;
  if ([pairedAttempts, correctedAttempts, lostCorrectAttempts].some(n => n !== null) &&
      (result.experience !== "class" || [pairedAttempts, correctedAttempts, lostCorrectAttempts].includes(null) ||
       correctedAttempts + lostCorrectAttempts > pairedAttempts ||
       (firstAttempts !== null && pairedAttempts > firstAttempts))) return null;
  return result;
}
async function smallBody(request) {
  if (Number(request.headers.get("content-length")) > 4096 || !request.body) throw Error();
  const reader = request.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4096) { await reader.cancel(); throw Error(); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const body = await new Blob(chunks).text();
  const parsed = JSON.parse(body);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error();
  return parsed;
}
async function recordId(token) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
}
const owner = (request, env) => Boolean(request.headers.get("oai-authenticated-user-id") &&
  env.ATLAS_OWNER_EMAIL && request.headers.get("oai-authenticated-user-email")?.trim().toLowerCase() ===
  env.ATLAS_OWNER_EMAIL.trim().toLowerCase());

async function submit(request, env, withdraw) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Hãy dùng biểu mẫu của Atlas." }, 403);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
    return json({ error: "Nội dung chưa hợp lệ." }, 415);
  let data;
  try { data = await smallBody(request); } catch { return json({ error: "Nội dung quá dài hoặc chưa hợp lệ." }, 400); }
  if (!validToken(data.token)) return json({ error: "Mã phản hồi chưa hợp lệ." }, 400);
  const id = await recordId(data.token);
  if (withdraw) {
    if (Object.keys(data).length !== 1) return json({ error: "Yêu cầu chưa hợp lệ." }, 400);
    await env.DB.prepare("DELETE FROM feedback WHERE id = ?").bind(id).run();
    return json({ ok: true });
  }
  const payload = clean(data);
  if (!payload) return json({ error: "Hãy kiểm tra các lựa chọn, số liệu và ô đồng ý chia sẻ." }, 400);
  const now = Date.now();
  // A retry edits the same submission. No class code, identifier of a learner,
  // email address or raw token is written. Bound creation while allowing edits.
  const saved = await env.DB.prepare(`INSERT INTO feedback (id, kind, payload, created_at, updated_at)
    SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM feedback WHERE id = ?)
      OR (SELECT count(*) FROM feedback WHERE created_at > ?) < 1200
    ON CONFLICT(id) DO UPDATE SET kind=excluded.kind, payload=excluded.payload, updated_at=excluded.updated_at`)
    .bind(id, payload.experience, JSON.stringify(payload), now, now, id, now - 3600000).run();
  if (saved.meta.changes < 1) return json({ error: "Hộp phản hồi đang bận. Xin thử lại sau." }, 429);
  return json({ ok: true });
}
async function dashboard(url, env) {
  const cursor = url.searchParams.get("cursor");
  if (cursor !== null && !/^\d{1,15}\.[0-9a-f]{64}$/.test(cursor)) return json({ error: "Trang chưa hợp lệ." }, 400);
  const [time, id] = cursor?.split(".") || [];
  const rows = cursor ? env.DB.prepare("SELECT id,payload,updated_at FROM feedback WHERE (updated_at,id) < (?,?) ORDER BY updated_at DESC,id DESC LIMIT 51").bind(Number(time), id)
    : env.DB.prepare("SELECT id,payload,updated_at FROM feedback ORDER BY updated_at DESC,id DESC LIMIT 51");
  const [counts, page] = await env.DB.batch([env.DB.prepare("SELECT kind, count(*) AS n FROM feedback GROUP BY kind"), rows]);
  const totals = { class: 0, preview: 0 };
  for (const { kind, n } of counts.results) if (Object.hasOwn(totals, kind)) totals[kind] = n;
  const last = page.results[49];
  return json({ totals, rows: page.results.slice(0,50).map(r => ({ ...JSON.parse(r.payload), updatedAt: new Date(r.updated_at).toISOString() })),
    nextCursor: page.results.length > 50 ? last.updated_at + "." + last.id : null });
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    try {
      if (path === "/" && request.method === "GET") return html(FORM_HTML);
      if ((path === "/owner" || path === "/api/owner/feedback") && request.method === "GET") {
        if (!owner(request, env)) return path === "/owner"
          ? html('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hộp phản hồi Atlas</title><main><h1>Hộp phản hồi của chủ dự án</h1><p>Đăng nhập bằng tài khoản chủ sở hữu Atlas để xem tổng kết.</p><a href="/signin-with-chatgpt?return_to=%2Fowner">Đăng nhập với ChatGPT</a></main></html>',403)
          : json({ error: "Chỉ chủ dự án được xem phản hồi." }, 403);
        return path === "/owner" ? html(OWNER_HTML) : await dashboard(url, env);
      }
      if (request.method === "POST" && (path === "/api/feedback" || path === "/api/withdraw"))
        return await submit(request, env, path === "/api/withdraw");
      return json({ error: "Không có đường dẫn này." },404);
    } catch { return json({ error: "Dịch vụ chưa hoàn tất yêu cầu. Bạn có thể thử lại." },503); }
  },
};
