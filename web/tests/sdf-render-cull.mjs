import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";

const source = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const main = source("src/main.js");
const field = source("src/shaders/field.wgsl");

test("SDF render-volume cull has a saved default-off toggle and packed GPU flag", () => {
  assert.match(main, /fieldCullOutsideRenderVolume: false/);
  assert.match(main, /field\("cull outside render volume", "fieldCullOutsideRenderVolume"/);
  assert.match(main, /fieldCullOutsideRenderVolume: cpuInput\.fieldCullOutsideRenderVolume/);
  assert.match(main, /sources\.fieldCullOutsideRenderVolume === true/);
  assert.match(main, /state\.voxelFieldColor\[3\] = cpuInput\.fieldCullOutsideRenderVolume \? 1 : 0/);
  assert.match(field, /fn sdfInsideRenderVolume\(position: vec3<f32>\) -> bool/);
  assert.match(field, /fn sdfRayRenderWindow\(/);
  assert.match(field, /config\.voxelFieldColor\.w >= 0\.5/);
});

test("Clipping affects rendering, not the transformed SDF used by collision", () => {
  const scene = field.slice(field.indexOf("fn mapScene("), field.indexOf("const SPLAT_VOXEL_DIM:"));
  assert.doesNotMatch(scene, /voxelFieldColor\.w/);
  const navigation = field.slice(field.indexOf("fn navigationCollisionDistance("), field.indexOf("fn pickMain("));
  assert.match(navigation, /mapScene\(position\)\.distance/);
  assert.match(field, /t > rayLimit \|\| t >= config\.farPlane/);
});

test("Orbit and stationary camera collision use the GPU navigation resolver", () => {
  assert.match(main, /orbitCollisionTarget = nextPosition/);
  assert.match(main, /travelTarget: travelIntent\.active \? travelIntent\.target : orbitCollisionTarget/);
  assert.match(main, /travelAlpha: travelIntent\.active \? travelIntent\.alpha/);
  assert.match(field, /A scene can translate\/rotate\/scale \*into\* a stationary camera/);
  assert.match(field, /position \+= normal \* min\(max\(skin - clearance, 0\.0\), radius \* 4\.0\)/);
  assert.match(main, /binding: 6, resource: \{ buffer: voxelSystem\.particleCollisionResources\.voxelConfigBuffer \}/);
});

test("Ray-box clipping math includes inside rays, forward hits, and misses", () => {
  function window(origin, direction, lo, hi, far = 10) {
    let enter = 0, leave = far;
    for (let axis = 0; axis < 3; axis++) {
      if (Math.abs(direction[axis]) < 1e-8) {
        if (origin[axis] < lo[axis] || origin[axis] > hi[axis]) return [1, 0];
      } else {
        const a = (lo[axis] - origin[axis]) / direction[axis];
        const b = (hi[axis] - origin[axis]) / direction[axis];
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
      }
    }
    return [enter, leave];
  }
  assert.deepEqual(window([0, 0, -3], [0, 0, 1], [-1,-1,-1], [1,1,1]), [2,4]);
  assert.deepEqual(window([0, 0, 0], [0, 0, 1], [-1,-1,-1], [1,1,1]), [0,1]);
  assert.deepEqual(window([3, 0, 0], [0, 0, 1], [-1,-1,-1], [1,1,1]), [1,0]);
});
