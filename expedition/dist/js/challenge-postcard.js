import { worldMap } from "./maps.js";
import { validPin } from "./hunt-codec.js";
import { pinDistanceText } from "./itinerary-overview.js";

const WIDTH = 1080;
const HEIGHT = 1350;
const MAX_SCORE = 1000;
const ink = "#172f2c";
const panel = "#173934";
const paper = "#f5f2e8";
const muted = "#50665d";
const own = "#ffd077";
const other = "#99e2ff";
const target = "#c3f3a4";
const font = 'DM, "DM Sans", Arial, sans-serif';

let landRequest;
function landPaths() {
  if (!landRequest) {
    const host = document.createElement("div");
    landRequest = worldMap(host, [], () => {}).then(() =>
      Array.from(host.querySelectorAll("path.country"), p => new Path2D(p.getAttribute("d")))
    ).catch(error => { landRequest = null; throw error; });
  }
  return landRequest;
}

function marker(ctx, x, y, kind) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  if (kind === "pin") {
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
  } else if (kind === "friend") {
    ctx.moveTo(0, -18); ctx.lineTo(17, 13); ctx.lineTo(-17, 13); ctx.closePath();
  } else {
    ctx.moveTo(0, -9); ctx.lineTo(9, 0); ctx.lineTo(0, 9); ctx.lineTo(-9, 0); ctx.closePath();
  }
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#102923"; ctx.lineWidth = kind === "target" ? 4 : 8; ctx.stroke();
  if (kind === "target") {
    ctx.fillStyle = target; ctx.fill();
  } else {
    ctx.strokeStyle = kind === "pin" ? own : other;
    ctx.lineWidth = 4; ctx.stroke();
  }
  ctx.restore();
}

function miniMap(ctx, box, round, land) {
  const wrap = 720;
  const {x, y, w, h} = box;
  const pins = [round.actual, round.pin, ...(round.friendPin ? [round.friendPin] : [])];
  const points = pins.map(([lat, lon]) => [((lon + 180) * 2) % wrap, (82 - lat) * 2]);
  // Cut the projection in the largest empty gap. Pacific guesses stay next to each other.
  const sorted = points.map(p => p[0]).sort((a, b) => a - b);
  let cut = sorted[0], largest = -1;
  for (let i = 0; i < sorted.length; i++) {
    const next = sorted[i + 1] ?? sorted[0] + wrap;
    if (next - sorted[i] > largest) { largest = next - sorted[i]; cut = next % wrap; }
  }
  for (const p of points) if (p[0] < cut) p[0] += wrap;
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min((w - 48) / Math.max(maxX - minX, 1), (h - 48) / Math.max(maxY - minY, 1), 3.2);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const halfW = w / (2 * scale), halfH = h / (2 * scale);

  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 13); ctx.clip();
  ctx.fillStyle = panel; ctx.fillRect(x, y, w, h);
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  ctx.fillStyle = "#3e5e52"; ctx.strokeStyle = "#577466"; ctx.lineWidth = 0.55 / scale;
  const start = Math.floor((cx - halfW) / wrap), end = Math.floor((cx + halfW) / wrap);
  for (let tile = start; tile <= end; tile++) {
    ctx.save(); ctx.translate(tile * wrap, 0);
    for (const path of land) { ctx.fill(path, "evenodd"); ctx.stroke(path); }
    ctx.restore();
  }
  const step = scale >= 1.5 ? 20 : 60;
  ctx.beginPath();
  const bottom = Math.min(344, cy + halfH), top = Math.max(-16, cy - halfH);
  for (let gx = Math.ceil((cx - halfW) / step) * step; gx < cx + halfW; gx += step) {
    ctx.moveTo(gx, top); ctx.lineTo(gx, bottom);
  }
  for (let gy = 164 - Math.floor((164 - top) / step) * step; gy < bottom; gy += step) {
    ctx.moveTo(cx - halfW, gy); ctx.lineTo(cx + halfW, gy);
  }
  ctx.strokeStyle = "#8fa89b55"; ctx.lineWidth = 1 / scale; ctx.stroke();
  ctx.restore();
  const at = (i, kind) => marker(ctx, x + w / 2 + (points[i][0] - cx) * scale, y + h / 2 + (points[i][1] - cy) * scale, kind);
  if (round.friendPin) at(2, "friend");
  at(1, "pin"); at(0, "target");
  ctx.restore();
}

