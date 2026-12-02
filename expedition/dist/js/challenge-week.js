import {getDailyTour} from './tapeout.js';
import {validPin} from './hunt-codec.js';

export function recentUtcDates(now) {
  const today = new Date(now);
  today.setUTCHours(0,0,0,0);
  return Array.from({length:7},(_,i) => new Date(today.getTime() - (6-i)*86400000).toISOString().slice(0,10));
}

// Read the same completed runs the game uses for its personal best. Opening
// old courses, replaying them, or racing two people must not add extra stamps.
export async function weekResults(places, storage, scorePin, now = new Date()) {
  const keys = [];
  if (storage) for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
  return Promise.all(recentUtcDates(now).map(async day => {
    const tour = await getDailyTour(places,day,{snapshotOnly:true});
    const base = 'atlas.world-challenge.v1.' + day;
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
      else if (Array.isArray(saved?.course) && saved.course.join('.') === ids.join('.')) accept(saved.best);
    }
    return {day,best};
  }));
}
