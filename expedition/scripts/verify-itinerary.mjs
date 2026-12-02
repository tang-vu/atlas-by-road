import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {arcPoints,distanceKm,routeSummary,shorterOrder} from "../dist/js/itinerary-geo.js";
import {linkedLeg,setLinkedLeg} from "../dist/js/itinerary-overview.js";

const point=(lat,lon)=>({lat,lon});
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps, a+" vs "+b);
const quarter=Math.PI*6371.0088/2;
near(distanceKm([0,0],[90,0]),quarter);
near(distanceKm([0,179],[0,-179]),quarter/45);
assert.throws(()=>distanceKm([95,0],[0,0]));
for(const [from,to,heading] of [
  [point(0,0),point(0,90),90], [point(0,0),point(75,0),0],
  [point(-42,156),point(-42,156),null], [point(0,0),point(0,180),null],
  [point(0,179),point(0,-179),90], [point(80,-145),point(80,35),0]
]){
  const [leg]=routeSummary([from,to]).legs;
  if(heading===null)assert.equal(leg.bearing,null);
  else near((leg.bearing-heading+540)%360-180,0);
  const arc=arcPoints(from,to);
  assert.deepEqual(arc[0],[from.lon,from.lat]);
  assert.deepEqual(arc.at(-1),[to.lon,to.lat]);
  let km=0;
  for(let i=1;i<arc.length;i++){
    const d=distanceKm([...arc[i-1]].reverse(),[...arc[i]].reverse());
    assert.ok(d<224,"great-circle sample exceeds two degrees");
    km+=d;
  }
  near(km,leg.km,1e-4);
}
assert.deepEqual(routeSummary([]),{legs:[],km:0,longest:-1});
for(const value of [null,"0","01","-2","two","3","99","Infinity"])assert.equal(linkedLeg(value,3),0);
assert.equal(linkedLeg("2",3),1);
const link=new URL("https://atlas.test/?trip=a,b,c&story=test&lang=vi");
assert.equal(setLinkedLeg(link,1).searchParams.get("leg"),"2");
assert.equal(setLinkedLeg(link,0).search,"?trip=a,b,c&story=test&lang=vi".replaceAll(",","%2C"));
const catalog=JSON.parse(await readFile(new URL("../dist/data/places.json",import.meta.url)));
const byId=new Map(catalog.map(p=>[p.id,p]));
const trip=["ha-long-bay","grand-canyon","mount-fuji","pyramids","bora-bora","petra"].map(id=>byId.get(id));
const completed=["pyramids"];
const result=shorterOrder(trip,completed);
assert.ok(result.after<result.before);
for(const i of [0,3,5])assert.equal(result.places[i],trip[i]);
const movable=[1,2,4];
const lengths=[];
for(const a of movable)for(const b of movable)for(const c of movable){
  if(new Set([a,b,c]).size===3)lengths.push(routeSummary([trip[0],trip[a],trip[b],trip[3],trip[c],trip[5]]).km);
}
near(result.after,Math.min(...lengths));
assert.equal(shorterOrder(result.places,completed),null);
assert.equal(shorterOrder(trip,trip.map(p=>p.id)),null);
const anchors=catalog.filter((_,i)=>i%5===1).map(p=>p.id);
const large=shorterOrder(catalog,anchors);
assert.deepEqual(new Set(large.places.map(p=>p.id)),new Set(byId.keys()));
assert.ok(large.after<=large.before-1);
for(let i=0;i<catalog.length;i++)if(!i||i===catalog.length-1||anchors.includes(catalog[i].id))assert.equal(large.places[i],catalog[i]);
near(routeSummary(large.places).km,large.after);
console.log("Verified great-circle distances, headings, antipodes, Pacific crossings, fixed-stop optimality and a 46-stop suggestion.");
