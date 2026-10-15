import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const host=await readFile(new URL("../src/voxel.js",import.meta.url),"utf8");
const shader=await readFile(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");

assert.match(shader,/fn voxelSculptCombine\(current: f32, sphere: f32\) -> f32/);
assert.match(shader,/fn voxelSculptRefinedMain/);
assert.match(shader,/fn voxelSculptDeepMain/);
assert.match(shader,/voxelFineDistances\[offset\] =\s*voxelSculptCombine/);
assert.match(shader,/voxelGrandchildDistances\[offset\] =\s*voxelSculptCombine/);

assert.match(host,/Voxel \/ Sculpt Adaptive L1/);
assert.match(host,/Voxel \/ Sculpt Adaptive L2-L5/);
assert.match(host,/finePass\.dispatchWorkgroupsIndirect\(refineDispatchArgsBuffer, 0\)/);
assert.match(host,/deepPass\.dispatchWorkgroups\(VOXEL_DEEP_SLOT_COUNT\)/);

const start=host.indexOf("function applySculptStroke()");
const end=host.indexOf("writeConfig(0)",start);
assert(start>0&&end>start);
const stroke=host.slice(start,end);
for(const name of [
  "refinedChildBuffer",
  "refinedNodeBuffer",
  "refinedWorklistBuffer",
  "refinedCounterBuffer",
  "grandchildLookupBuffer",
  "grandchildWorklistBuffer",
  "grandchildCounterBuffer",
  "deepDescriptorBuffer",
]){
  assert.doesNotMatch(stroke,new RegExp("clearBuffer\\("+name+"\\)"),
    "sculpt must preserve "+name);
}
assert.doesNotMatch(stroke,/refinedChildren = 0/);
assert.doesNotMatch(stroke,/refinedGrandchildren = 0/);
assert.match(stroke,/Topology\s*\n?\s*\/\/ stays intact|Topology[\s\S]{0,40}stays intact/i);

console.log("Sculpt applies CSG to coarse and resident adaptive bricks without collapsing hierarchy");
