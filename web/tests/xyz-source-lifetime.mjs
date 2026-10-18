import assert from "node:assert/strict";
import vm from "node:vm";
import {readFile} from "node:fs/promises";

const splat = await readFile(new URL("../src/splat.js", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const field = await readFile(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");

const flagStart = splat.indexOf("  function syncVoxelSourceFlag() {");
const flagEnd = splat.indexOf("  async function loadArrayBuffer(", flagStart);
const controlsStart = splat.indexOf("    setVoxelizeEnabled(_enabled, invalidate = true) {");
const controlsEnd = splat.indexOf("    setFieldDepthView(view)", controlsStart);
assert(flagStart > 0 && flagEnd > flagStart);
assert(controlsStart > 0 && controlsEnd > controlsStart);

const writes = [];
const context = {
  device: {queue: {writeBuffer(buffer, offset, data) {
    assert.equal(offset, (128 ** 3) * 4);
    writes.push(data[0]);
  }}},
  VOXEL_COUNT: 128 ** 3,
  voxelBuffer: {}
};
const script = [
  "let voxelSourceEnabled = false;",
  "let voxelDirty = false;",
  "const count = 420;",
  splat.slice(flagStart, flagEnd),
  "globalThis.controls = {",
  splat.slice(controlsStart, controlsEnd),
  "};",
].join("\n");
vm.runInNewContext(script, context);
context.controls.setVoxelizeEnabled(true, false);
assert.equal(writes.at(-1), 0, "direct Gaussian optical source stays retired");
context.controls.setVoxelizeEnabled(false, false);
assert.equal(writes.at(-1), 0, "ordinary Gaussian source turns off independently");

assert.doesNotMatch(splat,/xyzSourceActive/);
assert.doesNotMatch(splat,/setXYZSourceActive/);
assert.doesNotMatch(main,/setXYZSourceActive/);
assert.match(field,/xyzIndependentPages\[XYZ_VOXEL_COUNT\] != 0u/);
assert.match(field,/return opUnion\(conventional, xyz\)/);
assert.match(main,/field\("resident bricks", "xyzBrickStatus"/);
console.log("Gaussian geometry remains TSDF-only while analytic and camera TSDF sources union at field sampling");
