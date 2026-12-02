const continents = [
  ["asia", "Châu Á", "Asia"],
  ["africa", "Châu Phi", "Africa"],
  ["europe", "Châu Âu", "Europe"],
  ["north-america", "Bắc Mỹ", "North America"],
  ["south-america", "Nam Mỹ", "South America"],
  ["oceania", "Châu Đại Dương", "Oceania"],
  ["antarctica", "Nam Cực", "Antarctica"],
];

const sans = 'DM, "DM Sans", Arial, sans-serif';
const serif = 'Georgia, "Times New Roman", serif';
const dark = "#143c36";
const textColor = "#183c34";
const secondary = "#47675b";
const paper = "#f7f5e9";
const ink = "#195a49";
const gold = "#f0cf83";

function text(ctx, str, x, y, px, color = textColor, weight = 500, family = sans) {
  ctx.font = weight + " " + px + "px " + family;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function line(ctx, xy) {
  ctx.beginPath();
  xy.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.stroke();
}
function ellipse(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
}

// Original line drawings for the seven seals. They represent a region, never a specific earned stop.
function vignette(ctx, id) {
  switch (id) {
    case "asia":
      line(ctx, [[-34, 16], [-22, 12], [-9, -6], [-4, -12], [4, -12], [17, 6], [33, 16]]);
      line(ctx, [[-16, 3], [-10, 1], [-7, 4], [-1, -2], [3, 0], [9, -2], [15, 4]]);
      line(ctx, [[-28, 23], [-10, 21], [7, 23], [29, 20]]);
      break;
    case "africa":
      line(ctx, [[-35, 15], [-11, -16], [12, 15], [-35, 15]]);
      line(ctx, [[-11, -16], [-4, 15]]);
      line(ctx, [[7, 7], [17, -7], [35, 15], [12, 15]]);
      line(ctx, [[-31, 22], [-7, 23], [25, 21]]);
      break;
    case "europe":
      line(ctx, [[-34, 17], [-16, -5], [-8, 3], [2, -12], [9, -20], [15, -7], [34, 17]]);
      line(ctx, [[9, -20], [8, -9], [13, -6], [12, 1], [17, 4]]);
      line(ctx, [[-26, 23], [-9, 17], [-1, 18], [9, 12], [27, 21]]);
      break;
    case "north-america":
      line(ctx, [[-34, 17], [-34, 10], [-25, 10], [-25, 4], [-18, 4], [-18, -3], [-11, -3],
        [-11, -13], [10, -13], [10, -3], [18, -3], [18, 4], [25, 4], [25, 10], [34, 10], [34, 17], [-34, 17]]);
      line(ctx, [[-11, -3], [-18, 17]]); line(ctx, [[10, -3], [17, 17]]);
      line(ctx, [[-9, 5], [9, 5]]); line(ctx, [[-12, 11], [12, 11]]);
      break;
    case "south-america":
      line(ctx, [[-34, 7], [-19, -9], [-9, -4], [1, -18], [10, -10], [16, -12], [33, 6]]);
      line(ctx, [[-30, 12], [-17, 12], [-7, 5], [8, 5], [16, 0]]);
      line(ctx, [[-27, 18], [-14, 18], [-4, 11], [12, 11], [22, 5]]);
      line(ctx, [[-20, 24], [-10, 24], [1, 17], [17, 17], [28, 10]]);
      break;
    case "oceania":
      line(ctx, [[-35, 12], [-27, 9], [-19, -5], [-10, -9], [7, -9], [15, -6], [20, -6], [27, 5], [35, 12]]);
      line(ctx, [[-21, 9], [-13, -2], [-11, -5]]); line(ctx, [[9, -5], [12, 0], [13, 6]]);
      line(ctx, [[-34, 18], [-2, 16], [33, 18]]);
      break;
    case "antarctica":
      line(ctx, [[-34, 7], [-24, 4], [-16, -9], [-7, -11], [1, -6], [10, -15], [18, -10], [27, 2], [34, 4]]);
      line(ctx, [[-31, 9], [-20, 18], [-8, 16], [0, 21], [15, 15], [29, 10]]);
      line(ctx, [[-17, -7], [-12, -1], [-7, -4]]); line(ctx, [[10, -13], [12, -3], [17, -1]]);
      break;
  }
}
function seal(ctx, x, y, id, visited, total) {
  ctx.save(); ctx.translate(x, y);
  const earned = visited > 0;
  const complete = earned && visited === total;
  ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.lineWidth = 2.7;
  ctx.strokeStyle = earned ? ink : "#778b7d";
  if (earned) {
    ctx.fillStyle = complete ? ink : "#dce9d6";
    ctx.beginPath(); ctx.arc(0, 0, 49, 0, 2 * Math.PI); ctx.fill();
  } else ctx.setLineDash([6, 7]);
  ellipse(ctx, 0, 0, 49, 49);
  ctx.setLineDash([]);
  if (complete) ctx.strokeStyle = "#f7f5df";
  if (earned) {
    ctx.lineWidth = 1.4; ellipse(ctx, 0, 0, 42, 42);
    ctx.lineWidth = 2.5;
    for (const s of [-1, 1]) line(ctx, [[s * 8, -31], [s * 13, -29]]);
  }
  ctx.lineWidth = earned ? 3 : 2;
  vignette(ctx, id);
  ctx.restore();
}
function dateValue(date) {
  if (date == null) return new Date();
  if (date instanceof Date && Number.isFinite(date.getTime())) return date;
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const d = new Date(date + "T00:00:00Z");
    if (Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === date) return d;
  }
  throw new TypeError("Expected a Date or ISO calendar day.");
}

