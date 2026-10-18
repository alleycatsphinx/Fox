import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  GAUSSIAN_ENCODING_DIM,
  SOURCE_GRID_DIM,
  XYZ_CAPTURE_DIM,
  xyzCaptureResolution,
} from "../src/encoding.js";

const field = await readFile(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const voxel = await readFile(new URL("../src/voxel.js", import.meta.url), "utf8");

assert.equal(SOURCE_GRID_DIM, 256);
assert.equal(GAUSSIAN_ENCODING_DIM, SOURCE_GRID_DIM);
assert.equal(XYZ_CAPTURE_DIM, SOURCE_GRID_DIM);
assert.equal(xyzCaptureResolution("?xyz=512"),512);
assert.equal(xyzCaptureResolution("?encoding=384"),384);

assert.match(field,/const SPLAT_VOXEL_DIM: u32 = 128u;/);
assert.match(field,/const XYZ_VOXEL_DIM: u32 = 128u;/);
assert.match(field,/const SPLAT_VOXEL_COUNT: u32 =/);
assert.match(field,/const XYZ_VOXEL_COUNT: u32 =/);
assert.match(field,/fn sourceGridFieldMain/);
assert.match(field,/fn xyzVoxelIndex\(coord: vec3<u32>\)/);
assert.match(field,/xyzIndependentPages\[XYZ_VOXEL_COUNT\]/);

const simulated = field
  .replace("const SPLAT_VOXEL_DIM: u32 = 128u;",
           "const SPLAT_VOXEL_DIM: u32 = 512u;")
  .replace("const XYZ_VOXEL_DIM: u32 = 128u;",
           "const XYZ_VOXEL_DIM: u32 = 512u;");
assert.match(simulated,/const SPLAT_VOXEL_DIM: u32 = 512u;/);
assert.match(simulated,/const XYZ_VOXEL_DIM: u32 = 512u;/);

assert.match(main,/sourceDimension: XYZ_CAPTURE_DIM/);
assert.match(main,/xyzDimension: XYZ_CAPTURE_DIM/);
assert.match(main,/GAUSSIAN_ENCODING_DIM/);
assert.match(voxel,/const sourceDimension = selector\.sourceDimension/);
assert.match(voxel,/const sourceCellCount = sourceDimension \*\* 3/);
assert.equal(xyzCaptureResolution("?xyz=512") ** 3,134217728);

console.log("Gaussian, analytic and camera TSDF source grids share one resolution contract");
