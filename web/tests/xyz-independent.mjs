import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
const field = await readFile(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
const xyz = await readFile(new URL("../src/shaders/xyz-occupancy.wgsl",import.meta.url),"utf8");
const splat = await readFile(new URL("../src/shaders/splat.wgsl",import.meta.url),"utf8");
const host = await readFile(new URL("../src/main.js",import.meta.url),"utf8");
const xyzHost = await readFile(new URL("../src/xyz-occupancy.js",import.meta.url),"utf8");
const voxelHost = await readFile(new URL("../src/voxel.js",import.meta.url),"utf8");
const {CONFIG,createDefaultState,packConfig} = await import("../src/config.js");
const state=createDefaultState();
state.sourceControl=[0,0,4,1];
const buffer=packConfig(state);
assert.equal(new Uint32Array(buffer)[CONFIG.sourceControl/4+3],1,
  "an explicitly selected Gaussian source must reach the GPU via sourceControl.w");
state.sourceControl[3]=0;
assert.equal(new Uint32Array(packConfig(state))[CONFIG.sourceControl/4+3],0);

// Exercise the real CPU-to-GPU voxel configuration argument, rather than
// testing the checkbox semantics by reimplementing them in a test.
const configStart=host.indexOf("function writeCurrentVoxelConfig() {");
const configEnd=host.indexOf("function syncVoxelSourceRevision()",configStart);
assert(configStart>=0&&configEnd>configStart);
let lastArgs;
const control={
  voxelRefinementEnabled:false,
  voxelRefinementThreshold:0.2,
  voxelRefinementBudget:12345,
  voxelGrandchildBudget:2345,
  voxelRefinementDepth:4,
  voxelWireframeEnabled:false,
  voxelCellWireframeEnabled:false,
  voxelCellSurfaceBand:0,
  voxelWireframeTint:[1,1,1],
  voxelTraversalMode:0,
  voxelRefinedParentWireframeEnabled:false,
  voxelChildBrickWireframeEnabled:false,
  voxelAdaptiveCellWireframeEnabled:false,
  voxelAdaptiveWireframeXray:false,
  fieldVoxelizeEnabled:false,
  splatVoxelizeEnabled:false,
  encoderStreaming:false,
};
const context={cpuInput:control,xyzMerged:true,encodingRequested:false,
  currentVoxelMode(){return 1;},
  encodingSourceSelected(){return true;},
  voxelSystem:{writeConfig(...args){lastArgs=args;}}};
vm.runInNewContext(host.slice(configStart,configEnd),context);
const check=()=>{vm.runInNewContext("writeCurrentVoxelConfig()",context);return lastArgs.at(-1);};
assert.equal(check(),true,"XYZ-only rebuild flag is set with no conventional sources");
assert.equal(lastArgs[6],false,"XYZ does not invent a second refinement policy");
assert.equal(lastArgs[7],0.2,"XYZ uses the shared refinement threshold");
assert.equal(lastArgs[8],12345,"XYZ uses the shared L1 budget");
assert.equal(lastArgs[9],2345,"XYZ uses the shared deep budget");
assert.equal(lastArgs[14],4,"XYZ uses the shared maximum adaptive depth");

control.voxelRefinementEnabled=true;
assert.equal(check(),true);
assert.equal(lastArgs[6],true,"explicit shared refinement applies to XYZ");
assert.equal(lastArgs[14],4);
control.fieldVoxelizeEnabled=true;
assert.equal(check(),false,"analytic source selection disables XYZ-only restriction");
control.fieldVoxelizeEnabled=false;
control.splatVoxelizeEnabled=true;
assert.equal(check(),true,"Gaussian selection still materializes the TSDF-only source");
control.splatVoxelizeEnabled=false;
context.xyzMerged=false;
assert.equal(check(),false,"no captured XYZ source never activates XYZ-only");

const page = field.slice(
  field.indexOf("fn voxelizePage("),
  field.indexOf("fn voxelSculptWriteMain(",field.indexOf("fn voxelizePage("))
);
assert.match(page,/xyzIndependentPages\[xyzIndex\] != 0u/);
assert.match(voxelHost,/xyzOnlyRequested = !!xyzOnly/);
assert.match(field,/fn xyzStandaloneSample\(p: vec3<f32>\)/);
assert.match(field,/fn adaptiveVoxelSourceSample\(p: vec3<f32>\)/);
const refinement = field.slice(field.indexOf("fn voxelClassifyRefinementMain("));
assert.match(refinement,/adaptiveVoxelSourceSample\(childCenter\)/);
assert.match(refinement,/adaptiveVoxelSourceSample\(point\)\.distance/);
assert.doesNotMatch(refinement,/voxelSourceSample\(childCenter\)/);
assert.match(field,/xyzIndependentPages\[xyzVoxelIndex\(q\)\]/);
const xyzBranch = page.slice(page.indexOf("fn voxelizePage("));
assert.match(xyzBranch,/if \(xyzOnly\) \{\s*fieldSample = xyzStandaloneSample\(center\);\s*\} else \{\s*fieldSample = voxelSourceSample\(center\);/);
assert.match(xyzBranch,/if \(xyzOnly\) \{\s*voxelDistances\[voxelSharedBrick \* b \* b \* b \+ sampleIndex\] =\s*xyzStandaloneSample\(position\).distance;/);
const xyzSample = field.slice(field.indexOf("fn xyzStandaloneSample("),field.indexOf("fn voxelizePage("));
assert.doesNotMatch(xyzSample,/splatVoxelSource\[/,
  "XYZ-only brick samples must never read the shared Gaussian source");
assert.match(xyzSample,/for \(var z = 0u; z < 2u; z\+\+\)/);
assert.match(xyzSample,/for \(var y = 0u; y < 2u; y\+\+\)/);
assert.match(xyzSample,/for \(var x = 0u; x < 2u; x\+\+\)/);
assert.match(voxelHost,/xyzOnly \? 65536 : 0/);
assert.match(voxelHost,/entryPoint: "xyzVoxelizeMain"/);
assert.match(voxelHost,/xyzOnlyRequested \? xyzVoxelizePipeline : voxelizePipeline/);
assert.match(voxelHost,/get lastBuildSource\(\)/);
const xyzEntry = field.slice(field.indexOf("fn xyzVoxelizeMain("),
  field.indexOf("fn voxelSculptWriteMain("));
assert.match(xyzEntry,/atomicAdd\(&voxelBrickCount\[1\], 1u\)/);
assert.match(xyzEntry,/atomicAdd\(&voxelBrickCount\[2\], 1u\)/);
assert.match(xyzEntry,/atomicAdd\(&voxelBrickCount\[3\], 1u\)/);
assert.match(xyzEntry,/if \(supported\) \{/);
assert.match(xyzEntry,/atomicStore\(&voxelPages\[index\], 0u\)/);
assert.match(xyzEntry,/xyzIndependentPages\[XYZ_VOXEL_COUNT \+ 1u \+ index\]/);
assert.doesNotMatch(xyzEntry,/voxelizePage\(/,
  "standalone XYZ entry must not call conventional materializer");
assert.match(field,/voxelizePage\(pageCoord, localIndex, false\)/);
assert.match(host,/const xyzOnly = cpuInput\.splatSplitCompare \|\|[\s\S]*xyzMerged/);
assert.match(host,/cpuInput\.voxelRefinementEnabled/);
assert.match(host,/cpuInput\.voxelRefinementDepth/);
assert.match(field,/return sampleMake\(1e6, 1e6, 1e6, 0u\)/);
assert.match(xyzHost,/xyzPageBounds: xyzPages > 0/);
assert.match(host,/field\("brick sample source", "xyzVoxelInputStatus"/);
assert.match(host,/cpuInput\.xyzVoxelInputStatus = voxelSystem\.lastBuildSource/);
assert.match(page,/if \(xyzOnly\) \{\s*generate = xyzPage;/,
  "camera-only allocations must be limited to XYZ pages");
assert.match(page,/if \(xyzPage\) \{\s*generate = true;/,
  "XYZ pages must still union with a deliberately selected field");
assert.match(
  page,
  /generate = splatPageSupported\(pageCoord\);/,
  "unified conventional source-grid support mask must drive page allocation"
);
assert.doesNotMatch(page,/generate = config\.sourceControl\.y != 0u/);
assert.match(xyz,/fn xyzClearSurfaceMain/);
assert.doesNotMatch(xyz,/fn xyzComposeMain/);
assert.match(xyz,/xyzSplatField\[index\]/);
assert.doesNotMatch(xyz,/compositeSplatField/);
assert.match(xyzHost,/Independent Distance Source/);
assert.match(voxelHost,/xyzSurfaceBuffer/);
assert.match(voxelHost,/binding: 56, resource: \{ buffer: independentXYZBuffer \}/);
assert.match(host,/xyzSurfaceBuffer: xyzOccupancy\.xyzSurfaceBuffer/);
assert.match(field,/@group\(0\) @binding\(56\) var<storage, read> xyzIndependentPages/);
assert.match(field,/fn conventionalVoxelSourceSample\(p: vec3<f32>\)/);
assert.match(field,/fn voxelSourceSample\(p: vec3<f32>\)/);
assert.match(field,/let xyz = xyzStandaloneSample\(p\)/);
assert.match(field,/return opUnion\(conventional, xyz\)/);
assert.match(xyzHost,/function encodeMerge\(encoder\)/);
assert.doesNotMatch(host,/replaceBaseline:/);
assert.match(host,/state\.sourceControl\[3\] = 0/);
assert.doesNotMatch(xyz,/fn xyzResetCompositeMain/);
assert.doesNotMatch(xyzHost,/composePipeline/);
assert.match(xyzHost,/merge\.setPipeline\(mergePipeline\)/);
assert.doesNotMatch(
  host.slice(
    host.indexOf('name: "source-grid-conventional-clear"'),
    host.indexOf('name: "voxelize"')
  ),
  /splatSystem\.voxelSourceEnabled/
);
assert.doesNotMatch(host,/xyzRestorePending/);
assert.doesNotMatch(host,/xyzRestorePending/);
assert.doesNotMatch(host,/setXYZSourceActive/);
const captureHelper = splat.slice(
  splat.indexOf("fn compositedSplatPosition"),
  splat.indexOf("@fragment", splat.indexOf("fn compositedSplatPosition"))
);
assert.doesNotMatch(captureHelper,/fieldDepthTexture/,
  "XYZ camera capture must not be occluded by previously encoded geometry");
const expectedPage = q => Math.min(Math.floor((q * 16) / 127),15);
for (let pageId=0;pageId<16;pageId++) {
  const center = (pageId + 0.5)/16;
  const index = Math.round(center*127);
  const supportPage = expectedPage(index);
  assert(Math.abs(supportPage-pageId)<=1);
}
console.log("Fox independent XYZ surface, no-voxel page allocation, and camera depth isolation tests passed");
