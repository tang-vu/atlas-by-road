import assert from "node:assert/strict";
import { createPlanner, decodeStory, encodeStory } from "../dist/js/planner.js";

const stops = ["petra", "mount-fuji"];
const story = { title: "Đá & tuyết 🗻", notes: { petra: "<b>Nhìn lên</b>" } };
const payload = encodeStory(story);
assert.match(payload, /^1\.[A-Za-z0-9_-]+$/);
assert.deepEqual(decodeStory(payload, stops), story);
assert.deepEqual(decodeStory(payload, [...stops].reverse()), story);
assert.deepEqual(decodeStory(null, stops), { title: "", notes: {} });
assert.equal(encodeStory({ title: "", notes: {} }), "");
assert.equal(decodeStory(encodeStory({ title: "Ca\u0301t\u202e\nđá", notes: {} }), stops).title, "Cát đá");

const pack = data => "1." + Buffer.from(JSON.stringify(data)).toString("base64url");
for (const bad of [
  "", "2.YQ", "1.*", "1._w", "1." + "a".repeat(5400), pack(null), pack([]),
  pack({ title: "x".repeat(73), notes: {} }), pack({ title: "", notes: [] }),
  pack({ title: "", notes: { petra: "x".repeat(201) } }),
  pack({ title: "", notes: { unseen: "hidden" } }),
  pack({ title: "", notes: {}, done: ["petra"] }),
]) assert.throws(() => decodeStory(bad, stops));
assert.throws(() => encodeStory({ title: "", notes: { petra: "島".repeat(1500) } }), RangeError);

// Before stories existed the browser kept only an ordered stop list and progress.
const storage = new Map();
const key = "atlas-itinerary-v1";
storage.set(key, JSON.stringify({ stops, done: ["petra"] }));
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v),
} });
globalThis.window = { addEventListener() {} };
const planner = () => createPlanner({ places: stops.map(id => ({ id })), changed() {}, toast() {} });
const old = planner();
assert.equal(old.title(), "");
assert.equal(old.next().id, "mount-fuji");
old.complete("mount-fuji");
assert.deepEqual(JSON.parse(storage.get(key)).done, stops);

storage.set(key, JSON.stringify({ stops, done: ["petra"], ...story }));
const current = planner();
current.toggle("mount-fuji");
assert.equal(current.noteFor("petra"), "<b>Nhìn lên</b>");
assert.equal(current.title(), story.title);
current.toggle("petra");
current.toggle("mount-fuji");
assert.equal(current.noteFor("petra"), "");
assert.deepEqual(JSON.parse(storage.get(key)), { stops: ["mount-fuji"], done: [], title: "", notes: {} });
console.log("Verified portable stories, text limits, legacy progress, persistence and note ownership.");
