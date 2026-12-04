const video = document.querySelector("video");
const controls = document.getElementById("captions");
const options = [...controls.querySelectorAll("input")];
const externalTracks = [...video.querySelectorAll("track")];
let selected = "en";

function captionTracks() {
  return [...video.textTracks].filter(track => track.kind === "captions" || track.kind === "subtitles");
}

function applySelection() {
  const selectedTrack = externalTracks.find(element => element.srclang === selected)?.track;
  for (const track of captionTracks()) {
    const mode = track === selectedTrack ? "showing" : "disabled";
    if (track.mode !== mode) track.mode = mode;
  }
}

controls.addEventListener("change", event => {
  selected = event.target.value;
  applySelection();
});

// Reflect changes made from the native player, including fullscreen on phones.
video.textTracks.addEventListener("change", () => {
  const showing = captionTracks().find(track => track.mode === "showing");
  selected = showing ? (showing.language.startsWith("vi") ? "vi" : "en") : "off";
  options.find(option => option.value === selected).checked = true;
});

applySelection();
video.addEventListener("loadedmetadata", applySelection, { once: true });
controls.hidden = false;
