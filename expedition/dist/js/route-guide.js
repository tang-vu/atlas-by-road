// Work in metres east and south of the scene's north-west corner so the
// distance, course, satellite image and scale bar use the same projection.
export function surveyTrack(scene) {
  const [west, south, east, north] = scene.bounds;
  const [width, height] = scene.size;
  const points = [];
  for (const [lon, lat] of scene.route) {
    const x = ((lon - west) / (east - west)) * width;
    const y = ((north - lat) / (north - south)) * height;
    const last = points.at(-1);
    const length = last ? Math.hypot(x - last.x, y - last.y) : 0;
    if (last && !length) continue;
    points.push({ x, y, meters: (last?.meters ?? 0) + length });
  }
  const total = points.at(-1).meters;
  function at(meters) {
    const distance = Math.max(0, Math.min(total, meters));
    let lo = 0,
      hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      if (points[mid].meters <= distance) lo = mid;
      else hi = mid;
    }
    const a = points[lo],
      b = points[hi];
    const fraction = (distance - a.meters) / (b.meters - a.meters);
    return {
      x: a.x + (b.x - a.x) * fraction,
      y: a.y + (b.y - a.y) * fraction,
      heading: Math.atan2(b.x - a.x, a.y - b.y),
      segment: lo,
    };
  }
  return { points, total, at };
}

const settings={
  car:{tolerance:1.25,gap:32,approach:70,clearance:7,offRoute:11},
  boat:{tolerance:4,gap:80,approach:140,clearance:12,offRoute:65},
  plane:{tolerance:8,gap:150,approach:320,clearance:30,offRoute:280}
};
const degrees=180/Math.PI;
const heading=(a,b)=>Math.atan2(b.x-a.x,a.y-b.y);
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))*degrees;
const guideCache=new WeakMap();

// Simplify within the scene's metre scale. Preserve the distance on the original
// route at every retained vertex, including the two passes of a switchback.
function vertices(points,tolerance) {
  const keep=[points[0]];
  function visit(lo,hi) {
    const a=points[lo],b=points[hi],dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
    let biggest=tolerance,index=-1;
    for(let i=lo+1;i<hi;i++){
      const p=points[i];
      const t=length?Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.y-a.y)*dy)/length)):0;
      const offset=Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
      if(offset>biggest){biggest=offset;index=i;}
    }
    if(index!==-1){visit(lo,index);keep.push(points[index]);visit(index,hi);}
  }
  visit(0,points.length-1);keep.push(points.at(-1));
  return keep;
}

export function buildGuide(track,mode) {
  const config=settings[mode],points=vertices(track.points,config.tolerance);
  const turns=[];
  let bend=null;
  function finish() {
    if(!bend || Math.abs(bend.angle)<28)return;
    const angle=Math.abs(bend.angle);
    const kind=bend.ambiguous?'reverse':angle>=135?'hairpin':angle>=70?'sharp':'bend';
    turns.push({start:bend.start,end:bend.end,angle:Math.round(angle),side:bend.angle<0?'left':'right',kind});
  }
  for(let i=1;i<points.length-1;i++){
    const p=points[i],angle=delta(heading(points[i-1],p),heading(p,points[i+1]));
    if(Math.abs(angle)<2)continue;
    const gap=bend?p.meters-bend.end:Infinity;
    // Two hard corners separated by a straight are two decisions. A hairpin
    // sampled as a sequence of small changes remains a single bend.
    if(!bend || Math.sign(angle)!==Math.sign(bend.angle) || gap>config.gap ||
       (gap>config.gap/2 && Math.abs(bend.last)>=45 && Math.abs(angle)>=45)){
      finish();bend={start:p.meters,end:p.meters,angle:0,last:0,ambiguous:false};
    }
    bend.angle+=angle;bend.end=p.meters;bend.last=angle;
    if(Math.abs(angle)>179.9)bend.ambiguous=true;
  }
  finish();
  turns.forEach((turn,i)=>{
    const next=turns[i+1];
    turn.clear=Math.min(turn.end+config.clearance,next?(turn.end+next.start)/2:track.total);
    const first=i?turns[i-1].clear+.01:0;
    const metres=Math.max(first,turn.start-config.approach);
    const lastBefore=Math.ceil(turn.start/track.total*400)-1;
    const preferred=Math.max(Math.ceil(first/track.total*400),Math.round(metres/track.total*400));
    // Positions shared by the survey use quarter percents. Between very close
    // bends the last available approach can still be inside the previous bend.
    turn.approachPercent=Math.max(0,Math.min(lastBefore,preferred))/4;
  });
  return {track,turns,mode,config};
}
export function routeGuide(scene) {
  if(!guideCache.has(scene))guideCache.set(scene,buildGuide(surveyTrack(scene),scene.vehicle));
  return guideCache.get(scene);
}

export function routeCue(guide,along,{offset=0,yaw}={}) {
  const {track,turns,config}=guide;
  if(offset>config.offRoute)return {kind:'off',metres:offset};
  const position=Math.min(track.total,Math.max(0,along));
  if(position>=track.total)return {kind:'finish',metres:0};
  if(Number.isFinite(yaw)){
    const backwards=d=>Math.abs(delta(yaw,track.at(d).heading))>120;
    // At a tight bend either tangent can briefly describe the vehicle.
    if([position,position-config.clearance,position+config.clearance].every(backwards))return {kind:'back'};
  }
  const index=turns.findIndex(turn=>position<=turn.clear);
  if(index===-1)return {kind:'finish',metres:track.total-position};
  const turn=turns[index];
  return {kind:turn.kind,side:turn.side,index,here:position>=turn.start,metres:Math.max(0,turn.start-position)};
}

export function cueLabel(cue,mode,en) {
  if(cue.kind==='off')return en?'Off route':'Lệch tuyến';
  if(cue.kind==='back')return en?'Facing back along route':'Đang ngược hướng tuyến';
  if(cue.kind==='finish')return en?'Route finish':'Cuối tuyến';
  if(cue.kind==='reverse')return en?'Course reversal':'Tuyến quay ngược';
  const left=cue.side==='left',side=en?(left?'left':'right'):(left?'trái':'phải');
  if(mode!=='car')return en?'Course bends '+side:'Tuyến vòng '+side;
  if(cue.kind==='hairpin')return en?(left?'Left hairpin':'Right hairpin'):'Cua tay áo '+side;
  if(cue.kind==='sharp')return en?(left?'Sharp left':'Sharp right'):'Cua gắt '+side;
  return en?(left?'Left bend':'Right bend'):'Cua '+side;
}
const formats=[new Intl.NumberFormat('vi',{maximumFractionDigits:1}),new Intl.NumberFormat('en',{maximumFractionDigits:1})];
export function cueDistance(metres,en) {
  const format=formats[Number(en)];
  return metres>=1000?format.format(metres/1000)+' km':format.format(Math.round(metres))+' m';
}
