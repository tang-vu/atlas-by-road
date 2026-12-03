import assert from 'node:assert/strict';
import {pinDistanceText} from '../dist/js/itinerary-overview.js';
import {readFile} from 'node:fs/promises';
import {distanceKm, mergeDailyBest, pointsFor, readFriendTarget, restoreProgress, validPin} from '../dist/js/world-challenge.js';
import {getDailyTour,snapshotDailyStops} from '../dist/js/tapeout.js';
import {practiceComparison,practiceFromBests,practiceHref,readPractice} from '../dist/js/photo-practice.js';
import {countryRingPath} from '../dist/js/maps.js';
import {decodeHunt,decodeRival,encodeHunt,encodeRival,huntInLanguage,huntPlayUrl} from '../dist/js/hunt-codec.js';
import qrCode from '../dist/vendor/qrcode.mjs';
import {huntSeedUrl,readHuntSeed} from '../dist/js/trip-hunt.js';
import {monthDates,recentUtcDates,savedDailyBests,utcDay,weekResults} from '../dist/js/challenge-week.js';
import {lastFinish,resultTripUrl,samePins} from '../dist/js/challenge-finish.js';
import {decodeStory,encodeStory} from '../dist/js/itinerary-story.js';
import {arcPoints,splitWrappedArc} from '../dist/js/itinerary-geo.js';
import {comparisonFrame,mapFrame} from '../dist/js/challenge-map-view.js';
import {photoFrame} from '../dist/js/challenge-photo.js';
import {indexPlaces,searchPlaces} from '../dist/js/map-place-finder.js';
import {readMatch,matchUrl,rematchUrl,atlasHunt,atlasPins,raceKey} from '../dist/js/match-result.js';

const read = async path => JSON.parse(await readFile(new URL('../dist/' + path,import.meta.url),'utf8'));
for(const [km,en,label] of [[0,false,'0 m'],[.000123,true,'<1 m'],[.1242,false,'124 m'],[1,true,'1 km'],[1234.5,false,'1.235 km']])
  assert.equal(pinDistanceText(km,en),label);
