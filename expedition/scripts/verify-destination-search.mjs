import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {atlasResultsUrl,foldName,indexDestinations,nearbyDestinations,readAtlasFilters,regionKeys,searchDestinations} from "../dist/js/destination-search.js";
import {compassDirection} from "../dist/js/itinerary-overview.js";

const json=async name=>JSON.parse(await readFile(new URL("../dist/data/"+name+".json",import.meta.url)));
const places=await json("places"), english=await json("challenge-en");
const ids=rows=>rows.map(p=>p.id).sort();
const byCountry=code=>ids(places.filter(p=>p.search.countries.includes(code)));
for(const catalog of [places,places.map(p=>({...p,...english[p.id]}))]){
  const index=indexDestinations(catalog);
  for(const p of places){
    for(const query of [p.name,english[p.id].name,p.id])assert.equal(searchDestinations(index,query)[0].id,p.id,query);
    for(const country of new Set([...p.country.split("/"),...english[p.id].country.split("/")]))
      assert.ok(searchDestinations(index,country).some(hit=>hit.id===p.id),country);
    assert.ok(searchDestinations(index,p.id,regionKeys[p.continent],p.search.vehicle).some(hit=>hit.id===p.id));
  }
  for (const [query,expected] of [
    ["Mỹ",byCountry("USA")],["US",byCountry("USA")],["Ý",byCountry("ITA")],["Italy",byCountry("ITA")],
    ["UK",byCountry("GBR")],["phu si",["mount-fuji"]],["japan fuji",["mount-fuji"]],
    ["fu",["mount-fuji"]],["USA flights",["grand-canyon","niagara"]],
    ["Great Wall China",["great-wall"]],["Chichen Itza",["chichen-itza"]],["Giant's Causeway",["giants-causeway"]],
    ["Mont Saint Michel",["mont-saint-michel"]],["Halong",["ha-long-bay"]],["máy bay Mỹ",["grand-canyon","niagara"]],
    ["Bắc Mỹ",ids(places.filter(p=>p.continent==="Bắc Mỹ"))],["???",[]],["nonexistent",[]]
  ])assert.deepEqual(ids(searchDestinations(index,query)),expected,query);
  assert.deepEqual(searchDestinations(index,"").map(p=>p.id),catalog.map(p=>p.id));
  assert.deepEqual(ids(searchDestinations(index,"USA","","car")),["delicate-arch"]);
  assert.deepEqual(ids(searchDestinations(index,"Fuji","europe")),[]);
  for(const origin of catalog){
    const legs=nearbyDestinations(origin,catalog);
    assert.equal(legs.length,catalog.length-1);
    assert.ok(legs.every((leg,i)=>leg.from===origin && leg.to!==origin && leg.km>0 && (!i||leg.km>=legs[i-1].km)));
  }
  const giza=catalog.find(p=>p.id==="pyramids");
  const egypt=nearbyDestinations(giza,catalog);
  assert.deepEqual(egypt.slice(0,3).map(leg=>[leg.to.id,Math.round(leg.km)]),[["petra",417],["meteora",1386],["plitvice",2143]]);
  assert.equal(compassDirection(egypt[0].bearing,true),"E");
  assert.equal(compassDirection(egypt[0].bearing,false),"Đông");
  const boats=nearbyDestinations(giza,searchDestinations(index,"","europe","boat"));
  assert.ok(boats.length>0 && boats.every(({to})=>to.search.vehicle==="boat"&&to.continent==="Châu Âu"));
}
const origin={id:"start",lat:0,lon:179};
const wrapped=nearbyDestinations(origin,[origin,{id:"east",lat:0,lon:-179},{id:"along",lat:0,lon:170}]);
assert.equal(wrapped[0].to.id,"east");assert.equal(Math.round(wrapped[0].km),222);
assert.equal(Math.round(wrapped[0].bearing),90);
assert.deepEqual(nearbyDestinations(origin,[]),[]);
assert.deepEqual(nearbyDestinations(origin,[{id:"b",lat:0,lon:180},{id:"a",lat:0,lon:178}]).map(x=>x.to.id),["a","b"]);
const base="https://example.org/game/?place=petra&view=123#passport";
const state={text:"Phú Sĩ & Nhật + Bản",region:"asia",vehicle:"plane"};
const shared=atlasResultsUrl(base,state,"en");
assert.deepEqual(readAtlasFilters(shared),state);
assert.equal(shared.pathname,"/game/");
assert.deepEqual([...shared.searchParams.keys()],["lang","q","region","vehicle"]);
assert.equal(shared.hash,"#atlas");
const nearby={...state,near:"pyramids"};
const nearLink=atlasResultsUrl(base,nearby,"vi");
assert.deepEqual(readAtlasFilters(nearLink),nearby);
assert.equal(nearLink.searchParams.has("place"),false);
assert.deepEqual([...atlasResultsUrl(base,{near:"ha-long-bay"},"en").searchParams.keys()],["lang","near"]);
for(const source of ["?near=pyramids&near=petra#atlas","?near=pyramids#passport","?near=bad%2Fid#atlas"])
  assert.equal(readAtlasFilters(new URL(source,base)).near,undefined);
for(const input of ["?q=a&q=b&vehicle=boat&vehicle=car#region","?region=constructor&vehicle=nope&q=a&q=b#atlas","?q=petra#library"])
  assert.deepEqual(readAtlasFilters(new URL(input,base)),{text:"",region:"",vehicle:""});
assert.equal(readAtlasFilters(new URL("?q="+"x".repeat(150)+"#atlas",base)).text.length,120);
assert.equal(foldName("  GIANT’S–Causeway  "),"giants causeway");
console.log("Verified bilingual search, nearest destinations from 46 origins, bearings, date-line distances, combined filters and shared links.");
