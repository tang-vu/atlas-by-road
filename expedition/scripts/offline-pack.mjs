import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { destinationNames } from "./destination-names.mjs";

const root = new URL("../dist/", import.meta.url);
const read = (path) => readFile(new URL(path, root));
const json = async (path) => JSON.parse(await read(path));
const places = await json("data/places.json");
const scenes = await json("assets/terrain/scenes.json");
const photos = await json("data/roadview-index.json");
const catalog = destinationNames(structuredClone(places),await json("data/challenge-en.json"),scenes,(await json("data/map-places.json")).regions);
if (process.argv.includes("--check")) assert.deepEqual(places,catalog);
else if (JSON.stringify(places)!==JSON.stringify(catalog))
  await writeFile(new URL("data/places.json",root),JSON.stringify(catalog,null,2)+"\n");
const files = new Set([
  "index.html",
  "challenge.html",
  "duo.html",
  "challenge.css",
  "match.html",
  "match.css",
  "daily-history.html",
  "daily-history.css",
  "verify-course.html",
  "course-receipt.css",
  "hunt-studio.html",
  "hunt-studio.css",
  "hunt-invite.html",
  "hunt-invite.css",
  "trail-card.html",
  "style.css",
  "itinerary.css",
  "itinerary-shelf.css",
  "field-guide.html",
  "landforms-unit.html",
  "vendor/qrcode.mjs",
  "vendor/jsQR.js",
  "vendor/qrcode-LICENSE.txt",
  "vendor/jsQR-LICENSE.txt",
  "credits.html",
  "data-credits.html",
  "assets/mark.svg",
  "assets/verify-decision.mjs",
  "assets/verify-course.mjs",
  "assets/daily-course-2026-12-02.json",
  "assets/terrain/scenes.json",
  "data/places.json",
  "data/voyages.json",
  "data/pacific-hunt.json",
  "data/continent-guide.json",
  "data/route-profiles.json",
  "data/challenge-en.json",
  "data/photo-descriptions.json",
  "data/map-places.json",
  "data/field-notes.json",
  "data/panoramas.json",
  "data/roadview-index.json",
  "data/world.json",
  ...[
    "app",
    "departure-shell",
    "copy-link",
    "display-language",
    "explorer-language",
    "voyages",
    "voyage-postcard",
    "world-challenge",
    "match-result",
    "match-journal",
    "match-page",
    "match-source",
    "challenge-map-view",
    "challenge-markers",
    "duo-rounds",
    "duo-game",
    "map-place-finder",
    "challenge-photo",
    "challenge-draft",
    "challenge-draw",
    "photo-practice",
    "challenge-finish",
    "challenge-review",
    "course-receipt",
    "course-receipt-link",
    "receipt-race",
    "hunt-codec",
    "challenge-week",
    "daily-history",
    "hunt-studio",
    "trip-hunt",
    "hunt-invite",
    "hunt-invitation-art",
    "challenge-postcard",
    "engine-audio",
    "field",
    "field-ledger",
    "field-pilot",
    "field-qr",
    "field-decision",
    "icons",
    "maps",
    "map-drive",
    "drive-journal",
    "drive-controls",
    "destination-search",
    "catalog-map",
    "offline",
    "planner",
    "itinerary-story",
    "itinerary-geo",
    "itinerary-map",
    "itinerary-overview",
    "itinerary-library",
    "itinerary-shelf-view",
    "itinerary-transfer",
    "itinerary-transfer-view",
    "passport-log",
    "passport-desk",
    "camera-store",
    "photo-view",
    "photo-view-panel",
    "photo-card",
    "camera-album",
    "album-sheet",
    "photo-pack",
    "passport-page",
    "route-book",
    "route-guide",
    "landmarks",
    "ride-invite",
    "route-waypoints",
    "route-profile",
    "tapeout",
    "tapeout-circuit",
  ].map((f) => "js/" + f + ".js"),
  ...["dm", "barlow", "plex"].map((f) => "assets/fonts/" + f + ".woff2"),
  ...["boat", "car", "plane"].map((f) => "assets/fleet/ingame-" + f + ".webp"),
  ...["ha-long-bay-800","ha-long-bay-1200","sella-pass-800","grand-canyon-800"].map(f=>"assets/hero/"+f+".webp"),
  ...Object.values(photos).map((p) => p.cover),
]);
for (const p of places) {
  files.add(p.image);
  files.add("assets/place-cards/" + p.id + ".webp");
  files.add(scenes[p.id].texture);
  if(scenes[p.id].overviewTexture)files.add(scenes[p.id].overviewTexture);
}
const hash = createHash("sha256");
const assets = {};
let bytes = 0;
for (const file of files) {
  const raw = await read(file);
  // Make pack identity reproducible in LF and CRLF checkouts.
  const data = /\.(html|css|m?js|json|svg|txt)$/.test(file)
    ? Buffer.from(raw.toString().replaceAll("\r\n", "\n"))
    : raw;
  bytes += data.length;
  assets[file] = { bytes:data.length, sha256:createHash("sha256").update(data).digest("hex") };
  hash
    .update(file + "\0")
    .update(data)
    .update("\0");
}
const manifest = {
  version: hash.digest("hex").slice(0, 16),
  bytes,
  files: [...files],
  assets,
};
if (process.argv.includes("--check"))
  assert.deepEqual(await json("data/offline-pack.json"), manifest);
else
  await writeFile(
    new URL("data/offline-pack.json", root),
    JSON.stringify(manifest) + "\n",
  );
console.log(
  "Offline atlas:",
  places.length,
  "routes,",
  files.size,
  "files,",
  bytes,
  "bytes",
);
