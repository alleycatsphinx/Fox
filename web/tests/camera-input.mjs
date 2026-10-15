import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";
const main = await readFile(new URL("../src/main.js", import.meta.url),"utf8");
const start = main.indexOf("function setCameraLocked(locked) {");
const end = main.indexOf("function currentCameraMode()",start);
assert(start >= 0 && end > start);
const fn = main.slice(start,end);
assert.match(main, /field\("camera locked", "cameraLockedEnabled"/);
assert.match(main, /actionField\("reset camera", "resetCamera", "Reset to origin"\)/);
assert.match(main, /if \(spec\.key === "cameraLockedEnabled"\) \{/);
assert.match(main, /document\.addEventListener\("pointerlockchange",/);
assert.match(main, /cpuInput\.cameraLockedEnabled = document\.pointerLockElement !== canvas/);
let locks=0, unlocks=0, resets=0, hud=0, orbitExits=0;
const canvas={ requestPointerLock(){ locks++; return Promise.resolve(); }};
const camera={mode:"free"};
const doc={pointerLockElement: null,
  exitPointerLock() {unlocks++;doc.pointerLockElement=null;}};
const cpuInput={cameraLockedEnabled:true};
const context={canvas,camera,document:doc,cpuInput,
  refreshControls(){resets++;},refreshCameraStatus(){hud++;},
  setOrbitMode(enabled, opts){assert.equal(enabled,false);assert.deepEqual({...opts},{requestPointerLock:true});orbitExits++;camera.mode="free";},
  console
};
vm.runInNewContext(fn,context);
vm.runInNewContext("setCameraLocked(false);",context);
assert.equal(locks,1);
doc.pointerLockElement=canvas;
vm.runInNewContext("setCameraLocked(true);",context);
assert.equal(unlocks,1);
camera.mode="orbit";
vm.runInNewContext("setCameraLocked(true);",context);
assert.equal(orbitExits,1);
assert.equal(cpuInput.cameraLockedEnabled,false);
assert(resets>0 && hud>0);
console.log("Fox Input camera lock and reset UI behavior tests passed");
