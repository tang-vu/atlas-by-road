import {decodeHunt,decodeRival,encodeHunt,encodeRival} from './hunt-codec.js';
import {courseRecord,courseSource,getDailyTour,readCourseSource,snapshotDailyStops,validTourDate} from './tapeout.js';
import {distanceKm} from './itinerary-geo.js';
import {pointsFor} from './challenge-week.js';
import {samePins} from './challenge-finish.js';

export const atlasHunt = encodeHunt({title:'Atlas · H₂O',
  stops:['ha-long-bay','iguazu','lemaire-channel'].map(id=>({id}))});
export const atlasPins = [[20,108],[-28,-52],[-60,-62]];
// Coordinates visible in the demo, rounded to two decimals by the recording UI.
export const filmPins = [[-37.46,144.38],[49.63,-1.64],[-33.53,19.97]];
export const isFilmRace = (date,pins) => date==='2026-12-02' && samePins(pins,filmPins);
export const raceKey = (hunt,date,ids) => hunt ? 'hunt.'+hunt : date+'.'+ids.join('.');

// Both seats always retain their order, including when a spectator opens the link.
export function matchUrl({hunt,date,demo,ids,host,guest,en,proof}, base) {
  const key = raceKey(hunt,date,ids);
  const link = new URL('match.html',base);
  link.searchParams.set('lang',en?'en':'vi');
  const datedProof=!hunt && !demo && proof;
  const data = new URLSearchParams({v:datedProof?'2':'1'});
  if (demo) data.set('demo','waterlines');
  else if (hunt) data.set('hunt',hunt);
  else data.set('date',date);
  data.set('host',encodeRival(key,host));
  data.set('guest',encodeRival(key,guest));
  if (datedProof) data.set('draw',courseSource(proof));
  link.hash = data.toString();
  return link;
}

export function readMatch(hash,places) {
  if (!hash || hash.length>3300) return null;
  const data = new URLSearchParams(hash.replace(/^#/,''));
  const version=data.get('v'), source=version==='2'?readCourseSource(data.get('draw')):null;
  if (version==='2') {
    if (data.size!==5 || !source || !validTourDate(data.get('date'))) return null;
  } else if (version!=='1' || data.size!==4) return null;
  const demo=data.get('demo')==='waterlines', date=data.get('date');
  const hunt=demo ? atlasHunt : data.get('hunt');
  let stops;
  if (hunt) {
    const decoded=decodeHunt(hunt,places);
    if (!decoded) return null;
    stops=decoded.stops.map(stop=>places.find(place=>place.id===stop.id));
  } else {
    if (!validTourDate(date)) return null;
    stops=snapshotDailyStops(places,date);
  }
  const key=raceKey(hunt,date,stops.map(p=>p.id));
  const host=decodeRival(key,data.get('host')), guest=decodeRival(key,data.get('guest'));
  if (!host || !guest || (demo && data.get('host')!==encodeRival(key,atlasPins))) return null;
  const measure=(pin,p)=>{
    const km=distanceKm(pin,[p.lat,p.lon]);
    return {km,points:pointsFor(km)};
  };
  const rounds=stops.map((p,i)=>({host:measure(host[i],p),guest:measure(guest[i],p)}));
  const total=seat=>rounds.reduce((sum,r)=>sum+r[seat].points,0);
  return {hunt,date,demo,source,stops,host,guest,rounds,hostTotal:total('host'),guestTotal:total('guest')};
}

export async function matchCourseRecord(match,places) {
  if (!match.date) return null;
  const tour=await getDailyTour(places,match.date,{snapshotOnly:true});
  if (!tour.stops.every((p,i)=>p.id===match.stops[i].id)) throw Error('Different daily course');
  if (match.source) Object.assign(tour.proof,match.source);
  return courseRecord(tour);
}

export function rematchUrl(match,en,base) {
  const url=new URL('challenge.html',base);
  url.searchParams.set('lang',en?'en':'vi');
  if (match.demo) url.searchParams.set('demo','waterlines');
  else {
    if (match.hunt) url.searchParams.set('hunt',match.hunt);
    else url.searchParams.set('date',match.date);
    if (match.source) url.searchParams.set('draw',courseSource(match.source));
    const key=raceKey(match.hunt,match.date,match.stops.map(p=>p.id));
    url.searchParams.set('rival',encodeRival(key,match.host));
  }
  return url;
}
