# Atlas by Road

## One sentence

Take the wheel, helm or cockpit on a journey through 46 real-world landmarks, with a new three-stop itinerary selected each day by a TapeOut circuit on X Layer.

## Product

A traveller can steer a boat between the limestone islands of Hạ Long Bay, drive the switchbacks of Sella Pass in the Dolomites, and fly over the Colorado River in the Grand Canyon. Real elevation, satellite imagery and orthophotography give every route a geographic footprint. A photo stop reveals an image taken there. Selected destinations have full spherical panoramas, and the photo-road experience follows a recorded street-level sequence. Travellers earn local passport stamps and can take home a postcard from their own viewpoint.

## Audience and distribution

Our initial audience is armchair travellers, geography teachers and people who enjoy driving simulators. A teacher can open a route on a classroom screen, then let students explore the same daily destinations on their phones. Geography clubs and travel communities can share the browser link directly. The core experience starts without an account or wallet.

## Why people return and pay

The shared daily tour and unfinished passport give travellers a reason to return. We propose keeping the open world free and selling optional narrated regional journeys designed with local guides. Travellers would pay for the guide’s stories and curated routes. Schools and museums could license themed tours with lesson material. These are proposed revenue streams.

## TapeOut integration

The game reads the TapeOut factory at `0x1f09daefa827f02cbb40967cc91b259763760761` on X Layer mainnet, chain 196. Processor 323 resolves to `0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6`. Three calls to circuit 24 on this FabX processor select three stops across different continents. The UTC date and catalog are shared inputs. The game shows the source block and links to the processor. Anyone can reproduce the route from the same inputs. An explicitly labelled replay of the captured circuit covers offline or unavailable RPCs. Passport stamps stay on the player’s device. [Implementation and reproducible calls](tapeout.md)

## Work built during TapeOut Accelerate

The starting repository contained the project concept. The team built the playable 3D client, three vehicle controls, travel routes and georeferenced terrain pipeline, street-level photo travel, destination photography, passport, postcard capture and daily TapeOut itinerary during the event. The FabX circuit is an existing ecosystem contribution credited in the application.

## Judge walkthrough

1. Open the game and choose **Bắt đầu hành trình** to launch the featured trip.
2. Hold W to accelerate and use A/D to steer. Select **Trợ lái** to follow the route and drag to look around. C changes camera. P captures a postcard.
3. Use **Ngắm cảnh** for real destination imagery. From the departure screen, **Lái qua ảnh thực địa** opens the camera-recorded road experience.
4. Select **Xem hành trình** under **TapeOut · X Layer**. Open the processor and source block, then drive the three selected stages.

[Game](https://atlas-by-road-expeditions.tang-vu.chatgpt.site) · [82-second demo](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/assets/demo.mp4) · [Judge overview](https://atlas-by-road-expeditions.tang-vu.chatgpt.site/entry.html) · [256 × 256 logo](atlas-by-road-logo.png) · [Official event](https://web3.okx.com/vi/xlayer/build-x-series) · [Submission form](https://forms.gle/EoDNbxQ65dev1wFd9)