function label(ctx, value, x, y, size, color = ink, weight = 500) {
  ctx.font = weight + " " + size + "px " + font;
  ctx.fillStyle = color; ctx.fillText(String(value), x, y);
}

function fit(ctx, value, x, y, width, size, color = ink, weight = 700) {
  const words = String(value).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ").trim();
  ctx.font = weight + " " + size + "px " + font;
  const adjusted = Math.min(size, Math.max(25, Math.floor(size * width / Math.max(ctx.measureText(words).width, 1))));
  ctx.font = weight + " " + adjusted + "px " + font;
  let draw = words;
  if (ctx.measureText(draw).width > width) {
    const chars = Array.from(draw);
    while (chars.length && ctx.measureText(chars.join("") + "…").width > width) chars.pop();
    draw = chars.join("") + "…";
  }
  label(ctx, draw, x, y, adjusted, color, weight);
}

function progressPlot(ctx, box, round, format, en) {
  const {x, y, w, h} = box;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 13);
  ctx.fillStyle = panel; ctx.fill();
  const left = x + 33, right = x + w - 34, middle = y + 96;
  label(ctx, en ? "ROUND SCORE" : "ĐIỂM VÒNG", left, y + 42, 23, "#c1d4c8", 650);
  ctx.strokeStyle = "#68877a"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(left, middle); ctx.lineTo(right, middle); ctx.stroke();
  for (let i = 0; i <= 4; i++) {
    const tick = left + (right - left) * i / 4;
    ctx.beginPath(); ctx.moveTo(tick, middle - 10); ctx.lineTo(tick, middle + 10); ctx.stroke();
  }
  const xScore = score => left + (right - left) * score / MAX_SCORE;
  if (Number.isInteger(round.friendPoints)) marker(ctx, xScore(round.friendPoints), middle, "friend");
  marker(ctx, xScore(round.points), middle, "pin");
  label(ctx, "0", left, y + h - 22, 24, "#d4e1d7");
  ctx.textAlign = "right";
  label(ctx, format(MAX_SCORE), right, y + h - 22, 24, "#d4e1d7");
  ctx.textAlign = "left";
}

