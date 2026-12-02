import {readPhotoView} from './photo-view.js';
/**
 * Atlas camera pack v1 is a single-disk, store-only ZIP. Its UTF-8 manifest is
 * {format:"atlas-by-road/photo-album",version:1,photos:[{id,date,file},…]}.
 * The photos array gives album order. Each file is the original JPEG or PNG at
 * photos/01.jpg through photos/32.png, with a matching two-digit ordinal.
 * A UTC date normalizes to ISO milliseconds; an empty date means undated.
 * V1 uses ordinary files with ASCII paths, no ZIP extras, comments or descriptors.
 * A pack holds 1–32 stills, at most 2 MiB each and 32 MiB including ZIP overhead.
 * Version 2 adds a view field to each manifest row (a local game viewpoint or null).
 * Image dimensions are limited to 8,192 per axis and 16,000,000 pixels overall.
 */
const FORMAT = "atlas-by-road/photo-album";
const MANIFEST = "atlas-album.json";
const MAX_CARDS = 32;
const MAX_IMAGE = 2 * 1024 * 1024;
const MAX_ARCHIVE = 32 * 1024 * 1024;
const MAX_MANIFEST = 16 * 1024;
const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let value = i;
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value >>> 0;
});

function check(ok, message) {
  if (!ok) throw new Error("Atlas photo pack: " + message);
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

function checkId(id, validIds) {
  check(typeof id === "string" && id.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id), "invalid place ID");
  if (validIds) check(validIds.has(id), "unknown place ID");
}

function normalizeDate(date) {
  if (date === "") return "";
  const match = typeof date === "string" && /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?Z$/.exec(date);
  check(match, "invalid UTC date");
  const canonical = match[1] + "." + (match[2] || "").padEnd(3, "0") + "Z";
  const time = Date.parse(canonical);
  check(Number.isFinite(time) && new Date(time).toISOString() === canonical, "invalid calendar date");
  return canonical;
}

function fileName(index, ext) {
  return "photos/" + String(index + 1).padStart(2, "0") + "." + ext;
}

function checkDimensions(width, height) {
  check(width > 0 && height > 0 && width <= 8192 && height <= 8192 && width * height <= 16000000,
    "image dimensions exceed album limits or are invalid");
}

function checkPNG(view, bytes) {
  check(bytes.length >= 45 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452, "invalid PNG header");
  checkDimensions(view.getUint32(16), view.getUint32(20));
  let hasImage = false;
  for (let at = 8; at + 12 <= bytes.length;) {
    const size = view.getUint32(at);
    const type = view.getUint32(at + 4);
    const end = at + 12 + size;
    check(end <= bytes.length && crc32(bytes.subarray(at + 4, end - 4)) === view.getUint32(end - 4),
      "invalid PNG chunk");
    check((type !== 0x49484452 || at === 8) && type !== 0x6163544c, "expected a single PNG frame");
    if (type === 0x49444154 && size > 0) hasImage = true; // IDAT
    if (type === 0x49454e44) { // IEND
      check(size === 0 && hasImage && end === bytes.length, "invalid PNG ending");
      return;
    }
    at = end;
  }
  check(false, "incomplete PNG");
}

function checkJPEG(view, bytes) {
  check(bytes.length >= 4 && view.getUint16(0) === 0xffd8, "invalid JPEG header");
  let at = 2, hasFrame = false, hasScan = false, inScan = false;
  while (at < bytes.length) {
    if (inScan) at = bytes.indexOf(0xff, at); // skip entropy-coded data
    check(at >= 0 && bytes[at] === 0xff, "invalid JPEG marker");
    while (bytes[at] === 0xff) at++;
    const marker = bytes[at++];
    if (inScan && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) continue;
    if (marker === 0xd9) {
      check(hasScan && at === bytes.length, "invalid JPEG ending");
      return;
    }
    inScan = false;
    check(marker >= 0xc0 && marker !== 0xd8 && marker !== 0xdc && at + 2 <= bytes.length,
      "unsupported or incomplete JPEG marker");
    const size = view.getUint16(at);
    check(size >= 2 && at + size <= bytes.length, "invalid JPEG segment");
    // SOF markers in C0–CF exclude Huffman tables (C4), extensions (C8) and arithmetic tables (CC).
    if (marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      check(!hasFrame && size >= 11 && size === 8 + 3 * bytes[at + 7], "invalid JPEG frame");
      checkDimensions(view.getUint16(at + 5), view.getUint16(at + 3));
      hasFrame = true;
    }
    if (marker === 0xda) {
      check(hasFrame && size >= 8 && size === 6 + 2 * bytes[at + 2], "invalid JPEG scan");
      hasScan = true;
      inScan = true;
    }
    at += size;
  }
  check(false, "incomplete JPEG");
}

