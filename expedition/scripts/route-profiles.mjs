import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { surveyTrack } from "../dist/js/map-drive.js";

const root = new URL("../dist/", import.meta.url);
const output = new URL("data/route-profiles.json", root);
const intervals = 80;
const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--check")) {
  throw Error("Usage: node expedition/scripts/route-profiles.mjs [--check]");
}

const scenes = JSON.parse(await readFile(new URL("assets/terrain/scenes.json", root), "utf8"));
const places = JSON.parse(await readFile(new URL("data/places.json", root), "utf8"));
const ids = places.map(place => place.id).sort();
assert.deepEqual(ids, Object.keys(scenes).sort(), "Place catalog and terrain scenes differ");

function profileFor(scene, raster, id) {
  const [cols, rows] = scene.grid;
  const [width, depth] = scene.size;
  assert.ok(cols >= 2 && rows >= 2 && width > 0 && depth > 0, id + ": invalid terrain dimensions");
  assert.equal(raster.length, cols * rows * 2, id + ": wrong Int16 raster length");
  const track = surveyTrack(scene);
  assert.ok(Number.isFinite(track.total) && track.total > 0, id + ": invalid route length");
  const height = (col, row) => raster.readInt16LE(2 * (row * cols + col));
  const lerp = (a, b, f) => (1 - f) * a + f * b;

  return Array.from({ length: intervals + 1 }, (_, index) => {
    const { x, y } = track.at(track.total * (index / intervals));
    // surveyTrack starts at the NW corner. landscape.ground uses these same
    // edge-inclusive DEM vertices with its origin shifted to the scene centre.
    const u = Math.min(cols - 1, Math.max(0, (x / width) * (cols - 1)));
    const v = Math.min(rows - 1, Math.max(0, (y / depth) * (rows - 1)));
    const i = Math.min(cols - 2, Math.floor(u));
    const j = Math.min(rows - 2, Math.floor(v));
    const north = lerp(height(i, j), height(i + 1, j), u - i);
    const south = lerp(height(i, j + 1), height(i + 1, j + 1), u - i);
    return Math.round(lerp(north, south, v - j));
  });
}

const profiles = {};
for (const id of ids) {
  const scene = scenes[id];
  const raster = await readFile(new URL(scene.heightmap, root));
  profiles[id] = profileFor(scene, raster, id);
}
const canonical = JSON.stringify(profiles) + "\n";
if (args.includes("--check")) {
  const stored = await readFile(output, "utf8");
  if (stored.replaceAll("\r\n", "\n") !== canonical) {
    throw Error("Route profiles differ. Run the generator without --check to update them.");
  }
} else {
  await writeFile(output, canonical);
}
console.log(`${args.length ? "Checked" : "Generated"} ${ids.length} terrain profiles, ${intervals + 1} samples per route.`);
