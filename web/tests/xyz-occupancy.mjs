import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createXYZOccupancyEncoder } from "../src/xyz-occupancy.js";

const shader = await readFile(new URL("../src/shaders/xyz-occupancy.wgsl", import.meta.url), "utf8");
const splatShader = await readFile(new URL("../src/shaders/splat.wgsl", import.meta.url), "utf8");
const splatJS = await readFile(new URL("../src/splat.js", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");

assert.match(shader,/weighted\.xyz \/ coverage/);
assert.match(shader,/atomicOr\(&capturePages\[pageIndex\], 1u\)/);
assert.match(shader,/atomicAdd\(&counts\[0\], 1u\)/);
assert.match(shader,/world - settings\.boundsMin\.xyz/);
assert.match(splatShader,/fn compositedSplatPosition\(in: VertexOut\) -> vec4<f32>/);
assert.match(splatShader,/return vec4<f32>\(world \* alpha, alpha\)/);
assert.match(splatJS,/format: "rgba16float"/);
assert.match(splatJS,/view: xyzView/);
assert.match(splatJS,/entryPoint: "xyzFragmentMain"/);
assert.match(splatJS,/encodeXYZCapture\(encoder\)/);
assert.match(splatJS,/capturePass.setPipeline\(xyzRenderPipeline\)/);
assert.match(splatJS,/if \(xyzCaptureRequested\) ensureXYZTarget\(\)/);
assert.match(main,/splatSystem\.requestXYZCapture\(\)/);
assert.match(main,/label: "Fox XYZ Capture"/);
assert.match(main,/action === "captureXYZ"/);
assert.match(main,/xyzOccupancy\.setPositionView\(splatSystem\.xyzView\)/);
const splatRender = main.indexOf('name: "splat-render"');
const particlesRender = main.indexOf('name: "particles-render"');
const frameSubmit = main.indexOf('device.queue.submit([encoder.finish()])');
const captureEncoder = main.indexOf('device.createCommandEncoder({ label: "Fox XYZ Capture" })');
assert(splatRender >= 0 && splatRender < particlesRender);
assert(frameSubmit >= 0 && frameSubmit < captureEncoder,
       "experimental capture must occur in a separate command buffer");
assert.match(splatJS, /accumulationPass.setPipeline\(renderPipeline\)/);

const oldFetch = globalThis.fetch;
const oldUsage = globalThis.GPUBufferUsage;
const oldMap = globalThis.GPUMapMode;
globalThis.fetch = async () => ({ok:true,text:async()=>shader});
globalThis.GPUBufferUsage = {STORAGE:128, UNIFORM:64, COPY_DST:8, COPY_SRC:4, MAP_READ:1};
globalThis.GPUMapMode = {READ:1};
const writes=[], pipelines=[], bindGroups=[], passes=[];
const byteView = new Uint32Array([2,4,0,0]);
const device={
  pushErrorScope(kind) {assert.equal(kind,"validation");},
  async popErrorScope() {return null;},
  createBuffer(args) {
    return {args, async mapAsync() {}, getMappedRange(){return byteView.buffer;}, unmap(){}};
  },
  createShaderModule(args){return {...args,async getCompilationInfo(){return {messages:[]}}};},
  createComputePipeline(args) {pipelines.push(args); return {getBindGroupLayout(){return {};}};},
  createBindGroup(args){bindGroups.push(args);return args;},
  createCommandEncoder() {
    return {
      clearBuffer(){passes.push("device-clear");},
      beginComputePass(args) {
        const call={label:args.label};
        passes.push(call);
        return {
          setPipeline(){},
          setBindGroup(){},
          dispatchWorkgroups(x,y){passes.push([x,y]);},
          end(){},
        };
      },
      finish(){return {kind:"clear"};},
    };
  },
  queue: {
    writeBuffer(...args){writes.push(args);},
    submit(){passes.push("submit");},
  }
};
try {
  const xyz=await createXYZOccupancyEncoder(device,128,{id:"shared-source"},128);
  assert.equal(pipelines.length,4);
  assert.equal(xyz.hasPositionView,false);
  xyz.setPositionView({name:"weighted_xyz"});
  assert.equal(xyz.hasPositionView,true);
  xyz.request();
  assert.equal(xyz.pending,true);
  const encoder={
    beginComputePass(args) {
      passes.push(args);
      return {setPipeline(){},setBindGroup(){},dispatchWorkgroups(x,y){passes.push([x,y]);},end(){}};
    },
    clearBuffer(){passes.push("clear");},
    copyBufferToBuffer(...args){passes.push("copy")}
  };
  assert.equal(xyz.encode(encoder,{
    width:60,height:35,coverageThreshold:0.2,
    boundsMin:[-0.5,-0.5,-0.5],boundsMax:[0.5,0.5,0.5],
  }),true);
  assert(passes.some(entry => Array.isArray(entry) && entry[0]===8 && entry[1]===5));
  assert.equal(xyz.pending,true);
  assert.equal(xyz.clear(),false,"cannot clear pending readback");
  assert.equal(xyz.encode(encoder,{
    width:60,height:35,boundsMin:[-0.5,-0.5,-0.5],boundsMax:[0.5,0.5,0.5],
  }),false);
  const result=await xyz.poll();
  assert.deepEqual(result,{
    occupied:2,
    coveredPixels:4,
    accumulated:true,
    dimension:128,
    width:60,
    height:35,
    captureNumber:1,
  });
  assert.equal(xyz.pending,false);
  assert.equal(xyz.clear(),true);
  assert.equal(xyz.result,null);
  const uniforms=writes.find(([, ,data])=>data instanceof Float32Array && data.length===32)?.[2];
  assert(uniforms);
  assert.equal(uniforms[8],128);
  assert(Math.abs(uniforms[9]-0.2)<1e-5);
  assert.equal(uniforms[10],3);
  assert.equal(uniforms[11],1);
  assert.deepEqual(Array.from(uniforms.slice(12,15)),[0,0,-1]);
  assert.deepEqual(Array.from(uniforms.slice(16,19)),[0,0,1]);
  assert.deepEqual(Array.from(uniforms.slice(20,23)),[1,0,0]);
  assert.deepEqual(Array.from(uniforms.slice(24,27)),[0,1,0]);
  assert.equal(uniforms[28],60);
  assert.equal(uniforms[29],35);
} finally {
  globalThis.fetch=oldFetch;
  globalThis.GPUBufferUsage=oldUsage;
  globalThis.GPUMapMode=oldMap;
}
console.log("Fox XYZ capture GPU occupancy wiring and readback tests passed");
