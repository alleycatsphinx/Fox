import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const shader=await readFile(new URL("../src/shaders/xyz-occupancy.wgsl",import.meta.url),"utf8");
const host=await readFile(new URL("../src/xyz-occupancy.js",import.meta.url),"utf8");
const field=await readFile(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");

assert.match(shader,/cameraPosition: vec4<f32>/);
assert.match(shader,/cameraForward: vec4<f32>/);
assert.match(shader,/cameraRight: vec4<f32>/);
assert.match(shader,/cameraUp: vec4<f32>/);
assert.match(shader,/projection: vec4<f32>/);
assert.match(shader,/surfaceDepth - voxelDepth/);
assert.match(shader,/Positive is free space between camera and observed surface/);
assert.doesNotMatch(shader,/nearestSquared/);
assert.doesNotMatch(shader,/0\.85 \* length\(cell\)/);

assert.match(host,/size: 128/);
assert.match(host,/truncationCells/);
assert.match(host,/cameraPosition = options\.cameraPosition/);
assert.match(host,/label: "XYZ Capture \/ TSDF Reconstruction Bind Group"/);
assert.match(main,/field\("TSDF truncation \(cells\)", "xyzTsdfTruncationCells"/);
assert.match(main,/cameraPosition: state\.cameraPosition/);
assert.match(main,/cameraForward: state\.cameraForward/);
assert.match(main,/fovY: state\.fovY/);

// From here onward the TSDF is consumed exactly as signed distance data by
// the same trilinear sparse-brick source/refinement system.
assert.match(field,/let d = weighted \/ support;/);
assert.match(field,/return sampleMake\(d, abs\(d\), 0\.0, 2u\)/);
assert.match(field,/adaptiveVoxelSourceSample\(childCenter\)/);

console.log("XYZ capture is unified as a projective TSDF feeding Fox's ordinary sparse SDF hierarchy");
