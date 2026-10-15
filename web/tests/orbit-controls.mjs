import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const from = main.indexOf("function setOrbitMode(");
const to = main.indexOf("function cameraFreeLookActive()", from);
const orbitSource = main.slice(from, to);
const updateFrom = main.indexOf("function updateCamera(");
const updateTo = main.indexOf("let lastKernelHudText", updateFrom);
const updateSource = main.slice(updateFrom, updateTo);
assert(from >= 0 && to > from && updateFrom >= 0 && updateTo > updateFrom);
assert(!orbitSource.includes("document.exitPointerLock"));
assert(orbitSource.includes("canvas.requestPointerLock"));
assert(main.includes('setOrbitMode(false, { requestPointerLock: true })'));
assert(main.includes('setOrbitMode(camera.mode !== "orbit", { requestPointerLock: true })'));
assert(main.includes('orbitDragPointer = {id: event.pointerId'));
assert(!main.includes("camera.resumeOrbitOnSpace"));
assert(!updateSource.slice(0, updateSource.indexOf("if (suppressMovement)")).includes("cpuInput.cameraSpeed"));

function scenario(speed) {
  const lockCalls = [];
  const updates = [];
  const canvas = {requestPointerLock() {lockCalls.push(1);return Promise.resolve();}};
  const state = {
    cameraPosition: [0,0,-1], cameraForward: [0,0,1,0],
    cameraRight:[1,0,0,0], cameraUp:[0,1,0,0],
    reserved:[0.0002,0,0,0]
  };
  const camera = {mode:"free", yaw:0,pitch:0,velocity:[0,0,0],
    orbitTarget:[0,0,0],orbitRadius:1};
  const context = {
    canvas, camera, state,
    document: {pointerLockElement: null},
    cpuInput:{cameraOrbitEnabled:false,cameraSpeed:speed},
    travel:{mode:"idle",hasTarget:false,target:[0,0,0]},
    keys:new Set(["KeyW"]),
    encodingCenter() {return [0,0,0];},
    normalize3(vector) { const l=Math.hypot(...vector)||1;return vector.map(x=>x/l);},
    cross(a,b) {return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];},
    navigationSystem:{setPosition(p){updates.push([...p]);}},
  };
  vm.runInNewContext(orbitSource+"\n"+updateSource+"\nsetOrbitMode(true,{requestPointerLock:true});", context);
  assert.equal(camera.mode,"orbit");
  assert.equal(context.cpuInput.cameraOrbitEnabled,true);
  assert.equal(lockCalls.length,1);
  assert.equal(context.keys.size,0);
  context.keys.add("KeyW");
  vm.runInNewContext("updateCamera(0.02)", context);
  const radius = camera.orbitRadius;
  assert(radius < 1 && radius > 0);
  assert(updates.length > 0);
  vm.runInNewContext("setOrbitMode(false,{requestPointerLock:true});",context);
  assert.equal(camera.mode,"free");
  assert.equal(context.cpuInput.cameraOrbitEnabled,false);
  assert.deepEqual([...camera.orbitTarget],[0,0,0]);
  assert.equal(context.travel.hasTarget,false);
  assert.equal(lockCalls.length,2);
  return radius;
}
assert.equal(scenario(0.00001), scenario(100), "orbit must not respond to free-camera speed");
assert.match(orbitSource, /targetDistance > 1e-5/);
assert.match(orbitSource, /state\.reserved\[0\] \* 4, 0\.15/);
console.log("Fox orbit pointer-lock, free transition and speed independence tests passed");
