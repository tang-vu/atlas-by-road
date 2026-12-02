import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { evaluateFieldScore, getDailyTour } from "../dist/js/tapeout.js";

const json = async (path) =>
  JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const places = await json("../dist/data/places.json");
const notes = await json("../dist/data/field-notes.json");
assert.deepEqual(Object.keys(notes).sort(), places.map((p) => p.id).sort());
for (const place of places) {
  const note = notes[place.id];
  assert.ok(note.question.trim() && note.explanation.trim(), place.id);
  assert.ok(
    note.options.length === 3 && new Set(note.options).size === 3,
    place.id,
  );
  assert.ok(
    note.options.every((answer) => typeof answer === "string" && answer.trim()),
    place.id,
  );
  assert.ok(
    Number.isInteger(note.answer) && note.answer >= 0 && note.answer < 3,
    place.id,
  );
  assert.equal(new URL(note.source).protocol, "https:", place.id);
}

// Exercise the same unavailable-RPC path as the browser without external requests.
globalThis.fetch = async () => {
  throw new Error("RPC offline during local verification");
};
for (let navigation = 0; navigation <= 60; navigation++) {
  for (let observation = 0; observation <= 40; observation++) {
    const result = await evaluateFieldScore(navigation, observation);
    assert.equal(result.mode, "snapshot");
    assert.equal(result.total, navigation + observation);
  }
}
await assert.rejects(evaluateFieldScore(61, 0), RangeError);
await assert.rejects(evaluateFieldScore(0, -1), RangeError);
const tour = await getDailyTour(places, "2026-12-02T00:00:00Z");
assert.equal(tour.proof.mode, "snapshot");
assert.equal(new Set(tour.stops.map((p) => p.continent)).size, 3);
console.log(
  `Verified ${places.length} field notes, 2,501 scores and a three-continent tour.`,
);
