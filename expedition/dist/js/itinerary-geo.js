import { validPin } from "./hunt-codec.js";

const radians = Math.PI / 180;
const pin = place => [place.lat, place.lon];

export function distanceKm(from, to) {
  if (!validPin(from) || !validPin(to)) throw new RangeError("Invalid coordinates");
  const a = Math.sin((to[0] - from[0]) * radians / 2) ** 2 +
    Math.cos(from[0] * radians) * Math.cos(to[0] * radians) *
    Math.sin((to[1] - from[1]) * radians / 2) ** 2;
  return 12742.0176 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, a))));
}

function bearing(from,to) {
  const lat = from.lat*radians, target = to.lat*radians, delta = (to.lon-from.lon)*radians;
  const y = Math.sin(delta)*Math.cos(target);
  const x = Math.cos(lat)*Math.sin(target)-Math.sin(lat)*Math.cos(target)*Math.cos(delta);
  return Math.hypot(x,y)<1e-12 ? null : (Math.atan2(y,x)/radians+360)%360;
}

export function routeLeg(from,to) {
  return {from,to,km:distanceKm(pin(from),pin(to)),bearing:bearing(from,to)};
}

export function routeSummary(places) {
  const legs = places.slice(1).map((to,i) => routeLeg(places[i],to));
  const longest = legs.reduce((index,leg,i) => index<0 || leg.km>legs[index].km ? i : index,-1);
  return {legs,longest,km:legs.reduce((sum,leg)=>sum+leg.km,0)};
}

// Place the cut through the largest empty longitude gap among the sampled points.
export function mapSeam(points,width) {
  const xs=points.map(([x])=>((x%width)+width)%width).sort((a,b)=>a-b);
  let seam=0, largest=-1;
  for(let i=0;i<xs.length;i++) {
    const gap=(xs[i+1]??xs[0]+width)-xs[i];
    if(gap>largest){largest=gap;seam=(xs[i]+gap/2)%width;}
  }
  return seam;
}

function unit(place) {
  const lat=place.lat*radians, lon=place.lon*radians;
  return [Math.cos(lat)*Math.cos(lon), Math.cos(lat)*Math.sin(lon), Math.sin(lat)];
}

export function arcPoints(from,to) {
  const a=unit(from), b=unit(to);
  const dot=a.reduce((sum,x,i)=>sum+x*b[i],0);
  let tangent=b.map((x,i)=>x-dot*a[i]);
  let norm=Math.hypot(...tangent);
  const angle=Math.atan2(norm,dot);
  const points=[[from.lon,from.lat]];
  if (angle>1e-10) {
    // Antipodes admit many equally short arcs. Choose one reproducibly.
    if (norm<1e-12) {
      const axis=a.map(Math.abs).indexOf(Math.min(...a.map(Math.abs)));
      tangent=a.map((x,i)=>(i===axis?1:0)-a[axis]*x);
      norm=Math.hypot(...tangent);
    }
    const steps=Math.ceil(angle/(2*radians));
    for(let s=1;s<steps;s++) {
      const t=angle*s/steps;
      const [x,y,z]=a.map((v,i)=>Math.cos(t)*v+Math.sin(t)*tangent[i]/norm);
      points.push([Math.atan2(y,x)/radians,Math.atan2(z,Math.hypot(x,y))/radians]);
    }
  }
  points.push([to.lon,to.lat]);
  return points;
}

// When a global journey traverses the chosen seam, end at one edge and continue
// from the opposite edge, preserving the latitude of the crossing.
export function splitWrappedArc(arc,width) {
  const lines = [[arc[0]]];
  for (let i = 1; i < arc.length; i++) {
    const [x, y] = arc[i], [previous, lastY] = arc[i - 1];
    const dx = x - previous;
    if (Math.abs(dx) > width / 2) {
      const edge = dx > 0 ? 0 : width;
      const unwrapped = x + (dx > 0 ? -width : width);
      const crossY = unwrapped === previous ? lastY : lastY + (y - lastY) * (edge - previous) / (unwrapped - previous);
      lines.at(-1).push([edge, crossY]);
      lines.push([[width - edge, crossY]]);
    }
    lines.at(-1).push(arc[i]);
  }
  return lines;
}

// The endpoints and each completed stop retain their positions in every candidate.
export function shorterOrder(places,done=[]) {
  const completed=new Set(done), last=places.length-1;
  const fixed=places.map((p,i)=>i===0 || i===last || completed.has(p.id));
  const order=places.map((_,i)=>i), movable=order.filter(i=>!fixed[i]);
  if(movable.length<2)return null;
  const distances=places.map(p=>places.map(q=>distanceKm(pin(p),pin(q))));
  const length=arr=>arr.slice(1).reduce((sum,id,i)=>sum+distances[arr[i]][id],0);
  let candidate;
  if (movable.length<=10) {
    const memo=new Map(), full=(1<<movable.length)-1;
    function path(pos,previous,remaining) {
      if(pos===last)return {km:distances[previous][last]};
      const key=(pos*places.length+previous)*(full+1)+remaining;
      if(memo.has(key))return memo.get(key);
      let best={km:Infinity};
      function consider(id,nextMask) {
        const km=distances[previous][id]+path(pos+1,id,nextMask).km;
        if(km<best.km-1e-8)best={km,id,nextMask};
      }
      if(fixed[pos])consider(pos,remaining);
      else for(let bit=0;bit<movable.length;bit++)
        if(remaining&(1<<bit))consider(movable[bit],remaining^(1<<bit));
      memo.set(key,best);
      return best;
    }
    candidate=[0];
    let mask=full;
    for(let pos=1;pos<last;pos++){
      const step=path(pos,candidate.at(-1),mask);
      candidate.push(step.id);
      mask=step.nextMask;
    }
    candidate.push(last);
  } else {
    // For large plans improve both the authored order and a nearest-stop seed.
    function improve(seed) {
      let current=seed,km=length(seed);
      for(let pass=0;pass<places.length;pass++){
        let next=current, best=km;
        for(let i=0;i<movable.length-1;i++)for(let j=i+1;j<movable.length;j++){
          const a=movable[i],b=movable[j];
          const swap=[...current];
          [swap[a],swap[b]]=[swap[b],swap[a]];
          const swapped=length(swap);
          if(swapped<best-1e-6){next=swap;best=swapped;}
          if(b-a>2 && b-a===j-i){
            const reversed=[...current.slice(0,a),...current.slice(a,b+1).reverse(),...current.slice(b+1)];
            const km=length(reversed);
            if(km<best-1e-6){next=reversed;best=km;}
          }
        }
        if(next===current)break;
        current=next;km=best;
      }
      return current;
    }
    const greedy=[0], available=new Set(movable);
    for(let i=1;i<=last;i++){
      if(fixed[i])greedy.push(i);
      else {
        const previous=greedy.at(-1);
        const id=[...available].reduce((a,b)=>distances[previous][a]<=distances[previous][b]?a:b);
        greedy.push(id);available.delete(id);
      }
    }
    const a=improve(order), b=improve(greedy);
    candidate=length(a)<=length(b)?a:b;
  }
  const before=length(order), after=length(candidate);
  return before-after>=1 ? {places:candidate.map(i=>places[i]),before,after} : null;
}
