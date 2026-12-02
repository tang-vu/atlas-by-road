import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { evaluateClassDecision, evaluateFieldScore, getDailyTour, validTourDate, tourReceipt } from "../dist/js/tapeout.js";
import { parseDecision, decisionFragment } from "../dist/js/field-decision.js";
import { pilotEvidence } from "../dist/js/field-pilot.js";
import {
  groupPrefix,
  pairedAnswers,
  parseAssignment,
  parseReport,
  reportPrefix,
  reviewReports,
  saveReports,
  surveyTarget,
  summarizeReports,
} from "../dist/js/field-ledger.js";

const json = async (path) =>
  JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const places = await json("../dist/data/places.json");
const notes = await json("../dist/data/field-notes.json");
const scenes = await json("../dist/assets/terrain/scenes.json");
const catalog = new Map(places.map((p) => [p.id, p]));
const parse = (raw) => parseReport(raw, catalog, scenes);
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
for (let correct = 0; correct < 16; correct++) {
  for (let target = 1; target <= 15; target++) {
    const proof = await evaluateClassDecision(correct, 100, target);
    assert.equal(proof.reached, correct >= target);
    assert.equal(proof.rounds[0].output, correct < target ? "0x01" : correct === target ? "0x02" : "0x04");
  }
}
for (const [correct, attempts, percent] of [[3,8,75],[16,30,50],[255,1024,25],[256,1024,25],[1000,1001,100],[0,1,1]]) {
  const proof = await evaluateClassDecision(correct, attempts, percent);
  assert.equal(proof.required, Math.ceil(attempts * percent / 100));
  assert.equal(proof.reached, correct >= proof.required);
  assert.equal(proof.mode, "snapshot");
}
await assert.rejects(evaluateClassDecision(2,1,75), RangeError);
const fragment = decisionFragment("sample", "ha-long-bay", [5,3,0], 75, "review");
assert.deepEqual(parseDecision(fragment, catalog).votes, [5,3,0]);
for (const bad of [fragment.replace(".5.", ".-5."),fragment.replace(".75.", ".0."),fragment + ".extra"])
  assert.equal(parseDecision(bad, catalog), null);
const tour = await getDailyTour(places, "2026-12-02T00:00:00Z");
assert.equal(tour.proof.mode, "snapshot");
assert.equal(new Set(tour.stops.map((p) => p.continent)).size, 3);
for (const day of ["2026-02-30", "2026-2-01", "", "daily", "2026-01-01T00:00:00"]) assert.equal(validTourDate(day), false);
assert.equal(validTourDate("2028-02-29"), true);
const expanded = [{ id: "another-stop", continent: "new" }, ...places.toReversed()];
const reread = await getDailyTour(expanded, "2026-12-02T23:59:59Z");
assert.equal(tourReceipt(reread), tourReceipt(tour));
assert.notEqual(tourReceipt(await getDailyTour(places, "2026-12-03")), tourReceipt(tour));
assert.ok(tourReceipt(tour).startsWith("v1."));

