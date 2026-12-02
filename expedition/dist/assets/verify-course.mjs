#!/usr/bin/env node
// Standalone Node 22+ check of a daily-course v1 JSON download. Uses only read-only RPC methods.
import { createHash } from "node:crypto";
import { open } from "node:fs/promises";

const USAGE = [
  "node verify-course.mjs receipt.json [--rpc <archive-RPC-URL> | --offline]",
  "Checks the UTC seed, all three additions and the ordered destinations independently.",
  "Defaults to two X Layer endpoints. Only a CLI option can select a different RPC.",
  "Exit 0 = corroborated on chain, or a snapshot reproduced with explicit --offline.",
  "Exit 1 = invalid receipt/usage. Exit 2 = verification inconclusive.",
].join("\n");
const RPCS = ["https://rpc.xlayer.tech", "https://xlayer.drpc.org"];
const FACTORY = "0x1f09daefa827f02cbb40967cc91b259763760761";
const PROCESSOR = "0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6";
const EXPLORER = "https://www.oklink.com/x-layer/evm";
const CIRCUIT = 24;
const ANCHOR = {
  number: 77370931,
  hash: "0x216986b0a8193eb59bb1e5bfa5a1c09ed6adcc4ed39484a919c4f39aea35c7d0",
  time: "2026-12-01T15:46:07.000Z",
  digest: "7701ad9454b3e2e141b25ccc8fbf2e938031b6a0bae4f17847ff165af73d22a1",
  netlist: "0000000200000a0000000300000b0000000400000c0000000500000d0000000600000e0000000700000f0000000800001000000009000011000000020000130000000a00001300000013000013000000030000140000000b00001400000014000014000000040000150000000c00001500000015000015000000050000160000000d00001600000016000016000000060000170000000e00001700000017000017000000070000180000000f000018000000180000180000000800001900000010000019000000190000190000000900001a0000001100001a0000001a00001a0000001b00001c0000001d00001d0000001e00001f000000200000200000002100002200000023000023000000240000250000002600002600000027000028000000290000290000002a00002b0000002c00002c0000002d00002e0000002f00002f00000030000031000000320000320000003300001200000033000043000000120000430000004300004300000044000045000000460000460000004700004700000034000048000000490000490000003500004a0000003500004c0000004a00004c0000004c00004c0000004d00004e0000004f00004f000000500000500000003600005100000052000052000000370000530000003700005500000053000055000000550000550000005600005700000058000058000000590000590000003800005a0000005b00005b0000003900005c0000003900005e0000005c00005e0000005e00005e0000005f00006000000061000061000000620000620000003a000063000000640000640000003b0000650000003b0000670000006500006700000067000067000000680000690000006a00006a0000006b00006b0000003c00006c0000006d00006d0000003d00006e0000003d0000700000006e000070000000700000700000007100007200000073000073000000740000740000003e000075000000760000760000003f0000770000003f00007900000077000079000000790000790000007a00007b0000007c00007c0000007d00007d0000004000007e0000007f00007f000000410000800000004100008200000080000082000000820000820000008300008400000085000085000000860000860000004200008700000088000088000000890000890000008b00008b0000004b00004b000000540000540000005d00005d000000660000660000006f00006f00000078000078000000810000810000008a00008a0000008c00008c0000008d00008d0000008e00008e0000008f00008f000000900000900000009100009100000092000092000000930000930000009400009400000095000095",
};
// Frozen v1 release groups. Additions to the current atlas must not change a dated course.
const regions = [
  "angkor-wat bagan borobudur bromo great-wall ha-long-bay mount-fuji petra sigiriya taj-mahal",
  "ait-benhaddou avenue-baobabs kilimanjaro lalibela pyramids sossusvlei table-mountain victoria-falls",
  "geirangerfjord giants-causeway gullfoss matterhorn meteora mont-saint-michel neuschwanstein plitvice sella-pass",
  "chichen-itza delicate-arch grand-canyon moraine-lake niagara pitons tikal",
  "iguazu machu-picchu perito-moreno salar-uyuni torres-paine",
  "bora-bora milford-sound rano-raraku twelve-apostles uluru whitehaven",
  "lemaire-channel",
];
const regionOf = new Map(regions.flatMap((group, i) => group.split(" ").map(id => [id, i])));
const catalog = [...regionOf.keys()].sort();
class Inconclusive extends Error {}
const word = n => BigInt(n).toString(16).padStart(64, "0");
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

