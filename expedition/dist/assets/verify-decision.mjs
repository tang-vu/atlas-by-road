#!/usr/bin/env node
// Standalone Node 22+ verifier for atlas-class-decision-v1. No wallet or dependencies.
import { createHash } from "node:crypto";
import { open } from "node:fs/promises";

const USAGE = [
  "node verify-decision.mjs receipt.json [--rpc <archive-RPC-URL> | --offline]",
  "Defaults to read-only X Layer RPCs. --offline only reproduces the saved inputs locally.",
  "Exit 0 = verified to the stated level, 1 = invalid receipt/usage, 2 = inconclusive network verification.",
].join("\n");
const FACTORY = "0x1f09daefa827f02cbb40967cc91b259763760761";
const PROCESSOR = "0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6";
const RPCS = ["https://rpc.xlayer.tech", "https://xlayer.drpc.org"];
const ANCHOR = {
  number: 77441556,
  hash: "0x2a241ac0cdefeeb3b4fee63398320e6bf718acccae6de91ee6e7b91848535c88",
  digest: "db6fe3cbb92a035e3ed8441548f93f471ef96184a0fdc5a5ab121852f95cbf31",
  netlist: "000000030000070000000a0000030000000a000007000000040000080000000d000008000000020000060000000900000500000010000005000000100000090000000d0000040000000f0000020000000f0000060000000b0000140000001600000c0000001200001300000018000011000000170000190000001100000e0000001500000c0000001b0000120000000b00001c0000001e00001d0000001a00001d0000001f00001900000021000020000000010000210000002200002200000020000001",
};
// The grouped IDs are the zero-based answer positions in the public v1 field notes.
// Source: https://atlas-by-road-expeditions.tang-vu.chatgpt.site/data/field-notes.json
// SHA-256 of that UTF-8 file with LF line endings: 9caa16126d186ab6bc9e382d9d389a806fbd2ef608a0a7fa33dc6a610a6d1dab.
const answers = new Map([
  "avenue-baobabs bagan delicate-arch grand-canyon gullfoss kilimanjaro lemaire-channel meteora mount-fuji niagara rano-raraku salar-uyuni sigiriya twelve-apostles victoria-falls",
  "ait-benhaddou bora-bora borobudur ha-long-bay iguazu matterhorn milford-sound mont-saint-michel moraine-lake perito-moreno pitons plitvice pyramids sossusvlei taj-mahal",
  "angkor-wat bromo chichen-itza geirangerfjord giants-causeway great-wall lalibela machu-picchu neuschwanstein petra sella-pass table-mountain tikal torres-paine uluru whitehaven",
].flatMap((ids, index) => ids.split(" ").map(id => [id, index])));

