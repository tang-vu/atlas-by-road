import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createPassportLog,validateRecord,recordChanges,combineRecords} from '../dist/js/passport-log.js';
import {encodeHunt,encodeRival} from '../dist/js/hunt-codec.js';
import {createDraftStore,validDraft,validDraftView} from '../dist/js/challenge-draft.js';
import {getDailyTour,courseSource} from '../dist/js/tapeout.js';
import {atlasHunt,atlasPins,exampleMatch,filmPins,matchUrl,raceKey} from '../dist/js/match-result.js';
import {createMatchJournal,scorecardId} from '../dist/js/match-journal.js';
import {restoreProgress} from '../dist/js/world-challenge.js';
import {dailyBestRecords,importedDailyBest,passportImportKey} from '../dist/js/challenge-week.js';
const data=async name=>JSON.parse(await readFile(new URL('../dist/data/'+name+'.json',import.meta.url),'utf8'));
const [places,voyages,guide]=await Promise.all(['places','voyages','continent-guide'].map(data));
assert.equal(guide.length,7);
assert.equal(new Set(guide.map(g=>g.continent)).size,7);
for (const g of guide) {
  assert.equal(places.find(p=>p.id===g.starter)?.continent,g.continent);
  for(const field of ['nameEn','vi','en','sourceTitle'])assert.ok(g[field].trim());
  assert.equal(new URL(g.sourceUrl).protocol,'https:');
}
const db=new Map();
let full=false;
const storage={get length(){return db.size},key:i=>[...db.keys()][i],getItem:k=>db.get(k)??null,
  setItem(k,v){if(full)throw Error('Quota');db.set(k,v)},removeItem:k=>db.delete(k)};
