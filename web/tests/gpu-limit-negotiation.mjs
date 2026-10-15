import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const voxel = await readFile(new URL("../src/voxel.js", import.meta.url), "utf8");
const xyz = await readFile(new URL("../src/xyz-occupancy.js", import.meta.url), "utf8");
const xyzShader = await readFile(new URL("../src/shaders/xyz-occupancy.wgsl", import.meta.url), "utf8");

assert.match(main,/const DEEP_REFINEMENT_STORAGE_BUFFERS = 10/);
assert.match(main,/adapter\.limits\.maxStorageBuffersPerShaderStage >=/);
assert.match(main,/requiredLimits\.maxStorageBuffersPerShaderStage =\s*DEEP_REFINEMENT_STORAGE_BUFFERS/);
assert.match(main,/deepRefinementSupported,/);

assert.match(voxel,/selector\.deepRefinementSupported \?\? true/);
assert.match(voxel,/const deepClassifyPipeline = deepRefinementSupported/);
assert.match(voxel,/const maxSupportedRefinementDepth =\s*deepRefinementSupported \? VOXEL_MAX_REFINEMENT_DEPTH : 1/);
assert.match(voxel,/const deepClassifyBindGroups = deepRefinementSupported/);

assert.match(xyz,/function dispatchLinear\(pass, invocationCount\)/);
assert.match(xyz,/const x = Math\.min\(groups, 256\)/);
assert.match(xyz,/pass\.dispatchWorkgroups\(x, y\)/);
assert.match(xyzShader,/const XYZ_DISPATCH_GROUPS_X: u32 = 256u/);
assert.match(xyzShader,/fn xyzLinearDispatchIndex\(id: vec3<u32>\)/);
assert.match(xyzShader,/id\.x \+ id\.y \* XYZ_DISPATCH_ROW_INVOCATIONS/);

const groups256 = Math.ceil((256 ** 3) / 256);
assert.equal(groups256, 65536);
const x = Math.min(groups256, 256);
const y = Math.ceil(groups256 / x);
assert.deepEqual([x,y],[256,256]);
assert(x <= 65535 && y <= 65535);

console.log("Fox requests deep-refinement storage limits when supported and tiles 256^3 XYZ dispatches");
