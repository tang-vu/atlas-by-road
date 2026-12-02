import { worldMap } from "./maps.js";
import { arcPoints, splitWrappedArc } from "./itinerary-geo.js";

const NS = "http://www.w3.org/2000/svg";
const WORLD = 720; // Same 2 units per degree and 82° north origin as worldMap.
const mounts = new WeakMap();
let nextId = 0, basemap;
const clamp = (v, low, high) => Math.max(low, Math.min(v, high));
const wrap = x => ((x % WORLD) + WORLD) % WORLD;
const project = ([lon, lat]) => [wrap((lon + 180) * 2), (82 - lat) * 2];

function node(tag, attrs = {}, label) {
  const element = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  if (label !== undefined) element.textContent = label;
  return element;
}

// Cache the country paths once. A failed or offline basemap leaves a working route chart.
function countries() {
  if (!basemap) {
    const host = document.createElement("div");
    basemap = worldMap(host, [], () => {}).then(() =>
      Array.from(host.querySelectorAll("path.country"), path => path.getAttribute("d"))
    ).catch(() => { basemap = undefined; return []; });
  }
  return basemap;
}

// Place the map seam in the largest longitude gap among the sampled routes and stops.
function findSeam(points) {
  const xs = points.map(([x]) => x).sort((a, b) => a - b);
  let seam = 0, largest = -1;
  for (let i = 0; i < xs.length; i++) {
    const gap = (xs[i + 1] ?? xs[0] + WORLD) - xs[i];
    if (gap > largest) { largest = gap; seam = wrap(xs[i] + gap / 2); }
  }
  return seam;
}


function badgePositions(pins, width, height, radius) {
  const positions = [];
  for (const [x, y] of pins) {
    let best, bestScore = -Infinity;
    // Prefer a badge over its actual location. Move a crowded badge to the
    // nearest clear position; its leader line retains the precise anchor.
    for (let ring = 0; ring <= 6; ring++) {
      const count = Math.max(1, 8 * ring);
      for (let j = 0; j < count; j++) {
        const angle = 2 * Math.PI * j / count - Math.PI / 2;
        const cx = x + Math.cos(angle) * ring * (radius + 3);
        const cy = y + Math.sin(angle) * ring * (radius + 3);
        if (cx < radius + 3 || cx > width - radius - 3 || cy < radius + 3 || cy > height - radius - 3) continue;
        const gap = positions.reduce((d, [px, py]) => Math.min(d, Math.hypot(cx - px, cy - py)), Infinity);
        const score = Math.min(2 * radius + 3, gap) - ring * 0.15;
        if (score > bestScore) { bestScore = score; best = [cx, cy]; }
      }
      if (bestScore >= 2 * radius + 3 - ring * 0.15) break;
    }
    positions.push(best || [x, y]);
  }
  return positions;
}

const stylesheet = `
.atlas-itinerary-map{--water:#193b3b;--land:#385951;--coast:#698378;--grid:#426260;--route:#ddede5;--chosen:#ffd088;--badge:#193c38;--number:#fffdf5;--edge:#152f2e;display:block;width:100%;height:auto;border-radius:9px;overflow:hidden}
.atlas-itinerary-map .im-sea{fill:var(--water)}
.atlas-itinerary-map .im-world{fill:var(--land);stroke:var(--coast);stroke-width:.65;fill-rule:evenodd;stroke-linejoin:round}
.atlas-itinerary-map .im-grid{stroke:var(--grid);stroke-width:.65;stroke-dasharray:2 4;fill:none}
.atlas-itinerary-map .im-leg{fill:none;stroke:var(--route);stroke-width:2;stroke-dasharray:5 4;stroke-linejoin:round;stroke-linecap:round}
.atlas-itinerary-map .im-leg[data-selected=true]{stroke:var(--chosen);stroke-width:3.8;stroke-dasharray:none}
.atlas-itinerary-map .im-hit{fill:none;stroke:transparent;stroke-width:17;pointer-events:stroke}
.atlas-itinerary-map .im-pin{fill:var(--badge);stroke:var(--route);stroke-width:1.3}
.atlas-itinerary-map .im-num{fill:var(--number);font:700 12px DM,"DM Sans",Arial,sans-serif;text-anchor:middle;pointer-events:none}
.atlas-itinerary-map .im-stop[data-selected=true] .im-pin{fill:var(--chosen);stroke:var(--edge);stroke-width:1.8}
.atlas-itinerary-map .im-stop[data-selected=true] .im-num{fill:var(--edge)}
.atlas-itinerary-map .im-leader{stroke:var(--route);stroke-width:1;fill:var(--badge)}
.atlas-itinerary-map .im-stop[data-selected=true] .im-leader{stroke:var(--chosen)}
.atlas-itinerary-map[data-interactive=true] :is(.im-hit,.im-stop){cursor:pointer}
@media print{.atlas-itinerary-map{--water:#fff;--land:#e4eae3;--coast:#a5b1a6;--grid:#d4dad3;--route:#49645c;--chosen:#9c4111;--badge:#fff;--number:#1e372f;--edge:#fff;print-color-adjust:exact;-webkit-print-color-adjust:exact}}
`;

