import {snapshotDailyStops,validTourDate} from './tapeout.js';
import {validPin} from './hunt-codec.js';
import {distanceKm} from './itinerary-geo.js';

export function pointsFor(km) {
  return Math.round(1000 * Math.exp(-km / 1600));
}

export const scoreGuess=(pin,p)=>pointsFor(distanceKm(pin,[p.lat,p.lon]));
const dailyStem='atlas.world-challenge.v1.';
export const passportImportKey='atlas.passport.v1/import';

function verifiedBest(day,stops,pins,scorePin,expected) {
  if(stops.length!==3||!Array.isArray(pins)||pins.length!==3||!pins.every(validPin))return null;
  const score=pins.reduce((sum,pin,i)=>sum+scorePin(pin,stops[i]),0);
  if(expected!==undefined&&expected!==score)return null;
  return {day,course:stops.map(p=>p.id),pins:pins.map(pin=>[...pin]),score};
}
function matchesCourse(ids,stops) {
  return Array.isArray(ids)&&ids.length===3&&stops.length===3&&ids.every((id,i)=>id===stops[i].id);
}
function checkedRow(row,stops,scorePin=scoreGuess){
  if(!Number.isInteger(row?.score)||!matchesCourse(row.course,stops))return null;
  return verifiedBest(row.day,stops,row.pins,scorePin,row.score);
}
export function validateDailyBests(rows,places){
  if(!Array.isArray(rows)||rows.length>20000)throw Error('dailyBests');
  const seen=new Set();
  return rows.map(row=>{
    if(typeof row?.day!=='string'||!validTourDate(row.day)||seen.has(row.day))throw Error('dailyBests');
    seen.add(row.day);
    const verified=checkedRow(row,snapshotDailyStops(places,row.day));
    if(!verified)throw Error('dailyBests');
    return verified;
  });
}
function passportRows(storage){
  try{
    const doc=JSON.parse(storage?.getItem(passportImportKey)??null);
    return doc?.format==='atlas-by-road/passport'&&doc.version===1&&Array.isArray(doc.dailyBests)?doc.dailyBests:[];
  }catch{return [];}
}
export function importedDailyBest(storage,day,stops){
  const row=passportRows(storage).find(r=>r?.day===day);
  return row?checkedRow(row,stops):null;
}

export function utcDay(now=new Date()) { return new Date(now).toISOString().slice(0,10); }

// Recheck when a suspended page returns and when the next course opens at 00:00 UTC.
export function watchUtcDay(refresh) {
  let last,timer;
  function check(){
    clearTimeout(timer);
    const now=Date.now(),day=utcDay(now);
    if(day!==last){last=day;refresh(day);}
    timer=setTimeout(check,86400000-(now%86400000));
  }
  window.addEventListener('pageshow',check);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
  window.addEventListener('pagehide',()=>clearTimeout(timer));
  check();
}

export function monthDates(month) {
  if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month))return [];
  const days=[];
  for(let i=1;i<=31;i++){
    const day=month+'-'+String(i).padStart(2,'0');
    if(validTourDate(day))days.push(day);
  }
  return days;
}

export function recentUtcDates(now) {
  const today = new Date(now);
  today.setUTCHours(0,0,0,0);
  return Array.from({length:7},(_,i) => new Date(today.getTime() - (6-i)*86400000).toISOString().slice(0,10));
}

// Read the same completed runs the game uses for its personal best. Opening
// old courses, replaying them, or racing two people must not add extra stamps.
export async function weekResults(places, storage, scorePin, now = new Date()) {
  const days=recentUtcDates(now);
  const results=await savedDailyBests(places,storage,days,scorePin);
  return days.map(day=>({day,best:results.get(day)??null}));
}

// Index only canonical daily records. Guesses from a draft, an invitation or a
// custom hunt do not establish a daily best. Every rank is recomputed from pins.
export async function savedDailyBests(places,storage,days=null,scorePin=scoreGuess) {
  return new Map([...dailyBestRecords(places,storage,days,scorePin)].map(([day,row])=>[day,row.score]));
}

export function dailyBestRecords(places,storage,days=null,scorePin=scoreGuess) {
  const groups=new Map(), wanted=days&&new Set(days);
  const imported=new Map();
  for(const row of passportRows(storage)){
    if(typeof row?.day!=='string'||(wanted&&!wanted.has(row.day))||!validTourDate(row.day))continue;
    imported.set(row.day,row);groups.set(row.day,[]);
  }
  if(storage)for(let i=0;i<storage.length;i++){
    const key=storage.key(i);
    if(!key?.startsWith(dailyStem))continue;
    const suffix=key.slice(dailyStem.length),day=suffix.slice(0,10),rest=suffix.slice(10);
    if((rest&&!rest.startsWith('.best.'))||(wanted&&!wanted.has(day))||!validTourDate(day))continue;
    if(!groups.has(day))groups.set(day,[]);
    groups.get(day).push(key);
  }
  const results=new Map();
  for(const [day,keys] of groups){
    const stops=snapshotDailyStops(places,day);
    const base = dailyStem + day;
    const ids = stops.map(p => p.id);
    const prefix = base + '.best.' + ids.join('.') + '.';
    let best = null;
    for (const key of keys) {
      if (key !== base && !key?.startsWith(prefix)) continue;
      let saved;
      try { saved = JSON.parse(storage.getItem(key)); } catch { continue; }
      let candidate;
      if(key===base){
        if(matchesCourse(saved?.course,stops))candidate=verifiedBest(day,stops,saved.best,scorePin);
      }else{
        const rank=key.slice(prefix.length);
        if(/^(?:0|[1-9]\d{0,3})$/.test(rank))candidate=verifiedBest(day,stops,saved,scorePin,Number(rank));
      }
      // The game's per-score record is authoritative on a tie with a legacy run.
      if(candidate&&(!best||candidate.score>best.score||(key!==base&&candidate.score===best.score)))best=candidate;
    }
    const carried=checkedRow(imported.get(day),stops,scorePin);
    if(carried&&(!best||carried.score>best.score))best=carried;
    if(best!==null)results.set(day,best);
  }
  return results;
}
