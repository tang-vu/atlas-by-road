import { circuitSnapshot, comparatorSnapshot } from './tapeout-circuit.js';

const FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
const PROCESSOR = '0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6';
const PROCESSOR_INDEX = 323;
const CIRCUIT = 24;
const EXPLORER = 'https://www.oklink.com/x-layer/evm';
const sourceModes = {r0:'https://rpc.xlayer.tech', r1:'https://xlayer.drpc.org'};
const ENDPOINTS = Object.values(sourceModes);
const hexByte = n => n.toString(16).padStart(2, '0');
const abiWord = n => BigInt(n).toString(16).padStart(64, '0');

// FNV-1a and xorshift32 expand a calendar day into three reproducible circuit inputs.
// The two unsigned bytes and carry bit follow FabX's input pin order.
function calendarInputs(date) {
  let state = 0x811c9dc5;
  for (const character of 'atlas-by-road/daily/v1/' + date) {
    state = Math.imul(state ^ character.charCodeAt(0), 0x01000193);
  }
  return Array.from({ length: 3 }, () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return hexByte(state & 255) + hexByte((state >>> 8) & 255) + hexByte((state >>> 16) & 1);
  });
}

function circuit(id, snapshot, inputBits, outputBits) {
  const gates = snapshot.netlist.match(/.{14}/g).map(record => {
    if (!record.startsWith('00')) throw new Error('Unsupported gate in FabX snapshot');
    return [parseInt(record.slice(2, 8), 16), parseInt(record.slice(8, 14), 16)];
  });
  return { id, snapshot, inputBits, outputBits, gates };
}
const adder = circuit(CIRCUIT, circuitSnapshot, 17, 9);
const comparator = circuit(81, comparatorSnapshot, 8, 3);

function replay(input, chip) {
  const bytes = input.match(/../g);
  const packed = bytes.reduce((value, hex, i) => value | (parseInt(hex, 16) << (8 * i)), 0);
  const signals = [0, 1];
  for (let bit = 0; bit < chip.inputBits; bit++) signals.push((packed >>> bit) & 1);
  for (const [left, right] of chip.gates) {
    signals.push(1 ^ (signals[left] & signals[right]));
  }
  const number = signals.slice(-chip.outputBits).reduce((sum, bit, index) => sum | (bit << index), 0);
  return Array.from({ length: Math.ceil(chip.outputBits / 8) }, (_, i) => hexByte((number >>> (8 * i)) & 255)).join('');
}

function evalCall(input, chip) {
  return {
    to: PROCESSOR,
    data: '0x934d06ea' + abiWord(chip.id) + abiWord(64) + abiWord(input.length / 2) + input.padEnd(64, '0')
  };
}

async function rpcBatch(url, calls, signal) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    signal,
    body: JSON.stringify(calls.map(([method, params], id) => ({ id, jsonrpc: '2.0', method, params })))
  });
  if (!response.ok) throw new Error('X Layer HTTP ' + response.status);
  const records = await response.json();
  return calls.map((_, id) => {
    const record = Array.isArray(records) && records.find(item => item.id === id);
    if (!record || record.error || record.result == null) throw new Error('X Layer read failed');
    return record.result;
  });
}

async function readCircuit(url, inputs, expected, signal, chip) {
  const [chain, head] = await rpcBatch(url, [
    ['eth_chainId', []],
    ['eth_getBlockByNumber', ['latest', false]]
  ], signal);
  if (BigInt(chain) !== 196n || !/^0x[0-9a-f]{64}$/i.test(head.hash)) {
    throw new Error('Unrecognized X Layer response');
  }
  const factoryCall = { to: FACTORY, data: '0x4bc7cbbd' + abiWord(PROCESSOR_INDEX) };
  const pin = { blockHash: head.hash, requireCanonical: true };
  const calls = [
    ['eth_call', [factoryCall, pin]],
    ...inputs.map(input => ['eth_call', [evalCall(input, chip), pin]])
  ];
  const batches = [];
  for (let i = 0; i < calls.length; i += 3) batches.push(rpcBatch(url, calls.slice(i, i + 3), signal));
  const [registered, ...answers] = (await Promise.all(batches)).flat();
  if (registered.toLowerCase() !== '0x' + PROCESSOR.slice(2).padStart(64, '0')) {
    throw new Error('Unexpected TapeOut processor');
  }
  const outputs = answers.map((answer, index) => {
    const encoded = '0x' + abiWord(32) + abiWord(expected[index].length / 2) + expected[index].padEnd(64, '0');
    if (answer.toLowerCase() !== encoded) throw new Error('FabX circuit result differs from snapshot');
    return answer.slice(130, 130 + expected[index].length).toLowerCase();
  });
  const block=Number(BigInt(head.number));
  if (!Number.isSafeInteger(block) || block<1) throw new Error('Invalid X Layer block number');
  return { outputs, block, blockHash: head.hash.toLowerCase(), mode: 'live', rpc: url };
}

