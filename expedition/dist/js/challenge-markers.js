import {installMapView} from './challenge-map-view.js';
import {arcPoints,splitWrappedArc} from './itinerary-geo.js';

const xy = ([lat, lon]) => [(lon + 180) * 2, (82 - lat) * 2];

export function markerMap(svg, tr, choose, getPin, isLocked, onNavigate) {
  let unitsPerPixel = 1;
  const shape = (tag, attrs) => {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const grid = shape('path', {class:'grid-line','aria-hidden':'true'});
  const lines = [];
  for (let x = 0; x < 720; x += 60) lines.push('M' + x + ' -16v360');
  for (let y = 44; y < 344; y += 60) lines.push('M0 ' + y + 'h720');
  grid.setAttribute('d', lines.join(''));
  const world={x:0,y:-16,width:720,height:360};
  const defs=shape('defs',{}), tileClip=shape('clipPath',{id:'guess-tile-clip'}), viewClip=shape('clipPath',{id:'guess-view-clip'});
  const viewRect=shape('rect',world);
  tileClip.append(shape('rect',world)); viewClip.append(viewRect); defs.append(tileClip,viewClip);
  const terrain=shape('g',{id:'guess-terrain','clip-path':'url(#guess-tile-clip)'});
  terrain.append(shape('rect',{...world,fill:'#1b3440'}),grid);
  const marks=shape('g',{id:'guess-marks'}), tracks=shape('g',{}), pins=shape('g',{});
  marks.append(tracks,pins);
  const layer=shape('g',{'aria-hidden':'true','clip-path':'url(#guess-view-clip)'});
  // Repeat shapes across the date line without duplicating data or keyboard stops.
  for(const group of [terrain,marks]) {
    layer.append(shape('use',{href:'#'+group.id,x:-720}),group,shape('use',{href:'#'+group.id,x:720}));
  }
  svg.append(defs,layer);
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', tr.mapLabel);
  svg.setAttribute('aria-describedby', 'round map-description selection reference-name');
  let visiblePin, visibleTarget, visibleRival, reference, comparison=[];
  function track(start, target, className) {
    const arc=arcPoints({lat:start[0],lon:start[1]},{lat:target[0],lon:target[1]}).map(([lon,lat])=>xy([lat,lon]));
    comparison.push(...arc);
    const d=splitWrappedArc(arc,720).map(line=>line.map(([x,y],i)=>(i?'L':'M')+x.toFixed(3)+' '+y.toFixed(3)).join('')).join('');
    return shape('path',{class:className,d});
  }
  function draw(pin, target, rival) {
    visiblePin = pin;
    visibleTarget = target;
    visibleRival = rival;
    comparison=[]; tracks.replaceChildren();
    if (pin && target) tracks.append(track(pin,target,'track'));
    if (pin && target && rival) tracks.append(track(rival,target,'track rival-track'));
    drawMarkers();
  }
  function drawMarkers() {
    pins.replaceChildren();
    const pin=visiblePin,target=visibleTarget,rival=visibleRival;
    if(reference){
      const [cx,cy]=xy(reference);
      pins.append(shape('circle',{class:'reference-ring',cx,cy,r:10*unitsPerPixel}));
    }
    if(!pin)return;
    const [x, y] = xy(pin);
    pins.append(shape('circle', {class:'guess', cx:x, cy:y, r:(target ? 8 : 5.5) * unitsPerPixel}));
    if (target) {
      const [cx, cy] = xy(target);
      const r = 6 * unitsPerPixel;
      pins.append(shape('path', {class:'actual', d:'M' + cx + ' ' + (cy-r) + 'l' + r + ' ' + r + 'l-' + r + ' ' + r + 'l-' + r + ' -' + r + 'Z'}));
    }
    if (target && rival) {
      const [rx,ry] = xy(rival), r = 9 * unitsPerPixel;
      pins.append(shape('path',{class:'rival-pin',d:'M'+rx+' '+(ry-r)+'l'+r+' '+(r*1.8)+'h'+(-2*r)+'Z'}));
    }
  }
  const view = installMapView(svg,{choose,getPin,getReference:()=>reference,isLocked,onNavigate,boundsChanged(bounds){
    ['x','y','width','height'].forEach((key,i)=>viewRect.setAttribute(key,bounds[i]));
  },resolutionChanged(value) {
    unitsPerPixel = value;
    drawMarkers();
  }});
  return {...view,draw,reference(pin){reference=pin;drawMarkers();},fitResult:()=>view.fit(comparison)};
}
