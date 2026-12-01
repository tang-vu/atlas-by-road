const paths = {
  compass:
    '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.6 5.4L8 16l2.6-5.4Z"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  passport:
    '<rect x="5" y="3" width="15" height="18" rx="2"/><circle cx="12.5" cy="10" r="3.5"/><path d="M10 17h5M8.9 10h7"/>',
  user: '<circle cx="12" cy="9" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l5 6m0-6-5 6"/>',
  sound:
    '<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  play: '<path d="m7 4 13 8-13 8z" fill="currentColor" stroke="none"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15"/>',
  route:
    '<circle cx="5" cy="18" r="2.2"/><circle cx="18" cy="5" r="2.2"/><path d="M5 15.5v-2c0-2 2-3.5 4-3.5h5c2 0 4-1 4-2.7"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  car: '<path d="m4 10 2-5h12l2 5m-17 1 2-1h14l2 1v7H3zm2 7v2m14-2v2M6 14h2m8 0h2"/>',
  boat: '<path d="m3 14 9-3 9 3-3 5M3 14l3 5m1-6V7h10v6m-5-6V4m-9 16q2 2 4 0 2.5 2 5 0 2.5 2 5 0 2 2 4 0"/>',
  plane:
    '<path d="m2 14 8-5 1-6q1-2 2 0l1 6 8 5v2l-8-2-1 5 3 2-4-.5-4 .5 3-2-1-5-8 2Z"/>',
  circuit:
    '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/><path d="m9 12 2 2 4-4"/>',
  search: '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  exit: '<path d="M12 4H4v16h8m-3-8h12m-4-4 4 4-4 4"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  pause: '<path d="M7 5h3v14H7zm7 0h3v14h-3z" fill="currentColor"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.3 1.8c-1.2.8-1.8 1.2-1.8 2.7M12 16v.2"/>',
};
export function icon(name) {
  return (
    '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[name] || "") +
    "</svg>"
  );
}
export function decorate(root = document) {
  for (const el of root.querySelectorAll("[data-i]"))
    el.innerHTML = icon(el.dataset.i);
}
