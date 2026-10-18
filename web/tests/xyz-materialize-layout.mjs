import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const host = await readFile(new URL("../src/voxel.js", import.meta.url), "utf8");
const layoutStart = host.indexOf("  const materializeBindGroupLayout =");
const layoutEnd = host.indexOf("  const sculptWritePipeline =", layoutStart);
const bindingStart = host.indexOf("  const materializeEntries =");
const bindingEnd = host.indexOf("  const sculptWriteBindGroup =", bindingStart);
assert(layoutStart > 0 && layoutEnd > layoutStart);
assert(bindingStart > 0 && bindingEnd > bindingStart);

const calls = [];
const device = {
  createBindGroupLayout(desc) {
    assert.equal(desc.entries.length, 7);
    calls.push("explicit-layout");
    return { type: "explicit-layout", entries: desc.entries };
  },
  createPipelineLayout(desc) {
    assert.equal(desc.bindGroupLayouts.length, 1);
    assert.equal(desc.bindGroupLayouts[0].type, "explicit-layout",
      "do not reuse implicit default layouts in createPipelineLayout");
    calls.push("pipeline-layout");
    return {bindGroupLayouts: desc.bindGroupLayouts};
  },
  createComputePipeline(desc) {
    if (desc.compute.entryPoint === "sourceGridFieldMain") {
      assert.equal(desc.layout, "auto");
      calls.push(desc.compute.entryPoint);
      return {entryPoint:desc.compute.entryPoint};
    }
    assert.notEqual(desc.layout, "auto");
    assert.equal(desc.layout.bindGroupLayouts[0].type, "explicit-layout");
    calls.push(desc.compute.entryPoint);
    return {entryPoint:desc.compute.entryPoint};
  },
  createBindGroup(desc) {
    assert.equal(desc.layout.type, "explicit-layout");
    assert.deepEqual(Array.from(desc.entries.map(x=>x.binding)), [0,6,7,8,9,33,56]);
    calls.push(desc.label);
    return {layout:desc.layout, label:desc.label};
  }
};
const context = {
  device, GPUShaderStage: {COMPUTE:4}, fieldModule:{},
  configBuffer:{}, voxelConfigBuffer:{}, pageTableBuffer:{},
  brickCounterBuffer:{}, brickDistanceBuffer:{},
  splatVoxelSourceBuffer:{}, independentXYZBuffer:{},
};
const code = "globalThis.layoutResult = (() => {\n"+
  host.slice(layoutStart,layoutEnd) + "\n"+
  host.slice(bindingStart,bindingEnd)+
  "\nreturn {voxelizePipeline,xyzVoxelizePipeline,voxelizeBindGroup,xyzVoxelizeBindGroup,materializeBindGroupLayout}; })();";
vm.runInNewContext(code,context);
const result=context.layoutResult;
assert.equal(result.voxelizePipeline.entryPoint,"voxelizeMain");
assert.equal(result.xyzVoxelizePipeline.entryPoint,"xyzVoxelizeMain");
assert.equal(result.voxelizeBindGroup.layout,result.xyzVoxelizeBindGroup.layout);
assert.equal(result.voxelizeBindGroup.layout,result.materializeBindGroupLayout);
assert.match(host,/pass\.setBindGroup\(\s*0, xyzOnlyRequested \? xyzVoxelizeBindGroup : voxelizeBindGroup/);
assert(!host.includes("bindGroupLayouts: [voxelizePipeline.getBindGroupLayout(0)]"));
assert.deepEqual(calls, [
  "explicit-layout","pipeline-layout","sourceGridFieldMain","voxelizeMain","xyzVoxelizeMain",
  "Voxel / Materialize Bind Group","Voxel / Independent XYZ Materialize Bind Group"
]);
console.log("Fox materialization pipelines share a legal explicit GPU layout");
