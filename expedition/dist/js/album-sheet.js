const sans = 'DM, Arial, sans-serif';
const serif = 'Georgia, "Times New Roman", serif';
const paper = "#f4f2e9";
const ink = "#173b33";
const rule = "#bac5b9";

function clean(value) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ").trim() : "";
}

export async function readPhoto(src) {
  // The original game camera produces base64 JPEG or PNG, both entirely local.
  if (typeof src !== "string" || !/^data:image\/(?:jpeg;base64,\/9j\/|png;base64,iVBORw0KGgo)/i.test(src))
    throw new TypeError("Expected a camera JPEG or PNG data URL.");
  const image = new Image();
  image.src = src;
  await image.decode();
  if (!image.naturalWidth || !image.naturalHeight) throw new TypeError("Unreadable camera image.");
  return image;
}

function captureDay(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value !== "string") return null;
  const iso = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(value);
  if (!iso) return null;
  const day = new Date(iso[1] + "T00:00:00Z");
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== iso[1]) return null;
  const date = value.length === 10 ? day : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function label(ctx, text, x, y, size, color = ink, weight = 500, family = sans) {
  ctx.font = weight + " " + size + "px " + family;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

export function wrap(ctx, text, width) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const joined = line ? line + " " + word : word;
    if (ctx.measureText(joined).width <= width) { line = joined; continue; }
    if (line) lines.push(line);
    line = "";
    for (const char of word) {
      if (line && ctx.measureText(line + char).width > width) { lines.push(line); line = ""; }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function composition(frames) {
  const n = frames.length;
  if (n === 1) return [1];
  if (n === 2) return [2];
  if (n === 3) return frames[0].ratio >= 1.25 ? [1, 2] : [3];
  return ({4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [2, 2, 3], 8: [3, 2, 3]})[n];
}

function widthsFor(ratios, width) {
  const widths = new Array(ratios.length);
  let ids = ratios.map((_, i) => i), available = width;
  const minimum = Math.min(295, width / ratios.length);
  while (ids.length) {
    const sum = ids.reduce((a, i) => a + ratios[i], 0);
    const narrow = ids.find(i => available * ratios[i] / sum < minimum);
    if (narrow === undefined) {
      for (const i of ids) widths[i] = available * ratios[i] / sum;
      break;
    }
    widths[narrow] = minimum;
    ids = ids.filter(i => i !== narrow);
    available -= minimum;
  }
  return widths;
}

// Input order is the chosen reading order. Undated legacy images retain their position.
export async function albumSheet({ cards, en = false }) {
  if (!Array.isArray(cards) || cards.length < 1 || cards.length > 8)
    throw new RangeError("Select between one and eight camera postcards.");
  const t = (vi, english) => en ? english : vi;
  const formatter = new Intl.DateTimeFormat(en ? "en-GB" : "vi-VN", {day:"numeric", month:"short", year:"numeric", timeZone:"UTC"});
  const frames = await Promise.all(cards.map(async card => {
    const photo = await readPhoto(card?.image);
    const day = captureDay(card.date);
    return {
      photo, ratio: photo.naturalWidth / photo.naturalHeight,
      name: clean(card.name) || t("Địa danh chưa ghi", "Place unrecorded"),
      country: clean(card.country), dated: Boolean(day),
      day: day ? formatter.format(day) : t("Chưa ghi ngày chụp", "Date unrecorded"),
    };
  }));
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable.");
  await document.fonts?.ready;
  const width = frames.length === 1 && frames[0].ratio < 1 ? 1080 : 1440;
  const margin = 52, gap = 24, inner = width - 2 * margin;
  let offset = 0, y = 207;
  const rows = composition(frames).map(count => {
    const batch = frames.slice(offset, offset + count);
    offset += count;
    const ratios = batch.map(f => Math.max(0.68, Math.min(2.6, f.ratio)));
    const available = inner - gap * (count - 1);
    const widths = widthsFor(ratios, available);
    const maxHeight = count === 1 ? (frames.length === 1 && frames[0].ratio < 1 ? 1320 : 735) : count === 2 ? 690 : 555;
    const imageHeight = Math.round(Math.min(maxHeight, available / ratios.reduce((a, b) => a + b, 0)));
    const size = count === 1 ? 46 : count === 2 ? 38 : 34;
    let x = margin, maxCaption = 0;
    const cells = batch.map((frame, i) => {
      const w = widths[i], textWidth = w - 4;
      ctx.font = "600 " + size + "px " + serif;
      const names = wrap(ctx, frame.name, textWidth);
      ctx.font = "500 26px " + sans;
      const meta = wrap(ctx, [frame.country, frame.day].filter(Boolean).join(" · "), textWidth);
      const captionH = 11 + names.length * (size + 7) + 5 + meta.length * 33;
      maxCaption = Math.max(maxCaption, captionH);
      const cell = {frame, x, w, names, meta};
      x += w + gap;
      return cell;
    });
    const row = {cells, y, imageHeight, size};
    y += imageHeight + maxCaption + 34;
    return row;
  });
  const footerY = y + 6;
  ctx.canvas.width = width; ctx.canvas.height = footerY + 88;
  ctx.fillStyle = paper; ctx.fillRect(0, 0, width, ctx.canvas.height);
  ctx.fillStyle = ink; ctx.fillRect(0, 0, width, 175);
  label(ctx, "ATLAS BY ROAD", margin, 62, 28, "#d8eaac", 700);
  ctx.textAlign = "right";
  const countText = frames.length + t(" bưu thiếp", frames.length === 1 ? " postcard" : " postcards");
  label(ctx, countText, width - margin, 62, 28, "#d3dfd3");
  ctx.textAlign = "left";
  const title = t("Bộ ảnh hành trình", "Travel contact sheet");
  label(ctx, title, margin - 3, 143, 65, "#fff9e7", 600, serif);
  rows.forEach(row => {
    for (const {frame, x, w, names, meta} of row.cells) {
      const {y, imageHeight, size} = row;
      ctx.fillStyle = "#172723"; ctx.fillRect(x, y, w, imageHeight);
      // Keep the photographed scene and the in-game camera inscription inside the frame.
      const scale = Math.min(w / frame.photo.naturalWidth, imageHeight / frame.photo.naturalHeight);
      const dw = frame.photo.naturalWidth * scale, dh = frame.photo.naturalHeight * scale;
      ctx.drawImage(frame.photo, x + (w - dw) / 2, y + (imageHeight - dh) / 2, dw, dh);
      let baseline = y + imageHeight + size + 10;
      for (const name of names) { label(ctx, name, x, baseline, size, ink, 600, serif); baseline += size + 7; }
      baseline -= size - 26;
      for (const info of meta) { label(ctx, info, x + 1, baseline, 26, "#4c6559"); baseline += 33; }
    }
  });
  ctx.fillStyle = rule; ctx.fillRect(margin, footerY, inner, 2);
  const hasDates = frames.some(frame => frame.dated);
  label(ctx, t("Máy ảnh trong game", "In-game camera"), margin, footerY + 52, 25, "#4c6559", 550);
  if (hasDates) {
    ctx.textAlign = "right";
    label(ctx, t("Ngày chụp theo UTC", "Capture dates in UTC"), width - margin, footerY + 52, 25, "#4c6559");
  }
  const alt = [title + ". " + countText + "."];
  frames.forEach((f, i) => alt.push((i + 1) + ". " + [f.name, f.country, f.day].filter(Boolean).join(", ") + "."));
  if (hasDates) alt.push(t("Ngày chụp theo UTC.", "Capture dates in UTC."));
  const blob = await new Promise((resolve, reject) => ctx.canvas.toBlob(
    png => png ? resolve(png) : reject(new Error("The album PNG could not be created.")), "image/png"));
  return {blob, alt: alt.join(" ")};
}
