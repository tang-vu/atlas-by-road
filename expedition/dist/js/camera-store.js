const request = req => new Promise((resolve,reject)=>{
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});
const finished = tx => new Promise((resolve,reject)=>{
  tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||new Error('Photo write aborted'));
});
const types=/^data:image\/(?:jpeg|png);base64,/;
export function legacyCard(card,ids) {
  if (!card || !ids.has(card.id) || typeof card.image!=='string' || !types.test(card.image))return null;
  const date=typeof card.date==='string' && Number.isFinite(Date.parse(card.date)) ? new Date(card.date).toISOString() : '';
  return {id:card.id,date,image:card.image};
}

// This fingerprint locates candidates only. Compare the original bytes before
// deduplicating, including the rare case of two photos with the same timestamp.
function fingerprint(card) {
  let hash=2166136261;
  for(let i=0;i<card.image.length;i++) hash=Math.imul(hash^card.image.charCodeAt(i),16777619);
  return card.id+'/'+card.date+'/'+card.image.length+'-'+(hash>>>0).toString(36);
}
const meta=(key,card)=>({key,id:card.id,date:card.date,...(card.view?{view:card.view}:{})});
export function createCameraStore(onOtherTab=()=>{}) {
  let opening,channel;
  const temporary=new Map(), migrated=new WeakSet();
  try {channel=new BroadcastChannel('atlas-camera-v1');channel.onmessage=onOtherTab;} catch { /* Refresh on focus in this browser. */ }
  function database() {
    if(opening)return opening;
    opening=new Promise((resolve,reject)=>{
      const req=indexedDB.open('atlas-camera-v1',1);
      req.onupgradeneeded=()=>{req.result.createObjectStore('catalog',{keyPath:'key'});req.result.createObjectStore('images');};
      req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();opening=null};resolve(db)};
      req.onerror=()=>reject(req.error);
    }).catch(e=>{opening=null;throw e});
    return opening;
  }
  async function locate(card,images) {
    const base=fingerprint(card);
    for(let i=0;;i++){
      const key=i ? base+'.'+i : base;
      const value=await request(images.get(key));
      if(value===undefined || value===card.image)return {key,exists:value!==undefined};
    }
  }
  async function write(cards) {
    if(!cards.length)return [];
    const db=await database(),tx=db.transaction(['catalog','images'],'readwrite'),done=finished(tx);
    const images=tx.objectStore('images'),catalog=tx.objectStore('catalog'),result=[];
    try {
      for(const card of cards) {
        const {key,exists}=await locate(card,images);
        const enriched=exists && !!card.view && !(await request(catalog.get(key)))?.view;
        if(!exists) {
          images.put(card.image,key);
        }
        if(!exists || enriched) catalog.put(meta(key,card));
        result.push({key,added:!exists,enriched});
      }
      await done;
    } catch(e) {
      try{tx.abort()}catch{}
      await done.catch(()=>{});throw e;
    }
    for(const row of result)temporary.delete(row.key);
    if(result.some(r=>r.added||r.enriched))channel?.postMessage('photos');
    return result;
  }
  function keepInSession(card) {
    const base=fingerprint(card);
    for(let i=0;;i++){
      const key=i ? base+'.'+i : base, old=temporary.get(key);
      if(!old || old.image===card.image){if(!old?.view)temporary.set(key,card);return key}
    }
  }
  async function migrate(rows,ids) {
    const entries=[];
    for(const row of rows) {
      if(!row || typeof row!=='object' || migrated.has(row))continue;
      const card=legacyCard(row,ids);if(card)entries.push({row,card});
    }
    if(!entries.length)return;
    try{await write(entries.map(x=>x.card));for(const x of entries)migrated.add(x.row);}
    catch{for(const x of entries)keepInSession(x.card);}
  }
  async function list() {
    const entries=new Map();
    try{
      const db=await database();
      for(const row of await request(db.transaction('catalog').objectStore('catalog').getAll()))entries.set(row.key,row);
    }catch{ /* The session album still opens without IndexedDB. */ }
    for(const [key,card] of temporary)entries.set(key,meta(key,card));
    return [...entries.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.key.localeCompare(b.key));
  }
  async function imageFor(key) {
    if(temporary.has(key))return temporary.get(key).image;
    const db=await database();return request(db.transaction('images').objectStore('images').get(key));
  }
  async function importStatus(cards) {
    const db=await database(),tx=db.transaction(['catalog','images']);
    return Promise.all(cards.map(async card=>{
      const {key,exists}=await locate(card,tx.objectStore('images'));
      if(!exists)return 'new';
      if(card.view && !(await request(tx.objectStore('catalog').get(key)))?.view)return 'viewpoint';
      return 'saved';
    }));
  }
  return {migrate,list,imageFor,importStatus,write,
    async capture(card){try {await write([card]);return true;}catch{keepInSession(card);return false;}},
  };
}
