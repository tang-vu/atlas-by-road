import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkpointPrefix, createDriveJournal, gateSpacing, sceneSignature } from '../dist/js/drive-journal.js';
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
console.log('46 routes verified for checkpoint validation, isolated writes, geometry changes, quota fallback and stale-tab completion.');
