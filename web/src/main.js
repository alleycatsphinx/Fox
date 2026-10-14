import { CONFIG, CONFIG_BYTES, createDefaultState, packConfig } from "./config.js?v=20261013-22";
import { createVoxelSystem } from "./voxel.js?v=20261013-40";
import { createNavigationSystem } from "./navigation.js";
import { createGaussianSplatSystem } from "./splat.js?v=20261013-56";
import { createParticleSystem } from "./particles.js?v=20261013-71";
import { createFluidSystem } from "./fluid.js?v=20261012-51";

const CONFIG_SCHEMA_VERSION = 42;
const FOX_BUILD_VERSION = 112;

const canvas = document.querySelector("#view");
const hud = document.querySelector("#hud");
const kernelHud = document.querySelector("#kernel-hud");
const errorPanel = document.querySelector("#error");
const controlFields = document.querySelector("#control-fields");
const saveConfigButton = document.querySelector("#save-config");
const loadConfigButton = document.querySelector("#load-config");
const undoConfigButton = document.querySelector("#undo-config");
const redoConfigButton = document.querySelector("#redo-config");
const presetsConfigButton = document.querySelector("#presets-config");
const exportConfigButton = document.querySelector("#export-config");
const presetModal = document.querySelector("#preset-modal");
const presetCloseButton = document.querySelector("#preset-close");
const savePresetButton = document.querySelector("#save-preset");
const presetList = document.querySelector("#preset-list");
const configStatus = document.querySelector("#config-status");
const cameraStatus = document.querySelector("#camera-status");
const demoPresetStatus = document.querySelector("#demo-preset-status");
const interactionCrosshair = document.querySelector("#interaction-crosshair");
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
document.body.append(cameraStatus, demoPresetStatus);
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
  fetch("./src/shaders/field.wgsl?v=20261013-83").then((r) => {
    if (!r.ok) throw new Error("field.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/present.wgsl?v=20261011-47").then((r) => {
    if (!r.ok) throw new Error("present.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/particles.wgsl?v=20261013-71").then((r) => {
    if (!r.ok) throw new Error("particles.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/fluid-sim.wgsl?v=20261012-66").then((r) => {
    if (!r.ok) throw new Error("fluid-sim.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/fluid-render.wgsl?v=20261013-69").then((r) => {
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
let voxelEncodedThisFrame = false;
let splatVoxelizedThisFrame = false;
let splatVoxelStagePending = false;

const systems = [
  {
    name: "navigation",
    kind: "custom",
    encode: (encoder) => navigationSystem.encode(encoder),
  },
  {
    name: "splat-voxelize",
    kind: "custom",
    enabled: () =>
      splatSystem.voxelDirty &&
      splatSystem.voxelSourceEnabled &&
      !splatVoxelStagePending,
    encode: (encoder) => {
      if (splatSystem.encodeVoxelize(encoder)) {
        splatVoxelizedThisFrame = true;
        splatVoxelStagePending = true;
      }
    },
  },
  {
    name: "voxelize",
    kind: "custom",
    enabled: () =>
      encodingSourceSelected() &&
      voxelSystem.rebuildRequested &&
      !splatVoxelizedThisFrame &&
      (
        !cpuInput.splatVoxelizeEnabled ||
        splatVoxelStagePending
      ),
    encode: (encoder) => {
      if (voxelSystem.encodeRebuild(encoder)) {
        voxelEncodedThisFrame = true;
        splatVoxelStagePending = false;
      }
    },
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
      cpuInput.particleRenderEnabled,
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
    enabled: () => cpuInput.particleRenderEnabled,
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
  cameraOrbitEnabled: false,
  demoModeEnabled: false,
  demoModeOnReload: false,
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
  encoderStreaming: false,
  encoderBlitOnLoad: false,
  sculptEnabled: false,
  sculptAdd: true,
  sculptRadius: 0.05,
  voxelWireframeTint: [1, 1, 1],
  fieldRenderEnabled: true,
  fieldVoxelizeEnabled: false,
  splatEnabled: false,
  splatVoxelizeEnabled: false,
  splatDepthOcclusionEnabled: true,
  splatCullToEncodingEnabled: true,
  splatSourceUrl: "https://lumalabs.ai/capture/73a71b51-0851-4a8f-90e4-6bf619a942c7",
  splatOpacity: 1,
  splatRenderScale: 0.6,
  splatSortHz: 30,
  splatNearFadeDistance: 0.05,
  splatVoxelIsoAlpha: 0.2,
  splatTranslation: [0, 0, 0],
  splatRotation: [0, 0, 0],
  splatScale: 0.1,
  splatFlipY: false,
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
  uiTintView: [0.38, 0.68, 1.0],
  uiTintData: [0.38, 0.92, 0.64],
  uiTintRendering: [1.0, 0.68, 0.30],
  uiTintSimulation: [0.82, 0.48, 1.0],
  uiTintDisplay: [0.30, 0.86, 0.96],
  uiTintDiagnostics: [1.0, 0.40, 0.42],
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
      field("orbit camera", "cameraOrbitEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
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
        field("roughness", "render", 3, {
          min: 0.045, max: 1, step: 0.005,
        }),
        field("refractive index", "paletteB", 3, {
          min: 1, max: 3, step: 0.01,
        }),
        field("base color", "paletteB", null, { color: true }),
        subgroup("function", [
          field("active", "materialFunctionControl", 0, {
            boolean: true,
          }),
          field("weight", "materialFunctionControl", 1, {
            min: 0, max: 1, step: 0.01,
          }),
          subgroup("coefficients", [
            subgroup("sphere", [
              field("frequency", "materialFunctionSphere", 0, { min: 0, max: 32, step: 0.01 }),
              field("band strength", "materialFunctionSphere", 1, { min: 0.05, max: 8, step: 0.01 }),
              field("axis mix", "materialFunctionSphere", 2, { min: 0, max: 1, step: 0.01 }),
              field("phase", "materialFunctionSphere", 3, { step: 0.01 }),
            ]),
            subgroup("cube", [
              field("frequency", "materialFunctionCube", 0, { min: 0, max: 32, step: 0.01 }),
              field("edge strength", "materialFunctionCube", 1, { min: 0.05, max: 8, step: 0.01 }),
              field("axis mix", "materialFunctionCube", 2, { min: 0, max: 1, step: 0.01 }),
              field("phase", "materialFunctionCube", 3, { step: 0.01 }),
            ]),
            subgroup("bunny", [
              field("frequency", "materialFunctionBunny", 0, { min: 0, max: 32, step: 0.01 }),
              field("detail", "materialFunctionBunny", 1, { min: 0, max: 4, step: 0.01 }),
              field("contrast", "materialFunctionBunny", 2, { min: 0.05, max: 8, step: 0.01 }),
              field("phase", "materialFunctionBunny", 3, { step: 0.01 }),
            ]),
            subgroup("fractal", [
              field("orbit scale", "materialFunctionFractal", 0, { min: 0.001, max: 32, step: 0.01 }),
              field("frequency", "materialFunctionFractal", 1, { min: 0.001, max: 32, step: 0.01 }),
              field("contrast", "materialFunctionFractal", 2, { min: 0.05, max: 8, step: 0.01 }),
              field("phase", "materialFunctionFractal", 3, { step: 0.01 }),
            ]),
            subgroup("fractal b", [
              field("orbit scale", "materialFunctionFractalB", 0, { min: 0.001, max: 32, step: 0.01 }),
              field("frequency", "materialFunctionFractalB", 1, { min: 0.001, max: 32, step: 0.01 }),
              field("contrast", "materialFunctionFractalB", 2, { min: 0.05, max: 8, step: 0.01 }),
              field("branch mix", "materialFunctionFractalB", 3, { min: 0, max: 1, step: 0.01 }),
            ]),
            subgroup("asteroid", [
              field("strata scale", "materialFunctionAsteroid", 0, { min: 0.01, max: 64, step: 0.01 }),
              field("strata contrast", "materialFunctionAsteroid", 1, { min: 0.01, max: 16, step: 0.01 }),
              field("mineral detail", "materialFunctionAsteroid", 2, { min: 0, max: 2, step: 0.01 }),
              field("radial blend", "materialFunctionAsteroid", 3, { min: 0, max: 1, step: 0.01 }),
            ]),
          ]),
        ]),
      ], { open: true }),
      subgroup("voxels", [
        subgroup("material", [
          field("roughness", "voxelShading", 0, {
            min: 0.045, max: 1, step: 0.005,
          }),
          field("refractive index", "voxelMaterial", 3, {
            min: 1, max: 3, step: 0.01,
          }),
          field("base color", "voxelMaterial", null, { color: true }),
        ]),
        subgroup("field", [
          field("density", "voxelShading", 1, {
            min: 0, max: 20, step: 0.01,
          }),
          field("color", "voxelFieldColor", null, { color: true }),
        ]),
      ]),
      subgroup("curvature", [
        field("weight", "reserved", 3, {
          min: -4, max: 4, step: 0.01,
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
          min: 0, max: 8, step: 0.01,
        }),
        field("star number", "starControl", 0, {
          min: 0, max: 8, step: 0.01,
        }),
        field("star scale", "starControl", 1, {
          min: 0.05, max: 6, step: 0.01,
        }),
        subgroup("rotation animation", [
          field("x", "starRotationVelocity", 0, { step: 0.01 }),
          field("y", "starRotationVelocity", 1, { step: 0.01 }),
          field("z", "starRotationVelocity", 2, { step: 0.01 }),
        ]),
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
        field("map", "implicitMap", null, {
          integer: true,
          choices: [
            { value: 0, label: "sphere" },
            { value: 1, label: "cube" },
            { value: 2, label: "bunny" },
            { value: 3, label: "fractal" },
            { value: 4, label: "fractal b" },
            { value: 5, label: "asteroid" },
          ],
        }),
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
          subgroup("rotation animation", [
            field("x", "sceneRotationVelocity", 0, { step: 0.01 }),
            field("y", "sceneRotationVelocity", 1, { step: 0.01 }),
            field("z", "sceneRotationVelocity", 2, { step: 0.01 }),
          ]),
          subgroup("translation", [
            field("x", "sceneTranslationScale", 0, { step: 0.01 }),
            field("y", "sceneTranslationScale", 1, { step: 0.01 }),
            field("z", "sceneTranslationScale", 2, { step: 0.01 }),
          ]),
        ]),
        subgroup("coefficients", [
          subgroup("fractal", [
            field("iterations", "fractalIterations", null, {
              min: 1, max: 64, step: 1, integer: true,
            }),
            field("scale", "fractalRotationScale", 3, { step: 0.01 }),
            subgroup("rotation", [
              field("x", "fractalRotationScale", 0, { step: 0.01 }),
              field("y", "fractalRotationScale", 1, { step: 0.01 }),
              field("z", "fractalRotationScale", 2, { step: 0.01 }),
              subgroup("rotation animation", [
                field("x", "fractalRotationVelocity", 0, { step: 0.01 }),
                field("y", "fractalRotationVelocity", 1, { step: 0.01 }),
                field("z", "fractalRotationVelocity", 2, { step: 0.01 }),
              ]),
            ]),
            subgroup("translation", [
              field("x", "fractalTranslationScale", 0, { step: 0.01 }),
              field("y", "fractalTranslationScale", 1, { step: 0.01 }),
              field("z", "fractalTranslationScale", 2, { step: 0.01 }),
              field("multiplier", "fractalTranslationScale", 3, { step: 0.01 }),
            ]),
          ], { open: true }),
          subgroup("fractal b", [
            field("iterations", "fractalBIterations", null, {
              min: 1, max: 64, step: 1, integer: true,
            }),
            field("scale", "fractalBRotationA", 3, { step: 0.01 }),
            subgroup("branch a rotation", [
              field("x", "fractalBRotationA", 0, { step: 0.01 }),
              field("y", "fractalBRotationA", 1, { step: 0.01 }),
              field("z", "fractalBRotationA", 2, { step: 0.01 }),
            ]),
            subgroup("branch b rotation", [
              field("x", "fractalBRotationB", 0, { step: 0.01 }),
              field("y", "fractalBRotationB", 1, { step: 0.01 }),
              field("z", "fractalBRotationB", 2, { step: 0.01 }),
            ]),
            subgroup("branch c rotation", [
              field("x", "fractalBRotationC", 0, { step: 0.01 }),
              field("y", "fractalBRotationC", 1, { step: 0.01 }),
              field("z", "fractalBRotationC", 2, { step: 0.01 }),
            ]),
            subgroup("translation", [
              field("x", "fractalBTranslationScale", 0, { step: 0.01 }),
              field("y", "fractalBTranslationScale", 1, { step: 0.01 }),
              field("z", "fractalBTranslationScale", 2, { step: 0.01 }),
              field("multiplier", "fractalBTranslationScale", 3, { step: 0.01 }),
            ]),
          ]),
          subgroup("asteroid", [
            field("iterations", "asteroidIterations", null, {
              min: 1, max: 64, step: 1, integer: true,
            }),
            subgroup("rotation", [
              field("x", "asteroidRotationScale", 0, { step: 0.01 }),
              field("y", "asteroidRotationScale", 1, { step: 0.01 }),
              field("z", "asteroidRotationScale", 2, { step: 0.01 }),
              field("scale", "asteroidRotationScale", 3, { step: 0.01 }),
            ]),
            subgroup("position", [
              field("x", "asteroidPositionScale", 0, { step: 0.01 }),
              field("y", "asteroidPositionScale", 1, { step: 0.01 }),
              field("z", "asteroidPositionScale", 2, { step: 0.01 }),
              field("scale", "asteroidPositionScale", 3, { step: 0.01 }),
            ]),
            field("fold scale", "asteroidFoldWeight", 0, { step: 0.001 }),
            field("weight scale", "asteroidFoldWeight", 1, { step: 0.01 }),
            field("radius scale", "asteroidFoldWeight", 2, { step: 0.01 }),
            field("radius field scale", "asteroidFoldWeight", 3, { step: 0.001 }),
            field("field scale", "asteroidField", 0, { step: 0.01 }),
            field("amplitude", "asteroidField", 1, { step: 0.001 }),
            field("mass offset", "asteroidField", 2, { step: 0.00001 }),
            field("range blend", "asteroidField", 3, { step: 0.01 }),
          ]),
        ]),
      ]),
      subgroup("gaussian splat", [
        field(