export function mountItineraryMap(container, places, { en = false, selected = 0, onSelect, pinComparison = false } = {}) {
  mounts.get(container)?.disconnect();
  const id = "atlas-trip-map-" + ++nextId;
  const svg = node("svg", { class: "atlas-itinerary-map", role: "img", "aria-labelledby": id + "-title " + id + "-desc",
    "data-interactive": typeof onSelect === "function", viewBox: "0 0 440 220" });
  const title = node("title", { id: id + "-title" }, pinComparison ? (en?"Guess and landmark map":"Bản đồ ghim và địa danh") :
    (en ? "Itinerary route map" : "Bản đồ tuyến hành trình"));
  if(pinComparison)svg.classList.add("pin-comparison-map");
  const desc = node("desc", { id: id + "-desc" });
  const tileClip = node("clipPath", { id: id + "-tile" });
  tileClip.append(node("rect", { x: 0, y: -16, width: WORLD, height: 360 }));
  const land = node("g", { id: id + "-land", "clip-path": "url(#" + id + "-tile)" });
  const defs = node("defs");
  defs.append(tileClip, land);
  const scene = node("g");
  svg.append(title, desc, node("style", {}, stylesheet), defs, scene);
  container.replaceChildren(svg);

  const pins = places.map(p => project([p.lon, p.lat]));
  const arcs = places.slice(1).map((p, i) => arcPoints(places[i], p).map(project));
  const seam = findSeam([...pins, ...arcs.flat()]);
  const shift = ([x, y]) => [wrap(x - seam), y];
  const stops = pins.map(shift);
  const legs = arcs.map(arc => splitWrappedArc(arc.map(shift),WORLD));
  const all = [...stops, ...legs.flat(2)];
  let width = 0, selectedIndex = 0;
  let legPaths = [], markers = [], legLayer, markerLayer;

  function select(index) {
    selectedIndex = clamp(Number.isInteger(index) ? index : 0, 0, Math.max(0, legs.length - 1));
    for (let i = 0; i < legPaths.length; i++) {
      legPaths[i].visible.dataset.selected = String(i === selectedIndex);
    }
    // Paint the selected line and pins last where a route doubles back or stops overlap.
    if (legPaths[selectedIndex]) legLayer.append(legPaths[selectedIndex].group);
    for (let i = 0; i < markers.length; i++) {
      const active = i === selectedIndex || i === selectedIndex + 1;
      markers[i].dataset.selected = String(active);
      if (active) markerLayer.append(markers[i]);
    }
    const names = places.map((p, i) => (i + 1) + ". " + p.name).join(", ");
    const pair = places.slice(selectedIndex, selectedIndex + 2);
    desc.textContent = pinComparison ? places.map(p=>p.name).join(" · ") :
      (en ? "Numbered stops in travel order. " : "Các điểm dừng được đánh số theo thứ tự. ") + names +
      (pair.length === 2 ? (en ? ". Selected leg: " : ". Chặng đang chọn: ") + pair.map(p => p.name).join(" → ") : "");
  }

  function activate(index) {
    if (typeof onSelect !== "function") return;
    select(index);
    onSelect(selectedIndex);
  }

  function draw(measured) {
    const w = Math.max(240, Math.round(measured || 440));
    if (w === width) return;
    width = w;
    const h = clamp(Math.round(w * .5), 180, 330);
    svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    scene.replaceChildren(node("rect", { class: "im-sea", width: w, height: h, rx: 9 }));
    if (!all.length) return;
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const west = Math.min(...xs), east = Math.max(...xs), north = Math.min(...ys), south = Math.max(...ys);
    const pad = places.length > 10 ? 25 : 23;
    const single = places.length === 1;
    const scale = Math.min((w - pad * 2) / Math.max(single ? 62 : 4, east - west),
      (h - pad * 2) / Math.max(single ? 28 : 1.7, south - north));
    const cx = (west + east) / 2, cy = (north + south) / 2;
    const x0 = w / 2 - cx * scale, y0 = h / 2 - cy * scale;
    const x = v => x0 + v * scale, y = v => y0 + v * scale;
    const left = -x0 / scale + seam, right = (w - x0) / scale + seam;
    const top = Math.max(-16, -y0 / scale), bottom = Math.min(344, (h - y0) / scale);
    const base = node("g", { class: "im-world", transform: "translate(" + x(-seam) + " " + y0 + ") scale(" + scale + ")" });
    for (let tile = Math.floor(left / WORLD); tile <= Math.floor(right / WORLD); tile++) {
      base.append(node("use", { href: "#" + id + "-land", x: tile * WORLD }));
    }
    const step = [.25, .5, 1, 2, 5, 10, 20, 30, 60, 90, 180, 360].find(n => n * scale >= 44) || 360;
    let grid = "";
    for (let gx = Math.ceil(left / step) * step; gx <= right; gx += step)
      grid += "M" + x(gx - seam) + " " + y(top) + "V" + y(bottom);
    for (let gy = 164 + Math.ceil((top - 164) / step) * step; gy <= bottom; gy += step)
      grid += "M0 " + y(gy) + "H" + w;
    legLayer = node("g");
    markerLayer = node("g");
    scene.append(base, node("path", { class: "im-grid", d: grid }), legLayer, markerLayer);
    legPaths = legs.map((lines, i) => {
      const d = lines.map(line => line.map(([wx, wy], j) => (j ? "L" : "M") + x(wx).toFixed(2) + " " + y(wy).toFixed(2)).join("")).join("");
      const visible = node("path", { class: "im-leg", "data-map-leg": i, d });
      const group = node("g");
      group.append(node("title", {}, places[i].name + " → " + places[i + 1].name), visible);
      if (typeof onSelect === "function") {
        group.append(node("path", { class: "im-hit", d }));
        group.onclick = () => activate(i);
      }
      legLayer.append(group);
      return { group, visible };
    });
    const radius = places.length > 10 ? 9 : 10;
    const anchors = stops.map(([wx, wy]) => [x(wx), y(wy)]);
    const badges = badgePositions(anchors, w, h, radius);
    markers = badges.map(([px, py], i) => {
      const [ax, ay] = anchors[i];
      const group = node("g", { class: "im-stop", "data-map-stop": places[i].id });
      group.append(node("title", {}, (i + 1) + ". " + places[i].name));
      if (Math.hypot(px - ax, py - ay) > radius) {
        group.append(node("line", { class: "im-leader", x1: ax, y1: ay, x2: px, y2: py }),
          node("circle", { class: "im-leader", cx: ax, cy: ay, r: 1.6 }));
      }
      if(pinComparison && i===1) group.append(node("path",{class:"im-pin",d:"M"+px+" "+(py-radius)+"l"+radius+" "+radius+" -"+radius+" "+radius+" -"+radius+" -"+radius+"Z"}));
      else if(pinComparison && i===2) group.append(node("path",{class:"im-pin",d:"M"+px+" "+(py-radius)+"l"+radius+" "+(radius*1.8)+"h-"+(2*radius)+"Z"}));
      else group.append(node("circle", { class: "im-pin", cx: px, cy: py, r: radius }));
      if(!pinComparison) group.append(node("text", { class: "im-num", x: px, y: py, dy: ".34em" }, String(i + 1)));
      if (legs.length && typeof onSelect === "function") group.onclick = () => activate(Math.min(i, legs.length - 1));
      markerLayer.append(group);
      return group;
    });
    select(selectedIndex);
  }

  select(selected);
  draw(container.getBoundingClientRect().width);
  if (typeof ResizeObserver === "function") {
    let previouslyConnected = svg.isConnected;
    const observer = new ResizeObserver(([entry]) => {
      if (svg.parentNode !== container || (previouslyConnected && !svg.isConnected)) { observer.disconnect(); return; }
      previouslyConnected ||= svg.isConnected;
      const measured = entry.contentRect.width;
      if (measured > 0 && Math.max(240, Math.round(measured)) !== width)
        requestAnimationFrame(() => { if (svg.parentNode === container) draw(measured); });
    });
    observer.observe(svg);
    mounts.set(container, observer);
  }
  const ready = places.length ? countries().then(paths => {
    if (svg.parentNode === container)
      land.replaceChildren(...paths.map(d => node("path", { class: "im-land", "vector-effect": "non-scaling-stroke", d })));
  }) : Promise.resolve();
  return { select, ready, dispose() {
    if (svg.parentNode!==container) return;
    mounts.get(container)?.disconnect(); mounts.delete(container); svg.remove();
  }};
}
