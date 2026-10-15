import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const host=await readFile(new URL("../src/splat.js",import.meta.url),"utf8");
const shader=await readFile(new URL("../src/shaders/splat.wgsl",import.meta.url),"utf8");
const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
const worker=await readFile(new URL("../src/splat-sort-worker.js",import.meta.url),"utf8");
const occupancy=await readFile(new URL("../src/shaders/xyz-occupancy.wgsl",import.meta.url),"utf8");

const pipelineStart=host.indexOf('label: "Splat / Composited XYZ Capture"');
const pipelineEnd=host.indexOf("const xyzPipelineValidation",pipelineStart);
assert(pipelineStart>0&&pipelineEnd>pipelineStart);
const pipeline=host.slice(pipelineStart,pipelineEnd);
assert.match(pipeline,/entryPoint: "xyzFragmentMain"/);
assert.match(pipeline,/format: "rgba16float"/);
assert.match(pipeline,/srcFactor: "one"/);
assert.match(pipeline,/dstFactor: "one-minus-src-alpha"/);
assert.doesNotMatch(pipeline,/depthStencil:/);

const xyzFragment = shader.slice(
  shader.indexOf("fn xyzFragmentMain"),
  shader.indexOf("const VOXEL_DIM", shader.indexOf("fn xyzFragmentMain"))
);
assert.match(xyzFragment,/return compositedSplatPosition\(in\)/);
assert.doesNotMatch(xyzFragment,/exactGaussianSurfaceDepth/);
assert.match(shader,/fn compositedSplatPosition\(in: VertexOut\) -> vec4<f32>/);
const captureHelper = shader.slice(
  shader.indexOf("fn compositedSplatPosition"),
  shader.indexOf("@fragment", shader.indexOf("fn compositedSplatPosition"))
);
assert.doesNotMatch(captureHelper,/fieldDepthTexture/);
assert.match(captureHelper,/vec4<f32>\(world \* alpha, alpha\)/);
assert.match(shader,/blended perceived surface/);
assert.doesNotMatch(shader,/if \(xyzCapture && alpha </,
  "individual Gaussian alpha must not define the captured surface");

assert.match(worker,/for \(let bin = BIN_COUNT - 1; bin >= 0; bin--\)/,
  "capture uses the same back-to-front ordering as visible splats");

assert.match(main,/coverageThreshold: cpuInput\.xyzSurfaceAlphaThreshold/);
assert.doesNotMatch(
  main.slice(main.indexOf('if \(action === "captureXYZ"'.replace('\\','')),
             main.indexOf('if \(action === "clearXYZ"'.replace('\\',''))),
  /!cpuInput\.splatEnabled/
);
assert.match(host,/const splatViewActive = renderEnabled \|\| xyzCaptureRequested/);
assert.match(host,/label: "Splat \/ Project Hidden XYZ Capture"/);
assert.match(host,/!xyzRenderBindGroup \|\| !count \|\| sortBusy/);

assert.match(occupancy,/accumulated Gaussian coverage/);
assert.match(occupancy,/let surfaceWorld = captured\.xyz \/ coverage/);

console.log("XYZ capture reconstructs the alpha-composited visible Gaussian surface independently of visible rendering");
