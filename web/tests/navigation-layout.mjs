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

console.log("Fox GPU navigation/debug layout tests passed");
