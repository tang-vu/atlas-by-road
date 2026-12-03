import {snapshotDailyStops,validTourDate} from './tapeout.js';
import {distanceKm} from './itinerary-geo.js';
import {pinDistanceText} from './itinerary-overview.js';

export const practiceTitle=en=>en?'Try those places again':'Đoán lại những địa danh ấy';

// A daily best belongs to a complete three-photo run. For a place that appears
// more than once, use its most recent dated record before ranking distances.
export function practiceFromBests(records,places,today) {
  const catalog=new Map(places.map(place=>[place.id,place])), latest=new Map();
  for(const row of records.values()){
    if(row.day>today)continue;
    row.course.forEach((id,slot)=>{
      if(latest.has(id)&&latest.get(id).day>=row.day)return;
      const place=catalog.get(id);
      const meters=Math.round(1000*distanceKm(row.pins[slot],[place.lat,place.lon]));
      latest.set(id,{day:row.day,slot,meters,id});
    });
  }
  const order=[...latest.values()].sort((a,b)=>b.meters-a.meters||b.day.localeCompare(a.day)||a.slot-b.slot);
  if(order.length<3)return null;
  return 'p1~'+order.slice(0,3).map(r=>[r.day,r.slot,r.meters].join('.')).join('~');
}

// Only dates, selection slots and rounded distances travel in the fragment.
// The immutable daily catalog reconstructs each photo without carrying pins.
export function readPractice(code,places) {
  if(typeof code!=='string'||code.length>80)return null;
  const parts=code.split('~');
  if(parts.length!==4||parts[0]!=='p1')return null;
  const courses=new Map(),rounds=[];
  for(const part of parts.slice(1)){
    const match=/^(\d{4}-\d\d-\d\d)\.([0-2])\.(0|[1-9]\d{0,7})$/.exec(part);
    if(!match||!validTourDate(match[1]))return null;
    const [,day,slot,value]=match,meters=Number(value);
    if(meters>20015114)return null;
    if(!courses.has(day))courses.set(day,snapshotDailyStops(places,day));
    const id=courses.get(day)[Number(slot)].id;
    if(rounds.some(r=>r.id===id))return null;
    rounds.push({day,id,meters});
  }
  return rounds;
}

export function practiceHref(code,lang) {
  return 'challenge.html?mode=practice&lang='+(lang==='en'?'en':'vi')+'#'+code;
}

export function practiceComparison(round,km,en) {
  const date=new Intl.DateTimeFormat(en?'en-GB':'vi',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(round.day+'T00:00:00Z'));
  const previous=pinDistanceText(round.meters/1000,en), gain=round.meters-Math.round(km*1000);
  const amount=pinDistanceText(Math.abs(gain)/1000,en);
  if(en) return `Daily best on ${date} · ${previous} away. `+(gain===0?'Same distance to the nearest metre.':`This pin is ${amount} ${gain>0?'closer':'farther away'}.`);
  return `Ghim của lượt giữ kỷ lục ngày ${date} cách địa danh ${previous}. `+(gain===0?'Hai ghim cách đều khi làm tròn đến mét.':`Lần này bạn đoán ${gain>0?'gần':'xa'} hơn ${amount}.`);
}