function checkImage(bytes, ext) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (ext === "jpg") checkJPEG(view, bytes);
  else checkPNG(view, bytes);
}

function fromDataURL(image) {
  check(typeof image === "string" && image.length <= 23 + Math.ceil(MAX_IMAGE / 3) * 4, "invalid or oversized image");
  const prefix = /^data:image\/(jpeg|png);base64,/.exec(image);
  check(prefix, "expected a JPEG or PNG data URL");
  const encoded = image.slice(prefix[0].length);
  check(encoded.length > 0 && encoded.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(encoded), "invalid base64 image");
  const binary = atob(encoded);
  check(binary.length <= MAX_IMAGE, "image exceeds 2 MiB");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const ext = prefix[1] === "jpeg" ? "jpg" : "png";
  checkImage(bytes, ext);
  return { ext, bytes };
}

function toDataURL(bytes, ext) {
  const chunks = [];
  // A multiple of three allows each piece to be independently base64 encoded.
  const chunkSize = 3 * 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + chunkSize))));
  }
  return "data:image/" + (ext === "jpg" ? "jpeg" : "png") + ";base64," + chunks.join("");
}

function entryHeader(entry, central, offset) {
  const name = encoder.encode(entry.name);
  const fixed = central ? 46 : 30;
  const bytes = new Uint8Array(fixed + name.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, central ? CENTRAL : LOCAL, true);
  if (central) {
    view.setUint16(4, 20, true); // version made by
    view.setUint32(42, offset, true);
  }
  // Both records contain the same contiguous ZIP fields from extraction version to name length.
  const at = central ? 6 : 4;
  view.setUint16(at, 20, true);
  view.setUint16(at + 8, 0x0021, true); // 1980-01-01; capture time is in the manifest
  view.setUint32(at + 10, entry.crc, true);
  view.setUint32(at + 14, entry.bytes.length, true);
  view.setUint32(at + 18, entry.bytes.length, true);
  view.setUint16(at + 22, name.length, true);
  bytes.set(name, fixed);
  return bytes;
}

export function encodePhotoPack(cards, validIds) {
  check(validIds === undefined || validIds instanceof Set, "invalid place catalog");
  check(Array.isArray(cards) && cards.length >= 1 && cards.length <= MAX_CARDS, "expected 1 to 32 photos");
  const photos = [];
  const version=cards.some(card=>card?.view != null)?2:1;
  const entries = [];
  let imageBytes = 0;
  for (const card of cards) {
    check(card && typeof card === "object", "invalid photo");
    checkId(card.id, validIds);
    const date = normalizeDate(card.date === undefined ? "" : card.date);
    const { ext, bytes } = fromDataURL(card.image);
    imageBytes += bytes.length;
    check(imageBytes < MAX_ARCHIVE, "archive exceeds 32 MiB");
    const name = fileName(photos.length, ext);
    if(card.view!=null)check(readPhotoView(card.view,card.id),"invalid photo viewpoint");
    photos.push({ id: card.id, date, file: name, ...(version===2?{view:card.view ?? null}:{}) });
    entries.push({ name, bytes });
  }
  entries.unshift({ name: MANIFEST, bytes: encoder.encode(JSON.stringify({ format: FORMAT, version, photos })) });
  const parts = [], directory = [];
  let localSize = 0, centralSize = 0;
  for (const entry of entries) {
    entry.crc = crc32(entry.bytes);
    const local = entryHeader(entry, false, localSize);
    const central = entryHeader(entry, true, localSize);
    parts.push(local, entry.bytes);
    directory.push(central);
    localSize += local.length + entry.bytes.length;
    centralSize += central.length;
  }
  check(localSize + centralSize + 22 <= MAX_ARCHIVE, "archive exceeds 32 MiB");
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, END, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, localSize, true);
  return new Blob([...parts, ...directory, end], { type: "application/zip" });
}

function readEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u16 = at => view.getUint16(at, true);
  const u32 = at => view.getUint32(at, true);
  const end = bytes.length - 22;
  check(end >= 0 && u32(end) === END && u16(end + 20) === 0, "missing or unsupported ZIP end record");
  const count = u16(end + 10);
  const centralStart = u32(end + 16);
  check(u32(end + 4) === 0 && u16(end + 8) === count && count >= 2 && count <= MAX_CARDS + 1 &&
    centralStart + u32(end + 12) === end, "invalid ZIP directory");
  const entries = new Map(), spans = [];
  let cursor = centralStart;
  for (let i = 0; i < count; i++) {
    check(cursor + 46 <= end && u32(cursor) === CENTRAL, "invalid directory entry");
    const nameSize = u16(cursor + 28);
    const local = u32(cursor + 42);
    const size = u32(cursor + 24);
    check(u16(cursor + 6) <= 20 && (u16(cursor + 8) & ~0x0800) === 0 && u16(cursor + 10) === 0 &&
      u32(cursor + 20) === size && u32(cursor + 30) === 0 && u16(cursor + 34) === 0, "unsupported ZIP entry");
    const attributes = u32(cursor + 38);
    const unixType = (attributes >>> 28) & 15;
    check(!(attributes & 0x10) && (unixType === 0 || unixType === 8), "expected an ordinary ZIP file");
    check(cursor + 46 + nameSize <= end && local + 30 + nameSize <= centralStart &&
      u32(local) === LOCAL && u16(local + 28) === 0, "invalid local file header");
    // The local and central records must agree on every shared field and every filename byte.
    for (let j = 0; j < 24; j++) check(bytes[local + 4 + j] === bytes[cursor + 6 + j], "conflicting ZIP headers");
    for (let j = 0; j < nameSize; j++) check(bytes[local + 30 + j] === bytes[cursor + 46 + j], "conflicting filenames");
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameSize));
    check(name === MANIFEST || /^photos\/(?:0[1-9]|[12]\d|3[0-2])\.(?:jpg|png)$/.test(name), "unexpected filename");
    check(!entries.has(name), "duplicate ZIP filename");
    const dataStart = local + 30 + nameSize;
    check(size > 0 && size <= (name === MANIFEST ? MAX_MANIFEST : MAX_IMAGE) &&
      dataStart + size <= centralStart, "invalid file size");
    entries.set(name, { bytes: bytes.subarray(dataStart, dataStart + size), crc: u32(cursor + 16) });
    spans.push([local, dataStart + size]);
    cursor += 46 + nameSize;
  }
  check(cursor === end && entries.has(MANIFEST), "incomplete directory or missing manifest");
  spans.sort((a, b) => a[0] - b[0]);
  let next = 0;
  for (const [start, stop] of spans) {
    check(start === next, "overlapping or unlisted ZIP records");
    next = stop;
  }
  check(next === centralStart, "unlisted ZIP data");
  for (const entry of entries.values()) check(crc32(entry.bytes) === entry.crc, "file checksum mismatch");
  return entries;
}

function hasKeys(object, keys) {
  return object && typeof object === "object" && Object.keys(object).length === keys.length &&
    keys.every(key => Object.hasOwn(object, key));
}

export function decodePhotoPack(arrayBuffer, validIds) {
  check(validIds instanceof Set, "a current place catalog is required");
  check((arrayBuffer instanceof ArrayBuffer || ArrayBuffer.isView(arrayBuffer)) && arrayBuffer.byteLength <= MAX_ARCHIVE,
    "invalid archive or archive exceeds 32 MiB");
  const bytes = ArrayBuffer.isView(arrayBuffer)
    ? new Uint8Array(arrayBuffer.buffer, arrayBuffer.byteOffset, arrayBuffer.byteLength)
    : new Uint8Array(arrayBuffer);
  const entries = readEntries(bytes);
  const source = decoder.decode(entries.get(MANIFEST).bytes);
  const manifest = JSON.parse(source);
  check(hasKeys(manifest, ["format", "version", "photos"]) && manifest.format === FORMAT && [1,2].includes(manifest.version) &&
    Array.isArray(manifest.photos) && manifest.photos.length === entries.size - 1, "invalid album manifest");
  // JSON.parse resolves duplicate object members silently. Count key tokens so every
  // required field can occur exactly once, while allowing reordered or pretty-printed JSON.
  const keyTokens = source.match(/"(?:[^"\\]|\\.)*"\s*:?/g) || [];
  const keyCount = keyTokens.filter(token => token.endsWith(":")).length;
  const keys=manifest.version===2?["id","date","file","view"]:["id","date","file"];
  check(keyCount === 3 + keys.length * manifest.photos.length, "unexpected or repeated manifest field");
  return manifest.photos.map((photo, index) => {
    check(hasKeys(photo, keys) && typeof photo.file === "string", "invalid photo metadata");
    checkId(photo.id, validIds);
    if(photo.view!=null)check(readPhotoView(photo.view,photo.id),"invalid photo viewpoint");
    const date = normalizeDate(photo.date);
    const ext = photo.file.endsWith(".png") ? "png" : "jpg";
    check(photo.file === fileName(index, ext) && entries.has(photo.file), "missing or mismatched original photo");
    const image = entries.get(photo.file).bytes;
    checkImage(image, ext);
    return { id: photo.id, date, image: toDataURL(image, ext), ...(photo.view?{view:photo.view}:{}) };
  });
}
