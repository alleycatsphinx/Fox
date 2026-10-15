import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
const voxel=await readFile(new URL("../src/voxel.js",import.meta.url),"utf8");
const field=await readFile(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
const guides=await readFile(new URL("../src/scene-guides.js",import.meta.url),"utf8");

assert.match(voxel,/const VOXEL_CHILD_COUNT = VOXEL_PAGE_COUNT \* 8/);
assert.match(voxel,/const VOXEL_MAX_REFINED_CHILDREN = VOXEL_CHILD_COUNT/);
assert.match(field,/const VOXEL_L1_SLOT_CAPACITY: u32 = 32768u/);
assert.match(main,/voxelRefinementBudget: 32768/);
assert.match(main,/max: 32768/);
assert.match(main,/savedBudget >= 8192 \? 32768/);

const configStart=main.indexOf("function writeCurrentVoxelConfig() {");
const configEnd=main.indexOf("function syncVoxelSourceRevision()",configStart);
const config=main.slice(configStart,configEnd);
assert.match(config,/cpuInput\.voxelRefinementEnabled/);
assert.doesNotMatch(config,/xyzHighResolution/);
assert.doesNotMatch(main,/field\(.*xyzHighResolution/);
assert.doesNotMatch(config,/\? 1 : cpuInput\.voxelRefinementDepth/);
assert.match(config,/cpuInput\.voxelRefinementThreshold/);
assert.match(config,/cpuInput\.voxelGrandchildBudget/);
assert.match(config,/cpuInput\.voxelRefinementDepth/);


assert.match(main,/voxelMinimumSurfaceDepth: 2/);
assert.match(main,/voxelGrandchildBudget: 8192/);
assert.match(main,/field\("minimum surface detail", "voxelMinimumSurfaceDepth"/);
assert.match(config,/cpuInput\.voxelMinimumSurfaceDepth/);

assert.match(voxel,/effectiveRefinementEnabled = !!refineEnabled \|\| minSurfaceDepth > 0/);
assert.match(voxel,/\(effectiveRefinementEnabled \? 64 : 0\)/);
assert.match(voxel,/\(\(minSurfaceDepth & 7\) << 17\)/);

assert.match(field,/fn voxelMinimumSurfaceDepth\(\) -> u32/);
assert.match(field,/let forceSurfaceDetail = voxelMinimumSurfaceDepth\(\) >= 1u/);
assert.match(field,/let forceSurfaceDetail = voxelMinimumSurfaceDepth\(\) >= 2u/);
assert.match(field,/let forceSurfaceDetail = voxelMinimumSurfaceDepth\(\) >= depth/);
assert.match(field,/if \(!forceSurfaceDetail &&\s*discrepancy <= voxelConfig\.refinement\.x\) \{ return; \}/);
assert.match(field,/if \(forceSurfaceDetail\) \{\s*detailImportance = 1\.0;\s*\}/);

const voxelMain=field.slice(field.indexOf("fn voxelFieldMain("),field.indexOf("fn fieldMain("));
assert.match(voxelMain,/let depth = select\(\s*config\.farPlane,\s*hit\.distance \* rayForward,\s*hit\.hit != 0u/);
assert.doesNotMatch(voxelMain,/analyticHit\.distance \* rayForward/);
assert.match(guides,/viewDepth > nearestDepth\(in\.position\)/);

console.log("TSDF and analytic SDF share refinement policy with an L2 minimum surface-detail floor; guide depth follows visible voxel field");
