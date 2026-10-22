import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createGpuSceneGuides } from "../src/scene-guides.js";

globalThis.GPUShaderStage = { VERTEX: 1, FRAGMENT: 2 };
globalThis.GPUBufferUsage = { UNIFORM: 64, COPY_DST: 8 };
const drawCalls = [];
const buffers = [];
let source = "";
let updates = [];
const device = {
  createShaderModule(descriptor) { source = descriptor.code; return {label: descriptor.label}; },
  createBindGroupLayout(descriptor) { return {descriptor}; },
  createPipelineLayout(descriptor) { return {descriptor}; },
  createRenderPipeline(descriptor) { return descriptor; },
  createBuffer(descriptor) { buffers.push(descriptor); return {descriptor}; },
  createBindGroup(descriptor) { return descriptor; },
  queue: { writeBuffer(buffer, offset, data) { updates.push([...data]); } },
};
const configBuffer = {}, activeCameraBuffer = {}, depthView = {}, colorView = {};
const guides = createGpuSceneGuides(device, configBuffer, activeCameraBuffer);
guides.setDepthView(depthView);
const opts = {
  sceneCubeEnabled: true, sceneCubeColor: [0.2, 0.6, 0.9],
  sceneGridEnabled: true, sceneGridColor: [0.8, 0.2, 0.3],
  sceneGridResolution: 16, sceneGridFade: 0.5,
};
guides.update(opts, [-0.5,-0.5,-0.5], [0.5,0.5,0.5]);
assert.equal(buffers[0].size, 160);
assert.equal(buffers[1].size, 160);
assert.equal(buffers[2].size, 160);
assert.equal(updates.length, 1);
assert.deepEqual(updates[0].slice(12,15), [-0.5,-0.5,-0.5]);
const encoder = { beginRenderPass() {
  return {
    setBindGroup(index) { assert.equal(index, 0); },
    setPipeline(pipeline) { this.pipeline = pipeline.label; },
    draw(vertices) { drawCalls.push([this.pipeline, vertices]); },
    end() {},
  };
} };
guides.encode(encoder, colorView, opts);
assert.deepEqual(drawCalls, [["Scene Guides / Grid",3], ["Scene Guides / Bounds",24]]);
assert.match(source, /0\.7071067811865476/);
assert.match(source, /world\.xz \* max\(guides\.gridParams\.x, 1\.0\)/);
assert.match(source, /max\(guides\.gridParams\.y, 0\.001\)/);
assert.match(source, /nearestDepth\(in\.position\)/);
assert.match(source, /activeCamera\.positionClearance\.xyz/);
const before = updates[0][8];
opts.sceneGridFade = 2.5;
guides.update(opts, [-0.5,-0.5,-0.5], [0.5,0.5,0.5]);
assert.equal(before, updates[1][8], "fade must not modify grid spacing");
assert.equal(updates[1][9], 2.5);
const drawCount = drawCalls.length;
opts.sceneCubeEnabled = false;
opts.sceneGridEnabled = false;
guides.encode(encoder, colorView, opts);
assert.equal(drawCalls.length, drawCount);

opts.particleEmitterShowBounds = true;
opts.particleCollectorShowBounds = true;
opts.particleEmitterShape = 0;
opts.particleCollectorShape = 2;
opts.particleEmitterPosition = [1,2,3];
opts.particleEmitterRotation = [0,0,0];
opts.particleEmitterScale = [0.2,0.3,0.4];
opts.particleEmitterMousePosition = [0,0,0];
opts.particleEmitterMouseRotation = [0,0,0];
opts.particleEmitterMouseScale = [1,1,1];
opts.particleCollectorPosition = [0,0,-2];
opts.particleCollectorRotation = [0,0,0];
opts.particleCollectorScale = [0.5,0.5,0.5];
guides.update(opts, [-0.5,-0.5,-0.5], [0.5,0.5,0.5], [1,2,3], [0,0,-1]);
assert.equal(updates.length, 5);
assert.equal(updates[3][23], 0, "emitter shape 0 uses box edges");
assert.equal(updates[4][23], 2, "camera collector uses circle edges");
assert.ok(Math.abs(updates[4][22] - 1) < 1e-6, "collector is camera-relative");
guides.encode(encoder, colorView, opts);
assert.deepEqual(drawCalls.slice(-2), [
  ["Scene Guides / Particle Volume Bounds", 24],
  ["Scene Guides / Particle Volume Bounds", 192],
]);
assert.match(source, /fn particleVolumeVertex/);
assert.match(source, /fn particleVolumeFragment/);
const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
assert(main.includes("createGpuSceneGuides("));
assert(main.includes("sceneGuides.setDepthView(fieldDepthView)"));
assert(main.includes("sceneGuides.update(cpuInput, voxelSystem.volumeMin, voxelSystem.volumeMax,"));
assert(main.includes("particleEmitterShowBounds"));
assert(main.includes("particleCollectorShowBounds"));
assert.match(main, /enabled: \(\) => cpuInput\.sceneCubeEnabled \|\| cpuInput\.sceneGridEnabled \|\|[\s\S]*cpuInput\.particleEmitterShowBounds \|\| cpuInput\.particleCollectorShowBounds/);
const fieldStart = main.indexOf('    name: "field",');
const guidesStart = main.indexOf('    name: "scene-guides",');
const splatStart = main.indexOf('    name: "splat-render",');
assert(fieldStart >= 0 && fieldStart < guidesStart && guidesStart < splatStart);
assert(!html.includes('id="scene-guides"'), "CPU canvas overlay must be removed");
console.log("Fox GPU-native scene guide ordering, depth and grid fade tests passed");
