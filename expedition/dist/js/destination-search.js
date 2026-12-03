import {routeLeg} from "./itinerary-geo.js";

export const regionKeys = {
  "Châu Á":"asia", "Châu Âu":"europe", "Châu Phi":"africa", "Bắc Mỹ":"north-america",
  "Nam Mỹ":"south-america", "Châu Đại Dương":"oceania", "Nam Cực":"antarctica"
};
const vehicles = {
  car:["car","drive","ô tô","xe hơi"], boat:["boat","sail","tàu thủy","ca nô"], plane:["plane","aircraft","flight","flights","máy bay"]
};
export function foldName(value) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replaceAll("đ","d")
    .replace(/['’]/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
}
const labels = items => [...new Set(items.filter(Boolean).map(foldName))];

export function indexDestinations(places, scenes={}) {
  return places.map(place => {
    const data = place.search || {};
    const names = labels([place.name, place.id, ...(data.names || [])]);
    const countries = labels([...(data.countries || []), ...place.country.split("/")]);
    const vehicle=data.vehicle || scenes[place.id]?.vehicle;
    const modes = labels(vehicles[vehicle] || []);
    const regions = labels([place.continent, regionKeys[place.continent]]);
    const fields = [...names, ...countries, ...modes];
    return {place,names,countries,modes,regions,vehicle,
      words:[...new Set(fields.flatMap(field=>field.split(" ")))],
      compact:[...names,...countries].map(field=>field.replaceAll(" ",""))};
  });
}

export function searchDestinations(index, text, region="", vehicle="") {
  const query = foldName(text), tokens = query.split(" ");
  const hits = [];
  const shortCountry = new Set(index.flatMap(row=>row.countries.filter(name=>name.length<=2)));
  for (const row of index) {
    if (region && regionKeys[row.place.continent] !== region) continue;
    if (vehicle && row.vehicle !== vehicle) continue;
    let score = 0;
    if (text.trim()) {
      if (!query) continue;
      if (shortCountry.has(query) && !row.countries.includes(query)) continue;
      if (row.names.includes(query)) score = 0;
      else if (row.countries.includes(query) || row.regions.includes(query) || row.modes.includes(query)) score = 1;
      else if (query.length >= 3 && row.compact.some(name=>name.startsWith(query.replaceAll(" ","")))) score = 2;
      else {
        // A continent such as Bắc Mỹ contributes its words only as a complete
        // phrase. Looking for Mỹ must not select every place in the Americas.
        const words = row.words.concat(row.regions.filter(label=>(" "+query+" ").includes(" "+label+" ")).flatMap(label=>label.split(" ")));
        if (!tokens.every(token=>words.some(word=>word===token || (!shortCountry.has(token) && word.startsWith(token))))) continue;
        score = 3;
      }
    }
    hits.push({place:row.place,score});
  }
  return hits.sort((a,b)=>a.score-b.score).map(hit=>hit.place);
}

const regionValues = new Set(Object.values(regionKeys));
const validId = id => typeof id==="string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && id.length<=80;
export function nearbyDestinations(origin,places) {
  return places.filter(p=>p.id!==origin.id).map(p=>routeLeg(origin,p))
    .sort((a,b)=>a.km-b.km || (a.to.id<b.to.id?-1:a.to.id>b.to.id?1:0));
}
export const queryLimit = 120;
export function readAtlasFilters(url) {
  const params = url.hash==="#atlas" ? url.searchParams : new URLSearchParams();
  const one = key => params.getAll(key).length===1 ? params.get(key) : "";
  const region = one("region"), vehicle = one("vehicle"), near=one("near");
  return {text:one("q").slice(0,queryLimit),region:regionValues.has(region)?region:"",
    vehicle:Object.hasOwn(vehicles,vehicle)?vehicle:"",...(validId(near)?{near}:{})};
}
export function atlasResultsUrl(base, {text="",region,vehicle,near}, language) {
  const url = new URL("./",base);
  if (language==="en" || language==="vi") url.searchParams.set("lang",language);
  const query = text.trim().slice(0,queryLimit);
  if (query) url.searchParams.set("q",query);
  if (regionValues.has(region)) url.searchParams.set("region",region);
  if (Object.hasOwn(vehicles,vehicle)) url.searchParams.set("vehicle",vehicle);
  if (validId(near)) url.searchParams.set("near",near);
  url.hash="atlas";
  return url;
}
