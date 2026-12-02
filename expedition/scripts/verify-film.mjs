import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {decodeRival} from '../dist/js/hunt-codec.js';
import {filmPins,isFilmRace,raceKey} from '../dist/js/match-result.js';
import {distanceKm} from '../dist/js/itinerary-geo.js';
import {pointsFor} from '../dist/js/challenge-week.js';

const load = file=>readFile(new URL('../dist/'+file,import.meta.url),'utf8');
const ids=['pin','score','sella','ha-long','canyon','glaciers','postcard','circuit','today'];
function cues(vtt){
  const [header,...blocks]=vtt.trim().replace(/\r/g,'').split(/\n\n+/);
  assert.equal(header,'WEBVTT');
  return blocks.map(block=>{
    const lines=block.split('\n');
    const id=lines[0].includes(' --> ')?null:lines.shift();
    const [start,end]=lines.shift().split(' --> ');
    const seconds=t=>t.split(':').reduce((n,part)=>n*60+Number(part),0);
    assert.ok(seconds(start)<seconds(end) && lines.join('').trim());
    return {id,start:seconds(start),end:seconds(end)};
  });
}
const catalog=JSON.parse(await load('data/places.json'));
const saved=JSON.parse(await load('assets/daily-course-2026-12-02.json'));
const course=raceKey(null,saved.date,saved.stops);
const [en,vi]=await Promise.all(['demo-chapters.vtt','demo-chapters-vi.vtt'].map(async name=>cues(await load('assets/'+name))));
assert.deepEqual(en,vi);assert.deepEqual(en.map(c=>c.id),ids);
assert.equal(en[0].start,0);assert.equal(en.at(-1).end,107);
for(let i=1;i<en.length;i++)assert.equal(en[i].start,en[i-1].end);
const videoSubtitles=await Promise.all(['demo-en.vtt','demo-vi.vtt'].map(async name=>cues(await load('assets/'+name))));
for(const track of videoSubtitles){
  assert.equal(track[0].start,.15);assert.equal(track.at(-1).end,106.786);
  for(let i=1;i<track.length;i++)assert.ok(track[i].start>=track[i-1].end);
  for(const scene of en)assert.ok(track.some(c=>c.start>=scene.start&&c.start<scene.end));
}
for(const [page,lang] of [['entry.html','en'],['entry-vi.html','vi']]){
  const html=await load(page);
  const race=html.match(/id="film-race" href="([^"]+)"/)[1].replaceAll('&amp;','&');
  const params=new URL(race,'https://example.org/atlas/').searchParams;
  assert.equal(params.get('lang'),lang);assert.equal(params.get('date'),saved.date);
  assert.deepEqual(decodeRival(course,params.get('rival')),filmPins);
  assert.ok(isFilmRace(saved.date,filmPins));assert.ok(!isFilmRace('2026-12-03',filmPins));
}
const kilometres=filmPins.map((pin,i)=>{
  const p=catalog.find(p=>p.id===saved.stops[i]);
  return distanceKm(pin,[p.lat,p.lon]);
});
assert.deepEqual(kilometres.map(Math.round),[176,111,152]);
assert.deepEqual(kilometres.map(pointsFor),[896,933,910]);
console.log('Both film pages reproduce all three filmed round scores. Nine scenes align in both languages and have subtitle coverage.');
