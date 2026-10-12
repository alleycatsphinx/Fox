import { CONFIG, CONFIG_BYTES, createDefaultState, packConfig } from "./config.js?v=20261009-17";
import { createVoxelSystem } from "./voxel.js?v=20261011-34";
import { createNavigationSystem } from "./navigation.js";
import { createGaussianSplatSystem } from "./splat.js?v=20261011-29";
import { createParticleSystem } from "./particles.js?v=20261011-43";
import { createFluidSystem } from "./fluid.js?v=20261011-43";

const CONFIG_SCHEMA_VERSION = 34;

const canvas = document.querySelector("#view");
const hud = document.querySelector("#hud");
const errorPanel = document.querySelector("#error");
const controlFields = document.querySelector("#control-fields");
const saveConfigButton = document.querySelector("#save-config");
const loadConfigButton = document.querySelector("#load-config");
const configStatus = document.querySelector("#config-status");
const cameraStatus = document.querySelector("#camera-status");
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
controlsTitleText.textContent = "FOX CONFIGURATION";
controlsTitle.append(controlsToggle, controlsTitleText);

const controlsBody = document.createElement("div");
controlsBody.id = "controls-body";
controlsBody.append(cameraStatus, configActions, controlFields, analysisPanel);
controlsPanel.append(controlsBody);
saveConfigButton.textContent = "Save";
loadConfigButton.textContent = "Load";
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
});
device.lost.then((info) => fail("WebGPU device lost: " + (info.message || info.reason)));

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
  fetch("./src/shaders/field.wgsl?v=20261011-43").then((r) => {
    if (!r.ok) throw new Error("field.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/present.wgsl").then((r) => {
    if (!r.ok) throw new Error("present.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/particles.wgsl?v=20261011-35").then((r) => {
    if (!r.ok) throw new Error("particles.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/fluid-sim.wgsl?v=20261011-43").then((r) => {
    if (!r.ok) throw new Error("fluid-sim.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/fluid-render.wgsl?v=20261011-43").then((r) => {
    if (!r.ok) throw new Error("fluid-render.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/refine-select.wgsl").then((r) => {
    if (!r.ok) throw new Error("refine-select.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/refine-select-subgroups.wgsl").then((r) => {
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
const particleSystem = createParticleSystem(
  device,
  fieldModule,
  particleRenderModule,
  configBuffer,
  navigationSystem.stateBuffer,
  voxelSystem.particleCollisionResources,
  "rgba8unorm"
);
const fluidSystem = createFluidSystem(
  device,
  fluidSimulationModule,
  fluidRenderModule,
  configBuffer,
  navigationSystem.stateBuffer,
  voxelSystem.particleCollisionResources,
  "rgba8unorm"
);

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

const fieldPipeline = device.createComputePipeline({
  label: "Field / Implicit",
  layout: "auto",
  compute: { module: fieldModule, entryPoint: "fieldMain" },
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
    getPipeline: () =>
      (cpuInput.voxelPreviewEnabled || cpuInput.voxelWireframeEnabled ||
       cpuInput.voxelCellWireframeEnabled ||
       cpuInput.voxelRefinedParentWireframeEnabled ||
       cpuInput.voxelChildBrickWireframeEnabled ||
       cpuInput.voxelAdaptiveCellWireframeEnabled)
        ? voxelSystem.renderPipeline
        : fieldPipeline,
    getBindGroup: () =>
      (cpuInput.voxelPreviewEnabled || cpuInput.voxelWireframeEnabled ||
       cpuInput.voxelCellWireframeEnabled ||
       cpuInput.voxelRefinedParentWireframeEnabled ||
       cpuInput.voxelChildBrickWireframeEnabled ||
       cpuInput.voxelAdaptiveCellWireframeEnabled)
        ? voxelSystem.renderBindGroup
        : fieldBindGroup,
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
    name: "fluid-render",
    kind: "custom",
    enabled: () =>
      cpuInput.fluidRenderEnabled || cpuInput.fluidTestRenderEnabled,
    encode: (encoder) => fluidSystem.encodeRender(encoder, fieldView),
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
  particleRenderEnabled: false,
  particleEdgesEnabled: false,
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
  particleFlow: 0.2,
  particlePointSize: 2,

  fluidSimEnabled: false,
  fluidRenderEnabled: false,
  fluidTestRenderEnabled: false,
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
  fluidColorLow: [0.03, 0.05, 0.08],
  fluidColorDye: [0.75, 0.9, 1.0],
  fluidColorSpeed: [1.0, 0.7, 0.25],
  fluidColorAcousticU: [0.2, 0.5, 1.0],
  fluidColorAcousticV: [1.0, 0.2, 0.15],
  fluidColorPressureNegative: [0.15, 0.35, 1.0],
  fluidColorPressurePositive: [1.0, 0.25, 0.1],
  fluidColorVorticity: [0.9, 0.2, 1.0],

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
      subgroup("particles", [
        field("neighbor edges", "particleEdgesEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("scale", "particlePointSize", null, {
          cpuOnly: true, min: 0.1, max: 10, step: 0.05,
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
        field("rain", "particleRainEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        actionField("state", "resetParticles", "Reset"),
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
        ]),
        subgroup("dynamics", [
          field("gravity", "particleGravity", null, {
            cpuOnly: true, min: -10, max: 10, step: 0.01,
          }),
          field("damping", "particleDamping", null, {
            cpuOnly: true, min: 0, max: 10, step: 0.01,
          }),
          field("flow", "particleFlow", null, {
            cpuOnly: true, min: -10, max: 10, step: 0.01,
          }),
        ]),
        subgroup("neighbors", [
          field("radius", "particleNeighborRadius", null, {
            cpuOnly: true, min: 0.0001, max: 0.25, step: 0.001,
          }),
          field("nearest", "particleNeighborCount", null, {
            cpuOnly: true, min: 1, max: 8, step: 1, integer: true,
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
        subgroup("visualization", [
          field("test render", "fluidTestRenderEnabled", null, {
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
              cpuOnly: true, color: true,
            }),
            field("dye", "fluidColorDye", null, {
              cpuOnly: true, color: true,
            }),
            field("speed", "fluidColorSpeed", null, {
              cpuOnly: true, color: true,
            }),
            field("acoustic U", "fluidColorAcousticU", null, {
              cpuOnly: true, color: true,
            }),
            field("acoustic V", "fluidColorAcousticV", null, {
              cpuOnly: true, color: true,
            }),
            field("pressure negative", "fluidColorPressureNegative", null, {
              cpuOnly: true, color: true,
            }),
            field("pressure positive", "fluidColorPressurePositive", null, {
              cpuOnly: true, color: true,
            }),
            field("vorticity", "fluidColorVorticity", null, {
              cpuOnly: true, color: true,
            }),
          ]),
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
    ],
  },
  {
    name: "telemetry",
    fields: [
      field("ui", "telemetryUiEnabled", null, {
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
    ],
  },
];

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
  if (!name.endsWith(".splat") && !name.endsWith(".ply")) {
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
splatFilePicker.accept = ".ply,.splat,application/octet-stream";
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

function setSpecValue(spec, next) {
  if (spec.cpuOnly) {
    if (spec.index == null) cpuInput[spec.key] = next;
    else cpuInput[spec.key][spec.index] = next;

    if (spec.key === "telemetryUiEnabled") {
      hud.style.display = next ? "" : "none";
    }
    if (spec.key === "uiFontSize" || spec.key === "uiSliderWidth") {
      applyUiPreferences();
    }

    if (
      spec.key === "particleCount" ||
      spec.key === "particleRadius"
    ) {
      particleSystem.requestReset();
    }

    if (spec.key === "splatSourceUrl") {
      cpuInput.splatStatus = next
        ? "ready to load URL"
        : "drop .splat/.ply, enter a URL, or choose a file";
    } else if (spec.key === "fieldVoxelizeEnabled") {
      voxelSystem.requestRebuild();
    } else if (spec.key === "splatVoxelizeEnabled") {
      splatSystem.setVoxelizeEnabled(next);
      voxelSystem.requestRebuild();
    } else if (
      spec.key === "splatTranslation" ||
      spec.key === "splatRotation" ||
      spec.key === "splatScale" ||
      spec.key === "splatVoxelIsoAlpha"
    ) {
      if (cpuInput.splatVoxelizeEnabled) {
        splatSystem.requestVoxelize();
        voxelSystem.requestRebuild();
      }
    }

    if (
      next && (
        spec.key === "voxelRefinedParentWireframeEnabled" ||
        spec.key === "voxelChildBrickWireframeEnabled" ||
        spec.key === "voxelAdaptiveCellWireframeEnabled"
      )
    ) {
      cpuInput.voxelRefinementEnabled = true;
      if (cpuInput.voxelRefinementBudget === 0) {
        cpuInput.voxelRefinementBudget = 8192;
      }
      voxelSystem.requestRebuild();
      refreshControls();
    } else if (
      next && (
        spec.key === "voxelWireframeEnabled" ||
        spec.key === "voxelCellWireframeEnabled"
      )
    ) {
      voxelSystem.requestRebuild();
    }
    return;
  }
  if (spec.index == null) state[spec.key] = next;
  else state[spec.key][spec.index] = next;

  if (spec.key === "cameraPosition") {
    navigationSystem.setPosition(state.cameraPosition);
  }
}

let activePrecisionControl = null;

function colorHex(value) {
  const v = Array.isArray(value) ? value : [1, 1, 1];
  const byte = (x) => Math.round(Math.min(Math.max(x ?? 0, 0), 1) * 255)
    .toString(16).padStart(2, "0");
  return "#" + byte(v[0]) + byte(v[1]) + byte(v[2]);
}

function setColorSpec(spec, hex) {
  const current = getSpecValue(spec);
  const rgb = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const next = Array.isArray(current) && current.length >= 4
    ? [rgb[0], rgb[1], rgb[2], current[3] ?? 1]
    : [rgb[0], rgb[1], rgb[2]];
  setSpecValue(spec, next);
}

function syncNumericControl(record) {
  const value = Number(getSpecValue(record.spec));
  record.minInput.value = String(record.min);
  record.maxInput.value = String(record.max);
  record.slider.min = String(record.min);
  record.slider.max = String(record.max);
  record.slider.step = String(record.spec.step);
  record.slider.value = String(Math.min(Math.max(value, record.min), record.max));
  record.valueInput.value = String(value);
  if (activePrecisionControl === record) syncPrecisionPanel(record);
}

function commitNumeric(record, raw, expand = true) {
  let value = Number(raw);
  if (!Number.isFinite(value)) return syncNumericControl(record);
  if (record.spec.integer) value = Math.round(value);
  if (expand) {
    if (value < record.min) record.min = value;
    if (value > record.max) record.max = value;
  } else {
    value = Math.min(Math.max(value, record.min), record.max);
  }
  setSpecValue(record.spec, value);
  syncNumericControl(record);
}

function closePrecisionPanel() {
  if (activePrecisionControl) activePrecisionControl.toggle.textContent = String.fromCharCode(9658);
  activePrecisionControl = null;
  precisionPanel.hidden = true;
}

function syncPrecisionPanel(record) {
  const value = Number(getSpecValue(record.spec));
  precisionMin.value = String(record.min);
  precisionMax.value = String(record.max);
  precisionRange.min = String(record.min);
  precisionRange.max = String(record.max);
  precisionRange.step = String(record.spec.step);
  precisionRange.value = String(Math.min(Math.max(value, record.min), record.max));
}

function openPrecisionPanel(record) {
  if (activePrecisionControl && activePrecisionControl !== record) {
    activePrecisionControl.toggle.textContent = String.fromCharCode(9658);
  }
  activePrecisionControl = record;
  record.toggle.textContent = String.fromCharCode(9660);
  precisionPanel.hidden = false;
  syncPrecisionPanel(record);
}

precisionRange.addEventListener("input", () => {
  if (activePrecisionControl) commitNumeric(activePrecisionControl, precisionRange.value, false);
});
precisionMin.addEventListener("change", () => {
  if (!activePrecisionControl) return;
  const value = Number(precisionMin.value);
  if (!Number.isFinite(value)) return syncPrecisionPanel(activePrecisionControl);
  activePrecisionControl.min = Math.min(value, activePrecisionControl.max);
  commitNumeric(activePrecisionControl, getSpecValue(activePrecisionControl.spec), false);
});
precisionMax.addEventListener("change", () => {
  if (!activePrecisionControl) return;
  const value = Number(precisionMax.value);
  if (!Number.isFinite(value)) return syncPrecisionPanel(activePrecisionControl);
  activePrecisionControl.max = Math.max(value, activePrecisionControl.min);
  commitNumeric(activePrecisionControl, getSpecValue(activePrecisionControl.spec), false);
});

function buildControls() {
  controlFields.textContent = "";
  controlInputs.length = 0;

  const appendSpecs = (parent, specs) => {
    for (const spec of specs) {
      if (spec.subgroup) {
        const nested = document.createElement("details");
        nested.open = !!spec.open;
        nested.classList.add("subgroup");
        const summary = document.createElement("summary");
        summary.textContent = spec.name;
        nested.append(summary);
        appendSpecs(nested, spec.fields);
        parent.append(nested);
        continue;
      }

      const row = document.createElement("div");
      row.className = "control-row";
      if (spec.readOnly) row.classList.add("readonly");
      const name = document.createElement("span");
      name.textContent = spec.label;
      row.append(name);

      if (spec.action) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "action-control control-widget";
        button.textContent = spec.buttonLabel;
        button.addEventListener("click", () => runControlAction(spec.action));
        row.append(button);
      } else if (spec.boolean) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "bool-toggle control-widget";
        button.textContent = getSpecValue(spec)
          ? "◼"
          : "◻";
        button.addEventListener("click", () => {
          setSpecValue(spec, !getSpecValue(spec));
          refreshControls();
        });
        row.append(button);
        controlInputs.push({ kind: "boolean", spec, input: button });
      } else if (spec.color) {
        const input = document.createElement("input");
        input.type = "color";
        input.className = "color-control control-widget";
        input.value = colorHex(getSpecValue(spec));
        input.addEventListener("input", () => setColorSpec(spec, input.value));
        row.append(input);
        controlInputs.push({ kind: "color", spec, input });
      } else if (spec.text) {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "control-widget";
        input.readOnly = !!spec.readOnly;
        input.value = String(getSpecValue(spec) ?? "");
        if (!spec.readOnly) {
          input.addEventListener("change", () => {
            setSpecValue(spec, input.value);
          });
        }
        row.append(input);
        controlInputs.push({ kind: "text", spec, input });
      } else if (spec.choices) {
        const input = document.createElement("select");
        input.className = "control-widget";
        for (const choice of spec.choices) {
          const option = document.createElement("option");
          option.value = String(choice.value);
          option.textContent = choice.label;
          input.append(option);
        }
        input.value = String(getSpecValue(spec));
        input.addEventListener("change", () => {
          setSpecValue(spec, Number(input.value));
        });
        row.append(input);
        controlInputs.push({ kind: "choice", spec, input });
      } else if (spec.readOnly) {
        const input = document.createElement("input");
        input.type = "number";
        input.className = "control-widget";
        input.readOnly = true;
        input.value = String(getSpecValue(spec));
        row.append(input);
        controlInputs.push({ kind: "readonly", spec, input });
      } else {
        const widget = document.createElement("div");
        widget.className = "numeric-control control-widget";
        const value = Number(getSpecValue(spec));
        const extent = Math.max(Math.abs(value), 1);
        const record = {
          kind: "number",
          spec,
          min: Number.isFinite(spec.min) ? spec.min : value - extent,
          max: Number.isFinite(spec.max) ? spec.max : value + extent,
        };
        if (record.min === record.max) record.max = record.min + 1;

        const minInput = document.createElement("input");
        minInput.type = "number";
        minInput.step = "any";
        const slider = document.createElement("input");
        slider.type = "range";
        const maxInput = document.createElement("input");
        maxInput.type = "number";
        maxInput.step = "any";
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "precision-toggle";
        toggle.textContent = String.fromCharCode(9658);
        const valueInput = document.createElement("input");
        valueInput.type = "number";
        valueInput.step = String(spec.step);

        Object.assign(record, {
          minInput, slider, maxInput, toggle, valueInput,
        });
        minInput.addEventListener("change", () => {
          const next = Number(minInput.value);
          if (Number.isFinite(next)) record.min = Math.min(next, record.max);
          commitNumeric(record, getSpecValue(spec), false);
        });
        maxInput.addEventListener("change", () => {
          const next = Number(maxInput.value);
          if (Number.isFinite(next)) record.max = Math.max(next, record.min);
          commitNumeric(record, getSpecValue(spec), false);
        });
        slider.addEventListener("input", () => {
          commitNumeric(record, slider.value, false);
        });
        valueInput.addEventListener("change", () => {
          commitNumeric(record, valueInput.value, true);
        });
        toggle.addEventListener("click", (event) => {
          event.stopPropagation();
          if (activePrecisionControl === record) closePrecisionPanel();
          else openPrecisionPanel(record);
        });
        widget.addEventListener("pointerdown", () => {
          if (activePrecisionControl && activePrecisionControl !== record) {
            openPrecisionPanel(record);
          }
        });
        widget.append(minInput, slider, maxInput, toggle, valueInput);
        row.append(widget);
        controlInputs.push(record);
        syncNumericControl(record);
      }
      parent.append(row);
    }
  };

  for (const group of CONFIG_GROUPS) {
    const details = document.createElement("details");
    details.open = !!group.open;
    const summary = document.createElement("summary");
    summary.textContent = group.name;
    details.append(summary);
    appendSpecs(details, group.fields);
    controlFields.append(details);
  }
}

function refreshControls() {
  for (const record of controlInputs) {
    const { spec, input, kind } = record;
    if (kind === "boolean") {
      input.textContent = getSpecValue(spec)
        ? "◼"
        : "◻";
    } else if (kind === "color") {
      if (document.activeElement !== input) input.value = colorHex(getSpecValue(spec));
    } else if (kind === "number") {
      if (![record.minInput, record.maxInput, record.slider, record.valueInput]
        .includes(document.activeElement)) {
        syncNumericControl(record);
      }
    } else if (document.activeElement !== input) {
      input.value = String(getSpecValue(spec));
    }
  }
}

document.addEventListener("pointerdown", (event) => {
  if (!activePrecisionControl) return;
  if (precisionPanel.contains(event.target)) return;
  if (event.target.closest?.(".numeric-control")) return;
  closePrecisionPanel();
});

function panelGeometrySnapshot() {
  const rect = controlsPanel.getBoundingClientRect();
  const collapsed = controlsPanel.classList.contains("collapsed");
  const savedWidth = collapsed
    ? (parseFloat(controlsPanel.style.width) || rect.width)
    : rect.width;
  const savedHeight = collapsed
    ? (parseFloat(controlsPanel.style.height) || rect.height)
    : rect.height;
  return {
    x: rect.left / Math.max(window.innerWidth, 1),
    y: rect.top / Math.max(window.innerHeight, 1),
    width: savedWidth / Math.max(window.innerWidth, 1),
    height: savedHeight / Math.max(window.innerHeight, 1),
    collapsed,
  };
}

function applyPanelGeometry(layout) {
  if (!layout || typeof layout !== "object") return;
  const width = Math.min(Math.max(Number(layout.width) || 0.4, 0.2), 0.95);
  const height = Math.min(Math.max(Number(layout.height) || 0.7, 0.12), 0.95);
  const x = Math.min(Math.max(Number(layout.x) || 0, 0), 1 - width);
  const y = Math.min(Math.max(Number(layout.y) || 0, 0), 1 - height);
  controlsPanel.style.left = (x * window.innerWidth) + "px";
  controlsPanel.style.top = (y * window.innerHeight) + "px";
  controlsPanel.style.width = (width * window.innerWidth) + "px";
  controlsPanel.style.height = (height * window.innerHeight) + "px";
  controlsPanel.classList.toggle("collapsed", !!layout.collapsed);
  controlsToggle.textContent = String.fromCharCode(layout.collapsed ? 9658 : 9660);
}

controlsToggle.addEventListener("click", (event) => {
  event.stopPropagation();
  const willCollapse = !controlsPanel.classList.contains("collapsed");
  if (willCollapse) {
    const rect = controlsPanel.getBoundingClientRect();
    controlsPanel.style.width = rect.width + "px";
    controlsPanel.style.height = rect.height + "px";
  }
  const collapsed = controlsPanel.classList.toggle("collapsed");
  controlsToggle.textContent = String.fromCharCode(collapsed ? 9658 : 9660);
  closePrecisionPanel();
});

let panelDrag = null;
controlsTitle.addEventListener("pointerdown", (event) => {
  if (event.target === controlsToggle) return;
  event.stopPropagation();
  const rect = controlsPanel.getBoundingClientRect();
  panelDrag = {
    pointerId: event.pointerId,
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
  };
  controlsTitle.setPointerCapture(event.pointerId);
});
controlsTitle.addEventListener("pointermove", (event) => {
  if (!panelDrag || panelDrag.pointerId !== event.pointerId) return;
  const rect = controlsPanel.getBoundingClientRect();
  const maxLeft = Math.max(window.innerWidth - rect.width, 0);
  const maxTop = Math.max(window.innerHeight - rect.height, 0);
  controlsPanel.style.left =
    Math.min(Math.max(event.clientX - panelDrag.offsetX, 0), maxLeft) + "px";
  controlsPanel.style.top =
    Math.min(Math.max(event.clientY - panelDrag.offsetY, 0), maxTop) + "px";
});
controlsTitle.addEventListener("pointerup", (event) => {
  if (panelDrag?.pointerId === event.pointerId) panelDrag = null;
});

let panelResize = null;
controlsPanel.addEventListener("pointerdown", (event) => {
  if (controlsPanel.classList.contains("collapsed")) return;
  const rect = controlsPanel.getBoundingClientRect();
  const resizeRight = rect.right - event.clientX <= 8;
  const resizeBottom = rect.bottom - event.clientY <= 8;
  if (!resizeRight && !resizeBottom) return;
  panelResize = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    width: rect.width,
    height: rect.height,
    resizeRight,
    resizeBottom,
  };
  controlsPanel.setPointerCapture(event.pointerId);
  event.preventDefault();
});
controlsPanel.addEventListener("pointermove", (event) => {
  if (!panelResize || panelResize.pointerId !== event.pointerId) return;
  if (pane