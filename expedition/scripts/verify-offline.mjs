import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

// Restart the actual worker against persistent Cache Storage and a controlled
// origin. Each interrupted run must leave only the last complete release playable.
const source = await readFile(new URL("../dist/offline-sw.js", import.meta.url), "utf8");
const scope = "https://example.test/atlas/";
const url = path => new URL(path, scope).href;
const cachePrefix = "atlas-road-offline/" + scope + "/";
const buckets = new Map();
const key = input => typeof input === "string" ? input : input.url || input.href;
class MemoryCache {
  entries = new Map();
  async match(input) { return this.entries.get(key(input))?.clone(); }
  async put(input, value) { this.entries.set(key(input), value.clone()); }
  async delete(input) { return this.entries.delete(key(input)); }
  async keys() { return [...this.entries.keys()].map(entry => new Request(entry)); }
}
const caches = {
  async open(name) {
    if (!buckets.has(name)) buckets.set(name, new MemoryCache());
    return buckets.get(name);
  },
  async match(input, { cacheName }) { return buckets.get(cacheName)?.match(input); },
  async has(name) { return buckets.has(name); },
  async delete(name) { return buckets.delete(name); },
  async keys() { return [...buckets.keys()]; }
};
function edition(number) {
  const body = { "index.html": "<html>atlas "+number, "challenge.html": "<html>daily "+number,
    "route.json": JSON.stringify({number})+"\n", "guide.js":"// views\n" };
  for (let i=0;i<8;i++) body["photo/"+i+".bin"] = Buffer.from([255, i, 13, 10]);
  const assets = Object.fromEntries(Object.entries(body).map(([path, content]) => [path, {
    sha256:createHash("sha256").update(content).digest("hex"), bytes:Buffer.byteLength(content)
  }]));
  return {body, manifest:{assets, files:Object.keys(body), version:String(number).padStart(16,"0"),
    bytes:Object.values(assets).reduce((sum,item)=>sum+item.bytes,0)}};
}
function served(pack, path) {
  if(path.endsWith(".html"))return new Response(pack.body[path]+"<!-- host -->",{headers:{"Content-Type":"text/html"}});
  if(path.endsWith(".js"))return new Response(pack.body[path].replaceAll("\n","\r\n"));
  return new Response(pack.body[path]);
}
let release=edition(1), offline=false, intercept=()=>{}, calls=[];
async function network(input, options={}) {
  options.signal?.throwIfAborted();
  if(offline)throw Error("offline");
  const path=key(input).slice(scope.length);
  calls.push(path);
  const result=await intercept(path,options.signal);
  if(result)return result;
  if(path==="data/offline-pack.json")return Response.json(release.manifest);
  return Object.hasOwn(release.body,path)?served(release,path):new Response(null,{status:404});
}
function restart() {
  const events={};
  const self={registration:{scope},clients:{async matchAll(){return [];}},addEventListener(name,fn){events[name]=fn;}};
  runInNewContext(source,{self,caches,fetch:network,crypto:webcrypto,URL,Response,Headers,
    Uint8Array,TextDecoder,TextEncoder,AbortController});
  return {
    async command(name) {
      let wait, result;
      events.message({data:{atlasOffline:name},ports:[{postMessage(value){result=value;}}],waitUntil(promise){wait=promise;}});
      await wait;
      return result;
    },
    async navigate(path) {
      let response;
      events.fetch({request:{url:url(path),method:"GET",mode:"navigate"},respondWith(value){response=value;}});
      return response;
    }
  };
}
const manifestPath="data/offline-pack.json";
await caches.open("another-app");
let worker=restart();
intercept=path=>path==="photo/5.bin"?new Response(null,{status:503}):null;
let state=await worker.command("install");
assert.equal(state.reason,"interrupted");
assert.equal(state.pack,null);
assert.ok(state.pending.files>0 && state.pending.files<release.manifest.files.length);
const partial=state.pending.files;
offline=true;
assert.equal((await worker.navigate("challenge?lang=en")).type,"error");
worker=restart();
assert.equal((await worker.command("status")).pending.files,partial);
offline=false;
intercept=()=>{}; calls=[];
state=await worker.command("install");
assert.equal(state.reason,"saved");
assert.equal(state.pending,null);
assert.equal(calls.filter(path=>path!==manifestPath).length,release.manifest.files.length-partial);
offline=true;
assert.match(await (await worker.navigate("?lang=en")).text(),/<html data-offline>atlas 1<!-- host -->/);
offline=false;

const first=release;
release=edition(2);
let reached, unblock;
const waiting=new Promise(resolve=>{reached=resolve;});
const gate=new Promise(resolve=>{unblock=resolve;});
intercept=async(path,signal)=>{
  if(path==="route.json"){reached(); await gate; signal.throwIfAborted();}
};
calls=[];
const installing=worker.command("install");
await waiting;
assert.equal((await worker.command("install")).busy,true);
assert.equal((await worker.command("pause")).stopping,true);
unblock();
state=await installing;
assert.equal(state.reason,"paused");
assert.equal(state.pack.version,first.manifest.version);
assert.ok(!calls.includes("photo/0.bin"));
offline=true;
assert.match(await (await worker.navigate("challenge")).text(),/daily 1/);
offline=false;
assert.equal((await worker.command("discard")).pending,null);
assert.equal((await worker.command("status")).pack.version,first.manifest.version);

intercept=path=>path==="route.json"?new Response("broken"):null;
assert.equal((await worker.command("install")).reason,"interrupted");
let reads=0;
intercept=path=>{
  if(path===manifestPath && ++reads===2)release=edition(3);
};
assert.equal((await worker.command("install")).reason,"changed");
intercept=()=>{}; calls=[];
state=await worker.command("install");
assert.equal(state.pack.version,release.manifest.version);
assert.deepEqual(calls.filter(path=>path!==manifestPath).sort(),["challenge.html","index.html","route.json"]);
assert.equal((await worker.command("remove")).pack,null);
assert.equal(await caches.has(cachePrefix+"files-v2"),false);

const oldName=cachePrefix+"pack-legacy", oldCache=await caches.open(oldName);
for(const path of first.manifest.files)await oldCache.put(url(path),served(first,path));
await oldCache.put(url("photo/0.bin"),new Response("corrupt"));
await (await caches.open(cachePrefix+"state")).put(url("offline-pack-state"),
  Response.json({name:oldName,version:first.manifest.version,bytes:first.manifest.bytes}));
worker=restart();
offline=true;
assert.match(await (await worker.navigate("challenge?lang=en")).text(),/daily 1/);
offline=false; calls=[];
state=await worker.command("install");
assert.equal(state.pack.version,release.manifest.version);
assert.deepEqual(calls.filter(path=>path!==manifestPath).sort(),["challenge.html","index.html","photo/0.bin","route.json"]);
assert.equal(await caches.has(oldName),false);
assert.equal(await caches.has("another-app"),true);
console.log("Offline atlas verified: interruption, restart, pause, incremental update, release change, integrity, legacy migration and cleanup.");
