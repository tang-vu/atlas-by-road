# Atlas by Road

*Pick a place on the globe. Take the scenic route.*

Atlas by Road is a Vietnamese-language browser travel game. Drive a Ferrari 458 through the Dolomites, steer a bowrider between Hạ Long’s limestone islands or fly a Cessna 172P over the Grand Canyon. All 46 destinations have local elevation, imagery, photographs and a route. The world map covers seven continents, including the Antarctic Peninsula.

## Play locally

From this repository, run the static server and open the printed address in a WebGL 2 browser.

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
| Toggle cockpit and chase views | C |
| Save a postcard | P |
| Pause, recover the route or leave | Esc |

The touch controls expose steering, throttle, brake and aircraft altitude. **Trợ lái** follows the route while you look around. **Ngắm cảnh** opens an actual on-location photograph or a spherical panorama. Finish a route to earn a passport stamp. The passport and latest eight postcards are saved in this browser.

## World and daily tour

The 12 road drives follow OpenStreetMap geometry. Six cruises traverse coastal or fjord waters. The other 28 routes are flights over real relief. Each scene records its imagery sources, geographic extent and route coordinates. Trees, local surface detail, traffic, water, sky and vehicles are rendered additions. The resolution of the underlying terrain differs by location. [World data and credits](expedition/dist/data-credits.html) · [Photography credits](expedition/dist/credits.html)

The daily three-stop itinerary is computed using FabX processor 323, circuit 24 on X Layer mainnet. The client shows its source block and verifies the returned circuit outputs against a captured netlist. The daily read also works in snapshot mode during an RPC outage. [Contract, netlist and verification details](expedition/docs/tapeout.md)

At Giza the road passes the three principal pyramids. The Agra flight crosses the gardens and banks past the Taj Mahal. The building meshes use OpenStreetMap footprints and height tags, with representative limestone courses, marble facades and dome profiles. The downloadable source extracts include the OSM object IDs and versions. [Building data and attribution](expedition/dist/data-credits.html)

## Hackathon

The game was developed for the 2026 X Layer TapeOut Accelerate event. The repository began with a concept README. The working renderer, input and vehicle systems, world dataset, road-photo experience, passport and circuit integration were added during the event. [Event](https://web3.okx.com/vi/xlayer/build-x-series) · [Submission copy](expedition/docs/submission.md)
