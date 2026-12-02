import { circuitSnapshot } from './tapeout-circuit.js';

const FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
const PROCESSOR = '0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6';
const PROCESSOR_INDEX = 323;
const CIRCUIT = 24;
const EXPLORER = 'https://www.oklink.com/x-layer/evm';
const ENDPOINTS = ['https://rpc.xlayer.tech', 'https://xlayer.drpc.org'];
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

// Only this fixed, 140-gate combinational NAND circuit is replayed locally.
const gates = circuitSnapshot.netlist.match(/.{14}/g).map(record => {
  if (!record.startsWith('00')) throw new Error('Unsupported gate in FabX snapshot');
  return [parseInt(record.slice(2, 8), 16), parseInt(record.slice(8, 14), 16)];
});

function replay(input) {
  const [a, b, carry] = input.match(/../g).map(byte => parseInt(byte, 16));
  const packed = a | (b << 8) | (carry << 16);
  const signals = [0, 1];
  for (let bit = 0; bit < 17; bit++) signals.push((packed >>> bit) & 1);
  for (const [left, right] of gates) {
    signals.push(1 ^ (signals[left] & signals[right]));
  }
  const number = signals.slice(-9).reduce((sum, bit, index) => sum | (bit << index), 0);
  return hexByte(number & 255) + hexByte(number >>> 8);
}

function evalCall(input) {
  return {
    to: PROCESSOR,
    data: '0x934d06ea' + abiWord(CIRCUIT) + abiWord(64) + abiWord(3) + input.padEnd(64, '0')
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

async function readCircuit(url, inputs, expected, signal) {
  const [chain, head] = await rpcBatch(url, [
    ['eth_chainId', []],
    ['eth_getBlockByNumber', ['latest', false]]
  ], signal);
  if (BigInt(chain) !== 196n || !/^0x[0-9a-f]{64}$/i.test(head.hash)) {
    throw new Error('Unrecognized X Layer response');
  }
  const factoryCall = { to: FACTORY, data: '0x4bc7cbbd' + abiWord(PROCESSOR_INDEX) };
  const [registered, ...answers] = await rpcBatch(url, [
    ['eth_call', [factoryCall, head.number]],
    ...inputs.map(input => ['eth_call', [evalCall(input), head.number]])
  ], signal);
  if (registered.toLowerCase() !== '0x' + PROCESSOR.slice(2).padStart(64, '0')) {
    throw new Error('Unexpected TapeOut processor');
  }
  const outputs = answers.map((answer, index) => {
    const encoded = '0x' + abiWord(32) + abiWord(2) + expected[index].padEnd(64, '0');
    if (answer.toLowerCase() !== encoded) throw new Error('FabX circuit result differs from snapshot');
    return answer.slice(130, 134).toLowerCase();
  });
  return { outputs, block: Number(BigInt(head.number)), blockHash: head.hash, mode: 'live', rpc: url };
}

function outputNumber(hex) {
  return parseInt(hex.slice(0, 2), 16) + 256 * parseInt(hex.slice(2), 16);
}

// Release 1 uses these stable continent groups. Future catalog additions and
// translated place names must not change the itinerary in a teacher's link.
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

export function tourReceipt(tour) {
  const outputs = tour.proof.rounds.map(round => round.output.slice(2));
  return ['v1', ...outputs, ...tour.stops.map(place => place.id)].join('.');
}

async function evaluateInputs(inputs) {
  const expected = inputs.map(replay);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4800);
  let result;
  try {
    result = await Promise.any(ENDPOINTS.map(url => readCircuit(url, inputs, expected, controller.signal)));
  } catch {
    result = {
      outputs: expected,
      mode: 'snapshot',
      block: circuitSnapshot.block,
      blockHash: circuitSnapshot.blockHash,
      rpc: null
    };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  const rounds = inputs.map((input, i) => ({
    input: '0x' + input,
    output: '0x' + result.outputs[i],
    calldata: evalCall(input).data
  }));
  return { ...result, rounds, blockUrl: EXPLORER + '/block/' + result.block };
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
export async function getDailyTour(places, at = new Date()) {
  const date = new Date(at).toISOString().slice(0, 10);
  const result = await evaluateInputs(calendarInputs(date));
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
