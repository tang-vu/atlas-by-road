# Atlas by Road

Atlas by Road gives Vietnamese geography teachers a field exercise they can run in one lesson. Pairs survey a real route, examine an on-location photograph and send back a result link. The teacher can see which features the class recognised and which answers deserve discussion. [Play a Hạ Long mission](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?field=ha-long-bay&group=DEMO) · [Inspect a read-only sample class with synthetic responses](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?classroom=sample)

## A lesson at Hạ Long Bay

The teacher chooses Hạ Long and shares one group link. One student steers the boat and another observes the rock towers. After 70 metres they inspect a photograph, choose the rock type and read the explanation and its source. Students can use a 3D cockpit or a 2D satellite map. An offline pack makes the 2D routes and field questions available on devices prepared before the lesson.

Each pair returns a report link through the class's usual channel. The teacher imports the links together. The ledger identifies duplicates and shows how many reports chose each answer. The teacher can revisit the photograph, discuss what distinguishes limestone from basalt, and export the results. Geography questions, images and routes are available at all 46 destinations. [Teacher desk](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?classroom=1) · [Printable 10–15 minute lesson](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/field-guide.html)

## Who would pay, and why they might come back

The proposed buyer is a school geography department. We would keep the atlas and introductory exercise free and sell regional teaching units with a sequence of missions, local-guide narration and discussion material. A department could use the same unit across several classes. For a teacher, the reason to assign a second trip is concrete. After studying limestone towers in Hạ Long, the class can investigate landforms elsewhere and compare what they saw. Repeat use, willingness to pay and pricing are hypotheses awaiting a real pilot.

Our first acquisition experiment would recruit six Vietnamese geography teachers through subject-teacher groups. Give each teacher the free lesson and ask them to run it with one class. The pilot form records invited pairs and preparation minutes. Compare the number of imported reports with the number of pairs invited, and ask each teacher to record feedback and whether they assigned a second trip within two weeks. The ledger counts submitted attempts, so we ask for one report per pair. A teacher can download an aggregate debrief.

A proposed threshold for a follow-up is four of the six invited teachers running a lesson and two assigning a second. If teachers repeat, offer their department heads a paid regional-unit trial and ask for a purchase decision. If few repeat, use the preparation times and feedback to decide what to change before recruiting again. These figures are experiment targets. The sample ledger contains synthetic data.

### Vietnamese pilot invitation

> Thầy/cô có muốn thử một hoạt động Địa lý 10–15 phút ở vịnh Hạ Long với một lớp không? Hai học sinh dùng chung một thiết bị. Một bạn lái thuyền, bạn kia quan sát ảnh để giải thích các tháp đá. Thầy/cô có thể xem sổ minh họa trước. Sau tiết học, nếu thuận tiện, thầy/cô gửi lại tệp tổng kết dạng văn bản và cho biết điều gì khiến thầy/cô muốn hoặc chưa muốn giao chuyến thứ hai. Tệp chỉ ghi số lượt và phản hồi của thầy/cô. [Xem sổ minh họa](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?classroom=sample) · [Mở bàn giáo viên](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?classroom=1)

## What FabX verifies

On X Layer mainnet (chain 196), the browser reads the TapeOut factory at `0x1f09daefa827f02cbb40967cc91b259763760761`. Its processor index 323 resolves to FabX at `0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6`. Two parts of the product call circuit 24.

- **Daily itinerary.** The UTC date supplies three packed inputs. The browser reads three outputs at the same block and uses them to select stops on different continents. A dated share link lets a second browser repeat the computation for the same date and catalog release. The receipt exposes the input/output pairs and the source block. [Open the daily tour](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?tour=daily)
- **Student report.** The learner's browser supplies the surveyed route, manual distance and answer choice. Opening the report in another browser derives up to 60 navigation points and either 0 or 40 observation points. The circuit adds those two values. For example, 60 + 40 packs as `0x3c2800` and yields `0x6400`, a total of 100. An independent reader can reproduce the arithmetic. The travel measurements and answer choice remain browser-reported. [Example read at block 77,419,935](https://www.oklink.com/x-layer/evm/block/77419935)

Live mode checks the chain, factory registration and returned ABI bytes against a local replay. If public RPCs fail, the client labels the result as a snapshot replay and displays the block at which the netlist was captured. Opening the same inputs later may give a different live block with the same outputs. Teachers and learners can make these read-only checks without a wallet. The class ledger stays in the teacher's browser. [Contract addresses, captured netlist and reproducible calls](tapeout.md)

## Judge walkthrough

For a one-click check, the December 2 route was read from X Layer at block 77,438,423. The saved outputs are `0xe200`, `0xb500` and `0xd400`. Opening the example recomputes the route and compares all three outputs and stop IDs. [Reproduce the December 2 itinerary](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?tour=2026-12-02&receipt=v1.e200.b500.d400.twelve-apostles.mont-saint-michel.table-mountain) · [Reference block](https://www.oklink.com/x-layer/evm/block/77438423)

1. Open the student mission. Choose **Bản đồ vệ tinh 2D** and **Bắt đầu khảo sát**. Hold W or the on-screen accelerator. At 70 metres open the observation sheet and answer the question. Copy the result link into a second browser, then inspect the FabX input, output, block and read mode. [Play the mission](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?field=ha-long-bay&group=DEMO)
2. Read the sample ledger and compare the response counts. To run a real pilot, create a trip in the teacher desk and open its group link as a learner. Return that group's reports, import them into **Sổ kết quả**, enter the pilot observations and download the debrief. [Sample class](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?classroom=sample) · [Start a real class](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?classroom=1)
3. Open today's itinerary, inspect its three circuit reads and follow the dated link in another browser. Compare inputs, outputs and stops. You can then drive the three stages. [Daily itinerary](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?tour=daily)

## Work built during TapeOut Accelerate

The repository began with a concept README. During the event we built the terrain pipeline, three vehicle systems, 46 routes, the classroom and offline 2D experiences, the photo drives, passport and postcards, and both FabX integrations. The classroom ledger and pilot debrief connect a short student mission to a teacher's next lesson. The FabX circuit is an existing ecosystem contribution. Geographic datasets, photography and vehicle assets retain their own licences. [Geographic and vehicle credits](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/data-credits.html) · [Photo credits](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/credits.html)

[Judge overview](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/entry.html) · [Narrated demo](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/assets/demo.mp4) · [World atlas](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/#atlas) · [256 × 256 logo](atlas-by-road-logo.png) · [Official event criteria](https://web3.okx.com/xlayer/build-x-series) · [Submission form](https://forms.gle/EoDNbxQ65dev1wFd9)
