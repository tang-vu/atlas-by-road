import assert from "node:assert/strict";
import {createItineraryLibrary} from "../dist/js/itinerary-library.js";
import {normalizeItinerary} from "../dist/js/planner.js";
import {tripFile,readTripFile,reviewTrips,restoreTrips} from "../dist/js/itinerary-transfer.js";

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

const catalog=new Set([...legacy.stops,...fresh.stops]);
const normalize=plan=>normalizeItinerary(plan,catalog);
const device=(storage,session=new DeviceStorage())=>createItineraryLibrary({storage,session,normalize});
const transfer=library=>readTripFile(JSON.parse(JSON.stringify(tripFile(library))),catalog,normalize);
const allRows=rows=>new Set(rows.map(row=>row.id));
const source=device(new DeviceStorage());
source.save("original",legacy);
const pacific=source.create(finished).id;
source.setPair(pacific,fresh.stops.slice(1));
const rows=transfer(source);
const destStorage=new DeviceStorage(), dest=device(destStorage);
const newReview=reviewTrips(dest,rows);
assert.deepEqual(newReview.map(x=>x.kind),["new","new"]);
assert.equal(dest.entries().length,0);
assert.deepEqual(restoreTrips(dest,newReview,allRows(rows)),{saved:2,temporary:0});
assert.deepEqual(tripFile(device(destStorage)),tripFile(source));
assert.deepEqual(reviewTrips(dest,rows).map(x=>x.kind),["same","same"]);

const ownerStorage=new DeviceStorage(), owner=device(ownerStorage);
owner.save("original",{...legacy,title:"My Giza notebook",notes:{petra:"Local notes"}});
owner.save(pacific,{...fresh,done:["bora-bora"]});
owner.setPair(pacific,fresh.stops.slice(0,2));
const coexist=reviewTrips(owner,rows);
assert.deepEqual(coexist.map(x=>x.kind),["copy","merge"]);
assert.deepEqual(coexist[1].added,["mount-fuji"]);
assert.deepEqual(restoreTrips(owner,coexist,new Set([pacific])),{saved:1,temporary:0});
assert.equal(owner.entries().length,2);
assert.deepEqual(owner.get(pacific).done,["bora-bora","mount-fuji"]);
assert.deepEqual(owner.pair(pacific),fresh.stops.slice(0,2));
restoreTrips(owner,reviewTrips(owner,rows),allRows(rows));
assert.equal(owner.id,"original");
assert.equal(owner.current().notes.petra,"Local notes");
assert.equal(owner.entries().length,3);
assert.deepEqual(reviewTrips(owner,rows).map(x=>x.kind),["same","same"]);

const limitedStorage=new DeviceStorage(), limited=device(limitedStorage);
limitedStorage.denied=true;
assert.deepEqual(restoreTrips(limited,reviewTrips(limited,rows),allRows(rows)),{saved:0,temporary:2});
assert.equal(device(limitedStorage).entries().length,0);
limitedStorage.denied=false;
assert.deepEqual(restoreTrips(limited,reviewTrips(limited,rows),allRows(rows)),{saved:2,temporary:0});
assert.deepEqual(tripFile(device(limitedStorage)),tripFile(source));

// Two separately saved copies with identical stories keep independent progress.
const twin=source.create({...fresh,done:["grand-canyon"]}).id;
const twins=transfer(source), target=device(new DeviceStorage());
target.save(twin,{...fresh,done:["bora-bora"]});
restoreTrips(target,reviewTrips(target,twins),allRows(twins));
assert.deepEqual(target.get(twin).done,["bora-bora","grand-canyon"]);
assert.deepEqual(target.get(pacific).done,["mount-fuji"]);
assert.deepEqual(reviewTrips(target,twins).map(x=>x.kind),["same","same","same"]);

for(const change of [
  f=>{f.version=2}, f=>{f.format="atlas-by-road/passport"}, f=>{f.trips=[]},
  f=>{f.trips[1].id=f.trips[0].id}, f=>{f.trips[1].leg.reverse()},
  f=>{f.trips[1].stops.push("unknown")}, f=>{f.trips[1].done.push("petra")},
  f=>{f.trips[1].stops.push(f.trips[1].stops[0])}, f=>{f.trips[1].notes.petra="wrong trip"},
  f=>{f.trips[1].notes["mount-fuji"]="x".repeat(201)}, f=>{f.trips[1].title="X".repeat(73)},
  f=>{f.trips[1].notes=JSON.parse('{"__proto__":"no"}')}, f=>{f.trips[1].leg=null},
]) {
  const bad=tripFile(source);change(bad);
  assert.throws(()=>readTripFile(bad,catalog,normalize));
}
assert.equal(ownerStorage.getItem("atlas-road-v1"),null);
console.log("Device transfer verified across legacy collisions, repeated imports, selections, map legs, quota retries, independent copies and invalid files.");
