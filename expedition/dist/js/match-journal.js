import {decodeHunt,decodeRival} from './hunt-codec.js';
import {fullRun,lastFinishPrefix,samePins} from './challenge-finish.js';
import {passportImportKey} from './challenge-week.js';
import {atlasHunt,atlasPins,exampleMatch,exampleSide,matchUrl,raceKey,readMatch} from './match-result.js';
import {courseSource,readCourseSource,validTourDate} from './tapeout.js';

export const scorecardPrefix='atlas.scorecard.v1/';
const gamePrefix='atlas.world-challenge.v1.';
const base='https://atlas.invalid/';
// The short sample link opens this exact receipt from assets/daily-course-2026-12-02.json.
const sampleDraw='r0.77452048.862778efdd897862c1d53b87db11d0d2c7ae60414f8ffc59ef3f3001895464ee';

// The fragment holds the six pins and their course. The tag preserves the public example label.
export function scorecardId(url,example=false) {
  return (example?'sample':url.searchParams.get('ref')||'')+url.hash;
}
export function scorecardHref(id,en) {
  const pos=id.indexOf('#'), tag=id.slice(0,pos), params=new URLSearchParams({lang:en?'en':'vi'});
  if(tag==='sample')params.set('sample','daily');
  else if(tag)params.set('ref',tag);
  return 'match.html?'+params+(tag==='sample'?'':id.slice(pos));
}
function readCard(id,places) {
  if(typeof id!=='string'||id.length>3306)return null;
  const pos=id.indexOf('#');
  if(pos<0 || pos>6)return null;
  const tag=id.slice(0,pos), hash=id.slice(pos), match=readMatch(hash,places);
  if(!match)return null;
  if(tag==='sample'){
    if(match.date!==exampleMatch.date || !match.source || courseSource(match.source)!==sampleDraw ||
      !samePins(match.host,exampleMatch.host) || !samePins(match.guest,exampleMatch.guest))return null;
  }else if(tag && !exampleSide(tag,match.date,match.host))return null;
  const canonical=matchUrl({...match,ids:match.stops.map(p=>p.id),proof:match.source,reference:tag},base);
  if(scorecardId(canonical,tag==='sample')!==id)return null;
  const title=match.hunt?decodeHunt(match.hunt,places).title:'';
  return {id,tag,match,title};
}
function validRow(row) {
  return ['played','saved'].includes(row?.kind) && Number.isSafeInteger(row.at) && row.at>=0 && row.at<=8640000000000000;
}
export function validateScorecards(rows,places) {
  if(!Array.isArray(rows))throw Error('scorecards');
  const ids=new Set();
  return rows.map(row=>{
    if(!validRow(row)||!readCard(row.id,places)||ids.has(row.id)||(row.id.startsWith('sample#')&&row.kind!=='saved'))throw Error('scorecards');
    ids.add(row.id);
    return {id:row.id,kind:row.kind,at:row.at};
  });
}
function pinPair(id) {
  const params=new URLSearchParams(id.slice(id.indexOf('#')+1));
  return JSON.stringify([params.get('date'),params.get('demo')==='waterlines'?atlasHunt:params.get('hunt'),params.get('host'),params.get('guest')]);
}

