import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {distanceKm} from '../dist/js/itinerary-geo.js';
import {landmarkTargets,nearestLandmarkPercent,sightText,vehicleMarker} from '../dist/js/landmarks.js';
import {routeGuide} from '../dist/js/route-guide.js';
import {surveyPosition} from '../dist/js/route-book.js';
import {routeFrame} from '../dist/js/maps.js';

const json=async path=>JSON.parse(await readFile(new URL('../dist/'+path,import.meta.url)));
const places=await json('data/places.json'),scenes=await json('assets/terrain/scenes.json');
const outside=[];
let count=0;
for(const place of places) {
  const scene=scenes[place.id],track=routeGuide(scene).track;
  const choices=landmarkTargets(scene,place,true);
  for(const target of choices) {
    count++;
    if(!target.inside)outside.push(place.id);
    if(target.way) {
      const data=await json(scene.buildings);
      const {ring}=data.parts.find(part=>part.way===target.way);
      const midpoint=axis=>(Math.min(...ring.map(p=>p[axis]))+Math.max(...ring.map(p=>p[axis])))/2;
      assert.ok(Math.abs(target.lon-midpoint(0))<1e-8 && Math.abs(target.lat-midpoint(1))<1e-8);
    }
    const selected=nearestLandmarkPercent(scene,target),observer=vehicleMarker(scene,{fraction:selected/100});
    const distances=Array.from({length:401},(_,i)=>{
      const point=surveyPosition(scene,track,i/400);
      return distanceKm([point.lat,point.lon],[target.lat,target.lon]);
    });
    assert.equal(distances[selected*4],Math.min(...distances));
    for(const [w,h] of [[303,164],[970,280]]) {
      const {mx,my,dx,dy}=routeFrame(scene,w,h,{...observer,landmark:target});
      for(const p of [observer,target]) {
        assert.ok(Math.abs(p.u-mx)<dx/2 && Math.abs(p.v-my)<dy/2);
      }
    }
    const line=sightText(scene,observer,target,false);
    if(distances[selected*4]<0.001)assert.equal(line,'Ngay tại tọa độ đánh dấu');
    else assert.ok(line.includes('đường chim bay'));
  }
}
assert.equal(count,48);
assert.deepEqual(outside,['ha-long-bay']);
const scene={size:[1000,1000],bounds:[-1,-1,1,1]};
const live=vehicleMarker(scene,{fraction:1,pose:{x:-250,z:0,heading:Math.PI*8}});
assert.deepEqual(live,{u:0.25,v:0.5,heading:Math.PI*8});
assert.match(sightText(scene,live,{lon:0,lat:0},true),/E 90° · to the right$/);
assert.match(sightText(scene,{...live,heading:-Math.PI*8+Math.PI/2},{lon:0,lat:0},true),/ahead$/);
assert.equal(sightText(scene,live,{lon:-0.5,lat:0},true),'At the map pin');
console.log(count+' landmark targets across '+places.length+' routes verified, including four sourced building centres.');
