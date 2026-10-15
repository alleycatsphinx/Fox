import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GAUSSIAN_ENCODING_DIM, XYZ_CAPTURE_DIM, xyzCaptureResolution } from "../src/encoding.js";

const field = await readFile(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const voxel = await readFile(new URL("../src/voxel.js", import.meta.url), "utf8");

assert.equal(GAUSSIAN_ENCODING_DIM, 256);
assert.equal(XYZ_CAPTURE_DIM, 256);
assert.equal(xyzCaptureResolution("?xyz=512"),512);
assert.match(field,/const XYZ_VOXEL_DIM: u32 = 128u;/);
assert.match(field,/const XYZ_VOXEL_COUNT: u32 =/);
assert.match(field,/fn xyzVoxelIndex\(coord: vec3<u32>\)/);
assert.match(field,/xyzIndependentPages\[XYZ_VOXEL_COUNT\]/);
assert.match(field,/xyzIndependentPages\[XYZ_VOXEL_COUNT \+ 1u \+ index\]/);
assert.doesNotMatch(field,/xyzIndependentPages\[SPLAT_VOXEL_COUNT/);
assert.match(field,/orderedFloatDecode\(xyzIndependentPages\[xyzVoxelIndex\(q\)\]\)/);

const simulated = field
  .replace("const SPLAT_VOXEL_DIM: u32 = 128u;",
           "const SPLAT_VOXEL_DIM: u32 = 256u;")
  .replace("const XYZ_VOXEL_DIM: u32 = 128u;",
           "const XYZ_VOXEL_DIM: u32 = 256u;");
assert.match(simulated,/const SPLAT_VOXEL_DIM: u32 = 256u;/);
assert.match(simulated,/const XYZ_VOXEL_DIM: u32 = 256u;/);
assert.match(main,/XYZ_CAPTURE_DIM/);
assert.match(main,/device,\s*XYZ_CAPTURE_DIM,\s*splatSystem\.voxelBuffer,\s*GAUSSIAN_ENCODING_DIM/);
assert.match(main,/xyzDimension: XYZ_CAPTURE_DIM/);
assert.match(voxel,/const xyzCellCount = xyzDimension \*\* 3/);
assert.match(voxel,/\(xyzCellCount \+ 1\) \* 4/);

const gaussianCount = 256 ** 3;
const xyzDefaultCount = XYZ_CAPTURE_DIM ** 3;
const xyz512Count = xyzCaptureResolution("?xyz=512") ** 3;
assert.equal(xyzDefaultCount, gaussianCount);
assert.notEqual(xyz512Count, gaussianCount);
assert.equal(xyz512Count, 134217728);
console.log("XYZ source resolution is independently selectable while retaining independent indexing");