const places = await read('data/places.json');
const names = await read('data/challenge-en.json');
{
  const record=(day,offsets)=>{
    const stops=snapshotDailyStops(places,day);
    return {day,course:stops.map(p=>p.id),pins:stops.map((p,i)=>[p.lat+offsets[i],p.lon])};
  };
  const older=record('2026-11-30',[3,2,70]), newer=record('2026-12-02',[0,8,11]);
  const future=record('2026-12-03',[40,30,20]),today=newer.day;
  const code=practiceFromBests([future,newer,older],places,today), rounds=readPractice(code,places);
  assert.deepEqual(rounds.map(r=>r.id),['table-mountain','mont-saint-michel','matterhorn']);
  assert.deepEqual(rounds.map(r=>r.day),[newer.day,newer.day,older.day]);
  assert.equal(practiceFromBests([older,newer,future],places,today),code);
  assert.equal(practiceFromBests([future],places,today),null);
  const link=new URL(practiceHref(code,'vi'),'https://atlas.example/');
  assert.equal(link.hash,'#'+code);
  assert.equal(link.search,'?mode=practice&lang=vi');
  const part=code.split('~')[1];
  for(const invalid of ['',code+'~',code.replace('p1','p2'),code.replace('2026-12-02','2026-02-31'),
    'p1~'+[part,part,part].join('~'),code.replace(part,part.replace(/\d+$/,'20015115'))])
    assert.equal(readPractice(invalid,places),null);
  assert.match(practiceComparison(rounds[0],0,true),/closer/);
  assert.match(practiceComparison(rounds[0],rounds[0].meters/1000,false),/cách đều/);
  assert.match(practiceComparison(rounds[0],20015,true),/farther/);
}
{
  const base='https://atlas.example/challenge.html?rival=unrelated#previous';
  const date='2026-12-02';
  const tour=await getDailyTour(places,date+'T00:00:00Z',{snapshotOnly:true});
  const ids=tour.stops.map(p=>p.id), guest=tour.stops.map(p=>[p.lat,p.lon]), host=[[0,0],[-2,179.99999],[2,-179.99999]];
  const first=matchUrl({date,ids,host,guest,en:true},base);
  assert.equal(first.search,'?lang=en');assert.equal(first.pathname,'/match.html');
  const match=readMatch(first.hash,places);
  assert.deepEqual(match.host,host);assert.equal(match.guestTotal,3000);
  assert.deepEqual(match.stops.map(p=>p.id),ids);
  assert.equal(match.hostTotal,match.rounds.reduce((sum,row)=>sum+row.host.points,0));
  const race=rematchUrl(match,true,base);
  assert.equal(race.hash,'');assert.equal(race.searchParams.get('date'),date);
  assert.deepEqual(decodeRival(raceKey(null,date,ids),race.searchParams.get('rival')),host);
  for(const hash of ['',first.hash+'&v=1',first.hash+'&score=3000',first.hash.replace(date,'2026-12-03'),
    first.hash.replace('v=1','v=2'),first.hash.replace('host=','broken='),first.hash.slice(0,-2)])
    assert.equal(readMatch(hash,places),null);
  const tied=readMatch(matchUrl({date,ids,host,guest:host},base).hash,places);
  assert.equal(tied.hostTotal,tied.guestTotal);
  const hunt=encodeHunt({title:'Một hành trình',stops:ids.map(id=>({id,clue:'Gợi ý tiếng Việt'}))});
  const custom=readMatch(matchUrl({hunt,ids,host,guest},base).hash,places);
  assert.equal(custom.hunt,hunt);assert.equal(custom.date,null);
  assert.equal(rematchUrl(custom,false,base).searchParams.get('hunt'),hunt);
  const demo=readMatch(matchUrl({demo:true,hunt:atlasHunt,host:atlasPins,guest,ids:[]},base).hash,places);
  assert.equal(demo.demo,true);assert.deepEqual(demo.host,atlasPins);
  assert.equal(rematchUrl(demo,true,base).searchParams.get('demo'),'waterlines');
  assert.equal(readMatch(matchUrl({demo:true,hunt:atlasHunt,host,guest,ids:[]},base).hash,places),null);
}
const descriptions=await read('data/photo-descriptions.json');
const gazetteer=await read('data/map-places.json');
assert.equal(Object.keys(gazetteer.regions).length,258);
assert.equal(new Set(gazetteer.places.map(row=>row.id)).size,7342);
for(const en of [true,false]){
  const index=indexPlaces(gazetteer,en);
  assert.equal(index.length,7600);
  assert.ok(index.every(item=>item.name && validPin(item.pin) && item.zoom>=1 && item.zoom<=16));
  assert.deepEqual(searchPlaces(index,' '),[]);
  assert.deepEqual(searchPlaces(index,'a_place_that_does_not_exist'),[]);
  const first=query=>searchPlaces(index,query)[0];
  for(const term of ['vn','VNM','Việt Nam','Vietnam'])assert.deepEqual(first(term).pin,first('Viet Nam').pin);
  for(const term of ['Hà Nội','hanoi','ha noi vietnam'])assert.deepEqual(first(term).pin,[21.0353,105.8481]);
  assert.deepEqual(first('Sài Gòn').pin,first('HCMC').pin);
  assert.deepEqual(first('FJ').pin,first('Fiji').pin);
  assert.deepEqual(first('Mỹ').pin,first('USA').pin);
  assert.deepEqual(first('MY').pin,first('Malaysia').pin);
  assert.ok(first('Suva').pin[1]>178 && first('Tuvalu').zoom===16);
  assert.equal(first('springfield illinois').area,'Illinois');
  assert.ok(searchPlaces(index,'Springfield').filter(i=>i.area).length>=5);
  const singapore=searchPlaces(index,'Singapore');
  assert.equal(singapore[0].kind,'region');
  assert.ok(singapore.some(item=>item.kind==='place'));
  assert.equal(first('Palmer Station').kind,'station');
}
assert.deepEqual(Object.keys(descriptions).sort(),places.map(p=>p.id).sort());
for(const lang of ['vi','en']){
  const published=new Set();
  for(const p of places){
    const description=descriptions[p.id][lang],place=lang==='vi'?p:names[p.id];
    assert.ok(typeof description==='string'&&description.trim().length>=25,p.id);
    for(const answer of [place.name,place.country,p.id])assert.ok(!description.toLowerCase().includes(answer.toLowerCase()),p.id+' · '+lang);
    published.add(description);
  }
  assert.equal(published.size,places.length);
}
for(const [w,h,iw,ih] of [[320,500,1280,463],[720,300,1280,1109],[320,480,1920,1347]]){
  const fit=photoFrame(w,h,iw,ih,1,[0,1]);
  assert.deepEqual(fit.center,[.5,.5]);
  assert.ok(fit.size[0]<=w+1e-6&&fit.size[1]<=h+1e-6);
  for(const zoom of [1.2,2,8])for(const requested of [[0,0],[1,1],[.6,.4]]){
    const f=photoFrame(w,h,iw,ih,zoom,requested);
    assert.ok(Math.abs(f.size[0]/f.size[1]-iw/ih)<1e-9);
    [w,h].forEach((span,i)=>{
      if(f.size[i]>span+1e-6){assert.ok(f.offset[i]<=1e-6);assert.ok(f.offset[i]+f.size[i]>=span-1e-6);}
      else assert.equal(f.center[i],.5);
    });
  }
}
for(const size of [{width:256,height:128}, {width:290,height:490}, {width:680,height:230}]) {
  assert.deepEqual(mapFrame(size,1).bounds,[0,-16,720,360]);
  for(const zoom of [1.25,2,5.38,8]){
    for(const focus of [[0,-16],[720,344],[365,165]]){
      const {bounds:[x,y,w,h],units,center}=mapFrame(size,zoom,focus);
      assert.ok(w<=720.000001 && y>=-16 && y+h<=344.000001);
      assert.ok(Math.abs(Math.max(w/size.width,h/size.height)-units)<1e-9);
      assert.deepEqual(center,[x+w/2,y+h/2]);
      assert.ok(Math.abs(center[0]-(focus[0]%720))<1e-9);
      if(focus[0]===0)assert.equal(y,-16);
      if(focus[0]===720)assert.ok(Math.abs(y+h-344)<1e-9);
    }
  }
  for(const points of [[[718,164],[2,164]],[[0,-16],[720,-16]],[[719,343],[718,332],[3,341]],[[180,295],[490,-10],[650,164]],[[0,164],[310,-16],[640,344]]]) {
    const fit=comparisonFrame(size,points), {bounds:[left,top,w,h]}=mapFrame(size,fit.zoom,fit.center);
    assert.ok(fit.zoom>=1&&fit.zoom<=16);
    for(const [x,y] of points) {
      assert.ok([x-720,x,x+720].some(v=>v>=left-1e-7&&v<=left+w+1e-7));
      assert.ok(y>=top-1e-7&&y<=top+h+1e-7);
    }
    if(points[0][0]===718){assert.equal(fit.zoom,16);assert.ok(Math.abs(left+w/2)<1e-8);}
  }
}
const hunt = {title:'Qua biển 🧭',stops:places.slice(0,3).map((p,i)=>({id:p.id,clue:i ? '' : 'Tìm đường giữa hai vách đá.'}))};
const code = encodeHunt(hunt);
assert.deepEqual(decodeHunt(code,places),hunt);
assert.equal(encodeHunt({...hunt,language:'en',otherTitle:'',stops:hunt.stops.map(s=>({...s,otherClue:''}))}),code);
const dual=JSON.parse(await readFile(new URL('../dist/data/pacific-hunt.json',import.meta.url)));
const dualCode=encodeHunt(dual);
assert.deepEqual(decodeHunt(dualCode,places),dual);
assert.equal(huntInLanguage(dual,'en').title,dual.otherTitle);
assert.deepEqual(huntInLanguage(dual,'vi').stops.map(s=>s.clue),dual.stops.map(s=>s.clue));
const partial={...dual,otherTitle:'',stops:dual.stops.map((s,i)=>({...s,otherClue:i?s.otherClue:''}))};
const copy=huntInLanguage(decodeHunt(encodeHunt(partial),places),'en');
assert.equal(copy.title,dual.title);assert.equal(copy.titleLanguage,'vi');
assert.equal(copy.stops[0].clue,dual.stops[0].clue);assert.equal(copy.stops[0].clueLanguage,'vi');
assert.equal(copy.stops[1].clue,dual.stops[1].otherClue);assert.equal(copy.stops[1].clueLanguage,'en');
for(const bad of [dualCode+'A',dualCode.slice(0,-5),encodeHunt({...dual,stops:dual.stops.map((s,i)=>i?s:{...s,id:'missing-place'})})])assert.equal(decodeHunt(bad,places),null);
for(const invalid of [{...dual,otherTitle:'x'.repeat(65)},{...dual,stops:dual.stops.map(s=>({...s,otherClue:'x\ny'}))}])
  assert.throws(()=>encodeHunt(invalid));
