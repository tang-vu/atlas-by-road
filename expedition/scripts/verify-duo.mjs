import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {duoUrl,freshDuo,lockGuess,nextPhoto,nextSeat,restoreDuo,roundIndex,seatPins,startGuess} from '../dist/js/duo-rounds.js';
import {atlasHunt,matchUrl,readMatch,rematchUrl} from '../dist/js/match-result.js';
import {scorecardHref,scorecardId,validateScorecards} from '../dist/js/match-journal.js';
import {courseSource,getDailyTour} from '../dist/js/tapeout.js';

let state=freshDuo();
const order=[1,2,2,1,1,2];
for(let i=0;i<6;i++){
  assert.equal(state.phase,'pass');
  assert.equal(roundIndex(state),Math.floor(i/2));
  assert.equal(nextSeat(state),order[i]);
  assert.equal(lockGuess(state),state);
  state=startGuess(state);
  assert.equal(lockGuess(state),state);
  state.pending=[i+.345678,90-i];
  state=restoreDuo(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(state.pending,[i+.345678,90-i]);
  state=lockGuess(state);
  assert.equal(state.pending,null);
  assert.deepEqual(state.pins[i],[Number(i+'.34568'),90-i]);
  assert.equal(state.phase,i%2?'reveal':'pass');
  assert.deepEqual(restoreDuo(state),state);
  assert.equal(roundIndex(state),Math.floor(i/2));
  if(i%2 && i<5)state=nextPhoto(state);
}
assert.equal(nextPhoto(state),state);
assert.deepEqual(seatPins(state,1),[0,3,4].map(i=>state.pins[i]));
assert.deepEqual(seatPins(state,2),[1,2,5].map(i=>state.pins[i]));
for(const broken of [null,{}, {pins:[],phase:'reveal',pending:null},{pins:[[0,0]],phase:'reveal',pending:null},
  {...state,phase:'play'}, {...state,phase:'pass'}, {...state,pending:[121,299]},{...state,pins:[[0,198],[0,0]]},
  {phase:'pass',pins:[],pending:[0,0]},{phase:'play',pins:[],pending:[180,180]}])
  assert.deepEqual(restoreDuo(broken),freshDuo());

const places=JSON.parse(await readFile(new URL('../dist/data/places.json',import.meta.url)));
const date='2026-12-02', tour=await getDailyTour(places,date,{snapshotOnly:true});
const base='https://atlas.example/challenge.html?target=2999&against=p1&rival=private#secret';
for(const hunt of [null,atlasHunt]){
  const proof=hunt?null:tour.proof;
  const url=duoUrl({date,hunt,proof},'vi',base);
  assert.equal(url.hash,'');
  assert.deepEqual([...url.searchParams.keys()],hunt?['hunt','lang']:['date','draw','lang']);
  const ids=hunt?['ha-long-bay','iguazu','lemaire-channel']:tour.stops.map(p=>p.id);
  for(const tie of [true,false]){
    const host=seatPins(state,1),guest=tie?host:seatPins(state,2);
    const url=matchUrl({duo:true,hunt,date,proof,ids,host,guest,en:true},base);
    const match=readMatch(url.hash,places);
    assert.ok(match.duo);
    assert.deepEqual([match.host,match.guest],[host,guest]);
    assert.equal(match.sharedPins,tie);
    if(tie)assert.equal(match.hostTotal,match.guestTotal);
    if(proof)assert.equal(courseSource(match.source),courseSource(proof));
    const id=scorecardId(url);
    const row={id,kind:'saved',at:10};
    assert.deepEqual(validateScorecards([row],places),[row]);
    assert.equal(new URL(scorecardHref(id,false),base).hash,url.hash);
    for(const [seat,side] of [['host','p1'],['guest','p2']]){
      const race=rematchUrl(match,true,base,seat);
      assert.equal(race.searchParams.get('against'),tie?'both':side);
    }
    const invalid=new URLSearchParams(url.hash.slice(1));
    if(proof)invalid.delete('draw');else invalid.set('demo','waterlines');
    assert.equal(readMatch(invalid.toString(),places),null);
  }
}
console.log('Two-player handoffs, course sources, scorecards, journals and rematches verified.');
