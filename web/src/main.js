import { CONFIG, CONFIG_BYTES, createDefaultState, packConfig } from "./config.js?v=20261009-17";
import { createVoxelSystem } from "./voxel.js?v=20261012-37";
import { createNavigationSystem } from "./navigation.js";
import { createGaussianSplatSystem } from "./splat.js?v=20261012-53";
import { createParticleSystem } from "./particles.js?v=20261012-68";
import { createFluidSystem } from "./fluid.js?v=20261012-51";

const CONFIG_SCHEMA_VERSION = 34;
const FOX_BUILD_VERSION = 85;

const canvas = document.querySelector("#view");
const hud = document.querySelector("#hud");
const kernelHud = document.querySelector("#kernel-hud");
const errorPanel = document.querySelector("#error");
const controlFields = document.querySelector("#control-fields");
const saveConfigButton = document.querySelector("#save-config");
const loadConfigButton = document.querySelector("#load-config");
const presetsConfigButton = document.querySelector("#presets-config");
const exportConfigButton = document.querySelector("#export-config");
const presetModal = document.querySelector("#preset-modal");
const presetCloseButton = document.querySelector("#preset-close");
const savePresetButton = document.querySelector("#save-preset");
const presetList = document.querySelector("#preset-list");
const configStatus = document.querySelector("#config-status");
const cameraStatus = document.querySelector("#camera-status");
const stopDemoButton = document.querySelector("#stop-demo");
const analysisTest = document.querySelector("#analysis-test");
const runAnalysisButton = document.querySelector("#run-analysis");
const analysisResults = document.querySelector("#analysis-results");

const controlsPanel = document.querySelector("#controls");
const configActions = document.querySelector("#config-actions");
const analysisPanel = document.querySelector("#analysis");

const controlsTitle = controlsPanel.querySelector(".title");
controlsTitle.id = "controls-title";
controlsTitle.textContent = "";
const controlsToggle = document.createElement("button");
controlsToggle.id = "controls-toggle";
controlsToggle.type = "button";
controlsToggle.textContent = String.fromCharCode(9660);
const controlsTitleText = document.createElement("span");
controlsTitleText.textContent = "FOX CONFIGURATION · v" + FOX_BUILD_VERSION;
controlsTitle.append(controlsToggle, controlsTitleText);

const controlsBody = document.createElement("div");
controlsBody.id = "controls-body";
controlsBody.append(configActions, controlFields);
document.body.append(cameraStatus);
analysisPanel.querySelector("summary").textContent = "tests";
analysisPanel.classList.add("subgroup");
controlsPanel.append(controlsBody);
saveConfigButton.textContent = "Save";
loadConfigButton.textContent = "Load";
exportConfigButton.textContent = "Export";
configStatus.textContent = "v" + CONFIG_SCHEMA_VERSION;

const precisionPanel = document.createElement("div");
precisionPanel.id = "precision-slider-panel";
precisionPanel.hidden = true;
const precisionMin = document.createElement("input");
precisionMin.type = "number";
precisionMin.step = "any";
const precisionRange = document.createElement("input");
precisionRange.type = "range";
const precisionMax = document.createElement("input");
precisionMax.type = "number";
precisionMax.step = "any";
precisionPanel.append(precisionMin, precisionRange, precisionMax);
document.body.append(precisionPanel);
const fail = (message) => {
  errorPanel.style.display = "grid";
  errorPanel.textContent = message;
  throw new Error(message);
};

if (!navigator.gpu) {
  fail("WebGPU is unavailable in this browser. Use a current WebGPU-capable browser.");
}

const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
if (!adapter) fail("No WebGPU adapter was found.");

const optionalFeatures = [];
if (adapter.features.has("timestamp-query")) {
  optionalFeatures.push("timestamp-query");
}
const subgroupFeatureAvailable = adapter.features.has("subgroups");
const subgroupIdAvailable =
  navigator.gpu.wgslLanguageFeatures?.has("subgroup_id") ?? false;
if (subgroupFeatureAvailable) {
  optionalFeatures.push("subgroups");
}
const device = await adapter.requestDevice({
  requiredFeatures: optionalFeatures,
  requiredLimits: {
    maxStorageBufferBindingSize:
      adapter.limits.maxStorageBufferBindingSize,
    maxBufferSize: adapter.limits.maxBufferSize,
  },
});
device.lost.then((info) => fail("WebGPU device lost: " + (info.message || info.reason)));
device.addEventListener("uncapturederror", (event) => {
  const message = event.error?.message || String(event.error || "unknown WebGPU error");
  console.error("Fox WebGPU validation error:", message);
  errorPanel.style.display = "grid";
  errorPanel.textContent = "WebGPU validation error: " + message;
});

const context = canvas.getContext("webgpu");
const canvasFormat = navigator.gpu.getPreferredCanvasFormat();
context.configure({
  device,
  format: canvasFormat,
  alphaMode: "opaque",
});

