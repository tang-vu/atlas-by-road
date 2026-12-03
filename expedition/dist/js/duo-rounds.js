import {validPin} from './hunt-codec.js';
import {courseSource} from './tapeout.js';

// The second player from the previous round opens the next round.
const seats=[1,2,2,1,1,2];
export const freshDuo=()=>({pins:[],phase:'pass',pending:null});
export const nextSeat=state=>seats[state.pins.length];
export const roundIndex=state=>Math.floor((state.pins.length-(state.phase==='reveal'?1:0))/2);
export const seatPins=(state,seat)=>state.pins.filter((_,i)=>seats[i]===seat);

export function restoreDuo(raw) {
  if(!Array.isArray(raw?.pins)||raw.pins.length>seats.length||!raw.pins.every(validPin))return freshDuo();
  const {pins,phase,pending}=raw;
  if(phase==='reveal' && pins.length>0 && pins.length%2===0 && pending===null)return {pins,phase,pending};
  if(pins.length<seats.length && (phase==='pass' && pending===null ||
     phase==='play' && (pending===null || validPin(pending))))return {pins,phase,pending};
  return freshDuo();
}

export function startGuess(state) {
  return state.phase==='pass'?{...state,phase:'play'}:state;
}
export function lockGuess(state) {
  if(state.phase!=='play'||!validPin(state.pending))return state;
  const pin=state.pending.map(value=>Math.round(value*100000)/100000);
  const pins=[...state.pins,pin];
  return {pins,phase:pins.length%2?'pass':'reveal',pending:null};
}
export function nextPhoto(state) {
  return state.phase==='reveal' && state.pins.length<6?{...state,phase:'pass'}:state;
}
export function duoUrl({hunt,date,proof},lang,base) {
  const url=new URL('duo.html',base);
  if(hunt)url.searchParams.set('hunt',hunt);
  else if(date){
    url.searchParams.set('date',date);
    if(proof)url.searchParams.set('draw',courseSource(proof));
  }
  url.searchParams.set('lang',lang);
  return url;
}
