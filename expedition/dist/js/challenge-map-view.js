import {mapSeam} from './itinerary-geo.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const project = ([lat, lon]) => [(lon + 180) * 2, (82 - lat) * 2];
const worldCenter = [360, 164];
const worldWidth = 720, maxZoom = 16;
const wrapX = x => ((x % worldWidth) + worldWidth) % worldWidth;
const coordinates = ([x,y]) => [82-y/2,wrapX(x)/2-180];

// Match SVG's xMidYMid meet scaling. At 1× the whole world is visible even on a tall screen.
export function mapFrame(size, zoom, center = worldCenter) {
  const units = Math.max(720 / size.width, 360 / size.height) / zoom;
  const w = Math.min(720, size.width * units), h = Math.min(360, size.height * units);
  const x = wrapX(center[0]) - w / 2, y = clamp(center[1] - h / 2, -16, 344 - h);
  return {units, bounds:[x, y, w, h], center:[x + w / 2, y + h / 2]};
}

// Fit the drawn great-circle arcs as well as their markers, including across 180°.
export function comparisonFrame(size,points) {
  const seam=mapSeam(points,worldWidth);
  const xs=points.map(([x])=>wrapX(x-seam)), ys=points.map(([,y])=>y);
  const left=Math.min(...xs), right=Math.max(...xs), top=Math.min(...ys), bottom=Math.max(...ys);
  const room=length=>Math.max(length*.6,length-50);
  const units=Math.max((right-left)/room(size.width),(bottom-top)/room(size.height));
  const zoom=clamp(mapFrame(size,1).units/units,1,maxZoom);
  return {zoom,center:[wrapX(seam+(left+right)/2),(top+bottom)/2]};
}

export function installMapView(svg, {choose, getPin, getReference, isLocked, resolutionChanged, boundsChanged, onNavigate}) {
  const byId = id => document.getElementById(id);
  const zoomIn = byId('in'), zoomOut = byId('out'), label = byId('scale');
  const format = new Intl.NumberFormat(document.documentElement.lang, {maximumFractionDigits:1});
  let zoom = 1, center = worldCenter, frame, followPin = true, fittedPoints=null;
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
  function show(value, focus = center, navigated=false) {
    const previousUnits = frame?.units;
    zoom = clamp(value, 1, maxZoom);
    frame = mapFrame(dimensions(), zoom, focus);
    center = frame.center;
    svg.setAttribute('viewBox', frame.bounds.join(' '));
    boundsChanged(frame.bounds);
    svg.dataset.zoomed = String(zoom > 1);
    zoomOut.disabled = zoom <= 1;
    zoomIn.disabled = zoom >= maxZoom;
    label.textContent = format.format(zoom) + '×';
    if (previousUnits !== frame.units) resolutionChanged(frame.units);
    if(navigated)onNavigate();
  }
  function zoomButton(factor) {
    fittedPoints=null;
    const pin = followPin && getPin();
    show(zoom * factor, pin ? project(pin) : center,true);
  }
  zoomIn.onclick = () => zoomButton(2);
  zoomOut.onclick = () => zoomButton(.5);
  function zoomAt(point,anchor,value) {
    const rect=dimensions(), delta=offset(point,rect);
    const {units}=mapFrame(rect,value);
    show(value,anchor.map((coordinate,i)=>coordinate-delta[i]*units),true);
  }
  svg.addEventListener('wheel',event=>{
    if(!svg.closest('dialog[open]')||event.ctrlKey||event.metaKey||pointers.size||!event.deltaY)return;
    const dy=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?dimensions().height:1);
    const target=clamp(zoom*Math.exp(-clamp(dy,-240,240)/420),1,maxZoom);
    if(zoom===target)return;
    event.preventDefault();
    followPin=false;fittedPoints=null;
    const point=[event.clientX,event.clientY];
    zoomAt(point,worldPoint(point),target);
  },{passive:false});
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
    fittedPoints=null;
    const target = b ? clamp(gesture.zoom * span(a, b) / gesture.span, 1, maxZoom) : zoom;
    zoomAt(point,gesture.anchor,target);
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
        const [left,top,w,h]=frame.bounds;
        if (x >= left && x <= left+w && y >= top && y <= top+h) {
          followPin = true;
          choose(coordinates([x,y]));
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
      fittedPoints=null;
      const [dy,dx] = axes[event.key];
      if (isLocked() || event.altKey) {
        followPin = false;
        show(zoom,[center[0] + dx * frame.bounds[2] / 4, center[1] - dy * frame.bounds[3] / 4],true);
      } else {
        const [lat,lon] = getReference() || getPin() || coordinates(center), step = (event.shiftKey ? .5 : 5)/zoom;
        const pin = [clamp(lat + dy * step,-90,90), ((lon + dx * step + 540) % 360) - 180];
        followPin = true;
        if(choose(pin) && zoom > 1) show(zoom,project(pin),true);
      }
    } else if (['+','=','-','Home','Enter'].includes(event.key)) {
      event.preventDefault();
      if (event.key === 'Enter') { if (!isLocked() && !getReference() && getPin()) byId('confirm').click(); }
      else if (event.key === 'Home') { fittedPoints=null;show(1,worldCenter,true); }
      else zoomButton(event.key === '-' ? .5 : 2);
    }
  });
  function resize() {
    if(fittedPoints) {
      const target=comparisonFrame(dimensions(),fittedPoints);
      show(target.zoom,target.center);
    }else show(zoom);
  }
  new ResizeObserver(() => { if (svg.getBoundingClientRect().width) resize(); }).observe(svg);
  show(1);
  return {
    reset(){ pointers.clear(); gesture = null; followPin = true; fittedPoints=null; show(1,worldCenter); },
    center(pin){ followPin = true; show(zoom,project(pin),true); },
    locate(pin,scale){ followPin = false; fittedPoints=null; show(scale,project(pin),true); },
    snapshot(){return {zoom,center:[...center],followPin};},
    restore(view){fittedPoints=null;followPin=view.followPin;show(view.zoom,view.center);},
    fit(points){ if(points.length){fittedPoints=points;followPin=false;resize();} },
    resize
  };
}