function outputNumber(hex) {
  return parseInt(hex.slice(0, 2), 16) + 256 * parseInt(hex.slice(2), 16);
}

// Release 1 uses these stable continent groups. Future catalog additions and
// translated place names must preserve the itinerary in a shared link.
const releaseGroups = [
  'angkor-wat bagan borobudur bromo great-wall ha-long-bay mount-fuji petra sigiriya taj-mahal',
  'ait-benhaddou avenue-baobabs kilimanjaro lalibela pyramids sossusvlei table-mountain victoria-falls',
  'geirangerfjord giants-causeway gullfoss matterhorn meteora mont-saint-michel neuschwanstein plitvice sella-pass',
  'chichen-itza delicate-arch grand-canyon moraine-lake niagara pitons tikal',
  'iguazu machu-picchu perito-moreno salar-uyuni torres-paine',
  'bora-bora milford-sound rano-raraku twelve-apostles uluru whitehaven',
  'lemaire-channel'
];
const regionById = new Map(releaseGroups.flatMap((group, i) => group.split(' ').map(id => [id, i])));

function selectStops(places, outputs) {
  const byId = new Map(places.map(place => [place.id, place]));
  const pool = [...regionById.keys()].sort();
  const usedContinents = new Set();
  const stops = [];
  for (const hex of outputs) {
    if (!pool.length) break;
    const newContinents = pool.filter(id => !usedContinents.has(regionById.get(id)));
    const candidates = newContinents.length ? newContinents : pool;
    const number = outputNumber(hex);
    const id = candidates[number % candidates.length];
    const place = byId.get(id);
    if (!place) throw new Error('Missing daily tour destination: ' + id);
    usedContinents.add(regionById.get(id));
    stops.push(place);
    pool.splice(pool.indexOf(id), 1);
  }
  return stops;
}

export function validTourDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = new Date(value + 'T00:00:00Z');
  return Number.isFinite(at.getTime()) && at.toISOString().slice(0, 10) === value;
}

export function snapshotDailyStops(places,date) {
  return selectStops(places,calendarInputs(date).map(input=>replay(input,adder)));
}

export function tourReceipt(tour) {
  const outputs = tour.proof.rounds.map(round => round.output.slice(2));
  return ['v1', ...outputs, ...tour.stops.map(place => place.id)].join('.');
}

export function courseRecord(tour) {
  return {version:1,date:tour.date,stops:tour.stops.map(place=>place.id),receipt:tourReceipt(tour),proof:tour.proof};
}

// Stable wire codes for the two original RPC labels. Readers only use locally
// configured network destinations. The source is a claim until checked at its block.
export function readCourseSource(value) {
  if (typeof value !== 'string') return null;
  const parts = /^(s|r0|r1)\.([1-9]\d{0,15})\.([0-9a-f]{64})$/.exec(value);
  if (!parts) return null;
  const [,code,height,hash] = parts, block = Number(height), blockHash = '0x'+hash;
  if (!Number.isSafeInteger(block)) return null;
  if (code === 's' && (block !== circuitSnapshot.block || blockHash !== circuitSnapshot.blockHash)) return null;
  return {mode:code==='s'?'snapshot':'live',rpc:sourceModes[code] || null,block,blockHash,
    blockUrl:EXPLORER+'/block/'+block};
}
export function courseSource(proof) {
  const code = proof?.mode==='snapshot' && proof.rpc===null ? 's' :
    proof?.mode==='live' ? Object.keys(sourceModes).find(key=>sourceModes[key]===proof.rpc) : null;
  if (!code || !/^0x[0-9a-f]{64}$/i.test(proof.blockHash)) throw TypeError('Invalid course source');
  const value = code+'.'+proof.block+'.'+proof.blockHash.slice(2).toLowerCase();
  if (!readCourseSource(value)) throw TypeError('Invalid course block');
  return value;
}

