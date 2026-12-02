const scope=self.registration.scope;
const prefix="atlas-road-offline/"+scope+"/";
const metadata=prefix+"state", contents=prefix+"files-v2";
const pointer=new URL("offline-pack-state",scope).href;
const pendingPointer=new URL("offline-pack-pending",scope).href;
let job=null, maintaining=false;
const notices={
  saved:"Đã lưu bản đồ để dùng ngoại tuyến.",
  paused:"Đã tạm dừng tải.",
  discarded:"Đã hủy tải gói.",
  removed:"Đã gỡ gói bản đồ ngoại tuyến.",
  interrupted:"Tải chưa hoàn tất. Kiểm tra kết nối và dung lượng rồi thử lại.",
  changed:"Đã có phiên bản mới. Hãy tải tiếp để nhận bản mới nhất.",
  storage:"Chưa truy cập được bộ nhớ ngoại tuyến."
};

async function recorded(key){
  const res=await caches.match(key,{cacheName:metadata});
  return res ? res.json() : null;
}
async function store(key,value){
  const meta=await caches.open(metadata);
  if(value)await meta.put(key,Response.json(value));else await meta.delete(key);
}
function keyFor(pack,path){
  const revision=path.endsWith(".html")?pack.version:pack.assets[path].sha256;
  return new URL("offline-files/"+revision+"/"+path,scope).href;
}
function legacy(pack){
  return !pack?.assets && typeof pack?.name==="string" && pack.name.startsWith(prefix+"pack-");
}
async function contentKeys(){
  if(!await caches.has(contents))return new Set();
  const cache=await caches.open(contents);
  return new Set((await cache.keys()).map(req=>req.url));
}
function progress(pack,keys){
  let bytes=0,files=0;
  for(const path of pack.files){
    if(keys.has(keyFor(pack,path))){files++;bytes+=pack.assets[path].bytes;}
  }
  return {bytes,files,totalBytes:pack.bytes,totalFiles:pack.files.length};
}
const percent=stats=>stats?.totalBytes ? Math.floor(100*stats.bytes/stats.totalBytes) : 0;
async function prune(active,pending){
  const keep=new Set();
  for(const pack of [active,pending]){
    if(pack?.assets)for(const path of pack.files)keep.add(keyFor(pack,path));
  }
  if(!keep.size)await caches.delete(contents);
  else if(await caches.has(contents)){
    const cache=await caches.open(contents);
    const unused=(await cache.keys()).filter(req=>!keep.has(req.url));
    await Promise.all(unused.map(req=>cache.delete(req)));
  }
  const old=(await caches.keys()).filter(name=>name.startsWith(prefix+"pack-")&&name!==active?.name);
  await Promise.all(old.map(name=>caches.delete(name)));
}
async function status(reason=""){
  const [active,staged,keys]=await Promise.all([recorded(pointer),recorded(pendingPointer),contentKeys()]);
  const complete=active?.assets ? progress(active,keys).files===active.files.length :
    legacy(active) && await caches.has(active.name);
  const pending=complete && active.assets && active.version===staged?.version ? null : staged;
  const stats=job?.stats || (pending?progress(pending,keys):null);
  return {resumable:true,pack:complete?{version:active.version,bytes:active.bytes}:null,
    pending:pending?{version:pending.version,...stats}:null,stats,busy:!!job,stopping:!!job?.stop,
    percent:percent(stats),reason,message:notices[reason]||""};
}
async function broadcast(data){
  for(const client of await self.clients.matchAll({type:"window",includeUncontrolled:true})){
    if(client.url.startsWith(scope))client.postMessage({atlasOffline:data});
  }
}
async function manifest(signal){
  const res=await fetch(new URL("data/offline-pack.json",scope),{cache:"reload",signal});
  if(!res.ok)throw Error("manifest");
  const pack=await res.json();
  if(!/^[a-f0-9]{16}$/.test(pack.version)||!pack.assets||!Array.isArray(pack.files)||!pack.files.length||
    new Set(pack.files).size!==pack.files.length)throw Error("manifest");
  let bytes=0;
  for(const path of pack.files){
    const item=pack.assets[path];
    if(typeof path!=="string"||!path.split("/").every(part=>/^[\w.-]+$/.test(part)&&part!==".."&&part!==".")||
      !item||!Number.isSafeInteger(item.bytes)||item.bytes<0||!/^[0-9a-f]{64}$/.test(item.sha256))throw Error("manifest");
    bytes+=item.bytes;
  }
  if(bytes!==pack.bytes||!Number.isSafeInteger(bytes))throw Error("manifest");
  return {version:pack.version,bytes,files:pack.files,assets:pack.assets};
}
async function verified(res,path,pack){
  if(!res||res.status!==200)return false;
  const html=/text\/html/i.test(res.headers.get("Content-Type")||"");
  // The host can personalize delivered HTML. Store each page exactly as served,
  // bound to this release; the manifest is checked again before publication.
  if(path.endsWith(".html"))return html;
  if(html)return false;
  let bytes=new Uint8Array(await res.clone().arrayBuffer());
  if(/\.(css|m?js|json|svg|txt)$/.test(path)&&bytes.includes(13)){
    const text=new TextDecoder("utf-8",{ignoreBOM:true}).decode(bytes);
    bytes=new TextEncoder().encode(text.replaceAll("\r\n","\n"));
  }
  if(bytes.length!==pack.assets[path].bytes)return false;
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  const hex=Array.from(digest,b=>b.toString(16).padStart(2,"0")).join("");
  return hex===pack.assets[path].sha256;
}
async function download(task){
  const signal=task.controller.signal;
  const [pack,active]=await Promise.all([manifest(signal),recorded(pointer)]);
  signal.throwIfAborted();
  const keys=await contentKeys();
  task.stats=progress(pack,keys);
  if(active?.version===pack.version&&active.assets&&task.stats.files===pack.files.length){
    await store(pendingPointer,null);await prune(active,null);return;
  }
  await store(pendingPointer,pack);
  await prune(active,pack);
  const cache=await caches.open(contents);
  const oldCache=legacy(active)&&await caches.has(active.name)?await caches.open(active.name):null;
  let lastPercent=percent(task.stats);
  await broadcast({resumable:true,busy:true,stats:task.stats,percent:lastPercent});
  const queue=pack.files.filter(path=>!keys.has(keyFor(pack,path))).values();
  async function copy(){
    for(const path of queue){
      signal.throwIfAborted();
      const url=new URL(path,scope).href;
      let response;
      if(oldCache&&!path.endsWith(".html")){
        try{
          const previous=await oldCache.match(url);
          if(previous&&await verified(previous,path,pack))response=previous;
        }catch{/* Fetch a fresh copy if the legacy response is unreadable. */}
      }
      if(!response){
        response=await fetch(url,{cache:"reload",signal});
        if(!await verified(response,path,pack))throw Error("file");
      }
      signal.throwIfAborted();
      await cache.put(keyFor(pack,path),response);
      task.stats.files++;task.stats.bytes+=pack.assets[path].bytes;
      const current=percent(task.stats);
      if(current>=lastPercent+5){
        lastPercent=current;
        await broadcast({resumable:true,busy:true,stats:{...task.stats},percent:current});
      }
    }
  }
  const copies=await Promise.allSettled(Array.from({length:4},async()=>{
    try{await copy();}catch(error){task.controller.abort();throw error;}
  }));
  const failure=copies.find(r=>r.status==="rejected");
  if(failure)throw failure.reason;
  signal.throwIfAborted();
  if((await manifest(signal)).version!==pack.version)throw Error("changed");
  signal.throwIfAborted();
  // Only a complete release becomes visible to offline fetches.
  await store(pointer,pack);
  try{await store(pendingPointer,null);await prune(pack,null);}catch{/* Retry cleanup on the next update. */}
}
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("message",event=>{
  const command=event.data?.atlasOffline;
  if(!["status","install","pause","cancel","discard","remove"].includes(command))return;
  const port=event.ports[0];
  event.waitUntil((async()=>{
    let message="";
    try{
      if(command==="install"&&!job&&!maintaining){
        const task={controller:new AbortController(),stats:null,stop:null};
        job=task;
        try{
          await broadcast({resumable:true,busy:true,stats:null,percent:0});
          await download(task);message="saved";
        }catch(error){
          if(task.stop==="cancel"){await store(pendingPointer,null);await prune(await recorded(pointer),null);}
          message=task.stop==="pause"?"paused":task.stop==="cancel"?"discarded":error.message==="changed"?"changed":"interrupted";
        }finally{job=null;}
      }else if((command==="pause"||command==="cancel")&&job){
        job.stop=command;job.controller.abort();
      }else if((command==="discard"||command==="remove")&&!job&&!maintaining){
        maintaining=true;
        try{
          await store(pendingPointer,null);
          if(command==="remove")await store(pointer,null);
          await prune(await recorded(pointer),null);
          message=command==="remove"?"removed":"discarded";
        }finally{maintaining=false;}
      }
      const state=await status(message);
      port?.postMessage(state);
      if(command!=="status")await broadcast(state);
    }catch{port?.postMessage({resumable:true,reason:"storage",message:notices.storage});}
  })());
});
self.addEventListener("fetch",event=>{
  const req=event.request;
  if(req.method!=="GET"||!req.url.startsWith(scope))return;
  event.respondWith((async()=>{
    let network;
    try{network=await fetch(req);if(network.status<500)return network;}catch{}
    const pack=await recorded(pointer);
    if(pack){
      const url=new URL(req.url),path=url.pathname.slice(new URL(scope).pathname.length);
      const page=req.mode==="navigate"&&/^[a-z\d-]*(?:\.html)?$/i.test(path)
        ? !path?"index.html":path.endsWith(".html")?path:path+".html" : null;
      const file=page || (!url.search?path:null);
      let cached;
      if(pack.assets&&file&&Object.hasOwn(pack.assets,file))
        cached=await caches.match(keyFor(pack,file),{cacheName:contents});
      else if(legacy(pack))
        cached=await caches.match(page?new URL(page,scope).href:req,{cacheName:pack.name});
      if(cached&&page){
        const html=await cached.text(),headers=new Headers(cached.headers);
        headers.delete("Content-Encoding");headers.delete("Content-Length");
        return new Response(page==="index.html"?html.replace(/<html\b/i,"<html data-offline"):html,{headers});
      }
      if(cached)return cached;
    }
    return network||Response.error();
  })());
});
