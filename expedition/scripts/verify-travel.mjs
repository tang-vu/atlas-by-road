import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { surveyTrack } from "../dist/js/map-drive.js";
import { routeMeters } from "../dist/js/maps.js";

const root = new URL("../dist/", import.meta.url);
const load = async (path) =>
  JSON.parse(await readFile(new URL(path, root), "utf8"));
const places = await load("data/places.json");
const scenes = await load("assets/terrain/scenes.json");
const routes = await load("data/roadview.json");
const index = await load("data/roadview-index.json");
const pack = await load("data/offline-pack.json");
const cached = new Set(pack.files);
const voyages = await load("data/voyages.json");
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
for (const file of ["challenge.html", "trail-card.html", "data/voyages.json", "data/challenge-en.json",
  "js/voyage-postcard.js", "js/world-challenge.js", "assets/verify-course.mjs"]) assert.ok(cached.has(file),file);
for (const p of places) {
  const scene = scenes[p.id],
    trace = surveyTrack(scene);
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
  const cover = frames[Math.floor(frames.length * 0.4)].image;
  assert.deepEqual(index[id], { title, projection, distanceMeters, cover });
}
console.log(
  "Verified geographic interpolation, metric distances and offline imagery for",
  places.length,
  "routes.",
);
