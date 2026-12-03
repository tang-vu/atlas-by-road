import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import {roadDeck} from "../dist/js/road-deck.js";
import { runInNewContext } from "node:vm";
import { surveyTrack } from "../dist/js/map-drive.js";
import { routeFrame,routeMeters } from "../dist/js/maps.js";
import {surveyMapPicks,surveyPosition,surveyParam,routeGpx} from "../dist/js/route-book.js";
import {gateSpacing,nextRouteGate,sceneSignature} from "../dist/js/drive-journal.js";
import {readRide,rideHref} from "../dist/js/route-waypoints.js";

const root = new URL("../dist/", import.meta.url);
const load = async (path) =>
  JSON.parse(await readFile(new URL(path, root), "utf8"));
const places = await load("data/places.json");
const scenes = await load("assets/terrain/scenes.json");
for(const scene of Object.values(scenes).filter(s=>s.vehicle==="car")){
  const points=surveyTrack(scene).points.map(p=>({x:p.x,z:p.y}));
  const deck=roadDeck(points,(x,z)=>x*.08+z*.04,4.25);
  const columns=deck.positions.length/(points.length*3);
  assert.equal(columns,10);
  assert.equal(deck.uv.length,points.length*columns*2);
  const bands=new Map();
  for(const [material,indices] of Object.entries(deck.faces)){
    for(let i=0;i<indices.length;i+=6){
      const [a,b,c,d,e,f]=indices.slice(i,i+6);
      assert.deepEqual([b,c,d,e,f],[a+columns,a+1,a+columns,a+columns+1,a+1]);
      const band=a%columns;
      assert.ok(band<columns-1 && !bands.has(a));
      if(material==="shoulder")assert.ok(band===0||band===8);
      if(material==="centreLine")assert.equal(band,4);
      if(material==="edgeLine")assert.ok(band===2||band===6);
      bands.set(a,material);
    }
  }
  assert.equal(bands.size,(points.length-1)*(columns-1));
}
const home="https://example.com/game/?trip=private#album";
const signature=sceneSignature(scenes.pyramids);
for(const percent of [0,50.25,99.75,100])for(const engine of ['map','3d'])for(const light of ['day','golden']){
  const ride={place:'pyramids',percent,signature,engine,light};
  for(const en of [true,false]){
    const url=rideHref(ride,en,home);
    assert.deepEqual(readRide(url.searchParams),ride);
    assert.equal(url.pathname,'/game/');assert.equal(url.hash,'');
    assert.equal(url.searchParams.get('lang'),en?'en':'vi');
    assert.equal(url.searchParams.has('trip'),false);
  }
}
const valid='place=pyramids&at=50.25&ride=1.'+signature+'.3d.golden';
for(const query of [valid+'&place=pyramids',valid+'&at=50',valid+'&ride=x',valid+'&view=x',valid+'&trip=x',
  valid.replace('50.25','100.25'),valid.replace('50.25','50.24'),valid.replace('3d','fast'),valid.replace('golden','night'),
  valid.replace('1.route','2.route'),valid.replace('place=pyramids','place='),valid.replace('at=50.25&','')])
  assert.equal(readRide(new URLSearchParams(query)),null,query);
