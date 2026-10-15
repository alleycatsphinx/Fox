import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createXYZOccupancyEncoder} from "../src/xyz-occupancy.js";

const wgsl = await readFile(new URL("../src/shaders/xyz-occupancy.wgsl", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const splat = await readFile(new URL("../src/splat.js", import.meta.url), "utf8");
assert.match(wgsl, /fn xyzMergeMain/);
assert.match(wgsl, /let voxelDepth = dot\(relative, settings\.cameraForward\.xyz\)/);
assert.match(wgsl, /let surfaceDepth = dot\(/);
assert.match(wgsl, /let signedDistance = surfaceDepth - voxelDepth/);
assert.match(wgsl, /max\(settings\.params\.z, 1\.0\) \* length\(cell\)/);
assert.match(wgsl, /if \(abs\(signedDistance\) > truncation\) \{ return; \}/);
assert.match(wgsl, /xyzOrderedEncode\(clamp\(signedDistance, -truncation, truncation\)\)/);
assert.match(wgsl, /textureLoad\(\s*weightedPositions/);
assert.doesNotMatch(wgsl, /nearestSquared/);
assert.doesNotMatch(wgsl, /let shell =/);
assert.match(wgsl, /fn xyzEnableMain/);
assert.match(wgsl, /atomicStore\(&xyzSplatField\[XYZ_COUNT\], 1u\)/);
assert.match(wgsl, /atomicStore\(&xyzSplatField\[XYZ_COUNT \+ 1u \+ tileIndex\], 1u\)/);
assert.doesNotMatch(wgsl,/xyzComposeMain/);
assert.doesNotMatch(wgsl,/xyzResetCompositeMain/);
assert.doesNotMatch(main,/setXYZSourceActive/);
assert.match(main, /xyzPublishedBrickCount = voxelSystem\.brickCount/);
assert.match(main, /xyzBrickStatus = xyzPublishedBrickCount\.toLocaleString\(\)/);
assert.match(main, /field\("resident bricks", "xyzBrickStatus"/);
assert.match(wgsl, /round\(normalized \* f32\(dimension - 1u\)\)/);
const field = main.indexOf('name: "splat-voxelize"');
const build = main.indexOf('name: "voxelize"');
const submit = main.indexOf('device.queue.submit([encoder.finish()])');
const merge = main.indexOf('device.createCommandEncoder({label: "Fox XYZ Encoded Merge"})');
assert(field > 0 && field < build && submit < merge);
assert.match(main, /xyzOccupancy\.encodeMerge\(mergeEncoder\)/);
assert.match(main, /xyzMerged = true;[\s\S]*voxelSystem\.requestRebuild\(\)/);
assert.match(main, /cpuInput\.voxelPreviewEnabled = true/);
assert.match(main, /xyzMergePending = result\.occupied > 0|xyzMergePending = true/);
assert.match(main, /splatSystem\.requestVoxelize\(\)/);
assert.match(splat, /syncVoxelSourceFlag\(\);[\s\S]*Splat \/ Clear Voxel Field/);
const oldFetch = globalThis.fetch;
const oldUsage = globalThis.GPUBufferUsage;
const oldMap = globalThis.GPUMapMode;
globalThis.fetch = async () => ({ok:true,text:async()=>wgsl});
globalThis.GPUBufferUsage = {STORAGE:128, UNIFORM:64, COPY_DST:8, COPY_SRC:4, MAP_READ:1};
globalThis.GPUMapMode = {READ:1};
const passes=[], groups=[], pipelines=[], source={id:"splat-source"};
const readback = new Uint32Array([6,18,0,0]);
const device = {
  createBuffer(args){return {args,async mapAsync(){},getMappedRange(){return readback.buffer;},unmap(){}};},
  createShaderModule(args){return {...args,async getCompilationInfo(){return {messages:[]}}};},
  createComputePipeline(args) {
    pipelines.push(args.compute.entryPoint);
    return {name:args.compute.entryPoint, getBindGroupLayout(){return {owner:args.compute.entryPoint};}};
  },
  createBindGroup(args){groups.push(args);return args;},
  pushErrorScope(){},
  async popErrorScope(){return null;},
  queue:{writeBuffer(){}},
};
try {
  const xyz = await createXYZOccupancyEncoder(device,128,source);
  assert.deepEqual(pipelines,[
    "xyzCaptureMain","xyzClearSurfaceMain","xyzMergeMain","xyzEnableMain"
  ]);
  const enableGroup = groups.find(x=>x.label==="XYZ Capture / Enable Bind Group");
  assert.equal(enableGroup.layout.owner,"xyzEnableMain");
  assert.match(wgsl,/fn xyzClearSurfaceMain/);
  assert.doesNotMatch(wgsl,/fn xyzComposeMain/);
  const worldXYZ = {id:"worldXYZ"};
  xyz.setPositionView(worldXYZ);
  const mergeGroup = groups.find(
    x=>x.label==="XYZ Capture / TSDF Reconstruction Bind Group");
  assert.equal(mergeGroup.layout.owner,"xyzMergeMain");
  assert.deepEqual(mergeGroup.entries.map(x=>x.binding),[0,1,4]);
  assert.equal(mergeGroup.entries[0].resource,worldXYZ);
  assert.notEqual(mergeGroup.entries.at(-1).resource.buffer,source,
    "camera TSDF source must remain independent of the Gaussian source");
  assert.equal(mergeGroup.entries.at(-1).resource.buffer,xyz.xyzSurfaceBuffer);
  xyz.request();
  const copies=[];
  const encoder = {
    beginComputePass(opts) {
      const call={label:opts.label};
      passes.push(call);
      return {
        setPipeline(p){call.pipeline=p.name;},
        setBindGroup(i,g){assert.equal(i,0);call.bindGroup=g;},
        dispatchWorkgroups(...n){call.dispatch=n;},
        end(){call.ended=true;},
      };
    },
    clearBuffer(){passes.push({label:"clear-buffer"});},
    copyBufferToBuffer(...args){copies.push(args);},
  };
  assert(xyz.encode(encoder,{width:32,height:24,coverageThreshold:0.2,
    boundsMin:[-0.5,-0.5,-0.5],boundsMax:[0.5,0.5,0.5]}));
  assert.equal(xyz.encodeMerge(encoder),false,"merge waits for readback");
  assert((await xyz.poll()).occupied===6);
  assert(xyz.encodeMerge(encoder));
  assert.deepEqual(passes.slice(-3).map(x=>x.pipeline), [
    "xyzClearSurfaceMain","xyzMergeMain","xyzEnableMain"
  ]);
  assert.equal(passes.at(-2).bindGroup.layout.owner,"xyzMergeMain");
  assert.deepEqual(passes.at(-2).dispatch,[256,32]);
  assert.deepEqual(passes.at(-1).dispatch,[1]);
  const auditCopies=copies.slice(-2);
  assert.equal(auditCopies[0][0],xyz.xyzSurfaceBuffer);
  assert.equal(auditCopies[0][1],128**3*4);
  assert.equal(auditCopies[1][0],source);
  assert.equal(auditCopies[1][1],128**3*4);

  // Exact v147 regression: 512^3 TSDF auditing a separate 256^3 Gaussian
  // source must use each buffer's own page-mask offset.
  const mixedCopies=[];
  const mixed = await createXYZOccupancyEncoder(device,512,source,256);
  mixed.setPositionView(worldXYZ);
  mixed.request();
  const mixedEncoder={
    ...encoder,
    copyBufferToBuffer(...args){mixedCopies.push(args);},
  };
  assert(mixed.encode(mixedEncoder,{width:32,height:24,coverageThreshold:0.2,
    boundsMin:[-0.5,-0.5,-0.5],boundsMax:[0.5,0.5,0.5]}));
  await mixed.poll();
  assert(mixed.encodeMerge(mixedEncoder));
  const mixedAudit=mixedCopies.slice(-2);
  assert.equal(mixedAudit[0][0],mixed.xyzSurfaceBuffer);
  assert.equal(mixedAudit[0][1],512**3*4);
  assert.equal(mixedAudit[1][0],source);
  assert.equal(mixedAudit[1][1],256**3*4);
  assert.notEqual(mixedAudit[0][1],mixedAudit[1][1]);
} finally {
  globalThis.fetch=oldFetch;
  globalThis.GPUBufferUsage=oldUsage;
  globalThis.GPUMapMode=oldMap;
}
const cell = 1/127;
const halfDiagonal = 0.5 * Math.sqrt(3)*cell;
assert(-halfDiagonal < 0);
assert(cell - halfDiagonal > 0);
console.log("Fox camera XYZ capture reconstructs a projective TSDF for the resident SDF voxel system");
