import {decodeHunt,decodeRival} from './hunt-codec.js';
import {fullRun,lastFinishPrefix,samePins} from './challenge-finish.js';
import {atlasHunt,atlasPins,exampleMatch,exampleSide,matchUrl,raceKey,readMatch} from './match-result.js';
import {readCourseSource,validTourDate} from './tapeout.js';

export const scorecardPrefix='atlas.scorecard.v1/';
const gamePrefix='atlas.world-challenge.v1.';
const base='https://atlas.invalid/';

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
  const pos=id.indexOf('#');
  if(pos<0 || pos>6)return null;
  const tag=id.slice(0,pos), hash=id.slice(pos), match=readMatch(hash,places);
  if(!match)return null;
  if(tag==='sample'){
    if(match.date!==exampleMatch.date || !samePins(match.host,exampleMatch.host) || !samePins(match.guest,exampleMatch.guest))return null;
  }else if(tag && !exampleSide(tag,match.date,match.host))return null;
  const title=match.hunt?decodeHunt(match.hunt,places).title:'';
  return {id,tag,match,title};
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
  function set(id,kind,at=Date.now(),wasPlayed=false) {
    try{
      storage.setItem(scorecardPrefix+id,JSON.stringify(wasPlayed?{kind,at,wasPlayed}:{kind,at}));
      return true;
    }catch{return false;}
  }
  function save(id,kind='saved',at=Date.now()) {
    const current=read(scorecardPrefix+id);
    if(kind==='saved' && ['played','saved'].includes(current?.kind))return true;
    return set(id,current?.wasPlayed?'played':kind,at);
  }
  function remove(id) {
    const record=read(scorecardPrefix+id);
    return set(id,'hidden',Date.now(),record?.kind==='played'||record?.wasPlayed);
  }
  function list(places) {
    const result=[],known=new Set(),knownDraws=new Set(),all=keys(),oldGames=new Set();
    function rememberPair(id) {
      const pair=pinPair(id),draw=new URLSearchParams(id.slice(id.indexOf('#')+1)).get('draw');
      known.add(pair);if(draw)knownDraws.add(pair+draw);
    }
    for(const key of all){
      if(!key.startsWith(scorecardPrefix)){
        const game=key.startsWith(lastFinishPrefix)?key.slice(lastFinishPrefix.length):key;
        if(game.startsWith(gamePrefix)&&game.includes('.race.'))oldGames.add(game);
        continue;
      }
      const id=key.slice(scorecardPrefix.length), record=read(key);
      if(!['saved','played','hidden'].includes(record?.kind)||!Number.isSafeInteger(record.at)||record.at<0)continue;
      const card=readCard(id,places);if(!card)continue;
      if(card.tag!=='sample')rememberPair(id);
      if(record.kind!=='hidden')result.push({...card,...record});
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
        rememberPair(id);save(id,'played',at);result.push({...card,kind:'played',at});
      };
      if(state?.step===3)recover(state.course,state.guesses,state);
      if(last && !(state?.step===3 && samePins(state.guesses,last.pins)))recover(last.course,last.pins,null);
    }
    return result.sort((a,b)=>b.at-a.at || a.id.localeCompare(b.id));
  }
  return {list,save,remove,stored:id=>read(scorecardPrefix+id)?.kind};
}
let storage;
try{storage=globalThis.localStorage;}catch{}
export const matchJournal=createMatchJournal(storage);
