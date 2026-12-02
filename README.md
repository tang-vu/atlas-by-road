# Atlas by Road

Students can record a prediction before surveying a route. The teacher sees how often answers changed in either direction among attempts that supplied both answers. Each class decision can be independently checked at its X Layer block using a standalone Node.js verifier. One two-session unit is available free, and teachers can privately review a proposed three-unit department licence. [Try the judge walkthrough](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/entry.html) · [Review the proposed licence](https://atlas-teacher-feedback.tang-vu.chatgpt.site/?offer=geo3-v1)

*Pick a place on the globe. Take the scenic route.*

Teachers can now collect reports by scanning student QR codes or selecting several screenshots. In the ledger, set a target percentage to decide whether to revisit a question and reproduce the result on a second device using FabX comparator 81. The paired Hạ Long and Mount Fuji lessons include a printable transfer task. [Teaching unit](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/landforms-unit.html) · [Class decision example](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/#decision=1.sample.ha-long-bay.5.3.0.75.review)

Teachers can opt in to send aggregate pilot feedback directly to the project. The responder reviews the counts and can edit or withdraw that submission on the same device. Only the site owner can read the inbox. [Teacher feedback](https://atlas-teacher-feedback.tang-vu.chatgpt.site/) · [Owner inbox](https://atlas-teacher-feedback.tang-vu.chatgpt.site/owner)

Run a 10–15 minute geography lesson in Vietnamese. Give each pair the Hạ Long boat route, compare what they saw in the rock towers and use the class ledger to decide what to teach next. The example class contains eight illustrative reports. A real teacher can record preparation time, export an aggregate debrief and see how many reports return from a second trip. [Judge walkthrough and video](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/entry.html) · [Sample class](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?classroom=sample)

Atlas by Road is a Vietnamese-language browser travel game. Drive a Ferrari 458 through the Dolomites, steer a bowrider between Hạ Long’s limestone islands or fly a Cessna 172P over the Grand Canyon. All 46 destinations have local elevation, imagery, photographs and a route. The world map covers seven continents, including the Antarctic Peninsula.

Teachers can [create a field trip](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?classroom=1) at any destination. Learners drive a short transect and answer a sourced geography question. Their shareable result opens independently on the teacher's device, where it can be added to a class ledger and exported as CSV. The FabX adder recomputes the score from browser-reported observations. [Printable lesson](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/field-guide.html)

In the [class ledger](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/?classroom=1&ledger=), choose **Nhập nhiều phiếu** to paste the class's report links together. The preview counts new and duplicate reports and identifies lines with conflicting records or a different trip. Save the new reports once to see the mean score and answer counts for each geography question. **Xuất liên kết (.txt)** saves the selected reports for import on another device. The same workflow works with the offline atlas.

## Plan a trip and take it offline

Open **Bản đồ**, filter by continent or vehicle, then select a destination and choose **Thêm vào lịch trình**. In **Lịch trình của tôi**, reorder the stops, start driving, or share the itinerary by link. Travellers can preview it before adopting it. Completed stages are saved on the device so the next visit can start at the next stop.

Select **Bản đồ vệ tinh 2D** before departure to follow the measured route over local imagery. Hold W or the touch accelerator to travel, use S to brake, and press C to switch between a close view and the entire route. All 46 routes support postcards, passport stamps, daily tours and classroom observations in this mode. The 3D cockpit offers the same map option when the renderer cannot start.

For a trip without connectivity, open **Hộ chiếu → Atlas ngoại tuyến** while online and download the roughly 29 MB pack on each device. Wait for the ready message. The pack includes 2D maps, location photos, the printable lesson and field questions. Open the game or a previously received class link on the same browser. Field reports use the bundled FabX circuit during an outage and can be shared once connected. The 3D models, films and street-photo sequences stream separately when online. Offline storage requires HTTPS or localhost.

Choose daylight or golden hour before departure. Sun, scenery reflections and water highlights follow the selected light. C cycles through the chase camera, cockpit and a sightseeing camera on the hood, bow or wing. Each vehicle has its own procedural engine and airflow or spray sounds that respond to driving input.

## Play locally

From this repository, run the static server and open the printed address. The 3D cockpit uses WebGL 2.

```sh
python -m http.server 4179 --bind 127.0.0.1 --directory expedition/dist
```

Open [the local game](http://127.0.0.1:4179). The game client is buildless. The terrain, satellite imagery, photographic textures, models, fonts and renderer are bundled with it. Live TapeOut reads use the public X Layer RPC.

## Controls

| Action | Keyboard or gesture |
| --- | --- |
| Accelerate or brake | W / S or up / down |
| Steer | A / D or left / right |
| Climb or descend in the aircraft | R / F |
| Look around | Drag the scene |
| Zoom the exterior camera | Mouse wheel or pinch |
| Cycle camera views or toggle the 2D route overview | C |
| Save a postcard | P |
| Pause, recover the route or leave | Esc |

The touch controls expose steering, throttle, brake and aircraft altitude. **Trợ lái** follows the route while you look around. **Ngắm cảnh** opens an actual on-location photograph or a spherical panorama. Finish a route to earn a passport stamp. The passport and latest eight postcards are saved in this browser.

## World and daily tour

The 12 road drives follow OpenStreetMap geometry. Six cruises traverse coastal or fjord waters. The other 28 routes are flights over real relief. Each scene records its imagery sources, geographic extent and route coordinates. Trees, local surface detail, traffic, water, sky and vehicles are rendered additions. The resolution of the underlying terrain differs by location. [World data and credits](expedition/dist/data-credits.html) · [Photography credits](expedition/dist/credits.html)

The daily three-stop itinerary is computed using FabX processor 323, circuit 24 on X Layer mainnet. The client shows its source block and verifies the returned circuit outputs against a captured netlist. The daily read also works in snapshot mode during an RPC outage. [Contract, netlist and verification details](expedition/docs/tapeout.md)

After changing the client or offline assets, run `node expedition/scripts/offline-pack.mjs` to refresh the pack version. Check the release data with `node expedition/scripts/offline-pack.mjs --check`, `node expedition/scripts/verify-travel.mjs` and `node expedition/scripts/verify-field.mjs` (Node 24+).

At Giza the road passes the three principal pyramids. The Agra flight crosses the gardens and banks past the Taj Mahal. The building meshes use OpenStreetMap footprints and height tags, with representative limestone courses, marble facades and dome profiles. The downloadable source extracts include the OSM object IDs and versions. [Building data and attribution](expedition/dist/data-credits.html)

## Hackathon

The game was developed for the 2026 X Layer TapeOut Accelerate event. The repository began with a concept README. The working renderer, input and vehicle systems, world dataset, road-photo experience, passport and circuit integration were added during the event. [Event](https://web3.okx.com/vi/xlayer/build-x-series) · [Submission copy](expedition/docs/submission.md)