const [
  fieldWGSL,
  presentWGSL,
  particleRenderWGSL,
  fluidSimWGSL,
  fluidRenderWGSL,
  refineSelectWGSL,
  refineSelectSubgroupWGSL,
] = await Promise.all([
  fetch("./src/shaders/field.wgsl?v=20261012-72").then((r) => {
    if (!r.ok) throw new Error("field.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/present.wgsl?v=20261011-47").then((r) => {
    if (!r.ok) throw new Error("present.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/particles.wgsl?v=20261012-67").then((r) => {
    if (!r.ok) throw new Error("particles.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/fluid-sim.wgsl?v=20261012-66").then((r) => {
    if (!r.ok) throw new Error("fluid-sim.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/fluid-render.wgsl?v=20261012-65").then((r) => {
    if (!r.ok) throw new Error("fluid-render.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/refine-select.wgsl?v=20261011-47").then((r) => {
    if (!r.ok) throw new Error("refine-select.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/refine-select-subgroups.wgsl?v=20261011-47").then((r) => {
    if (!r.ok) throw new Error(
      "refine-select-subgroups.wgsl: " + r.status
    );
    return r.text();
  }),
]);

const shaderModule = async (label, code) => {
  const module = device.createShaderModule({ label, code });
  const info = module.getCompilationInfo
    ? await module.getCompilationInfo()
    : { messages: [] };
  const errors = info.messages.filter((m) => m.type === "error");
  if (errors.length) {
    fail(errors.map((m) =>
      label + ":" + m.lineNum + ":" + m.linePos + " " + m.message
    ).join("\n"));
  }
  return module;
};

const optionalShaderModule = async (label, code) => {
  const module = device.createShaderModule({ label, code });
  const info = module.getCompilationInfo
    ? await module.getCompilationInfo()
    : { messages: [] };
  const errors = info.messages.filter((m) => m.type === "error");
  if (errors.length) {
    console.warn(
      label + " disabled:\n" +
      errors.map((m) =>
        label + ":" + m.lineNum + ":" + m.linePos + " " + m.message
      ).join("\n")
    );
    return null;
  }
  return module;
};

const fieldModule = await shaderModule("Fox Field", fieldWGSL);
const presentModule = await shaderModule("Fox Present", presentWGSL);
const particleRenderModule = await shaderModule(
  "Fox Particles / Render", particleRenderWGSL
);
const fluidSimulationModule = await shaderModule(
  "Fox Fluid / Simulation",
  fieldWGSL + "\n" + fluidSimWGSL
);
const fluidRenderModule = await shaderModule(
  "Fox Fluid / Render",
  fluidRenderWGSL
);
const refineSelectModule = await shaderModule(
  "Fox Refine Select",
  refineSelectWGSL
);
const refineSelectSubgroupModule =
  subgroupFeatureAvailable && subgroupIdAvailable
    ? await optionalShaderModule(
        "Fox Refine Select / Subgroups",
        refineSelectSubgroupWGSL
      )
    : null;

const configBuffer = device.createBuffer({
  label: "Fox Configuration",
  size: CONFIG_BYTES,
  usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
});

const state = createDefaultState();
const packedConfig = new ArrayBuffer(CONFIG_BYTES);
const navigationSystem = createNavigationSystem(
  device,
  fieldModule,
  configBuffer,
  state.cameraPosition
);
const splatSystem = await createGaussianSplatSystem(
  device,
  navigationSystem.stateBuffer
);
const voxelSystem = await createVoxelSystem(
  device,
  fieldModule,
  configBuffer,
  navigationSystem.stateBuffer,
  fieldWGSL,
  {
    refineSelectModule,
    refineSelectSubgroupModule,
    subgroupFastPath:
      subgroupFeatureAvailable &&
      subgroupIdAvailable &&
      !!refineSelectSubgroupModule,
    splatVoxelSourceBuffer: splatSystem.voxelBuffer,
  }
);
device.pushErrorScope("validation");
let fluidSystem = createFluidSystem(
  device,
  fluidSimulationModule,
  fluidRenderModule,
  configBuffer,
  navigationSystem.stateBuffer,
  voxelSystem.particleCollisionResources,
  "rgba8unorm",
  64
);
const fluidPipelineError = await device.popErrorScope();
if (fluidPipelineError) {
  fail("Fox Fluid pipeline validation failed: " + fluidPipelineError.message);
}

const particleSystem = createParticleSystem(
  device,
  fieldModule,
  particleRenderModule,
  configBuffer,
  navigationSystem.stateBuffer,
  voxelSystem.particleCollisionResources,
  fluidSystem.particleResources,
  "rgba8unorm"
);

const FLUID_RESOLUTION_CANDIDATES = [32, 64, 96, 128, 160, 192, 256];
const fluidResolutionChoices = FLUID_RESOLUTION_CANDIDATES
  .filter((dimension) => {
    const cells = dimension ** 3;
    const largestStorageBuffer = cells * 16;
    return (
      largestStorageBuffer <= device.limits.maxStorageBufferBindingSize &&
      largestStorageBuffer <= device.limits.maxBufferSize
    );
  })
  .map((dimension) => {
    const approximateMiB = Math.round(
      dimension ** 3 * 76 / (1024 * 1024)
    );
    return {
      value: dimension,
      label:
        dimension + "³ (~" + approximateMiB + " MiB)" +
        (dimension >= 256 ? " experimental" : ""),
    };
  });

function nearestFluidResolution(value) {
  const choices = fluidResolutionChoices.map((choice) => choice.value);
  if (!choices.length) return 64;
  const target = Number(value) || 64;
  return choices.reduce((best, candidate) =>
    Math.abs(candidate - target) < Math.abs(best - target)
      ? candidate
      : best
  );
}

function ensureFluidResolution() {
  const requested = nearestFluidResolution(cpuInput.fluidResolution);
  cpuInput.fluidResolution = requested;
  if (requested === fluidSystem.dimension) return;

  const previous = fluidSystem;
  const replacement = createFluidSystem(
    device,
    fluidSimulationModule,
    fluidRenderModule,
    configBuffer,
    navigationSystem.stateBuffer,
    voxelSystem.particleCollisionResources,
    "rgba8unorm",
    requested
  );
  replacement.setFieldDepthView(fieldDepthView);
  fluidSystem = replacement;
  particleSystem.setFluidResources(replacement.particleResources);
  previous.destroy();
}

const PICK_RESULT_BYTES = 48;
const pickRequestBuffer = device.createBuffer({
  label: "Fox Pick Request",
  size: 16,
  usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
});
const pickResultBuffer = device.createBuffer({
  label: "Fox Pick Result",
  size: PICK_RESULT_BYTES,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
});
const pickReadbackBuffer = device.createBuffer({
  label: "Fox Pick Readback",
  size: PICK_RESULT_BYTES,
  usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
});

const sampler = device.createSampler({
  label: "Fox Present Sampler",
  magFilter: "linear",
  minFilter: "linear",
});

const pickPipeline = device.createComputePipeline({
  label: "Field / Pick",
  layout: "auto",
  compute: { module: fieldModule, entryPoint: "pickMain" },
});

const pickBindGroup = device.createBindGroup({
  label: "Pick Bind Group",
  layout: pickPipeline.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: { buffer: configBuffer } },
    { binding: 2, resource: { buffer: pickRequestBuffer } },
    { binding: 3, resource: { buffer: pickResultBuffer } },
    { binding: 30, resource: { buffer: navigationSystem.stateBuffer } },
  ],
});

const sculptPickResultBuffer = device.createBuffer({
  label: "Voxel Sculpt Pick Result",
  size: PICK_RESULT_BYTES,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
});
const sculptPickReadbackBuffer = device.createBuffer({
  label: "Voxel Sculpt Pick Readback",
  size: PICK_RESULT_BYTES,
  usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
});
const sculptPickPipeline = device.createComputePipeline({
  label: "Voxel / Sculpt Pick",
  layout: "auto",
  compute: { module: fieldModule, entryPoint: "sculptPickMain" },
});
const sculptVoxelResources = voxelSystem.particleCollisionResources;
const sculptPickBindGroup = device.createBindGroup({
  label: "Voxel / Sculpt Pick Bind Group",
  layout: sculptPickPipeline.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: { buffer: configBuffer } },
    { binding: 2, resource: { buffer: pickRequestBuffer } },
    { binding: 3, resource: { buffer: sculptPickResultBuffer } },
    { binding: 6, resource: { buffer: sculptVoxelResources.voxelConfigBuffer } },
    { binding: 7, resource: { buffer: sculptVoxelResources.pageTableBuffer } },
    { binding: 9, resource: { buffer: sculptVoxelResources.brickDistanceBuffer } },
    { binding: 15, resource: { buffer: sculptVoxelResources.refinedDistanceBuffer } },
    { binding: 20, resource: { buffer: sculptVoxelResources.refinedNodeBuffer } },
    { binding: 25, resource: { buffer: sculptVoxelResources.grandchildDistanceBuffer } },
    { binding: 30, resource: { buffer: navigationSystem.stateBuffer } },
  ],
});

let sculptCursor = null;
let sculptPickBusy = false;
let sculptLastPickAt = -Infinity;
let sculptPainting = false;

const presentPipeline = device.createRenderPipeline({
  label: "Present",
  layout: "auto",
  vertex: { module: presentModule, entryPoint: "vertexMain" },
  fragment: {
    module: presentModule,
    entryPoint: "fragmentMain",
    targets: [{ format: canvasFormat }],
  },
  primitive: { topology: "triangle-list" },
});

// GPU execution is data-driven from the beginning. New Fox systems append
// descriptors here instead of adding bespoke top-level renderer control flow.
const systems = [
  {
    name: "navigation",
    kind: "custom",
    encode: (encoder) => navigationSystem.encode(encoder),
  },
  {
    name: "splat-voxelize",
    kind: "custom",
    enabled: () => splatSystem.voxelDirty,
    encode: (encoder) => splatSystem.encodeVoxelize(encoder),
  },
  {
    name: "voxelize",
    kind: "custom",
    enabled: () =>
      (cpuInput.voxelPreviewEnabled || cpuInput.voxelWireframeEnabled ||
       cpuInput.voxelCellWireframeEnabled ||
       cpuInput.voxelRefinedParentWireframeEnabled ||
       cpuInput.voxelChildBrickWireframeEnabled ||
       cpuInput.voxelAdaptiveCellWireframeEnabled ||
       cpuInput.fieldVoxelizeEnabled ||
       cpuInput.splatVoxelizeEnabled) &&
      voxelSystem.rebuildRequested,
    encode: (encoder) => voxelSystem.encodeRebuild(encoder),
  },
  {
    name: "fluid-sim",
    kind: "custom",
    enabled: () =>
      cpuInput.fluidSimEnabled || cpuInput.fluidRenderEnabled,
    encode: (encoder) => fluidSystem.encodeSimulation(encoder),
  },
  {
    name: "particles-sim",
    kind: "custom",
    enabled: () =>
      cpuInput.particleSimEnabled ||
      cpuInput.particleRenderEnabled ||
      cpuInput.particleEdgesEnabled,
    encode: (encoder) => particleSystem.encodeSimulation(encoder),
  },
  {
    name: "voxel-residency-snapshot",
    kind: "custom",
    enabled: () => voxelSystem.statsSnapshotNeeded,
    encode: (encoder) => voxelSystem.encodeStatsSnapshot(encoder),
  },
  {
    name: "voxel-stats-reset",
    kind: "custom",
    enabled: () => cpuInput.voxelPreviewEnabled,
    encode: (encoder) =>
      voxelSystem.encodeTraversalStatsReset(encoder),
  },
  {
    name: "field",
    kind: "compute",
    // The voxel-capable field kernel also handles the analytic path when its
    // mode is zero. Keeping one full-screen renderer means field/splat/fluid/
    // particle composition never depends on the voxel preview toggle.
    pipeline: voxelSystem.renderPipeline,
    getBindGroup: () => voxelSystem.renderBindGroup,
    getPassDescriptor: () =>
      cpuInput.voxelPreviewEnabled
        ? voxelSystem.getTraversalPassDescriptor(
            performance.now(),
            "field"
          )
        : { label: "field" },
    dispatch: (width, height) => [
      Math.ceil(width / 8),
      Math.ceil(height / 8),
      1,
    ],
  },
  {
    name: "splat-render",
    kind: "custom",
    enabled: () => cpuInput.splatEnabled && splatSystem.count > 0,
    encode: (encoder) => splatSystem.encodeRender(encoder, fieldView),
  },
  {
    name: "particles-render",
    kind: "custom",
    enabled: () =>
      cpuInput.particleRenderEnabled || cpuInput.particleEdgesEnabled,
    encode: (encoder) => particleSystem.encodeRender(encoder, fieldView),
  },
  {
    name: "fluid-render",
    kind: "custom",
    enabled: () =>
      cpuInput.fluidRenderEnabled && !cpuInput.fluidTestRenderEnabled,
    encode: (encoder) => fluidSystem.encodeRender(encoder, fieldView),
  },
  {
    name: "fluid-test-render",
    kind: "custom",
    enabled: () => cpuInput.fluidTestRenderEnabled,
    encode: (encoder) => fluidSystem.encodeRender(encoder, fieldView),
  },
  {
    name: "voxel-timing-resolve",
    kind: "custom",
    enabled: () => cpuInput.voxelPreviewEnabled,
    encode: (encoder) =>
      voxelSystem.encodeTraversalTimingResolve(encoder),
  },
  {
    name: "voxel-stats-readback",
    kind: "custom",
    enabled: () => cpuInput.voxelPreviewEnabled,
    encode: (encoder) =>
      voxelSystem.encodeTraversalStatsReadback(
        encoder,
        performance.now()
      ),
  },
  {
    name: "present",
    kind: "render",
    pipeline: presentPipeline,
  },
];

const cpuInput = {
  flipX: false,
  flipY: false,
  collisionEnabled: false,
  cameraSpeed: 0.55,
  motionAcceleration: 8.0,
  motionDeceleration: 10.0,
  shadowsEnabled: true,
  ambientOcclusionEnabled: true,
  hazeEnabled: true,
  marchEffortTintEnabled: true,
  pbrShadingEnabled: true,
  albedoEnabled: true,
  diffuseEnabled: true,
  curvatureEnabled: false,
  skyEnabled: true,
  lightFlareEnabled: true,
  diagnosticDepthEnabled: false,
  diagnosticPositionEnabled: false,
  diagnosticNormalEnabled: false,
  diagnosticComputeEnabled: false,
  diagnosticReverseEnabled: false,
  telemetryUiEnabled: true,
  cameraStatusEnabled: false,
  demoModeEnabled: false,
  demoDurationSeconds: 8,
  kernelsUiEnabled: false,
  adaptiveFpsEnabled: false,
  adaptiveFpsTarget: 60,
  adaptiveFpsMinScale: 0.35,
  voxelPreviewEnabled: false,
  voxelSplitCompare: true,
  voxelWireframeEnabled: false,
  voxelCellWireframeEnabled: false,
  voxelCellSurfaceBand: 0,
  voxelTraversalMode: 0,
  voxelRefinementEnabled: false,
  voxelRefinementThreshold: 0.15,
  voxelRefinementBudget: 8192,
  voxelGrandchildBudget: 0,
  voxelRefinementDepth: 2,
  voxelRefinedParentWireframeEnabled: false,
  voxelChildBrickWireframeEnabled: false,
  voxelAdaptiveCellWireframeEnabled: false,
  voxelAdaptiveWireframeXray: true,
  sculptEnabled: false,
  sculptAdd: true,
  sculptRadius: 0.05,
  voxelWireframeTint: [1, 1, 1],
  fieldRenderEnabled: true,
  fieldVoxelizeEnabled: true,
  splatEnabled: false,
  splatVoxelizeEnabled: false,
  splatDepthOcclusionEnabled: true,
  splatCullToEncodingEnabled: true,
  splatSourceUrl: "",
  splatOpacity: 1,
  splatRenderScale: 0.6,
  splatSortHz: 30,
  splatNearFadeDistance: 0.05,
  splatVoxelIsoAlpha: 0.2,
  splatTranslation: [0, 0, 0],
  splatRotation: [0, 0, 0],
  splatScale: [1, 1, 1],
  splatStatus: "drop .ply/.splat, Load File..., or enter a URL",
  particleSimEnabled: false,
  particleInitializationMode: 0,
  particleRenderEnabled: false,
  particleEdgesEnabled: false,
  particleEdgeOpacity: 0.22,
  particleShadowsEnabled: false,
  particleVisualSmoothing: 0,
  particleHaze: 1,
  particleFluidInfluence: 1,
  particleFluidVisual: 1,
  particleRainEnabled: false,
  particleImplicitCollision: true,
  particleVoxelCollision: false,
  particleCount: 262144,
  particleRadius: 0.002,
  particleNeighborRadius: 0.015,
  particleNeighborCount: 8,
  particleGravity: 0,
  particleDamping: 0.05,
  particleRestitution: 0.5,
  particleWallRestitution: 1.0,
  particleSurfaceAttraction: 0,
  particleBoidsSeparation: 1.0,
  particleBoidsAlignment: 0.5,
  particleBoidsCohesion: 0.35,
  particleRainMinimumHeight: -0.5,
  particleRainStartingHeight: 0.5,
  particleMouseInjectionEnabled: false,
  particleMouseCapsuleRadius: 0.05,
  particleMouseCapsuleRestitution: 1.0,
  particleMouseCapsuleVelocity: 2.0,
  particleRenderMode: 0,

  fluidSimEnabled: false,
  fluidResolution: 64,
  fluidRenderEnabled: false,
  fluidTestRenderEnabled: false,
  fluidDepthOcclusionEnabled: true,
  fluidMouseInjectionEnabled: true,
  fluidImplicitCollision: true,
  fluidVoxelCollision: true,
  fluidWrapBounds: false,
  fluidLaminarEnabled: false,
  fluidPressureIterations: 16,
  fluidAcousticSubsteps: 4,
  fluidDtScale: 1,
  fluidVelocityDissipation: 0.999,
  fluidDyeDissipation: 1,
  fluidVorticity: 0.005,
  fluidRayForce: 1.5,
  fluidRayDye: 3,
  fluidInjectionRadius: 1.5,
  fluidLaminarStrength: 0.2,
  fluidLaminarDirection: [0, 0, 1],
  fluidLaminarDye: 0.025,
  fluidAcousticDt: 0.007,
  fluidAcousticC2: 64,
  fluidAcousticDamp: 0.09,
  fluidAcousticNormK: 1.49,
  fluidAcousticAdvectBlend: 1,
  fluidAcousticVelocityDissipation: 0.999,
  fluidAcousticRayUGain: 0,
  fluidAcousticRayVGain: 0.5,
  fluidAcousticToFluidForce: 0,
  fluidAcousticToFluidDye: 0,
  fluidCollisionBounce: 0.5,
  fluidCollisionAbsorption: 0.05,
  fluidCollisionThickness: 0.75,
  fluidVisualizationMode: 0,
  fluidDensityGain: 1,
  fluidAcousticGain: 1,
  fluidColorLow: [0.03, 0.05, 0.08, 1],
  fluidColorDye: [0.75, 0.9, 1.0, 1],
  fluidColorSpeed: [1.0, 0.7, 0.25, 1],
  fluidColorAcousticU: [0.2, 0.5, 1.0, 1],
  fluidColorAcousticV: [1.0, 0.2, 0.15, 1],
  fluidColorPressureNegative: [0.15, 0.35, 1.0, 1],
  fluidColorPressurePositive: [1.0, 0.25, 0.1, 1],
  fluidColorVorticity: [0.9, 0.2, 1.0, 1],

  uiFontSize: 12,
  uiSliderWidth: 82,
};

const EFFECT_SHADOWS = 1;
const EFFECT_AMBIENT_OCCLUSION = 2;
const EFFECT_HAZE = 4;
const EFFECT_FIELD = 8;
const EFFECT_MATERIAL = 16;
const EFFECT_ALBEDO = 32;
const EFFECT_DIFFUSE = 64;
const EFFECT_CURVATURE = 128;
const EFFECT_SKY = 256;
const EFFECT_LIGHT_FLARE = 512;
const DIAGNOSTIC_DEPTH = 1024;
const DIAGNOSTIC_POSITION = 2048;
const DIAGNOSTIC_NORMAL = 4096;
const DIAGNOSTIC_COMPUTE = 8192;
const DIAGNOSTIC_REVERSE = 16384;

let navigationLastClearance = Infinity;
let navigationLastCollision = false;

const CONFIG_STORAGE_KEY = "fox.configuration";
const PRESET_STORAGE_KEY = "fox.configuration.presets";
const PRESET_STORAGE_VERSION = 1;

const field = (label, key, index = null, options = {}) => ({
  label, key, index,
  min: options.min ?? -Infinity,
  max: options.max ?? Infinity,
  step: options.step ?? "any",
  integer: options.integer ?? false,
  readOnly: options.readOnly ?? false,
  cpuOnly: options.cpuOnly ?? false,
  boolean: options.boolean ?? false,
  color: options.color ?? false,
  alpha: options.alpha ?? false,
  text: options.text ?? false,
  choices: options.choices ?? null,
});

const actionField = (label, action, buttonLabel = "Run") => ({
  label,
  action,
  buttonLabel,
});

const subgroup = (name, fields, options = {}) => ({
  subgroup: true,
  name,
  fields,
  open: options.open ?? false,
});

const CONFIG_GROUPS = [
  {
    name: "input",
    open: true,
    fields: [
      field("flip x", "flipX", null, { cpuOnly: true, boolean: true }),
      field("flip y", "flipY", null, { cpuOnly: true, boolean: true }),
    ],
  },
  {
    name: "motion",
    open: true,
    fields: [
      field("acceleration", "motionAcceleration", null, {
        cpuOnly: true, min: 0.01, max: 30, step: 0.01,
      }),
      field("deceleration", "motionDeceleration", null, {
        cpuOnly: true, min: 0.01, max: 30, step: 0.01,
      }),
      field("speed", "cameraSpeed", null, {
        cpuOnly: true, min: 0.00001, max: 10, step: 0.001,
      }),
      field("collision", "collisionEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      field("radius", "reserved", 0, {
        min: 1e-8, max: 1, step: 1e-5,
      }),
    ],
  },
  {
    name: "position",
    fields: [
      subgroup("position", [
        field("x", "cameraPosition", 0, { step: 0.001 }),
        field("y", "cameraPosition", 1, { step: 0.001 }),
        field("z", "cameraPosition", 2, { step: 0.001 }),
      ]),
      subgroup("orientation", [
        field("forward x", "cameraForward", 0, { readOnly: true }),
        field("forward y", "cameraForward", 1, { readOnly: true }),
        field("forward z", "cameraForward", 2, { readOnly: true }),
        field("right x", "cameraRight", 0, { readOnly: true }),
        field("right y", "cameraRight", 1, { readOnly: true }),
        field("right z", "cameraRight", 2, { readOnly: true }),
        field("up x", "cameraUp", 0, { readOnly: true }),
        field("up y", "cameraUp", 1, { readOnly: true }),
        field("up z", "cameraUp", 2, { readOnly: true }),
      ]),
    ],
  },
  {
    name: "rendering",
    open: true,
    fields: [
      subgroup("levels", [
        field("brightness", "atmosphere", 2, {
          min: 0, max: 4, step: 0.01,
        }),
        field("contrast", "ambientColor", 3, {
          min: 0, max: 4, step: 0.01,
        }),
        field("exposure", "render", 1, {
          min: 0, max: 8, step: 0.01,
        }),
        field("gamma", "atmosphere", 3, {
          min: 0.01, max: 5, step: 0.01,
        }),
      ], { open: true }),
      field("scale", "render", 0, {
        min: 0.1, max: 1, step: 0.01,
      }),
      subgroup("sphere trace", [
        field("iterations", "maxSteps", null, {
          min: 1, max: 4096, step: 1, integer: true,
        }),
        field("max-step length", "march", 3, {
          min: 1e-8, max: 2, step: 0.001,
        }),
        field("safe-step multiplier", "march", 2, {
          min: 0.001, max: 2, step: 0.001,
        }),
        subgroup("precision", [
          subgroup("intersection", [
            field("epsilon", "march", 0, {
              min: 1e-10, max: 0.01, step: 1e-7,
            }),
            field("spread", "field", 1, {
              min: 0, max: 10, step: 0.01,
            }),
          ], { open: true }),
          subgroup("normal", [
            field("epsilon", "march", 1, {
              min: 1e-10, max: 0.01, step: 1e-7,
            }),
            field("spread", "field", 2, {
              min: 0, max: 10, step: 0.01,
            }),
          ], { open: true }),
        ], { open: true }),
      ], { open: true }),
      subgroup("gaussian splat", [
        field("depth occlusion", "splatDepthOcclusionEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("opacity", "splatOpacity", null, {
          cpuOnly: true, min: 0, max: 2, step: 0.01,
        }),
        field("render resolution", "splatRenderScale", null, {
          cpuOnly: true, min: 0.25, max: 1, step: 0.05,
        }),
        field("sort hz", "splatSortHz", null, {
          cpuOnly: true, min: 1, max: 120, step: 1, integer: true,
        }),
        field("near fade", "splatNearFadeDistance", null, {
          cpuOnly: true, min: 0, max: 1, step: 0.001,
        }),
      ]),
      subgroup("fluid", [
          field("render", "fluidRenderEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("test render", "fluidTestRenderEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("depth occlusion", "fluidDepthOcclusionEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("mode", "fluidVisualizationMode", null, {
            cpuOnly: true,
            integer: true,
            choices: [
              { value: 0, label: "dye + pressure" },
              { value: 1, label: "dye" },
              { value: 2, label: "acoustic UV" },
              { value: 3, label: "pressure" },
              { value: 4, label: "speed + direction" },
              { value: 5, label: "vorticity" },
              { value: 6, label: "divergence" },
            ],
          }),
          field("density", "fluidDensityGain", null, {
            cpuOnly: true, min: 0, max: 16, step: 0.01,
          }),
          field("acoustic gain", "fluidAcousticGain", null, {
            cpuOnly: true, min: 0, max: 16, step: 0.01,
          }),
          subgroup("colors", [
            field("background", "fluidColorLow", null, {
              cpuOnly: true, color: true, alpha: true,
            }),
            field("dye", "fluidColorDye", null, {
              cpuOnly: true, color: true, alpha: true,
            }),
            field("speed", "fluidColorSpeed", null, {
              cpuOnly: true, color: true, alpha: true,
            }),
            field("acoustic U", "fluidColorAcousticU", null, {
              cpuOnly: true, color: true, alpha: true,
            }),
            field("acoustic V", "fluidColorAcousticV", null, {
              cpuOnly: true, color: true, alpha: true,
            }),
            field("pressure negative", "fluidColorPressureNegative", null, {
              cpuOnly: true, color: true, alpha: true,
            }),
            field("pressure positive", "fluidColorPressurePositive", null, {
              cpuOnly: true, color: true, alpha: true,
            }),
            field("vorticity", "fluidColorVorticity", null, {
              cpuOnly: true, color: true, alpha: true,
            }),
          ]),
        ]),
      subgroup("particles", [
        field("neighbor edges", "particleEdgesEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("edge opacity", "particleEdgeOpacity", null, {
          cpuOnly: true, min: 0, max: 1, step: 0.01,
        }),
        field("receive shadows", "particleShadowsEnabled", null, { cpuOnly: true, boolean: true }),
        field("motion smoothing", "particleVisualSmoothing", null, {
          cpuOnly: true, min: 0, max: 1, step: 0.01,
        }),
        field("haze", "particleHaze", null, {
          cpuOnly: true, min: 0, max: 1, step: 0.01,
        }),
        field("fluid tint", "particleFluidVisual", null, {
          cpuOnly: true, min: 0, max: 4, step: 0.01,
        }),
      ]),
      subgroup("voxel", [
        field("split analytic / voxel", "voxelSplitCompare", null, {
          cpuOnly: true, boolean: true,
        }),
        field("voxel volume wireframes", "voxelWireframeEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("voxel sample-cell wireframes", "voxelCellWireframeEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("sample-cell surface band", "voxelCellSurfaceBand", null, {
          cpuOnly: true, min: 0, max: 4, step: 0.05,
        }),
        field("refined parent wireframes", "voxelRefinedParentWireframeEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("adaptive brick wireframes (all depths)", "voxelChildBrickWireframeEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("adaptive sample-cell wireframes (all depths)", "voxelAdaptiveCellWireframeEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("show hidden adaptive wires", "voxelAdaptiveWireframeXray", null, {
          cpuOnly: true, boolean: true,
        }),
        field("wireframe tint", "voxelWireframeTint", null, {
          cpuOnly: true, color: true,
        }),
      ]),
      subgroup("shading", [
      subgroup("features", [
        field("albedo", "albedoEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("diffuse", "diffuseEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("material", "pbrShadingEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("curvature", "curvatureEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("ambient occlusion", "ambientOcclusionEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("shadows", "shadowsEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("field", "marchEffortTintEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("haze", "hazeEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("sky", "skyEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("light flare", "lightFlareEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
      ], { open: true }),
      subgroup("light", [
        field("intensity", "light", 3, {
          min: 0, max: 20, step: 0.01,
        }),
        field("color", "paletteA", null, { color: true }),
        subgroup("position", [
          field("x", "light", 0, { min: -20, max: 20, step: 0.01 }),
          field("y", "light", 1, { min: -20, max: 20, step: 0.01 }),
          field("z", "light", 2, { min: -20, max: 20, step: 0.01 }),
        ]),
        subgroup("flare", [
          field("size", "hazeColor", 3, {
            min: 0.001, max: 0.2, step: 0.001,
          }),
        ]),
      ], { open: true }),
      subgroup("ambient", [
        field("intensity", "atmosphere", 0, {
          min: 0, max: 2, step: 0.001,
        }),
        field("color", "ambientColor", null, { color: true }),
      ], { open: true }),
      subgroup("material", [
        field("intensity", "paletteB", 3, {
          min: 0, max: 4, step: 0.01,
        }),
        field("color", "paletteB", null, { color: true }),
        subgroup("Function", []),
      ], { open: true }),
      subgroup("curvature", [
        field("weight", "reserved", 3, {
          min: 0, max: 4, step: 0.01,
        }),
        field("minimum", "lightingExtra", 0, {
          min: 0, max: 4, step: 0.001,
        }),
        field("maximum", "lightingExtra", 1, {
          min: 0, max: 4, step: 0.001,
        }),
        field("spread", "lightingExtra", 2, {
          min: 0, max: 10, step: 0.01,
        }),
      ], { open: true }),
      subgroup("shadow", [
        field("spread", "field", 3, {
          min: 0, max: 10, step: 0.01,
        }),
      ], { open: true }),
      subgroup("ambient occlusion", [
        field("strength", "reserved", 1, {
          min: 0, max: 1, step: 0.01,
        }),
        field("spread", "reserved", 2, {
          min: 0, max: 10, step: 0.01,
        }),
      ], { open: true }),
      subgroup("field", [
        field("density", "marchDifficulty", 3, {
          min: 0, max: 20, step: 0.01,
        }),
        field("color", "marchDifficulty", null, { color: true }),
      ], { open: true }),
      subgroup("haze", [
        field("density", "atmosphere", 1, {
          min: 0, max: 2, step: 0.001,
        }),
        field("color", "hazeColor", null, { color: true }),
      ], { open: true }),
      subgroup("sky", [
        field("field multiplier", "diagnostic", 3, {
          min: 0, max: 20, step: 0.01,
        }),
        field("stars", "lightingExtra", 3, {
          min: 0, max: 4, step: 0.01,
        }),
      ], { open: true }),
      subgroup("diagnostic", [
        field("depth", "diagnosticDepthEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("position", "diagnosticPositionEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("normal", "diagnosticNormalEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("compute", "diagnosticComputeEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        subgroup("gradient", [
          field("reverse", "diagnosticReverseEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("multiplier", "diagnostic", 0, {
            min: 0, max: 10, step: 0.01,
          }),
          field("minimum", "diagnostic", 1, {
            min: 0, max: 1, step: 0.001,
          }),
          field("maximum", "diagnostic", 2, {
            min: 0, max: 1, step: 0.001,
          }),
        ], { open: true }),
      ]),
      ], { open: true }),
    ],
  },
  {
    name: "source data",
    fields: [
      subgroup("render", [
      field("field", "fieldRenderEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      field("gaussian splat", "splatEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      field("voxels", "voxelPreviewEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      field("particles", "particleRenderEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      field("fluid", "fluidRenderEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      ]),
      subgroup("encode", [
      field("field", "fieldVoxelizeEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      field("gaussian splat", "splatVoxelizeEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      ]),
      subgroup("implicit function", [
        field("threshold", "field", 0, {
          min: -1, max: 1, step: 1e-6,
        }),
        subgroup("transform", [
          field("scale", "sceneTranslationScale", 3, {
            min: 0.001, max: 100, step: 0.01,
          }),
          subgroup("rotation", [
            field("x", "sceneRotation", 0, { step: 0.01 }),
            field("y", "sceneRotation", 1, { step: 0.01 }),
            field("z", "sceneRotation", 2, { step: 0.01 }),
          ]),
          subgroup("translation", [
            field("x", "sceneTranslationScale", 0, { step: 0.01 }),
            field("y", "sceneTranslationScale", 1, { step: 0.01 }),
            field("z", "sceneTranslationScale", 2, { step: 0.01 }),
          ]),
        ]),
        subgroup("fractal", [
          field("iterations", "fractalIterations", null, {
            min: 1, max: 64, step: 1, integer: true,
          }),
          field("scale", "fractalRotationScale", 3, { step: 0.01 }),
          subgroup("rotation", [
            field("x", "fractalRotationScale", 0, { step: 0.01 }),
            field("y", "fractalRotationScale", 1, { step: 0.01 }),
            field("z", "fractalRotationScale", 2, { step: 0.01 }),
            subgroup("rotation of rotation", [
              field("x", "fractalRotationVelocity", 0, { step: 0.01 }),
              field("y", "fractalRotationVelocity", 1, { step: 0.01 }),
              field("z", "fractalRotationVelocity", 2, { step: 0.01 }),
            ]),
          ]),
          subgroup("translation", [
            field("x", "fractalTranslationScale", 0, { step: 0.01 }),
            field("y", "fractalTranslationScale", 1, { step: 0.01 }),
            field("z", "fractalTranslationScale", 2, { step: 0.01 }),
            field("multiplier", "fractalTranslationScale", 3, {
              step: 0.01,
            }),
          ]),
        ], { open: true }),
      ]),
      subgroup("gaussian splat", [
        field("source url", "splatSourceUrl", null, {
          cpuOnly: true, text: true,
        }),
        actionField("remote source", "loadSplatUrl", "Load URL"),
        actionField("local source", "loadSplatFile", "Load File..."),
        field("cull outside encoding area", "splatCullToEncodingEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("voxel iso alpha", "splatVoxelIsoAlpha", null, {
          cpuOnly: true, min: 0.01, max: 0.95, step: 0.01,
        }),
        subgroup("scale", [
          field("x", "splatScale", 0, {
            cpuOnly: true, min: -100, max: 100, step: 0.001,
          }),
          field("y", "splatScale", 1, {
            cpuOnly: true, min: -100, max: 100, step: 0.001,
          }),
          field("z", "splatScale", 2, {
            cpuOnly: true, min: -100, max: 100, step: 0.001,
          }),
        ]),
        subgroup("translation", [
          field("x", "splatTranslation", 0, { cpuOnly: true, step: 0.001 }),
          field("y", "splatTranslation", 1, { cpuOnly: true, step: 0.001 }),
          field("z", "splatTranslation", 2, { cpuOnly: true, step: 0.001 }),
        ]),
        subgroup("rotation", [
          field("x", "splatRotation", 0, {
            cpuOnly: true, min: -Math.PI, max: Math.PI, step: 0.01,
          }),
          field("y", "splatRotation", 1, {
            cpuOnly: true, min: -Math.PI, max: Math.PI, step: 0.01,
          }),
          field("z", "splatRotation", 2, {
            cpuOnly: true, min: -Math.PI, max: Math.PI, step: 0.01,
          }),
        ]),
        field("status", "splatStatus", null, {
          cpuOnly: true, readOnly: true, text: true,
        }),
      ]),
      subgroup("particles", [
        field("simulate", "particleSimEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        actionField("state", "resetParticles", "Reset"),
        field("initialization", "particleInitializationMode", null, {
          cpuOnly: true,
          integer: true,
          choices: [
            { value: 0, label: "random" },
            { value: 1, label: "sphere" },
          ],
        }),
        field("count", "particleCount", null, {
          cpuOnly: true, min: 1024, max: 262144, step: 1024, integer: true,
        }),
        field("radius", "particleRadius", null, {
          cpuOnly: true, min: 0.00001, max: 0.1, step: 0.0001,
        }),
        subgroup("collision", [
          field("implicit function", "particleImplicitCollision", null, {
            cpuOnly: true, boolean: true,
          }),
          field("voxel sdf", "particleVoxelCollision", null, {
            cpuOnly: true, boolean: true,
          }),
          field("restitution", "particleRestitution", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          field("wall restitution", "particleWallRestitution", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
        ]),
        subgroup("dynamics", [
          field("gravity", "particleGravity", null, {
            cpuOnly: true, min: -10, max: 10, step: 0.01,
          }),
          field("damping", "particleDamping", null, {
            cpuOnly: true, min: 0, max: 10, step: 0.01,
          }),
          field("surface attraction", "particleSurfaceAttraction", null, {
            cpuOnly: true, min: 0, max: 10, step: 0.01,
          }),
          field("fluid coupling", "particleFluidInfluence", null, {
            cpuOnly: true, min: 0, max: 20, step: 0.01,
          }),
          subgroup("flocking", [
            field("separation", "particleBoidsSeparation", null, {
              cpuOnly: true, min: 0, max: 10, step: 0.01,
            }),
            field("alignment", "particleBoidsAlignment", null, {
              cpuOnly: true, min: 0, max: 10, step: 0.01,
            }),
            field("cohesion", "particleBoidsCohesion", null, {
              cpuOnly: true, min: 0, max: 10, step: 0.01,
            }),
          ]),
        ]),
        subgroup("neighbors", [
          field("radius", "particleNeighborRadius", null, {
            cpuOnly: true, min: 0.0001, max: 0.25, step: 0.001,
          }),
          field("nearest", "particleNeighborCount", null, {
            cpuOnly: true, min: 1, max: 8, step: 1, integer: true,
          }),
        ]),
        subgroup("mouse injection", [
          field("active", "particleMouseInjectionEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("radius", "particleMouseCapsuleRadius", null, {
            cpuOnly: true, min: 0.001, max: 1, step: 0.001,
          }),
          field("restitution force", "particleMouseCapsuleRestitution", null, {
            cpuOnly: true, min: 0, max: 4, step: 0.01,
          }),
          field("velocity", "particleMouseCapsuleVelocity", null, {
            cpuOnly: true, min: 0.01, max: 20, step: 0.01,
          }),
        ]),
        subgroup("rain", [
          field("active", "particleRainEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("minimum height", "particleRainMinimumHeight", null, {
            cpuOnly: true, min: -10, max: 10, step: 0.01,
          }),
          field("starting height", "particleRainStartingHeight", null, {
            cpuOnly: true, min: -10, max: 10, step: 0.01,
          }),
        ]),
      ]),
    ],
  },
  {
    name: "simulation",
    fields: [
      subgroup("fluid / acoustic", [
        field("simulate", "fluidSimEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        actionField("reset", "resetFluid", "Reset"),
        field("resolution", "fluidResolution", null, {
          cpuOnly: true,
          integer: true,
          choices: fluidResolutionChoices,
        }),
        subgroup("collision", [
          field("implicit field", "fluidImplicitCollision", null, {
            cpuOnly: true, boolean: true,
          }),
          field("encoded voxels", "fluidVoxelCollision", null, {
            cpuOnly: true, boolean: true,
          }),
          field("bounce", "fluidCollisionBounce", null, {
            cpuOnly: true, min: 0, max: 1.5, step: 0.01,
          }),
          field("absorption", "fluidCollisionAbsorption", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          field("surface thickness (cells)", "fluidCollisionThickness", null, {
            cpuOnly: true, min: 0, max: 4, step: 0.05,
          }),
        ]),
        subgroup("fluid", [
          field("pressure iterations", "fluidPressureIterations", null, {
            cpuOnly: true, min: 1, max: 32, step: 1, integer: true,
          }),
          field("dt scale", "fluidDtScale", null, {
            cpuOnly: true, min: 0, max: 16, step: 0.01,
          }),
          field("velocity dissipation", "fluidVelocityDissipation", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.001,
          }),
          field("dye dissipation", "fluidDyeDissipation", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.001,
          }),
          field("vorticity", "fluidVorticity", null, {
            cpuOnly: true, min: 0, max: 0.25, step: 0.001,
          }),
          field("wrap bounds", "fluidWrapBounds", null, {
            cpuOnly: true, boolean: true,
          }),
        ]),
        subgroup("mouse injection", [
          field("enabled", "fluidMouseInjectionEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("force", "fluidRayForce", null, {
            cpuOnly: true, min: 0, max: 16, step: 0.01,
          }),
          field("dye", "fluidRayDye", null, {
            cpuOnly: true, min: 0, max: 16, step: 0.01,
          }),
          field("radius (cells)", "fluidInjectionRadius", null, {
            cpuOnly: true, min: 0.25, max: 4, step: 0.05,
          }),
          field("acoustic U", "fluidAcousticRayUGain", null, {
            cpuOnly: true, min: 0, max: 32, step: 0.01,
          }),
          field("acoustic V", "fluidAcousticRayVGain", null, {
            cpuOnly: true, min: 0, max: 32, step: 0.01,
          }),
        ]),
        subgroup("laminar flow", [
          field("enabled", "fluidLaminarEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("strength", "fluidLaminarStrength", null, {
            cpuOnly: true, min: 0, max: 8, step: 0.01,
          }),
          field("dye", "fluidLaminarDye", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.001,
          }),
          subgroup("direction", [
            field("x", "fluidLaminarDirection", 0, {
              cpuOnly: true, min: -1, max: 1, step: 0.001,
            }),
            field("y", "fluidLaminarDirection", 1, {
              cpuOnly: true, min: -1, max: 1, step: 0.001,
            }),
            field("z", "fluidLaminarDirection", 2, {
              cpuOnly: true, min: -1, max: 1, step: 0.001,
            }),
          ]),
        ]),
        subgroup("acoustic / S1", [
          field("substeps", "fluidAcousticSubsteps", null, {
            cpuOnly: true, min: 0, max: 16, step: 1, integer: true,
          }),
          field("dt", "fluidAcousticDt", null, {
            cpuOnly: true, min: 0, max: 0.1, step: 0.0001,
          }),
          field("wave speed squared", "fluidAcousticC2", null, {
            cpuOnly: true, min: 0, max: 512, step: 0.1,
          }),
          field("damping", "fluidAcousticDamp", null, {
            cpuOnly: true, min: 0, max: 2, step: 0.001,
          }),
          field("normalization", "fluidAcousticNormK", null, {
            cpuOnly: true, min: 0, max: 8, step: 0.001,
          }),
          field("advection blend", "fluidAcousticAdvectBlend", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.001,
          }),
          field("velocity dissipation", "fluidAcousticVelocityDissipation", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.001,
          }),
          field("to fluid force", "fluidAcousticToFluidForce", null, {
            cpuOnly: true, min: 0, max: 32, step: 0.01,
          }),
          field("to fluid dye", "fluidAcousticToFluidDye", null, {
            cpuOnly: true, min: 0, max: 32, step: 0.01,
          }),
        ]),
      ], { open: true }),
    ],
  },
  {
    name: "encoder",
    fields: [
      subgroup("adaptive subdivision", [
        field("enable child bricks", "voxelRefinementEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("error threshold (cells)", "voxelRefinementThreshold", null, {
          cpuOnly: true, min: 0, max: 16, step: 0.05,
        }),
        field("child brick budget", "voxelRefinementBudget", null, {
          cpuOnly: true, min: 0, max: 8192, step: 1, integer: true,
        }),
        field("deep brick budget (per level)", "voxelGrandchildBudget", null, {
          cpuOnly: true, min: 0, max: 8192, step: 1, integer: true,
        }),
        field("max adaptive depth", "voxelRefinementDepth", null, {
          cpuOnly: true, min: 1, max: 5, step: 1, integer: true,
        }),
      ]),
      field("traversal backend", "voxelTraversalMode", null, {
        cpuOnly: true,
        integer: true,
        choices: [
          { value: 0, label: "MultiDDA (baseline)" },
          { value: 1, label: "4x4x4 macro occupancy" },
          { value: 2, label: "6-direction macro skips" },
        ],
      }),
      subgroup("sculpt", [
        field("active", "sculptEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("add (off = remove)", "sculptAdd", null, {
          cpuOnly: true, boolean: true,
        }),
        field("radius", "sculptRadius", null, {
          cpuOnly: true, min: 0.002, max: 0.25, step: 0.001,
        }),
      ]),
    ],
  },
  {
    name: "display",
    fields: [
      field("ui", "telemetryUiEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      field("camera status", "cameraStatusEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
    ],
  },
  {
    name: "ui",
    fields: [
      field("font size", "uiFontSize", null, {
        cpuOnly: true, min: 9, max: 20, step: 0.5,
      }),
      field("slider width", "uiSliderWidth", null, {
        cpuOnly: true, min: 48, max: 140, step: 1,
      }),
      actionField(
        "dropdowns",
        "collapseAllDropdowns",
        "Collapse all dropdowns"
      ),
    ],
  },

];

function configGroupNamed(name) {
  return CONFIG_GROUPS.find((group) => group.name === name) ?? null;
}

function removeConfigGroup(name) {
  const index = CONFIG_GROUPS.findIndex((group) => group.name === name);
  return index >= 0 ? CONFIG_GROUPS.splice(index, 1)[0] : null;
}

function directSubgroup(fields, name) {
  return fields.find((spec) => spec.subgroup && spec.name === name) ?? null;
}

function removeDirectSubgroup(fields, name) {
  const index = fields.findIndex((spec) => spec.subgroup && spec.name === name);
  return index >= 0 ? fields.splice(index, 1)[0] : null;
}

function removeSubgroupRecursive(fields, name) {
  for (let index = 0; index < fields.length; index++) {
    const spec = fields[index];
    if (!spec.subgroup) continue;
    if (spec.name === name) return fields.splice(index, 1)[0];
    const nested = removeSubgroupRecursive(spec.fields, name);
    if (nested) return nested;
  }
  return null;
}

function nestedConfigGroup(group) {
  return subgroup(group.name, group.fields, { open: !!group.open });
}

function restructureConfigGroups() {
  const input = removeConfigGroup("input");
  const motion = removeConfigGroup("motion");
  const position = removeConfigGroup("position");
  if (input && motion && position) {
    CONFIG_GROUPS.unshift({
      name: "view",
      open: true,
      fields: [
        nestedConfigGroup(input),
        nestedConfigGroup(motion),
        nestedConfigGroup(position),
        subgroup("demo mode", [
          field("active", "demoModeEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("duration coefficient (seconds)", "demoDurationSeconds", null, {
            cpuOnly: true, min: 1, max: 120, step: 0.5,
          }),
        ]),
      ],
    });
  }

  const rendering = configGroupNamed("rendering");
  if (rendering) {
    const scaleIndex = rendering.fields.findIndex((spec) =>
      !spec.subgroup && spec.key === "render" && spec.index === 0
    );
    if (scaleIndex >= 0) {
      const scale = rendering.fields.splice(scaleIndex, 1)[0];
      scale.label = "sub sample";
      rendering.fields.unshift(scale);
    }

    rendering.fields.splice(
      Math.min(1, rendering.fields.length),
      0,
      subgroup("adaptive fps", [
        field("enable", "adaptiveFpsEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("target fps", "adaptiveFpsTarget", null, {
          cpuOnly: true, min: 10, max: 240, step: 1, integer: true,
        }),
        field("minimum", "adaptiveFpsMinScale", null, {
          cpuOnly: true, min: 0.1, max: 1, step: 0.01,
        }),
      ])
    );

    const particles = directSubgroup(rendering.fields, "particles");
    if (particles) {
      const edge = particles.fields.find(
        (spec) => spec.key === "particleEdgesEnabled"
      );
      const edgeOpacity = particles.fields.find(
        (spec) => spec.key === "particleEdgeOpacity"
      );
      particles.fields = [
        ...(edge ? [edge] : []),
        field("receive shadows", "particleShadowsEnabled", null, { cpuOnly: true, boolean: true }),
        ...(edgeOpacity ? [edgeOpacity] : []),
        field("motion smoothing", "particleVisualSmoothing", null, { cpuOnly: true, min: 0, max: 1, step: 0.01 }),
        field("haze", "particleHaze", null, { cpuOnly: true, min: 0, max: 1, step: 0.01 }),
        field("fluid tint", "particleFluidVisual", null, { cpuOnly: true, min: 0, max: 4, step: 0.01 }),
        field("mode", "particleRenderMode", null, {
          cpuOnly: true,
          integer: true,
          choices: [
            { value: 0, label: "white" },
            { value: 1, label: "density" },
            { value: 2, label: "velocity" },
            { value: 3, label: "direction" },
          ],
        }),
        subgroup("gradient", [
          field("reverse", "diagnosticReverseEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("multiplier", "diagnostic", 0, {
            min: 0, max: 10, step: 0.01,
          }),
          field("minimum", "diagnostic", 1, {
            min: 0, max: 1, step: 0.001,
          }),
          field("maximum", "diagnostic", 2, {
            min: 0, max: 1, step: 0.001,
          }),
        ]),
      ];
    }

    const renderDiagnostics = removeSubgroupRecursive(
      rendering.fields,
      "diagnostic"
    );
    const voxels = removeDirectSubgroup(rendering.fields, "voxel");
    if (voxels) voxels.name = "voxels";
    if (renderDiagnostics) {
      renderDiagnostics.name = "rendering";
      if (voxels) renderDiagnostics.fields.push(voxels);
      const renderingIndex = CONFIG_GROUPS.indexOf(rendering);
      CONFIG_GROUPS.splice(renderingIndex + 1, 0, {
        name: "diagnostics",
        fields: [renderDiagnostics],
      });
    }
  }

  const sourceData = configGroupNamed("source data");
  const simulation = configGroupNamed("simulation");
  if (sourceData && simulation) {
    const sourceRender = removeDirectSubgroup(sourceData.fields, "render");
    if (sourceRender) {
      sourceRender.name = "systems";
      const rendering = configGroupNamed("rendering");
      if (rendering) {
        const insertAt = Math.min(2, rendering.fields.length);
        rendering.fields.splice(insertAt, 0, sourceRender);
      }
    }

    const particles = removeDirectSubgroup(sourceData.fields, "particles");
    if (particles) {
      simulation.fields.unshift(particles);
    }
  }

  const encoder = configGroupNamed("encoder");
  const sourceDataAfterMoves = configGroupNamed("source data");
  if (encoder && sourceDataAfterMoves) {
    const sourceEncode = removeDirectSubgroup(
      sourceDataAfterMoves.fields,
      "encode"
    );
    if (sourceEncode) {
      sourceEncode.name = "sources";
      encoder.fields.unshift(sourceEncode);
    }
  }
  if (encoder) encoder.name = "encoding";

  const telemetry = configGroupNamed("display") ?? configGroupNamed("telemetry");
  if (telemetry) {
    telemetry.name = "display";
    const toggle = telemetry.fields.find(
      (spec) => spec.key === "telemetryUiEnabled"
    );
    if (toggle) toggle.label = "telemetry";
    telemetry.fields.push(
      field("kernels", "kernelsUiEnabled", null, {
        cpuOnly: true, boolean: true,
      })
    );
  }
}

restructureConfigGroups();

const controlInputs = [];

function getSpecValue(spec) {
  if (spec.cpuOnly) {
    const value = cpuInput[spec.key];
    return spec.index == null ? value : value[spec.index];
  }
  const value = state[spec.key];
  return spec.index == null ? value : value[spec.index];
}

function fitSplatToVoxelVolume() {
  if (!splatSystem.count) return;
  const source = splatSystem.sourceBounds;
  const sourceCenter = source.min.map(
    (value, axis) => (value + source.max[axis]) * 0.5
  );
  const sourceExtent = source.max.map(
    (value, axis) => Math.max(value - source.min[axis], 1e-9)
  );
  const targetMin = voxelSystem.volumeMin;
  const targetMax = voxelSystem.volumeMax;
  const targetCenter = targetMin.map(
    (value, axis) => (value + targetMax[axis]) * 0.5
  );
  const targetExtent = targetMax.map(
    (value, axis) => Math.max(value - targetMin[axis], 1e-9)
  );

  const uniformScale =
    Math.min(...targetExtent) * 0.90 / Math.max(...sourceExtent);
  const fittedScale = Math.min(Math.max(uniformScale, 0.0001), 100);
  cpuInput.splatScale[0] = fittedScale;
  cpuInput.splatScale[1] = fittedScale;
  cpuInput.splatScale[2] = fittedScale;
  cpuInput.splatRotation[0] = 0;
  cpuInput.splatRotation[1] = 0;
  cpuInput.splatRotation[2] = 0;
  for (let axis = 0; axis < 3; axis++) {
    cpuInput.splatTranslation[axis] =
      targetCenter[axis] - sourceCenter[axis] * cpuInput.splatScale[axis];
  }
}

function completeInteractiveSplatLoad(count, sourceLabel, sourceKind) {
  cpuInput.splatStatus = count
    ? count.toLocaleString() + " splats / " + sourceKind
    : "empty / " + sourceKind;
  cpuInput.splatEnabled = count > 0;
  if (count) fitSplatToVoxelVolume();
  if (cpuInput.splatVoxelizeEnabled) {
    splatSystem.requestVoxelize();
    voxelSystem.requestRebuild();
  }
  refreshControls();
}

function splatLoadError(error, sourceKind) {
  const raw = error?.message ?? String(error);
  const corsHint =
    sourceKind === "URL" &&
    (error instanceof TypeError || /fetch|network|cors/i.test(raw))
      ? " (network/CORS: the remote host must allow browser access)"
      : "";
  cpuInput.splatStatus = "error: " + raw + corsHint;
  refreshControls();
}

async function loadSplatUrlFromControls() {
  const url = String(cpuInput.splatSourceUrl ?? "").trim();
  if (!url) {
    cpuInput.splatStatus = "enter a .ply/.splat URL first";
    refreshControls();
    return;
  }
  cpuInput.splatStatus = "loading URL...";
  refreshControls();
  try {
    const count = await splatSystem.loadUrl(url);
    cpuInput.splatSourceUrl = url;
    completeInteractiveSplatLoad(count, url, "URL");
  } catch (error) {
    splatLoadError(error, "URL");
  }
}

async function loadLocalSplatFile(file) {
  if (!file) return;
  const name = file.name.toLowerCase();
  if (!name.endsWith(".splat") && !name.endsWith(".ply") && !name.endsWith(".zip")) {
    cpuInput.splatStatus = "unsupported file: " + file.name;
    refreshControls();
    return;
  }
  cpuInput.splatStatus = "loading " + file.name + "...";
  refreshControls();
  try {
    const count = await splatSystem.loadFile(file);
    cpuInput.splatSourceUrl = file.name;
    completeInteractiveSplatLoad(count, file.name, "local file");
  } catch (error) {
    splatLoadError(error, "file");
  }
}

const splatFilePicker = document.createElement("input");
splatFilePicker.type = "file";
splatFilePicker.accept = ".ply,.splat,.zip,application/zip,application/octet-stream";
splatFilePicker.hidden = true;
document.body.append(splatFilePicker);
splatFilePicker.addEventListener("change", () => {
  const file = splatFilePicker.files?.[0] ?? null;
  splatFilePicker.value = "";
  if (file) void loadLocalSplatFile(file);
});

function runControlAction(action) {
  if (action === "loadSplatUrl") {
    void loadSplatUrlFromControls();
    return;
  }
  if (action === "loadSplatFile") {
    splatFilePicker.click();
    return;
  }
  if (action === "resetParticles") {
    particleSystem.requestReset();
    return;
  }
  if (action === "resetFluid") {
    fluidSystem.requestReset();
    return;
  }
  if (action === "collapseAllDropdowns") {
    collapseAllConfigDropdowns();
  }
}

function applyUiPreferences() {
  document.documentElement.style.setProperty(
    "--fox-ui-font-size",
    Math.min(Math.max(cpuInput.uiFontSize, 9), 20) + "px"
  );
  document.documentElement.style.setProperty(
    "--fox-slider-width",
    Math.min(Math.max(cpuInput.uiSliderWidth, 48), 140) + "px"
  );
}

let demoRunning = false;
let demoPresetIds = [];
let demoPresetIndex = 0;
let demoNextAt = 0;

function collapseControlsForDemo() {
  if (controlsPanel.classList.contains("collapsed")) return;
  const rect = controlsPanel.getBoundingClientRect();
  controlsPanel.style.width = rect.width + "px";
  controlsPanel.style.height = rect.height + "px";
  controlsPanel.classList.add("collapsed");
  controlsToggle.textContent = String.fromCharCode(9658);
  closePrecisionPanel();
}

function loadDemoPreset(id) {
  const panelLayout = panelGeometrySnapshot();
  const durationSeconds = cpuInput.demoDurationSeconds;
  const loaded = loadPreset(id);
  cpuInput.demoModeEnabled = true;
  cpuInput.demoDurationSeconds = durationSeconds;
  applyPanelGeometry(panelLayout);
  refreshControls();
  return loaded;
}

function startDemoMode(now) {
  const presets = readPresetStore();
  if (!presets.length) {
    cpuInput.demoModeEnabled = false;
    refreshControls();
    setConfigStatus("demo needs at least one preset");
    return;
  }
  demoRunning = true;
  demoPresetIds = presets.map((preset) => preset.id);
  demoPresetIndex = 0;
  stopDemoButton.hidden = false;
  collapseControlsForDemo();

  loadDemoPreset(demoP