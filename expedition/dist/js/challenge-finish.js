import {validPin} from "./hunt-codec.js";
import {encodeStory,storyFor} from "./itinerary-story.js";

export const fullRun = pins => Array.isArray(pins) && pins.length === 3 && pins.every(validPin);
export const samePins = (a,b) => fullRun(a) && fullRun(b) && a.every(([lat,lon],i)=>lat===b[i][0] && lon===b[i][1]);
export const lastFinishPrefix="atlas.last-photo-run.v1/";

// Only a newly finished game writes this record. Starting or reviewing a replay
// cannot overwrite it. Daily races and player-made hunts retain their own pins.
export function lastFinish(storage,gameKey,course) {
  const key=lastFinishPrefix+gameKey;
  let local=null, baseline=null;
  function read() {
    try {
      const raw=storage?.getItem(key) ?? null;
      if (local && baseline===raw) return local;
      const saved=JSON.parse(raw);
      if (Array.isArray(saved?.course) && saved.course.length===course.length &&
          saved.course.every((id,i)=>id===course[i]) && fullRun(saved.pins)) return saved.pins;
    } catch { /* Restricted storage can still keep the result in this tab. */ }
    return local;
  }
  function remember(pins,onlyIfMissing=false) {
    if (!fullRun(pins) || (onlyIfMissing && read())) return;
    const copy=pins.map(pin=>[...pin]);
    try {
      baseline=storage?.getItem(key) ?? null;
      storage.setItem(key,JSON.stringify({course,pins:copy}));
      local=null;
    } catch { local=copy; }
  }
  return {read,remember,key};
}

export function resultTripUrl(ids,title,en,base=location.href) {
  const url=new URL("./",base);
  url.searchParams.set("trip",ids.join(","));
  const story=encodeStory(storyFor(ids,title,{}));
  if(story)url.searchParams.set("story",story);
  url.searchParams.set("lang", en ? "en" : "vi");
  return url;
}
