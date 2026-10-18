import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";
const main = await readFile(new URL("../src/main.js", import.meta.url),"utf8");
const start = main.indexOf("function setCameraLocked(locked) {");
const end = main.indexOf("function activateViewMode(mode)",start);
assert(start >= 0 && end > start);
const fn = main.slice(start,end);
assert.match(main, /field\("view locked", "cameraLockedEnabled"/);
assert.match(main, /actionField\("reset view", "resetCamera", "Reset to origin"\)/);
assert.match(main, /if \(spec\.key === "cameraLockedEnabled"\) \{/);
assert.match(main, /document\.addEventListener\("pointerlockchange",/);
assert.match(main, /cpuInput\.cameraLockedEnabled = document\.pointerLockElement !== canvas/);
let locks=0, unlocks=0, refreshes=0, hud=0;
const orbitCalls=[];
const canvas={ requestPointerLock(){ locks++; return Promise.resolve(); }};
const camera={mode:"free",velocity:[0,0,0],orbitTarget:[0,0,0]};
const travel={mode:"idle"};
const doc={pointerLockElement: canvas,
  exitPointerLock() {unlocks++;doc.pointerLockElement=null;}};
const cpuInput={cameraLockedEnabled:false,cameraOrbitEnabled:false};
const context={
  canvas,camera,travel,document:doc,cpuInput,
  previousUnlockedViewMode:"free",
  currentCameraMode(){ return camera.mode === "orbit" ? "orbit" :
    (doc.pointerLockElement === canvas ? "free" : "locked"); },
  refreshControls(){refreshes++;},
  refreshCameraStatus(){hud++;},
  setOrbitMode(enabled, opts){
    orbitCalls.push([enabled,{...opts}]);
    camera.mode=enabled ? "orbit" : "free";
    if (!enabled && opts.requestPointerLock) doc.pointerLockElement=canvas;
  },
  console
};
vm.runInNewContext(fn,context);

// Free -> locked remembers free, locked -> free restores pointer-look.
vm.runInNewContext("setCameraLocked(true);",context);
assert.equal(context.previousUnlockedViewMode,"free");
assert.equal(cpuInput.cameraLockedEnabled,true);
assert.equal(unlocks,1);
vm.runInNewContext("setCameraLocked(false);",context);
assert.deepEqual(orbitCalls.at(-1),[false,{requestPointerLock:true}]);

// Orbit -> locked remembers orbit; unlock returns to orbit, not free.
camera.mode="orbit";
doc.pointerLockElement=null;
vm.runInNewContext("setCameraLocked(true);",context);
assert.equal(context.previousUnlockedViewMode,"orbit");
assert.equal(cpuInput.cameraLockedEnabled,true);
assert.equal(camera.mode,"free");
vm.runInNewContext("setCameraLocked(false);",context);
assert.deepEqual(orbitCalls.at(-1),[true,{requestPointerLock:false}]);
assert.equal(camera.mode,"orbit");
assert(refreshes>0 && hud>0);
console.log("Fox camera lock-prior-mode behavior tests passed");
