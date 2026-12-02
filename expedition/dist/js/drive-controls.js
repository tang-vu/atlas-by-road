import {tr} from "./explorer-language.js";

// Keep key holds and pointer captures independent so one finger can steer while
// the other works the pedals. A switch or voice-generated click gives one nudge.
export function bindDrivePad(button, getDrive) {
  const held = new Set();
  let owner = null, timer;
  function hold(source) {
    const drive = getDrive();
    if (!drive) return;
    if (drive !== owner) releaseAll();
    owner = drive;
    held.add(source);
    button.dataset.held = "";
    drive.input(button.dataset.key, true);
  }
  function release(source) {
    if (held.delete(source) && !held.size) releaseAll();
  }
  function releaseAll() {
    clearTimeout(timer);
    held.clear();
    owner?.input(button.dataset.key, false);
    owner = null;
    delete button.dataset.held;
  }
  button.onpointerdown = event => {
    if (event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    hold(event.pointerId);
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture =
    event => release(event.pointerId);
  function keyboard(event) {
    if (event.code !== "Enter" && event.code !== "Space") return;
    event.preventDefault();
    event.stopPropagation();
    if (event.type === "keyup") release(event.code);
    else if (!event.repeat) hold(event.code);
  }
  button.onkeydown = button.onkeyup = keyboard;
  button.onclick = event => {
    if (event.detail !== 0) return;
    hold("click");
    clearTimeout(timer);
    timer = setTimeout(() => release("click"), 300);
  };
  button.onblur = () => { release("Enter"); release("Space"); };
  window.addEventListener("blur", releaseAll);
  return releaseAll;
}

export function driveHelp({map, plane, driving, guided}) {
  const touchFirst = matchMedia("(pointer: coarse)").matches;
  const hasPad = matchMedia("(any-pointer: coarse), (pointer: coarse), (max-width: 690px)").matches;
  const rows = (items, keyboard) => items.map(([label, binding]) =>
    '<div class="control-row"><span>'+label+'</span>'+
      (keyboard ? "<kbd>"+binding+"</kbd>" : "<b>"+binding+"</b>")+"</div>").join("");
  const speed = tr("Tăng tốc / phanh","Accelerate / brake");
  const steer = tr("Lái trái / phải","Steer left / right");
  const altitude = tr("Lên cao / hạ thấp","Climb / descend");
  const touch = '<p>'+tr("Giữ Ga để tăng tốc. Giữ Phanh để giảm tốc.","Hold Go to accelerate. Hold Brake to slow down.")+"</p>"+
    rows([...(map ? [] : [[steer,"◀ / ▶"]]),...(plane ? [[altitude,"↑ / ↓"]] : [])],false)+
    (map ? "" : '<p>'+tr("Kéo cảnh để nhìn quanh. Ở góc nhìn phía sau, chụm hoặc tách hai ngón để đổi khoảng cách.",
      "Drag the scenery to look around. In chase view, pinch to move the camera closer or farther away.")+"</p>");
  const keys = rows([[speed,"W / S · ↑ / ↓"],...(map ? [] : [[steer,"A / D · ← / →"]]),
    ...(plane ? [[altitude,"R / F"]] : []),
    [map ? tr("Theo phương tiện / toàn tuyến","Chase / route overview") : tr("Đổi góc nhìn","Change camera"),"C"],
    [tr("Chụp bưu thiếp","Take a postcard"),"P"],[tr("Tạm dừng","Pause"),"Esc"]],true)+
    (map ? "" : '<p>'+tr("Kéo chuột để nhìn quanh. Ở góc nhìn phía sau, cuộn để đổi khoảng cách.",
      "Drag to look around. In chase view, scroll to change the camera distance.")+"</p>");
  const alternate = touchFirst ? [tr("Phím điều khiển","Keyboard controls"),keys] :
    hasPad ? [tr("Điều khiển cảm ứng","Touch controls"),touch] : null;
  const travelMode = map ? tr("Bản đồ vệ tinh","Satellite map") : tr("Buồng lái 3D","3D cockpit");
  return '<div class="modal-content drive-help"><span class="eyebrow">'+travelMode+'</span><h2>'+
    tr("Cách điều khiển","Controls")+"</h2>"+(touchFirst ? touch : keys)+
    (alternate ? "<details><summary>"+alternate[0]+"</summary>"+alternate[1]+"</details>" : "")+
    '<p>'+tr("Bật Trợ lái để phương tiện tự đi theo tuyến. Bạn có thể đổi góc nhìn hoặc chụp bưu thiếp trên đường.",
      "Turn on Cruise to follow the route automatically. You can change the view or take a postcard along the way.")+"</p>"+
    (driving ? '<button type="button" class="primary" id="help-drive">'+
      (guided ? tr("Tiếp tục hành trình","Resume trip") : tr("Đi bằng trợ lái","Start cruising"))+"</button>" : "")+"</div>";
}
