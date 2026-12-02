import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {reconstruct,checkHistoricBlock,Inconclusive} from "../dist/assets/verify-course.mjs";
import {getDailyTour,courseRecord} from "../dist/js/tapeout.js";
import {receiptUrl} from "../dist/js/course-receipt-link.js";
import {circuitSnapshot} from "../dist/js/tapeout-circuit.js";

const samplePath = new URL("../dist/assets/daily-course-2026-12-02.json",import.meta.url);
const sample = JSON.parse(await readFile(samplePath));
const places = JSON.parse(await readFile(new URL("../dist/data/places.json",import.meta.url)));
const rounds = await reconstruct(sample);
assert.deepEqual(rounds.map(r=>r.candidates[r.index]),sample.stops);
assert.deepEqual(rounds.map(r=>r.sum),[226,181,212]);
assert.equal(rounds[0].candidates.length,46);
for (const round of rounds) {
  assert.deepEqual(round.candidates,[...round.candidates].sort());
  assert.equal(round.index,round.sum % round.candidates.length);
}
for (const date of ["2024-02-29","2026-12-02","2026-12-07","2027-01-01"]) {
  const receipt=courseRecord(await getDailyTour(places,date,{snapshotOnly:true}));
  const link=receiptUrl(receipt,false,"https://example.org/atlas/");
  assert.equal(link.pathname,"/atlas/verify-course.html");
  assert.deepEqual(JSON.parse(decodeURIComponent(link.hash.slice(9))),receipt);
  const checked=await reconstruct(receipt);
  assert.deepEqual(checked.map(r=>r.candidates[r.index]),receipt.stops);
  assert.equal(receipt.proof.block,circuitSnapshot.block);
}
for (const mutation of [
  r=>{r.stops.reverse()}, r=>{r.proof.rounds[1].input="0x000000"}, r=>{r.proof.processor=r.proof.factory},
  r=>{r.receipt+=".extra"}, r=>{r.date="2026-02-30"}, r=>{r.proof.rounds[2].calldata+="00"},
  r=>{r.proof.rpc="https://example.invalid/"}, r=>{r.proof.blockUrl="https://example.invalid/"},
  r=>{r.proof.mode="snapshot"}, r=>{r.proof.rounds[0].output="0xe201"}, r=>{r.proof.extra="ignored"},
]) {
  const bad=structuredClone(sample); mutation(bad);
  await assert.rejects(reconstruct(bad));
}
await assert.rejects(reconstruct({...sample,version:2}),Inconclusive);
const verifier=fileURLToPath(new URL("../dist/assets/verify-course.mjs",import.meta.url));
const cli=(args)=>spawnSync(process.execPath,[verifier,...args],{encoding:"utf8"});
assert.equal(cli(["--help"]).status,0);
const offline=cli([fileURLToPath(samplePath),"--offline"]);
assert.equal(offline.status,2); assert.match(offline.stderr,/INCONCLUSIVE/);
assert.equal(cli([fileURLToPath(new URL("../dist/assets/ha-long-decision.json",import.meta.url)),"--offline"]).status,1);

const word=n=>BigInt(n).toString(16).padStart(64,"0");
const encoded=s=>"0x"+word(32)+word(s.length/2)+s.padEnd(Math.ceil(s.length/64)*64,"0");
const proof=sample.proof, tag="0x"+proof.block.toString(16);
const expected=new Map([
  ["0x4bc7cbbd"+word(323),[proof.factory,"0x"+proof.processor.slice(2).padStart(64,"0")]],
  ["0x084d60f1"+word(24),[proof.processor,"0x"+[17,9,0,140].map(word).join("")]],
  ["0x3fc4be56"+word(24),[proof.processor,encoded(circuitSnapshot.netlist)]],
  ...rounds.map(r=>[r.calldata,[proof.processor,encoded(r.output.slice(2))]]),
]);
const networkFetch=globalThis.fetch;
try {
  for (const [modes,wanted,matches] of [
    [["ok","ok"],"matched",2],[["ok","down"],"matched",1],[["down","down"],"unavailable",0],
    [["wrong-hash","ok"],"disagreement",1],[["wrong-hash","down"],"mismatch",0],
    [["wrong-call","wrong-call"],"mismatch",0],[["duplicate","pruned"],"unavailable",0],
  ]) {
    const touched=new Map(), requests=[];
    globalThis.fetch=async(url,init)=>{
      const host=new URL(url).host, idx=["rpc.xlayer.tech","xlayer.drpc.org"].indexOf(host);
      requests.push([idx,init]);
      const mode=modes[idx], batch=JSON.parse(init.body);
      if(mode==="down") throw Error("offline");
      const reply=batch.map(({id,method,params})=>{
        let result;
        if(method==="eth_chainId") result="0xc4";
        else if(method==="eth_getBlockByNumber") {
          result={number:tag,hash:mode==="wrong-hash"?"0x"+"ab".repeat(32):proof.blockHash};
        } else {
          if(mode==="pruned")return {id,jsonrpc:"2.0",error:{code:-32000,message:"pruned"}};
          const [call]=params;
          if(!touched.has(host))touched.set(host,[]);
          touched.get(host).push(call.data);
          result=mode==="wrong-call"?"0x00":expected.get(call.data)?.[1];
        }
        return {id:mode==="duplicate"?0:id,jsonrpc:"2.0",result};
      });
      return Response.json(reply.reverse());
    };
    const result=await checkHistoricBlock(proof,rounds);
    assert.equal(result.status,wanted); assert.equal(result.matches,matches);
    for(const [idx,init] of requests) {
      assert.ok(idx>=0); assert.equal(init.credentials,"omit");
      for(const {method,params} of JSON.parse(init.body)) {
        if(method==="eth_getBlockByNumber")assert.deepEqual(params,[tag,false]);
        else if(method==="eth_call") {
          assert.deepEqual(params[1],{blockHash:proof.blockHash,requireCanonical:true});
          assert.equal(params[0].to,expected.get(params[0].data)[0]);
        }else assert.equal(method,"eth_chainId");
      }
    }
    for(const row of result.providers.filter(row=>row.status==="matched"))
      assert.deepEqual(new Set(touched.get(row.host)),new Set(expected.keys()));
  }
} finally {globalThis.fetch=networkFetch;}
console.log("Verified exact-block calls, all six contract reads, portable receipts, candidate selection, standalone CLI and conflicting or unavailable RPC evidence.");
