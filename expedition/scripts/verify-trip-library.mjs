import assert from "node:assert/strict";
import {createItineraryLibrary} from "../dist/js/itinerary-library.js";

class DeviceStorage {
  items=new Map();
  denied=false;
  get length(){return this.items.size}
  key(i){return [...this.items.keys()][i] ?? null}
  getItem(key){return this.items.get(key) ?? null}
  setItem(key,value){if(this.denied)throw Error("Quota");this.items.set(key,value)}
  removeItem(key){if(this.denied)throw Error("Read only");this.items.delete(key)}
}
const storage=new DeviceStorage();
const tabA=new DeviceStorage(), tabB=new DeviceStorage();
const shelf=session=>createItineraryLibrary({storage,session,normalize:structuredClone});
const legacy={stops:["pyramids","petra"],done:["pyramids"],title:"First trip",notes:{petra:"Look up"}};
const historic=JSON.stringify(legacy);
storage.setItem("atlas-itinerary-v1",historic);
const a=shelf(tabA), b=shelf(tabB);
assert.deepEqual(a.current(),legacy);
const fresh={stops:["mount-fuji","bora-bora","grand-canyon"],done:[],title:"Pacific",notes:{}};
const {id,durable}=a.create(fresh);
assert.ok(durable);
assert.equal(b.id,"original");
assert.equal(shelf(tabA).id,id);
assert.equal(shelf(tabB).id,"original");
assert.equal(shelf(new DeviceStorage()).id,id);
assert.equal(storage.getItem("atlas-itinerary-v1"),historic);
assert.equal(b.entries().length,2);
a.setPair(id,["bora-bora","grand-canyon"]);
assert.deepEqual(shelf(new DeviceStorage()).pair(id),["bora-bora","grand-canyon"]);

const finished={...fresh,done:["mount-fuji"]};
assert.equal(b.save(id,finished),true);
assert.equal(b.id,"original");
assert.equal(a.remove(id,fresh).removed,false);
assert.deepEqual(a.current(),finished);
storage.denied=true;
const draft={...finished,title:"My unsaved edit"};
assert.equal(a.save(id,draft),false);
assert.deepEqual(a.current(),draft);
assert.equal(a.entries().find(e=>e.id===id).durable,false);
assert.equal(a.remove(id,draft).removed,false);
assert.deepEqual(a.current(),draft);
storage.denied=false;
const fromB={...finished,title:"Second tab’s revision"};
b.save(id,fromB);
assert.deepEqual(a.current(),fromB);
const conflict=a.entries().find(e=>e.plan.title===draft.title);
assert.ok(conflict && !conflict.durable && conflict.id!==id);
assert.equal(a.remove(id,fromB).removed,true);
assert.deepEqual(b.get("original"),legacy);
assert.ok(!b.get(id));
assert.deepEqual(a.get(conflict.id),draft);
assert.equal(a.entries().length,2);
assert.equal(b.entries().length,1);

const restricted=createItineraryLibrary({storage:null,session:null,normalize:structuredClone});
const temporary=restricted.create(fresh);
assert.equal(temporary.durable,false);
assert.deepEqual(restricted.current(),fresh);
assert.equal(restricted.remove(temporary.id,fresh).removed,true);
assert.equal(restricted.entries().length,0);
console.log("Legacy trips, tab selections, map focus, progress, quota conflicts, stale deletions and session-only trips verified.");