const longStops=[...places].sort((a,b)=>b.id.length-a.id.length).slice(0,3);
for(const unit of ['ế','界','"','🙂']){
  const fill=n=>unit.repeat(n/unit.length);
  const longest={language:'en',title:fill(64),otherTitle:fill(64),
    stops:longStops.map(p=>({id:p.id,clue:fill(96),otherClue:fill(96)}))};
  const packed=encodeHunt(longest);
  assert.deepEqual(decodeHunt(packed,places),longest);
  const link=huntPlayUrl(packed,'vi','https://atlas-by-road-expeditions.tang-vu.chatgpt.site/');
  const qr=qrCode(0,'M');qr.addData(link.href);qr.make();
  const pins=[[0,0],[1,1],[2,2]];
  const match=matchUrl({hunt:packed,ids:longStops.map(p=>p.id),host:pins,guest:pins,en:true},link.href);
  assert.equal(readMatch(match.hash,places).hunt,packed);
}
const host = 'https://example.com/atlas/index.html?trip=private&leg=3#personal';
const ids = hunt.stops.map(stop=>stop.id);
const play = huntPlayUrl(code,'en',host);
assert.equal(play.pathname,'/atlas/challenge.html');
assert.deepEqual([...play.searchParams],[['hunt',code],['lang','en']]);
assert.equal(play.hash,'');
for(let count=1;count<=3;count++){
  const picked=ids.slice(0,count);
  const draft=huntSeedUrl(picked,'',{},false,host);
  assert.equal(draft.pathname,'/atlas/hunt-studio.html');
  assert.deepEqual([...draft.searchParams],[['fromTrip',picked.join(',')],['lang','vi']]);
  assert.equal(draft.hash,'');
  assert.deepEqual(readHuntSeed(draft.searchParams,places).stops,picked.map(id=>({id,clue:''})));
}
const approved=huntSeedUrl(ids,'道'.repeat(64),{[ids[1]]:'界'.repeat(96),unselected:'private'},true,host);
const seed=readHuntSeed(approved.searchParams,places);
assert.equal(seed.title,'道'.repeat(64));
assert.deepEqual(seed.stops,ids.map((id,i)=>({id,clue:i===1?'界'.repeat(96):''})));
assert.deepEqual(decodeStory(approved.searchParams.get('seed'),ids).notes,{[ids[1]]:'界'.repeat(96)});
assert.notEqual(seed.identity,readHuntSeed(huntSeedUrl(ids,'Another hunt',{},true,host).searchParams,places).identity);
for(const query of ['', 'fromTrip=', 'fromTrip=unknown', 'fromTrip='+ids[0]+','+ids[0],
  'fromTrip='+ids.join(',')+','+places[3].id,'fromTrip='+ids[0]+'&fromTrip='+ids[1],
  'fromTrip='+ids[0]+'&seed=a&seed=b','fromTrip='+ids[0]+'&hunt='+code,
  'fromTrip='+ids[0]+'&seed='+encodeStory({title:'a'.repeat(65),notes:{}}),
  'fromTrip='+ids[0]+'&seed='+encodeStory({title:'',notes:{[ids[0]]:'x'.repeat(97)}})])
  assert.throws(()=>readHuntSeed(new URLSearchParams(query),places));
