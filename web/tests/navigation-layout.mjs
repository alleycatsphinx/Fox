import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { NAVIGATION_STATE_BYTES } from "../src/navigation.js";

assert.equal(NAVIGATION_STATE_BYTES, 48);

const shader = await readFile(
  new URL("../src/shaders/field.wgsl", import.meta.url),
  "utf8"
);

assert.match(shader, /struct NavigationState[\s\S]*remaining: vec4<f32>/);
assert.match(shader, /fn activeCameraPosition\(\) -> vec3<f32>/);
assert.match(shader, /navigationState\.remaining/);
assert.doesNotMatch(shader, /traceRay\(config\.cameraPosition\.xyz/);
assert.match(shader, /fn voxelDebugWire/);
assert.match(shader, /struct DebugWire/);
assert.match(shader, /wire\.distance <= hit\.distance/);
assert.match(shader, /voxelConfig\.tintSurfaceBand\.rgb/);
assert.match(shader, /debugFlags & 4u/);
assert.match(shader, /debugFlags & 8u/);
assert.match(shader, /fn voxelDebugCellWire/);
assert.match(shader, /fn voxelDebugCellOccupied/);
assert.match(shader, /fn voxelDebugAdaptiveChildWire/);
assert.match(shader, /fn voxelHierarchyMain/);
assert.match(shader, /straddlesZero \|\| minAbsValue <= band/);


const navigation = await readFile(
  new URL("../src/navigation.js", import.meta.url),
  "utf8"
);
const main = await readFile(
  new URL("../src/main.js", import.meta.url),
  "utf8"
);

assert.match(shader, /let collisionMask =/);
assert.match(shader, /collisionMask & 1u/);
assert.match(shader, /collisionMask & 2u/);
assert.match(shader, /fn navigationCollisionDistance/);
assert.match(shader, /voxelSampleWorld\(position\)/);
assert.match(shader, /fn navigationCollisionNormal/);
assert.match(shader, /return voxelNormal\(position\)/);
assert.match(navigation, /function setVoxelResources\(voxelResources\)/);
assert.match(navigation, /binding: 6/);
assert.match(navigation, /binding: 7/);
assert.match(navigation, /binding: 9/);
assert.match(navigation, /binding: 15/);
assert.match(navigation, /binding: 20/);
assert.match(navigation, /binding: 25/);
assert.match(navigation, /collisionDistanceField \? 1 : 0/);
assert.match(navigation, /collisionVoxels \? 2 : 0/);
assert.doesNotMatch(main, /field\("collision", "collisionEnabled"/);
assert.match(main, /name: "collision"/);
assert.match(main, /field\("distance field", "collisionDistanceFieldEnabled"/);
assert.match(main, /field\("voxels", "collisionVoxelsEnabled"/);
assert.match(main, /navigationSystem\.setVoxelResources\(voxelSystem\.particleCollisionResources\)/);

console.log("Fox GPU navigation/debug layout tests passed");
