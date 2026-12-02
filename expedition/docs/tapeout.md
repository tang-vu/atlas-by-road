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

From the repository root, run `node expedition/scripts/verify-field.mjs` with Node 24 or later. The check covers every destination's field note, all 2,501 accepted pairs of point values in the captured circuit and a daily tour during a simulated RPC outage.

Live mode requires matching processor registration and ABI-encoded answers from a public RPC. The browser compares each answer to a local replay of the 980-byte netlist. The proof exposes the responding RPC, block hash, processor, calldata and returned bytes. Daily reads send the date-derived vectors. A field-score read sends the two awarded point values and a zero carry input. Both use the same public contract addresses.

Two independent RPC URLs, `rpc.xlayer.tech` and `xlayer.drpc.org`, returned identical registration, circuit metadata and netlist at the snapshot block. Replaying the captured gates for all 131,072 possible input vectors gave the eight-bit sum plus carry for every vector. Both endpoints are queried concurrently with a shared 4.8-second timeout. If neither supplies a matching response, snapshot mode runs the stored gates on the supplied inputs and reports the netlist capture block. The player can still start a daily journey or read a field score. Route completion and collection live on the device.
