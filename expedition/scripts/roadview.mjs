// Run with Node 22+ and ImageMagick 7. A normal run reuses existing frames.
// Pass --refresh to download and rebuild every photograph.
// Pass --index-only to rebuild the card index from the bundled routes offline.
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const origin = 'https://panoramax.openstreetmap.fr';
const captures = [
  { id: 'sella-pass', title: 'Đường đèo Sella', area: 'Dolomites, Ý',
    collection: 'cd4ef08d-1b02-47b1-aca7-8d43311b07f5', start: 449, end: 531,
    projection: 'perspective', width: 1440, quality: 75, asset: 'sd' },
  { id: 'niagara', title: 'Đường ven sông Niagara', area: 'New York, Hoa Kỳ',
    collection: '20971eb1-5e72-4d4c-9460-3c1bf22de393', start: 1032, end: 1094,
    projection: 'equirectangular', width: 2880, quality: 74, asset: 'hd' }
];

async function get(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(45000)});
      if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + url);
      return response;
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 350 * attempt));
    }
  }
}

function distance(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

async function readRoute(spec) {
  const collectionUrl = origin + '/api/collections/' + spec.collection;
  const catalog = await (await get(collectionUrl)).json();
  const items = await (await get(collectionUrl + '/items?limit=' + spec.end)).json();
  const features = items.features.filter(f => {
    const rank = f.properties['geovisio:rank_in_collection'];
    return rank >= spec.start && rank <= spec.end;
  }).sort((a, b) => a.properties['geovisio:rank_in_collection'] - b.properties['geovisio:rank_in_collection']);
  if (features.length !== spec.end - spec.start + 1) throw new Error('Incomplete sequence ' + spec.id);
  const license = features[0].links.find(link => link.rel === 'license').href;
  const author = catalog.providers.find(provider => provider.roles.includes('producer')).name;
  const frames = [];
  let traveled = 0;
  for (const item of features) {
    const p = item.properties;
    if (catalog.license !== 'CC-BY-SA-4.0' || p.license !== catalog.license ||
      !item.providers.some(provider => provider.name === author) || !p.datetime) {
      throw new Error('Review changed attribution for ' + item.id);
    }
    const pano = p['pers:interior_orientation']?.field_of_view === 360;
    if (pano !== (spec.projection === 'equirectangular')) throw new Error('Unexpected projection ' + item.id);
    const [lon, lat] = item.geometry.coordinates;
    const rank = p['geovisio:rank_in_collection'];
    const frame = {
      image: 'assets/roadview/' + spec.id + '/' + rank + '.webp',
      lat, lon, heading: p['view:azimuth'], distanceMeters: 0,
      rank, capturedAt: p.datetime,
      sourceUrl: origin + '/#focus=pic&pic=' + item.id + '&seq=' + spec.collection,
      stacUrl: collectionUrl + '/items/' + item.id,
      downloadUrl: item.assets[spec.asset].href
    };
    if (!Number.isFinite(frame.heading)) throw new Error('Missing heading ' + item.id);
    if (frames.length) {
      const delta = distance(frames.at(-1), frame);
      if (delta < 0.5) continue; // A stopped camera would add no new position to the drive.
      if (delta > 40) throw new Error('Discontinuous track at ' + item.id + ' (' + delta + ' m)');
      traveled += delta;
    }
    frame.distanceMeters = Math.round(traveled * 10) / 10;
    frames.push(frame);
  }
  return {
    id: spec.id, title: spec.title, area: spec.area, projection: spec.projection,
    author, license: 'CC BY-SA 4.0', licenseUrl: license, source: 'Panoramax · OpenStreetMap France',
    sequenceUrl: frames[0].sourceUrl, collectionUrl,
    attribution: '© ' + author + ' · Panoramax · CC BY-SA 4.0',
    changes: 'Ảnh được thu nhỏ, chuyển sang định dạng WebP và loại bỏ siêu dữ liệu nhúng. Các bản ảnh này được phân phối theo CC BY-SA 4.0.',
    distanceMeters: frames.at(-1).distanceMeters, frames
  };
}

async function encode(frame, spec) {
  const target = join(dist, frame.image);
  if (!process.argv.includes('--refresh') && existsSync(target)) return;
  const buffer = Buffer.from(await (await get(frame.downloadUrl)).arrayBuffer());
  const pending = target + '.pending.webp';
  try {
    await new Promise((resolve, reject) => {
      const child = spawn('magick', ['-limit','thread','1','jpeg:-','-strip','-resize',
        spec.width + 'x','-quality', String(spec.quality),'-define','webp:method=2',pending],
        {stdio:['pipe','ignore','inherit'], windowsHide:true});
      child.on('error', reject);
      child.stdin.on('error', reject);
      child.on('close', code => code === 0 ? resolve() : reject(new Error('Encoding failed ' + frame.image)));
      child.stdin.end(buffer);
    });
    await rename(pending, target);
  } finally {
    await rm(pending, {force:true});
  }
}

const routeFile = join(dist, 'data/roadview.json');
let routes;
if (process.argv.includes('--index-only')) {
  routes = JSON.parse(await readFile(routeFile, 'utf8'));
} else {
  routes = {};
  for (const spec of captures) {
    const route = await readRoute(spec);
    await mkdir(dirname(join(dist, route.frames[0].image)), {recursive:true});
    let next = 0;
    await Promise.all(Array.from({length:4}, async () => {
      while (next < route.frames.length) await encode(route.frames[next++], spec);
    }));
    routes[spec.id] = route;
    console.log(route.id, route.frames.length + ' photos', route.distanceMeters + ' m');
  }
  await writeFile(routeFile, JSON.stringify(routes, null, 2) + '\n');
}

const index = {};
const convert=promisify(execFile);
for (const [id, route] of Object.entries(routes)) {
  const { title, projection, distanceMeters, frames } = route;
  const frame=frames[Math.floor(frames.length*0.4)];
  const cover='assets/roadview/'+id+'/card.webp';
  await convert('magick',[join(dist,frame.image),'-resize','640x>','-strip','-quality','78',join(dist,cover)],{windowsHide:true});
  index[id] = { title, projection, distanceMeters, cover };
}
await writeFile(join(dist, 'data/roadview-index.json'), JSON.stringify(index) + '\n');
