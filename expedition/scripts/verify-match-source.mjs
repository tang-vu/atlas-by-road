import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {courseSource,readCourseSource,getDailyTour,courseRecord} from "../dist/js/tapeout.js";
import {matchUrl,readMatch,matchCourseRecord,rematchUrl,atlasHunt,atlasPins} from "../dist/js/match-result.js";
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
console.log("Daily race sources verified: original live and replay receipts, both RPC labels, rematches, legacy links, malformed metadata and custom hunts.");