// All coordinates use [latitude, longitude]. The game supplies its awarded scores and great-circle distances.
export async function challengePostcard({ en = false, date = "", title = "", rounds, reveal = false, friendTarget = null, atlasOpponent = false, rivalName }) {
  const t = (vi, english) => en ? english : vi;
  const rival = rivalName ? {
    name:rivalName,score:rivalName,pin:rivalName,benchmark:rivalName,offBy:rivalName+t(" đoán cách đáp án ", " missed by "),
  } : atlasOpponent ? {
    name: "Atlas", score: t("Điểm mẫu Atlas", "Atlas reference score"), pin: t("Ghim mẫu Atlas", "Atlas reference pin"),
    benchmark: t("Mốc điểm Atlas", "Atlas target"), offBy: t("Ghim mẫu Atlas cách đáp án ", "The Atlas reference pin was off by "),
  } : {
    name: t("Bạn bè", "Friend"), score: t("Điểm bạn bè", "Friend’s score"), pin: t("Ghim bạn bè", "Friend’s pin"),
    benchmark: t("Mốc điểm bạn bè", "Friend’s target"), offBy: t("Ghim bạn bè cách đáp án ", "Friend’s guess was off by "),
  };
  const format = new Intl.NumberFormat(en ? "en" : "vi", {maximumFractionDigits: 0}).format;
  const validScore = score => Number.isInteger(score) && score >= 0 && score <= MAX_SCORE;
  const validKm = km => Number.isFinite(km) && km >= 0 && km <= 20100;
  if (!Array.isArray(rounds) || rounds.length !== 3 || rounds.some(r => !r || !validPin(r.pin) || !validPin(r.actual) ||
      !validScore(r.points) || !validKm(r.km) || (r.friendPin != null && !validPin(r.friendPin)) ||
      (r.friendPoints != null && !validScore(r.friendPoints)) || (r.friendKm != null && !validKm(r.friendKm)))) {
    throw new TypeError("Expected three completed photo rounds.");
  }
  const scored = rounds.every(r => validScore(r.friendPoints));
  const opponentTotal = scored ? rounds.reduce((sum, r) => sum + r.friendPoints, 0) :
    Number.isInteger(friendTarget) && friendTarget >= 0 && friendTarget <= 3000 ? friendTarget : null;
  const friendPins = rounds.some(r => validPin(r.friendPin));
  const friendPoints = rounds.some(r => validScore(r.friendPoints));
  const total = rounds.reduce((sum, r) => sum + r.points, 0);
  const showAnswers = reveal === true;
  const cardTitle = t("Ba vòng đoán ảnh", "Three photos, three guesses");
  const validDate = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const isNamed = showAnswers && typeof title === "string" && title.trim();
  const course = validDate ? date + " · UTC" : isNamed ? title.slice(0, 120) : t("Bộ ảnh tự chọn", "Custom photo course");
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable.");
  ctx.canvas.width = WIDTH; ctx.canvas.height = HEIGHT;
  await document.fonts?.ready;
  const land = showAnswers ? await landPaths().catch(() => []) : [];
  ctx.fillStyle = paper; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = ink; ctx.fillRect(0, 0, WIDTH, 366);
  label(ctx, "ATLAS BY ROAD", 52, 65, 30, "#d0efab", 750);
  ctx.textAlign = "right"; fit(ctx, course, WIDTH - 52, 65, 570, 28, "#d5dfd6", 500); ctx.textAlign = "left";
  ctx.fillStyle = "#688478"; ctx.fillRect(52, 91, WIDTH - 104, 2);
  fit(ctx, cardTitle, 50, 168, WIDTH - 100, 65, paper);
  const userLabel = t("ĐIỂM CỦA BẠN", "YOUR SCORE");
  label(ctx, userLabel, 53, 223, 24, "#c9d7ce", 600);
  label(ctx, format(total), 48, 325, 103, "#e0f9a7", 750);
  const scoreWidth = ctx.measureText(format(total)).width;
  label(ctx, "/ " + format(3000), 65 + scoreWidth, 319, 39, "#b9ccbf", 500);
  if (opponentTotal !== null) {
    const group = scored ? rival.score : rival.benchmark;
    fit(ctx, group.toLocaleUpperCase(en ? "en" : "vi"), 655, 223, WIDTH - 707, 24, "#c9d7ce", 600);
    label(ctx, format(opponentTotal), 651, 315, 79, "#e0d6ff", 650);
  }

  const alt = [cardTitle + ". " + course + ".", t("Bạn được ", "You scored ") + format(total) + " / " + format(3000) + "."];
  if (opponentTotal !== null) alt.push((scored ? rival.score : rival.benchmark) + " · " + format(opponentTotal) + ".");
  const rowTop = 465, rowHeight = 220, rowGap = 12;
  const pinLabel = showAnswers ? t("Ghim của bạn", "Your pin") : t("Điểm của bạn", "Your score");
  const friendLabel = showAnswers ? rival.pin : rival.score;
  const legend = [[pinLabel, "pin"]];
  if (showAnswers ? friendPins : friendPoints) legend.push([friendLabel, "friend"]);
  if (showAnswers) legend.push([t("Đáp án", "Landmark"), "target"]);
  let lx = 70;
  for (const [text, kind] of legend) {
    marker(ctx, lx, 420, kind); label(ctx, text, lx + 25, 429, 28);
    lx += 64 + ctx.measureText(text).width;
  }
  const coords = ([lat, lon]) => lat.toFixed(2) + "°, " + lon.toFixed(2) + "°";
  rounds.forEach((r, i) => {
    const y = rowTop + i * (rowHeight + rowGap);
    ctx.beginPath(); ctx.roundRect(50, y, 980, rowHeight, 15);
    ctx.fillStyle = "#fffcf4"; ctx.fill(); ctx.strokeStyle = "#bcc7b8"; ctx.lineWidth = 2; ctx.stroke();
    const box = { x: 66, y: y + 15, w: 467, h: 190 };
    if (showAnswers) miniMap(ctx, box, r, land);
    else progressPlot(ctx, box, r, format, en);
    const left = 540, room = 458, stage = t("VÒNG ", "ROUND ") + (i + 1);
    label(ctx, stage, left, y + 48, 25, muted, 700);
    const placeName = typeof r.name === "string" && r.name.trim() ? r.name.slice(0, 110) : t("Địa danh", "Landmark");
    const roundTitle = showAnswers ? placeName : format(r.points) + t(" điểm", r.points === 1 ? " point" : " points");
    fit(ctx, roundTitle, left, y + 102, room, 43);
    const distance = pinDistanceText(r.km,en), points = format(r.points) + t(" điểm", r.points === 1 ? " point" : " pts");
    const detail = showAnswers ? t("Bạn", "You") + " · " + distance + " · " + points : t("Cách đáp án ", "Off by ") + distance;
    fit(ctx, detail, left, y + 151, room, 31, muted, 500);
    if (validScore(r.friendPoints) || validKm(r.friendKm)) {
      const metrics = [];
      if (validKm(r.friendKm)) metrics.push(pinDistanceText(r.friendKm,en));
      if (validScore(r.friendPoints)) metrics.push(format(r.friendPoints) + t(" điểm", " pts"));
      fit(ctx, rival.name + " · " + metrics.join(" · "), left, y + 190, room, 27, muted, 500);
    }
    let a = stage + (showAnswers ? " · " + placeName : "") + ". " + points + ", " + distance + ".";
    if (showAnswers) {
      a += " " + pinLabel + " " + coords(r.pin) + ". " + t("Đáp án ", "Landmark ") + coords(r.actual) + ".";
      if (r.friendPin) a += " " + friendLabel + " " + coords(r.friendPin) + ".";
    }
    if (validScore(r.friendPoints)) a += " " + rival.score + " · " + format(r.friendPoints) + t(" điểm.", " points.");
    if (validKm(r.friendKm)) a += " " + rival.offBy + pinDistanceText(r.friendKm,en) + ".";
    alt.push(a);
  });
  ctx.fillStyle = "#80978a"; ctx.fillRect(52, 1195, 976, 2);
  const caption = showAnswers ? (land.length ? t("Bản đồ nền", "Basemap") + " · Natural Earth / World Atlas" : t("Lưới kinh vĩ tuyến", "Latitude and longitude grid"))
    : t("Bản chia sẻ giữ kín địa danh và vị trí ghim.", "The landmarks and pin locations are hidden on this card.");
  fit(ctx, caption, 52, 1250, 976, 29, muted, 500);
  label(ctx, "atlas-by-road-expeditions.tang-vu.chatgpt.site", 52, 1301, 28, ink, 600);
  alt.push(caption + (caption.endsWith(".") ? "" : "."));
  const blob = await new Promise((resolve, reject) => ctx.canvas.toBlob(
    png => png ? resolve(png) : reject(new Error("Could not create the postcard.")), "image/png"));
  return { blob, alt: alt.join(" ") };
}