export async function passportPage({ en = false, regions, date }) {
  if (!Array.isArray(regions) || regions.length !== 7) throw new TypeError("Expected seven continents.");
  const t = (vi, english) => en ? english : vi;
  const rows = continents.map(([id, vi, english]) => {
    const r = regions.find(item => item && (item.name === vi || item.name === english));
    if (!r || ![r.total, r.visited, r.seen, r.wanted].every(n => Number.isSafeInteger(n) && n >= 0) ||
        [r.visited, r.seen, r.wanted].some(n => n > r.total)) throw new TypeError("Invalid counts for " + english);
    const status = r.visited === 0 ? t("Chưa có dấu", "No route stamps") : r.visited === r.total ?
      t("Đã đủ dấu", "All routes stamped") : t("Đã có dấu", "Routes stamped");
    return { id, name: t(vi, english), status, total: r.total, visited: r.visited, seen: r.seen, wanted: r.wanted };
  });
  const locale = en ? "en-GB" : "vi-VN";
  const dateLabel = new Intl.DateTimeFormat(locale, {day:"numeric", month:"short", year:"numeric", timeZone:"UTC"}).format(dateValue(date));
  const num = new Intl.NumberFormat(locale).format;
  const active = rows.filter(r => r.visited > 0).length;
  const visited = rows.reduce((sum, r) => sum + r.visited, 0), total = rows.reduce((sum, r) => sum + r.total, 0);
  const title = t("Hộ chiếu bảy châu lục", "Seven-continent passport");
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable.");
  const width = 1200, height = 1600;
  ctx.canvas.width = width; ctx.canvas.height = height;
  await document.fonts?.ready;
  ctx.fillStyle = paper; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = dark; ctx.fillRect(0, 0, width, 366);

  // An engraved globe graticule frames the header without loading any maps or fonts.
  ctx.save();
  ctx.beginPath(); ctx.rect(782, 84, width - 782, 282); ctx.clip();
  ctx.strokeStyle = "#35574a"; ctx.lineWidth = 1.5;
  ctx.translate(1125, 285); ctx.rotate(-0.2);
  for (const r of [60, 120, 171, 204]) ellipse(ctx, 0, 0, r, 204);
  for (const p of [-0.72, -0.36, 0, 0.36, 0.72]) {
    const y = p * 204, w = 204 * Math.sqrt(1 - p * p);
    ellipse(ctx, 0, y, w, w * 0.18);
  }
  ctx.restore();
  text(ctx, "ATLAS BY ROAD", 59, 63, 29, gold, 700);
  ctx.textAlign = "right"; text(ctx, dateLabel + " · UTC", 1140, 63, 26, "#d1e2d2"); ctx.textAlign = "left";
  ctx.fillStyle = "#557765"; ctx.fillRect(60, 90, 1080, 2);
  text(ctx, title, 57, 175, 73, "#fff9e8", 600, serif);
  text(ctx, active + " / 7", 58, 299, 84, "#e3f0ca", 650);
  text(ctx, t("châu lục có dấu", "continents with stamps"), 64, 339, 29, "#d7e2d2");
  text(ctx, num(visited) + " / " + num(total), 570, 297, 73, "#f3d18b", 650);
  text(ctx, t("tuyến đã hoàn thành", "routes completed"), 574, 339, 29, "#d7e2d2");
  ctx.fillStyle = gold; ctx.fillRect(0, 366, width, 5);

  const rowStart = 492, rowH = 137, cols = [710, 899, 1075];
  text(ctx, t("Châu lục", "Continent"), 65, 457, 32, ink, 650);
  ctx.textAlign = "center";
  const headers = [
    t(["Dấu", "tuyến"], ["Route", "stamps"]),
    t(["Mở qua", "ảnh"], ["Photo", "discoveries"]),
    t(["Muốn", "đến"], ["Wish", "list"]),
  ];
  for (let i = 0; i < headers.length; i++) {
    text(ctx, headers[i][0], cols[i], 433, 29, ink, 650);
    text(ctx, headers[i][1], cols[i], 466, 29, ink, 650);
  }
  ctx.textAlign = "left";
  ctx.fillStyle = "#7b9984"; ctx.fillRect(59, 489, 1082, 2);
  const alt = [title + ". " + dateLabel + " UTC.", t(
    active + " trên 7 châu lục có dấu, " + visited + " trên " + total + " tuyến đã hoàn thành.",
    active + " of 7 continents with stamps, " + visited + " of " + total + " routes completed.")];
  rows.forEach((r, i) => {
    const y = rowStart + i * rowH;
    if (i % 2) { ctx.fillStyle = "#edf1e3"; ctx.fillRect(59, y, 1082, rowH); }
    seal(ctx, 123, y + 69, r.id, r.visited, r.total);
    text(ctx, r.name, 202, y + 64, 46, textColor, 600, serif);
    text(ctx, r.status, 204, y + 108, 29, secondary, 550);
    ctx.textAlign = "center";
    text(ctx, num(r.visited) + "/" + num(r.total), cols[0], y + 88, 44, ink, 650);
    text(ctx, num(r.seen), cols[1], y + 88, 42, textColor, 550);
    text(ctx, num(r.wanted), cols[2], y + 88, 42, textColor, 550);
    ctx.textAlign = "left";
    ctx.fillStyle = "#c4d1be"; ctx.fillRect(59, y + rowH - 1, 1082, 1);
    alt.push(r.name + ". " + r.status + ". " + t(
      num(r.visited) + "/" + num(r.total) + " dấu tuyến, " + num(r.seen) + " địa danh mở qua ảnh, " + num(r.wanted) + " địa danh muốn đến.",
      num(r.visited) + " of " + num(r.total) + " route stamps, " + num(r.seen) + " places discovered through photos, " + num(r.wanted) + " on the wish list."));
  });
  const foot = t("Đi đến đích của một tuyến để nhận dấu hộ chiếu.", "Reach the end of a route to collect its passport stamp.");
  text(ctx, foot, 63, 1520, 31, ink, 550);
  text(ctx, "atlas-by-road-expeditions.tang-vu.chatgpt.site", 64, 1567, 26, secondary);
  alt.push(foot);
  const blob = await new Promise((resolve, reject) => ctx.canvas.toBlob(
    png => png ? resolve(png) : reject(new Error("Unable to export passport PNG.")), "image/png"));
  return { blob, alt: alt.join(" ") };
}