function dateRounds(date) {
  check(typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date), "Expected an ISO calendar date.");
  const millis = Date.parse(date + "T00:00:00Z");
  check(Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 10) === date, "Invalid UTC date.");
  // Express both FNV-1a and xorshift32 in unsigned BigInt arithmetic, independent of the game.
  const u32 = value => BigInt.asUintN(32, value);
  let x = 2166136261n;
  for (const byte of Buffer.from("atlas-by-road/daily/v1/" + date, "ascii")) x = u32((x ^ BigInt(byte)) * 16777619n);
  return Array.from({ length: 3 }, () => {
    x = u32(x ^ (x << 13n));
    x = u32(x ^ (x >> 17n));
    x = u32(x ^ (x << 5n));
    const a = Number(x & 255n), b = Number((x >> 8n) & 255n), carry = Number((x >> 16n) & 1n);
    const sum = a + b + carry;
    const input = Buffer.from([a, b, carry]).toString("hex");
    const output = Buffer.from([sum & 255, sum >>> 8]).toString("hex");
    const calldata = "0x934d06ea" + word(CIRCUIT) + word(64) + word(3) + input.padEnd(64, "0");
    return { sum, input: "0x" + input, output: "0x" + output, calldata };
  });
}
function snapshotOutput(input) {
  const bytes = Buffer.from(input.slice(2), "hex");
  const pins = [0, 1];
  for (let i = 0; i < 17; i++) pins.push((bytes[i >> 3] >> (i % 8)) & 1);
  const gates = Buffer.from(ANCHOR.netlist, "hex");
  for (let offset = 0; offset < gates.length; offset += 7) {
    const a = gates.readUIntBE(offset + 1, 3), b = gates.readUIntBE(offset + 4, 3);
    check(gates[offset] === 0 && a < pins.length && b < pins.length, "Invalid gate in the bundled netlist.");
    pins.push(1 - (pins[a] & pins[b]));
  }
  return pins.slice(-9).reduce((n, bit, i) => n + bit * (2 ** i), 0);
}
function reconstruct(data) {
  if (data && Object.hasOwn(data, "version") && data.version !== 1)
    throw new Inconclusive("This reader supports daily-course version 1. Check the version of the generating app.");
  fields(data, ["version", "date", "stops", "receipt", "proof"], "receipt");
  const { proof, date } = data;
  fields(proof, ["mode", "block", "blockHash", "rpc", "chainId", "factory", "processor",
    "processorIndex", "circuitId", "circuitName", "input", "output", "rounds", "explorerUrl",
    "blockUrl", "snapshotTime"], "proof");
  check(proof.chainId === 196 && proof.factory === FACTORY && proof.processor === PROCESSOR &&
    proof.processorIndex === 323 && proof.circuitId === CIRCUIT && proof.circuitName === "FAB-Genisis",
    "Unexpected network, factory registration or circuit.");
  check(Number.isSafeInteger(proof.block) && proof.block > 0 && typeof proof.blockHash === "string" &&
    /^0x[\da-f]{64}$/.test(proof.blockHash), "Invalid block identity.");
  check(proof.blockUrl === EXPLORER + "/block/" + proof.block && proof.explorerUrl === EXPLORER + "/address/" + PROCESSOR &&
    proof.snapshotTime === ANCHOR.time, "Explorer reference or snapshot capture time differs.");
  if (proof.mode === "snapshot") {
    check(proof.rpc === null && proof.block === ANCHOR.number && proof.blockHash === ANCHOR.hash,
      "Snapshot source differs from the release capture.");
  } else {
    check(proof.mode === "live" && RPCS.includes(proof.rpc), "Unexpected live mode or original RPC label.");
  }
  check(createHash("sha256").update(Buffer.from(ANCHOR.netlist, "hex")).digest("hex") === ANCHOR.digest &&
    ANCHOR.netlist.length === 140 * 14, "Verifier's bundled circuit is corrupt.");
  check(Array.isArray(proof.rounds) && proof.rounds.length === 3 &&
    Array.isArray(data.stops) && data.stops.length === 3, "Expected exactly three rounds and three stops.");
  const rounds = dateRounds(date);
  const usedRegions = new Set();
  const selected = [];
  for (const [i, expected] of rounds.entries()) {
    const round = proof.rounds[i];
    fields(round, ["input", "output", "calldata"], "round " + (i + 1));
    check(snapshotOutput(expected.input) === expected.sum, "Captured NAND adder disagrees with integer addition.");
    check(round.input === expected.input && round.output === expected.output && round.calldata === expected.calldata,
      "Input, output or calldata differs at round " + (i + 1) + ".");
    // A three-stop v1 trip across seven regions always has a fresh region available.
    const candidates = catalog.filter(id => !usedRegions.has(regionOf.get(id)));
    const id = candidates[expected.sum % candidates.length];
    usedRegions.add(regionOf.get(id));
    selected.push(id);
    check(data.stops[i] === id, "The UTC selector does not yield stop " + (i + 1) + ".");
  }
  check(proof.input === rounds.map(r => r.input).join(", ") && proof.output === rounds.map(r => r.output).join(", "),
    "The input/output summary disagrees with the rounds.");
  const receipt = ["v1", ...rounds.map(r => r.output.slice(2)), ...selected].join(".");
  check(data.receipt === receipt, "The printable receipt key does not match the reconstructed course.");
  return rounds;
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

async function checkEndpoint(url, proof, rounds) {
  const signal = AbortSignal.timeout(12000);
  const tag = "0x" + proof.block.toString(16);
  const [chain, block] = await batch(url, [["eth_chainId", []], ["eth_getBlockByNumber", [tag, false]]], signal);
  if (chain !== "0xc4" || !block || block.number !== tag || !/^0x[\da-f]{64}$/i.test(block.hash))
    throw Error("RPC did not supply this X Layer block");
  check(block.hash.toLowerCase() === proof.blockHash, "Canonical block hash differs from the receipt.");
  const pin = { blockHash: proof.blockHash, requireCanonical: true };
  const calls = [
    [FACTORY, "0x4bc7cbbd" + word(323), "0x" + PROCESSOR.slice(2).padStart(64, "0"), "factory registration"],
    [PROCESSOR, "0x084d60f1" + word(CIRCUIT), "0x" + [17, 9, 0, 140].map(word).join(""), "circuit dimensions"],
    [PROCESSOR, "0x3fc4be56" + word(CIRCUIT), abiBytes(ANCHOR.netlist), "circuit netlist"],
    ...rounds.map((r, i) => [PROCESSOR, r.calldata, abiBytes(r.output.slice(2)), "adder round " + (i + 1)]),
  ];
  // Public nodes cap their batch sizes. No call falls back to latest or an unpinned height.
  for (let i = 0; i < calls.length; i += 3) {
    const part = calls.slice(i, i + 3);
    const result = await batch(url, part.map(([to, data]) => ["eth_call", [{ to, data }, pin]]), signal);
    for (const [j, out] of result.entries()) {
      if (typeof out !== "string" || !/^0x(?:[\da-f]{2})+$/i.test(out)) throw Error("RPC returned no usable contract data");
      check(out.toLowerCase() === part[j][2], "On-chain " + part[j][3] + " differs from the expected value.");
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
  const data = await readReceipt(path), rounds = reconstruct(data), p = data.proof;
  console.log(data.date + " UTC · " + data.stops.join(" → "));
  console.log("LOCAL COURSE MATCH · date seed, arithmetic, 140 NAND gates, three selections, calldata and receipt.");
  console.log("Original mode: " + p.mode + " · block " + p.block + " " + p.blockHash);
  if (!urls.length) {
    if (p.mode === "live") throw new Inconclusive("Offline replay cannot corroborate the claimed live block.");
    console.log("SNAPSHOT REPRODUCED OFFLINE · published capture " + ANCHOR.number + ". No network read requested.");
    return 0;
  }
  const results = await Promise.allSettled(urls.map(url => checkEndpoint(url, p, rounds)));
  let matches = 0;
  const mismatches = [];
  for (const [i, result] of results.entries()) {
    const name = new URL(urls[i]).host;
    if (result.status === "fulfilled") { matches++; console.log(name + " · historical calls matched."); }
    else if (result.reason instanceof Mismatch) { mismatches.push(result.reason); console.error(name + " · " + result.reason.message); }
    else console.error(name + " · unavailable for these hash-pinned historical calls.");
  }
  if (mismatches.length && !matches) throw mismatches[0];
  if (mismatches.length) throw new Inconclusive("RPCs disagree about the canonical state at this block.");
  if (!matches) throw new Inconclusive("Use --rpc with an archive-capable X Layer endpoint to check this block.");
  console.log((p.mode === "live" ? "LIVE RECEIPT CORROBORATED" : "SNAPSHOT · HISTORICAL ANCHOR CORROBORATED") +
    " · chain 196 · factory index 323 · FabX #24 · " + matches + "/" + urls.length + " verification RPC(s) matched.");
  return 0;
}
try {
  process.exitCode = await main();
} catch (error) {
  const inconclusive = error instanceof Inconclusive;
  console.error((inconclusive ? "INCONCLUSIVE · " : "INVALID · ") + error.message);
  process.exitCode = inconclusive ? 2 : 1;
}
