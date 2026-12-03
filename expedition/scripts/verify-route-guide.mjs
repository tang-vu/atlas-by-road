import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildGuide,cueDistance,cueLabel,routeCue,routeGuide,surveyTrack} from '../dist/js/route-guide.js';

const scene=route=>({bounds:[0,0,1000,1000],size:[1000,1000],vehicle:'car',route});
const make=points=>routeGuide(scene(points));
const straight=make([[0,0],[0,0],[0,60],[0,200]]);
assert.equal(straight.track.points.length,3);
assert.deepEqual(straight.turns,[]);
assert.deepEqual(routeCue(straight,50),{kind:'finish',metres:150});
assert.deepEqual(routeCue(straight,50,{yaw:Math.PI}),{kind:'back'});
assert.deepEqual(routeCue(straight,50,{offset:12,yaw:Math.PI}),{kind:'off',metres:12});
assert.equal(routeCue(straight,50,{offset:11,yaw:0}).kind,'finish');
assert.equal(routeCue(straight,300).metres,0);
const right=make([[0,0],[0,100],[100,100]]);
assert.equal(right.turns.length,1);
assert.equal(routeCue(right,70).side,'right');
assert.equal(routeCue(right,70).metres,30);
assert.ok(routeCue(right,102,{yaw:0}).here);
assert.equal(routeCue(right,108).kind,'finish');
assert.equal(cueLabel(routeCue(right,90),'car',true),'Sharp right');
assert.equal(cueLabel(routeCue(right,90),'boat',false),'Tuyến vòng phải');
const winding=make([[0,0],[0,100],[60,100],[60,200],[0,200]]);
assert.deepEqual(winding.turns.map(t=>t.side),['right','left','left']);
assert.deepEqual(winding.turns.map(t=>t.angle),[90,90,90]);
const reverse=make([[0,0],[0,100],[0,0]]);
assert.equal(reverse.turns[0].kind,'reverse');
const hairpin=[[0,0],[0,100]];
for(let i=1;i<=18;i++){
  const theta=Math.PI*i/18;
  hairpin.push([22*(1-Math.cos(theta)),100+22*Math.sin(theta)]);
}
hairpin.push([44,0]);
const arc=make(hairpin);
assert.equal(arc.turns.length,1);assert.equal(arc.turns[0].kind,'hairpin');
assert.equal(arc.turns[0].side,'right');assert.ok(arc.turns[0].end>arc.turns[0].start);
const wrapped=make([[5,0],[0,80],[5,160]]);
assert.deepEqual(wrapped.turns,[]);
assert.equal(cueDistance(1500,true),'1.5 km');
assert.equal(cueDistance(1500,false),'1,5 km');

const scenes=JSON.parse(await readFile(new URL('../dist/assets/terrain/scenes.json',import.meta.url)));
let total=0;
for(const [id,s] of Object.entries(scenes)){
  const guide=routeGuide(s);
  assert.equal(routeGuide(s),guide);
  assert.deepEqual(buildGuide(surveyTrack(s),s.vehicle).turns,guide.turns);
  for(let i=0;i<guide.turns.length;i++){
    const turn=guide.turns[i],prev=guide.turns[i-1];
    assert.ok(turn.start<=turn.end && turn.end<=turn.clear && turn.clear<=guide.track.total);
    assert.ok(!prev||prev.clear<turn.start);
    assert.ok(Number.isInteger(turn.approachPercent*4));
    const position=guide.track.total*turn.approachPercent/100,cue=routeCue(guide,position);
    assert.ok(position<turn.start,id+' approach must precede the selected bend');
    if(cue.index===i)assert.equal(cue.side,turn.side);
    else{
      assert.ok(prev && cue.index===i-1 && position<=prev.clear,id);
      assert.ok(position+guide.track.total/400>=turn.start,id+' should use the nearest available approach');
    }
    assert.ok(routeCue(guide,turn.start).here);
    assert.equal(routeCue(guide,guide.track.total).kind,'finish');
    total++;
  }
}
const sella=routeGuide(scenes['sella-pass']);
const firstHairpin=sella.turns.find(t=>t.kind==='hairpin');
assert.equal(firstHairpin.side,'left');assert.equal(firstHairpin.approachPercent,7);
assert.equal(routeCue(sella,sella.track.total*.07).kind,'hairpin');
console.log('Verified '+total+' selectable bends on 46 routes, curve grouping, route recovery, finish cues and shared approach positions.');
