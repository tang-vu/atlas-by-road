const imageCache = new Map();
function imageAt(url, redraw) {
  if (!imageCache.has(url)) {
    const im = new Image();
    im.onload = redraw;
    im.src = url;
    imageCache.set(url, im);
  }
  return imageCache.get(url);
}
export function routeMeters(s) {
  const [west, south, east, north] = s.bounds;
  return s.route
    .slice(1)
    .reduce(
      (sum, p, i) =>
        sum +
        Math.hypot(
          ((p[0] - s.route[i][0]) / (east - west)) * s.size[0],
          ((p[1] - s.route[i][1]) / (north - south)) * s.size[1],
        ),
      0,
    );
}
export function drawRoute(canvas, scene, pos) {
  if (!scene) return;
  const ctx = canvas.getContext("2d"),
    w = canvas.width,
    h = canvas.height;
  const [west, south, east, north] = scene.bounds;
  const route = scene.route.map(([lon, lat]) => [
    (lon - west) / (east - west),
    (north - lat) / (north - south),
  ]);
  const xs = route.map((p) => p[0]),
    ys = route.map((p) => p[1]);
  if (pos) {
    xs.push(pos.u);
    ys.push(pos.v);
  }
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2,
    my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const dy = Math.max(
      0.12,
      (Math.max(...ys) - Math.min(...ys)) * 1.5,
      ((((Math.max(...xs) - Math.min(...xs)) * 1.5 * h) / w) * scene.size[0]) /
        scene.size[1],
    ),
    dx = (((dy * w) / h) * scene.size[1]) / scene.size[0];
  const X = (v) => (0.5 + (v - mx) / dx) * w,
    Y = (v) => (0.5 + (v - my) / dy) * h;
  ctx.fillStyle = "#24372d";
  ctx.fillRect(0, 0, w, h);
  const im = imageAt(scene.texture, () => drawRoute(canvas, scene, pos));
  if (im.complete && im.naturalWidth) {
    ctx.globalAlpha = 0.48;
    ctx.drawImage(im, X(0), Y(0), w / dx, h / dy);
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = "#e4edd51c";
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 30) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 30) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.beginPath();
  route.forEach(([u, v], i) =>
    i ? ctx.lineTo(X(u), Y(v)) : ctx.moveTo(X(u), Y(v)),
  );
  ctx.strokeStyle = "#152213";
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#cef87b";
  ctx.stroke();
  for (const [i, p] of [route[0], route.at(-1)].entries()) {
    ctx.beginPath();
    ctx.arc(X(p[0]), Y(p[1]), i ? 6 : 5, 0, Math.PI * 2);
    ctx.fillStyle = i ? "#e9e9de" : "#bdf36d";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#1a2a1d";
    ctx.stroke();
  }
  if (pos) {
    ctx.save();
    ctx.translate(X(pos.u), Y(pos.v));
    ctx.rotate(pos.heading);
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fillStyle = "white";
    ctx.fill();
    ctx.strokeStyle = "#192820";
    ctx.stroke();
    ctx.restore();
  }
}
export async function worldMap(container, places, openPlace) {
  const data = await fetch("data/world.json").then((r) => r.json());
  const [sx, sy] = data.transform.scale,
    [tx, ty] = data.transform.translate;
  const arcs = data.arcs.map((arc) => {
    let x = 0,
      y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [(x * sx + tx + 180) * 2, (82 - (y * sy + ty)) * 2];
    });
  });
  const line = (ring) =>
    ring
      .flatMap((n) => (n < 0 ? [...arcs[~n]].reverse() : arcs[n]))
      .map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1))
      .join("") + "Z";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 720 312");
  for (const g of data.objects.countries.geometries) {
    const path = document.createElementNS(svg.namespaceURI, "path");
    const polys = g.type === "Polygon" ? [g.arcs] : g.arcs;
    path.setAttribute("d", polys.flatMap((p) => p.map(line)).join(""));
    path.setAttribute("class", "country");
    svg.append(path);
  }
  for (const p of places) {
    const dot = document.createElementNS(svg.namespaceURI, "circle");
    dot.setAttribute("cx", (p.lon + 180) * 2);
    dot.setAttribute("cy", (82 - p.lat) * 2);
    dot.setAttribute("r", 4);
    dot.setAttribute("tabindex", "0");
    dot.setAttribute("role", "button");
    dot.setAttribute("aria-label", p.name);
    dot.setAttribute("class", "point");
    dot.dataset.place = p.id;
    const t = document.createElementNS(svg.namespaceURI, "title");
    t.textContent = p.name;
    dot.append(t);
    dot.onclick = () => openPlace(p);
    dot.onkeydown = (e) => {
      if (["Enter", " "].includes(e.key)) {
        e.preventDefault();
        openPlace(p);
      }
    };
    svg.append(dot);
  }
  container.replaceChildren(svg);
}