async function evaluateInputs(inputs, chip = adder, snapshotOnly = false) {
  const expected = inputs.map(input => replay(input, chip));
  let result = { outputs: expected, mode: 'snapshot', block: chip.snapshot.block,
    blockHash: chip.snapshot.blockHash, rpc: null };
  if (!snapshotOnly) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4800);
    try {
      result = await Promise.any(ENDPOINTS.map(url => readCircuit(url, inputs, expected, controller.signal, chip)));
    } catch {
      // The captured circuit remains usable when the public endpoints are unreachable.
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
  const rounds = inputs.map((input, i) => ({
    input: '0x' + input,
    output: '0x' + result.outputs[i],
    calldata: evalCall(input, chip).data
  }));
  return { ...result, rounds, blockUrl: EXPLORER + '/block/' + result.block };
}

// GC-036 compares signed four-bit numbers. Flip each sign bit to compare
// unsigned digits, starting with the most significant digit of each count.
export async function evaluateClassDecision(correct, attempts, percent) {
  if (![correct, attempts, percent].every(Number.isSafeInteger) || correct < 0 ||
      attempts < 1 || correct > attempts || percent < 1 || percent > 100)
    throw new RangeError('Invalid class counts or target');
  const required = Number((BigInt(attempts) * BigInt(percent) + 99n) / 100n);
  const length = Math.max(correct, required).toString(16).length;
  const left = correct.toString(16).padStart(length, '0');
  const right = required.toString(16).padStart(length, '0');
  const inputs = Array.from(left, (digit, i) =>
    hexByte(((parseInt(right[i], 16) ^ 8) << 4) | (parseInt(digit, 16) ^ 8)));
  const result = await evaluateInputs(inputs, comparator);
  const first = result.outputs.find(output => output !== '02') || '02';
  return { ...result, correct, attempts, percent, required, reached: first !== '01',
    processor: PROCESSOR, factory: FACTORY, processorIndex: PROCESSOR_INDEX, chainId: 196, circuitId: comparator.id };
}

/**
 * Add the two awarded components through FabX circuit #24 with carry-in zero.
 * The block identifies the live read or, in snapshot mode, the saved netlist.
 */
export async function evaluateFieldScore(navigation, observation) {
  if (!Number.isInteger(navigation) || navigation < 0 || navigation > 60 ||
      !Number.isInteger(observation) || observation < 0 || observation > 40) {
    throw new RangeError('Field points must be integers: navigation 0–60, observation 0–40.');
  }
  const result = await evaluateInputs([hexByte(navigation) + hexByte(observation) + '00']);
  return {
    total: outputNumber(result.outputs[0]),
    mode: result.mode,
    blockNumber: result.block,
    blockHash: result.blockHash,
    blockUrl: result.blockUrl,
    rpc: result.rpc,
    contract: PROCESSOR,
    ...result.rounds[0]
  };
}

/**
 * Three stops selected by FabX circuit #24. Pass the full release catalog.
 * The date argument is a Date, a timestamp or an ISO date. All players use UTC.
 */
export async function getDailyTour(places, at = new Date(), { snapshotOnly = false } = {}) {
  const date = new Date(at).toISOString().slice(0, 10);
  const result = await evaluateInputs(calendarInputs(date), adder, snapshotOnly);
  const { rounds } = result;
  return {
    date,
    stops: selectStops(places, result.outputs),
    proof: {
      mode: result.mode,
      block: result.block,
      blockHash: result.blockHash,
      rpc: result.rpc,
      chainId: 196,
      factory: FACTORY,
      processor: PROCESSOR,
      processorIndex: PROCESSOR_INDEX,
      circuitId: CIRCUIT,
      circuitName: 'FAB-Genisis',
      input: rounds.map(round => round.input).join(', '),
      output: rounds.map(round => round.output).join(', '),
      rounds,
      explorerUrl: EXPLORER + '/address/' + PROCESSOR,
      blockUrl: result.blockUrl,
      snapshotTime: circuitSnapshot.blockTime
    }
  };
}
