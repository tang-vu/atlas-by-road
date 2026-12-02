import {getDailyTour,validTourDate} from './tapeout.js';
import {validPin} from './hunt-codec.js';
import {distanceKm} from './itinerary-geo.js';

export function pointsFor(km) {
  return Math.round(1000 * Math.exp(-km / 1600));
}

const scoreGuess=(pin,p)=>pointsFor(distanceKm(pin,[p.lat,p.lon]));
const dailyStem='atlas.world-challenge.v1.';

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
  const groups=new Map(), wanted=days&&new Set(days);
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
    const tour = await getDailyTour(places,day,{snapshotOnly:true});
    const base = dailyStem + day;
    const ids = tour.stops.map(p => p.id);
    const prefix = base + '.best.' + ids.join('.') + '.';
    let best = null;
    function accept(pins, expected) {
      if (!Array.isArray(pins) || pins.length !== 3 || !pins.every(validPin)) return;
      const points = pins.reduce((sum,pin,i) => sum + scorePin(pin,tour.stops[i]),0);
      if ((expected === undefined || String(points) === expected) && (best === null || points > best)) best = points;
    }
    for (const key of keys) {
      if (key !== base && !key?.startsWith(prefix)) continue;
      let saved;
      try { saved = JSON.parse(storage.getItem(key)); } catch { continue; }
      if (key !== base) accept(saved,key.slice(prefix.length));
      else if (Array.isArray(saved?.course) && saved.course.length===ids.length &&
        ids.every((id,i)=>saved.course[i]===id)) accept(saved.best);
    }
    if(best!==null)results.set(day,best);
  }
  return results;
}
