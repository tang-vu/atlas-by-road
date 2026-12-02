import { validTripId } from "./itinerary-library.js";

const format = "atlas-by-road/itineraries";
export const maxTripFileBytes = 16 * 1024 * 1024;
const shape = (value, keys) => value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const distinct = values => Array.isArray(values) && new Set(values).size === values.length;

export function tripFile(library) {
  const trips = library.entries().map(({id, plan}) => ({ id, ...plan, leg: library.pair(id) }));
  return { format, version: 1, trips };
}

export function readTripFile(value, catalog, normalize) {
  if (!shape(value, ["format", "version", "trips"]) || value.format !== format ||
      value.version !== 1 || !Array.isArray(value.trips) || !value.trips.length) throw Error("format");
  const ids = new Set();
  return value.trips.map(row => {
    if (!shape(row, ["id","stops","title","notes","done","leg"]) || !validTripId(row.id) ||
        ids.has(row.id) || !distinct(row.stops) || row.stops.some(id => !catalog.has(id)) ||
        !distinct(row.done) || row.done.some(id => !row.stops.includes(id)) ||
        typeof row.title !== "string" || !row.notes || typeof row.notes !== "object" || Array.isArray(row.notes) ||
        !Array.isArray(row.leg)) throw Error("trip");
    ids.add(row.id);
    const {stops, done, leg} = row;
    const index = stops.indexOf(leg[0]);
    if (leg.length && (leg.length !== 2 || index < 0 || stops[index+1] !== leg[1])) throw Error("leg");
    const plan = normalize(row);
    if (row.title !== plan.title || Object.keys(row.notes).some(id =>
      !Object.hasOwn(plan.notes,id) || row.notes[id] !== plan.notes[id])) throw Error("story");
    return {id: row.id, plan: {...plan, stops, done}, leg};
  });
}

// Match each file row at most once. Reserve matching IDs first so a different
// device's original trip cannot take a second, independently tracked trip's place.
const storyKey = plan => JSON.stringify([plan.title, plan.stops.map(id => [id,plan.notes[id] ?? ""])]);
export function reviewTrips(library, incoming) {
  const local = library.entries(), byId = new Map(local.map(row => [row.id,row]));
  const matches = new Map(), available = new Map();
  for (const row of incoming) {
    const candidate = byId.get(row.id);
    if (candidate && storyKey(row.plan) === storyKey(candidate.plan)) matches.set(row.id,candidate);
  }
  for (const entry of local.slice().reverse()) {
    if (matches.has(entry.id)) continue;
    const key = storyKey(entry.plan);
    if (!available.has(key)) available.set(key,[]);
    available.get(key).push(entry);
  }
  return incoming.map(row => {
    const entry = matches.get(row.id) ?? available.get(storyKey(row.plan))?.pop();
    const added = row.plan.done.filter(id => !entry?.plan.done.includes(id));
    const localLeg = entry ? library.pair(entry.id) : [];
    const restoresLeg = !localLeg.length && row.leg.length === 2;
    const kind = !entry ? (byId.has(row.id) ? "copy" : "new") :
      added.length || restoresLeg || !entry.durable ? "merge" : "same";
    return { row, target: entry?.id ?? (byId.has(row.id) ? null : row.id), kind, added, restoresLeg,
      plan: entry ? {...entry.plan,done:[...entry.plan.done,...added]} : row.plan,
      leg: localLeg.length ? localLeg : row.leg };
  });
}

// Apply one complete trip per storage write. Interrupted and session-only
// imports can be retried with the same file without duplicating saved trips.
export function restoreTrips(library, review, selected) {
  const current = library.get(library.id);
  let first = null, saved = 0, temporary = 0;
  for (const item of review) {
    if (!selected.has(item.row.id) || item.kind === "same") continue;
    const result = library.restore(item.target,item.plan,item.leg);
    first ??= result.id;
    if (result.durable) saved++; else temporary++;
  }
  if (!current && first) library.select(first);
  return {saved,temporary};
}
