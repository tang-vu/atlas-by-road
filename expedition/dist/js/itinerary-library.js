// The original trip keeps its v18 key. A tab running the older release can
// continue that trip without ever writing a sibling itinerary.
const originalKey = "atlas-itinerary-v1";
const prefix = "atlas.itinerary.shelf.v1/";
const lastUsed = "atlas.itinerary.last.v1";
const tabChoice = "atlas.itinerary.tab.v1";
const focusPrefix = "atlas.itinerary.leg.v1/";
const original = "original";
export const validTripId = id => id === original || (typeof id === "string" && /^trip-[a-z0-9-]{1,70}$/.test(id));
const keyFor = id => id === original ? originalKey : prefix + id;
const empty = () => ({stops:[], done:[], title:"", notes:{}});
const newId=()=>"trip-"+(globalThis.crypto?.randomUUID?.() ??
  Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));

function readText(storage,key) {
  try { return storage?.getItem(key) ?? null; } catch { return null; }
}
function remember(storage,key,value) {
  try { storage.setItem(key,value); } catch { /* The open tab keeps its choice. */ }
}

export function createItineraryLibrary({storage,session,normalize}) {
  const temporary=new Map(), known=new Set([original]), views=new Map();
  function raw(id) {
    const disk=readText(storage,keyFor(id)), local=temporary.get(id);
    if(local && local.baseline===disk)return local.value;
    if(local?.value && local.value!==disk) {
      // Keep a session edit if another tab changes the same saved trip while this
      // tab is out of storage. Both versions are available in the library.
      const copy=newId();
      known.add(copy);temporary.set(copy,{baseline:null,value:local.value});
    }
    temporary.delete(id);
    return disk;
  }
  function write(id,value) {
    known.add(id);
    const key=keyFor(id), baseline=readText(storage,key);
    try {
      if(value===null)storage.removeItem(key);else storage.setItem(key,value);
      temporary.delete(id);
      return true;
    } catch {
      temporary.set(id,{baseline,value});
      return false;
    }
  }
  function get(id) {
    if(!validTripId(id))return null;
    try {
      const data=JSON.parse(raw(id));
      if(!data || !Array.isArray(data.stops))return null;
      const {stops,done,title,notes}=data;
      return normalize({stops,done,title,notes});
    } catch { return null; }
  }
  function entries() {
    try {
      for(let i=0;i<storage.length;i++){
        const key=storage.key(i);
        if(key?.startsWith(prefix) && validTripId(key.slice(prefix.length)))known.add(key.slice(prefix.length));
      }
    } catch { /* Known in-memory trips remain available. */ }
    const rows=[];
    for(const id of known){
      const plan=get(id);
      if(plan)rows.push({id,plan,durable:!temporary.has(id)});
      else if(id!==original && !temporary.has(id))known.delete(id);
    }
    return rows;
  }
  const usable=id=>validTripId(id) && (id===original || !!get(id));
  const previous=readText(session,tabChoice), shared=readText(storage,lastUsed);
  let active=usable(previous)?previous:usable(shared)?shared:entries()[0]?.id ?? original;
  // Pin this tab as soon as it opens, including when its first trip is the legacy one.
  remember(session,tabChoice,active);
  function select(id) {
    if(!usable(id))return false;
    active=id;
    remember(session,tabChoice,id);
    remember(storage,lastUsed,id);
    return true;
  }
  function current() {
    const plan=get(active);
    if(plan)return plan;
    if(active!==original)select(entries()[0]?.id ?? original);
    return get(active) ?? empty();
  }
  function create(plan) {
    const id=newId();
    const durable=write(id,JSON.stringify(plan));
    select(id);
    return {id,durable};
  }
  function remove(id,expected) {
    if(!expected || JSON.stringify(get(id))!==JSON.stringify(expected))return {removed:false};
    const previous=temporary.get(id);
    const durable=write(id,null);
    if(durable || readText(storage,keyFor(id))===null) {
      views.delete(id);
      try{session.removeItem(focusPrefix+id)}catch{}
      try{storage.removeItem(focusPrefix+id)}catch{}
      if(id===active || readText(storage,lastUsed)===id){
        const next=entries()[0]?.id ?? original;
        if(id===active)select(next);else remember(storage,lastUsed,next);
      }
      return {removed:true,durable};
    }
    // Keep a durable trip visible when its deletion was refused by the browser.
    if(previous)temporary.set(id,previous);else temporary.delete(id);
    return {removed:false,durable:false};
  }
  function pair(id) {
    const stops=get(id)?.stops ?? [];
    const adjacent=leg=>Array.isArray(leg) && leg.length===2 && stops.includes(leg[0]) && stops[stops.indexOf(leg[0])+1]===leg[1];
    const candidates=[views.get(id)];
    for(const source of [session,storage]) {
      try { candidates.push(JSON.parse(readText(source,focusPrefix+id))); } catch {}
    }
    try { candidates.push(JSON.parse(raw(id))?.restoredLeg); } catch {}
    return candidates.find(adjacent) ?? [];
  }
  function savePlan(id,plan,leg) {
    const index=leg?.length===2 ? plan.stops.indexOf(leg[0]) : -1;
    const data=index>=0 && plan.stops[index+1]===leg[1] ? {...plan,restoredLeg:leg} : plan;
    return write(id,JSON.stringify(data));
  }
  return {
    get,entries,create,select,current,remove,pair,
    get id(){return active},
    save(id,plan){return savePlan(id,plan,pair(id));},
    restore(id,plan,leg){
      id=id ?? newId();
      const durable=savePlan(id,plan,leg);
      return {id,durable};
    },
    setPair(id,value){
      views.set(id,value);
      const raw=JSON.stringify(value);
      remember(session,focusPrefix+id,raw);
      remember(storage,focusPrefix+id,raw);
    },
    acceptsEvent(key){return key===null || key===originalKey || key.startsWith(prefix)},
    deletedTrip(key){return key===originalKey?original:key?.startsWith(prefix)?key.slice(prefix.length):null}
  };
}
