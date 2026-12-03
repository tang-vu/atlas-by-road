import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {encodePhotoPack, decodePhotoPack} from '../dist/js/photo-pack.js';
import {legacyCard} from '../dist/js/camera-store.js';
import {capturePhotoView,readPhotoView,resolvePhotoView,photoViewUrl} from '../dist/js/photo-view.js';
import {arrivalDetails,photoCardUrl,readCardLink} from '../dist/js/photo-card.js';
import {encodeHunt,huntPlayUrl} from '../dist/js/hunt-codec.js';
import {surveyTrack} from '../dist/js/map-drive.js';

const places=JSON.parse(await readFile(new URL('../dist/data/places.json',import.meta.url)));
const ids=new Set(places.map(p=>p.id));
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGOs2PriFwMDAwMAExcDESQdXDgAAAAASUVORK5CYII=';
const undated={id:'ha-long-bay',date:'',image};
const dated={id:'pyramids',date:'2026-12-02T00:00:00.000Z',image};
const scenes=JSON.parse(await readFile(new URL('../dist/assets/terrain/scenes.json',import.meta.url)));
const scene=scenes.pyramids, track=surveyTrack(scene);
const frame={offset:[-4.321,1.2,-6.54],rotation:[0,0,0,1],pitch:.18,bank:-.24};
const camera={engine:'3d',fraction:.65,pose:{x:scene.size[0]*.1,z:-scene.size[1]*.18,altitude:125.7,
  heading:1.24,surface:'ab12',camera:'mount',yaw:.8,pitch:-.28,zoom:1.72}};
const code=capturePhotoView(dated.id,scene,camera,'golden',frame);
const resolved=resolvePhotoView(dated.id,code,scene,track);
assert.equal(resolved.marker.u,.6);assert.equal(resolved.marker.v,.32);
assert.equal(resolved.lat,scene.bounds[3]-.32*(scene.bounds[3]-scene.bounds[1]));
assert.equal(resolved.checkpoint.pose.camera,'mount');
assert.equal(resolved.checkpoint.pose.surface,'ab12');
assert.equal(resolved.checkpoint.travelled,0);
assert.deepEqual(resolved.view.frame,frame);
const link=photoViewUrl(dated.id,code,'vi','https://example.com/game/?rival=private#album');
assert.equal(link.pathname,'/game/');assert.equal(link.hash,'');
assert.deepEqual([...link.searchParams],[['place',dated.id],['view',code],['lang','vi']]);
const readCard=value=>readCardLink(value,ids,'en',link.href);
const pacific=JSON.parse(await readFile(new URL('../dist/data/pacific-hunt.json',import.meta.url)));
const huntCode=encodeHunt(pacific);
const huntInvitation=huntPlayUrl(huntCode,'vi','https://atlas-by-road-expeditions.tang-vu.chatgpt.site/');
assert.deepEqual(readCard(huntInvitation.href).hunt,pacific);
assert.equal(readCard(huntInvitation.href).url.href,huntPlayUrl(huntCode,'en',link.href).href);
for(const invalid of [huntInvitation.href+'&rival=abc',huntInvitation.href+'&hunt='+huntCode,huntInvitation.href+'#redirect',
  huntInvitation.href.replace('challenge.html','verify-course.html'),huntInvitation.href.replace('atlas-by-road-expeditions.tang-vu.chatgpt.site','other.example')])
  assert.equal(readCard(invalid),null);