const word = n => BigInt(n).toString(16).padStart(64, "0");
const hexByte = n => n.toString(16).padStart(2, "0");
const abiBytes = hex => "0x" + word(32) + word(hex.length / 2) + hex.padEnd(Math.ceil(hex.length / 64) * 64, "0");
class Mismatch extends Error {}
function check(condition, message) {
  if (!condition) throw new Mismatch(message);
}
function fields(obj, keys, name) {
  check(obj && typeof obj === "object" && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj, key)),
  "Unexpected or missing " + name + " fields.");
}
function replay(input) {
  const signals = [0, 1, ...Array.from({ length: 8 }, (_, i) => (input >> i) & 1)];
  for (let i = 0; i < ANCHOR.netlist.length; i += 14) {
    const a = parseInt(ANCHOR.netlist.slice(i + 2, i + 8), 16);
    const b = parseInt(ANCHOR.netlist.slice(i + 8, i + 14), 16);
    signals.push(1 ^ (signals[a] & signals[b]));
  }
  return signals.slice(-3).reduce((value, bit, i) => value | (bit << i), 0);
}
function reconstruct(receipt) {
  fields(receipt, ["format", "source", "place", "votes", "result"], "receipt");
  const { result: r, votes, place } = receipt;
  check(receipt.format === "atlas-class-decision-v1", "Unsupported receipt format.");
  check(["sample", "class"].includes(receipt.source), "Invalid source label.");
  check(answers.has(place), "Place missing from the v1 field notes.");
  check(Array.isArray(votes) && votes.length === 3 &&
    votes.every(n => Number.isInteger(n) && n >= 0 && n <= 999999999) && votes.some(n => n > 0),
  "Expected three nonnegative v1 vote counts with at least one response.");
  fields(r, ["outputs", "block", "blockHash", "mode", "rpc", "rounds", "blockUrl", "correct", "attempts",
    "percent", "required", "reached", "processor", "factory", "processorIndex", "chainId", "circuitId"], "result");
  check(r.chainId === 196 && r.factory === FACTORY && r.processor === PROCESSOR &&
    r.processorIndex === 323 && r.circuitId === 81, "Unexpected network, factory, processor or circuit.");
  check([50, 75, 90, 100].includes(r.percent), "Unsupported v1 threshold.");
  check(Number.isSafeInteger(r.block) && r.block > 0 && typeof r.blockHash === "string" &&
    /^0x[\da-f]{64}$/.test(r.blockHash), "Invalid block identity.");
  check(r.blockUrl === "https://www.oklink.com/x-layer/evm/block/" + r.block, "Explorer link differs from the block.");
  if (r.mode === "snapshot") {
    check(r.rpc === null && r.block === ANCHOR.number && r.blockHash === ANCHOR.hash,
      "Snapshot provenance differs from the published circuit capture.");
  } else {
    check(r.mode === "live" && RPCS.includes(r.rpc), "Unexpected live mode or original RPC label.");
  }

  const attempts = votes.reduce((sum, n) => sum + n, 0);
  const correct = votes[answers.get(place)];
  const required = Number((BigInt(attempts) * BigInt(r.percent) + 99n) / 100n);
  check(r.attempts === attempts && r.correct === correct && r.required === required &&
    r.reached === (correct >= required), "Vote totals, keyed answer, required count or decision do not match.");
  const width = Math.max(correct, required).toString(16).length;
  const left = correct.toString(16).padStart(width, "0");
  const right = required.toString(16).padStart(width, "0");
  check(Array.isArray(r.rounds) && Array.isArray(r.outputs) &&
    r.rounds.length === width && r.outputs.length === width, "Unexpected comparator round count.");
  check(createHash("sha256").update(Buffer.from(ANCHOR.netlist, "hex")).digest("hex") === ANCHOR.digest,
    "Verifier's bundled netlist is corrupt.");
  return Array.from(left, (digit, i) => {
    const a = parseInt(digit, 16), b = parseInt(right[i], 16);
    const packed = ((b ^ 8) << 4) | (a ^ 8);
    const input = hexByte(packed), output = hexByte(replay(packed));
    const calldata = "0x934d06ea" + word(81) + word(64) + word(1) + input.padEnd(64, "0");
    const round = r.rounds[i];
    fields(round, ["input", "output", "calldata"], "round " + (i + 1));
    check(output === (a < b ? "01" : a === b ? "02" : "04") &&
      round.input === "0x" + input && round.output === "0x" + output &&
      round.calldata === calldata && r.outputs[i] === output, "Input, output or calldata mismatch at round " + (i + 1) + ".");
    return { calldata, encoded: abiBytes(output) };
  });
}

async function readReceipt(path) {
  const file = await open(path, "r");
  try {
    const stat = await file.stat();
    check(stat.isFile() && stat.size > 0 && stat.size <= 65536, "Expected a local JSON file of at most 64 KiB.");
    const bytes = Buffer.alloc(stat.size);
    let taken = 0;
    while (taken < bytes.length) {
      const { bytesRead } = await file.read(bytes, taken, bytes.length - taken);
      check(bytesRead > 0, "File changed during the read.");
      taken += bytesRead;
    }
    return JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
  } finally {
    await file.close();
  }
}
async function readRpcResponse(response) {
  if (!response.ok) throw Error("RPC HTTP " + response.status);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) throw Error("RPC response exceeded 1 MiB");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
