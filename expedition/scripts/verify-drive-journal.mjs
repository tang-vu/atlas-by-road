import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkpointPrefix, voyageCheckpointPrefix, createDriveJournal, gateSpacing, sceneSignature, tripCheckpoint } from '../dist/js/drive-journal.js';
import { routeMeters } from '../dist/js/maps.js';
const scenes=JSON.parse(await readFile(new URL('../dist/assets/terrain/scenes.json',import.meta.url)));
const records=new Map();
let full=false;
const storage={
  getItem:key=>records.get(key)??null,
  setItem(key,value){if(full)throw Error('Quota');records.set(key,value)},
  removeItem:key=>records.delete(key)
};
const journal=createDriveJournal(storage), other=createDriveJournal(storage);
const state={engine:'map',fraction:.25,travelled:220,elapsed:15,overview:true,gate:2,light:'golden'};
const scene=scenes.pyramids;
const key=checkpointPrefix+'pyramids';
const drive=journal.begin('pyramids',scene);
assert.equal(drive.save({...state,travelled:0}),undefined);
assert.equal(journal.read('pyramids',scene),null);
assert.equal(drive.save(state),true);
assert.deepEqual(other.read('pyramids',scene).state,state);
assert.equal(other.read('pyramids',scene).durable,true);
const resumed=other.begin('pyramids',scene);
const later={...state,fraction:.5,travelled:441,elapsed:40,gate:3};
assert.equal(resumed.save(later),true);
assert.equal(drive.save(state),null);
drive.finish();
assert.deepEqual(journal.read('pyramids',scene).state,later);
resumed.finish();
assert.equal(records.has(key),false);
assert.equal(resumed.save(later),null);

const pose={x:20,z:80,heading:-1,altitude:150,surface:'a12',camera:'mount',yaw:.6,pitch:.15,zoom:1.25};
const cockpit={engine:'3d',pose,gate:2,fraction:.25,travelled:220,elapsed:15};
const stationary=tripCheckpoint({...state,elapsed:17},cockpit,'golden','map');
assert.deepEqual(stationary,{...cockpit,overview:true,elapsed:17,light:'golden',preferredEngine:'map'});
const travelled=tripCheckpoint(later,stationary,'golden','map');
assert.equal(travelled.engine,'map');assert.equal(travelled.fraction,later.fraction);
assert.deepEqual(travelled.view,{camera:'mount',yaw:.6,pitch:.15,zoom:1.25});
assert.ok(!('pose' in travelled));
const roundTrip=tripCheckpoint({...cockpit,travelled:later.travelled,elapsed:later.elapsed+1},travelled,'golden','3d');
assert.equal(roundTrip.overview,true);assert.equal(roundTrip.preferredEngine,'3d');
assert.equal(roundTrip.fraction,later.fraction);assert.equal(roundTrip.gate,later.gate);
assert.deepEqual(roundTrip.view,travelled.view);
const flight={...later,engine:'3d',pose};
const plane=journal.begin('grand-canyon',scenes['grand-canyon']);
assert.equal(plane.save(flight),true);
assert.deepEqual(journal.read('grand-canyon',scenes['grand-canyon']).state,flight);
const car=journal.begin('pyramids',scene);
for(const invalid of [{fraction:-1},{fraction:2},{gate:1e5},{elapsed:-1},{light:'missing'},
  {engine:'3d',pose:{...pose,altitude:NaN}},{engine:'3d',pose:{...pose,x:scene.size[0]}}]){
  assert.equal(car.save({...later,...invalid}),undefined);
}
assert.equal(records.has(key),false);
full=true;
assert.equal(car.save(state),false);
assert.deepEqual(journal.read('pyramids',scene).state,state);
assert.equal(journal.read('pyramids',scene).durable,false);
assert.equal(other.read('pyramids',scene),null);
full=false;
assert.equal(car.save(later),true);
const changed={...scene,route:scene.route.slice(1)};
assert.notEqual(sceneSignature(changed),sceneSignature(scene));
assert.equal(journal.read('pyramids',changed),null);
records.set(key,'invalid JSON');
assert.equal(journal.read('pyramids',scene),null);
assert.equal(car.save(state),null);
for (const [id,s] of Object.entries(scenes)) {
  const w=journal.begin(id,s),gate=Math.ceil(routeMeters(s)/gateSpacing[s.vehicle]);
  assert.equal(w.save({...state,gate}),true);
  assert.equal(w.save({...state,gate:gate+1}),undefined);
}
const journeys=createDriveJournal(storage,voyageCheckpointPrefix);
const first='ice-and-water/pyramids', second='stone/pyramids';
const leg=journeys.begin(first,scene), rival=journeys.begin(first,scene);
const partial={...state,travelled:1.5,survey:{frontier:.001,meters:1.25,manual:.25},guided:false};
const otherLeg=journeys.begin(second,scene);
const freeBefore=journal.read('pyramids',scene);
for (const invalid of [{guided:null},{survey:null},{survey:{...partial.survey,meters:3}},
  {survey:{...partial.survey,frontier:1.1}},{survey:{...partial.survey,manual:NaN}},
  {survey:{...partial.survey,manual:1.3}},{travelled:0}]) {
  assert.equal(leg.save({...partial,...invalid}),undefined);
}
full=true;
assert.equal(leg.save(partial),false);
assert.equal(journeys.read(first,scene).durable,false);
full=false;
assert.equal(leg.save(partial),true);
assert.equal(rival.save({...partial,guided:true}),null);
assert.deepEqual(journeys.read(first,scene).state,partial);
assert.equal(otherLeg.save({...partial,guided:true}),true);
leg.finish();
assert.equal(journeys.read(first,scene),null);
assert.equal(leg.save(partial),null);
assert.equal(journeys.read(second,scene).state.guided,true);
assert.deepEqual(journal.read('pyramids',scene),freeBefore);
console.log('Verified 46 route geometries, isolated free drives and voyages, survey distance, steering, quota fallback and stale-tab completion.');
