export const titleLimit = 72;
export const noteLimit = 200;
const byteLimit = 4000;
const utf8 = new TextEncoder();

function cleanText(value) {
  return value.normalize("NFC").replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim();
}

export function storyFor(stops, title, notes) {
  const text = typeof title === "string" ? cleanText(title) : "";
  const entries = [];
  for (const id of stops) {
    const value = notes && Object.hasOwn(notes, id) ? notes[id] : null;
    if (typeof value !== "string") continue;
    const note = cleanText(value);
    if (note && note.length <= noteLimit) entries.push([id, note]);
  }
  return { title: text.length <= titleLimit ? text : "", notes: Object.fromEntries(entries) };
}

export function encodeStory(story) {
  if (!story.title && !Object.keys(story.notes).length) return "";
  const bytes = utf8.encode(JSON.stringify(story));
  if (bytes.length > byteLimit) throw new RangeError("story-size");
  return "1." + btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeStory(payload, stops) {
  if (payload == null) return { title: "", notes: {} };
  if (typeof payload !== "string" || payload.length > 2 + Math.ceil(byteLimit * 4 / 3) ||
      !/^1\.[A-Za-z0-9_-]+$/.test(payload)) throw new Error("story-format");
  const bytes = Uint8Array.from(atob(payload.slice(2).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!value || typeof value !== "object" || typeof value.title !== "string" || value.title.length > titleLimit ||
      !value.notes || typeof value.notes !== "object" || Array.isArray(value.notes) ||
      Object.keys(value).some(k => k !== "title" && k !== "notes") ||
      Object.entries(value.notes).some(([id, note]) => !stops.includes(id) || typeof note !== "string" || note.length > noteLimit)) {
    throw new Error("story-fields");
  }
  return storyFor(stops, value.title, value.notes);
}