assert.deepEqual(decodeHunt(encodeHunt({...hunt,title:'道'.repeat(64),stops:hunt.stops.map(s=>({...s,clue:'道'.repeat(96)}))}),places)?.title,'道'.repeat(64));
for (const bad of [code+'=',code+'!',code+'A','',encodeHunt({...hunt,stops:[...hunt.stops.slice(0,2),{id:'unknown-place'}]})])
  assert.equal(decodeHunt(bad,places),null);
for (const bad of [{...hunt,title:' '},{...hunt,title:'A'.repeat(65)},{...hunt,stops:hunt.stops.slice(1)},
  {...hunt,stops:[hunt.stops[0],hunt.stops[1],hunt.stops[0]]},{...hunt,stops:hunt.stops.map(s=>({...s,clue:'a'.repeat(97)}))}])
  assert.throws(()=>encodeHunt(bad));
const racePins = [[-90,180],[90,-179.99999],[0,0]];
const race = encodeRival(code,racePins);
assert.equal(race.length,39);
assert.deepEqual(decodeRival(code,race),racePins);
for (const value of [race+'=',race.slice(1),'!',null]) assert.equal(decodeRival(code,value),null);
assert.equal(decodeRival(code+'2',race),null);
const corrupt = Buffer.from(race,'base64url');
corrupt.writeInt32BE(9000001,5);
assert.equal(decodeRival(code,corrupt.toString('base64url')),null);
assert.deepEqual(recentUtcDates('2027-01-02T23:59:59.999Z'),['2026-12-27','2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02']);
assert.equal(Object.keys(names).length,places.length);
for (const p of places) {
  for (const k of ['name','country','clue','fact']) assert.ok(names[p.id][k]?.trim(),p.id + ' ' + k);
  assert.ok(validPin([p.lat,p.lon]));
}
assert.equal(distanceKm([0,0],[0,0]),0);
assert.ok(Math.abs(distanceKm([0,0],[0,180])-20015.1144)<0.001);
assert.ok(Math.abs(distanceKm([60,179],[60,-179])-111.1908)<0.01);
assert.equal(pointsFor(0),1000);
assert.equal(pointsFor(1600),368);
assert.equal(pointsFor(20015),0);
assert.equal(validPin([NaN,0]),false);
assert.equal(validPin([0,-180.1]),false);
assert.throws(()=>distanceKm([90.1,0],[0,0]),RangeError);
const invite = query => readFriendTarget(new URLSearchParams(query));
for (const score of [0,1,1840,3000]) assert.equal(invite('date=2026-12-01&target='+score),score);
for (const value of ['','-1','1.0','1e3','00','3001','30000','NaN','12%20','2&target=3'])
  assert.equal(invite('date=2026-12-01&target='+value),null);