const log=createPassportLog(storage);
const time='2026-12-02T00:00:00.000Z', giza={date:time,distance:882};
const empty=log.capture(places,voyages);
const ids=['pyramids','petra','mount-fuji'];
const gameKey='atlas.world-challenge.v1.2026-12-01';
const run={course:ids,step:0,guesses:[],resumeTarget:1500};
const view={zoom:8,center:[718,199.4],followPin:false};
const drafts=createDraftStore(storage,gameKey),second=createDraftStore(storage,gameKey);
const first=drafts.place(run,[-17.7,179],view);
assert.deepEqual(drafts.read(run),first);
assert.equal(validDraftView({...view,zoom:Infinity}),false);
assert.equal(validDraft(first,{...run,course:[...ids].reverse()}),false);
assert.equal(validDraft(first,{...run,attempt:'replay'}),false);
assert.equal(validDraft(first,{...run,guesses:[[1,2]]}),false);
assert.deepEqual(log.capture(places,voyages),empty);
assert.equal(log.unfinished(places,'en')[0].draft,true);
assert.equal(log.unfinished(places,'en')[0].url,'challenge.html?lang=en&date=2026-12-01&target=1500');
const replacement=second.place(run,[-17.4,-179],view);
drafts.clear(run,first);
assert.equal(drafts.updateView(run,first,{...view,zoom:4}),undefined);
assert.deepEqual(drafts.read(run),replacement);
full=true;
const temporary=drafts.place(run,[0,0],view);
assert.equal(drafts.isTemporary(),true);assert.deepEqual(drafts.read(run),temporary);
assert.deepEqual(second.read(run),replacement);
full=false;second.clear(run,replacement);
assert.equal(drafts.read(run),null);
assert.deepEqual(log.unfinished(places,'en'),[]);
db.set('atlas-road-v1',JSON.stringify({stamps:{pyramids:giza},tours:{'2026-12-02':true},photos:[{image:'local image'}]}));
db.set('atlas.world-challenge.v1.2026-12-02',JSON.stringify({course:ids,step:1,guesses:[[0,0]]}));
assert.equal(log.unfinished(places,'vi')[0].url,'challenge.html?lang=vi&date=2026-12-02');
const title='Đường vòng',hunt=encodeHunt({title,stops:ids.map(id=>({id}))});
const rival=encodeRival('hunt.'+hunt,[[0,0],[1,1],[2,2]]);
db.set('atlas.world-challenge.v1.hunt.'+hunt+'.race.'+rival,JSON.stringify({course:ids,step:0,guesses:[[25,49]],lastPlayed:Date.now()}));
const pending=log.unfinished(places,'en');
assert.equal(pending.length,2);
assert.equal(pending[0].title,title);
assert.equal(new URL(pending[0].url,'https://atlas.test').searchParams.get('rival'),rival);
{
  const recorded=JSON.parse(await readFile(new URL('../dist/assets/daily-course-2026-12-02.json',import.meta.url)));
  const draw=courseSource(recorded.proof), course=recorded.stops, day=recorded.date;
  const snapshot=courseSource((await getDailyTour(places,day,{snapshotOnly:true})).proof);
  const film=encodeRival(raceKey(null,day,course),filmPins);
  const key='atlas.world-challenge.v1.'+day+'.race.'+film, raceDrafts=createDraftStore(storage,key);
  const state={course,step:0,guesses:[],draw};
  assert.equal(restoreProgress(state,course).draw,draw);
  assert.equal(restoreProgress({...state,draw:'invalid'},course).draw,undefined);
  assert.equal(restoreProgress(state,[...course].reverse()).draw,undefined);
  const firstPin=raceDrafts.place(state,[0,0]);
  const filmEntry=()=>log.unfinished(places,'vi').find(e=>e.opponent==='film');
  const captured=entry=>new URL(entry.url,'https://atlas.test').searchParams.get('draw');
  assert.equal(captured(filmEntry()),draw);assert.equal(filmEntry().target,2739);
  db.set(key,JSON.stringify({...state,draw:snapshot}));assert.equal(captured(filmEntry()),draw);
  db.set(key,JSON.stringify({...state,guesses:[[0,0]],step:1,draw:snapshot}));
  assert.equal(captured(filmEntry()),snapshot);assert.equal(filmEntry().draft,false);
  db.set(key,JSON.stringify({...state,guesses:[[0,0]],step:1,draw:'invalid'}));assert.equal(captured(filmEntry()),null);
  const demoKey='atlas.world-challenge.v1.hunt.'+atlasHunt+'.race.'+encodeRival('hunt.'+atlasHunt,atlasPins);
  db.set(demoKey,JSON.stringify({course:['ha-long-bay','iguazu','lemaire-channel'],guesses:[[0,0]],step:0,atlasReference:true,draw}));
  const entries=log.unfinished(places,'en');
  assert.ok(entries.length>3);
  const demo=entries.find(e=>e.opponent==='atlas');
  assert.equal(captured(demo),null);assert.match(demo.url,/demo=waterlines/);
  assert.equal(entries.find(e=>e.title===title).opponent,'friend');
  raceDrafts.clear(state,firstPin);db.delete(key);db.delete(demoKey);
}
log.discover('petra');log.setWish('petra',true);log.stamp('pyramids',giza);
log.recordLookout(voyages[0].id,voyages[0].stops[0].place,time);
const original=log.capture(places,voyages);
assert.deepEqual(original.stamps,[{id:'pyramids',...giza}]);
assert.deepEqual(original.discoveries,['petra','pyramids']);
assert.deepEqual(original.wishlist,['petra']);
assert.deepEqual(original.dailyTours,['2026-12-02']);
assert.ok(!JSON.stringify(original).includes('local image'));
assert.ok(!JSON.stringify(original).includes(hunt));
assert.deepEqual(validateRecord(original,places,voyages),original);
for (const bad of [{...original,format:'other'},{...original,version:2},{...original,wishlist:['missing']},
  {...original,stamps:[{id:'pyramids',date:time,distance:-2}]},{...original,dailyTours:['2026-02-30']},
  {...original,lookouts:[{voyage:'typo',id:'petra',date:time}]}]) assert.throws(()=>validateRecord(bad,places,voyages));
