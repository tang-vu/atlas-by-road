import { routeSummary } from "./itinerary-geo.js";

export function kmText(km,en) {
  return new Intl.NumberFormat(en?"en":"vi-VN",{maximumFractionDigits:0}).format(km)+" km";
}

export function pinDistanceText(km,en) {
  if (km>=1) return kmText(km,en);
  const metres=Math.round(km*1000);
  if (metres===0 && km>1e-8) return "<1 m";
  return new Intl.NumberFormat(en?"en":"vi-VN").format(metres)+" m";
}

export function compassDirection(bearing,en) {
  if(bearing===null)return "";
  const names=en?["N","NE","E","SE","S","SW","W","NW"]:["Bắc","Đông Bắc","Đông","Đông Nam","Nam","Tây Nam","Tây","Tây Bắc"];
  return names[Math.round(bearing/45)%8];
}
export function legText(leg,en,length=kmText(leg.km,en)) {
  if(leg.bearing===null)return length;
  const compass=compassDirection(leg.bearing,en);
  const degrees=Math.round(leg.bearing)%360;
  return length+" · "+(en?"initial bearing ":"hướng ban đầu ")+degrees+"° ("+compass+")";
}

export function linkedLeg(value,stopCount) {
  return typeof value==="string" && /^[1-9]\d?$/.test(value) && Number(value)<stopCount ? Number(value)-1 : 0;
}

export function setLinkedLeg(url,index) {
  if(index>0)url.searchParams.set("leg",String(index+1));
  else url.searchParams.delete("leg");
  return url;
}

export function endpointsTitle(places) {
  return places.length>1 ? places[0].name+" → "+places.at(-1).name : places[0]?.name || "";
}

function element(tag,text) {
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  return node;
}

export function showTripOverview(root,places,en,{initial=0,onChange}={}) {
  const t=(vi,english)=>en?english:vi;
  const {legs,km,longest}=routeSummary(places);
  const heading=element("h3",t("Bản đồ lịch trình","Trip map"));
  const map=element("div");
  map.dataset.itineraryMap="";
  const contents=[heading,map];
  let selected=0, chart, select, output;
  function show(index,notify=true) {
    if(!legs[index])return;
    selected=index;
    select.value=String(index);
    const leg=legs[index], names=element("span",leg.from.name+" → "+leg.to.name);
    names.className="leg-names";names.setAttribute("aria-hidden","true");
    output.replaceChildren(names,element("span",legText(leg,en)));
    chart?.select(index);
    if(notify)onChange?.(index);
  }
  if(legs.length) {
    const total=element("p",t("Tổng khoảng cách đường chim bay","Total great-circle distance")+" · "+kmText(km,en));
    total.dataset.itineraryTotal="";
    contents.push(total);
    const label=element("label",t("Xem chặng","Explore a leg"));
    select=element("select");
    select.dataset.itineraryLeg="";
    for(const [i,leg] of legs.entries()) {
      select.add(new Option((i+1)+". "+leg.from.name+" → "+leg.to.name,String(i)));
    }
    label.append(select);
    output=element("output");output.dataset.legReadout="";
    output.setAttribute("aria-live","polite");
    select.onchange=()=>show(Number(select.value));
    contents.push(label,output);
    if(legs.length>1) {
      const button=element("button",t("Xem chặng dài nhất","Show longest leg")+" · "+kmText(legs[longest].km,en));
      button.type="button";button.dataset.longestLeg="";
      button.onclick=()=>{show(longest);select.focus({preventScroll:true})};
      contents.push(button);
    }
    show(legs[initial]?initial:0,false);
  }
  root.replaceChildren(...contents);
  const ready=import("./itinerary-map.js").then(({mountItineraryMap})=>{
    if(!map.isConnected)return;
    chart=mountItineraryMap(map,places,{en,selected,onSelect:show});
    return chart.ready;
  }).catch(()=>{map.textContent=t("Chưa tải được bản đồ.","The route map could not load.")});
  return {legs,ready,get selected(){return selected}};
}