for (const query of ['target=100','date=2026-02-30&target=100','date=2026-12-01&date=2026-12-01&target=100'])
  assert.equal(invite(query),null);
// A country that straddles the dateline needs a piece at each map edge.
const fiji = countryRingPath([[2,190],[718,193],[715,191],[2,190]]);
assert.equal(fiji.split('M').length-1,2);
assert.ok(fiji.includes('L-2.0 193.0'));
assert.ok(fiji.includes('M722.0 190.0L718.0 193.0'));
// The Antarctic coast must close at the south pole, beyond the coastline.
assert.ok(countryRingPath([[0,330],[240,315],[480,310],[720,330],[0,330]]).endsWith('L720.0 344.0L0.0 344.0Z'));
assert.equal(countryRingPath([[200,80],[210,75],[200,80]]),'M200.0 80.0L210.0 75.0L200.0 80.0Z');
const fetchBefore = globalThis.fetch;
let requests = 0;
globalThis.fetch = () => { requests++; return Promise.reject(new Error('Offline test')); };
try {
  const local = await getDailyTour(places,'2026-12-01',{snapshotOnly:true});
  assert.equal(requests,0);
  assert.equal(local.proof.mode,'snapshot');
  const historic = await getDailyTour(places,'2026-12-01');
  assert.ok(requests > 0);
  const course = historic.stops.map(p => p.id);
  assert.deepEqual(local.stops.map(p=>p.id),course);
  assert.deepEqual(local.proof.rounds,historic.proof.rounds);
  assert.deepEqual(course,['lemaire-channel','pitons','salar-uyuni']);
  assert.deepEqual(historic.proof.rounds.map(r=>r.output),['0xca00','0x5801','0x4100']);
  assert.equal(historic.proof.mode,'snapshot');
  for (let d=1;d<=31;d++) {
    const tour = await getDailyTour(places,'2026-12-' + String(d).padStart(2,'0'));
    assert.equal(new Set(tour.stops.map(p=>p.continent)).size,3);
  }
  const best = historic.stops.map(p=>[p.lat,p.lon]);
  const session = {course,step:2,guesses:best,best};
  assert.deepEqual(restoreProgress(session,course),session);
  assert.deepEqual(restoreProgress({...session,step:1},course),{course,step:0,guesses:[],best});
  assert.deepEqual(restoreProgress({...session,course:[...course].reverse()},course),{course,step:0,guesses:[],best:null});
  const values = new Map();
  const storage = {
    get length() { return values.size; }, key:index=>[...values.keys()][index],
    setItem:(key,value)=>values.set(key,value), getItem:key=>values.get(key) ?? null,
    removeItem:key=>values.delete(key)
  };
  const score = pins => pins.reduce((sum,pin,i)=>sum + pointsFor(distanceKm(pin,best[i])),0);
  const prior = best.map(([lat,lon],i)=>[lat,i === 2 ? lon + 10 : lon]);
  const prefix = 'day.best.';
  assert.deepEqual(mergeDailyBest(storage,prefix,restoreProgress({...session,best:prior},course).best,score),prior);
  assert.deepEqual(mergeDailyBest(storage,prefix,best,score),best);
  assert.deepEqual(mergeDailyBest(storage,prefix,prior,score),best);
  assert.deepEqual(mergeDailyBest(storage,prefix,null,score),best);
  assert.deepEqual([...values.keys()],[prefix+'3000']);
  const savedBest=[...values.entries()];
  assert.deepEqual(mergeDailyBest(storage,prefix,prior,score,false),best);
  assert.deepEqual([...values.entries()],savedBest);
  const runs=lastFinish(storage,'day.race.a',course);
  const first=lastFinish(storage,'day.race.b',course);
  assert.equal(runs.read(),null);
  runs.remember(prior.slice(0,2)); assert.equal(runs.read(),null);
  runs.remember(prior); assert.deepEqual(runs.read(),prior); assert.equal(first.read(),null);
  runs.remember(best,true); assert.deepEqual(runs.read(),prior);
  assert.equal(lastFinish(storage,'day.race.a',[...course].reverse()).read(),null);
  const restricted=lastFinish({getItem:storage.getItem,setItem(){throw Error('quota')}},'day.race.a',course);
  restricted.remember(best); assert.deepEqual(restricted.read(),best); assert.deepEqual(runs.read(),prior);
  const sessionOnly=lastFinish(null,'day',course); sessionOnly.remember(prior);
  assert.deepEqual(sessionOnly.read(),prior);
  assert.ok(!samePins(prior,best)); assert.ok(samePins(best,structuredClone(best)));
  const trip=resultTripUrl(course,'  Atlas · 2026-12-01 ',true,'https://example.org/atlas/challenge.html?rival=private');
  assert.equal(trip.pathname,'/atlas/'); assert.deepEqual([...trip.searchParams.keys()],['trip','story','lang']);
  assert.deepEqual(trip.searchParams.get('trip').split(','),course);
  assert.deepEqual(decodeStory(trip.searchParams.get('story'),course),{title:'Atlas · 2026-12-01',notes:{}});
  for(const [from,to] of [[[65,175],[65,-171]],[[90,-180],[-90,180]],[[1,180],[3,-180]],[[0,45],[0,-135]],[[33,13],[33,13]]]) {
    const geo=arcPoints({lat:from[0],lon:from[1]},{lat:to[0],lon:to[1]});
    const segments=splitWrappedArc(geo.map(([lon,lat])=>[(lon+180)*2,(82-lat)*2]),720);
    for(const segment of segments) for(const [i,pt] of segment.entries()) {
      assert.ok(pt.every(Number.isFinite));
      if(i)assert.ok(Math.abs(pt[0]-segment[i-1][0])<=360);
    }
    if(from[0]===65) {assert.equal(segments.length,2);assert.ok(geo.some(p=>p[1]>65));}
  }
  const base = 'atlas.world-challenge.v1.2026-12-01';
  values.clear(); values.set(base,JSON.stringify(session));
  const sharedRank = base+'.best.'+course.join('.')+'.';
  values.set(sharedRank+'2999',JSON.stringify(best));
  values.set(sharedRank+'3000',JSON.stringify(best));
  values.set(base+'.race.invite',JSON.stringify(session));
  const scorePin = (pin,p) => pointsFor(distanceKm(pin,[p.lat,p.lon]));
  const week = await weekResults(places,storage,scorePin,'2026-12-02');
  assert.deepEqual(week.filter(day=>day.best!==null),[{day:'2026-12-01',best:3000}]);
  values.delete(base);
  values.delete(sharedRank+'3000');
  assert.equal((await weekResults(places,storage,scorePin,'2026-12-02')).filter(day=>day.best!==null).length,0);
  assert.equal(monthDates('2028-02').at(-1),'2028-02-29');
  assert.equal(monthDates('2100-02').length,28);
  assert.equal(monthDates('0001-01').length,31);
  assert.deepEqual(monthDates('2026-13'),[]);
  assert.equal(utcDay('2027-01-01T06:59:59+07:00'),'2026-12-31');
  assert.equal(utcDay('2027-01-01T07:00:00+07:00'),'2027-01-01');
  const earlier=await getDailyTour(places,'2026-10-31',{snapshotOnly:true});
  const earlierIds=earlier.stops.map(p=>p.id);
  const zero=earlier.stops.map(p=>[-p.lat,p.lon<0?p.lon+180:p.lon-180]);
  const earlyKey='atlas.world-challenge.v1.'+earlier.date;
  const partial={course:earlierIds,step:1,guesses:zero.slice(0,1),best:null};
  values.set(earlyKey,JSON.stringify(partial));
  values.set('atlas.photo-pin-draft.v1/'+earlyKey,JSON.stringify({pin:[0,0]}));
  values.set(earlyKey+'.race.unverified',JSON.stringify({...partial,best:zero}));
  values.set('atlas.world-challenge.v1.hunt.custom',JSON.stringify(session));
  values.set(base+'.best.'+course.join('.')+'.8','{');
  assert.deepEqual([...(await savedDailyBests(places,storage))],[]);
  values.set(earlyKey+'.best.'+earlierIds.join('.')+'.0',JSON.stringify(zero));
  values.set(base,JSON.stringify(session));
  const recordsBefore=[...values];
  assert.deepEqual([...(await savedDailyBests(places,storage))].sort(),[[earlier.date,0],['2026-12-01',3000]]);
  assert.deepEqual([...(await savedDailyBests(places,storage,[earlier.date]))],[[earlier.date,0]]);
  assert.deepEqual([...values],recordsBefore);
} finally {
  globalThis.fetch = fetchBefore;
}
console.log('Verified ' + places.length + ' translations, 31 daily courses, replay, scoring, invitations, UTC calendar boundaries, historical bests, isolated last finishes, route previews and wrapped guess arcs.');
