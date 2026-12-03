import {worldMap} from "./maps.js";
import {comparisonFrame,mapFrame} from "./challenge-map-view.js";
import {arcPoints,splitWrappedArc} from "./itinerary-geo.js";
import {badgePositions} from "./itinerary-map.js";

// Keep one focusable point per destination, including when the view crosses 180°.
export async function mountCatalogMap(container, toggle, places, openPlace, en) {
  await worldMap(container,places,openPlace);
  const svg=container.querySelector("svg");
  const shape=name=>document.createElementNS(svg.namespaceURI,name);
  const land=shape("g"), clip=shape("clipPath"), tile=shape("rect"), defs=shape("defs");
  tile.setAttribute("x",0);tile.setAttribute("y",-16);tile.setAttribute("width",720);tile.setAttribute("height",360);
  clip.id="catalog-land-clip";clip.append(tile);defs.append(clip);
  land.id="catalog-land";land.setAttribute("clip-path","url(#catalog-land-clip)");
  const countries=svg.querySelectorAll(".country");
  for(const country of countries)country.classList.add("catalog-country");
  land.append(...countries);
  const copy=(x,id="catalog-land")=>{
    const use=shape("use");use.setAttribute("href","#"+id);use.setAttribute("x",x);
    use.setAttribute("class",id==="catalog-land"?"catalog-geography":"nearby-arcs");
    return use;
  };
  const frameClip=shape("clipPath"), bounds=shape("rect"), drawing=shape("g");
  frameClip.id="catalog-frame-clip";frameClip.append(bounds);defs.append(frameClip);
  drawing.setAttribute("clip-path","url(#catalog-frame-clip)");
  const dots=[...svg.querySelectorAll(".point")];
  const arcs=shape("path"), ranks=shape("g");
  arcs.id="catalog-links";arcs.setAttribute("class","nearby-arcs");ranks.setAttribute("aria-hidden","true");
  drawing.append(copy(-720),land,copy(720),copy(-720,arcs.id),arcs,copy(720,arcs.id),...dots);
  svg.replaceChildren(defs,drawing);
  svg.setAttribute("role","group");
  svg.setAttribute("aria-label",en?"Destination map":"Bản đồ chọn điểm đến");
  const points=dots.map(dot=>{
    const hit=shape("circle");
    hit.setAttribute("fill","transparent");hit.setAttribute("aria-hidden","true");
    hit.onclick=dot.onclick;
    // Draw the larger touch areas behind every visible landmark.
    dots[0].before(hit);
    return {dot,hit,id:dot.dataset.place,name:dot.getAttribute("aria-label"),x:Number(dot.getAttribute("cx")),y:Number(dot.getAttribute("cy"))};
  });
  const ring=shape("circle");
  ring.setAttribute("class","origin-ring");ring.setAttribute("aria-hidden","true");
  drawing.append(ring,ranks);
  const byId=new Map(places.map(p=>[p.id,p]));
  let ids=new Set(), origin=null, showWorld=false;
  function draw() {
    const {width,height}=svg.getBoundingClientRect();
    if (!width || !height) return;
    const closest=origin&&!showWorld?new Set([...ids].slice(0,3)):ids;
    const shown=points.filter(p=>closest.has(p.id)||p.id===origin);
    const filtered=!!origin || (shown.length>0 && shown.length<points.length);
    const fit=filtered && !showWorld ? comparisonFrame({width,height},shown.map(p=>[p.x,p.y])) : null;
    const frame=mapFrame({width,height},Math.min(6,fit?.zoom || 1),fit?.center);
    svg.setAttribute("viewBox",frame.bounds.join(" "));
    ["x","y","width","height"].forEach((key,i)=>bounds.setAttribute(key,frame.bounds[i]));
    ring.style.display=origin?"":"none";
    arcs.removeAttribute("d");ranks.replaceChildren();
    if(origin&&!showWorld&&closest.size){
      const start=byId.get(origin),targets=[...closest].map(id=>byId.get(id));
      const path=targets.flatMap(target=>{
        const line=arcPoints(start,target).map(([lon,lat])=>[(lon+180)*2,(82-lat)*2]);
        return splitWrappedArc(line,720).map(part=>part.map(([x,y],i)=>(i?"L":"M")+x.toFixed(3)+" "+y.toFixed(3)).join(""));
      });
      arcs.setAttribute("d",path.join(""));
      const anchors=[start,...targets].map(p=>{
        let x=(p.lon+180)*2;
        x+=720*Math.round((frame.center[0]-x)/720);
        return [(x-frame.bounds[0])/frame.units,((82-p.lat)*2-frame.bounds[1])/frame.units];
      });
      const labels=badgePositions(anchors,width,height,10);
      ranks.setAttribute("transform","translate("+frame.bounds[0]+" "+frame.bounds[1]+") scale("+frame.units+")");
      targets.forEach((p,i)=>{
        const [x,y]=anchors[i+1],[cx,cy]=labels[i+1];
        const badge=shape("g"),leader=shape("path"),circle=shape("circle"),text=shape("text");
        leader.setAttribute("d","M"+x+" "+y+"L"+cx+" "+cy);
        circle.setAttribute("cx",cx);circle.setAttribute("cy",cy);circle.setAttribute("r",10);
        text.setAttribute("x",cx);text.setAttribute("y",cy+4);text.textContent=i+1;
        badge.setAttribute("class","nearby-rank");badge.append(leader,circle,text);
        badge.onclick=()=>openPlace(p);ranks.append(badge);
      });
    }
    for (const p of points) {
      // Choose the copy nearest the frame centre for each interactive pin.
      const x=p.x+720*Math.round((frame.center[0]-p.x)/720);
      for (const target of [p.dot,p.hit]) {
        target.style.display=closest.has(p.id)||p.id===origin?"":"none";
        target.setAttribute("cx",x);target.setAttribute("cy",p.y);
      }
      const start=p.id===origin;
      p.dot.classList.toggle("origin-point",start);
      const label=start?(en?"Starting point · ":"Điểm xuất phát · ")+p.name:p.name;
      p.dot.setAttribute("aria-label",label);p.dot.querySelector("title").textContent=label;
      p.dot.setAttribute("r",4.5*frame.units);p.hit.setAttribute("r",12*frame.units);
      if(start){ring.setAttribute("cx",x);ring.setAttribute("cy",p.y);ring.setAttribute("r",8.5*frame.units);}
    }
    toggle.hidden=!filtered;
    toggle.textContent=showWorld ? origin?(en?"Back to the closest places":"Xem lại các điểm gần nhất"):
      (en?"Fit matching places":"Xem gần các điểm phù hợp") : (en?"Show the whole world":"Xem toàn thế giới");
  }
  toggle.onclick=()=>{showWorld=!showWorld;draw();};
  new ResizeObserver(draw).observe(container);
  return {setResults(next,near=null) {
    if (near!==origin || next.size!==ids.size || [...next].some(id=>!ids.has(id))) showWorld=false;
    ids=next;origin=near;draw();
  }};
}
