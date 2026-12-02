export async function voyagePostcard({v, getPlace, name, title, en}) {
  const canvas = document.createElement("canvas");
  canvas.width = 1440; canvas.height = 890;
  const ctx = canvas.getContext("2d");
  const places = v.stops.map(s => getPlace(s.place));
  const photos = await Promise.all(places.map(async p => {
    const img = new Image();
    img.src = p.image;
    await img.decode();
    return img;
  }));
  await document.fonts.ready;
  ctx.fillStyle = "#14231e"; ctx.fillRect(0, 0, 1440, 890);
  function line(str, x, y, size, ink, maxWidth = 1300, bold = false) {
    ctx.fillStyle = ink;
    ctx.font = (bold ? "700 " : "400 ") + size + 'px DM, Arial, sans-serif';
    ctx.fillText(str, x, y, maxWidth);
  }
  line("ATLAS BY ROAD", 54, 67, 28, "#c8ee8f", 600, true);
  line(en ? "EXPEDITION JOURNAL" : "NHẬT KÝ THÁM HIỂM", 980, 67, 24, "#c8ee8f", 398);
  line(title, 50, 164, 76, "#f6f6e9", 1330, true);
  photos.forEach((img, i) => {
    const x = 54 + 448 * i, w = 435, h = 388;
    const scale = Math.max(w / img.width, h / img.height);
    const cropW = w / scale, cropH = h / scale;
    ctx.drawImage(img, (img.width - cropW) / 2, (img.height - cropH) / 2, cropW, cropH, x, 213, w, h);
    const place = places[i];
    line(name(v.stops[i]), x, 654, 36, "#f6f6e9", w, true);
    line(Math.abs(place.lat).toFixed(2) + "°" + (place.lat < 0 ? "S" : "N") + "   " +
      Math.abs(place.lon).toFixed(2) + "°" + (place.lon < 0 ? "W" : "E"), x, 696, 24, "#bfcdbf", w);
    line(place.photo.author + " · " + place.photo.license, x, 739, 20, "#c6d5b5", w);
  });
  ctx.fillStyle = "#526456"; ctx.fillRect(54, 787, 1332, 2);
  line(en ? "Cropped photographs · Credits and original licences" : "Ảnh đã cắt khung · Tác giả và giấy phép gốc", 54, 831, 21, "#d6decd");
  line("atlas-by-road-expeditions.tang-vu.chatgpt.site/credits.html", 54, 860, 20, "#c8ee8f");
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error("PNG")), "image/png"));
}