export function createMatchJournal(storage) {
  function keys() {
    try{return Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(Boolean);}catch{return [];}
  }
  function read(key) {
    try{return JSON.parse(storage.getItem(key));}catch{return null;}
  }
  function imported() {
    const doc=read(passportImportKey);
    return doc?.format==='atlas-by-road/passport' && doc.version===1 && Array.isArray(doc.scorecards)?doc.scorecards:[];
  }
  function effective(local,other) {
    if(local?.kind==='hidden'||local?.kind==='played')return local;
    return other?.kind==='played'?other:local??other;
  }
  function record(id) {
    return effective(read(scorecardPrefix+id),imported().find(row=>row?.id===id && validRow(row)));
  }
  function set(id,kind,at=Date.now(),wasPlayed=false) {
    try{
      storage.setItem(scorecardPrefix+id,JSON.stringify(wasPlayed?{kind,at,wasPlayed}:{kind,at}));
      return true;
    }catch{return false;}
  }
  function save(id,kind='saved',at=Date.now()) {
    const current=record(id);
    if(kind==='saved' && ['played','saved'].includes(current?.kind))return true;
    return set(id,current?.wasPlayed?'played':kind,at);
  }
  function remove(id) {
    const current=record(id);
    return set(id,'hidden',Date.now(),current?.kind==='played'||current?.wasPlayed);
  }
  function list(places,{persistRecovered=true,includeHidden=false}={}) {
    const result=[],known=new Set(),knownDraws=new Set(),all=keys(),oldGames=new Set();
    function rememberPair(id) {
      const pair=pinPair(id),draw=new URLSearchParams(id.slice(id.indexOf('#')+1)).get('draw');
      known.add(pair);if(draw)knownDraws.add(pair+draw);
    }
    const records=new Map(imported().filter(validRow).map(row=>[row.id,row]));
    for(const key of all){
      if(!key.startsWith(scorecardPrefix)){
        const game=key.startsWith(lastFinishPrefix)?key.slice(lastFinishPrefix.length):key;
        if(game.startsWith(gamePrefix)&&game.includes('.race.'))oldGames.add(game);
        continue;
      }
      const id=key.slice(scorecardPrefix.length), record=read(key);
      if(!['saved','played','hidden'].includes(record?.kind)||!Number.isSafeInteger(record.at)||record.at<0)continue;
      records.set(id,effective(record,records.get(id)));
    }
    for(const [id,record] of records){
      const card=readCard(id,places);if(!card)continue;
      if(card.tag!=='sample')rememberPair(id);
      if(includeHidden||record.kind!=='hidden')result.push({...card,kind:record.kind,at:record.at});
    }
    // Previous releases retained the latest finish per race, including after a replay started.
    // Only the completed run itself can supply the original block and opponent label.
    for(const key of oldGames){
      const [course,encoded,extra]=key.slice(gamePrefix.length).split('.race.');
      if(!encoded||extra!==undefined)continue;
      const hunt=course.startsWith('hunt.')?course.slice(5):null, date=hunt?null:course;
      if(hunt?!decodeHunt(hunt,places):!validTourDate(date))continue;
      const state=read(key), last=read(lastFinishPrefix+key);
      const recover=(ids,guest,completed)=>{
        if(!fullRun(guest)||!Array.isArray(ids)||ids.length!==3||!ids.every(id=>typeof id==='string'))return;
        const host=decodeRival(raceKey(hunt,date,ids),encoded);if(!host)return;
        const demo=hunt===atlasHunt && !!completed?.atlasReference && samePins(host,atlasPins);
        const proof=readCourseSource(completed?.draw);
        const url=matchUrl({date,hunt,demo,ids,host,guest,proof,reference:completed?.against},base);
        const id=scorecardId(url), pair=pinPair(id);
        if(proof&&!hunt?knownDraws.has(pair+completed.draw):known.has(pair))return;
        const card=readCard(id,places);
        if(!card||card.match.stops.some((p,i)=>p.id!==ids[i]))return;
        const at=Number.isSafeInteger(completed?.lastPlayed)&&completed.lastPlayed>=0?completed.lastPlayed:0;
        rememberPair(id);
        if(persistRecovered)set(id,'played',at);
        result.push({...card,kind:'played',at});
      };
      if(state?.step===3)recover(state.course,state.guesses,state);
      if(last && !(state?.step===3 && samePins(state.guesses,last.pins)))recover(last.course,last.pins,null);
    }
    return result.sort((a,b)=>b.at-a.at || a.id.localeCompare(b.id));
  }
  return {list,save,remove,stored:id=>record(id)?.kind};
}
let storage;
try{storage=globalThis.localStorage;}catch{}
export const matchJournal=createMatchJournal(storage);
