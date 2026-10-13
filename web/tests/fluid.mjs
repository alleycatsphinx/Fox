
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const host = await readFile(new URL("../src/fluid.js", import.meta.url), "utf8");
const sim = await readFile(
  new URL("../src/shaders/fluid-sim.wgsl", import.meta.url), "utf8"
);
const render = await readFile(
  new URL("../src/shaders/fluid-render.wgsl", import.meta.url), "utf8"
);
const field = await readFile(
  new URL("../src/shaders/field.wgsl", import.meta.url), "utf8"
);

assert.match(host, /const DEFAULT_FLUID_DIM = 64/);
assert.match(host, /dimension = DEFAULT_FLUID_DIM/);
assert.match(host, /FLUID_CELL_COUNT = FLUID_DIM \*\* 3/);
assert.match(main, /FLUID_RESOLUTION_CANDIDATES = \[32, 64, 96, 128, 160, 192, 256\]/);
assert.match(main, /fluidResolutionChoices/);
assert.match(main, /field\("resolution", "fluidResolution"/);
assert.match(main, /function ensureFluidResolution/);
assert.match(main, /particleSystem\.setFluidResources\(replacement\.particleResources\)/);
assert.match(host, /particleResources:/);
assert.match(host, /get finalFluidA\(\)/);
assert.match(host, /function destroy\(\)/);
assert.match(host, /pressureIterations/);
assert.match(host, /acousticSubsteps/);
assert.match(host, /encodeSimulation/);
assert.match(host, /encodeRender/);
assert.match(host, /setFieldDepthView/);
assert.match(host, /fluidStatsMain/);
assert.match(host, /pollStats/);
assert.match(host, /maxDye/);
assert.match(host, /let startupSeedRequested = false/);
assert.match(host, /nextSimulateEnabled && !simulateEnabled/);
assert.match(host, /startupSeedRequested = true/);
assert.match(host, /fluid startup injection/);
assert.match(render, /fn fluidTestVisual/);
assert.match(render, /\(fluidConfig\.flags\.w & 1u\) != 0u/);
assert.match(render, /\(fluidConfig\.flags\.w & 2u\) == 0u/);
const fragmentStart = render.indexOf("fn fluidFragment");
assert.ok(fragmentStart >= 0);
const fragmentBlock = render.slice(fragmentStart);
assert.match(fragmentBlock, /if \(\(fluidConfig\.flags\.w & 1u\) != 0u\) \{\s*visual = fluidTestVisual/);
assert.match(fragmentBlock, /else \{\s*visual = fluidVisual/);
assert.doesNotMatch(fragmentBlock, /select\([\s\S]*fluidTestVisual/);
assert.match(main, /fluidTestRenderEnabled/);
assert.match(main, /fluidDepthOcclusionEnabled/);
assert.match(main, /name: "fluid-test-render"/);
assert.match(main, /field\("test render", "fluidTestRenderEnabled"/);

assert.match(sim, /fn fluidAdvectMain/);
assert.match(sim, /fn fluidPressureABMain/);
assert.match(sim, /fn fluidProjectAMain/);
assert.match(sim, /fn fluidVorticityMain/);
assert.match(sim, /fn fluidAcousticAdvectABMain/);
assert.match(sim, /fn fluidAcousticStepABMain/);
assert.match(sim, /fn fluidCoupleAcousticAMain/);
assert.match(sim, /fn fluidAcousticSolid/);
assert.match(sim, /fn fluidAcousticUReflective/);
assert.match(sim, /if \(fluidAcousticSolid\(id\)\)/);
assert.match(sim, /fluidAcousticUReflective\(/);
assert.match(host, /\[0, 6, 7, 9, 41, 47, 48, 49, 50\]/);
assert.match(host, /\[0, 6, 7, 9, 41, 42, 43, 47, 48, 49, 50\]/);
assert.match(main, /alpha: true/);
assert.match(main, /color-alpha-control/);
assert.match(sim, /fn fluidInjectMain/);
assert.match(sim, /mapScene\(world\)\.distance/);
assert.match(sim, /voxelPageEntry\(pageCoord\)/);
assert.match(sim, /voxelSampleBrick\(entry - 1u, pageCoord, world\)/);
assert.doesNotMatch(host, /computeBindGroupLayout/);
assert.doesNotMatch(host, /computePipelineLayout/);
assert.match(host, /fluidResetStateMain/);
assert.match(host, /fluidResetAcousticMain/);
assert.match(host, /layout: "auto"/);
assert.doesNotMatch(sim, /microphone|sampleMic|sensorRequestMicrophone|sim_mic/i);

assert.match(render, /fn fluidFragment/);
assert.match(render, /textureLoad\(fieldDepth/);
assert.match(render, /colorPressureNegative/);
assert.match(render, /colorPressurePositive/);
assert.match(render, /colorAcousticU/);
assert.match(render, /colorAcousticV/);
assert.match(render, /fluidCurlMagnitude/);
assert.match(render, /Pressure is a global projection field, not fluid density/);
assert.match(render, /dye \* clamp\(fluidConfig\.colorDye\.a/);
assert.match(render, /colorLow\.a/);
assert.match(render, /colorAcousticU\.a/);
assert.match(render, /colorAcousticV\.a/);
assert.doesNotMatch(
  render,
  /scalar = max\(dye, max\(abs\(pressure\) \* acousticGain/
);

assert.match(main, /name: "simulation"/);
assert.match(main, /subgroup\("fluid \/ acoustic"/);
assert.match(main, /fluidMouseInjectionEnabled/);
assert.match(main, /fluidLaminarEnabled/);
assert.match(main, /fluidVisualizationMode/);
const renderingStart = main.indexOf('name: "rendering"');
const simulationStart = main.indexOf('name: "simulation"');
assert.ok(renderingStart >= 0 && simulationStart > renderingStart);
const renderingBlock = main.slice(renderingStart, simulationStart);
assert.match(renderingBlock, /subgroup\("fluid"/);
assert.match(renderingBlock, /field\("render", "fluidRenderEnabled"/);
const simulationBlock = main.slice(
  simulationStart,
  main.indexOf('name: "encoder"', simulationStart)
);
assert.doesNotMatch(
  simulationBlock,
  /field\("render", "fluidRenderEnabled"/
);
assert.match(main, /fluidColorPressureNegative/);
assert.match(main, /fluidColorPressurePositive/);
assert.match(main, /name: "fluid-sim"/);
assert.match(main, /name: "fluid-render"/);
assert.match(main, /fluidSystem\.updateFrame/);
assert.match(main, /fluidSystem\.setFieldDepthView/);
assert.match(main, /fluidSystem\.requestReset/);
assert.match(main, /function migrateV33ToV34/);
assert.match(main, /CONFIG_SCHEMA_VERSION = 39/);

assert.match(field, /havePreviousDistance/);
assert.match(field, /crossingT = mix\(previousT, localT, alpha\)/);
assert.match(field, /fn voxelNormal\(/);
assert.match(field, /voxelNormal\(hit\.position\)/);
assert.match(field, /shade\(hit, direction, useVoxel\)/);
assert.match(field, /shade\(hit, direction, false\)/);

console.log("Fox fluid/acoustic integration and voxel crossing tests passed");

assert.match(sim, /fn fluidSanitizeState/);
assert.match(sim, /fn fluidSanitizeAcoustic/);
assert.match(sim, /fn fluidSanitizeScalar/);
assert.match(sim, /let velocity2 = dot\(value\.xyz, value\.xyz\)/);
assert.match(sim, /if \(!\(velocity2 > 1e-12\) \|\| !\(velocity2 < 1e8\)\)/);
const collisionStart = sim.indexOf("fn fluidCollisionMain");
assert.ok(collisionStart >= 0);
const collisionBlock = sim.slice(collisionStart);
assert.ok(
  collisionBlock.indexOf("let velocity2 = dot(value.xyz, value.xyz)") <
    collisionBlock.indexOf("let distance = fluidCollisionDistance(world)")
);
assert.match(render, /fn fluidRenderSafeState/);
assert.match(render, /fn fluidRenderSafeAcoustic/);
assert.match(render, /fluidRenderSafeState\(fluidA\[index\]\)/);

const particlesRenderIndex = main.indexOf('name: "particles-render"');
const fluidRenderIndex = main.indexOf('name: "fluid-render"');
const fluidTestRenderIndex = main.indexOf('name: "fluid-test-render"');
assert.ok(particlesRenderIndex >= 0);
assert.ok(fluidRenderIndex > particlesRenderIndex);
assert.ok(fluidTestRenderIndex > fluidRenderIndex);