async function batch(url, requests, signal) {
  const response = await fetch(url, {
    method: "POST", headers: { "content-type": "application/json" }, redirect: "error", signal,
    body: JSON.stringify(requests.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))),
  });
  const rows = await readRpcResponse(response);
  if (!Array.isArray(rows) || rows.length !== requests.length) throw Error("RPC batch unavailable");
  return requests.map((_, id) => {
    const matches = rows.filter(row => row?.id === id && row.jsonrpc === "2.0");
    if (matches.length !== 1) throw Error("Invalid RPC response IDs");
    const row = matches[0];
    if (row.error || row.result == null) throw Error("RPC lacks the requested block, archive state or hash-pinned call support");
    return row.result;
  });
}
async function checkEndpoint(url, result, rounds) {
  const signal = AbortSignal.timeout(10000);
  const tag = "0x" + result.block.toString(16);
  const [chain, block] = await batch(url, [["eth_chainId", []], ["eth_getBlockByNumber", [tag, false]]], signal);
  if (chain !== "0xc4" || !block || block.number !== tag || !/^0x[\da-f]{64}$/i.test(block.hash))
    throw Error("RPC did not supply the requested X Layer block");
  check(block.hash.toLowerCase() === result.blockHash, "Canonical block hash differs from the receipt.");
  const pin = { blockHash: result.blockHash, requireCanonical: true };
  const calls = [
    [FACTORY, "0x4bc7cbbd" + word(323), "0x" + PROCESSOR.slice(2).padStart(64, "0"), "factory registration"],
    [PROCESSOR, "0x084d60f1" + word(81), "0x" + [8, 3, 0, 28].map(word).join(""), "circuit dimensions"],
    [PROCESSOR, "0x3fc4be56" + word(81), abiBytes(ANCHOR.netlist), "circuit netlist"],
    ...rounds.map((r, i) => [PROCESSOR, r.calldata, r.encoded, "comparator round " + (i + 1)]),
  ];
  // Small batches also work on the public dRPC endpoint. Each call uses the same exact block hash.
  for (let i = 0; i < calls.length; i += 3) {
    const part = calls.slice(i, i + 3);
    const outputs = await batch(url, part.map(([to, data]) => ["eth_call", [{ to, data }, pin]]), signal);
    for (const [j, output] of outputs.entries()) {
      if (typeof output !== "string" || !/^0x[\da-f]*$/i.test(output)) throw Error("Malformed RPC contract response");
      check(output.toLowerCase() === part[j][2], "On-chain " + part[j][3] + " differs from the reconstructed value.");
    }
  }
}
function options(args) {
  if (!args[0] || args[0].startsWith("--")) throw Error(USAGE);
  if (args.length === 1) return { path: args[0], urls: RPCS };
  if (args.length === 2 && args[1] === "--offline") return { path: args[0], urls: [] };
  if (args.length === 3 && args[1] === "--rpc") {
    const url = new URL(args[2]);
    check(["http:", "https:"].includes(url.protocol), "Use an HTTP(S) RPC URL.");
    return { path: args[0], urls: [url.href] };
  }
  throw Error(USAGE);
}
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--help") { console.log(USAGE); return 0; }
  const { path, urls } = options(args);
  const receipt = await readReceipt(path);
  const rounds = reconstruct(receipt);
  const { source, place, votes, result } = receipt;
  console.log("Source label " + source + " and votes [" + votes.join(", ") +
    "] are supplied by the sender. This receipt does not authenticate attendance or its author.");
  console.log(place + " · correct option " + "ABC"[answers.get(place)] + " · " +
    result.correct + "/" + result.attempts + " correct · target " + result.percent + "% (" +
    result.required + " required) · " + (result.reached ? "ADVANCE" : "REVIEW"));
  console.log("LOCAL REPLAY MATCH · FabX #81 · " + rounds.length + " round(s) · original mode " + result.mode);
  if (!urls.length) {
    if (result.mode === "live") {
      console.error("INCONCLUSIVE · --offline skipped the receipt's pinned live block.");
      return 2;
    }
    console.log("SNAPSHOT REPRODUCED OFFLINE · bundled anchor " + ANCHOR.number + ". No network read requested.");
    return 0;
  }
  const responses = await Promise.allSettled(urls.map(url => checkEndpoint(url, result, rounds)));
  const matched = responses.filter(r => r.status === "fulfilled").length;
  const differences = responses.filter(r => r.status === "rejected" && r.reason instanceof Mismatch);
  if (differences.length && !matched) throw differences[0].reason;
  if (!matched || differences.length) {
    const reason = differences.length ? "RPCs disagree about historical state" :
      "endpoints could not provide the canonical block and all hash-pinned historical calls";
    console.error("INCONCLUSIVE · " + reason + ". Retry with --rpc and an archive-capable X Layer endpoint.");
    return 2;
  }
  console.log((result.mode === "live" ? "LIVE RECEIPT CORROBORATED" : "SNAPSHOT RECEIPT · HISTORICAL ANCHOR CORROBORATED") +
    " · block " + result.block + " " + result.blockHash + " · " + matched + "/" + urls.length + " verification RPC(s) matched.");
  return 0;
}
try {
  process.exitCode = await main();
} catch (error) {
  console.error("INVALID · " + error.message);
  process.exitCode = 1;
}
