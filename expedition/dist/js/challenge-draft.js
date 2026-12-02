import {validPin} from './hunt-codec.js';

export const draftPrefix='atlas.photo-pin-draft.v1/';
const samePins=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((pin,i)=>
  validPin(pin)&&validPin(b[i])&&pin[0]===b[i][0]&&pin[1]===b[i][1]);

export function validDraft(value,run) {
  return !!value&&!!run&&Array.isArray(run.course)&&run.course.length===3&&Array.isArray(run.guesses)&&
    Array.isArray(value.course)&&value.course.length===3&&value.course.every((id,i)=>id===run.course[i])&&
    Number.isInteger(run.step)&&run.step>=0&&run.step<3&&run.step===run.guesses.length&&
    value.step===run.step&&(value.attempt??null)===(run.attempt??null)&&
    samePins(value.guesses,run.guesses)&&validPin(value.pin)&&Number.isSafeInteger(value.at)&&value.at>=0&&
    typeof value.edit==='string'&&/^[a-zA-Z0-9-]{1,64}$/.test(value.edit);
}

export function validDraftView(view) {
  return !!view&&Number.isFinite(view.zoom)&&view.zoom>=1&&view.zoom<=16&&
    Array.isArray(view.center)&&view.center.length===2&&view.center.every(Number.isFinite)&&
    view.center[0]>=0&&view.center[0]<=720&&view.center[1]>=-16&&view.center[1]<=344&&
    typeof view.followPin==='boolean';
}

export function createDraftStore(storage,gameKey) {
  const key=draftPrefix+gameKey;
  let temporary=null;
  function raw() {
    let disk=null;
    try{disk=storage?.getItem(key)??null;}catch{}
    if(temporary&&temporary.disk===disk)return temporary.value;
    temporary=null;return disk;
  }
  function read(run) {
    try{const record=JSON.parse(raw());return validDraft(record,run)?record:null;}catch{return null;}
  }
  function write(record) {
    let disk=null;
    const value=record===null?null:JSON.stringify(record);
    try{
      disk=storage.getItem(key);
      if(value===null)storage.removeItem(key);else storage.setItem(key,value);
      temporary=null;return true;
    }catch{temporary={disk,value};return false;}
  }
  function place(run,pin,view) {
    const record={course:run.course,guesses:run.guesses.map(p=>[...p]),step:run.step,attempt:run.attempt??null,
      pin:[...pin],at:Date.now(),edit:globalThis.crypto?.randomUUID?.()??Math.random().toString(36).slice(2)};
    if(validDraftView(view))record.view=view;
    if(run.atlasReference===true)record.atlasReference=true;
    if(Number.isInteger(run.resumeTarget))record.resumeTarget=run.resumeTarget;
    if(run.draw)record.draw=run.draw;
    if(run.against)record.against=run.against;
    write(record);return record;
  }
  // A delayed pan or a pagehide from an older tab must not resurrect its discarded pin.
  function updateView(run,expected,view) {
    if(!expected||!validDraftView(view))return;
    const current=read(run);
    if(current?.edit!==expected.edit||JSON.stringify(current.view)!==JSON.stringify(expected.view))return;
    if(JSON.stringify(current.view)===JSON.stringify(view))return;
    const record={...current,view};
    write(record);return record;
  }
  function clear(run,expected) {
    if(expected&&read(run)?.edit===expected.edit)write(null);
  }
  return {key,read,place,updateView,clear,isTemporary:()=>!!temporary};
}

// Keep the read/compare/write of a scored turn inside one same-origin critical section.
export async function withRoundLock(key,commit) {
  if(globalThis.navigator?.locks)return navigator.locks.request(key,async()=>commit());
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('atlas-challenge-locks-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('rounds');
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  try{
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('rounds','readwrite');
      tx.objectStore('rounds').get(key).onsuccess=()=>{try{commit();}catch(e){reject(e);tx.abort();}};
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close();}
}
