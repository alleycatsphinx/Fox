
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
assert.doesNotMatch(main, /field\("test render", "fluidTestRenderEnabled"/);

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
assert.match(host, /\[41, 47, 48, 49, 50, 56\]/);
assert.match(host, /\[41, 42, 43, 47, 48, 49, 50, 56\]/);
assert.match(main, /alpha: true/);
assert.match(main, /color-alpha-control/);
assert.match(sim, /fn fluidInjectMain/);
assert.match(sim, /mapScene\(world\)\.distance/);
assert.match(sim, /voxelSampleWorld\(world\)/);
assert.match(sim, /fn fluidObstacleMain/);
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
assert.match(render, /fn fluidFeatureEnabled/);
assert.match(render, /fluidFeatureEnabled\(1u\)/);
assert.match(render, /fluidFeatureEnabled\(2u\)/);
assert.match(render, /fluidFeatureEnabled\(4u\)/);
assert.match(render, /fluidFeatureEnabled\(8u\)/);
assert.match(render, /fluidFeatureEnabled\(16u\)/);
assert.match(render, /fn fluidVorticityGradient/);
assert.match(render, /normalize\(abs\(velocity\)\)/);
assert.match(render, /renderFeatureA/);
assert.match(render, /renderFeatureB/);
assert.match(render, /colorLow\.a/);

assert.match(main, /name: "simulation"/);
assert.match(main, /subgroup\("fluid \/ acoustic"/);
assert.match(main, /fluidMouseInjectionEnabled/);
assert.match(main, /fluidLaminarEnabled/);
assert.doesNotMatch(main, /field\("mode", "fluidVisualizationMode"/);
assert.match(main, /field\("dye", "fluidDyeEnabled"/);
assert.match(main, /field\("pressure", "fluidPressureEnabled"/);
assert.match(main, /field\("uv", "fluidUvEnabled"/);
assert.match(main, /field\("velocity", "fluidVelocityEnabled"/);
assert.match(main, /field\("reverse", "fluidVelocityReverse"/);
assert.match(main, /fluidVelocityReverse: false/);
assert.match(host, /options\.velocityReverse \? -1 : 1/);
assert.match(render, /let signedGain = fluidConfig\.renderFeatureB\.y/);
assert.match(render, /if \(signedGain < 0\.0\)/);
assert.match(main, /field\("vorticity", "fluidVorticityEnabled"/);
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
const schemaMatch = main.match(/CONFIG_SCHEMA_VERSION = (\d+)/);
assert.ok(schemaMatch, "FOX config schema version must be declared");
assert.ok(Number(schemaMatch[1]) >= 45,
  "Fluid configuration requires schema 45 or newer");

assert.match(field, /havePreviousDistance/);
assert.match(field, /crossingT = mix\(previousT, localT, alpha\)/);
assert.match(field, /fn voxelNormal\(/);
assert.match(field, /voxelNormal\(hit\.position\)/);
assert.match(field, /shade\(hit, direction, voxelSurface\)/);
assert.match(field, /shade\(hit, direction, false\)/);


const injectBlock = sim.slice(
  sim.indexOf("fn fluidInjectMain"),
  sim.indexOf("fn fluidDivergenceMain")
);
assert.ok(injectBlock.includes("let closest = ro + rd * along;"));
assert.ok(injectBlock.includes(
  "let distanceCells = length(world - closest) / cell;"
));
assert.ok(!injectBlock.includes("for (var step = first"));
assert.ok(injectBlock.includes(
  "Apply one continuous ray impulse per voxel"
));
assert.ok(injectBlock.includes(
  "fluidStoreLatest(index, value);"
));

const advectBlock = sim.slice(
  sim.indexOf("fn fluidAdvectMain"),
  sim.indexOf("fn fluidRayBox")
);
assert.ok(advectBlock.includes(
  "dir * fluidConfig.injection.w * dt"
));
assert.ok(advectBlock.includes(
  "max(fluidConfig.laminar.w, 0.0) * dt"
));

const acousticStepBlock = sim.slice(
  sim.indexOf("fn fluidAcousticStep"),
  sim.indexOf("fn fluidAcousticStepABMain")
);
assert.ok(acousticStepBlock.includes("let cflDt = select("));
assert.ok(acousticStepBlock.includes(
  "0.9 / sqrt(3.0 * waveC2)"
));
assert.ok(acousticStepBlock.includes(
  "let dt = min(requestedDt, cflDt);"
));

const acousticCouplingBlock = sim.slice(
  sim.indexOf("fn fluidCoupleAcoustic"),
  sim.indexOf("fn fluidCoupleAcousticAMain")
);
assert.ok(acousticCouplingBlock.includes("let fluidDt ="));
assert.ok(acousticCouplingBlock.includes(
  "fluidConfig.coupling.z * grad * fluidDt"
));
assert.ok(acousticCouplingBlock.includes("energy *"));
assert.ok(acousticCouplingBlock.includes("fluidDt;"));

const collisionStabilityBlock = sim.slice(
  sim.indexOf("fn fluidCollisionMain"),
  sim.indexOf("var<workgroup> fluidStatsLocal")
);
assert.ok(collisionStabilityBlock.includes(
  "clamp(fluidConfig.collision.x, 0.0, 1.0)"
));
assert.ok(!collisionStabilityBlock.includes(
  "clamp(fluidConfig.collision.x, 0.0, 1.5)"
));
const bounceControlStart = main.indexOf(
  'field("bounce", "fluidCollisionBounce"'
);
assert.ok(bounceControlStart >= 0);
assert.ok(
  main.slice(bounceControlStart, bounceControlStart + 220)
    .includes("max: 1, step: 0.01")
);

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
    collisionBlock.indexOf("let distance = fluidObstacles[index].w")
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
