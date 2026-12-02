import {mountItineraryMap} from "./itinerary-map.js";
import {routeSummary} from "./itinerary-geo.js";
import {legText} from "./itinerary-overview.js";
import {fullRun,samePins} from "./challenge-finish.js";

const node=(tag,text)=>{
  const el=document.createElement(tag);
  if (text!==undefined) el.textContent=text;
  return el;
};

export function openPinReview({dialog,en,stops,names,latest,best,rival,atlas,finished,source,index,pointsFor,tripUrl,placeUrl,returnTo,participants}) {
  if (dialog.open || (!fullRun(latest) && !fullRun(best))) return false;
  const t=(vi,english)=>en?english:vi;
  const runs={};
  if(fullRun(latest))runs.run=latest;
  if(fullRun(best))runs.best=best;
  if(!Object.hasOwn(runs,source))source=runs.run?"run":"best";
  let round=Number.isInteger(index)&&index>=0&&index<3?index:0, chart;
  const pts=new Intl.NumberFormat(en?"en":"vi"), coord=new Intl.NumberFormat(en?"en":"vi",{maximumFractionDigits:5});
  const label={run:participants?.host || (finished?t("Lượt vừa chơi","This run"):t("Lượt hoàn tất gần nhất","Last finish")),
    best:t("Kỷ lục cá nhân","Personal best"),rival:participants?.guest || (atlas?"Atlas":t("Người gửi lời thách đấu","Challenger")),none:t("Không so sánh","None")};
  const btn=(text,click)=>{const b=node("button",text);b.type="button";b.onclick=click;return b;};
  const close=btn(t("Đóng","Close"),()=>dialog.close()); close.id="review-close";
  const title=node("h2",participants?t("Ghim hai bên","Both sets of pins"):t("Xem lại các ghim","Review your pins"));title.id="review-title";
  const head=node("header");head.append(title,close);
  const controls=node("div");controls.className="review-controls";
  function select(labelText,id) {
    const el=node("select"),lab=node("label",labelText);
    el.id=id;lab.htmlFor=id;lab.append(el);controls.append(lab);return el;
  }
  const addOption=(select,id,text)=>{const option=node("option",text);option.value=id;select.append(option);};
  const primary=select(t("Kết quả","Result"),"review-run");
  for(const [key,pins] of Object.entries(runs)) {
    const total=routePoints(pins);
    addOption(primary,key,label[key]+" · "+pts.format(total)+"/"+pts.format(3000));
  }
  primary.value=source;
  function routePoints(pins) {
    return stops.reduce((sum,place,i)=>sum+pointsFor(leg(pins[i],place).km),0);
  }
  function leg(pin,place) {return routeSummary([{lat:pin[0],lon:pin[1]},place]).legs[0];}
  const compare=select(t("So với","Compare with"),"review-compare");
  function options() {
    compare.replaceChildren();addOption(compare,"none",label.none);
    if(source==="run" && fullRun(rival))addOption(compare,"rival",label.rival);
    const other=source==="run"?"best":"run";
    if(runs[other] && !samePins(runs[source],runs[other]))addOption(compare,other,label[other]);
    compare.selectedIndex=compare.options.length>1?1:0;
    compare.parentElement.hidden=compare.options.length===1;
  }
  const nav=node("div");nav.className="review-rounds";nav.setAttribute("role","group");nav.setAttribute("aria-label",t("Chọn lượt đoán","Choose a round"));
  const buttons=stops.map((p,i)=>{
    const b=btn(t("Lượt ","Round ")+(i+1),()=>{round=i;draw();});
    b.dataset.reviewRound=String(i+1);nav.append(b);return b;
  });
  const photo=node("img");photo.alt="";photo.width=96;photo.height=68;photo.onerror=()=>photo.hidden=true;
  const place=node("h3");place.id="review-place";
  const country=node("p");country.className="country";
  const placeInfo=node("div");placeInfo.append(country,place);
  const placeHead=node("div");placeHead.className="review-place";placeHead.append(photo,placeInfo);
  const map=node("div");map.id="review-map";
  const metrics=node("dl");metrics.id="review-metrics";
  const links=node("div");links.className="inline-links";
  const visit=node("a",t("Khám phá địa danh","Explore this place"));visit.id="review-visit";
  const route=node("a",t("Xem lịch trình ba điểm","Preview a three-stop trip"));route.href=tripUrl;route.className="action";route.id="review-trip";
  links.append(visit,route);
  function draw() {
    buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===round)));
    const p=stops[round], info=names(p);
    country.textContent=info.country;place.textContent=info.name;
    photo.hidden=false;photo.src=p.image;visit.href=placeUrl(p);
    const own=runs[source][round], otherKey=compare.value;
    const ownName=participants?.host || (source==="best"?t("Ghim kỷ lục","Personal-best pin"):t("Ghim của bạn","Your pin"));
    const targetName=t("Địa danh","Landmark");
    const markers=[{id:"guess",name:ownName,lat:own[0],lon:own[1]},
      {id:"actual",name:targetName+" · "+info.name,lat:p.lat,lon:p.lon}];
    if(otherKey!=="none") {
      const other=(otherKey==="rival"?rival:runs[otherKey])[round];
      markers.push({id:"other",name:label[otherKey],lat:other[0],lon:other[1]});
    }
    chart?.dispose();
    chart=mountItineraryMap(map,markers,{en,pinComparison:true});
    const rows=markers.map(m=>{
      const line=node("div");line.dataset.pin=m.id;
      const dt=node("dt",m.name), dd=node("dd");
      const pos=node("span",coord.format(m.lat)+"°, "+coord.format(m.lon)+"°");
      dd.append(pos);
      if(m.id!=="actual"){
        const error=leg([m.lat,m.lon],p), score=pts.format(pointsFor(error.km));
        let length;
        if(error.km<1) {
          const m=Math.round(error.km*1000), metres=m===0 && error.km>1e-8?"<1":pts.format(m);
          length=metres+" m";
        }
        const measure=node("span",legText(error,en,length)+" · "+score+t(" điểm"," pts"));
        dd.append(measure);
      }
      line.append(dt,dd);return line;
    });
    metrics.replaceChildren(...rows);
  }
  primary.onchange=()=>{source=primary.value;options();draw();};
  compare.onchange=draw;
  dialog.setAttribute("aria-labelledby","review-title");
  dialog.replaceChildren(head,controls,nav,placeHead,map,metrics,links);
  dialog.addEventListener("close",()=>{
    if(dialog.open)return;
    chart?.dispose();dialog.replaceChildren();
    if(returnTo?.isConnected && !returnTo.closest("[hidden]"))returnTo.focus({preventScroll:true});
  },{once:true});
  controls.hidden=!!participants;
  options();dialog.showModal();draw();buttons[round].focus({preventScroll:true});
  return true;
}