const arrivalInput={place:dated,scene,distance:1274,seconds:125.9,en:true,base:link.href};
const departure={percent:72.25,engine:'3d',light:'golden',stamped:false};
const segment=arrivalDetails({...arrivalInput,departure});
assert.deepEqual(segment.lines,['Route segment','Travelled 1.27 km','Time 2:05']);
assert.deepEqual(readCard(segment.url.href).ride,{place:dated.id,percent:72.25,signature:resolved.view.signature,engine:'3d',light:'golden'});
assert.equal(segment.instruction,'Scan to drive from 72.25%');
const fromPhoto=arrivalDetails({...arrivalInput,departure:{...departure,view:code}});
assert.equal(readCard(fromPhoto.url.href).view,code);
assert.equal(fromPhoto.instruction,'Scan to open the starting viewpoint');
const whole=arrivalDetails({...arrivalInput,departure:{...departure,percent:0,resumed:true,stamped:true}});
assert.equal(readCard(whole.url.href).ride.percent,0);
assert.deepEqual(whole.lines,['Route stamp earned','Trip total 1.27 km','Total time 2:05']);
assert.equal(whole.instruction,'Scan to drive from the start');
const surveyZero=arrivalDetails({...arrivalInput,departure:{...departure,percent:0},en:false,distance:0.5,seconds:0.8});
assert.deepEqual(surveyZero.lines,['Đã đi một chặng','Đã đi 1 m','Thời gian 0:00']);
assert.equal(surveyZero.url.searchParams.get('lang'),'vi');
const invitation='https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?place=pyramids&at=50.25&lang=vi&ride=1.route1-15l83hx.3d.golden';
const invited=readCard(invitation);
assert.deepEqual(invited.ride,{place:'pyramids',percent:50.25,signature:'route1-15l83hx',engine:'3d',light:'golden'});
assert.equal(invited.url.origin,link.origin);assert.equal(invited.url.pathname,link.pathname);
assert.equal(invited.url.searchParams.get('lang'),'en');
for(const invalid of [invitation+'&view=',invitation+'&at=0',invitation+'&lang=vi',invitation+'&photo=1',
  invitation.replace('pyramids','unknown'),invitation.replace('3d','fly'),invitation.replace('https://atlas-by-road-expeditions.tang-vu.chatgpt.site','https://other.example')])
  assert.equal(readCard(invalid),null,invalid);
assert.equal(readCard(link.href).url.href,photoViewUrl(dated.id,code,'en',link.href).href);
const published=photoCardUrl(dated.id,code,'vi','https://atlas-by-road-expeditions.tang-vu.chatgpt.site/');
assert.equal(readCard(published.href).url.href,photoViewUrl(dated.id,code,'en',link.href).href);
assert.equal(readCard(published.href.replace('/?','/other/?')),null);
assert.equal(readCard(photoCardUrl(undated.id,null,'vi',link.href).href).view,null);
for(const invalid of [link.href.replace('example.com','another.example'),link.href.replace('/game/','/elsewhere/'),link.href+'#report=1',
  link.href+'&place=pyramids',link.href+'&tour=1',link.href+'&view=',link.href+'&lang=en',link.href.replace('lang=vi','lang=de'),
  link.href.replace('place=pyramids','place=ha-long-bay'),link.href.replace('place=pyramids','place=unknown'),link.href.replace('https://','https://player@')])
  assert.equal(readCard(invalid),null);
for(const value of [code+'.',code.replace('.650000.','.1000001.'),code.replace('.600000.','.NaN.'),code.replace('.mount.','.unknown.'),code.replace('.ab12.','.***.'),code+'a'.repeat(321)])
  assert.equal(readPhotoView(value,dated.id),null);
assert.equal(readPhotoView(code,'unknown'),null);
assert.equal(resolvePhotoView(dated.id,code,{...scene,heightmap:'updated.i16'},track),null);
for(const fraction of [0,.3425,1]){
  const mapCode=capturePhotoView(dated.id,scene,{engine:'map',fraction,overview:true},'day');
  const {view,checkpoint,marker}=resolvePhotoView(dated.id,mapCode,scene,track);
  assert.equal(view.fraction,fraction);assert.equal(checkpoint.overview,true);
  assert.equal(marker.u,track.at(track.total*fraction).x/scene.size[0]);
}
const mixed=[undated,{...dated,view:code}];
assert.deepEqual(decodePhotoPack(await encodePhotoPack(mixed,ids).arrayBuffer(),ids),mixed);
assert.throws(()=>encodePhotoPack([{...undated,view:code}],ids));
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
const fullViews=full.map(row=>({...row,view:code}));
assert.deepEqual(decodePhotoPack(await encodePhotoPack(fullViews,ids).arrayBuffer(),ids),fullViews);
assert.throws(()=>encodePhotoPack([...full,dated],ids));
assert.throws(()=>encodePhotoPack([],ids));
console.log('Camera originals, dates, catalog validation, integrity and album limits passed.');
