import {worldMap} from "./maps.js";
import {comparisonFrame,mapFrame} from "./challenge-map-view.js";

// Keep one focusable point per destination, including when the view crosses 180°.
export async function mountCatalogMap(container, toggle, places, openPlace, en) {
  await worldMap(container,places,openPlace);
  const svg=container.querySelector("svg");
  const shape=name=>document.createElementNS(svg.namespaceURI,name);
  const land=shape("g"), clip=shape("clipPath"), tile=shape("rect"), defs=shape("defs");
  tile.setAttribute("x",0);tile.setAttribute("y",-16);tile.setAttribute("width",720);tile.setAttribute("height",360);
  clip.id="catalog-land-clip";clip.append(tile);defs.append(clip);
  land.id="catalog-land";land.setAttribute("clip-path","url(#catalog-land-clip)");
  land.append(...svg.querySelectorAll(".country"));
  const copy=x=>{
    const use=shape("use");use.setAttribute("href","#catalog-land");use.setAttribute("x",x);return use;
  };
  const frameClip=shape("clipPath"), bounds=shape("rect"), drawing=shape("g");
  frameClip.id="catalog-frame-clip";frameClip.append(bounds);defs.append(frameClip);
  drawing.setAttribute("clip-path","url(#catalog-frame-clip)");
  const dots=[...svg.querySelectorAll(".point")];
  drawing.append(copy(-720),land,copy(720),...dots);svg.replaceChildren(defs,drawing);
  svg.setAttribute("role","group");
  svg.setAttribute("aria-label",en?"Destination map":"Bản đồ chọn điểm đến");
  const points=dots.map(dot=>{
    const hit=shape("circle");
    hit.setAttribute("fill","transparent");hit.setAttribute("aria-hidden","true");
    hit.onclick=dot.onclick;
    // Draw the larger touch areas behind every visible landmark.
    dots[0].before(hit);
    return {dot,hit,id:dot.dataset.place,x:Number(dot.getAttribute("cx")),y:Number(dot.getAttribute("cy"))};
  });
  let ids=new Set(), showWorld=false;
  function draw() {
    const {width,height}=svg.getBoundingClientRect();
    if (!width || !height) return;
    const shown=points.filter(p=>ids.has(p.id));
    const filtered=shown.length>0 && shown.length<points.length;
    const fit=filtered && !showWorld ? comparisonFrame({width,height},shown.map(p=>[p.x,p.y])) : null;
    const frame=mapFrame({width,height},Math.min(6,fit?.zoom || 1),fit?.center);
    svg.setAttribute("viewBox",frame.bounds.join(" "));
    ["x","y","width","height"].forEach((key,i)=>bounds.setAttribute(key,frame.bounds[i]));
    for (const p of points) {
      // Choose the copy nearest the frame centre for each interactive pin.
      const x=p.x+720*Math.round((frame.center[0]-p.x)/720);
      for (const target of [p.dot,p.hit]) {
        target.style.display=ids.has(p.id)?"":"none";
        target.setAttribute("cx",x);target.setAttribute("cy",p.y);
      }
      p.dot.setAttribute("r",4.5*frame.units);p.hit.setAttribute("r",12*frame.units);
    }
    toggle.hidden=!filtered;
    toggle.textContent=showWorld ? (en?"Fit matching places":"Xem gần các điểm phù hợp") :
      (en?"Show the whole world":"Xem toàn thế giới");
  }
  toggle.onclick=()=>{showWorld=!showWorld;draw();};
  new ResizeObserver(draw).observe(container);
  return {setResults(next) {
    if (next.size!==ids.size || [...next].some(id=>!ids.has(id))) showWorld=false;
    ids=next;draw();
  }};
}
