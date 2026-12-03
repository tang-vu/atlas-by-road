const arid = new Set([
  "sossusvlei",
  "pyramids",
  "uluru",
  "delicate-arch",
  "grand-canyon",
  "petra",
  "ait-benhaddou",
  "salar-uyuni",
  "bagan",
]);
const maritime = new Set([
  "milford-sound",
  "geirangerfjord",
  "lemaire-channel",
  "perito-moreno",
  "gullfoss",
  "giants-causeway",
  "twelve-apostles",
  "mont-saint-michel",
]);
const day = {
  sky: "sky.webp",
  yaw: Math.PI,
  sun: [-0.534, 0.751, -0.389],
  strength: 1.65,
  fill: 1.0,
  haze: 0xc0cdd4,
  density: 1.18,
};
const clear = {
  sky: "clear-sky.webp",
  yaw: 0,
  sun: [-0.574, 0.679, -0.455],
  strength: 2.15,
  fill: 0.93,
  haze: 0xd5d3c8,
  density: 0.88,
};
const overcast = {
  sky: "overcast-sky.webp",
  yaw: 0,
  sun: [-0.722, 0.384, -0.576],
  strength: 0.7,
  fill: 1.35,
  haze: 0xbac9cc,
  density: 1.58,
};
const evening = {
  sky: "golden-sky.webp",
  yaw: 0,
  sun: [-0.789, 0.168, 0.591],
  strength: 2.2,
  fill: 0.95,
  haze: 0xd6b99c,
  density: 1.32,
};
export function daylight(id, golden) {
  return golden
    ? evening
    : arid.has(id)
      ? clear
      : maritime.has(id)
        ? overcast
        : day;
}
