# Reproduce a daily journey or field score

Players on the same catalog release get the same three daily stops, including on devices without wallets. Each UTC day supplies three input vectors to FabX circuit **24.2.323.tape**. The three numbers returned by that circuit determine which destinations players visit. Other players can reproduce the route from the catalog, date and contract calls.

During a field mission, the same circuit totals the navigation and observation points. A teacher opening a shared result can repeat this calculation independently.

## Contracts and provenance

| Resource | X Layer mainnet, chain 196 |
| --- | --- |
| TapeOut factory | [0x1f09daefa827f02cbb40967cc91b259763760761](https://www.oklink.com/x-layer/evm/address/0x1f09daefa827f02cbb40967cc91b259763760761) |
| Processor returned by factory index 323 | [FAB-Genisis, 0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6](https://www.oklink.com/x-layer/evm/address/0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6) |
| Circuit | ID 24, 17 inputs, 9 outputs, 0 state bits, 140 NAND gates |
| Snapshot anchor | [Block 77,370,931](https://www.oklink.com/x-layer/evm/block/77370931), 2026-12-01 15:46:07 UTC |
| Block hash | `0x216986b0a8193eb59bb1e5bfa5a1c09ed6adcc4ed39484a919c4f39aea35c7d0` |
| Netlist SHA-256 | `7701ad9454b3e2e141b25ccc8fbf2e938031b6a0bae4f17847ff165af73d22a1` |

The project reuses the FabX processor's existing circuit. The game supplies calendar inputs for geographic selection and point inputs for grading a field mission. TapeKit publishes the factory address, and TAP-02 documents the gate format, encoding and read methods. [TapeKit network configuration](https://github.com/TapeOutProtocol/TapeKit/blob/main/kernel/src/config.js) · [TAP-02 contract interface](https://github.com/TapeOutProtocol/TAPs/blob/main/TAPs/TAP-02.md)

## Reproduce a route

Open **Kiểm chứng hành trình · Verify itinerary** on the daily-tour screen. The dated link contains the UTC day, receipt version, three expected output byte strings and three expected stop IDs. A receiving browser computes all six values again before comparing. The v1 continent groups and ID ordering are frozen in the client so adding destinations to the main atlas does not change old links. A later live read can use a different block. Download the JSON on either device to inspect that device's block hash, RPC, processor and full calldata. In snapshot mode the block identifies the saved netlist. The share link is a reproducibility check for public data and does not authenticate its sender.

1. Take the ASCII prefix `atlas-by-road/daily/v1/` followed by the ISO calendar date in UTC. Hash it with 32-bit FNV-1a using initial state 2166136261 and multiplier 16777619.
2. Advance xorshift32 once per stop, with left shift 13, unsigned right shift 17 and left shift 5. Pack bits 0–7, 8–15 and 16 as three separate bytes, in that order. These are two eight-bit values and one carry input.
3. At a single X Layer block, check the chain ID and read `factory.cpuAt(323)`. Call `processor.eval(24, packedBytes)` for all three inputs at that block. Each answer is a nine-bit integer in little-endian byte order.
4. Sort the released catalog by string ID. For each result, select index `result % candidates.length` and remove that stop. Candidates are the remaining places on unvisited continents whenever any are available.

The following values reproduce the three stops for 2026-12-01. They were read from X Layer at [block 77,371,107](https://www.oklink.com/x-layer/evm/block/77371107).

| Packed input | Packed output | Destination selector |
| --- | --- | --- |
| `0xc00901` | `0xca00` | 202 |
| `0x9dbb00` | `0x5801` | 344 |
| `0x2a1700` | `0x4100` | 65 |

With Foundry installed, these independent reads reproduce the processor address and first answer. To inspect the exact historical state, use `--block 77371107` with an archive-capable node.

```sh
cast call 0x1f09daefa827f02cbb40967cc91b259763760761 'cpuAt(uint256)(address)' 323 --rpc-url https://rpc.xlayer.tech
cast call 0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6 'circuitInfo(uint256)(uint32,uint32,uint32,uint32)' 24 --rpc-url https://rpc.xlayer.tech
cast call 0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6 'eval(uint256,bytes)(bytes)' 24 0xc00901 --rpc-url https://rpc.xlayer.tech
cast call 0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6 'netlist(uint256)(bytes)' 24 --rpc-url https://rpc.xlayer.tech
```

## Reproduce a field score

The first input byte contains navigation points (0–60), the second contains observation points (0–40), and the third is a zero carry-in. For example, 60 and 40 pack as `0x3c2800`. An X Layer read of that input at block 77,419,935 returned `0x6400`. The low byte `0x64` and zero carry give a total of **100**. [Example block](https://www.oklink.com/x-layer/evm/block/77419935)

```sh
cast call 0x1f09daefa827f02cbb40967cc91b259763760761 'cpuAt(uint256)(address)' 323 --rpc-url https://rpc.xlayer.tech --block 77419935
cast call 0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6 'eval(uint256,bytes)(bytes)' 24 0x3c2800 --rpc-url https://rpc.xlayer.tech --block 77419935
```

Use an archive-capable endpoint for historical calls. The point calculation can also be repeated at a current block. `evaluateFieldScore(navigation, observation)` in `dist/js/tapeout.js` returns the decoded total, mode, block number and hash, explorer URL, responding RPC, processor address, packed input, packed output and full calldata. The function rejects values outside the two integer ranges.

The read verifies the arithmetic for the supplied points. The learner's browser records the driving and answer data from which those points are awarded. A read-only score check creates no transaction, signature or on-chain record of who drove.

## Connectivity and verification

### Reproduce a class decision with comparator 81

The teacher selects a percentage. The browser takes the ceiling of total reports × percentage / 100, and sends the correct count and required count as unsigned hexadecimal digits, most significant first. GC-036 compares signed four-bit numbers. Flipping each digit's sign bit preserves the unsigned ordering. The low nibble contains the converted correct count and the high nibble contains the converted required count. Returned comparison codes are `01` (less), `02` (equal) and `04` (greater). The first unequal pair decides the result. Equality meets the target.

The sample's 3 correct versus 6 required packs as `0xeb` and yields `0x01`. A live read at block 77,442,376 confirmed the result. The 28 NAND gates are anchored at block 77,441,556, hash `0x2a241ac0cdefeeb3b4fee63398320e6bf718acccae6de91ee6e7b91848535c88`. The 196-byte netlist SHA-256 is `db6fe3cbb92a035e3ed8441548f93f471ef96184a0fdc5a5ab121852f95cbf31`. The shared receipt contains answer counts and the teacher's target. A receiver can verify the comparison; the originating browser supplies the counts. [Reference block](https://www.oklink.com/x-layer/evm/block/77441556)

```sh
cast call 0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6 'eval(uint256,bytes)(bytes)' 81 0xeb --block 77442376 --rpc-url https://rpc.xlayer.tech
```

#### Check a downloaded decision independently

Open a class decision, choose **Tải dữ liệu kiểm chứng**, and save the JSON next to the [standalone Node verifier](../dist/assets/verify-decision.mjs). Node 22 or later runs it without installing packages. [Download the verifier from the game](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/assets/verify-decision.mjs)

```sh
node verify-decision.mjs atlas-quyet-dinh-ha-long-bay.json
```

The verifier independently calculates the correct count from the three vote counts and the v1 answer key. The key is embedded in the script so a different answer in a receipt cannot change the calculation. Its source is the released UTF-8 field notes, SHA-256 `9caa16126d186ab6bc9e382d9d389a806fbd2ef608a0a7fa33dc6a610a6d1dab` after normalising line endings to LF. The group label (`sample` or `class`), votes, target and original RPC label are supplied by the sender. A consistent receipt can reproduce a teaching decision without establishing who submitted the votes or whether a class attended. [Released field notes](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/data/field-notes.json)

For a live receipt, the verifier checks the canonical hash at its recorded block number. It reads the factory registration, circuit dimensions, netlist and every reconstructed comparator call using that exact hash. A later matching block does not satisfy this check. A snapshot receipt is always labelled as a replay, even when an RPC corroborates its historical anchor.

Exit code **0** means the check matched at the level printed. **1** means the file, its arithmetic, contract metadata or chain evidence failed validation. **2** means the network check was inconclusive, for example because a provider pruned that block's state. Supply `--rpc <archive-RPC-URL>` to use an X Layer endpoint that supports hash-pinned historical calls. With `--offline`, a matching snapshot returns 0 and a live receipt returns 2.

From the repository root, run `node expedition/scripts/verify-field.mjs` with Node 24 or later. The check covers every destination's field note, all 2,501 accepted pairs of point values in the captured circuit and a daily tour during a simulated RPC outage.

Live mode requires matching processor registration and ABI-encoded answers from a public RPC. The browser compares each answer to a local replay of the 980-byte netlist. The proof exposes the responding RPC, block hash, processor, calldata and returned bytes. Daily reads send the date-derived vectors. A field-score read sends the two awarded point values and a zero carry input. Both use the same public contract addresses.

Two independent RPC URLs, `rpc.xlayer.tech` and `xlayer.drpc.org`, returned identical registration, circuit metadata and netlist at the snapshot block. Replaying the captured gates for all 131,072 possible input vectors gave the eight-bit sum plus carry for every vector. Both endpoints are queried concurrently with a shared 4.8-second timeout. If neither supplies a matching response, snapshot mode runs the stored gates on the supplied inputs and reports the netlist capture block. The player can still start a daily journey or read a field score. Route completion and collection live on the device.

## Verify a daily challenge course

A daily race invitation carries the course source shown when the link was shared. Its two-player result keeps the same source mode, block number, canonical hash and original RPC label. The match page reconstructs both scores from six pins on the device. **Check the recorded block** independently checks the three course outputs at that height. The December 2 example pairs the captured course receipt with six illustrative guesses. [Open the worked match](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/match.html?lang=en&sample=daily)

The browser verifier opens the exact receipt from a completed daily challenge, the daily tour panel, a downloaded JSON file or a shared receipt link. For each stop it shows the circuit input, output and index in the sorted pool of eligible places. Local replay also works with the downloaded offline atlas. The historical check sends read-only calls to the two configured X Layer RPCs and shows each provider’s result. A replay receipt keeps its snapshot label even when a provider corroborates the capture block. [Check the 2 December sample in a browser](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/verify-course.html?lang=en&sample=1)

Download the course JSON from the dated itinerary's verification panel and place it beside the standalone verifier. With Node.js 22 or later, run the command below. The verifier reconstructs the date-derived inputs, replays the adder, selects the three places in catalog order, then checks the registration and the three contract results at the recorded block hash. A score from a player is a separate local result. [Download the verifier](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/assets/verify-course.mjs) · [Download the 2 December sample](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/assets/daily-course-2026-12-02.json)

```sh
node verify-course.mjs daily-course-2026-12-02.json
```

The sample was captured at X Layer block 77,452,048. Both public endpoints returned `0xe200`, `0xb500` and `0xd400` for the three calls. A missing archive read returns exit 2. Snapshot receipts identify their original replay mode.
