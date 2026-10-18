import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createXYZOccupancyEncoder} from "../src/xyz-occupancy.js";

const wgsl = await readFile(
  new URL("../src/shaders/xyz-occupancy.wgsl", import.meta.url), "utf8"
);
const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const splat = await readFile(new URL("../src/splat.js", import.meta.url), "utf8");

assert.match(wgsl, /fn xyzMergeMain/);
assert.match(wgsl, /let signedDistance = surfaceDepth - voxelDepth/);
assert.match(wgsl, /let candidate = clamp\(/);
assert.match(wgsl, /settings\.params\.w >= 0\.5/);
assert.match(wgsl, /atomicLoad\(&xyzSplatField\[index\]\)/);
assert.match(wgsl, /const XYZ_PACKED_DISTANCE_RANGE: f32 = 0\.125/);
assert.match(wgsl, /const XYZ_MAX_FUSION_WEIGHT: u32 = 256u/);
assert.match(wgsl, /fn xyzPackedWeight/);
assert.match(wgsl, /fn xyzPackedDistance/);
assert.match(wgsl, /fn xyzPackDistanceWeight/);
assert.match(wgsl, /candidateConfidence/);
assert.match(wgsl, /previous \* f32\(effectivePreviousWeight\)/);
assert.match(wgsl, /candidate \* f32\(candidateWeight\)/);
assert.match(wgsl, /xyzPackDistanceWeight\(fused, fusedWeight\)/);
assert.match(wgsl, /capturePages\[pageIndex\]/);
assert.doesNotMatch(wgsl, /round\(normalized \* f32\(dimension - 1u\)\)/);
assert.match(wgsl, /fn xyzClearSurfaceMain/);
assert.match(wgsl, /fn xyzEnableMain/);
assert.match(wgsl, /atomicStore\(&xyzSplatField\[XYZ_COUNT\], 1u\)/);

const gaussian = main.indexOf('name: "source-grid-conventional-clear"');
const analytic = main.indexOf('name: "source-grid-field"');
const build = main.indexOf('name: "voxelize"');
assert(gaussian > 0 && gaussian < analytic && analytic < build);
assert.match(main, /xyzOccupancy\.encodeMerge\(mergeEncoder\)/);
assert.match(main, /xyzMerged = true;[\s\S]*requestEncodingBlit\(\)/);
assert.match(main, /accumulate: cpuInput\.xyzAccumulateEnabled/);
assert.match(main, /field\("accumulate captures", "xyzAccumulateEnabled"/);
assert.match(splat, /Splat \/ Clear Voxel Field/);

const oldFetch = globalThis.fetch;
const oldUsage = globalThis.GPUBufferUsage;
const oldMap = globalThis.GPUMapMode;
globalThis.fetch = async () => ({ok:true,text:async()=>wgsl});
globalThis.GPUBufferUsage = {
  STORAGE:128, UNIFORM:64, COPY_DST:8, COPY_SRC:4, MAP_READ:1
};
globalThis.GPUMapMode = {READ:1};

const passes=[];
const groups=[];
const pipelines=[];
const source={id:"shared-conventional-source"};
const readback = new Uint32Array([6,18,0,0]);
const device = {
  createBuffer(args) {
    return {
      args,
      async mapAsync(){},
      getMappedRange(){return readback.buffer;},
      unmap(){}
    };
  },
  createShaderModule(args) {
    return {...args,async getCompilationInfo(){return {messages:[]}}};
  },
  createComputePipeline(args) {
    pipelines.push(args.compute.entryPoint);
    return {
      name:args.compute.entryPoint,
      getBindGroupLayout(){return {owner:args.compute.entryPoint};}
    };
  },
  createBindGroup(args){groups.push(args);return args;},
  pushErrorScope(){},
  async popErrorScope(){return null;},
  queue:{writeBuffer(){}},
};

function makeEncoder(copies) {
  return {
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
}

try {
  const xyz = await createXYZOccupancyEncoder(device,128,source,128);
  assert.deepEqual(pipelines,[
    "xyzCaptureMain","xyzClearSurfaceMain","xyzMergeMain","xyzEnableMain"
  ]);
  const worldXYZ={id:"worldXYZ"};
  xyz.setPositionView(worldXYZ);

  const captureGroup=groups.find(x=>x.label==="XYZ Capture / Bind Group");
  assert.deepEqual(captureGroup.entries.map(x=>x.binding),[0,1,2,3]);
  assert.notEqual(
    captureGroup.entries.find(x=>x.binding===2).resource.buffer,
    xyz.xyzSurfaceBuffer,
    "per-capture observation support must not alias persistent TSDF"
  );

  // Default/additive capture: no persistent clear before merge.
  xyz.request();
  const copies=[];
  const encoder=makeEncoder(copies);
  assert(xyz.encode(encoder,{
    width:32,height:24,coverageThreshold:0.2,accumulate:true,
    boundsMin:[-0.5,-0.5,-0.5],boundsMax:[0.5,0.5,0.5]
  }));
  assert.equal(xyz.encodeMerge(encoder),false,"merge waits for capture readback");
  const first=await xyz.poll();
  assert.equal(first.accumulated,true);
  assert(xyz.encodeMerge(encoder));
  const additivePipelines=passes.filter(x=>x.pipeline).slice(-2).map(x=>x.pipeline);
  assert.deepEqual(additivePipelines,["xyzMergeMain","xyzEnableMain"]);

  const auditCopies=copies.slice(-2);
  assert.equal(auditCopies[0][0],xyz.xyzSurfaceBuffer);
  assert.equal(auditCopies[0][1],128**3*4);
  assert.equal(auditCopies[1][0],source);
  assert.equal(auditCopies[1][1],128**3*4);

  // Replacement capture explicitly clears persistent TSDF first.
  xyz.request();
  const replacementCopies=[];
  const replacementEncoder=makeEncoder(replacementCopies);
  assert(xyz.encode(replacementEncoder,{
    width:32,height:24,coverageThreshold:0.2,accumulate:false,
    boundsMin:[-0.5,-0.5,-0.5],boundsMax:[0.5,0.5,0.5]
  }));
  const second=await xyz.poll();
  assert.equal(second.accumulated,false);
  assert(xyz.encodeMerge(replacementEncoder));
  const replacementPipelines=passes.filter(x=>x.pipeline).slice(-3).map(x=>x.pipeline);
  assert.deepEqual(
    replacementPipelines,
    ["xyzClearSurfaceMain","xyzMergeMain","xyzEnableMain"]
  );
} finally {
  globalThis.fetch=oldFetch;
  globalThis.GPUBufferUsage=oldUsage;
  globalThis.GPUMapMode=oldMap;
}

console.log(
  "Fox camera TSDF supports persistent additive fusion and explicit replacement"
);
