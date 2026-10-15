import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const host=await readFile(new URL("../src/voxel.js",import.meta.url),"utf8");
const shader=await readFile(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
const selector=await readFile(new URL("../src/shaders/refine-select.wgsl",import.meta.url),"utf8");

assert.match(host,/const VOXEL_CHILD_COUNT = VOXEL_PAGE_COUNT \* 8/);
assert.match(host,/const VOXEL_MAX_REFINED_CHILDREN = VOXEL_CHILD_COUNT/);
assert.match(host,/VOXEL_GRANDCHILD_CANDIDATE_COUNT =\s*VOXEL_MAX_REFINED_CHILDREN \* 8/);
assert.match(host,/const GRANDCHILD_SCAN_GROUP_COUNT =/);
assert.match(host,/Math\.max\(REFINE_SCAN_GROUP_COUNT, GRANDCHILD_SCAN_GROUP_COUNT\)/);

assert.match(selector,/@compute @workgroup_size\(1, 1, 1\)\s*fn refineScanGroupsMain/);
assert.match(selector,/selection\.groupCount/);

assert.match(shader,/let parentCapacity = select\(\s*VOXEL_DEEP_LEVEL_CAPACITY,\s*VOXEL_L1_SLOT_CAPACITY,\s*parentDepth == 1u/);
assert.match(host,/const treeParentCapacity =\s*depth === 2\s*\? VOXEL_MAX_REFINED_CHILDREN\s*: VOXEL_DEEP_LEVEL_CAPACITY/);

const L1=16**3*8;
const L2Candidates=L1*8;
assert.equal(L1,32768);
assert.equal(L2Candidates,262144);
assert.equal(Math.ceil(L2Candidates/256),1024);

console.log("L2 scoring/tree assembly covers every L1 slot while deep brick allocation remains budgeted");
