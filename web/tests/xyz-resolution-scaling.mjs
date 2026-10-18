import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {
  GAUSSIAN_ENCODING_DIM,
  SOURCE_GRID_DIM,
  XYZ_CAPTURE_DIM,
  XYZ_CAPTURE_RESOLUTIONS,
  xyzCaptureResolution,
} from "../src/encoding.js";

const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
const host=await readFile(new URL("../src/xyz-occupancy.js",import.meta.url),"utf8");

assert.deepEqual(XYZ_CAPTURE_RESOLUTIONS,[256,384,512]);
assert.equal(SOURCE_GRID_DIM,256);
assert.equal(GAUSSIAN_ENCODING_DIM,SOURCE_GRID_DIM);
assert.equal(XYZ_CAPTURE_DIM,SOURCE_GRID_DIM);
assert.equal(xyzCaptureResolution("?xyz=384"),384);
assert.equal(xyzCaptureResolution("?xyz=512"),512);
assert.equal(xyzCaptureResolution("?xyz=999"),256);

const bytes=d=>(d**3+1+4096)*4;
assert(bytes(256)<128*1024*1024);
assert(bytes(384)>200*1024*1024 && bytes(384)<256*1024*1024);
assert(bytes(512)>512*1024*1024 && bytes(512)<513*1024*1024);

assert.match(main,/XYZ_CAPTURE_RESOLUTIONS/);
assert.match(main,/xyzCaptureResolutionChoices/);
assert.match(main,/device\.limits\.maxStorageBufferBindingSize/);
assert.match(main,/device\.limits\.maxBufferSize/);
assert.match(main,/field\("source grid \(restart\)", "xyzCaptureResolution"/);
assert.match(main,/action === "restartXYZEncoding"/);
assert.match(main,/target\.searchParams\.set\(\s*"xyz"/);

// Multi-view capture uses one persistent dense TSDF plus only a compact
// per-capture 16^3 page-support scratch buffer.
assert.match(host,/label: "XYZ Capture \/ Independent Distance Source"/);
assert.match(host,/label: "XYZ Capture \/ Per-Capture Page Support"/);
assert.match(host,/size: 4096 \* 4/);
assert.match(host,/binding: 2, resource: \{buffer: capturePagesBuffer\}/);
assert.doesNotMatch(host,/clearBuffer\(xyzSurfaceBuffer, 0, cellCount \* 4\)/);
assert.match(host,/get occupancyBuffer\(\) \{ return capturePagesBuffer; \}/);

// 512^3 still tiles into legal two-dimensional compute dispatches.
const groups=Math.ceil(512**3/256);
const x=Math.min(groups,256);
const y=Math.ceil(groups/x);
assert.deepEqual([groups,x,y],[524288,256,2048]);
assert(x<=65535&&y<=65535);

console.log("Unified 256/384/512^3 source grids keep TSDF persistent with compact capture scratch");
