const layers = new WeakMap();
const geometry = new WeakMap();
function routeGeometry(scene) {
  if (geometry.has(scene)) return geometry.get(scene);
  const [west, south, east, north] = scene.bounds;
  const route = scene.route.map(([lon, lat]) => [
    (lon - west) / (east - west),
    (north - lat) / (north - south),
  ]);
  const xs = route.map((p) => p[0]),
    ys = route.map((p) => p[1]);
  const bounds = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const value = { route, bounds };
  geometry.set(scene, value);
  return value;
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
export function routeFrame(scene,w,h,pos) {
  const { bounds } = routeGeometry(scene);
  const pin=pos?.landmark;
  const xmin = Math.min(bounds[0], pos?.u ?? Infinity,pin?.u ?? Infinity),
    xmax = Math.max(bounds[1], pos?.u ?? -Infinity,pin?.u ?? -Infinity);
  const ymin = Math.min(bounds[2], pos?.v ?? Infinity,pin?.v ?? Infinity),
    ymax = Math.max(bounds[3], pos?.v ?? -Infinity,pin?.v ?? -Infinity);
  const mx = (xmin + xmax) / 2,
    my = (ymin + ymax) / 2;
  const dy = Math.max(
    0.12,
    (ymax - ymin) * 1.5,
    ((((xmax - xmin) * 1.5 * h) / w) * scene.size[0]) / scene.size[1],
  );
  const dx = (((dy * w) / h) * scene.size[1]) / scene.size[0];
  return {mx,my,dx,dy};
}
export function drawRoute(canvas, scene, pos, pixelRatio=1) {
  if (!scene) return;
  let layer = layers.get(canvas);
  if (layer?.scene !== scene) {
    const base = document.createElement("canvas"),
      image = new Image();
    layer = { scene, base, image, key: null };
    layers.set(canvas, layer);
    image.onload = () => {
      if (layers.get(canvas) !== layer || !canvas.isConnected) return;
      layer.key = null;
      drawRoute(canvas, scene, layer.position,layer.pixelRatio);
    };
    if(scene.overviewTexture)image.onerror=()=>{
      if(layers.get(canvas)!==layer||!canvas.isConnected)return;
      image.onerror=null;image.src=scene.texture;
    };
    image.src = scene.overviewTexture || scene.texture;
  }
  layer.position = pos;
  layer.pixelRatio = pixelRatio;
  const w = canvas.width/pixelRatio, h = canvas.height/pixelRatio;
  const {route}=routeGeometry(scene), {mx,my,dx,dy}=routeFrame(scene,w,h,pos);
  const X = (v) => (0.5 + (v - mx) / dx) * w,
    Y = (v) => (0.5 + (v - my) / dy) * h;
  const key = [w, h, mx, my, dx, dy, pixelRatio].join(",");
  if (key !== layer.key) {
    layer.key = key;
    const base = layer.base;
    if (base.width !== canvas.width || base.height !== canvas.height) {
      base.width = canvas.width;
      base.height = canvas.height;
    }
    const ctx = base.getContext("2d");
    ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    ctx.fillStyle = "#24372d";
    ctx.fillRect(0, 0, w, h);
    const im = layer.image;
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
  }
  const ctx = canvas.getContext("2d");
  ctx.drawImage(layer.base, 0, 0);
  if (pos) {
    ctx.save();
    ctx.scale(pixelRatio,pixelRatio);
    if(pos.landmark) {
      const x=X(pos.landmark.u),y=Y(pos.landmark.v);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(X(pos.u),Y(pos.v));
      ctx.lineTo(x,y);
      ctx.setLineDash([4,4]);
      ctx.strokeStyle='#ffe3a8';ctx.lineWidth=2;ctx.stroke();
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(x,y);ctx.lineTo(x-6,y-9);ctx.arc(x,y-10,6,Math.PI,Math.PI*2);ctx.closePath();
      ctx.fillStyle='#ffcc78';ctx.fill();
      ctx.strokeStyle='#312314';ctx.lineWidth=1.5;ctx.stroke();
    }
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
// The map is 720 projected units wide. Unwrap each country ring before
// closing it, then repeat overflow at the other edge of the map.
export function countryRingPath(points) {
  if (!points.length) return "";
  const width = 720;
  let previousX = points[0][0];
  let left = previousX, right = previousX;
  const ring = points.map(([rawX, y]) => {
    const x = rawX + width * Math.round((previousX - rawX) / width);
    previousX = x;
    left = Math.min(left, x);
    right = Math.max(right, x);
    return [x, y];
  });
  const [startX, startY] = ring[0];
  if (Math.abs(previousX - startX) > width / 2) {
    // A full turn encloses a pole. Complete its area along the map edge.
    const poleY = startY > 164 ? 344 : -16;
    ring.push([previousX, poleY], [startX, poleY]);
  }
  const path = offset => ring.map(([x, y], i) =>
    (i ? "L" : "M") + (x + offset).toFixed(1) + " " + y.toFixed(1)
  ).join("") + "Z";
  return path(0) + (left < 0 ? path(width) : "") + (right > width ? path(-width) : "");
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
  const line = (ring) => countryRingPath(
    ring.flatMap((n) => (n < 0 ? [...arcs[~n]].reverse() : arcs[n]))
  );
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
