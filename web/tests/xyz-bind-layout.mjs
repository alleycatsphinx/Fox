import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../src/splat.js", import.meta.url), "utf8");
const begin = source.indexOf("  function rebuildBindGroups() {");
const end = source.indexOf("  rebuildBindGroups();", begin);
assert(begin >= 0 && end > begin, "bind-group rebuild code exists");
const pipeline = (name) => ({name, getBindGroupLayout(index) {
  assert.equal(index, 0);
  return { owner: name };
}});
const renderPipeline = pipeline("normal");
const particleSurfacePipeline = pipeline("particle-surface");
const xyzRenderPipeline = pipeline("xyz");
const context = {
  device: {createBindGroup(desc) {
    return {...desc};
  }},
  projectPipeline: pipeline("project"),
  renderPipeline,
  particleSurfacePipeline,
  xyzRenderPipeline,
  clearPipeline: pipeline("clear"),
  voxelizePipeline: pipeline("voxelize"),
  voxelFinalizePipeline: pipeline("finalize"),
  uniformBuffer: {}, splatBuffer: {}, orderBuffer: {},
  projectedBuffer: {}, activeCameraBuffer: {}, shBuffer: {},
  voxelBuffer: {}, opticalDepthBuffer: {},
  fieldDepthView: {name:"depth"},
  particleSurfaceError: "",
  xyzCaptureError: "",
};
const setup = `let projectBindGroup, renderBindGroup, particleSurfaceBindGroup, xyzRenderBindGroup;
let clearBindGroup, voxelizeBindGroup, voxelFinalizeBindGroup;
` + source.slice(begin, end) + `
rebuildBindGroups();
globalThis.bindings={project:projectBindGroup,normal:renderBindGroup,particleSurface:particleSurfaceBindGroup,xyz:xyzRenderBindGroup};
`;
vm.runInNewContext(setup, context);
assert.equal(context.bindings.project.layout.owner, "project");
assert.equal(context.bindings.normal.layout.owner, "normal");
assert.equal(context.bindings.particleSurface.layout.owner, "particle-surface");
assert.equal(context.bindings.xyz.layout.owner, "xyz");
assert.deepEqual([...context.bindings.project.entries.map(x=>x.binding)], [0, 1, 3, 6, 8, 9]);
assert.deepEqual([...context.bindings.normal.entries.map(x=>x.binding)], [0, 5, 7, 8]);
assert.deepEqual([...context.bindings.particleSurface.entries.map(x=>x.binding)], [0, 5, 7, 8]);
assert.deepEqual([...context.bindings.xyz.entries.map(x=>x.binding)], [0, 7, 8]);
assert.notEqual(context.bindings.normal.layout, context.bindings.particleSurface.layout);
assert.notEqual(context.bindings.normal.layout, context.bindings.xyz.layout);

const captureBegin = source.indexOf("  function encodeXYZCapture(encoder) {");
const captureEnd = source.indexOf("  function encodeVoxelize(encoder) {",captureBegin);
assert(captureBegin >= 0 && captureEnd > captureBegin);
const calls=[];
const encoder = {
  beginComputePass(opts) {
    assert.equal(opts.label,"Splat / Project Hidden XYZ Capture");
    return {
      setPipeline(){calls.push("project-pipeline");},
      setBindGroup(){calls.push("project-bind");},
      dispatchWorkgroups(){calls.push("project-dispatch");},
      end(){calls.push("project-end");},
    };
  },
  beginRenderPass(opts) {
    assert.equal(opts.colorAttachments.length,1);
    assert.equal(opts.depthStencilAttachment,undefined);
    return {
      setPipeline(pipeline) {
        calls.push("pipeline");
        assert.equal(pipeline.name,"xyz");
      },
      setBindGroup(index, group) {
        calls.push("bind");
        assert.equal(index,0);
        assert.equal(group.layout.owner, "xyz");
      },
      draw(vertices,instances) {
        calls.push("draw");
        assert.equal(vertices,4);
        assert.equal(instances,3);
      },
      end() {calls.push("end");},
    };
  },
};
const capture = {
  encoder,
  projectPipeline: pipeline("project"),
  projectBindGroup:{},
  projectionDirty:true,
  sortBusy:false,
  xyzRenderPipeline,
  xyzRenderBindGroup:context.bindings.xyz,
  xyzCaptureError:"",
  xyzCaptureRequested:true,
  xyzView:{},
  count:1,
  visibleCount:3
};
vm.runInNewContext(source.slice(captureBegin,captureEnd)+
  "\nglobalThis.done=encodeXYZCapture(encoder);", capture);
assert.equal(capture.done,true);
assert.equal(capture.xyzCaptureRequested,false);
assert.equal(capture.projectionDirty,false);
assert.deepEqual(calls,[
  "project-pipeline","project-bind","project-dispatch","project-end",
  "pipeline","bind","draw","end"
]);
console.log("Fox XYZ capture uses pipeline-specific bind group layout");