const next=combineRecords(empty,{...empty,stamps:[{id:'pyramids',date:'2026-12-03T00:00:00.000Z',distance:1000}],wishlist:['iguazu'],discoveries:['iguazu']});
assert.deepEqual(log.preview(next,places,voyages),{stamps:1,lookouts:0,wishlist:1,discoveries:1,dailyTours:0});
await log.transfer(next,places,voyages);
const merged=log.capture(places,voyages);
assert.deepEqual(merged.stamps,next.stamps);
assert.equal(merged.wishlist.length,2);
await log.transfer(next,places,voyages);
assert.deepEqual(log.capture(places,voyages),merged);
log.setWish('iguazu',false);
await log.transfer(next,places,voyages);
assert.equal(log.wanted('iguazu'),false);
assert.equal(log.preview(next,places,voyages).wishlist,0);
const stable=log.capture(places,voyages);
full=true;
await assert.rejects(()=>log.transfer({...next,dailyTours:['2025-01-02']},places,voyages));
assert.deepEqual(log.capture(places,voyages),stable);
assert.equal(log.setWish('mount-fuji',true),false);
assert.ok(log.wanted('mount-fuji'));
assert.equal(recordChanges(empty,original).lookouts,1);
function device(){
  const entries=new Map();
  const disk={get length(){return entries.size;},key:i=>[...entries.keys()][i],getItem:key=>entries.get(key)??null,
    setItem(key,value){entries.set(key,value);},removeItem(key){entries.delete(key);}};
  return {entries,disk,log:createPassportLog(disk)};
}
const sender=device(),receiver=device();
const day='2026-11-20',otherDay='2024-02-29';
const a=await getDailyTour(places,day,{snapshotOnly:true}),b=await getDailyTour(places,otherDay,{snapshotOnly:true});
function scored(tour,perfect){
  const course=tour.stops.map(p=>p.id),pins=tour.stops.map(p=>perfect?[p.lat,p.lon]:[-p.lat,p.lon>0?p.lon-180:p.lon+180]);
  return {day:tour.date,course,pins,score:perfect?3000:0};
}
function setBest(which,row){
  which.disk.setItem('atlas.world-challenge.v1.'+row.day+'.best.'+row.course.join('.')+'.'+row.score,JSON.stringify(row.pins));
}
const high=scored(a,true),zero=scored(b,false),low=scored(a,false);
setBest(sender,high);setBest(sender,zero);
const sent=sender.log.exportFile(places,voyages);
assert.equal(sent.version,2);assert.deepEqual(sent.dailyBests,[zero,high]);
assert.deepEqual(validateRecord(sent,places,voyages).dailyBests,sent.dailyBests);
assert.equal(receiver.log.exportFile(places,voyages).version,1);
const activeKey='atlas.world-challenge.v1.'+day;
receiver.disk.setItem(activeKey,JSON.stringify({course:high.course,step:0,guesses:[],best:null}));
const draftKey=drafts.key;
receiver.disk.setItem(draftKey,'untouched draft');
setBest(receiver,low);
assert.deepEqual(receiver.log.preview(sent,places,voyages).dailyBests,{added:1,improved:1,kept:0});
const beforeImport=new Map(receiver.entries);
const oldSetter=receiver.disk.setItem;
receiver.disk.setItem=()=>{throw Error('Quota');};
await assert.rejects(()=>receiver.log.transfer(sent,places,voyages));assert.deepEqual(receiver.entries,beforeImport);
receiver.disk.setItem=oldSetter;
for(const badRows of [[{...high,score:2999}],[{...high,course:[...high.course].reverse()}],[{...high,pins:[[0,0]]}],
  [{...high,pins:[[95,0],...high.pins.slice(1)]}],[high,high],[{...high,day:'2025-02-29'}],[{...high,score:'3000'}]]){
  await assert.rejects(()=>receiver.log.transfer({...sent,dailyBests:badRows},places,voyages));
  assert.deepEqual(receiver.entries,beforeImport);
}
assert.deepEqual(await receiver.log.transfer(sent,places,voyages),{added:1,improved:1,kept:0});
assert.deepEqual([...receiver.entries].filter(([key])=>key!==passportImportKey),[...beforeImport]);
assert.deepEqual(importedDailyBest(receiver.disk,day,a.stops),high);
assert.deepEqual(receiver.log.exportFile(places,voyages).dailyBests,sent.dailyBests);
const afterImport=new Map(receiver.entries);
assert.deepEqual(await receiver.log.transfer(sent,places,voyages),{added:0,improved:0,kept:2});
assert.deepEqual(receiver.entries,afterImport);
await receiver.log.transfer({...empty,wishlist:['petra']},places,voyages);
assert.deepEqual(receiver.log.exportFile(places,voyages).dailyBests,sent.dailyBests);
// A local finish between preview and confirmation wins ties, including its original coordinates.
const late=device(), equal={...high,pins:high.pins.map(([lat,lon])=>[lat+.00001,lon])};
assert.equal(late.log.preview(sent,places,voyages).dailyBests.added,2);
setBest(late,equal);
assert.deepEqual(await late.log.transfer(sent,places,voyages),{added:1,improved:0,kept:1});
assert.deepEqual(dailyBestRecords(places,late.disk).get(day),equal);
assert.equal(importedDailyBest(late.disk,day,a.stops),null);
assert.deepEqual(late.log.exportFile(places,voyages).dailyBests,[zero,equal]);
const lowerFile={...sent,dailyBests:[low]};
assert.deepEqual(await late.log.transfer(lowerFile,places,voyages),{added:0,improved:0,kept:1});
assert.deepEqual(dailyBestRecords(places,late.disk).get(day),equal);
const receipt=JSON.parse(await readFile(new URL('../dist/assets/daily-course-2026-12-02.json',import.meta.url)));
const sampleGame={...exampleMatch,ids:receipt.stops,proof:receipt.proof};
const cardId=(game,sample=false)=>scorecardId(matchUrl(game,'https://atlas.test/'),sample);
const sample=cardId(sampleGame,true);
const race={...sampleGame,host:sampleGame.guest,guest:[[0,0],[1,1],[2,2]],reference:'b'};
const played=cardId(race);
const custom=cardId({hunt:atlasHunt,ids:[],host:atlasPins,guest:race.guest});
const cards=createMatchJournal(sender.disk);
cards.save(sample,'saved',10);cards.save(played,'played',20);cards.save(custom,'saved',30);
const portable=sender.log.exportFile(places,voyages);
assert.equal(portable.version,3);
assert.deepEqual(portable.dailyBests,sent.dailyBests);
const fresh=device(),book=createMatchJournal(fresh.disk);
const counts=(added=0,played=0,kept=0,hidden=0)=>({added,played,kept,hidden});
assert.deepEqual(fresh.log.preview(portable,places,voyages).scorecards,counts(3));
assert.equal(fresh.entries.size,0);
for(const edit of [
  row=>({...row,id:'https://other.test/'+row.id}),row=>({...row,at:-1}),row=>({...row,kind:'hidden'}),
  row=>({...row,id:cardId({...race,date:'2026-02-30'})}),row=>({...row,id:'a'+played.slice(1)}),
  row=>({...row,id:cardId({...sampleGame,proof:null},true)}),row=>({...row,id:cardId({...sampleGame,proof:a.proof},true)}),
  row=>({...row,id:sample,kind:'played'}),row=>({...row,id:played.replace('v=2','v=%32')}),
]){
  await assert.rejects(()=>fresh.log.transfer({...portable,scorecards:[edit(portable.scorecards[0])]},places,voyages),/scorecards/);
}
await assert.rejects(()=>fresh.log.transfer({...portable,scorecards:[portable.scorecards[0],portable.scorecards[0]]},places,voyages),/scorecards/);
assert.equal(fresh.entries.size,0);
const setter=fresh.disk.setItem;
fresh.disk.setItem=()=>{throw Error('Quota');};
await assert.rejects(()=>fresh.log.transfer(portable,places,voyages));assert.equal(fresh.entries.size,0);
fresh.disk.setItem=setter;
book.save(played,'saved',5);
assert.deepEqual((await fresh.log.transfer(portable,places,voyages)).scorecards,counts(2,1));
assert.deepEqual([...fresh.entries.keys()].length,2);
assert.deepEqual(fresh.log.exportFile(places,voyages),portable);
assert.deepEqual((await fresh.log.transfer(portable,places,voyages)).scorecards,counts(0,0,3));
book.remove(played);
assert.deepEqual((await fresh.log.transfer(portable,places,voyages)).scorecards,counts(0,0,2,1));
assert.ok(!fresh.log.exportFile(places,voyages).scorecards.some(row=>row.id===played));
book.save(played);assert.equal(book.stored(played),'played');
await fresh.log.transfer(empty,places,voyages);
assert.equal(book.list(places).length,3);
const viewer=device(),other=device();
createMatchJournal(viewer.disk).save(sample);
const spectator=viewer.log.exportFile(places,voyages);
assert.equal(spectator.version,3);assert.equal(spectator.dailyBests,undefined);
await other.log.transfer(spectator,places,voyages);
assert.deepEqual(other.log.exportFile(places,voyages),spectator);
assert.deepEqual(other.log.capture(places,voyages),empty);
assert.equal(dailyBestRecords(places,other.disk).size,0);
const trail='machu-picchu',marks=sender.log.waypoints,replica=device(),target=replica.log.waypoints;
assert.ok(marks.keep(trail,40));assert.ok(marks.keep(trail,65.25));
const originalMark=marks.find(trail,40);
assert.ok(marks.rename(originalMark,'  Khúc cua phía trên  '));
assert.equal(marks.rename(originalMark,'Stale tab'),null);
assert.ok(marks.keep(trail,40));assert.equal(marks.find(trail,40).savedAt,originalMark.savedAt);
assert.deepEqual(marks.list(places).map(r=>r.percent).sort(),[40,65.25]);
const journal=sender.log.exportFile(places,voyages);
assert.equal(journal.version,4);assert.equal(journal.waypoints.find(r=>r.percent===40).name,'Khúc cua phía trên');
assert.deepEqual(journal.scorecards,portable.scorecards);assert.deepEqual(journal.dailyBests,portable.dailyBests);
const before=new Map(replica.entries);
assert.deepEqual(replica.log.preview(journal,places,voyages).waypoints,{added:2,kept:0,hidden:0});
assert.deepEqual(replica.entries,before);
for(const invalid of [{percent:40.1},{percent:-0.25},{percent:100.25},{percent:'40'},{place:'missing'},{name:'x'.repeat(65)},{name:'a\nb'},{savedAt:-1}]){
  await assert.rejects(()=>replica.log.transfer({...journal,waypoints:[{...journal.waypoints[0],...invalid}]},places,voyages),/waypoints/);
  assert.deepEqual(replica.entries,before);
}
await assert.rejects(()=>replica.log.transfer({...journal,waypoints:[originalMark,originalMark]},places,voyages),/waypoints/);
const write=replica.disk.setItem;replica.disk.setItem=()=>{throw Error('Quota');};
await assert.rejects(()=>replica.log.transfer(journal,places,voyages));assert.deepEqual(replica.entries,before);
replica.disk.setItem=write;
assert.deepEqual((await replica.log.transfer(journal,places,voyages)).waypoints,{added:2,kept:0,hidden:0});
assert.equal(replica.entries.size,1);assert.deepEqual(replica.log.exportFile(places,voyages),journal);
target.rename(target.find(trail,40),'Local label');target.remove(trail,65.25);
assert.deepEqual((await replica.log.transfer(journal,places,voyages)).waypoints,{added:0,kept:1,hidden:1});
await replica.log.transfer(empty,places,voyages);assert.equal(target.find(trail,40).name,'Local label');
assert.equal(target.find(trail,65.25),null);assert.equal(replica.log.exportFile(places,voyages).waypoints.length,1);
assert.ok(target.keep(trail,65.25));assert.equal(target.find(trail,65.25).name,'');
const restricted=device();restricted.disk.setItem=()=>{throw Error('Quota');};
assert.equal(restricted.log.waypoints.keep(trail,0),false);assert.equal(restricted.log.exportFile(places,voyages).waypoints[0].percent,0);
assert.deepEqual(restricted.log.capture(places,voyages),empty);assert.equal(restricted.entries.size,0);
const crossTab=createPassportLog(replica.disk);replica.disk.setItem=()=>{throw Error('Quota');};
assert.equal(target.rename(target.find(trail,40),'Only this visit'),false);replica.disk.setItem=write;
crossTab.waypoints.rename(crossTab.waypoints.find(trail,40),'Another tab');
assert.equal(target.find(trail,40).name,'Another tab');
console.log('Passport verified for named route points, distinct passes, cross-tab edits, local removals, restricted storage, atomic transfer, legacy journals, daily bests and match scorecards.');
