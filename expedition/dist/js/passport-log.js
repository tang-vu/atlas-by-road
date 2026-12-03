import {validPin,decodeHunt,decodeRival,huntInLanguage} from './hunt-codec.js';
import {practiceHref,practiceTitle,readPractice} from './photo-practice.js';
import {readCourseSource,validTourDate} from './tapeout.js';
import {draftPrefix,validDraft,withRoundLock} from './challenge-draft.js';
import {dailyBestRecords,passportImportKey,scoreGuess,validateDailyBests} from './challenge-week.js';
import {atlasHunt,atlasPins,isFilmRace,scorecardSide} from './match-result.js';
import {samePins} from './challenge-finish.js';
import {createMatchJournal,validateScorecards} from './match-journal.js';
import {createWaypointBook,validateWaypoints} from './route-waypoints.js';

const prefix = 'atlas.passport.v1/';
const importKey = passportImportKey;
const format = 'atlas-by-road/passport';
const blank = () => ({format,version:1,discoveries:[],wishlist:[],stamps:[],lookouts:[],dailyTours:[]});
const words = list => [...new Set(list)].sort();
const dateOK = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString() === date;
const validStamp = s => s && dateOK(s.date) && Number.isSafeInteger(s.distance) && s.distance >= 0 && s.distance <= 50000000;
const idOf = row => row.voyage ? row.voyage+'/'+row.id : row.id;
function newest(a,b) {
  const byId = new Map();
  for (const row of [...a,...b]) {
    const id = idOf(row), old = byId.get(id);
    if (!old || row.date > old.date || (row.date === old.date && row.distance > old.distance)) byId.set(id,row);
  }
  return [...byId.values()].sort((x,y) => idOf(x).localeCompare(idOf(y),'en'));
}
export function combineRecords(a,b) {
  return {format,version:1,discoveries:words([...a.discoveries,...b.discoveries]),wishlist:words([...a.wishlist,...b.wishlist]),
    stamps:newest(a.stamps,b.stamps),lookouts:newest(a.lookouts,b.lookouts),dailyTours:words([...a.dailyTours,...b.dailyTours])};
}
function validateJournal(value,places,voyages) {
  const ids = new Set(places.map(p=>p.id));
  const stops = new Set(voyages.flatMap(v=>v.stops.map(s=>v.id+'/'+s.place)));
  if (!value || value.format!==format || ![1,2,3,4].includes(value.version) ||
    (value.version===2&&!Array.isArray(value.dailyBests)) || (value.version===3&&!Array.isArray(value.scorecards)) ||
    (value.version===4&&!Array.isArray(value.waypoints))) throw Error('format');
  const list = (key,limit,test) => {
    const rows = value[key];
    if (!Array.isArray(rows) || rows.length > limit || !rows.every(test)) throw Error('records');
    return rows;
  };
  return combineRecords(blank(),{
    discoveries:list('discoveries',ids.size,id=>ids.has(id)),wishlist:list('wishlist',ids.size,id=>ids.has(id)),
    stamps:list('stamps',ids.size,s=>s && ids.has(s.id) && validStamp(s)).map(({id,date,distance})=>({id,date,distance})),
    lookouts:list('lookouts',stops.size,s=>s && stops.has(s.voyage+'/'+s.id) && dateOK(s.date)).map(({voyage,id,date})=>({voyage,id,date})),
    dailyTours:list('dailyTours',20000,day=>typeof day === 'string' && validTourDate(day)),
  });
}
export function validateRecord(value,places,voyages) {
  const journal=validateJournal(value,places,voyages);
  if(Object.hasOwn(value,'dailyBests'))journal.dailyBests=validateDailyBests(value.dailyBests,places);
  if(Object.hasOwn(value,'scorecards'))journal.scorecards=validateScorecards(value.scorecards,places);
  if(Object.hasOwn(value,'waypoints'))journal.waypoints=validateWaypoints(value.waypoints,places);
  return journal;
}

