const typeface = 'DM, "DM Sans", Arial, sans-serif';
const metres = {
  vi: new Intl.NumberFormat("vi-VN", {maximumFractionDigits: 0}),
  en: new Intl.NumberFormat("en", {maximumFractionDigits: 0}),
};

function axisRange(min, max, tickTarget) {
  if (min === max) {
    // A level road or water surface still needs a legible vertical scale.
    const margin = Math.max(2, Math.ceil(Math.abs(min) / 200));
    min -= margin;
    max += margin;
  }
  const ideal = (max - min) / tickTarget;
  const power = 10 ** Math.floor(Math.log10(ideal));
  const step = Math.max(1, ([1, 2, 5, 10].find(n => n * power >= ideal) || 10) * power);
  const low = Math.floor(min / step) * step;
  const high = Math.ceil(max / step) * step;
  return {low, high, step};
}

function segment(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

export function drawRouteProfile(canvas, samples, fraction, {en = false, water = false} = {}) {
  const ctx = canvas.getContext("2d");
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!ctx || w < 1 || h < 1) return;
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const bitmapW = Math.round(w * dpr), bitmapH = Math.round(h * dpr);
  if (canvas.width !== bitmapW || canvas.height !== bitmapH) {
    canvas.width = bitmapW;
    canvas.height = bitmapH;
    // Standalone canvases with intrinsic sizing must not grow on every redraw at high DPR.
    if (canvas.clientWidth !== w) canvas.style.width = "min(100%, " + w + "px)";
    if (canvas.clientHeight !== h) canvas.style.height = h + "px";
  }
  ctx.save();
  ctx.setTransform(bitmapW / w, 0, 0, bitmapH / h, 0, 0);
  ctx.fillStyle = "#142320";
  ctx.fillRect(0, 0, w, h);
  if (!samples || samples.length < 2 || !Array.prototype.every.call(samples, Number.isFinite)) {
    ctx.font = "14px " + typeface;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#d0dcd3";
    ctx.fillText(en ? "No elevation samples" : "Chưa có dữ liệu độ cao", w / 2, h / 2, w - 4);
    ctx.restore();
    return;
  }

  const fmt = en ? metres.en : metres.vi;
  const {low, high, step} = axisRange(Math.min(...samples), Math.max(...samples), h >= 188 ? 4 : 2);
  const labelSize = w >= 430 ? 13 : 12;
  const tiny = h < 95;
  ctx.font = "500 " + labelSize + "px " + typeface;
  const yLabel = elevation => fmt.format(elevation) + " m";
  const widest = Math.max(ctx.measureText(yLabel(low)).width, ctx.measureText(yLabel(high)).width);
  const left = Math.min(w * 0.39, Math.ceil(widest) + 13);
  const right = Math.max(left + 1, w - 11);
  const top = tiny ? 10 : 35;
  const bottom = Math.max(top + 1, h - (tiny ? 19 : 27));
  const x = position => left + position * (right - left);
  const y = elevation => bottom - (elevation - low) / (high - low) * (bottom - top);
  const fractionX = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : 0;
  const position = fractionX * (samples.length - 1);
  const index = Math.floor(position);
  const altitude = samples[index] + (samples[Math.min(index + 1, samples.length - 1)] - samples[index]) * (position - index);
  const markerX = x(fractionX), markerY = y(altitude);
  const edge = water ? "#83ddeb" : "#c9e997";

  const divisions = w >= 440 ? 4 : 2;
  ctx.lineWidth = 1;
  for (let i = 0; i <= divisions; i++) {
    const location = x(i / divisions);
    ctx.strokeStyle = "#30413b";
    segment(ctx, location, top, location, bottom);
    ctx.fillStyle = "#c5d2c8";
    ctx.textBaseline = "top"; ctx.textAlign = i === divisions ? "right" : i === 0 ? "left" : "center";
    ctx.fillText(Math.round(100 * i / divisions) + "%", location, bottom + 5);
  }
  ctx.textBaseline = "middle"; ctx.textAlign = "right";
  for (let elevation = low; elevation <= high; elevation += step) {
    const level = y(elevation);
    ctx.strokeStyle = elevation === 0 ? "#6e8476" : "#40534a";
    segment(ctx, left, level, right, level);
    ctx.fillStyle = "#cbdbcf";
    ctx.fillText(yLabel(elevation), left - 6, level, Math.max(1, left - 8));
  }

  ctx.beginPath();
  ctx.moveTo(left, y(samples[0]));
  for (let i = 1; i < samples.length; i++) ctx.lineTo(x(i / (samples.length - 1)), y(samples[i]));
  ctx.strokeStyle = edge; ctx.lineWidth = 2.3; ctx.lineJoin = "round"; ctx.stroke();
  ctx.lineTo(right, bottom); ctx.lineTo(left, bottom); ctx.closePath();
  const fill = ctx.createLinearGradient(0, top, 0, bottom);
  fill.addColorStop(0, water ? "#3d9db775" : "#7fa85470");
  fill.addColorStop(1, water ? "#3d9db710" : "#7fa8540c");
  ctx.fillStyle = fill; ctx.fill();

  ctx.strokeStyle = "#e2e9d7"; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
  segment(ctx, markerX, top, markerX, bottom); ctx.setLineDash([]);
  ctx.beginPath(); ctx.arc(markerX, markerY, 4.7, 0, Math.PI * 2);
  ctx.fillStyle = edge; ctx.fill();
  ctx.strokeStyle = "#162821"; ctx.lineWidth = 2; ctx.stroke();
  if (!tiny) {
    const readout = (fractionX * 100).toLocaleString(en ? "en" : "vi-VN",{maximumFractionDigits:2}) + "%  ·  " + yLabel(Math.round(altitude) || 0);
    ctx.textBaseline = "middle";
    ctx.font = "650 14px " + typeface;
    const readoutWidth = ctx.measureText(readout).width;
    ctx.fillStyle = "#f3f7e9"; ctx.textAlign = "right";
    ctx.fillText(readout, right, 15, w - 12);
    const heading = en ? "Elevation" : "Độ cao";
    ctx.font = "550 13px " + typeface;
    if (ctx.measureText(heading).width + readoutWidth + 28 <= w) {
      ctx.fillStyle = "#b9cbbd"; ctx.textAlign = "left";
      ctx.fillText(heading, 9, 15);
    }
  }
  ctx.restore();
  return {left,right,top,bottom,width:w,height:h};
}