const routes = await load("data/roadview.json");
const index = await load("data/roadview-index.json");
const pack = await load("data/offline-pack.json");
const cached = new Set(pack.files);
const voyages = await load("data/voyages.json");
const profiles = await load("data/route-profiles.json");
function screenPoint(scene,track,width,height,percent) {
  const p=surveyPosition(scene,track,percent/100),f=routeFrame(scene,width,height);
  return [width*(0.5+(p.u-f.mx)/f.dx),height*(0.5+(p.v-f.my)/f.dy)];
}
// These two passes travel in opposite directions and fall under one fingertip.
const bends=scenes['machu-picchu'],bendTrack=surveyTrack(bends);
const mobile=[230,144];
const first=screenPoint(bends,bendTrack,...mobile,40),later=screenPoint(bends,bendTrack,...mobile,65.5);
const halfway=first.map((n,i)=>(n+later[i])/2);
const pick=(xy,current)=>surveyMapPicks(bends,bendTrack,...mobile,...xy,current);
assert.equal(pick(first,65.5)[0],40);
assert.equal(pick(later,40)[0],65.5);
assert.ok(pick(halfway,40)[0]<45 && pick(halfway,65.5)[0]>60);
assert.ok(pick(halfway,40).length>=2);
assert.deepEqual(pick([-100,-100],40),[]);
const loop={bounds:[0,0,1,1],size:[1000,1000],route:[[0.2,0.2],[0.8,0.2],[0.8,0.8],[0.2,0.8],[0.2,0.2]]};
const loopTrack=surveyTrack(loop),joint=screenPoint(loop,loopTrack,...mobile,0);
assert.deepEqual(surveyMapPicks(loop,loopTrack,...mobile,...joint,100),[100,0]);
assert.deepEqual(surveyMapPicks(loop,loopTrack,...mobile,...joint,0),[0,100]);
for (const percent of [0,0.25,12.5,42.75,50,99.75,100])
  assert.equal(surveyParam(new URLSearchParams({at:percent})),percent);
for (const query of ['','at=','at=100.5','at=25.01','at=2&at=3','at=-0.25','at=1e1','at=09'])
  assert.equal(surveyParam(new URLSearchParams(query)),null);
const catalog = new Set(places.map(p => p.id));
assert.equal(new Set(voyages.map(v => v.id)).size, voyages.length);
assert.ok(voyages.length >= 3);
for (const voyage of voyages) {
  assert.ok(voyage.title && voyage.enTitle && voyage.description && voyage.enDescription);
  assert.equal(voyage.stops.length, 3);
  assert.equal(new Set(voyage.stops.map(s => s.place)).size, 3);
  for (const s of voyage.stops) {
    assert.ok(catalog.has(s.place) && s.enPlace && s.enCountry && s.sourceName);
    assert.ok(s.note.trim() && s.enNote.trim() && s.note.length <= 200 && s.enNote.length <= 200);
    assert.equal(new URL(s.source).protocol, "https:");
  }
}
for (const file of ["challenge.html", "hunt-studio.html", "hunt-studio.css", "js/hunt-studio.js", "js/hunt-codec.js", "js/challenge-week.js", "js/challenge-postcard.js", "trail-card.html", "data/voyages.json", "data/challenge-en.json",
  "data/continent-guide.json","js/passport-log.js","js/passport-page.js","js/passport-desk.js","js/route-book.js","js/route-profile.js","data/route-profiles.json",
  "js/voyage-postcard.js", "js/world-challenge.js", "assets/verify-course.mjs"]) assert.ok(cached.has(file),file);