function scorePlan(existing,rows) {
  const changes={added:0,improved:0,kept:0},accepted=[];
  for(const row of rows){
    const prior=existing.get(row.day);
    if(!prior||row.score>prior.score){
      changes[prior?'improved':'added']++;
      accepted.push(row);
    }else changes.kept++;
  }
  return {changes,accepted};
}
export function recordChanges(before,after) {
  const changed = (a,b) => {
    const old = new Map(a.map(row=>[idOf(row),row]));
    return b.filter(row=>{const prior=old.get(idOf(row));return !prior || prior.date !== row.date || prior.distance !== row.distance}).length;
  };
  return {discoveries:after.discoveries.length-before.discoveries.length,wishlist:after.wishlist.length-before.wishlist.length,
    stamps:changed(before.stamps,after.stamps),lookouts:changed(before.lookouts,after.lookouts),dailyTours:after.dailyTours.length-before.dailyTours.length};
}

export function createPassportLog(storage) {
  const pending = new Map();
  const matches=createMatchJournal(storage);
  function get(key) {
    const buffered=pending.get(key);
    try {
      const disk=storage?.getItem(key)??null;
      if(buffered && buffered.disk===disk)return buffered.value;
      pending.delete(key);
      return disk;
    } catch {return buffered?.value??null;}
  }
  function put(key,value) {
    try { if (!storage) throw Error(); storage.setItem(key,value); pending.delete(key); return true; }
    catch {
      let disk=null;
      try{disk=storage?.getItem(key)??null;}catch{}
      pending.set(key,{disk,value});return false;
    }
  }
  function read(key) {
    try { return JSON.parse(get(key)); } catch { return null; }
  }
  function keys() {
    const result = new Set(pending.keys());
    try { for (let i=0; i<storage.length; i++) result.add(storage.key(i)); } catch { /* Session-only play. */ }
    return [...result].filter(Boolean);
  }
  function archived() { return read(importKey); }
  const waypoints=createWaypointBook({get,put,keys,archived});
  function unfinished(places,language) {
    const games=[];
    const stem='atlas.world-challenge.v1.';
    const gameKeys=new Set(keys().map(key=>key.startsWith(draftPrefix)?key.slice(draftPrefix.length):key));
    for (const key of gameKeys) {
      if (!key.startsWith(stem) || key.includes('.best.')) continue;
      const saved=read(key),draft=read(draftPrefix+key);
      const state=saved??{course:draft?.course,step:0,guesses:[]};
      const hasDraft=validDraft(draft,state);
      if (!Array.isArray(state.guesses) || (!state.guesses.length&&!hasDraft) || state.guesses.length>3 ||
        !state.guesses.every(validPin) || !Number.isInteger(state.step) || state.step<0 || state.step>=3 ||
        state.step>state.guesses.length || state.guesses.length-state.step>1 ||
        !Array.isArray(state.course) || state.course.length!==3 || new Set(state.course).size!==3 || !state.course.every(id=>places.some(p=>p.id===id))) continue;
      const [base,race,extra]=key.slice(stem.length).split('.race.');
      if (extra!==undefined) continue;
      const params=new URLSearchParams({lang:language});
      let title='',day='',opponent=null,target=null,practiceUrl=null;
      if(base.startsWith('practice.')){
        const code=base.slice(9), rounds=readPractice(code,places);
        if(!rounds||race!==undefined||rounds.some((r,i)=>r.id!==state.course[i]))continue;
        title=practiceTitle(language==='en');
        practiceUrl=practiceHref(code,language);
      } else if(base.startsWith('hunt.')) {
        const code=base.slice(5), hunt=decodeHunt(code,places);
        if(!hunt || hunt.stops.some((s,i)=>s.id!==state.course[i]))continue;
        title=huntInLanguage(hunt,language).title;params.set('hunt',code);
      } else {
        if (!validTourDate(base))continue;
        day=base;params.set('date',day);
        const draw=hasDraft && readCourseSource(draft.draw) ? draft.draw : state.draw;
        if(readCourseSource(draw))params.set('draw',draw);
      }
      if (race!==undefined) {
        const pins=decodeRival(title?base:day+'.'+state.course.join('.'),race);
        if(!pins)continue;
        const side=scorecardSide(hasDraft?draft.against:state.against,day,pins);
        opponent=side??(isFilmRace(day,pins)?'film':'friend');
        if(side)params.set('against',side);
        target=pins.reduce((sum,pin,i)=>sum+scoreGuess(pin,places.find(p=>p.id===state.course[i])),0);
        params.set('rival',race);
        if((state.atlasReference===true || (hasDraft&&draft.atlasReference===true)) && base==='hunt.'+atlasHunt && samePins(pins,atlasPins)) {
          opponent='atlas';
          params.delete('hunt');params.delete('rival');params.delete('against');params.set('demo','waterlines');
        }
      } else if(day) {
        const savedTarget=(hasDraft?draft.resumeTarget:undefined)??state.resumeTarget;
        if(Number.isInteger(savedTarget)&&savedTarget>=0&&savedTarget<=3000){
          target=savedTarget;opponent='target';params.set('target',String(target));
        }
      }
      games.push({url:practiceUrl??'challenge.html?'+params.toString(),day,title,opponent,target,round:state.step+1,
        at:hasDraft?draft.at:Number.isSafeInteger(state.lastPlayed)?state.lastPlayed:Date.parse(day)||0,
        draft:hasDraft,locked:state.guesses.length>state.step});
    }
    return games.sort((a,b)=>b.at-a.at);
  }
  function wanted(id,archive = archived()) {
    const value = get(prefix+'wish/'+id);
    return value !== null ? value === '1' : Array.isArray(archive?.wishlist) && archive.wishlist.includes(id);
  }
  function discover(id) { return put(prefix+'seen/'+id,'1'); }
  function stamp(id,value) {
    const key=prefix+'stamp/'+id, current=read(key);
    if (validStamp(current) && current.date > value.date) return true;
    return put(key,JSON.stringify({date:value.date,distance:value.distance}));
  }
  function capture(places,voyages,legacy={}, archive = archived()) {
    const local = blank(), ids = new Set(places.map(p=>p.id));
    let imported = blank();
    try { if (archive) imported = validateJournal(archive,places,voyages); } catch { /* Ignore an unreadable local import. */ }
    const previous = read('atlas-road-v1');
    for (const profile of [previous,legacy]) {
      if (!profile || typeof profile !== 'object') continue;
      for (const [id,s] of Object.entries(profile.stamps || {}))
        if (ids.has(id) && validStamp(s)) local.stamps.push({id,date:s.date,distance:s.distance});
      for (const [date,done] of Object.entries(profile.tours || {})) if (done && validTourDate(date)) local.dailyTours.push(date);
    }
    const wantedNow = [];
    for (const id of ids) {
      if (wanted(id,imported)) wantedNow.push(id);
      if (get(prefix+'seen/'+id) === '1') local.discoveries.push(id);
      const s = read(prefix+'stamp/'+id);
      if (validStamp(s)) local.stamps.push({id,date:s.date,distance:s.distance});
    }
    for (const key of keys()) {
      if (key.startsWith(prefix+'tour/')) {
        const day=key.slice((prefix+'tour/').length);
        if (validTourDate(day) && get(key)==='1') local.dailyTours.push(day);
      }
      if (!key.startsWith('atlas.world-challenge.v1.')) continue;
      if (key.includes('.best.')) {
        const tail=key.split('.best.')[1].split('.');
        const pins=read(key), course=tail.slice(0,3);
        if (tail.length===4 && /^(?:0|[1-9]\d{0,3})$/.test(tail[3]) && Number(tail[3])<=3000 &&
          new Set(course).size===3 && course.every(id=>ids.has(id)) && Array.isArray(pins) && pins.length===3 && pins.every(validPin)) local.discoveries.push(...course);
        continue;
      }
      const run = read(key);
      if (!Array.isArray(run?.course) || run.course.length !== 3 || new Set(run.course).size !== 3 || !run.course.every(id=>ids.has(id))) continue;
      const guesses = Array.isArray(run.best) && run.best.length === 3 && run.best.every(validPin) ? run.best : run.guesses;
      if (Array.isArray(guesses) && guesses.length <= 3 && guesses.every(validPin)) local.discoveries.push(...run.course.slice(0,guesses.length));
    }
    for (const v of voyages) for (const s of v.stops) {
      const date=get('atlas-voyage-v1/'+v.id+'/'+s.place);
      if (dateOK(date)) local.lookouts.push({voyage:v.id,id:s.place,date});
    }
    const result = combineRecords(imported,local);
    result.wishlist = words(wantedNow);
    return result;
  }
  function exportFile(places,voyages,legacy){
    const journal=capture(places,voyages,legacy);
    const dailyBests=[...dailyBestRecords(places,storage).values()].sort((a,b)=>a.day.localeCompare(b.day));
    const scorecards=matches.list(places,{persistRecovered:false}).map(({id,kind,at})=>({id,kind,at}));
    if(dailyBests.length)Object.assign(journal,{version:2,dailyBests});
    if(scorecards.length)Object.assign(journal,{version:3,scorecards});
    const points=waypoints.list(places);
    if(points.length)Object.assign(journal,{version:4,waypoints:points});
    return journal;
  }
  function planCards(file,places) {
    const changes={added:0,played:0,kept:0,hidden:0},accepted=[];
    if(!file.scorecards?.length)return {changes,accepted};
    const kinds=new Map(matches.list(places,{persistRecovered:false,includeHidden:true}).map(row=>[row.id,row.kind]));
    for(const row of file.scorecards){
      const kind=kinds.get(row.id);
      if(!kind || (kind==='saved'&&row.kind==='played')){
        changes[kind?'played':'added']++;
        accepted.push(row);
      }else changes[kind==='hidden'?'hidden':'kept']++;
    }
    return {changes,accepted};
  }
  function planScores(file,places){
    const rows=file.dailyBests??[];
    return scorePlan(rows.length?dailyBestRecords(places,storage,rows.map(row=>row.day)):new Map(),rows);
  }
  async function transfer(value,places,voyages) {
    const file=validateRecord(value,places,voyages);
    let applied;
    const save = () => {
      const raw=get(importKey);
      const old=raw===null ? blank() : validateRecord(JSON.parse(raw),places,voyages);
      const merged=combineRecords(old,file);
      if (!storage) throw Error('storage');
      const plan=planScores(file,places);
      const byDay=new Map((old.dailyBests??[]).map(row=>[row.day,row]));
      for(const row of plan.accepted)byDay.set(row.day,row);
      if(byDay.size)merged.dailyBests=[...byDay.values()].sort((a,b)=>a.day.localeCompare(b.day));
      const cards=planCards(file,places);
      const byCard=new Map((old.scorecards??[]).map(row=>[row.id,row]));
      for(const row of cards.accepted)byCard.set(row.id,row);
      if(byCard.size)merged.scorecards=[...byCard.values()];
      const points=waypoints.plan(file.waypoints,places,old);
      const keptPoints=[...(old.waypoints??[]),...points.accepted];
      if(keptPoints.length)merged.waypoints=keptPoints;
      // A single write keeps the prior passport intact if the device runs out of space.
      const next=JSON.stringify(merged);
      if(next!==raw)storage.setItem(importKey,next);
      applied=file.scorecards?{...plan.changes,scorecards:cards.changes}:plan.changes;
      if(file.waypoints)applied.waypoints=points.changes;
    };
    if (globalThis.navigator?.locks||typeof indexedDB!=='undefined') await withRoundLock(importKey,save);
    else save();
    return applied;
  }
  return {capture,exportFile,discover,wanted,stamp,transfer,unfinished,waypoints,
    preview(file,places,voyages,legacy) {
      const before=capture(places,voyages,legacy);
      const changes=recordChanges(before,capture(places,voyages,legacy,combineRecords(before,file)));
      if(file.dailyBests)changes.dailyBests=planScores(file,places).changes;
      if(file.scorecards)changes.scorecards=planCards(file,places).changes;
      if(file.waypoints)changes.waypoints=waypoints.plan(file.waypoints,places).changes;
      return changes;
    },
    setWish:(id,on)=>put(prefix+'wish/'+id,on?'1':'0'),
    completeTour:day=>put(prefix+'tour/'+day,'1'),
    recordLookout:(voyage,id,date)=>put('atlas-voyage-v1/'+voyage+'/'+id,date),
    sawLookout(voyage,id) {
      if (get('atlas-voyage-v1/'+voyage+'/'+id)!==null) return true;
      const lookouts=archived()?.lookouts;
      return Array.isArray(lookouts) && lookouts.some(s=>s?.voyage===voyage && s.id===id);
    },
  };
}
let local;
try { local = globalThis.localStorage; } catch { /* Private browsing without storage. */ }
export const passportLog = createPassportLog(local);
