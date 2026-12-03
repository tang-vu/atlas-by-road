import {decodeRival,encodeRival} from './hunt-codec.js';
import {isFilmRace,raceKey,scorecardSide} from './match-result.js';
import {courseSource} from './tapeout.js';

export function receiptRaceContext(record,params) {
  const key=raceKey(null,record.date,record.stops),opponents=[];
  let ignored=false,target=null;
  for(const suffix of ['', '2']){
    const codes=params.getAll('rival'+suffix),sides=params.getAll('against'+suffix);
    if(!codes.length&&!sides.length)continue;
    const code=codes[0],pins=codes.length===1&&decodeRival(key,code);
    if(!pins||code!==encodeRival(key,pins)){ignored=true;continue;}
    const side=sides.length===1?scorecardSide(sides[0],record.date,pins):null;
    if(sides.length&&!side)ignored=true;
    if(!opponents.some(row=>row.code===code))
      opponents.push({code,side,film:!side&&isFilmRace(record.date,pins)});
  }
  const scores=params.getAll('target');
  if(scores.length){
    if(!opponents.length&&scores.length===1&&/^(0|[1-9]\d{0,3})$/.test(scores[0])&&Number(scores[0])<=3000)target=Number(scores[0]);
    else ignored=true;
  }
  return {opponents,target,ignored};
}

export function receiptGameUrl(record,en,opponent,target,base=location.href) {
  const url=new URL('challenge.html',base);
  url.searchParams.set('date',record.date);
  url.searchParams.set('lang',en?'en':'vi');
  url.searchParams.set('draw',courseSource(record.proof));
  if(opponent){
    url.searchParams.set('rival',opponent.code);
    if(opponent.side)url.searchParams.set('against',opponent.side);
  }else if(target!=null)url.searchParams.set('target',String(target));
  return url;
}
