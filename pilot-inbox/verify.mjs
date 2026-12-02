import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import worker from "./dist/server/index.js";

const db = new DatabaseSync(":memory:");
db.exec(await readFile(new URL("drizzle/0000_pilot_feedback.sql", import.meta.url), "utf8"));
function prepare(sql, args = []) {
  const stmt = db.prepare(sql);
  return {
    bind: (...values) => prepare(sql, values),
    run: () => ({ meta: { changes: stmt.run(...args).changes } }),
    all: () => ({ results: stmt.all(...args) }),
  };
}
const env = { DB: { prepare, batch: statements => statements.map(s => s.all()) }, ATLAS_OWNER_EMAIL: "owner@example.test" };
const call = (path, options) => worker.fetch(new Request("https://unit.example" + path, options), env);
const post = (path, data) => call(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
const localOwner = { headers: { "oai-authenticated-user-id": "fixture", "oai-authenticated-user-email": "owner@example.test" } };
const data = { token: "12".repeat(32), consent: true, experience: "preview", firstPlace: "ha-long-bay",
  firstAttempts: 0, followStatus: "none", repeatIntent: "undecided", adjustment: "unanswered", packInterest: "unasked" };
assert.equal((await call("/api/owner/feedback")).status, 403);
assert.equal((await call("/owner")).status, 403);
assert.equal((await post("/api/feedback", { ...data, name: "unsupported" })).status, 400);
assert.equal((await post("/api/feedback", { ...data, consent: false })).status, 400);
assert.equal((await post("/api/feedback", { ...data, invitedPairs: -1 })).status, 400);
assert.equal((await post("/api/feedback", data)).status, 200);
assert.equal((await post("/api/feedback", data)).status, 200);
assert.equal((await post("/api/feedback", { ...data, experience: "class", followStatus: "returned", followPlace: "mount-fuji", followAttempts: 2 })).status, 200);
let body = await (await call("/api/owner/feedback", localOwner)).json();
assert.deepEqual(body.totals, {class: 1, preview: 0});
assert.equal(body.rows.length, 1);
assert.equal(body.rows[0].followAttempts, 2);
assert.equal(body.rows[0].offerDecision, "unasked");
assert.equal(body.rows[0].offerId, null);
const realClass = { ...data, experience: "class", firstAttempts: 8, pairedAttempts: 6,
  correctedAttempts: 2, lostCorrectAttempts: 1, offerDecision: "decline", buyerRole: "department" };
for (const changes of [{ pairedAttempts: null }, { firstAttempts: 5 }, { correctedAttempts: 6 },
  { experience: "preview" }, { buyerRole: "all" }, { offerDecision: "order" }, { offerId: "custom" }])
  assert.equal((await post("/api/feedback", { ...realClass, ...changes })).status, 400);
assert.equal((await post("/api/feedback", realClass)).status, 200);
body = await (await call("/api/owner/feedback", localOwner)).json();
assert.deepEqual(body.totals, { class: 1, preview: 0 });
assert.deepEqual(["geo3-v1", "decline", "department", 6, 2, 1], ["offerId", "offerDecision", "buyerRole",
  "pairedAttempts", "correctedAttempts", "lostCorrectAttempts"].map(key => body.rows[0][key]));
assert.equal((await post("/api/feedback", { ...realClass, pairedAttempts: 0, correctedAttempts: 0, lostCorrectAttempts: 0 })).status, 200);
assert.ok(!JSON.stringify(body).includes(data.token));
assert.equal((await post("/api/withdraw", {token:data.token})).status, 200);
body = await (await call("/api/owner/feedback", localOwner)).json();
assert.deepEqual(body.totals, {class: 0, preview: 0});
assert.equal((await post("/api/withdraw", {token:data.token})).status, 200);
console.log("Verified private owner access, consent, data minimization, idempotent edits and withdrawal against SQLite.");