// Sites serves clean URLs. Cached HTML fetched through its redirect must be
// reconstructed before it can satisfy an offline browser navigation.
const scope = "https://example.test/atlas/";
const listeners = new Map();
const offlineHTML = new Set(["index.html", "challenge.html", "hunt-studio.html", "trail-card.html"]);
const worker = {
  self: { registration: { scope }, addEventListener: (name, fn) => listeners.set(name, fn) },
  URL, Response, Headers,
  fetch: async () => { throw Error("Offline"); },
  caches: { match: async key => {
    if (key === scope + "offline-pack-state") return Response.json({ name: "atlas-road-offline/" + scope + "/pack-saved" });
    const path = typeof key === "string" && key.slice(scope.length);
    if (!offlineHTML.has(path)) return undefined;
    const page = new Response("<html><title>" + path + "</title></html>");
    Object.defineProperty(page, "redirected", {value: true});
    return page;
  } },
};
runInNewContext(await readFile(new URL("offline-sw.js",root),"utf8"), worker);
for (const [path,file] of [["?voyage=ice-and-water","index.html"], ["challenge?date=2026-12-02","challenge.html"],
  ["hunt-studio?lang=en","hunt-studio.html"],["hunt-studio.html?hunt=demo","hunt-studio.html"],
  ["challenge.html?lang=en","challenge.html"], ["trail-card?trip=petra","trail-card.html"], ["trail-card.html?trip=petra","trail-card.html"]]) {
  let result;
  listeners.get("fetch")({ request: {method:"GET",mode:"navigate",url:scope+path}, respondWith: response => { result = response; } });
  const page = await result;
  assert.equal(page.redirected,false,path);
  const html = await page.text();
  assert.ok(html.includes("<title>" + file + "</title>"),path);
  assert.equal(html.includes("<html data-offline"),file === "index.html",path);
}
for (const p of places) {
  const scene = scenes[p.id],
    trace = surveyTrack(scene);
  const row=profiles[p.id];
  assert.equal(row.length,81);
  for(const [w,h] of [[230,144],[510,215]])for(const percent of [0,25,50,75,100]){
    const position=screenPoint(scene,trace,w,h,percent);
    assert.equal(surveyMapPicks(scene,trace,w,h,...position,percent)[0],percent,p.id+' at '+percent);
  }
  const step=gateSpacing[scene.vehicle],finish=Math.ceil(trace.total/step);
  for(let quarter=0;quarter<=400;quarter++){
    const distance=trace.total*(quarter/400),gate=nextRouteGate(distance,trace.total,step);
    assert.ok(gate>=1 && gate<=finish,p.id);
    assert.ok((gate-1)*step<=distance+1e-7,p.id);
    assert.ok(gate*step>distance || (quarter===400 && gate===finish),p.id);
  }
  for (let i=0;i<=80;i++) {
    const mark=surveyPosition(scene,trace,i/80,row);
    assert.equal(mark.height,row[i]);
    assert.ok(mark.lat>=scene.bounds[1]-1e-6 && mark.lat<=scene.bounds[3]+1e-6);
    assert.ok(mark.lon>=scene.bounds[0]-1e-6 && mark.lon<=scene.bounds[2]+1e-6);
    if(i===0 || i===80) {
      const coord=i?scene.route.at(-1):scene.route[0];
      assert.ok(Math.abs(mark.lon-coord[0])+Math.abs(mark.lat-coord[1])<1e-7);
    }
  }
  const gpx=routeGpx(scene,p,surveyPosition(scene,trace,0.5,row),'en');
  assert.equal([...gpx.matchAll(/<trkpt /g)].length,scene.route.length);
  assert.equal(gpx.includes('OpenStreetMap contributors'),scene.vehicle==='car');
  assert.ok(!gpx.includes('<ele>'));
  assert.ok(Math.abs(trace.total - routeMeters(scene)) < 0.0001, p.id);
  for (const point of trace.points) {
    const at = trace.at(point.meters);
    assert.ok(Math.hypot(at.x - point.x, at.y - point.y) < 0.0001, p.id);
    assert.ok(Number.isFinite(at.heading));
  }
  assert.deepEqual(trace.at(-1), trace.at(0));
  assert.deepEqual(trace.at(Infinity), trace.at(trace.total));
  for (const path of [
    p.image,
    scene.texture,
    ...(scene.overviewTexture?[scene.overviewTexture]:[]),
    "assets/place-cards/" + p.id + ".webp",
  ]) {
    assert.ok(
      cached.has(path) && (await stat(new URL(path, root))).size > 0,
      path,
    );
  }
}
for (const [id, route] of Object.entries(routes)) {
  const { title, projection, distanceMeters, frames } = route;
  const original = frames[Math.floor(frames.length * 0.4)].image;
  const cover = 'assets/roadview/'+id+'/card.webp';
  assert.deepEqual(index[id], { title, projection, distanceMeters, cover });
  assert.ok(cached.has(cover));
  assert.ok((await stat(new URL(cover,root))).size < (await stat(new URL(original,root))).size);
}
console.log(
  "Verified geographic interpolation, metric distances and offline imagery for",
  places.length,
  "routes.",
);
