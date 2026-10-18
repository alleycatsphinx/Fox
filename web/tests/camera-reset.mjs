import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const firstRefresh = main.indexOf('\nrefreshCameraStatus();\ndocument.addEventListener("pointerlockchange"');
const hudDeclaration = main.indexOf('let cameraHudLayoutKey = "";');
const noticeDeclaration = main.indexOf("let cameraResetNoticeUntil = 0;");
assert(firstRefresh > 0, "startup HUD refresh must exist");
assert(hudDeclaration > 0 && hudDeclaration < firstRefresh, "HUD layout key must initialize before startup refresh");
assert(noticeDeclaration > 0 && noticeDeclaration < firstRefresh, "reset notice must initialize before startup refresh");
assert.match(main, /e\.code === "KeyZ"[\s\S]*?resetCameraPosition\(\)/);
assert.match(main, /e\.code === "ArrowRight"[\s\S]*?adjustCameraSpeed\(1\)/);
assert.match(main, /e\.code === "KeyX" \|\| e\.code === "ArrowLeft"/);
assert.match(main, /e\.code === "ArrowUp"[\s\S]*?adjustSculptRadius\(1\)/);
assert.match(main, /e\.code === "ArrowDown"[\s\S]*?adjustSculptRadius\(-1\)/);
assert.match(main, /field\("view locked", "cameraLockedEnabled"/);
assert.match(main, /actionField\("reset view", "resetCamera", "Reset to origin"\)/);
assert.match(main, /action === "resetCamera"/);
assert.match(main, /cameraStatus\.hidden = !cpuInput\.cameraStatusEnabled/);

const resetStart = main.indexOf("function resetCameraPosition() {");
const resetEnd = main.indexOf("\nfunction refreshCameraStatus()", resetStart);
assert(resetStart >= 0 && resetEnd > resetStart);
const resetSource = main.slice(resetStart, resetEnd);

function simulate(mode) {
  const navigationCalls = [];
  const scheduled = [];
  let refreshCount = 0;
  const camera = { mode, velocity: [3, -2, 1], yaw: 0, pitch: 0,
    orbitRadius: 2, orbitTarget: [12, 13, 14] };
  const keys = new Set(["KeyW"]);
  const context = {
    camera, state: {cameraPosition: [3, 4, 5]}, keys,
    travel: {mode: "move", hasTarget: true},
    cameraResetNoticeUntil: 0, cameraResetNoticeTimer: null,
    navigationSystem: {setPosition(position) { navigationCalls.push([...position]); }},
    performance: {now() { return 1000; }},
    window: {setTimeout(callback, ms) { scheduled.push({callback, ms}); return 91; },
      clearTimeout() { throw Error("unexpected timer cleared"); }},
    refreshCameraStatus() { refreshCount += 1; },
    normalize3(vector) {
      const magnitude = Math.hypot(...vector) || 1;
      return vector.map(value => value / magnitude);
    }
  };
  vm.runInNewContext(resetSource + "\nresetCameraPosition();", context);
  assert.deepEqual([...context.state.cameraPosition], [0, 0, -1]);
  assert.deepEqual([...context.state.cameraForward], [0, 0, 1, 0]);
  assert.deepEqual([...context.state.cameraRight], [1, 0, 0, 0]);
  assert.deepEqual([...context.state.cameraUp], [0, 1, 0, 0]);
  assert.equal(camera.yaw, 0);
  assert.equal(camera.pitch, 0);
  assert.equal(camera.orbitRadius, 1);
  assert.deepEqual([...camera.orbitTarget], [0, 0, 0]);
  assert.equal(context.travel.hasTarget, false);
  assert.equal(keys.size, 0);
  assert.deepEqual([...camera.velocity], [0, 0, 0]);
  assert.equal(context.travel.mode, "idle");
  assert.deepEqual(navigationCalls, [[0, 0, -1]]);
  assert.equal(context.cameraResetNoticeUntil, 2400);
  assert.equal(context.cameraResetNoticeTimer, 91);
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].ms, 1450);
  scheduled[0].callback();
  assert.equal(context.cameraResetNoticeTimer, null);
  assert.equal(refreshCount, 2);
  assert.equal(camera.mode, mode);
  return camera;
}

const freeCamera = simulate("free");
assert.deepEqual([...freeCamera.orbitTarget], [0, 0, 0]);
const orbitCamera = simulate("orbit");
assert.deepEqual([...orbitCamera.orbitTarget], [0, 0, 0]);
console.log("Fox camera reset UI and HUD initialization tests passed");
