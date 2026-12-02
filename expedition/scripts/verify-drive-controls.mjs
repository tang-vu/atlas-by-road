import assert from "node:assert/strict";
import {setTimeout as wait} from "node:timers/promises";

globalThis.location = {search:"?lang=en"};
globalThis.window = new EventTarget();
const {bindDrivePad} = await import("../dist/js/drive-controls.js");
const first = new Set(), second = new Set();
function engine(keys) {
  return {input(code,on){if(on)keys.add(code);else keys.delete(code);}};
}
let drive = engine(first);
function control(key) {
  const button = {dataset:{key}, setPointerCapture(){}};
  const reset = bindDrivePad(button, () => drive);
  return {button, reset};
}
const {button:go, reset} = control("KeyW");
const {button:climb} = control("KeyR");
const pointer = id => ({pointerId:id,button:0,preventDefault(){}});
const keyboard = (type,code) => ({type,code,preventDefault(){},stopPropagation(){}});
go.onpointerdown(pointer(1));
climb.onpointerdown(pointer(2));
assert.deepEqual(first,new Set(["KeyW","KeyR"]));
go.onkeydown(keyboard("keydown","Enter"));
go.onlostpointercapture(pointer(1));
assert.ok(first.has("KeyW"),"the keyboard still holds the accelerator");
climb.onpointercancel(pointer(2));
assert.deepEqual(first,new Set(["KeyW"]));
go.onblur();
assert.equal(first.size,0);
assert.ok(!Object.hasOwn(go.dataset,"held"));

go.onkeydown(keyboard("keydown","Space"));
go.onkeyup(keyboard("keyup","Space"));
assert.equal(first.size,0);
go.onclick({detail:1});
assert.equal(first.size,0,"a completed pointer tap never starts a second hold");
go.onclick({detail:0});
assert.ok(first.has("KeyW"));
await wait(330);
assert.equal(first.size,0,"assistive click releases automatically");

go.onpointerdown(pointer(3));
drive = engine(second);
go.onpointerdown(pointer(4));
assert.equal(first.size,0,"switching engines releases the original input");
go.onpointerup(pointer(3));
assert.ok(second.has("KeyW"),"a late release cannot cancel a new pointer");
window.dispatchEvent(new Event("blur"));
assert.equal(second.size,0);
go.onclick({detail:0});
reset();
assert.equal(second.size,0,"opening a menu clears pending input");
console.log("Drive controls verified across touch holds, focus changes, assistive clicks and engine switches.");
