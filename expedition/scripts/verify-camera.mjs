import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {encodePhotoPack, decodePhotoPack} from '../dist/js/photo-pack.js';
import {legacyCard} from '../dist/js/camera-store.js';

const places=JSON.parse(await readFile(new URL('../dist/data/places.json',import.meta.url)));
const ids=new Set(places.map(p=>p.id));
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGOs2PriFwMDAwMAExcDESQdXDgAAAAASUVORK5CYII=';
const undated={id:'ha-long-bay',date:'',image};
const dated={id:'pyramids',date:'2026-12-02T00:00:00.000Z',image};
const old={...undated,date:'unknown',name:'An older local label'};
assert.deepEqual(legacyCard(old,ids),undated);
assert.equal(legacyCard({...old,id:'missing'},ids),null);
assert.equal(legacyCard({...old,image:null},ids),null);

const original=await encodePhotoPack([undated,dated],ids).arrayBuffer();
assert.deepEqual(decodePhotoPack(original,ids),[undated,dated]);
assert.throws(()=>decodePhotoPack(original,new Set(['pyramids'])));
const damaged=new Uint8Array(original.slice(0));
const at=Buffer.from(damaged).indexOf(Buffer.from('IHDR'));
assert.ok(at>0);
damaged[at+4]^=1;
assert.throws(()=>decodePhotoPack(damaged,ids));

const full=Array.from({length:32},(_,n)=>({...dated,date:new Date(Date.UTC(2026,0,1+n)).toISOString()}));
assert.deepEqual(decodePhotoPack(await encodePhotoPack(full,ids).arrayBuffer(),ids),full);
assert.throws(()=>encodePhotoPack([...full,dated],ids));
assert.throws(()=>encodePhotoPack([],ids));
console.log('Camera originals, dates, catalog validation, integrity and album limits passed.');