// Reports from a class chat include repeated links and sometimes conflicting
// submissions. A partial write must be safe to retry with the original text.
const stored = new Map([[groupPrefix + "LOP7", "ha-long-bay.LOP7"]]);
let remaining = 60;
const storage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem(key, value) {
    if (!remaining) throw Error("Full test storage");
    remaining--;
    stored.set(key, value);
  },
};
const raws = Array.from(
  { length: 100 },
  (_, i) =>
    "1.ha-long-bay.LOP7." +
    i.toString(16).toUpperCase().padStart(10, "0") +
    ".70." +
    (i % 3),
);
const link = (raw) => "https://example.test/atlas/#report=" + raw;
const links = raws.map(link).join("\r\n");
assert.equal(reviewReports(links, parse, storage, "LOP7").ready.length, 100);
const mixed = [
  links,
  link(raws[0]),
  link(raws[1].replace(".70.", ".69.")),
  link(raws[2].replace("LOP7", "LOP8")),
  link(raws[3].replace("ha-long-bay", "sella-pass").replace(".70.", ".30.")),
  "not a link",
  link(raws[0].replace(".70.", ".71.")),
].join("\n");
const review = reviewReports(mixed, parse, storage, "LOP7");
assert.equal(review.ready.length, 98);
assert.equal(review.duplicates, 1);
assert.equal(review.issues.length, 7);
const first = await saveReports(links, parse, storage);
assert.equal(first.saved, 60);
assert.equal(first.pending, 40);
remaining = 100;
const second = await saveReports(links, parse, storage);
assert.deepEqual(
  [second.saved, second.duplicates, second.pending],
  [40, 60, 0],
);
assert.equal((await saveReports(mixed, parse, storage, "LOP7")).saved, 0);
assert.equal(storage.getItem(reportPrefix + "LOP7-0000000001"), raws[1]);
assert.equal(
  (
    await saveReports(
      link(
        raws[0]
          .replace("ha-long-bay", "grand-canyon")
          .replace("0000000000", "FFFFFFFFFF"),
      ),
      parse,
      storage,
      "LOP7",
    )
  ).issues.length,
  1,
);
for (const p of places) {
  const meters = surveyTarget(scenes[p.id]);
  assert.equal(
    parse("1." + p.id + ".LOP7.ABCDEF1234." + meters + ".0").manual,
    meters,
  );
  assert.equal(
    parse("1." + p.id + ".LOP7.ABCDEF1234." + (meters + 1) + ".0"),
    null,
  );
}
const summary = summarizeReports(raws.map(parse), notes, (r, n) => ({
  navigation: 60,
  observation: r.answer === n.answer ? 40 : 0,
}));
assert.deepEqual(
  [summary.count, summary.average, summary.correct],
  [100, 73.2, 33],
);
assert.deepEqual(summary.questions[0].votes, [34, 33, 33]);
const initialLesson = parseAssignment("ha-long-bay.LOP7");
const followUp = parseAssignment("mount-fuji.LOP8.LOP7");
assert.equal(initialLesson.parent, null);
assert.equal(followUp.parent, "LOP7");
assert.equal(parseAssignment("mount-fuji.LOP8."), null);
const returned = parse("1.mount-fuji.LOP8.CAFEF00D11.20.0");
storage.setItem(groupPrefix + "LOP8", "mount-fuji.LOP8.LOP7");
assert.equal((await saveReports(link(returned.raw), parse, storage, "LOP8")).saved, 1);
const observations = { invitedPairs: 17, preparationMinutes: 0, repeatIntent: "yes" };
const evidence = pilotEvidence(initialLesson, followUp, [returned, ...raws.map(parse)], observations);
assert.deepEqual(evidence.localLedger, {
  firstTrip: { destination: "ha-long-bay", savedAttempts: 100 },
  followUp: { destination: "mount-fuji", savedAttempts: 1 },
});
assert.equal(evidence.teacherInput.preparationMinutes, 0);
assert.equal(pilotEvidence(initialLesson, null, [], null).localLedger.followUp, null);
assert.equal(pilotEvidence(initialLesson, followUp, [], null).localLedger.followUp.savedAttempts, 0);
const sampleRows = [".0.1", ".0.0", ".1.0", ".0.0", ".1.0", ".1.1"].map((answers, i) =>
  parse("2.ha-long-bay.LOP7.FFFFFFFFF" + i + ".70" + answers));
const combined = [...sampleRows, parse(raws[0]), parse(raws[1])];
const transitions = { pairedAttempts: 6, initiallyCorrect: 2, finallyCorrect: 3, correctedAttempts: 2, lostCorrectAttempts: 1 };
assert.deepEqual(pairedAnswers(combined, notes), transitions);
assert.equal(pairedAnswers(raws.map(parse), notes).pairedAttempts, 0);
assert.deepEqual(pilotEvidence(initialLesson, null, [...combined, returned], null, notes).localLedger.firstTrip,
  { destination: "ha-long-bay", savedAttempts: 8, paired: transitions });
const conflictingPair = reviewReports([link(sampleRows[0].raw), link(sampleRows[0].raw.slice(0, -1) + "2")].join("\n"), parse, storage);
assert.equal(conflictingPair.ready.length, 0);
assert.deepEqual(conflictingPair.issues.map(issue => issue.line), [1, 2]);
for (const invalid of [sampleRows[0].raw.slice(0, -2), sampleRows[0].raw + ".0", sampleRows[0].raw.slice(0, -1) + "3", raws[0] + ".1"])
  assert.equal(parse(invalid), null);
assert.ok(!JSON.stringify(evidence).includes(returned.id) && !JSON.stringify(evidence).includes("LOP7"));
console.log(
  `Verified ${places.length} field notes, 2,501 scores, a three-continent tour and a 100-report ledger import.`,
);
