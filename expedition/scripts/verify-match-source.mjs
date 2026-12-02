import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {courseSource,readCourseSource,getDailyTour,courseRecord} from "../dist/js/tapeout.js";
import {matchUrl,readMatch,matchCourseRecord,rematchUrl,atlasHunt,atlasPins,exampleMatch,scorecardSide,filmPins,raceKey} from "../dist/js/match-result.js";
import {decodeRival} from "../dist/js/hunt-codec.js";
import {reconstruct} from "../dist/assets/verify-course.mjs";

const read=async path=>JSON.parse(await readFile(new URL("../dist/"+path,import.meta.url)));
const places=await read("data/places.json"), saved=await read("assets/daily-course-2026-12-02.json");
const base="https://example.test/atlas/challenge.html";
const game={date:saved.date,ids:saved.stops,host:[[-38,143],[49,-1],[-34,18]],guest:[[-37.5,143.3],[48.65,-1.53],[-33.93,18.42]],en:true};
globalThis.fetch=()=>{throw Error("Opening a result must not replace its source with the latest block");};
const legacy=readMatch(matchUrl(game,base).hash,places);
assert.equal(legacy.source,null);
const offline=courseRecord(await getDailyTour(places,game.date,{snapshotOnly:true}));
assert.deepEqual(await matchCourseRecord(legacy,places),offline);
assert.ok(!rematchUrl(legacy,true,base).searchParams.has("draw"));

for(const record of [saved,offline,{...saved,proof:{...saved.proof,rpc:"https://xlayer.drpc.org"}}]){
  const link=matchUrl({...game,proof:record.proof},base);
  assert.ok(link.href.length<320);
  const result=readMatch(link.hash,places);
  assert.deepEqual([result.hostTotal,result.guestTotal],[2898,2920]);
  assert.deepEqual(await matchCourseRecord(result,places),record);
  assert.equal((await reconstruct(record)).length,3);
  assert.deepEqual(readCourseSource(rematchUrl(result,false,base).searchParams.get("draw")),result.source);
  for(const seat of ['host','guest']){
    const ref=seat==='host'?'a':'b';
    const race=rematchUrl(result,false,base,seat,ref);
    assert.equal(race.searchParams.get('against'),ref);
    assert.equal(race.searchParams.get('lang'),'vi');
    assert.deepEqual(readCourseSource(race.searchParams.get('draw')),result.source);
    assert.deepEqual(decodeRival(raceKey(null,game.date,game.ids),race.searchParams.get('rival')),game[seat]);
    const returned=matchUrl({...game,host:game[seat],reference:ref,proof:record.proof},base);
    assert.equal(returned.searchParams.get('ref'),ref);
    assert.deepEqual(readMatch(returned.hash,places).host,game[seat]);
  }
  const frag=new URLSearchParams(link.hash.slice(1));
  for(const bad of ["", "r2.1."+saved.proof.blockHash.slice(2), "s.1."+saved.proof.blockHash.slice(2),
    "r0.9007199254740992."+saved.proof.blockHash.slice(2), "s", "https://example.test/"]) {
    frag.set("draw",bad);assert.equal(readMatch("#"+frag,places),null);
  }
  frag.set("draw",courseSource(record.proof));frag.append("draw",courseSource(record.proof));
  assert.equal(readMatch("#"+frag,places),null);
  frag.delete("draw");assert.equal(readMatch("#"+frag,places),null);
}
assert.throws(()=>courseSource({...saved.proof,rpc:"https://example.test/"}));
assert.throws(()=>courseSource({...offline.proof,blockHash:saved.proof.blockHash}));
const custom=readMatch(matchUrl({...game,hunt:atlasHunt,host:atlasPins,proof:saved.proof},base).hash,places);
assert.equal(await matchCourseRecord(custom,places),null);
assert.equal(rematchUrl(custom,true,base).searchParams.has("draw"),false);
for(const demo of [false,true]){
  const match=readMatch(matchUrl({...game,demo,hunt:atlasHunt,host:atlasPins},base).hash,places);
  const guestRace=rematchUrl(match,true,base,'guest');
  assert.equal(guestRace.searchParams.get('demo'),null);assert.equal(guestRace.searchParams.get('hunt'),atlasHunt);
  assert.equal(guestRace.searchParams.get('against'),'guest');
  assert.deepEqual(decodeRival(raceKey(atlasHunt,null,[]),guestRace.searchParams.get('rival')),game.guest);
}
const pair=delta=>saved.stops.map(id=>{const p=places.find(p=>p.id===id);return [p.lat+delta,p.lon]});
const tie=readMatch(matchUrl({...game,host:pair(.25),guest:pair(-.25)},base).hash,places);
assert.equal(tie.hostTotal,tie.guestTotal);
assert.notDeepEqual(tie.host,tie.guest);
assert.notEqual(rematchUrl(tie,true,base).searchParams.get('rival'),rematchUrl(tie,true,base,'guest').searchParams.get('rival'));
const identical=readMatch(matchUrl({...game,guest:game.host},base).hash,places);
assert.equal(identical.sharedPins,true);
assert.equal(rematchUrl(identical,true,base).href,rematchUrl(identical,true,base,'guest').href);
assert.equal(rematchUrl(identical,true,base).searchParams.get('against'),'both');
assert.equal(rematchUrl(legacy,true,base,'guest').searchParams.has('draw'),false);
assert.equal(scorecardSide('a',game.date,exampleMatch.guest),null);
assert.equal(scorecardSide('b','2026-12-03',exampleMatch.guest),null);
assert.equal(scorecardSide('guest',game.date,null),null);
assert.equal(matchUrl({...game,reference:'b'},base).searchParams.has('ref'),false);
const film=readMatch(matchUrl({...game,host:filmPins},base).hash,places);
assert.equal(rematchUrl(film,true,base).searchParams.has('against'),false);
assert.equal(rematchUrl(film,true,base,'guest').searchParams.get('against'),'guest');
assert.throws(()=>rematchUrl(legacy,true,base,'winner'));
console.log("Daily race sources verified: original live and replay receipts, both RPC labels, rematches, legacy links, malformed metadata and custom hunts.");
