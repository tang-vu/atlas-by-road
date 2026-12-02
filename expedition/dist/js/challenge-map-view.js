const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const project = ([lat, lon]) => [(lon + 180) * 2, (82 - lat) * 2];
const worldCenter = [360, 164];

// Match SVG's xMidYMid meet scaling. At 1× the whole world is visible even on a tall screen.
export function mapFrame(size, zoom, center = worldCenter) {
  const units = Math.max(720 / size.width, 360 / size.height) / zoom;
  const w = Math.min(720, size.width * units), h = Math.min(360, size.height * units);
  const x = clamp(center[0] - w / 2, 0, 720 - w), y = clamp(center[1] - h / 2, -16, 344 - h);
  return {units, bounds:[x, y, w, h], center:[x + w / 2, y + h / 2]};
}

export function installMapView(svg, {choose, getPin, isLocked, resolutionChanged}) {
  const byId = id => document.getElementById(id);
  const zoomIn = byId('in'), zoomOut = byId('out'), label = byId('scale');
  const format = new Intl.NumberFormat(document.documentElement.lang, {maximumFractionDigits:1});
  let zoom = 1, center = worldCenter, frame, followPin = true;
  const pointers = new Map();
  let gesture = null;

  function dimensions() {
    const rect = svg.getBoundingClientRect();
    return rect.width && rect.height ? rect : {left:0, top:0, width:720, height:360};
  }
  function offset(point, rect) {
    return [point[0] - rect.left - rect.width / 2, point[1] - rect.top - rect.height / 2];
  }
  function worldPoint(point) {
    const delta = offset(point, dimensions());
    return center.map((value, i) => value + delta[i] * frame.units);
  }
  function show(value, focus = center) {
    const previousUnits = frame?.units;
    zoom = clamp(value, 1, 8);
    frame = mapFrame(dimensions(), zoom, focus);
    center = frame.center;
    svg.setAttribute('viewBox', frame.bounds.join(' '));
    svg.dataset.zoomed = String(zoom > 1);
    zoomOut.disabled = zoom <= 1;
    zoomIn.disabled = zoom >= 8;
    label.textContent = format.format(zoom) + '×';
    if (previousUnits !== frame.units) resolutionChanged(frame.units);
  }
  function zoomButton(factor) {
    const pin = followPin && getPin();
    show(zoom * factor, pin ? project(pin) : center);
  }
  zoomIn.onclick = () => zoomButton(2);
  zoomOut.onclick = () => zoomButton(.5);
  function midpoint(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
  function span(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  function begin(canTap) {
    const [a, b] = pointers.values();
    if (!a) { gesture = null; return; }
    const origin = b ? midpoint(a, b) : a;
    gesture = {origin, anchor:worldPoint(origin), zoom, span:b ? Math.max(1, span(a, b)) : 0, canTap};
  }
  function move() {
    const [a, b] = pointers.values();
    const point = b ? midpoint(a, b) : a;
    if (gesture.canTap && span(point, gesture.origin) < 6) return;
    gesture.canTap = false;
    followPin = false;
    const target = b ? clamp(gesture.zoom * span(a, b) / gesture.span, 1, 8) : zoom;
    const rect = dimensions(), delta = offset(point, rect);
    const {units} = mapFrame(rect, target);
    show(target, gesture.anchor.map((value, i) => value - delta[i] * units));
  }
  svg.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    svg.setPointerCapture(event.pointerId);
    begin(pointers.size === 1);
  });
  svg.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    move();
  });
  function release(event) {
    if (!pointers.has(event.pointerId)) return;
    const point = [event.clientX, event.clientY];
    if (event.type === 'pointerup') {
      pointers.set(event.pointerId, point);
      move();
      if (gesture.canTap && !isLocked()) {
        const [x,y] = worldPoint(point);
        if (x >= 0 && x <= 720 && y >= -16 && y <= 344) {
          followPin = true;
          choose([82 - y / 2, x / 2 - 180]);
        }
      }
    }
    pointers.delete(event.pointerId);
    begin(false);
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture']) svg.addEventListener(name, release);
  svg.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey) return;
    const axes = {ArrowUp:[1,0], ArrowDown:[-1,0], ArrowLeft:[0,-1], ArrowRight:[0,1]};
    if (Object.hasOwn(axes,event.key)) {
      event.preventDefault();
      const [dy,dx] = axes[event.key];
      if (isLocked() || event.altKey) {
        followPin = false;
        show(zoom,[center[0] + dx * frame.bounds[2] / 4, center[1] - dy * frame.bounds[3] / 4]);
      } else {
        const [lat,lon] = getPin() || [0,0], step = event.shiftKey ? .5 : 5;
        const pin = [clamp(lat + dy * step,-90,90), ((lon + dx * step + 540) % 360) - 180];
        followPin = true; choose(pin);
        if (zoom > 1) show(zoom,project(pin));
      }
    } else if (['+','=','-','Home','Enter'].includes(event.key)) {
      event.preventDefault();
      if (event.key === 'Enter') { if (!isLocked() && getPin()) byId('confirm').click(); }
      else if (event.key === 'Home') show(1,worldCenter);
      else zoomButton(event.key === '-' ? .5 : 2);
    }
  });
  new ResizeObserver(() => { if (svg.getBoundingClientRect().width) show(zoom); }).observe(svg);
  show(1);
  return {
    reset(){ pointers.clear(); gesture = null; followPin = true; show(1,worldCenter); },
    center(pin){ followPin = true; show(zoom,project(pin)); },
    resize(){ show(zoom); }
  };
}
