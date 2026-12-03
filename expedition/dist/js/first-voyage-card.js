import { qrCanvas } from "./field-qr.js";

export async function voyageCard({ km, meters, vi, url }) {
  const photo = new Image();
  photo.src = "assets/places/ha-long-bay.webp";
  const [, qr] = await Promise.all([
    photo.decode(),
    qrCanvas(url, "Atlas by Road"),
    document.fonts.load("80px AtlasBarlow"),
    document.fonts.load("28px AtlasDM"),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 880;
  const ctx = canvas.getContext("2d"),
    w = 1200,
    h = 590;
  const scale = Math.max(w / photo.naturalWidth, h / photo.naturalHeight);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  ctx.drawImage(
    photo,
    (w - photo.naturalWidth * scale) / 2,
    (h - photo.naturalHeight * scale) / 2,
    photo.naturalWidth * scale,
    photo.naturalHeight * scale,
  );
  const shadow = ctx.createLinearGradient(0, 300, 0, h);
  shadow.addColorStop(0, "transparent");
  shadow.addColorStop(1, "#071d1df0");
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#dafaa1";
  ctx.font = "28px AtlasDM";
  ctx.fillText(
    vi ? "VIỆT NAM · VỊNH BẮC BỘ" : "VIETNAM · GULF OF TONKIN",
    46,
    465,
  );
  ctx.fillStyle = "#fff8e7";
  ctx.font = "90px AtlasBarlow";
  ctx.fillText(vi ? "Vịnh Hạ Long" : "Hạ Long Bay", 42, 555);
  ctx.restore();
  ctx.fillStyle = "#142825";
  ctx.fillRect(0, h, w, canvas.height - h);
  ctx.fillStyle = "#d3f19a";
  ctx.font = "32px AtlasBarlow";
  ctx.fillText("ATLAS BY ROAD", 48, 647);
  ctx.fillStyle = "#fff7e5";
  ctx.font = "38px AtlasDM";
  ctx.fillText(
    vi ? "Ghim cách vịnh " + km + " km" : "My pin was " + km + " km away",
    48,
    719,
    880,
  );
  ctx.font = "27px AtlasDM";
  ctx.fillText(
    vi
      ? "Đã lái thuyền " + meters + " m · Quét mã để chơi"
      : "Sailed " + meters + " m · Scan to play",
    48,
    773,
    880,
  );
  ctx.fillStyle = "#bdcbc2";
  ctx.font = "19px AtlasDM";
  ctx.fillText(
    "Photo: Taewangkorea · Cropped · CC BY-SA 4.0 · atlas.tangvu.dev/credits",
    48,
    840,
    914,
  );
  ctx.imageSmoothingEnabled = false;
  const modules = qr.width / Number(qr.dataset.moduleScale);
  const side = modules * Math.floor(180 / modules);
  ctx.drawImage(qr, 1149 - side, 660, side, side);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(Error("Postcard export failed")),
      "image/png",
    ),
  );
}
