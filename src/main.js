import { createGpuSceneGuides } from "./scene-guides.js?v=20261021-195";
import { createXYZOccupancyEncoder } from "./xyz-occupancy.js?v=20261021-195";
import {
  GAUSSIAN_ENCODING_DIM,
  XYZ_CAPTURE_DIM,
  XYZ_CAPTURE_RESOLUTIONS,
} from "./encoding.js?v=20261021-195";
import { createGpuProfiler } from "./gpu-profiler.js";
import { createGpuMemoryInspector } from "./gpu-memory-inspector.js?v=20261021-196";
import { createLocalityCurveVisualizer } from "./locality-curve-visualizer.js?v=20261023-1";
import { CONFIG, CONFIG_BYTES, createDefaultState, packConfig, getSdfThreshold } from "./config.js?v=20261021-200";
import { createVoxelSystem } from "./voxel.js?v=20261021-195";
import { createNavigationSystem } from "./navigation.js";
import { createGaussianSplatSystem } from "./splat.js?v=20261021-195";
import { createParticleSystem } from "./particles.js?v=20261027-208";
import { createBitmapDiagnostics } from "./bitmap-diagnostics.js?v=20261103-2";
import { createFluidSystem } from "./fluid.js?v=20261021-195";
import {
  normalizeFoxImport,
  mergeFoxEntries,
  selectFoxExportEntries,
  restoreFoxConfigNumber,
} from "./config-import.js?v=20261026-202";

const CONFIG_SCHEMA_VERSION = 48;
const FOX_BUILD_VERSION = 199;
const DEMO_DURATION_SECONDS = 24;
// UI exists before the module is fetched, including the large WGSL compilation.
const startupProgress = window.__foxStartup;
startupProgress?.update("Requesting WebGPU adapter…", 5);

const CAMERA_SPEED_GEARS = [0.00025, 0.0025, 0.025, 0.25, 2.5];
const CAMERA_SPEED_GEAR_LABELS = ["SLOWEST", "SLOWER", "MID", "FAST", "FASTEST"];
const CAMERA_SPEED_HUD_LABELS = ["slowest", "slow", "mid", "fast", "fastest"];
function cameraSpeedForGear(gear) {
  const index = Math.min(Math.max(Math.round(Number(gear) || 0), 0), CAMERA_SPEED_GEARS.length - 1);
  return CAMERA_SPEED_GEARS[index];
}
function nearestCameraSpeedGear(speed) {
  const value = Math.max(Number(speed) || CAMERA_SPEED_GEARS[2], 1e-8);
  let best = 0;
  let error = Infinity;
  for (let index = 0; index < CAMERA_SPEED_GEARS.length; index++) {
    const candidate = Math.abs(Math.log(value / CAMERA_SPEED_GEARS[index]));
    if (candidate < error) { error = candidate; best = index; }
  }
  return best;
}

const canvas = document.querySelector("#view");

const hud = document.querySelector("#hud");
const kernelHud = document.querySelector("#kernel-hud");
const splatLoadHud = document.querySelector("#splat-load-hud");
const splatLoadTitle = document.querySelector("#splat-load-title");
const splatLoadFill = document.querySelector("#splat-load-fill");
const splatLoadMeta = document.querySelector("#splat-load-meta");
let splatLoadHudHideTimer = null;
let splatLoadHudDismissed = false;
function formatLoadBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return "";
  if (value < 1024) return Math.round(value) + " B";
  if (value < 1024 ** 2) return (value / 1024).toFixed(1) + " KiB";
  if (value < 1024 ** 3) return (value / 1024 ** 2).toFixed(1) + " MiB";
  return (value / 1024 ** 3).toFixed(2) + " GiB";
}

function updateSplatLoadProgress(progress = {}) {
  if (!splatLoadHud) return;
  const phase = String(progress.phase ?? "loading");
  const loaded = Number(progress.loaded);
  // URL requests begin with "resolving"; local files begin with "read".
  // Schedule exactly one hide per load, never one per progress update.
  const beginsLoad = phase === "resolving" ||
    (phase === "read" && loaded === 0);
  if (beginsLoad) {
    if (splatLoadHudHideTimer !== null) {
      window.clearTimeout(splatLoadHudHideTimer);
    }
    splatLoadHudDismissed = false;
    splatLoadHud.hidden = false;
    splatLoadHudHideTimer = window.setTimeout(() => {
      splatLoadHud.hidden = true;
      splatLoadHudDismissed = true;
      splatLoadHudHideTimer = null;
    }, 3000);
  }
  // Do not redisplay for late streaming progress, success, or errors.
  if (splatLoadHudDismissed) return;

  const label = String(progress.label ?? "Gaussian splat");
  const total = Number(progress.total);
  const determinate =
    Number.isFinite(loaded) && loaded >= 0 &&
    Number.isFinite(total) && total > 0;

  splatLoadHud.hidden = false;
  splatLoadHud.classList.toggle("indeterminate", !determinate);

  if (phase === "complete") {
    splatLoadHud.classList.remove("indeterminate");
    splatLoadFill.style.width = "100%";
    splatLoadTitle.textContent = "GAUSSIAN / loaded";
    splatLoadMeta.textContent =
      (Number.isFinite(progress.count)
        ? Number(progress.count).toLocaleString() + " splats"
        : label);
    return;
  }

  if (phase === "error") {
    splatLoadHud.classList.remove("indeterminate");
    splatLoadFill.style.width = "100%";
    splatLoadTitle.textContent = "GAUSSIAN / load failed";
    splatLoadMeta.textContent = String(progress.message ?? label);
    return;
  }

  const phaseLabel = {
    resolving: "resolving",
    download: "downloading",
    read: "reading",
    extract: "extracting",
    parse: "parsing / uploading",
  }[phase] ?? "loading";
  splatLoadTitle.textContent = "LOADING GAUSSIAN SPLAT / " + phaseLabel;

  if (determinate) {
    const ratio = Math.min(Math.max(loaded / total, 0), 1);
    splatLoadFill.style.width = (ratio * 100).toFixed(1) + "%";
    splatLoadMeta.textContent =
      label + " · " + Math.round(ratio * 100) + "% · " +
      formatLoadBytes(loaded) + " / " + formatLoadBytes(total);
  } else {
    splatLoadFill.style.width = "";
    splatLoadMeta.textContent =
      label + (Number.isFinite(loaded) && loaded > 0
        ? " · " + formatLoadBytes(loaded)
        : "");
  }
}
const errorPanel = document.querySelector("#error");

function isIntentionalAbortError(error, message = "") {
  const name = error?.name ?? "";
  const text = String(
    error?.message ?? message ?? ""
  );
  return (
    name === "AbortError" ||
    /Superseded Gaussian load/i.test(text) ||
    /signal is aborted without reason/i.test(text)
  );
}

window.addEventListener("error", (event) => {
  if (isIntentionalAbortError(event.error, event.message)) {
    event.preventDefault();
    return;
  }
  errorPanel.style.display = "grid";
  errorPanel.textContent =
    event.error?.stack || event.message || "Unexpected application error";
});

window.addEventListener("unhandledrejection", (event) => {
  if (isIntentionalAbortError(event.reason)) {
    event.preventDefault();
  }
});
const controlFields = document.querySelector("#control-fields");
const saveConfigButton = document.querySelector("#save-config");
const loadConfigButton = document.querySelector("#load-config");
const undoConfigButton = document.querySelector("#undo-config");
const redoConfigButton = document.querySelector("#redo-config");
const presetModal = document.querySelector("#preset-modal");
const presetCloseButton = document.querySelector("#preset-close");
const presetList = document.querySelector("#preset-list");
const configStatus = document.querySelector("#config-status");
const configModeView = document.querySelector("#config-mode-view");
const controlScroll = document.querySelector("#control-scroll");
const configFooter = document.querySelector("#config-footer");
const cameraStatus = document.querySelector("#camera-status");
const cameraSpeedHud = document.querySelector("#camera-speed-hud");
const cameraSpeedGear = document.querySelector("#speed-gear");
const turboStatus = document.querySelector("#turbo-status");
const collisionHud = document.querySelector("#collision-hud");
const collisionToggleButton = document.querySelector("#collision-toggle");
const cameraResetButton = document.querySelector("#camera-reset");
const cameraVelocityValue = document.querySelector("#velocity-value");
const sculptHud = document.querySelector("#sculpt-hud");
const sculptToggleButton = document.querySelector("#sculpt-toggle");
const sculptMinusButton = document.querySelector("#sculpt-minus");
const sculptPlusButton = document.querySelector("#sculpt-plus");
const sculptRadiusValue = document.querySelector("#sculpt-radius");
const viewModeButtons = [...cameraStatus.querySelectorAll("[data-view-mode]")];
let cameraHudLayoutKey = "";
let cameraResetNoticeUntil = 0;
let cameraResetNoticeTimer = null;
const presetHeader = document.querySelector("#preset-header");
const demoPresetStatus = document.querySelector("#demo-preset-status");
const interactionCrosshair = document.querySelector("#interaction-crosshair");
const stopDemoButton = document.querySelector("#stop-demo");
const analysisTest = document.querySelector("#analysis-test");
const runAnalysisButton = document.querySelector("#run-analysis");
const analysisResults = document.querySelector("#analysis-results");
const systemsPanel = document.querySelector("#systems-panel");
const systemsFields = document.querySelector("#systems-fields");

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
controlsBody.append(configActions, controlScroll, configFooter);
document.body.append(cameraStatus, demoPresetStatus);
analysisPanel.querySelector("summary").textContent = "tests";
analysisPanel.classList.add("subgroup");
controlsPanel.append(controlsBody);
saveConfigButton.textContent = "SAVE";
loadConfigButton.textContent = "LOAD";
configStatus.textContent = "";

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

function guardNumberInputWheel(input, scrollTarget = null) {
  input.addEventListener("wheel", (event) => {
    // Chrome can increment a focused number input when the operator is merely
    // trying to scroll the FOX configuration panel. Physics controls are live,
    // so that accidental edit can destabilize the simulation immediately.
    event.preventDefault();
    input.blur();
    if (!scrollTarget) return;
    let delta = event.deltaY;
    if (event.deltaMode === 1) delta *= 16;
    else if (event.deltaMode === 2) delta *= scrollTarget.clientHeight;
    scrollTarget.scrollTop += delta;
  }, { passive: false });
}

guardNumberInputWheel(precisionMin);
guardNumberInputWheel(precisionMax);
const fail = (message) => {
  startupProgress?.fail();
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
const DEEP_REFINEMENT_STORAGE_BUFFERS = 10;
const deepRefinementSupported =
  adapter.limits.maxStorageBuffersPerShaderStage >=
  DEEP_REFINEMENT_STORAGE_BUFFERS;
const requiredLimits = {
  maxStorageBufferBindingSize:
    adapter.limits.maxStorageBufferBindingSize,
  maxBufferSize: adapter.limits.maxBufferSize,
};
if (deepRefinementSupported) {
  requiredLimits.maxStorageBuffersPerShaderStage =
    DEEP_REFINEMENT_STORAGE_BUFFERS;
}
const device = await adapter.requestDevice({
  requiredFeatures: optionalFeatures,
  requiredLimits,
});
startupProgress?.update("Fetching shader sources…", 12);
device.lost.then((info) => fail("WebGPU device lost: " + (info.message || info.reason)));
let firstGpuError = null;
function reportGpuError(stage, error) {
  const message = error?.message || String(error || "unknown WebGPU error");
  const cascading = /invalid commandbuffer|queue.*submit|previous error/i.test(message);
  const previousCascade = firstGpuError &&
    /invalid commandbuffer|queue.*submit|previous error/i.test(firstGpuError.message);
  // Preserve the *earliest causal* error instead of overwriting it with the
  // inevitable Queue.Submit invalid-command-buffer cascade.
  if (!firstGpuError || (previousCascade && !cascading)) {
    firstGpuError = { stage, message };
    errorPanel.style.display = "grid";
    errorPanel.textContent = "WebGPU first validation error (" + stage + "): " + message;
  }
  console.error("Fox WebGPU error [" + stage + "]:", message);
}
device.addEventListener("uncapturederror", (event) => {
  reportGpuError("uncaptured GPU error", event.error);
});

function xyzSourceBytes(dimension) {
  return (dimension ** 3 + 1 + 4096) * 4;
}
const xyzCaptureResolutionChoices = XYZ_CAPTURE_RESOLUTIONS
  .filter((dimension) => {
    const bytes = xyzSourceBytes(dimension);
    return (
      bytes <= device.limits.maxStorageBufferBindingSize &&
      bytes <= device.limits.maxBufferSize
    );
  })
  .map((dimension) => ({
    value: dimension,
    label:
      dimension + "^3 - " +
      Math.round(xyzSourceBytes(dimension) / (1024 * 1024)) +
      " MiB source",
  }));
if (!xyzCaptureResolutionChoices.some(
  (choice) => choice.value === XYZ_CAPTURE_DIM
)) {
  fail(
    "Camera TSDF source " + XYZ_CAPTURE_DIM + "^3 requires " +
    Math.round(xyzSourceBytes(XYZ_CAPTURE_DIM) / (1024 * 1024)) +
    " MiB storage binding; this adapter supports " +
    Math.round(device.limits.maxStorageBufferBindingSize / (1024 * 1024)) +
    " MiB."
  );
}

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
  bitmapDiagnosticsWGSL,
  fluidSimWGSL,
  fluidRenderWGSL,
  refineSelectWGSL,
  refineSelectSubgroupWGSL,
] = await Promise.all([
  fetch("./src/shaders/field.wgsl?v=20261021-198", { cache: "no-store" }).then((r) => {
    if (!r.ok) throw new Error("field.wgsl: " + r.status);
    return r.text().then(code => code
      .replace("const SPLAT_VOXEL_DIM: u32 = 128u;",
        `const SPLAT_VOXEL_DIM: u32 = ${GAUSSIAN_ENCODING_DIM}u;`)
      .replace("const XYZ_VOXEL_DIM: u32 = 128u;",
        `const XYZ_VOXEL_DIM: u32 = ${XYZ_CAPTURE_DIM}u;`)
    );
  }),
  fetch("./src/shaders/present.wgsl?v=20261021-195").then((r) => {
    if (!r.ok) throw new Error("present.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/particles.wgsl?v=20261021-195", { cache: "no-store" }).then((r) => {
    if (!r.ok) throw new Error("particles.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/bitmap-diagnostics.wgsl?v=20261103-2", { cache: "no-store" }).then((r) => {
    if (!r.ok) throw new Error("bitmap-diagnostics.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/fluid-sim.wgsl?v=20261021-195", { cache: "no-store" }).then((r) => {
    if (!r.ok) throw new Error("fluid-sim.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/fluid-render.wgsl?v=20261021-195", { cache: "no-store" }).then((r) => {
    if (!r.ok) throw new Error("fluid-render.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/refine-select.wgsl?v=20261021-195").then((r) => {
    if (!r.ok) throw new Error("refine-select.wgsl: " + r.status);
    return r.text();
  }),
  fetch("./src/shaders/refine-select-subgroups.wgsl?v=20261021-195").then((r) => {
    if (!r.ok) throw new Error(
      "refine-select-subgroups.wgsl: " + r.status
    );
    return r.text();
  }),
]);

startupProgress?.update("Shader sources ready", 20);
let compiledStartupShaders = 0;
const shaderModule = async (label, code) => {
  startupProgress?.update("Compiling " + label + "…", 20 + compiledStartupShaders * 7);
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
  compiledStartupShaders++;
  startupProgress?.update(label + " ready", 20 + compiledStartupShaders * 7);
  return module;
};

const optionalShaderModule = async (label, code) => {
  startupProgress?.update("Compiling " + label + "…", 20 + compiledStartupShaders * 7);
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
  compiledStartupShaders++;
  startupProgress?.update(label + " ready", 20 + compiledStartupShaders * 7);
  return module;
};

const fieldModule = await shaderModule("Fox Field", fieldWGSL);
const presentModule = await shaderModule("Fox Present", presentWGSL);
const particleRenderModule = await shaderModule(
  "Fox Particles / Render", particleRenderWGSL
);
const bitmapDiagnosticsModule = await shaderModule(
  "Fox Bitmap Diagnostics", bitmapDiagnosticsWGSL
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

startupProgress?.update("Building GPU pipelines…", 69);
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
  navigationSystem.stateBuffer,
  { onLoadProgress: updateSplatLoadProgress }
);
let xyzStartupError = "";
const xyzOccupancy = await createXYZOccupancyEncoder(
  device,
  XYZ_CAPTURE_DIM,
  splatSystem.voxelBuffer,
  GAUSSIAN_ENCODING_DIM
).catch(error => {
  xyzStartupError = error.message;
  console.warn("Fox XYZ capture unavailable (SDF encoder unaffected)", error);
  return {
    request() {}, clear() { return false; }, encode() { return false; },
    encodeMerge() { return false; },
    async poll() { return null; }, setPositionView() {},
    get pending() { return false; },
    get hasPositionView() { return false; },
  };
});
startupProgress?.update("Building voxel pipelines…", 76);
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
    sourceDimension: XYZ_CAPTURE_DIM,
    xyzSurfaceBuffer: xyzOccupancy.xyzSurfaceBuffer,
    xyzDimension: XYZ_CAPTURE_DIM,
    deepRefinementSupported,
  }
);
navigationSystem.setVoxelResources(voxelSystem.particleCollisionResources);
startupProgress?.update("Preparing fluid simulation…", 85);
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

startupProgress?.update("Preparing particle systems…", 90);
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
const bitmapDiagnostics = createBitmapDiagnostics(
  device,
  bitmapDiagnosticsModule,
  {
    particleStateBuffer: particleSystem.stateBuffer,
    particleNeighborBuffer: particleSystem.neighborBuffer,
    maxParticleCount: particleSystem.maxCount,
  },
  "rgba8unorm"
);

startupProgress?.update("Setting up controls and renderer…", 95);
const localityCurveVisualizer = createLocalityCurveVisualizer(
  device,
  fieldModule,
  particleSystem.configBuffer,
  configBuffer,
  navigationSystem.stateBuffer,
  particleSystem.stateBuffer,
  particleSystem.localityOrderBuffer,
  particleSystem.localityKeyBuffer
);

// GPU Memory Inspector: explicit readback-capable resources, independent of V2.
const gpuMemoryInspector = createGpuMemoryInspector(device);
gpuMemoryInspector.registerBuffer("particle-state", particleSystem.stateBuffer, {
  name:"Particles / Position + Velocity", record:32, semantic:"particles", writer:"particle simulation"
});
gpuMemoryInspector.registerBuffer("particle-neighbors", particleSystem.neighborBuffer, {
  name:"Particles / 24 Neighbors", record:96, semantic:"neighbors", writer:"neighbor rebuild / relaxation"
});
gpuMemoryInspector.registerBuffer("particle-agents", particleSystem.agentStateBuffer, {
  name:"Particles / Agent RGB", record:16, semantic:"agents", writer:"agent communication"
});
const inspectVoxel = voxelSystem.particleCollisionResources;
for (const [id, key, name, record, writer] of [
  ["voxel-pages","pageTableBuffer","Voxel / Virtual Page Table",4,"voxel encode"],
  ["voxel-distance","brickDistanceBuffer","Voxel / Base Distance Bricks",4,"voxel encode"],
  ["voxel-refined","refinedDistanceBuffer","Voxel / Adaptive L1 Distance Bricks",4,"refinement"],
  ["voxel-deep","grandchildDistanceBuffer","Voxel / Adaptive L2-L5 Distance Bricks",4,"deep refinement"],
  ["voxel-nodes","refinedNodeBuffer","Voxel / Recursive Refinement Nodes",16,"refinement"],
]) {
  if (inspectVoxel[key]) gpuMemoryInspector.registerBuffer(id, inspectVoxel[key], {
    name, record, writer
  });
}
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
      dimension ** 3 * 108 / (1024 * 1024)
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
    { binding: 6, resource: { buffer: voxelSystem.particleCollisionResources.voxelConfigBuffer } },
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

const sceneGuides = createGpuSceneGuides(
  device, configBuffer, navigationSystem.stateBuffer
);

// GPU execution is data-driven from the beginning. New Fox systems append
// descriptors here instead of adding bespoke top-level renderer control flow.
let voxelEncodedThisFrame = false;
let encodingRequested = false;
let splatVoxelizedThisFrame = false;
let xyzMerged = false;
let xyzMergePending = false;
let xyzDiscardCapture = false;
let sceneXYZClearPending = false;
let xyzPublishedBrickCount = -1;

const systems = [
  {
    name: "navigation",
    kind: "custom",
    encode: (encoder) => navigationSystem.encode(encoder),
  },
  {
    // The conventional dense source is now analytic-only. This pass remains
    // solely to clear its staging buffer before analytic rasterization.
    name: "source-grid-conventional-clear",
    kind: "custom",
    enabled: () =>
      encodingRequested &&
      splatSystem.voxelDirty,
    encode: (encoder) => {
      if (splatSystem.encodeVoxelize(encoder)) {
        splatVoxelizedThisFrame = true;
      }
    },
  },
  {
    name: "source-grid-field",
    kind: "custom",
    enabled: () =>
      encodingRequested &&
      cpuInput.fieldVoxelizeEnabled,
    encode: (encoder) => voxelSystem.encodeFieldSourceGrid(encoder),
  },
  {
    name: "voxelize",
    kind: "custom",
    enabled: () =>
      encodingRequested &&
      encodingSourceSelected() &&
      voxelSystem.rebuildRequested &&
      !xyzMergePending && !sceneXYZClearPending,
    encode: (encoder) => {
      if (voxelSystem.encodeRebuild(encoder)) {
        voxelEncodedThisFrame = true;
        encodingRequested = false;
        if (xyzMerged) {
          xyzPublishedBrickCount = -1;
          cpuInput.xyzVoxelInputStatus = voxelSystem.lastBuildSource;
        }
        if (xyzMerged && cpuInput.xyzBrickStatus === "building") {
          cpuInput.xyzStatus = "Encoded; checking residency";
          refreshControls();
        }
        fluidSystem.invalidateObstacles();
      }
    },
  },
  {
    name: "fluid-sim",
    kind: "custom",
    enabled: () =>
      !simulationFrozen &&
      (cpuInput.fluidSimEnabled || cpuInput.fluidRenderEnabled),
    encode: (encoder) => fluidSystem.encodeSimulation(encoder),
  },
  {
    name: "particles-sim",
    kind: "custom",
    enabled: () =>
      !simulationFrozen &&
      (cpuInput.particleSimEnabled || cpuInput.particleRenderEnabled),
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
    name: "scene-guides",
    kind: "custom",
    enabled: () => cpuInput.sceneCubeEnabled || cpuInput.sceneGridEnabled ||
      cpuInput.particleEmitterShowBounds || cpuInput.particleCollectorShowBounds,
    encode: (encoder) => sceneGuides.encode(encoder, fieldView, cpuInput),
  },
  {
    name: "splat-render",
    kind: "custom",
    enabled: () => cpuInput.splatEnabled && splatSystem.count > 0,
    encode: (encoder) => splatSystem.encodeRender(encoder, fieldView),
  },
  {
    name: "splat-particle-surface",
    kind: "custom",
    enabled: () =>
      cpuInput.splatEnabled &&
      splatSystem.count > 0 &&
      cpuInput.particleRenderEnabled &&
      (cpuInput.particleSplatsEnabled || cpuInput.particleEdgesEnabled),
    encode: (encoder) => splatSystem.encodeParticleSurface(encoder),
  },
  {
    name: "particles-render",
    kind: "custom",
    enabled: () =>
      cpuInput.particleRenderEnabled &&
      (cpuInput.particleSplatsEnabled || cpuInput.particleEdgesEnabled),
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
    name: "bitmap-diagnostics",
    kind: "custom",
    enabled: () =>
      cpuInput.bitmapFontmapEnabled ||
      cpuInput.bitmapParticleNeighborhoodEnabled,
    encode: (encoder) => bitmapDiagnostics.encode(encoder, fieldView),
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
    name: "locality-curve-debug",
    kind: "custom",
    enabled: () => localityCurveVisualizer.visible,
    encode: (encoder) => localityCurveVisualizer.encode(encoder, fieldView, {
      selectedMode: particleSystem.localityMode,
      varyFrame: particleSystem.localityVaryFrame,
      q18PhaseShift: particleSystem.q18PhaseShiftEnabled,
      frame: particleSystem.localityRotationIndex,
      count: particleSystem.count,
    }),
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
  collisionDistanceFieldEnabled: false,
  collisionVoxelsEnabled: false,
  cameraSpeed: CAMERA_SPEED_GEARS[2],
  cameraSpeedGear: 2,
  cameraTurboMultiplier: 4,
  motionAcceleration: 8.0,
  motionDeceleration: 10.0,
  shadowsEnabled: true,
  ambientOcclusionEnabled: true,
  hazeEnabled: true,
  marchEffortTintEnabled: true,
  pbrShadingEnabled: true,
  lightEnabled: true,
  diffuseEnabled: true,
  curvatureEnabled: false,
  skyEnabled: true,
  starsEnabled: true,
  lightFlareEnabled: true,
  diagnosticDepthEnabled: false,
  diagnosticPositionEnabled: false,
  diagnosticNormalEnabled: false,
  diagnosticComputeEnabled: false,
  diagnosticReverseEnabled: false,
  bitmapFontmapEnabled: false,
  bitmapParticleNeighborhoodEnabled: false,
  bitmapDrawDistance: 0.01,
  telemetryUiEnabled: true,
  cameraStatusEnabled: false,
  cameraSpeedHudEnabled: false,
  cameraCollisionHudEnabled: false,
  presetsPanelEnabled: false,
  systemsPanelEnabled: false,
  expertModeEnabled: false,
  presetsPanelPosition: [430, 90],
  sceneCubeEnabled: false,
  sceneCubeColor: [0.65, 0.8, 1],
  sceneGridEnabled: false,
  sceneGridColor: [0.6, 0.65, 0.7],
  sceneGridResolution: 16,
  sceneGridFade: 0.5,
  cameraOrbitEnabled: false,
  cameraLockedEnabled: true,
  demoModeEnabled: false,
  demoModeOnReload: false,
  demoDurationSeconds: DEMO_DURATION_SECONDS,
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
  voxelRefinementEnabled: true,
  voxelRefinementThreshold: 0.15,
  voxelRefinementBudget: 32768,
  voxelGrandchildBudget: 8192,
  voxelMinimumSurfaceDepth: 2,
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
  fieldCullOutsideRenderVolume: false,
  fieldVoxelizeEnabled: false,
  splatEnabled: false,
  splatVoxelizeEnabled: false,
  splatDownloadOnLoad: true,
  splatSplitCompare: false,
  // Legacy occupancy/readback threshold remains separate from the new
  // per-Gaussian surface cutoff. Old saved values as low as 0.01 must not
  // suddenly become "surface" thresholds after the v139 semantic change.
  xyzCoverageThreshold: 0.01,
  xyzSurfaceAlphaThreshold: 0.18,
  xyzTsdfTruncationCells: 3,
  xyzAccumulateEnabled: true,
  xyzCaptureResolution: XYZ_CAPTURE_DIM,
  xyzStatus: xyzStartupError ? "XYZ unavailable: " + xyzStartupError : "Ready: capture current view",
  xyzCapturedCount: "0",
  xyzCoveredCount: "0",
  xyzBrickStatus: "not encoded",
  xyzAllocatedPages: "not measured",
  xyzAllocationAudit: "not measured",
  xyzKernelAudit: "not measured",
  xyzSourcePages: "not scanned",
  xyzCompositePages: "not scanned",
  xyzPageBounds: "not scanned",
  xyzVoxelInputStatus: "not encoded",
  splatDepthOcclusionEnabled: true,
  splatCullToEncodingEnabled: true,
  splatSourceUrl: "https://lumalabs.ai/capture/73a71b51-0851-4a8f-90e4-6bf619a942c7",
  splatOpacity: 1,
  splatRenderScale: 0.6,
  splatSortHz: 120,
  splatNearFadeDistance: 0.05,
  splatVoxelIsoAlpha: 0.2,
  splatEncodingResolution: XYZ_CAPTURE_DIM,
  splatTranslation: [0, 0, 0],
  splatRotation: [0, 0, 0],
  splatScale: 0.1,
  splatFlipY: false,
  splatStatus: "drop .ply/.splat, Load File..., or enter a URL",
  particleSimEnabled: false,
  particlePhysicsIntegrationEnabled: true,
  particleNeighborhoodRebuildEnabled: true,
  particleSimulationSpeed: 1,
  particlePhysicsPasses: 1,
  particleCommunicationPasses: 1,
  particleLightingPasses: 1,
  particleInitializationMode: 0,
  particleInitializationSettleFrames: 8,
  particleInitializationLightingWarmupFrames: 8,
  particleRenderEnabled: false,
  particleSplatsEnabled: true,
  particleEdgesEnabled: false,
  particleRenderEdgeCount: 16,
  particleEdgeOpacity: 0.22,
  particleEdgeMaxLength: 0.25,
  particleShadowsEnabled: false,
  particleVisualSmoothing: 0,
  particleColorSmoothing: 0,
  particleHaze: 1,
  particleFluidInfluence: 1,
  particleFluidVisual: 1,
  particleEmitterShowBounds: false,
  particleCollectorShowBounds: false,
  particleEmit: false,
  particleCollect: false,
  particleEmitterRate: 1500,
  particleEmitterVelocity: [0,0,-0.3],
  particleEmitterNoise: [0,0,0],
  particleEmitterShape: 0,
  particleEmitterPosition: [0,0,0],
  particleEmitterRotation: [0,0,0],
  particleEmitterScale: [0.5,0.5,0.5],
  particleEmitterMousePosition: [0,0,0],
  particleEmitterMouseRotation: [0,0,0],
  particleEmitterMouseScale: [1,1,1],
  particleCollectorMethod: 0,
  particleCollectorThreshold: 0.1,
  particleCollectorShape: 0,
  particleCollectorPosition: [0,0,0],
  particleCollectorRotation: [0,0,0],
  particleCollectorScale: [0.5,0.5,0.5],
  particleImplicitCollision: true,
  particleVoxelCollision: false,
  particleCount: 262144,
  particleRadius: 0.002,
  particleNeighborRadius: 0.015,
  particleNeighborCount: 16,
  particleLocalityMode: 1,
  particleLocalityVaryFrame: true,
  particleQ18PhaseShiftEnabled: false,
  particleLocalitySortEnabled: true,
  particleLocalKnnEnabled: true,
  particleNeighborPersistenceEnabled: true,
  particleNeighborRelaxEnabled: true,
  particleNeighborRelaxPasses: 2,
  particleGravity: 0,
  particleDamping: 0.05,
  particleRestitution: 0.5,
  particleWallRestitution: 1.0,
  particleSurfaceAttraction: 0,
  particleGraphCompression: 0,
  particleGraphTension: 0,
  particleGraphNormalDamping: 0,
  particleBondLength: 0.006,
  particleGraphCrystal: 0,
  particleGraphBondStrength: 0,
  particleGraphCrystalSpacing: 0,
  particleGraphHierarchyStrength: 0,
  particleValenceMode: 0,
  particleValenceInterpolant: 0.85,
  particleValenceWeight: 2,
  particleValenceWidth: 0.00105,
  particleValenceStiffness: 0,
  particleValenceCutoff: 0.015,
  particleValenceInertia: 0.001,
  particleValenceSpinDamping: 0,
  particleValenceCooperativeStrength: 4,
  particleValenceCooperativeExponent: 3,
  particleValenceBondGrowth: 12,
  particleValenceBondDecay: 2,
  particleValenceLegacyGeometry: false,
  particleValenceTorsionRatio: 1,
  particleValenceGrainWidth: 0.35,
  particleValenceGrainSpinDamping: 4,
  particleValenceGrainInfluence: 1,
  particleCommunicationEnabled: true,
  particleAgentRate: 0,
  particleAgentSelfWeight: 0.5,
  particleAgentSource: 0,
  particleAgentLoss: 0,
  particleAgentInjectionEnabled: false,
  particleAgentInjectionColor: [1, 0, 0],
  particleAgentInjectionAmount: 1,
  particleAgentInjectionRadius: 0.05,
  particleLightingEnabled: false,
  particleLightIntensity: 1,
  particleLightTransport: 5,
  particleLightAbsorption: 1,
  particleLightBoundaryGain: 2,
  particleLightSmoothing: 0.35,
  particleRoughness: 0.55,
  particleRefractiveIndex: 1.45,
  particleAmbientLight: 0.08,
  particleMouseInjectionEnabled: false,
  particleMouseCapsuleRadius: 0.05,
  particleMouseCapsuleRestitution: 1.0,
  particleMouseCapsuleVelocity: 2.0,
  particleRenderMode: 0,
  particleColor: [1, 1, 1, 0.95],
  particleVelocityOpacity: 0.95,
  particleVelocityGain: 1,
  particleVelocityMinimum: 0,
  particleVelocityMaximum: 1,
  particleVelocityReverse: false,
  particleDirectionOpacity: 0.95,
  particleDirectionGain: 1,
  particleDeltaOpacity: 0.95,
  particleDeltaGain: 1,
  particleDeltaMinimum: 0,
  particleDeltaMaximum: 1,
  particleDeltaReverse: false,
  particleDensityOpacity: 0.95,
  particleDensityGain: 1,
  particleDensityPower: 1,
  particleDensityMinimum: 0,
  particleDensityMaximum: 1,
  particleDensityReverse: false,
  particleBondOrderPalette: 0,
  particleBondOrderMinimum: 0,
  particleBondOrderMaximum: 1,
  particleBondOrderGain: 1,
  particleBondOrderReverse: false,
  particleGrainOrderPalette: 0,
  particleGrainOrderMinimum: 0,
  particleGrainOrderMaximum: 1,
  particleGrainOrderGain: 1,
  particleGrainOrderReverse: false,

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
  fluidMultigridEnabled: false,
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
  fluidDyeEnabled: true,
  fluidPressureEnabled: true,
  fluidUvEnabled: true,
  fluidVelocityEnabled: true,
  fluidVorticityEnabled: true,
  fluidDensityGain: 1,
  fluidPressureOpacity: 1,
  fluidPressureGain: 1,
  fluidUvOpacity: 1,
  fluidUvGain: 1,
  fluidVelocityOpacity: 1,
  fluidVelocityGain: 1,
  fluidVelocityReverse: false,
  fluidVorticityOpacity: 1,
  fluidVorticityGain: 1,
  fluidVorticityReverse: false,
  fluidVorticityMinimum: 0,
  fluidVorticityMaximum: 1,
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
const EFFECT_LIGHT = 32;
const EFFECT_DIFFUSE = 64;
const EFFECT_CURVATURE = 128;
const EFFECT_SKY = 256;
const EFFECT_LIGHT_FLARE = 512;
const EFFECT_STARS = 32768;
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
const CONFIG_LIBRARY_STORAGE_KEY = "fox.configuration.library";
const CONFIG_LIBRARY_VERSION = 1;

const field = (label, key, index = null, options = {}) => ({
  label, key, index,
  min: options.min ?? -Infinity,
  max: options.max ?? Infinity,
  step: options.step ?? "any",
  integer: options.integer ?? false,
  readOnly: options.readOnly ?? false,
  cpuOnly: options.cpuOnly ?? false,
  boolean: options.boolean ?? false,
  onLabel: options.onLabel ?? "on",
  offLabel: options.offLabel ?? "off",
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
      field("orbit view", "cameraOrbitEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      field("view locked", "cameraLockedEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      actionField("reset view", "resetCamera", "Reset to origin"),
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
      field("speed", "cameraSpeedGear", null, {
        cpuOnly: true, integer: true, choices: [
          { value: 0, label: "SLOWEST" },
          { value: 1, label: "SLOWER" },
          { value: 2, label: "MID" },
          { value: 3, label: "FAST" },
          { value: 4, label: "FASTEST" },
        ],
      }),
      field("turbo multiplier", "cameraTurboMultiplier", null, {
        cpuOnly: true, min: 1, max: 20, step: 0.1,
      }),
    ],
  },
  {
    name: "collision",
    fields: [
      field("distance field", "collisionDistanceFieldEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      field("voxels", "collisionVoxelsEnabled", null, {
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
        field("depth occlusion", "fluidDepthOcclusionEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("dye", "fluidDyeEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("pressure", "fluidPressureEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("uv", "fluidUvEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("velocity", "fluidVelocityEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("vorticity", "fluidVorticityEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("base color", "fluidColorLow", null, {
          cpuOnly: true, color: true, alpha: true,
        }),
        subgroup("dye", [
          field("density", "fluidDensityGain", null, {
            cpuOnly: true, min: 0, max: 16, step: 0.01,
          }),
          field("color", "fluidColorDye", null, {
            cpuOnly: true, color: true,
          }),
        ]),
        subgroup("pressure", [
          field("opacity", "fluidPressureOpacity", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          field("gain", "fluidPressureGain", null, {
            cpuOnly: true, min: 0, max: 32, step: 0.01,
          }),
          field("color positive", "fluidColorPressurePositive", null, {
            cpuOnly: true, color: true,
          }),
          field("color negative", "fluidColorPressureNegative", null, {
            cpuOnly: true, color: true,
          }),
        ]),
        subgroup("uv", [
          field("opacity", "fluidUvOpacity", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          field("gain", "fluidUvGain", null, {
            cpuOnly: true, min: 0, max: 32, step: 0.01,
          }),
          field("acoustic u", "fluidColorAcousticU", null, {
            cpuOnly: true, color: true,
          }),
          field("acoustic v", "fluidColorAcousticV", null, {
            cpuOnly: true, color: true,
          }),
        ]),
        subgroup("velocity", [
          field("opacity", "fluidVelocityOpacity", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          field("gain", "fluidVelocityGain", null, {
            cpuOnly: true, min: 0, max: 32, step: 0.01,
          }),
          field("reverse", "fluidVelocityReverse", null, {
            cpuOnly: true, boolean: true,
          }),
          field("base color", "fluidColorSpeed", null, {
            cpuOnly: true, color: true,
          }),
        ]),
        subgroup("vorticity", [
          field("opacity", "fluidVorticityOpacity", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          subgroup("gradient", [
            field("gain", "fluidVorticityGain", null, {
              cpuOnly: true, min: 0, max: 32, step: 0.01,
            }),
            field("reverse", "fluidVorticityReverse", null, {
              cpuOnly: true, boolean: true,
            }),
            field("minimum", "fluidVorticityMinimum", null, {
              cpuOnly: true, min: 0, max: 1, step: 0.001,
            }),
            field("maximum", "fluidVorticityMaximum", null, {
              cpuOnly: true, min: 0, max: 1, step: 0.001,
            }),
          ]),
        ]),
      ]),
      subgroup("particles", [
        field("splats", "particleSplatsEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("neighbor edges", "particleEdgesEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("render edge count", "particleRenderEdgeCount", null, {
          cpuOnly: true, min: 1, max: 24, step: 1, integer: true,
        }),
        field("edge opacity", "particleEdgeOpacity", null, {
          cpuOnly: true, min: 0, max: 1, step: 0.01,
        }),
        field("max edge length", "particleEdgeMaxLength", null, {
          cpuOnly: true, min: 0.0001, max: 0.25, step: 0.001,
        }),
        field("receive shadows", "particleShadowsEnabled", null, { cpuOnly: true, boolean: true }),
        field("motion smoothing", "particleVisualSmoothing", null, {
          cpuOnly: true, min: 0, max: 1, step: 0.01,
        }),
        field("color smoothing", "particleColorSmoothing", null, {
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
        field("split gaussian", "splatSplitCompare", null, {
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
        field("light", "lightEnabled", null, {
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
        field("ambient and occlusion", "ambientOcclusionEnabled", null, {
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
        field("stars", "starsEnabled", null, {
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
        subgroup("rotation animation", [
          field("x", "lightRotationVelocity", 0, { step: 0.01 }),
          field("y", "lightRotationVelocity", 1, { step: 0.01 }),
          field("z", "lightRotationVelocity", 2, { step: 0.01 }),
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
        field("tint steps", "field", 0, {
          min: 1, max: 1024, step: 1, integer: true,
        }),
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
          field("gain", "diagnostic", 0, {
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
      field("gaussian TSDF", "splatVoxelizeEnabled", null, {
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
        field("threshold", "fractalBRotationB", 3, {
          min: -10, max: 10, step: 0.001,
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
        field("source url", "splatSourceUrl", null, {
          cpuOnly: true, text: true,
        }),
        field("download on load", "splatDownloadOnLoad", null, {
          cpuOnly: true, boolean: true,
        }),
        actionField("remote source", "loadSplatUrl", "Load URL"),
        actionField("local source", "loadSplatFile", "Load File..."),
        field("cull outside encoding area", "splatCullToEncodingEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("voxel iso alpha", "splatVoxelIsoAlpha", null, {
          cpuOnly: true, min: 0.01, max: 0.95, step: 0.01,
        }),
        field("scale", "splatScale", null, {
          cpuOnly: true, min: 0.0001, max: 100, step: 0.001,
        }),
        field("flip y axis", "splatFlipY", null, {
          cpuOnly: true, boolean: true,
        }),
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
        subgroup("updates", [
          field("physics integration", "particlePhysicsIntegrationEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("neighborhood rebuild", "particleNeighborhoodRebuildEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("simulation speed", "particleSimulationSpeed", null, {
            cpuOnly: true, min: 0.1, max: 16, step: 0.1,
          }),
          field("physics passes", "particlePhysicsPasses", null, {
            cpuOnly: true, min: 1, max: 16, step: 1, integer: true,
          }),
          field("communication hops", "particleCommunicationPasses", null, {
            cpuOnly: true, min: 1, max: 16, step: 1, integer: true,
          }),
          field("lighting passes", "particleLightingPasses", null, {
            cpuOnly: true, min: 1, max: 16, step: 1, integer: true,
          }),
        ]),
        actionField("state", "resetParticles", "Reset"),
        field("initialization", "particleInitializationMode", null, {
          cpuOnly: true,
          integer: true,
          choices: [
            { value: 0, label: "random (full volume)" },
            { value: 1, label: "sphere (hull)" },
          ],
        }),
        field("neighborhood settle frames", "particleInitializationSettleFrames", null, {
          cpuOnly: true, min: 0, max: 120, step: 1, integer: true,
        }),
        field("lighting warmup frames", "particleInitializationLightingWarmupFrames", null, {
          cpuOnly: true, min: 0, max: 120, step: 1, integer: true,
        }),
        field("count", "particleCount", null, {
          cpuOnly: true, min: 1024, max: 262144, step: 1024, integer: true,
        }),
        field("radius", "particleRadius", null, {
          cpuOnly: true, min: 0.00001, max: 0.1, step: 0.0001,
        }),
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
            subgroup("mouse", [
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
          ]),
          subgroup("communication", [
            field("active", "particleCommunicationEnabled", null, {
              cpuOnly: true, boolean: true,
            }),
            field("rate", "particleAgentRate", null, {
              cpuOnly: true, min: 0, max: 20, step: 0.01,
            }),
            field("self weight", "particleAgentSelfWeight", null, {
              cpuOnly: true, min: 0, max: 1, step: 0.01,
            }),
            field("source", "particleAgentSource", null, {
              cpuOnly: true, min: 0, max: 10, step: 0.01,
            }),
            field("loss", "particleAgentLoss", null, {
              cpuOnly: true, min: 0, max: 10, step: 0.01,
            }),
            subgroup("mouse", [
          field("active", "particleAgentInjectionEnabled", null, {
            cpuOnly: true, boolean: true,
          }),
          field("color", "particleAgentInjectionColor", null, {
            cpuOnly: true, color: true,
          }),
          field("identity amount", "particleAgentInjectionAmount", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          field("radius", "particleAgentInjectionRadius", null, {
            cpuOnly: true, min: 0.001, max: 1, step: 0.001,
          }),
        ]),
          ]),
          subgroup("volumetric lighting", [
            field("enable", "particleLightingEnabled", null, {
              cpuOnly: true, boolean: true,
            }),
            field("intensity", "particleLightIntensity", null, {
              cpuOnly: true, min: 0, max: 10, step: 0.01,
            }),
            field("ambient light", "particleAmbientLight", null, {
              cpuOnly: true, min: 0, max: 1, step: 0.01,
            }),
            field("roughness", "particleRoughness", null, {
              cpuOnly: true, min: 0.045, max: 1, step: 0.005,
            }),
            field("refractive index", "particleRefractiveIndex", null, {
              cpuOnly: true, min: 1, max: 3, step: 0.005,
            }),
            field("transport", "particleLightTransport", null, {
              cpuOnly: true, min: 0, max: 20, step: 0.01,
            }),
            field("absorption", "particleLightAbsorption", null, {
              cpuOnly: true, min: 0, max: 20, step: 0.01,
            }),
            field("boundary gain", "particleLightBoundaryGain", null, {
              cpuOnly: true, min: 0, max: 10, step: 0.01,
            }),
            field("light smoothing", "particleLightSmoothing", null, {
              cpuOnly: true, min: 0, max: 1, step: 0.01,
            }),
          ]),
          subgroup("graph material", [
            field("compression", "particleGraphCompression", null, {
              cpuOnly: true, min: 0, max: 16384, step: 1,
            }),
            field("tension", "particleGraphTension", null, {
              cpuOnly: true, min: 0, max: 20, step: 0.01,
            }),
            field("normal damping", "particleGraphNormalDamping", null, {
              cpuOnly: true, min: 0, max: 20, step: 0.01,
            }),
            field("bond length", "particleBondLength", null, {
              cpuOnly: true, min: 0.0001, max: 0.25, step: 0.0005,
            }),
            field("crystal", "particleGraphCrystal", null, {
              cpuOnly: true, integer: true, choices: [
                { value: 0, label: "off" },
                { value: 1, label: "diamond / tetrahedral" },
                { value: 2, label: "simple cubic" },
                { value: 3, label: "BCC / cube corners" },
              ],
            }),
            field("bond strength", "particleGraphBondStrength", null, {
              cpuOnly: true, min: 0, max: 50, step: 0.01,
            }),
            field("legacy crystal length override (0 = bond length)", "particleGraphCrystalSpacing", null, {
              cpuOnly: true, min: 0, max: 0.25, step: 0.0005,
            }),
            field("multilevel force", "particleGraphHierarchyStrength", null, {
              cpuOnly: true, min: 0, max: 50, step: 0.01,
            }),
            subgroup("polytope valence (experimental)", [
              field("polytope", "particleValenceMode", null, {
                cpuOnly: true, integer: true, choices: [
                  { value: 0, label: "off" },
                  { value: 1, label: "tetrahedron" },
                  { value: 2, label: "cube" },
                  { value: 3, label: "rhombic dodecahedron" },
                  { value: 4, label: "octahedron (+2 legacy)" },
                  { value: 5, label: "icosahedron" },
                  { value: 6, label: "dodecahedron" },
                  { value: 7, label: "rhombic triacontahedron" },
                  { value: 8, label: "truncated icosahedron" },
                ],
              }),
              field("interpolant i", "particleValenceInterpolant", null, {
                cpuOnly: true, min: 0, max: 1, step: 0.001,
              }),
              field("weight w", "particleValenceWeight", null, {
                cpuOnly: true, min: 0, max: 8, step: 0.005,
              }),
              field("crystal well width", "particleValenceWidth", null, {
                cpuOnly: true, min: 0.00001, max: 0.25, step: 0.00005,
              }),
              field("pair stiffness", "particleValenceStiffness", null, {
                cpuOnly: true, min: 0, max: 2000, step: 1,
              }),
              field("interaction cutoff", "particleValenceCutoff", null, {
                cpuOnly: true, min: 0.0001, max: 0.5, step: 0.0005,
              }),
              field("spin inertia", "particleValenceInertia", null, {
                cpuOnly: true, min: 0.000001, max: 1, step: 0.0001,
              }),
              field("spin damping", "particleValenceSpinDamping", null, {
                cpuOnly: true, min: 0, max: 10, step: 0.01,
              }),
              field("cooperative strength", "particleValenceCooperativeStrength", null, {
                cpuOnly: true, min: 0, max: 20, step: 0.05,
              }),
              field("cooperative exponent", "particleValenceCooperativeExponent", null, {
                cpuOnly: true, min: 0.1, max: 8, step: 0.05,
              }),
              field("bond-order growth", "particleValenceBondGrowth", null, {
                cpuOnly: true, min: 0, max: 50, step: 0.1,
              }),
              field("bond-order decay", "particleValenceBondDecay", null, {
                cpuOnly: true, min: 0, max: 50, step: 0.1,
              }),
              field("legacy radial field", "particleValenceLegacyGeometry", null, {
                cpuOnly: true, boolean: true,
              }),
              field("grain torsion ratio", "particleValenceTorsionRatio", null, {
                cpuOnly: true, min: 0, max: 8, step: 0.01,
              }),
              field("grain angular width", "particleValenceGrainWidth", null, {
                cpuOnly: true, min: 0.01, max: 3.14159, step: 0.01,
              }),
              field("grain spin damping", "particleValenceGrainSpinDamping", null, {
                cpuOnly: true, min: 0, max: 50, step: 0.1,
              }),
              field("grain reinforcement", "particleValenceGrainInfluence", null, {
                cpuOnly: true, min: 0, max: 1, step: 0.01,
              }),
            ]),
          ]),

        ]),
        subgroup("neighbors", [
          field("locality", "particleLocalityMode", null, {
            cpuOnly: true, integer: true, choices: [
              { value: 5, label: "3D cube / Moore (cyclic)" },
              { value: 4, label: "6D Q18 / Hilbert" },
              { value: 3, label: "3D cube / Hilbert" },
              { value: 2, label: "6D Q18 / Gray" },
              { value: 1, label: "6D Q18 / Morton" },
              { value: 0, label: "3D cube / Morton" },
            ],
          }),
          subgroup("diagnostics", [
            actionField("benchmark", "prepareNeighborhoodBenchmark", "Disable SDF + collisions"),
            field("vary encoding frame", "particleLocalityVaryFrame", null, {
              cpuOnly: true, boolean: true,
            }),
            field("Q18 phase shift", "particleQ18PhaseShiftEnabled", null, {
              cpuOnly: true, boolean: true,
            }),
            field("prefix-sum spatial sort", "particleLocalitySortEnabled", null, {
              cpuOnly: true, boolean: true,
            }),
            field("local-window KNN", "particleLocalKnnEnabled", null, {
              cpuOnly: true, boolean: true,
            }),
            field("persistent / hysteresis seed", "particleNeighborPersistenceEnabled", null, {
              cpuOnly: true, boolean: true,
            }),
            field("neighbor hopping / relax", "particleNeighborRelaxEnabled", null, {
              cpuOnly: true, boolean: true,
            }),
            field("hop passes", "particleNeighborRelaxPasses", null, {
              cpuOnly: true, integer: true, min: 0, max: 8, step: 1,
            }),
          ]),
          field("radius", "particleNeighborRadius", null, {
            cpuOnly: true, min: 0.0001, max: 0.25, step: 0.001,
          }),
          field("nearest", "particleNeighborCount", null, {
            cpuOnly: true, min: 1, max: 24, step: 1, integer: true,
          }),
        ]),
        subgroup("emission", [
          field("emit","particleEmit",null,{cpuOnly:true,boolean:true}),
          field("collect","particleCollect",null,{cpuOnly:true,boolean:true}),
          subgroup("emitter", [
            field("show bounds", "particleEmitterShowBounds", null, { cpuOnly: true, boolean: true }),
            field("rate","particleEmitterRate",null,{cpuOnly:true,min:0,max:262144,step:1}),
            subgroup("velocity", [
              field("x", "particleEmitterVelocity", 0, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              field("y", "particleEmitterVelocity", 1, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              field("z", "particleEmitterVelocity", 2, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
            ]),
            subgroup("noise", [
              field("x", "particleEmitterNoise", 0, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              field("y", "particleEmitterNoise", 1, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              field("z", "particleEmitterNoise", 2, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
            ]),
            field("shape","particleEmitterShape",null,{cpuOnly:true,integer:true,choices:[{value:0,label:"box"},{value:1,label:"sphere"},{value:2,label:"camera"}]}),
            subgroup("transform", [
              subgroup("position", [
                field("x", "particleEmitterPosition", 0, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("y", "particleEmitterPosition", 1, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("z", "particleEmitterPosition", 2, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              ]),
              subgroup("rotation", [
                field("x", "particleEmitterRotation", 0, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("y", "particleEmitterRotation", 1, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("z", "particleEmitterRotation", 2, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              ]),
              subgroup("scale", [
                field("x", "particleEmitterScale", 0, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("y", "particleEmitterScale", 1, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("z", "particleEmitterScale", 2, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              ]),
            ]),
            subgroup("mouse", [
              subgroup("position", [
                field("x", "particleEmitterMousePosition", 0, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("y", "particleEmitterMousePosition", 1, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("z", "particleEmitterMousePosition", 2, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              ]),
              subgroup("rotation", [
                field("x", "particleEmitterMouseRotation", 0, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("y", "particleEmitterMouseRotation", 1, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("z", "particleEmitterMouseRotation", 2, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              ]),
              subgroup("scale", [
                field("x", "particleEmitterMouseScale", 0, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("y", "particleEmitterMouseScale", 1, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("z", "particleEmitterMouseScale", 2, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              ]),
            ]),
          ]),
          subgroup("collector", [
            field("show bounds", "particleCollectorShowBounds", null, { cpuOnly: true, boolean: true }),
            field("method","particleCollectorMethod",null,{cpuOnly:true,integer:true,choices:[
              {value:0,label:"none"},{value:1,label:"random"},{value:2,label:"motion threshold"},{value:3,label:"density threshold"}
            ]}),
            field("collection threshold","particleCollectorThreshold",null,{cpuOnly:true,min:0,max:100,step:0.01}),
            field("shape","particleCollectorShape",null,{cpuOnly:true,integer:true,choices:[{value:0,label:"box"},{value:1,label:"sphere"},{value:2,label:"camera"}]}),
            subgroup("transform", [
              subgroup("position", [
                field("x", "particleCollectorPosition", 0, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("y", "particleCollectorPosition", 1, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("z", "particleCollectorPosition", 2, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              ]),
              subgroup("rotation", [
                field("x", "particleCollectorRotation", 0, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("y", "particleCollectorRotation", 1, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("z", "particleCollectorRotation", 2, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              ]),
              subgroup("scale", [
                field("x", "particleCollectorScale", 0, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("y", "particleCollectorScale", 1, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
                field("z", "particleCollectorScale", 2, { cpuOnly: true, min: -100, max: 100, step: 0.01 }),
              ]),
            ]),
          ]),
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
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          field("absorption", "fluidCollisionAbsorption", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          field("surface thickness (cells)", "fluidCollisionThickness", null, {
            cpuOnly: true, min: 0, max: 4, step: 0.05,
          }),
        ]),
        subgroup("fluid", [
          field("multigrid pressure", "fluidMultigridEnabled", null, { cpuOnly: true, boolean: true }),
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
      field("source grid (restart)", "xyzCaptureResolution", null, {
        cpuOnly: true,
        integer: true,
        choices: xyzCaptureResolutionChoices,
      }),
      actionField(
        "apply source grid",
        "restartXYZEncoding",
        "Restart - preserve controls"
      ),
      subgroup("camera TSDF capture", [
        actionField("capture current view", "captureXYZ", "Capture camera TSDF"),
        field("accumulate captures", "xyzAccumulateEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        actionField("clear TSDF", "clearXYZ", "Clear camera TSDF"),
        field("surface alpha threshold", "xyzSurfaceAlphaThreshold", null, {
          cpuOnly: true, min: 0.05, max: 0.95, step: 0.01,
        }),
        field("TSDF truncation (cells)", "xyzTsdfTruncationCells", null, {
          cpuOnly: true, min: 1, max: 8, step: 0.25,
        }),
        field("status", "xyzStatus", null, {cpuOnly:true, text:true, readOnly:true}),
        field("captured surface pages", "xyzCapturedCount", null, {cpuOnly:true, text:true, readOnly:true}),
        field("covered pixels", "xyzCoveredCount", null, {cpuOnly:true, text:true, readOnly:true}),
        field("resident bricks", "xyzBrickStatus", null, {cpuOnly:true, text:true, readOnly:true}),
        field("allocated pages", "xyzAllocatedPages", null, {cpuOnly:true, text:true, readOnly:true}),
        field("allocation audit", "xyzAllocationAudit", null, {cpuOnly:true, text:true, readOnly:true}),
        field("XYZ kernel dispatch", "xyzKernelAudit", null, {cpuOnly:true, text:true, readOnly:true}),
        field("XYZ source pages", "xyzSourcePages", null, {cpuOnly:true, text:true, readOnly:true}),
        field("conventional pages", "xyzCompositePages", null, {cpuOnly:true, text:true, readOnly:true}),
        field("XYZ page bounds", "xyzPageBounds", null, {cpuOnly:true, text:true, readOnly:true}),
        field("brick sample source", "xyzVoxelInputStatus", null, {cpuOnly:true, text:true, readOnly:true}),
      ]),
      subgroup("adaptive subdivision", [
        field("enable child bricks", "voxelRefinementEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("error threshold (cells)", "voxelRefinementThreshold", null, {
          cpuOnly: true, min: 0, max: 16, step: 0.05,
        }),
        field("child brick budget", "voxelRefinementBudget", null, {
          cpuOnly: true, min: 0, max: 32768, step: 1, integer: true,
        }),
        field("deep brick budget (per level)", "voxelGrandchildBudget", null, {
          cpuOnly: true, min: 0, max: 8192, step: 1, integer: true,
        }),
        field("minimum surface detail", "voxelMinimumSurfaceDepth", null, {
          cpuOnly: true,
          integer: true,
          choices: [
            { value: 0, label: "error driven only" },
            { value: 1, label: "L1 (~256 class)" },
            { value: 2, label: "L2 (~512 class)" },
            { value: 3, label: "L3 (~1024 class)" },
            { value: 4, label: "L4 (~2048 class)" },
            { value: 5, label: "L5 (~4096 class)" },
          ],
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
        field("enabled", "sculptEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("mode", "sculptAdd", null, {
          cpuOnly: true, boolean: true,
          onLabel: "additive", offLabel: "subtractive",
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
      field("motion", "cameraStatusEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      field("speed", "cameraSpeedHudEnabled", null, {cpuOnly:true,boolean:true}),
      field("collision", "cameraCollisionHudEnabled", null, {cpuOnly:true,boolean:true}),
      field("demos", "presetsPanelEnabled", null, {cpuOnly:true,boolean:true}),
      subgroup("scene", [
        field("bounding cube", "sceneCubeEnabled", null, {cpuOnly:true,boolean:true}),
        field("cube color", "sceneCubeColor", null, {cpuOnly:true,color:true}),
        field("XZ grid", "sceneGridEnabled", null, {cpuOnly:true,boolean:true}),
        field("grid color", "sceneGridColor", null, {cpuOnly:true,color:true}),
        field("grid resolution", "sceneGridResolution", null, {cpuOnly:true,min:1,max:128,step:1}),
        field("grid fade", "sceneGridFade", null, {cpuOnly:true,min:0.01,max:3,step:0.01}),
      ]),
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
      subgroup("tint", [
        field("view", "uiTintView", null, {
          cpuOnly: true, color: true,
        }),
        field("data", "uiTintData", null, {
          cpuOnly: true, color: true,
        }),
        field("rendering", "uiTintRendering", null, {
          cpuOnly: true, color: true,
        }),
        field("simulation", "uiTintSimulation", null, {
          cpuOnly: true, color: true,
        }),
        field("display", "uiTintDisplay", null, {
          cpuOnly: true, color: true,
        }),
        field("diagnostics", "uiTintDiagnostics", null, {
          cpuOnly: true, color: true,
        }),
      ]),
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
  const collision = removeConfigGroup("collision");
  const position = removeConfigGroup("position");
  if (input && motion && collision && position) {
    CONFIG_GROUPS.unshift({
      name: "view",
      open: true,
      fields: [
        nestedConfigGroup(input),
        nestedConfigGroup(motion),
        nestedConfigGroup(collision),
        nestedConfigGroup(position),
      ],
    });
  }

  const sourceData = configGroupNamed("source data");
  const simulation = configGroupNamed("simulation");
  let sourceRender = null;
  if (sourceData && simulation) {
    sourceRender = removeDirectSubgroup(sourceData.fields, "render");
    if (sourceRender) {
      sourceRender.name = "systems";
      const fieldToggle = sourceRender.fields.find(
        (spec) => !spec.subgroup && spec.key === "fieldRenderEnabled"
      );
      if (fieldToggle) fieldToggle.label = "distance field";
    }

    const particles = removeDirectSubgroup(sourceData.fields, "particles");
    if (particles) simulation.fields.unshift(particles);
  }

  if (simulation) {
    const particleSimulation = directSubgroup(
      simulation.fields,
      "particles"
    );
    const fluidSimulation = directSubgroup(
      simulation.fields,
      "fluid / acoustic"
    );
    let particleToggle = null;
    let fluidToggle = null;
    if (particleSimulation) {
      const index = particleSimulation.fields.findIndex(
        (spec) => !spec.subgroup && spec.key === "particleSimEnabled"
      );
      if (index >= 0) {
        particleToggle = particleSimulation.fields.splice(index, 1)[0];
        particleToggle.label = "particles";
      }
    }
    if (fluidSimulation) {
      const index = fluidSimulation.fields.findIndex(
        (spec) => !spec.subgroup && spec.key === "fluidSimEnabled"
      );
      if (index >= 0) {
        fluidToggle = fluidSimulation.fields.splice(index, 1)[0];
        fluidToggle.label = "fluid";
      }
    }
    simulation.fields.unshift(
      ...[particleToggle, fluidToggle].filter(Boolean)
    );
  }

  const particleLighting = simulation
    ? removeSubgroupRecursive(simulation.fields, "volumetric lighting")
    : null;

  const rendering = configGroupNamed("rendering");
  if (rendering) {
    const scaleIndex = rendering.fields.findIndex((spec) =>
      !spec.subgroup && spec.key === "render" && spec.index === 0
    );
    let resolution = null;
    if (scaleIndex >= 0) {
      resolution = rendering.fields.splice(scaleIndex, 1)[0];
      resolution.label = "resolution";
    }

    const particleRender = directSubgroup(rendering.fields, "particles");
    if (particleRender) {
      const splats = particleRender.fields.find(
        (spec) => spec.key === "particleSplatsEnabled"
      );
      const edge = particleRender.fields.find(
        (spec) => spec.key === "particleEdgesEnabled"
      );
      const edgeCount = particleRender.fields.find(
        (spec) => spec.key === "particleRenderEdgeCount"
      );
      const edgeOpacity = particleRender.fields.find(
        (spec) => spec.key === "particleEdgeOpacity"
      );
      const edgeMaxLength = particleRender.fields.find(
        (spec) => spec.key === "particleEdgeMaxLength"
      );
      particleRender.fields = [
        ...(splats ? [splats] : []),
        ...(edge ? [edge] : []),
        ...(edgeCount ? [edgeCount] : []),
        field("receive shadows", "particleShadowsEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        ...(particleLighting ? [particleLighting] : []),
        ...(edgeOpacity ? [edgeOpacity] : []),
        ...(edgeMaxLength ? [edgeMaxLength] : []),
        field("motion smoothing", "particleVisualSmoothing", null, {
          cpuOnly: true, min: 0, max: 1, step: 0.01,
        }),
        field("color smoothing", "particleColorSmoothing", null, {
          cpuOnly: true, min: 0, max: 1, step: 0.01,
        }),
        field("haze", "particleHaze", null, {
          cpuOnly: true, min: 0, max: 1, step: 0.01,
        }),
        field("fluid tint", "particleFluidVisual", null, {
          cpuOnly: true, min: 0, max: 4, step: 0.01,
        }),
        field("mode", "particleRenderMode", null, {
          cpuOnly: true,
          integer: true,
          choices: [
            { value: 0, label: "color" },
            { value: 1, label: "velocity" },
            { value: 2, label: "direction" },
            { value: 3, label: "delta" },
            { value: 4, label: "density" },
            { value: 5, label: "agent" },
            { value: 6, label: "agent delta" },
            { value: 7, label: "bond order" },
            { value: 8, label: "grain order" },
          ],
        }),
        subgroup("color", [
          field("color", "particleColor", null, {
            cpuOnly: true, color: true, alpha: true,
          }),
        ]),
        subgroup("velocity", [
          field("opacity", "particleVelocityOpacity", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          subgroup("gradient", [
            field("gain", "particleVelocityGain", null, {
              cpuOnly: true, min: 0, max: 20, step: 0.01,
            }),
            field("reverse", "particleVelocityReverse", null, {
              cpuOnly: true, boolean: true,
            }),
            field("minimum", "particleVelocityMinimum", null, {
              cpuOnly: true, min: 0, max: 1, step: 0.001,
            }),
            field("maximum", "particleVelocityMaximum", null, {
              cpuOnly: true, min: 0, max: 1, step: 0.001,
            }),
          ]),
        ]),
        subgroup("direction", [
          field("opacity", "particleDirectionOpacity", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          field("gain", "particleDirectionGain", null, {
            cpuOnly: true, min: 0, max: 20, step: 0.01,
          }),
        ]),
        subgroup("delta", [
          field("opacity", "particleDeltaOpacity", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          subgroup("gradient", [
            field("gain", "particleDeltaGain", null, {
              cpuOnly: true, min: 0, max: 20, step: 0.01,
            }),
            field("reverse", "particleDeltaReverse", null, {
              cpuOnly: true, boolean: true,
            }),
            field("minimum", "particleDeltaMinimum", null, {
              cpuOnly: true, min: 0, max: 1, step: 0.001,
            }),
            field("maximum", "particleDeltaMaximum", null, {
              cpuOnly: true, min: 0, max: 1, step: 0.001,
            }),
          ]),
        ]),
        subgroup("density", [
          field("opacity", "particleDensityOpacity", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.01,
          }),
          subgroup("gradient", [
            field("gain", "particleDensityGain", null, {
              cpuOnly: true, min: 0, max: 20, step: 0.01,
            }),
            field("power", "particleDensityPower", null, {
              cpuOnly: true, min: 0.05, max: 8, step: 0.05,
            }),
            field("reverse", "particleDensityReverse", null, {
              cpuOnly: true, boolean: true,
            }),
            field("minimum", "particleDensityMinimum", null, {
              cpuOnly: true, min: 0, max: 1, step: 0.001,
            }),
            field("maximum", "particleDensityMaximum", null, {
              cpuOnly: true, min: 0, max: 1, step: 0.001,
            }),
          ]),
        ]),
        subgroup("bond order", [
          field("palette", "particleBondOrderPalette", null, {
            cpuOnly: true, integer: true,
            choices: [
              { value: 0, label: "spectral" },
              { value: 1, label: "grayscale" },
              { value: 2, label: "heat" },
              { value: 3, label: "cool" },
              { value: 4, label: "blue / red" },
            ],
          }),
          field("minimum", "particleBondOrderMinimum", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.001,
          }),
          field("maximum", "particleBondOrderMaximum", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.001,
          }),
          field("gain", "particleBondOrderGain", null, {
            cpuOnly: true, min: 0, max: 32, step: 0.01,
          }),
          field("reverse", "particleBondOrderReverse", null, {
            cpuOnly: true, boolean: true,
          }),
        ]),
        subgroup("grain order", [
          field("palette", "particleGrainOrderPalette", null, {
            cpuOnly: true, integer: true,
            choices: [
              { value: 0, label: "spectral" },
              { value: 1, label: "grayscale" },
              { value: 2, label: "heat" },
              { value: 3, label: "cool" },
              { value: 4, label: "blue / red" },
            ],
          }),
          field("minimum", "particleGrainOrderMinimum", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.001,
          }),
          field("maximum", "particleGrainOrderMaximum", null, {
            cpuOnly: true, min: 0, max: 1, step: 0.001,
          }),
          field("gain", "particleGrainOrderGain", null, {
            cpuOnly: true, min: 0, max: 32, step: 0.01,
          }),
          field("reverse", "particleGrainOrderReverse", null, {
            cpuOnly: true, boolean: true,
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
      const renderingIndex = CONFIG_GROUPS.indexOf(rendering);
      CONFIG_GROUPS.splice(renderingIndex + 1, 0, {
        name: "diagnostics",
        fields: [
          renderDiagnostics,
          ...(voxels ? [voxels] : []),
        ],
      });
    }

    const distanceFieldRender =
      removeDirectSubgroup(rendering.fields, "sphere trace");
    if (distanceFieldRender) {
      distanceFieldRender.name = "distance field";
      distanceFieldRender.fields.unshift(field(
        "cull outside render volume", "fieldCullOutsideRenderVolume", null,
        { cpuOnly: true, boolean: true }
      ));
    }
    const splatRender =
      removeDirectSubgroup(rendering.fields, "gaussian splat");
    const particlesRender =
      removeDirectSubgroup(rendering.fields, "particles");
    const fluidRender =
      removeDirectSubgroup(rendering.fields, "fluid");
    const levels = removeDirectSubgroup(rendering.fields, "levels");
    const shading = removeDirectSubgroup(rendering.fields, "shading");
    if (shading) {
      const voxelShading = removeDirectSubgroup(shading.fields, "voxels");
      if (voxelShading) shading.fields.push(voxelShading);
    }

    const adaptiveFps = subgroup("adaptive fps", [
      field("enable", "adaptiveFpsEnabled", null, {
        cpuOnly: true, boolean: true,
      }),
      field("target fps", "adaptiveFpsTarget", null, {
        cpuOnly: true, min: 10, max: 240, step: 1, integer: true,
      }),
      field("minimum", "adaptiveFpsMinScale", null, {
        cpuOnly: true, min: 0.1, max: 1, step: 0.01,
      }),
    ]);

    let systemToggles = [];
    if (sourceRender) {
      sourceRender.fields.push(
        ...[
          distanceFieldRender,
          splatRender,
          particlesRender,
          fluidRender,
        ].filter(Boolean)
      );
      systemToggles = sourceRender.fields.filter((spec) => !spec.subgroup);
      sourceRender.fields = sourceRender.fields.filter((spec) => spec.subgroup);
    }

    const leftovers = [...rendering.fields];
    rendering.fields = [
      ...systemToggles,
      ...(resolution ? [resolution] : []),
      ...(sourceRender ? [sourceRender] : []),
      ...(levels ? [levels] : []),
      ...(shading ? [shading] : []),
      adaptiveFps,
      ...leftovers,
    ];
  }

  const encoder = removeConfigGroup("encoder");
  const sourceDataAfterMoves = configGroupNamed("source data");
  let encodingSourceFields = [];
  if (encoder && sourceDataAfterMoves) {
    const sourceEncode = removeDirectSubgroup(
      sourceDataAfterMoves.fields,
      "encode"
    );
    if (sourceEncode) {
      encodingSourceFields = sourceEncode.fields;
      const fieldToggle = encodingSourceFields.find(
        (spec) => !spec.subgroup && spec.key === "fieldVoxelizeEnabled"
      );
      const splatToggle = encodingSourceFields.find(
        (spec) => !spec.subgroup && spec.key === "splatVoxelizeEnabled"
      );
      if (fieldToggle) fieldToggle.label = "distance field";
      if (splatToggle) splatToggle.label = "gaussian TSDF";
    }

    const implicitFunction = directSubgroup(
      sourceDataAfterMoves.fields,
      "implicit function"
    );
    if (implicitFunction) implicitFunction.name = "distance field";
  }

  if (sourceDataAfterMoves) sourceDataAfterMoves.name = "data";
  if (encoder && sourceDataAfterMoves) {
    encoder.name = "encoding";
    const sculpt = removeDirectSubgroup(encoder.fields, "sculpt");
    const adaptiveSubdivision = removeDirectSubgroup(
      encoder.fields,
      "adaptive subdivision"
    );
    encoder.fields = [
      ...(adaptiveSubdivision ? [adaptiveSubdivision] : []),
      ...encoder.fields,
    ];
    const distanceFieldIndex = sourceDataAfterMoves.fields.findIndex(
      (spec) => spec.subgroup && spec.name === "distance field"
    );
    if (sculpt) {
      sourceDataAfterMoves.fields.splice(
        Math.max(distanceFieldIndex, 0), 0, sculpt
      );
    }
    sourceDataAfterMoves.fields.unshift(
      ...encodingSourceFields,
      actionField("data", "encodeEncoding", "[encode]"),
      actionField("data", "clearEncoding", "[clear]"),
      field("mode", "encoderStreaming", null, {
        cpuOnly: true,
        choices: [
          { value: false, label: "single frame" },
          { value: true, label: "every frame" },
        ],
      }),
      field("blit on load", "encoderBlitOnLoad", null, {
        cpuOnly: true, boolean: true,
      }),
      nestedConfigGroup(encoder)
    );
  }

  const ui = removeConfigGroup("ui");
  const telemetry =
    configGroupNamed("display") ?? configGroupNamed("telemetry");
  if (telemetry) {
    telemetry.name = "display";
    telemetry.fields.unshift(
      field("systems", "systemsPanelEnabled", null, {
        cpuOnly: true, boolean: true,
      })
    );
    const toggle = telemetry.fields.find(
      (spec) => spec.key === "telemetryUiEnabled"
    );
    if (toggle) toggle.label = "telemetry";
    const kernelToggle = field("kernels", "kernelsUiEnabled", null, {
      cpuOnly: true, boolean: true,
    });
    const sceneIndex = telemetry.fields.findIndex(
      (spec) => spec.subgroup && spec.name === "scene"
    );
    if (sceneIndex >= 0) telemetry.fields.splice(sceneIndex, 0, kernelToggle);
    else telemetry.fields.push(kernelToggle);
    telemetry.fields.push(
      subgroup("demos", [
        actionField("start", "startPresetDemo", "Start demo"),
        field("active", "demoModeEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("on reload", "demoModeOnReload", null, {
          cpuOnly: true, boolean: true,
        }),
        field(
          "duration coefficient (seconds)",
          "demoDurationSeconds",
          null,
          { cpuOnly: true, min: 1, max: 120, step: 0.5 }
        ),
      ]),
      ...(ui ? [nestedConfigGroup(ui)] : [])
    );
  }

  const diagnosticsGroup = configGroupNamed("diagnostics");
  if (diagnosticsGroup) {
    diagnosticsGroup.fields.push(
      subgroup("bitmaps", [
        field("fontmap", "bitmapFontmapEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("particle neighborhood", "bitmapParticleNeighborhoodEnabled", null, {
          cpuOnly: true, boolean: true,
        }),
        field("draw distance", "bitmapDrawDistance", null, {
          cpuOnly: true, min: 0.001, max: 5, step: 0.001,
        }),
      ])
    );
  }

  if (telemetry && diagnosticsGroup) {
    const diagnosticDisplayFields = [];
    for (const key of ["telemetryUiEnabled", "kernelsUiEnabled"]) {
      const index = telemetry.fields.findIndex(
        (spec) => !spec.subgroup && spec.key === key
      );
      if (index >= 0) {
        diagnosticDisplayFields.push(telemetry.fields.splice(index, 1)[0]);
      }
    }
    if (diagnosticDisplayFields.length) {
      diagnosticsGroup.fields.unshift(
        subgroup("display", diagnosticDisplayFields, { open: true })
      );
    }
  }

  const order = [
    "view",
    "data",
    "rendering",
    "simulation",
    "display",
    "diagnostics",
  ];
  const rank = new Map(order.map((name, index) => [name, index]));
  CONFIG_GROUPS.sort((a, b) =>
    (rank.get(a.name) ?? 999) - (rank.get(b.name) ?? 999)
  );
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

const SPLAT_DEFAULT_SCALE = 0.1;
let splatSourceNormalization = 1;

function rotateSplatEulerPoint(point, rotation) {
  const cx = Math.cos(rotation[0]);
  const sx = Math.sin(rotation[0]);
  const cy = Math.cos(rotation[1]);
  const sy = Math.sin(rotation[1]);
  const cz = Math.cos(rotation[2]);
  const sz = Math.sin(rotation[2]);
  const px = [
    point[0],
    cx * point[1] - sx * point[2],
    sx * point[1] + cx * point[2],
  ];
  const py = [
    cy * px[0] + sy * px[2],
    px[1],
    -sy * px[0] + cy * px[2],
  ];
  return [
    cz * py[0] - sz * py[1],
    sz * py[0] + cz * py[1],
    py[2],
  ];
}

function splatScaleVector(normalization = splatSourceNormalization) {
  const userScale = Math.min(
    Math.max(Number(cpuInput.splatScale) || SPLAT_DEFAULT_SCALE, 0.0001),
    100
  );
  const effective = Math.min(
    Math.max(userScale * Math.max(normalization, 1e-8), 0.0001),
    100
  );
  return [
    effective,
    cpuInput.splatFlipY ? -effective : effective,
    effective,
  ];
}

function splatModelScale() {
  return splatScaleVector();
}

function splatFitNormalization() {
  if (!splatSystem.count) return 1;
  const source = splatSystem.sourceBounds;
  const sourceExtent = source.max.map(
    (value, axis) => Math.max(value - source.min[axis], 1e-9)
  );
  const targetMin = voxelSystem.volumeMin;
  const targetMax = voxelSystem.volumeMax;
  const targetExtent = targetMax.map(
    (value, axis) => Math.max(value - targetMin[axis], 1e-9)
  );
  const fittedWorldScale = Math.min(
    Math.max(
      Math.min(...targetExtent) * 0.90 / Math.max(...sourceExtent),
      0.0001
    ),
    100
  );
  return fittedWorldScale / SPLAT_DEFAULT_SCALE;
}

function applySplatSourceNormalization(scaleSpace = "normalized") {
  if (!splatSystem.count) {
    splatSourceNormalization = 1;
    return;
  }

  const nextNormalization = splatFitNormalization();
  const source = splatSystem.sourceBounds;
  const sourceCenter = source.min.map(
    (value, axis) => (value + source.max[axis]) * 0.5
  );

  if (scaleSpace === "absolute-vector") {
    const absoluteWorldScale = Math.min(
      Math.max(Number(cpuInput.splatScale) || SPLAT_DEFAULT_SCALE, 0.0001),
      100
    );
    splatSourceNormalization = nextNormalization;
    cpuInput.splatScale = Math.min(
      Math.max(
        absoluteWorldScale / Math.max(nextNormalization, 1e-8),
        0.0001
      ),
      100
    );
    return;
  }

  if (scaleSpace === "legacy-absolute-scalar") {
    const absoluteWorldScale = Math.min(
      Math.max(Number(cpuInput.splatScale) || SPLAT_DEFAULT_SCALE, 0.0001),
      100
    );
    const legacyScale = splatScaleVector(1);
    const legacyOffset = rotateSplatEulerPoint(
      sourceCenter.map((value, axis) => value * legacyScale[axis]),
      cpuInput.splatRotation
    );
    const worldCenter = legacyOffset.map(
      (value, axis) => value + cpuInput.splatTranslation[axis]
    );

    splatSourceNormalization = nextNormalization;
    cpuInput.splatScale = Math.min(
      Math.max(
        absoluteWorldScale / Math.max(nextNormalization, 1e-8),
        0.0001
      ),
      100
    );
    const normalizedScale = splatModelScale();
    const normalizedOffset = rotateSplatEulerPoint(
      sourceCenter.map((value, axis) => value * normalizedScale[axis]),
      cpuInput.splatRotation
    );
    for (let axis = 0; axis < 3; axis++) {
      cpuInput.splatTranslation[axis] =
        worldCenter[axis] - normalizedOffset[axis];
    }
    return;
  }

  splatSourceNormalization = nextNormalization;
}

function initializeSplatTransform() {
  if (!splatSystem.count) return;
  applySplatSourceNormalization("normalized");

  const source = splatSystem.sourceBounds;
  const sourceCenter = source.min.map(
    (value, axis) => (value + source.max[axis]) * 0.5
  );
  const targetMin = voxelSystem.volumeMin;
  const targetMax = voxelSystem.volumeMax;
  const targetCenter = targetMin.map(
    (value, axis) => (value + targetMax[axis]) * 0.5
  );

  cpuInput.splatScale = SPLAT_DEFAULT_SCALE;
  cpuInput.splatFlipY = false;
  cpuInput.splatRotation[0] = 0;
  cpuInput.splatRotation[1] = 0;
  cpuInput.splatRotation[2] = 0;
  const scale = splatModelScale();
  for (let axis = 0; axis < 3; axis++) {
    cpuInput.splatTranslation[axis] =
      targetCenter[axis] - sourceCenter[axis] * scale[axis];
  }
}

let defaultTsdfCaptureTicket = 0;
const DEFAULT_TSDF_RETRY_FRAMES = 240;

function cancelScheduledDefaultTsdfCapture() {
  defaultTsdfCaptureTicket++;
}

function requestDefaultTsdfCapture(
  reason = "TSDF",
  { cancelScheduled = true } = {}
) {
  if (cancelScheduled) cancelScheduledDefaultTsdfCapture();
  if (xyzStartupError || splatSystem.xyzCaptureError) {
    cpuInput.xyzStatus =
      "XYZ unavailable: " + (xyzStartupError || splatSystem.xyzCaptureError);
    refreshControls();
    return false;
  }
  if (!splatSystem.count) {
    cpuInput.xyzStatus = "Load a Gaussian splat first";
    refreshControls();
    return false;
  }
  if (xyzOccupancy.pending || xyzMergePending || sceneXYZClearPending) {
    cpuInput.xyzStatus = "XYZ capture busy or publishing";
    refreshControls();
    return false;
  }

  xyzDiscardCapture = false;
  splatSystem.requestXYZCapture();
  xyzOccupancy.request();
  cpuInput.xyzStatus = reason + " / capturing current view...";
  cpuInput.xyzBrickStatus = "waiting for capture";
  cpuInput.xyzSourcePages = "waiting";
  cpuInput.xyzCompositePages = "waiting";
  cpuInput.xyzPageBounds = "waiting";
  cpuInput.xyzVoxelInputStatus = "capture pending";
  cpuInput.xyzKernelAudit = "capture pending";
  refreshControls();
  return true;
}

function scheduleDefaultTsdfCapture(reason = "TSDF on load") {
  const ticket = ++defaultTsdfCaptureTicket;
  let retryFrames = 0;

  const attempt = () => {
    if (ticket !== defaultTsdfCaptureTicket) return;

    if (xyzOccupancy.pending || xyzMergePending || sceneXYZClearPending) {
      retryFrames++;
      if (retryFrames > DEFAULT_TSDF_RETRY_FRAMES) {
        cpuInput.xyzStatus = reason + " / timed out waiting for TSDF pipeline";
        refreshControls();
        return;
      }
      if (retryFrames === 1 || retryFrames % 60 === 0) {
        cpuInput.xyzStatus = reason + " / waiting for TSDF pipeline...";
        refreshControls();
      }
      requestAnimationFrame(attempt);
      return;
    }

    requestDefaultTsdfCapture(reason, { cancelScheduled: false });
  };

  // Let the newly loaded splat render at least two frames before capture.
  requestAnimationFrame(() => requestAnimationFrame(attempt));
}

function completeInteractiveSplatLoad(count, sourceLabel, sourceKind) {
  cpuInput.splatStatus = count
    ? count.toLocaleString() + " splats / " + sourceKind
    : "empty / " + sourceKind;
  cpuInput.splatEnabled = count > 0;
  if (count) {
    // Loading a new Gaussian source must not stomp the transform controls.
    // Refresh only the source-dependent normalization and preserve the
    // current scale, Y flip, rotation, and translation exactly as authored.
    applySplatSourceNormalization("normalized");
    // TSDF is the preferred default for newly loaded Gaussian sources.
    cpuInput.splatVoxelizeEnabled = true;
    splatSystem.setVoxelizeEnabled(false, false);
    scheduleDefaultTsdfCapture("TSDF on Gaussian load");
  }
  refreshControls();
}

function splatLoadError(error, sourceKind) {
  if (isIntentionalAbortError(error)) return;
  const raw = error?.message ?? String(error);
  const corsHint =
    sourceKind === "URL" &&
    (error instanceof TypeError || /fetch|network|cors/i.test(raw))
      ? " (network/CORS: the remote host must allow browser access)"
      : "";
  cpuInput.splatStatus = "error: " + raw + corsHint;
  refreshControls();
}

async function ensureConfiguredSplatLoaded(reason = "scene") {
  const url = String(cpuInput.splatSourceUrl ?? "").trim();
  if (!/^(https?:\/\/|\/|\.\.?\/)/.test(url)) return 0;
  if (splatSystem.count > 0 && splatSystem.sourceUrl === url) {
    if (cpuInput.splatVoxelizeEnabled || cpuInput.splatSplitCompare) {
      scheduleDefaultTsdfCapture("TSDF on " + reason);
    }
    return splatSystem.count;
  }

  const generation = ++splatConfigLoadGeneration;
  cancelScheduledDefaultTsdfCapture();
  cpuInput.splatStatus = "loading / " + reason + "...";
  refreshControls();
  try {
    const count = await splatSystem.loadUrl(url);
    if (generation !== splatConfigLoadGeneration || cpuInput.splatSourceUrl !== url) {
      return count;
    }
    cpuInput.splatStatus = count.toLocaleString() + " splats";
    applySplatSourceNormalization("normalized");
    if (count > 0 && (cpuInput.splatVoxelizeEnabled || cpuInput.splatSplitCompare)) {
      scheduleDefaultTsdfCapture("TSDF on " + reason);
    }
    refreshControls();
    return count;
  } catch (error) {
    if (isIntentionalAbortError(error)) return 0;
    splatLoadError(error, "URL");
    return 0;
  }
}

async function loadSplatUrlFromControls() {
  splatConfigLoadGeneration++;
  cancelScheduledDefaultTsdfCapture();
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
  splatConfigLoadGeneration++;
  cancelScheduledDefaultTsdfCapture();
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

function encodingSourceSelected() {
  // Gaussian geometry is represented only by the published TSDF. Merely
  // selecting Gaussian TSDF does not make a source available until capture
  // and fusion have completed.
  return cpuInput.fieldVoxelizeEnabled || xyzMerged;
}

function requestEncodingBlit() {
  encodingRequested = true;
  // Retire direct per-Gaussian optical voxelization. The splat-owned dense
  // buffer is retained only as the analytic/procedural staging lattice.
  splatSystem.setVoxelizeEnabled(false, false);
  splatSystem.requestVoxelize();
  voxelSystem.requestRebuild();
}

function requestSelectedEncoding() {
  let requested = false;
  if (cpuInput.splatVoxelizeEnabled && splatSystem.count > 0) {
    requested =
      requestDefaultTsdfCapture("Gaussian TSDF encode") || requested;
  }
  if (cpuInput.fieldVoxelizeEnabled || (xyzMerged && !cpuInput.splatVoxelizeEnabled)) {
    requestEncodingBlit();
    requested = true;
  }
  return requested;
}

function clearEncoding({ clearXYZ = true, refresh = true } = {}) {
  if (clearXYZ) {
    cancelScheduledDefaultTsdfCapture();
    xyzDiscardCapture = true;
    xyzMergePending = false;
    xyzMerged = false;
    cpuInput.xyzVoxelInputStatus = "cleared";
    sceneXYZClearPending = !xyzOccupancy.clear();
  }
  encodingRequested = false;
  splatVoxelizedThisFrame = false;
  splatSystem.setVoxelizeEnabled(false, false);
  voxelSystem.clearEncoding();
  fluidSystem.invalidateObstacles();
  if (refresh) refreshControls();
}

function runControlAction(action) {
  if (action === "resetCamera") {
    resetCameraPosition();
    refreshControls();
    return;
  }
  if (action === "captureXYZ") {
    requestDefaultTsdfCapture("Camera TSDF");
    return;
  }
  if (action === "clearXYZ") {
    cancelScheduledDefaultTsdfCapture();
    const cleared = xyzOccupancy.clear();
    if (cleared) {
      xyzDiscardCapture = true;
      xyzMergePending = false;
      if (xyzMerged) {
        xyzMerged = false;
        if (cpuInput.fieldVoxelizeEnabled || cpuInput.splatVoxelizeEnabled) {
          encodingRequested = true;
          voxelSystem.requestRebuild();
        } else {
          voxelSystem.clearEncoding();
        }
        fluidSystem.invalidateObstacles();
      }
    }
    cpuInput.xyzStatus = cleared ? "XYZ cleared" : "Capture busy";
    if (cleared) {
      cpuInput.xyzCapturedCount = "0";
      cpuInput.xyzCoveredCount = "0";
      cpuInput.xyzBrickStatus = "cleared";
      cpuInput.xyzSourcePages = "cleared";
      cpuInput.xyzCompositePages = "cleared";
      cpuInput.xyzPageBounds = "cleared";
      cpuInput.xyzVoxelInputStatus = "cleared";
      cpuInput.xyzKernelAudit = "cleared";
    }
    refreshControls();
    return;
  }
  if (action === "restartXYZEncoding") {
    if (cpuInput.xyzCaptureResolution === XYZ_CAPTURE_DIM) return;
    const snapshot = configSnapshot();
    try {
      sessionStorage.setItem("fox.encodingRestart", JSON.stringify(snapshot));
    } catch (error) {
      cpuInput.xyzStatus = "restart save failed: " + (error?.message ?? String(error));
      console.error("Fox encoding restart state save failed", error);
      refreshControls();
      return;
    }
    const target = new URL(location.href);
    target.searchParams.set(
      "xyz",
      String(cpuInput.xyzCaptureResolution)
    );
    location.assign(target.href);
    return;
  }
  if (action === "loadSplatUrl") {
    void loadSplatUrlFromControls();
    return;
  }
  if (action === "loadSplatFile") {
    splatFilePicker.click();
    return;
  }
  if (action === "encodeEncoding") {
    requestSelectedEncoding();
    return;
  }
  if (action === "clearEncoding") {
    clearEncoding();
    return;
  }
  if (action === "prepareNeighborhoodBenchmark") {
    cpuInput.fieldRenderEnabled = false;
    cpuInput.fieldVoxelizeEnabled = false;
    cpuInput.collisionDistanceFieldEnabled = false;
    cpuInput.collisionVoxelsEnabled = false;
    cpuInput.particleImplicitCollision = false;
    cpuInput.particleVoxelCollision = false;
    cpuInput.particleSurfaceAttraction = 0;
    cpuInput.particleShadowsEnabled = false;
    cpuInput.particleRenderEnabled = true;
    cpuInput.particleSimEnabled = true;
    refreshControls();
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
  if (action === "startPresetDemo") {
    cpuInput.demoModeEnabled = true;
    if (!demoRunning) startDemoMode(performance.now());
    refreshControls();
    return;
  }
  if (action === "collapseAllDropdowns") {
    collapseAllConfigDropdowns();
  }
}

const UI_CATEGORY_TINT_KEYS = Object.freeze({
  view: "uiTintView",
  data: "uiTintData",
  rendering: "uiTintRendering",
  simulation: "uiTintSimulation",
  display: "uiTintDisplay",
  diagnostics: "uiTintDiagnostics",
});

function uiTintRgbCss(value) {
  const rgb = Array.isArray(value) ? value : [1, 1, 1];
  return rgb.slice(0, 3).map((component) =>
    Math.round(Math.min(Math.max(Number(component) || 0, 0), 1) * 255)
  ).join(" ");
}

function applyUiCategoryTints() {
  for (const details of controlFields.querySelectorAll(
    "details[data-config-category]"
  )) {
    const key = UI_CATEGORY_TINT_KEYS[details.dataset.configCategory];
    if (!key) continue;
    details.style.setProperty(
      "--fox-category-tint-rgb",
      uiTintRgbCss(cpuInput[key])
    );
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
  applyUiCategoryTints();
}

function applyDisplayVisibility() {
  hud.hidden = !cpuInput.telemetryUiEnabled;
  kernelHud.hidden = !cpuInput.kernelsUiEnabled;

  const presetsHidden = !cpuInput.presetsPanelEnabled;
  if (presetModal.hidden !== presetsHidden) {
    presetModal.hidden = presetsHidden;
    if (!presetsHidden) renderPresetList();
  }

  refreshCameraStatus();
  refreshPanelVisibility();
}

let demoRunning = false;
let demoPresetIds = [];
let demoPresetIndex = 0;
let demoActivePresetId = null;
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
  const preset = readPresetStore().find((candidate) => candidate.id === id);
  if (!preset) return false;

  const panelLayout = panelGeometrySnapshot();
  const demoOnReload = cpuInput.demoModeOnReload;
  const loaded = loadPreset(id, { recordHistory: false });
  cpuInput.demoModeEnabled = true;
  cpuInput.demoModeOnReload = demoOnReload;
  cpuInput.demoDurationSeconds = DEMO_DURATION_SECONDS;
  applyPanelGeometry(panelLayout);
  refreshControls();

  if (loaded) {
    demoActivePresetId = id;
    demoPresetStatus.textContent = preset.name;
    demoPresetStatus.hidden = false;
  }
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

  loadDemoPreset(demoPresetIds[demoPresetIndex]);
  demoPresetIndex = (demoPresetIndex + 1) % demoPresetIds.length;
  demoNextAt = now + DEMO_DURATION_SECONDS * 1000;
}

function stopDemoMode() {
  demoRunning = false;
  demoPresetIds = [];
  demoPresetIndex = 0;
  demoActivePresetId = null;
  demoNextAt = 0;
  stopDemoButton.hidden = true;
  demoPresetStatus.hidden = true;
  demoPresetStatus.textContent = "";

  cpuInput.systemsPanelEnabled = true;
  cpuInput.expertModeEnabled = false;
  systemsAutomationInitialized = false;
  controlsPanel.classList.remove("collapsed");
  controlsToggle.textContent = String.fromCharCode(9660);
  refreshPanelVisibility();
  refreshSystemsPanel();
}

function updateDemoMode(now) {
  if (cpuInput.demoModeEnabled && !demoRunning) {
    startDemoMode(now);
    return;
  }
  if (!cpuInput.demoModeEnabled && demoRunning) {
    stopDemoMode();
    return;
  }
  if (!demoRunning || now < demoNextAt || !demoPresetIds.length) return;

  loadDemoPreset(demoPresetIds[demoPresetIndex]);
  demoPresetIndex = (demoPresetIndex + 1) % demoPresetIds.length;
  demoNextAt = now + DEMO_DURATION_SECONDS * 1000;
}

stopDemoButton.addEventListener("click", () => {
  cpuInput.demoModeEnabled = false;
  stopDemoMode();
  refreshControls();
});


const CONFIG_HISTORY_LIMIT = 128;
const configUndoStack = [];
const configRedoStack = [];
let configHistoryApplying = false;
let configHistoryLastToken = "";
let configHistoryLastAt = -Infinity;

function configValuesEqual(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    return a.every((value, index) => Object.is(value, b[index]));
  }
  return Object.is(a, b);
}

function refreshConfigHistoryButtons() {
  undoConfigButton.disabled = configUndoStack.length === 0;
  redoConfigButton.disabled = configRedoStack.length === 0;
  undoConfigButton.title =
    "Undo (" + configUndoStack.length + "/" + CONFIG_HISTORY_LIMIT + ")";
  redoConfigButton.title =
    "Redo (" + configRedoStack.length + "/" + CONFIG_HISTORY_LIMIT + ")";
}

function recordConfigHistory(token = "", coalesce = false) {
  if (configHistoryApplying) return;
  const now = performance.now();
  const coalesced =
    coalesce &&
    token === configHistoryLastToken &&
    now - configHistoryLastAt < 350;

  if (!coalesced) {
    configUndoStack.push(configSnapshot());
    if (configUndoStack.length > CONFIG_HISTORY_LIMIT) {
      configUndoStack.shift();
    }
    configRedoStack.length = 0;
  }
  configHistoryLastToken = token;
  configHistoryLastAt = now;
  refreshConfigHistoryButtons();
}

function applyConfigHistory(snapshot, label) {
  configHistoryApplying = true;
  try {
    applyConfig(snapshot, {
      reloadSplat: false,
      consumeBlitOnLoad: false,
    });
    setConfigStatus(label);
  } finally {
    configHistoryApplying = false;
    configHistoryLastToken = "";
    configHistoryLastAt = -Infinity;
    refreshConfigHistoryButtons();
  }
}

function undoConfig() {
  const snapshot = configUndoStack.pop();
  if (!snapshot) return false;
  configRedoStack.push(configSnapshot());
  if (configRedoStack.length > CONFIG_HISTORY_LIMIT) configRedoStack.shift();
  applyConfigHistory(snapshot, "undo");
  return true;
}

function redoConfig() {
  const snapshot = configRedoStack.pop();
  if (!snapshot) return false;
  configUndoStack.push(configSnapshot());
  if (configUndoStack.length > CONFIG_HISTORY_LIMIT) configUndoStack.shift();
  applyConfigHistory(snapshot, "redo");
  return true;
}

function setSpecValue(spec, next) {
  const current = getSpecValue(spec);
  if (configValuesEqual(current, next)) return;
  recordConfigHistory(
    (spec.cpuOnly ? "cpu:" : "gpu:") +
      spec.key + ":" + (spec.index ?? ""),
    !spec.boolean && !spec.choices && !spec.text
  );

  if (spec.cpuOnly) {
    if (spec.index == null) cpuInput[spec.key] = next;
    else cpuInput[spec.key][spec.index] = next;

    if (
      spec.key === "telemetryUiEnabled" ||
      spec.key === "kernelsUiEnabled" ||
      spec.key === "cameraStatusEnabled" ||
      spec.key === "cameraSpeedHudEnabled" ||
      spec.key === "cameraCollisionHudEnabled" ||
      spec.key === "presetsPanelEnabled" ||
      spec.key === "systemsPanelEnabled"
    ) {
      applyDisplayVisibility();
      if (spec.key === "systemsPanelEnabled" && next) {
        refreshSystemsPanel();
      }
    }
    if (spec.key === "cameraOrbitEnabled") {
      setOrbitMode(next, { requestPointerLock: true });
      refreshCameraStatus();
    }
    if (spec.key === "cameraLockedEnabled") {
      setCameraLocked(next);
    }
    if (spec.key === "adaptiveFpsEnabled") {
      adaptiveRenderScale = null;
    }
    if (spec.key === "voxelMinimumSurfaceDepth") {
      const minimumDepth = Math.min(Math.max(Math.round(next), 0), 5);
      cpuInput.voxelMinimumSurfaceDepth = minimumDepth;
      if (minimumDepth > 0) {
        cpuInput.voxelRefinementEnabled = true;
        cpuInput.voxelRefinementDepth = Math.max(
          cpuInput.voxelRefinementDepth,
          minimumDepth
        );
        if (minimumDepth >= 2 && cpuInput.voxelGrandchildBudget === 0) {
          cpuInput.voxelGrandchildBudget = 8192;
        }
      }
      // Refinement edits affect the next explicit encode only.
      refreshControls();
    }
    if (
      spec.key === "uiFontSize" ||
      spec.key === "uiSliderWidth" ||
      spec.key.startsWith("uiTint")
    ) {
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
    } else if (spec.key === "splatDownloadOnLoad") {
      if (next) void ensureConfiguredSplatLoaded("download on load");
    } else if (spec.key === "splatEnabled") {
      if (next) void ensureConfiguredSplatLoaded("Gaussian render");
    } else if (spec.key === "splatSplitCompare") {
      if (next) {
        cpuInput.voxelPreviewEnabled = true;
        cpuInput.voxelSplitCompare = false;
        cpuInput.splatEnabled = true;
        cpuInput.splatVoxelizeEnabled = true;
        void ensureConfiguredSplatLoaded("Split Gaussian");
      }
    } else if (spec.key === "voxelSplitCompare") {
      if (next) cpuInput.splatSplitCompare = false;
    } else if (spec.key === "encoderStreaming") {
      // mode change does not encode
    } else if (spec.key === "fieldVoxelizeEnabled") {
      // Persistent source selection; encoding is an explicit action.
    } else if (spec.key === "splatVoxelizeEnabled") {
      splatSystem.setVoxelizeEnabled(false, false);
      if (next) void ensureConfiguredSplatLoaded("Gaussian TSDF");
    } else if (
      spec.key === "splatTranslation" ||
      spec.key === "splatRotation" ||
      spec.key === "splatScale" ||
      spec.key === "splatFlipY" ||
      spec.key === "splatVoxelIsoAlpha"
    ) {
      // Source parameter edits affect the next explicit encode only.
    }

    if (
      spec.key === "voxelRefinedParentWireframeEnabled" ||
      spec.key === "voxelChildBrickWireframeEnabled" ||
      spec.key === "voxelAdaptiveCellWireframeEnabled" ||
      spec.key === "voxelWireframeEnabled" ||
      spec.key === "voxelCellWireframeEnabled"
    ) {
      refreshControls();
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
  const next = spec.alpha
    ? [
        rgb[0],
        rgb[1],
        rgb[2],
        Array.isArray(current) && Number.isFinite(current[3])
          ? current[3]
          : 1,
      ]
    : Array.isArray(current) && current.length > 3
      ? [rgb[0], rgb[1], rgb[2], ...current.slice(3)]
      : [rgb[0], rgb[1], rgb[2]];
  setSpecValue(spec, next);
}

function preferredNumericRange(spec) {
  const key = String(spec.key ?? "");
  const isScale = key === "splatScale" ||
    (/Scale$/.test(key) && spec.index === 3) ||
    /(?:Emitter|Collector)(?:Mouse)?Scale$/.test(key);
  if (isScale) return [0, 1];
  if (/Rotation(?:Velocity)?$/.test(key) || /Rotation[A-C]$/.test(key) ||
      (/RotationScale$/.test(key) && spec.index !== 3) ||
      /(?:Emitter|Collector)(?:Mouse)?Rotation$/.test(key))
    return [-3.14, 3.14];
  if (/Position$|Translation$|TranslationScale$/.test(key) ||
      (/PositionScale$/.test(key) && spec.index !== 3))
    return [-0.5, 0.5];
  if (key === "particleEmitterVelocity" || key === "particleEmitterNoise")
    return [-1, 1];
  return null;
}

function applySavedNumericRanges(savedRanges) {
  const ranges = savedRanges && typeof savedRanges === "object" ? savedRanges : {};
  for (const record of controlInputs) {
    if (record.kind !== "number") continue;
    const value = Number(getSpecValue(record.spec));
    const preferred = preferredNumericRange(record.spec);
    const stored = ranges[specIdentity(record.spec)];
    record.min = Number.isFinite(stored?.min) ? stored.min
      : preferred ? preferred[0]
      : Number.isFinite(record.spec.min) ? record.spec.min : value - Math.max(Math.abs(value), 1);
    record.max = Number.isFinite(stored?.max) ? stored.max
      : preferred ? preferred[1]
      : Number.isFinite(record.spec.max) ? record.spec.max : value + Math.max(Math.abs(value), 1);
    if (Number.isFinite(value)) {
      record.min = Math.min(record.min, value);
      record.max = Math.max(record.max, value);
    }
    if (record.min >= record.max) record.max = record.min + 1;
  }
}

function syncNumericControl(record) {
  const value = Number(getSpecValue(record.spec));
  if (Number.isFinite(value)) {
    record.min = Math.min(record.min, value);
    record.max = Math.max(record.max, value);
  }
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
  const text = String(raw ?? "").trim();
  // Number("") is 0. Never let a temporarily blank numeric editor inject a
  // live zero into physics while the operator is replacing a value.
  if (text === "") return syncNumericControl(record);
  let value = Number(text);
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

function configDropdownPath(parentPath, name) {
  const segment = String(name ?? "").trim();
  return parentPath ? parentPath + "/" + segment : segment;
}

function configDropdownElements() {
  return controlFields.querySelectorAll("details[data-config-dropdown-path]");
}

function configDropdownStateSnapshot() {
  const state = {};
  for (const details of configDropdownElements()) {
    state[details.dataset.configDropdownPath] = details.open;
  }
  return state;
}

function applyConfigDropdownState(state) {
  if (!state || typeof state !== "object") return;
  for (const details of configDropdownElements()) {
    const key = details.dataset.configDropdownPath;
    if (typeof state[key] === "boolean") {
      details.open = state[key];
    }
  }
}

function collapseAllConfigDropdowns() {
  closePrecisionPanel();
  for (const details of configDropdownElements()) {
    details.open = false;
  }
}

function buildControls() {
  controlFields.textContent = "";
  controlInputs.length = 0;

  const appendSpecs = (parent, specs, parentPath) => {
    for (const spec of specs) {
      if (spec.subgroup) {
        const nested = document.createElement("details");
        nested.open = !!spec.open;
        nested.classList.add("subgroup");
        const dropdownPath = configDropdownPath(parentPath, spec.name);
        nested.dataset.configDropdownPath = dropdownPath;
        const summary = document.createElement("summary");
        summary.textContent = spec.name;
        nested.append(summary);
        appendSpecs(nested, spec.fields, dropdownPath);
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
        const active = !!getSpecValue(spec);
        button.textContent = "[" + (active ? spec.onLabel : spec.offLabel) + "]";
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
        button.addEventListener("click", () => {
          setSpecValue(spec, !getSpecValue(spec));
          refreshControls();
        });
        row.append(button);
        controlInputs.push({ kind: "boolean", spec, input: button });
      } else if (spec.color) {
        const widget = document.createElement("div");
        widget.className = "color-alpha-control control-widget";
        const input = document.createElement("input");
        input.type = "color";
        input.className = "color-control";
        input.value = colorHex(getSpecValue(spec));
        input.addEventListener("input", () => setColorSpec(spec, input.value));
        widget.append(input);

        let alpha = null;
        let alphaValue = null;
        if (spec.alpha) {
          alpha = document.createElement("input");
          alpha.type = "range";
          alpha.min = "0";
          alpha.max = "1";
          alpha.step = "0.01";
          alpha.className = "color-alpha-slider";
          const current = getSpecValue(spec);
          alpha.value = String(
            Array.isArray(current) && Number.isFinite(current[3])
              ? current[3]
              : 1
          );
          alphaValue = document.createElement("span");
          alphaValue.className = "color-alpha-value";
          alphaValue.textContent = "α " + Number(alpha.value).toFixed(2);
          alpha.addEventListener("input", () => {
            const currentValue = getSpecValue(spec);
            const next = Array.isArray(currentValue)
              ? [...currentValue]
              : [1, 1, 1, 1];
            while (next.length < 4) next.push(1);
            next[3] = Number(alpha.value);
            setSpecValue(spec, next);
            alphaValue.textContent =
              "α " + Number(alpha.value).toFixed(2);
          });
          widget.append(alpha, alphaValue);
        }

        row.append(widget);
        controlInputs.push({
          kind: "color",
          spec,
          input,
          alpha,
          alphaValue,
        });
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
          const choice = spec.choices.find(
            (candidate) => String(candidate.value) === input.value
          );
          setSpecValue(spec, choice ? choice.value : input.value);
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
        const preferred = preferredNumericRange(spec);
        const record = {
          kind: "number",
          spec,
          min: Math.min(preferred ? preferred[0] : Number.isFinite(spec.min) ? spec.min : value - extent, value),
          max: Math.max(preferred ? preferred[1] : Number.isFinite(spec.max) ? spec.max : value + extent, value),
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
        guardNumberInputWheel(minInput, controlScroll);
        guardNumberInputWheel(maxInput, controlScroll);
        guardNumberInputWheel(valueInput, controlScroll);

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
    details.classList.add("config-category");
    details.dataset.configCategory = group.name;
    const groupPath = configDropdownPath("", group.name);
    details.dataset.configDropdownPath = groupPath;
    const tintKey = UI_CATEGORY_TINT_KEYS[group.name];
    if (tintKey) {
      details.style.setProperty(
        "--fox-category-tint-rgb",
        uiTintRgbCss(cpuInput[tintKey])
      );
    }
    const summary = document.createElement("summary");
    summary.textContent = group.name;
    details.append(summary);
    appendSpecs(details, group.fields, groupPath);
    if (group.name === "diagnostics") {
      analysisPanel.dataset.configDropdownPath =
        configDropdownPath(groupPath, "tests");
      details.append(analysisPanel);
    }
    controlFields.append(details);
  }
}

function refreshControls() {
  const position = cpuInput.presetsPanelPosition;
  const maxX = Math.max(8, innerWidth - Math.min(420, innerWidth - 24) - 8);
  const presetLeft = Math.max(8, Math.min(maxX, position[0]));
  const presetTop = Math.max(8, Math.min(innerHeight - 40, position[1]));
  cpuInput.presetsPanelPosition = [presetLeft, presetTop];
  presetModal.style.left = presetLeft + "px";
  presetModal.style.top = presetTop + "px";
  if (presetModal.hidden === cpuInput.presetsPanelEnabled) {
    presetModal.hidden = !cpuInput.presetsPanelEnabled;
    if (cpuInput.presetsPanelEnabled) renderPresetList();
  }
  for (const record of controlInputs) {
    const { spec, input, kind } = record;
    if (kind === "boolean") {
      const active = !!getSpecValue(spec);
      input.textContent = "[" + (active ? spec.onLabel : spec.offLabel) + "]";
      input.classList.toggle("active", active);
      input.setAttribute("aria-pressed", String(active));
    } else if (kind === "color") {
      const value = getSpecValue(spec);
      if (document.activeElement !== input) {
        input.value = colorHex(value);
      }
      if (record.alpha && document.activeElement !== record.alpha) {
        const alpha =
          Array.isArray(value) && Number.isFinite(value[3])
            ? value[3]
            : 1;
        record.alpha.value = String(alpha);
        if (record.alphaValue) {
          record.alphaValue.textContent = "α " + alpha.toFixed(2);
        }
      }
    } else if (kind === "number") {
      if (![record.minInput, record.maxInput, record.slider, record.valueInput]
        .includes(document.activeElement)) {
        syncNumericControl(record);
      }
    } else if (document.activeElement !== input) {
      input.value = String(getSpecValue(spec));
    }
  }
  applyDisplayVisibility();
  if (!systemsPanel.hidden) refreshSystemsPanel();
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
controlsTitle.addEventListener("pointercancel", () => { panelDrag = null; });
controlsTitle.addEventListener("lostpointercapture", () => { panelDrag = null; });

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
  if (panelResize.resizeRight) {
    controlsPanel.style.width =
      Math.min(Math.max(panelResize.width + event.clientX - panelResize.startX, 320), window.innerWidth - controlsPanel.offsetLeft) + "px";
  }
  if (panelResize.resizeBottom) {
    controlsPanel.style.height =
      Math.min(Math.max(panelResize.height + event.clientY - panelResize.startY, 120), window.innerHeight - controlsPanel.offsetTop) + "px";
  }
});
controlsPanel.addEventListener("pointerup", (event) => {
  if (panelResize?.pointerId === event.pointerId) panelResize = null;
});
controlsPanel.addEventListener("pointercancel", () => { panelResize = null; });
controlsPanel.addEventListener("lostpointercapture", () => { panelResize = null; });

function effectMask() {
  let mask = 0;
  if (cpuInput.shadowsEnabled) mask |= EFFECT_SHADOWS;
  if (cpuInput.ambientOcclusionEnabled) mask |= EFFECT_AMBIENT_OCCLUSION;
  if (cpuInput.hazeEnabled) mask |= EFFECT_HAZE;
  if (cpuInput.marchEffortTintEnabled) mask |= EFFECT_FIELD;
  if (cpuInput.pbrShadingEnabled) mask |= EFFECT_MATERIAL;
  if (cpuInput.lightEnabled) mask |= EFFECT_LIGHT;
  if (cpuInput.diffuseEnabled) mask |= EFFECT_DIFFUSE;
  if (cpuInput.curvatureEnabled) mask |= EFFECT_CURVATURE;
  if (cpuInput.skyEnabled) mask |= EFFECT_SKY;
  if (cpuInput.lightFlareEnabled) mask |= EFFECT_LIGHT_FLARE;
  if (cpuInput.starsEnabled) mask |= EFFECT_STARS;
  if (cpuInput.diagnosticDepthEnabled) mask |= DIAGNOSTIC_DEPTH;
  if (cpuInput.diagnosticPositionEnabled) mask |= DIAGNOSTIC_POSITION;
  if (cpuInput.diagnosticNormalEnabled) mask |= DIAGNOSTIC_NORMAL;
  if (cpuInput.diagnosticComputeEnabled) mask |= DIAGNOSTIC_COMPUTE;
  if (cpuInput.diagnosticReverseEnabled) mask |= DIAGNOSTIC_REVERSE;
  return mask;
}

function packEffectiveConfig() {
  packConfig(state, packedConfig);

  // cameraPosition.w is otherwise unused. Store effect flags as an exact small
  // integer-valued f32 so the WGSL side can branch without consuming a new slot.
  const f32 = new Float32Array(packedConfig);
  f32[(CONFIG.cameraPosition >>> 2) + 3] = effectMask();

  // Animate the saved light position around the world origin without mutating
  // the editable seed position. Zero angular velocity is the off state.
  const tau = Math.PI * 2;
  const lightPhase = state.lightRotationVelocity.slice(0, 3).map((velocity) => {
    const raw = (Number(velocity) || 0) * state.time;
    return raw - tau * Math.trunc(raw / tau);
  });
  if (lightPhase.some((value) => Math.abs(value) > 1e-12)) {
    const animatedLight = rotateSplatEulerPoint(state.light, lightPhase);
    const lightOffset = CONFIG.light >>> 2;
    f32[lightOffset] = animatedLight[0];
    f32[lightOffset + 1] = animatedLight[1];
    f32[lightOffset + 2] = animatedLight[2];
  }
  return packedConfig;
}

function configSnapshot() {
  return {
    version: CONFIG_SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    gpu: {
      projection: {
        maxIterations: state.maxSteps,
        fovY: state.fovY,
        nearPlane: state.near,
        farPlane: state.far,
      },
      camera: {
        position: [...state.cameraPosition],
        forward: [...state.cameraForward],
      },
      fractal: {
        iterations: state.fractalIterations,
        rotationScale: [...state.fractalRotationScale],
        rotationAnimation: [...state.fractalRotationVelocity],
        translationScale: [...state.fractalTranslationScale],
      },
      implicitFunction: {
        map: state.implicitMap,
        // Only this explicit key sets the shared SDF iso-offset. Legacy
        // gpu.field.threshold and fractalB.rotationB[3] stay ignored.
        threshold: state.fractalBRotationB[3],
        fractalB: {
          iterations: state.fractalBIterations,
          rotationA: [...state.fractalBRotationA],
          rotationB: [...state.fractalBRotationB],
          rotationC: [...state.fractalBRotationC],
          translationScale: [...state.fractalBTranslationScale],
        },
        asteroid: {
          iterations: state.asteroidIterations,
          rotationScale: [...state.asteroidRotationScale],
          positionScale: [...state.asteroidPositionScale],
          foldWeight: [...state.asteroidFoldWeight],
          field: [...state.asteroidField],
        },
      },
      sceneTransform: {
        translationScale: [...state.sceneTranslationScale],
        rotation: [...state.sceneRotation],
        rotationAnimation: [...state.sceneRotationVelocity],
      },
      march: {
        hitEpsilon: state.march[0],
        normalEpsilon: state.march[1],
        safeStepMultiplier: state.march[2],
        maxStepLength: state.march[3],
      },
      light: {
        position: state.light.slice(0, 3),
        intensity: state.light[3],
        color: state.paletteA.slice(0, 3),
        flareSize: state.hazeColor[3],
        rotationAnimation: [...state.lightRotationVelocity],
      },
      material: {
        color: state.paletteB.slice(0, 3),
        roughness: state.render[3],
        refractiveIndex: state.paletteB[3],
        metallic: state.render[2],
        function: {
          active: state.materialFunctionControl[0] >= 0.5,
          weight: state.materialFunctionControl[1],
          coefficients: {
            sphere: [...state.materialFunctionSphere],
            cube: [...state.materialFunctionCube],
            bunny: [...state.materialFunctionBunny],
            fractal: [...state.materialFunctionFractal],
            fractalB: [...state.materialFunctionFractalB],
            asteroid: [...state.materialFunctionAsteroid],
          },
        },
      },
      voxelShading: {
        material: {
          color: state.voxelMaterial.slice(0, 3),
          refractiveIndex: state.voxelMaterial[3],
          roughness: state.voxelShading[0],
        },
        field: {
          density: state.voxelShading[1],
          color: state.voxelFieldColor.slice(0, 3),
        },
      },
      ambient: {
        intensity: state.atmosphere[0],
        color: state.ambientColor.slice(0, 3),
      },
      levels: {
        brightness: state.atmosphere[2],
        contrast: state.ambientColor[3],
        exposure: state.render[1],
        gamma: state.atmosphere[3],
        renderScale: state.render[0],
      },
      field: {
        tintSteps: state.field[0],
        hitSpread: state.field[1],
        normalSpread: state.field[2],
        shadowSpread: state.field[3],
        density: state.marchDifficulty[3],
        color: state.marchDifficulty.slice(0, 3),
      },
      haze: {
        density: state.atmosphere[1],
        color: state.hazeColor.slice(0, 3),
      },
      curvature: {
        weight: state.reserved[3],
        minimum: state.lightingExtra[0],
        maximum: state.lightingExtra[1],
        spread: state.lightingExtra[2],
      },
      occlusion: {
        ambientOcclusionStrength: state.reserved[1],
        ambientOcclusionSpread: state.reserved[2],
      },
      navigation: { collisionRadius: state.reserved[0] },
      sky: {
        stars: state.lightingExtra[3],
        starNumber: state.starControl[0],
        starScale: state.starControl[1],
        rotationAnimation: [...state.starRotationVelocity],
        fieldMultiplier: state.diagnostic[3],
      },
      diagnostic: {
        multiplier: state.diagnostic[0],
        minimum: state.diagnostic[1],
        maximum: state.diagnostic[2],
      },
    },
    cpu: {
      flipX: cpuInput.flipX,
      flipY: cpuInput.flipY,
      collision: {
        distanceField: cpuInput.collisionDistanceFieldEnabled,
        voxels: cpuInput.collisionVoxelsEnabled,
      },
      encoding: {
        streaming: cpuInput.encoderStreaming,
        blitOnLoad: cpuInput.encoderBlitOnLoad,
      },
      sources: {
        fieldRender: cpuInput.fieldRenderEnabled,
        fieldCullOutsideRenderVolume: cpuInput.fieldCullOutsideRenderVolume,
        fieldVoxelize: cpuInput.fieldVoxelizeEnabled,
      },
      motion: {
        acceleration: cpuInput.motionAcceleration,
        deceleration: cpuInput.motionDeceleration,
        gear: cpuInput.cameraSpeedGear,
        turboMultiplier: cpuInput.cameraTurboMultiplier,
      },
      effects: {
        light: cpuInput.lightEnabled,
        diffuse: cpuInput.diffuseEnabled,
        material: cpuInput.pbrShadingEnabled,
        curvature: cpuInput.curvatureEnabled,
        ambientOcclusion: cpuInput.ambientOcclusionEnabled,
        shadows: cpuInput.shadowsEnabled,
        field: cpuInput.marchEffortTintEnabled,
        haze: cpuInput.hazeEnabled,
        sky: cpuInput.skyEnabled,
        stars: cpuInput.starsEnabled,
        lightFlare: cpuInput.lightFlareEnabled,
        diagnosticDepth: cpuInput.diagnosticDepthEnabled,
        diagnosticPosition: cpuInput.diagnosticPositionEnabled,
        diagnosticNormal: cpuInput.diagnosticNormalEnabled,
        diagnosticCompute: cpuInput.diagnosticComputeEnabled,
        diagnosticReverse: cpuInput.diagnosticReverseEnabled,
      },
      voxel: {
        preview: cpuInput.voxelPreviewEnabled,
        splitCompare: cpuInput.voxelSplitCompare,
        wireframes: cpuInput.voxelWireframeEnabled,
        cellWireframes: cpuInput.voxelCellWireframeEnabled,
        cellSurfaceBand: cpuInput.voxelCellSurfaceBand,
        traversalMode: cpuInput.voxelTraversalMode,
        refinementEnabled: cpuInput.voxelRefinementEnabled,
        refinementThreshold: cpuInput.voxelRefinementThreshold,
        refinementBudget: cpuInput.voxelRefinementBudget,
        grandchildBudget: cpuInput.voxelGrandchildBudget,
        minimumSurfaceDepth: cpuInput.voxelMinimumSurfaceDepth,
        refinementDepth: cpuInput.voxelRefinementDepth,
        refinedParentWireframes: cpuInput.voxelRefinedParentWireframeEnabled,
        childBrickWireframes: cpuInput.voxelChildBrickWireframeEnabled,
        adaptiveCellWireframes: cpuInput.voxelAdaptiveCellWireframeEnabled,
        adaptiveWireframeXray: cpuInput.voxelAdaptiveWireframeXray,
        tint: [...cpuInput.voxelWireframeTint],
        sculpt: {
          enabled: cpuInput.sculptEnabled,
          add: cpuInput.sculptAdd,
          radius: cpuInput.sculptRadius,
        },
      },
      particles: {
        simulate: cpuInput.particleSimEnabled,
        physicsIntegration: cpuInput.particlePhysicsIntegrationEnabled,
        neighborhoodRebuild: cpuInput.particleNeighborhoodRebuildEnabled,
        simulationSpeed: cpuInput.particleSimulationSpeed,
        physicsPasses: cpuInput.particlePhysicsPasses,
        communicationPasses: cpuInput.particleCommunicationPasses,
        lightingPasses: cpuInput.particleLightingPasses,
        initializationMode: cpuInput.particleInitializationMode,
        initializationSettleFrames: cpuInput.particleInitializationSettleFrames,
        initializationLightingWarmupFrames: cpuInput.particleInitializationLightingWarmupFrames,
        render: cpuInput.particleRenderEnabled,
        splats: cpuInput.particleSplatsEnabled,
        edges: cpuInput.particleEdgesEnabled,
        renderEdgeCount: cpuInput.particleRenderEdgeCount,
        edgeOpacity: cpuInput.particleEdgeOpacity,
        edgeMaxLength: cpuInput.particleEdgeMaxLength,
        receiveShadows: cpuInput.particleShadowsEnabled,
        lighting: cpuInput.particleLightingEnabled,
        visualSmoothing: cpuInput.particleVisualSmoothing,
        colorSmoothing: cpuInput.particleColorSmoothing,
        haze: cpuInput.particleHaze,
        fluidInfluence: cpuInput.particleFluidInfluence,
        fluidVisual: cpuInput.particleFluidVisual,
        emission: {
          emit: cpuInput.particleEmit,
          collect: cpuInput.particleCollect,
          emitter: {
            showBounds: cpuInput.particleEmitterShowBounds,
            rate: cpuInput.particleEmitterRate, velocity: [...cpuInput.particleEmitterVelocity],
            noise: [...cpuInput.particleEmitterNoise], shape: cpuInput.particleEmitterShape,
            transform: {
              position: [...cpuInput.particleEmitterPosition],
              rotation: [...cpuInput.particleEmitterRotation],
              scale: [...cpuInput.particleEmitterScale],
            },
            mouse: {
              position: [...cpuInput.particleEmitterMousePosition],
              rotation: [...cpuInput.particleEmitterMouseRotation],
              scale: [...cpuInput.particleEmitterMouseScale],
            },
          },
          collector: {
            showBounds: cpuInput.particleCollectorShowBounds,
            method: cpuInput.particleCollectorMethod,
            collectionThreshold: cpuInput.particleCollectorThreshold,
            shape: cpuInput.particleCollectorShape,
            transform: {
              position: [...cpuInput.particleCollectorPosition],
              rotation: [...cpuInput.particleCollectorRotation],
              scale: [...cpuInput.particleCollectorScale],
            },
          },
        },
        implicitCollision: cpuInput.particleImplicitCollision,
        voxelCollision: cpuInput.particleVoxelCollision,
        count: cpuInput.particleCount,
        radius: cpuInput.particleRadius,
        neighborRadius: cpuInput.particleNeighborRadius,
        neighborCount: cpuInput.particleNeighborCount,
        localityMode: cpuInput.particleLocalityMode,
        localityVaryFrame: cpuInput.particleLocalityVaryFrame,
        q18PhaseShift: cpuInput.particleQ18PhaseShiftEnabled,
        localitySort: cpuInput.particleLocalitySortEnabled,
        localKnn: cpuInput.particleLocalKnnEnabled,
        neighborPersistence: cpuInput.particleNeighborPersistenceEnabled,
        neighborRelax: cpuInput.particleNeighborRelaxEnabled,
        neighborRelaxPasses: cpuInput.particleNeighborRelaxPasses,
        gravity: cpuInput.particleGravity,
        damping: cpuInput.particleDamping,
        restitution: cpuInput.particleRestitution,
        wallRestitution: cpuInput.particleWallRestitution,
        surfaceAttraction: cpuInput.particleSurfaceAttraction,
        graphCompression: cpuInput.particleGraphCompression,
        graphTension: cpuInput.particleGraphTension,
        graphNormalDamping: cpuInput.particleGraphNormalDamping,
        bondLength: cpuInput.particleBondLength,
        graphCrystal: cpuInput.particleGraphCrystal,
        graphBondStrength: cpuInput.particleGraphBondStrength,
        graphCrystalSpacing: cpuInput.particleGraphCrystalSpacing,
        graphHierarchyStrength: cpuInput.particleGraphHierarchyStrength,
        valenceMode: cpuInput.particleValenceMode,
        valenceInterpolant: cpuInput.particleValenceInterpolant,
        valenceWeight: cpuInput.particleValenceWeight,
        valenceWidth: cpuInput.particleValenceWidth,
        valenceStiffness: cpuInput.particleValenceStiffness,
        valenceCutoff: cpuInput.particleValenceCutoff,
        valenceInertia: cpuInput.particleValenceInertia,
        valenceSpinDamping: cpuInput.particleValenceSpinDamping,
        valenceCooperativeStrength: cpuInput.particleValenceCooperativeStrength,
        valenceCooperativeExponent: cpuInput.particleValenceCooperativeExponent,
        valenceBondGrowth: cpuInput.particleValenceBondGrowth,
        valenceBondDecay: cpuInput.particleValenceBondDecay,
        valenceLegacyGeometry: cpuInput.particleValenceLegacyGeometry,
        valenceTorsionRatio: cpuInput.particleValenceTorsionRatio,
        valenceGrainWidth: cpuInput.particleValenceGrainWidth,
        valenceGrainSpinDamping: cpuInput.particleValenceGrainSpinDamping,
        valenceGrainInfluence: cpuInput.particleValenceGrainInfluence,
        communication: cpuInput.particleCommunicationEnabled,
        agentRate: cpuInput.particleAgentRate,
        agentSelfWeight: cpuInput.particleAgentSelfWeight,
        agentSource: cpuInput.particleAgentSource,
        agentLoss: cpuInput.particleAgentLoss,
        agentInjection: cpuInput.particleAgentInjectionEnabled,
        agentInjectionColor: [...cpuInput.particleAgentInjectionColor],
        agentInjectionAmount: cpuInput.particleAgentInjectionAmount,
        agentInjectionRadius: cpuInput.particleAgentInjectionRadius,
        lightIntensity: cpuInput.particleLightIntensity,
        lightTransport: cpuInput.particleLightTransport,
        lightAbsorption: cpuInput.particleLightAbsorption,
        lightBoundaryGain: cpuInput.particleLightBoundaryGain,
        lightSmoothing: cpuInput.particleLightSmoothing,
        roughness: cpuInput.particleRoughness,
        refractiveIndex: cpuInput.particleRefractiveIndex,
        ambientLight: cpuInput.particleAmbientLight,
        mouseInjection: cpuInput.particleMouseInjectionEnabled,
        mouseRadius: cpuInput.particleMouseCapsuleRadius,
        mouseRestitution: cpuInput.particleMouseCapsuleRestitution,
        mouseVelocity: cpuInput.particleMouseCapsuleVelocity,
        renderMode: cpuInput.particleRenderMode,
        color: [...cpuInput.particleColor],
        velocityOpacity: cpuInput.particleVelocityOpacity,
        velocityGain: cpuInput.particleVelocityGain,
        velocityMinimum: cpuInput.particleVelocityMinimum,
        velocityMaximum: cpuInput.particleVelocityMaximum,
        velocityReverse: cpuInput.particleVelocityReverse,
        directionOpacity: cpuInput.particleDirectionOpacity,
        directionGain: cpuInput.particleDirectionGain,
        deltaOpacity: cpuInput.particleDeltaOpacity,
        deltaGain: cpuInput.particleDeltaGain,
        deltaMinimum: cpuInput.particleDeltaMinimum,
        deltaMaximum: cpuInput.particleDeltaMaximum,
        deltaReverse: cpuInput.particleDeltaReverse,
        densityOpacity: cpuInput.particleDensityOpacity,
        densityGain: cpuInput.particleDensityGain,
        densityPower: cpuInput.particleDensityPower,
        densityMinimum: cpuInput.particleDensityMinimum,
        densityMaximum: cpuInput.particleDensityMaximum,
        densityReverse: cpuInput.particleDensityReverse,
        bondOrderPalette: cpuInput.particleBondOrderPalette,
        bondOrderMinimum: cpuInput.particleBondOrderMinimum,
        bondOrderMaximum: cpuInput.particleBondOrderMaximum,
        bondOrderGain: cpuInput.particleBondOrderGain,
        bondOrderReverse: cpuInput.particleBondOrderReverse,
        grainOrderPalette: cpuInput.particleGrainOrderPalette,
        grainOrderMinimum: cpuInput.particleGrainOrderMinimum,
        grainOrderMaximum: cpuInput.particleGrainOrderMaximum,
        grainOrderGain: cpuInput.particleGrainOrderGain,
        grainOrderReverse: cpuInput.particleGrainOrderReverse,
      },
      fluid: {
        simulate: cpuInput.fluidSimEnabled,
        resolution: cpuInput.fluidResolution,
        render: cpuInput.fluidRenderEnabled,
        testRender: cpuInput.fluidTestRenderEnabled,
        depthOcclusion: cpuInput.fluidDepthOcclusionEnabled,
        mouseInjection: cpuInput.fluidMouseInjectionEnabled,
        implicitCollision: cpuInput.fluidImplicitCollision,
        voxelCollision: cpuInput.fluidVoxelCollision,
        wrapBounds: cpuInput.fluidWrapBounds,
        laminarEnabled: cpuInput.fluidLaminarEnabled,
        multigrid: cpuInput.fluidMultigridEnabled,
        pressureIterations: cpuInput.fluidPressureIterations,
        acousticSubsteps: cpuInput.fluidAcousticSubsteps,
        dtScale: cpuInput.fluidDtScale,
        velocityDissipation: cpuInput.fluidVelocityDissipation,
        dyeDissipation: cpuInput.fluidDyeDissipation,
        vorticity: cpuInput.fluidVorticity,
        rayForce: cpuInput.fluidRayForce,
        rayDye: cpuInput.fluidRayDye,
        injectionRadius: cpuInput.fluidInjectionRadius,
        laminarStrength: cpuInput.fluidLaminarStrength,
        laminarDirection: [...cpuInput.fluidLaminarDirection],
        laminarDye: cpuInput.fluidLaminarDye,
        acousticDt: cpuInput.fluidAcousticDt,
        acousticC2: cpuInput.fluidAcousticC2,
        acousticDamp: cpuInput.fluidAcousticDamp,
        acousticNormK: cpuInput.fluidAcousticNormK,
        acousticAdvectBlend: cpuInput.fluidAcousticAdvectBlend,
        acousticVelocityDissipation:
          cpuInput.fluidAcousticVelocityDissipation,
        acousticRayUGain: cpuInput.fluidAcousticRayUGain,
        acousticRayVGain: cpuInput.fluidAcousticRayVGain,
        acousticToFluidForce: cpuInput.fluidAcousticToFluidForce,
        acousticToFluidDye: cpuInput.fluidAcousticToFluidDye,
        collisionBounce: cpuInput.fluidCollisionBounce,
        collisionAbsorption: cpuInput.fluidCollisionAbsorption,
        collisionThickness: cpuInput.fluidCollisionThickness,
        dyeEnabled: cpuInput.fluidDyeEnabled,
        pressureEnabled: cpuInput.fluidPressureEnabled,
        uvEnabled: cpuInput.fluidUvEnabled,
        velocityEnabled: cpuInput.fluidVelocityEnabled,
        vorticityEnabled: cpuInput.fluidVorticityEnabled,
        densityGain: cpuInput.fluidDensityGain,
        pressureOpacity: cpuInput.fluidPressureOpacity,
        pressureGain: cpuInput.fluidPressureGain,
        uvOpacity: cpuInput.fluidUvOpacity,
        uvGain: cpuInput.fluidUvGain,
        velocityOpacity: cpuInput.fluidVelocityOpacity,
        velocityGain: cpuInput.fluidVelocityGain,
        velocityReverse: cpuInput.fluidVelocityReverse,
        vorticityOpacity: cpuInput.fluidVorticityOpacity,
        vorticityGain: cpuInput.fluidVorticityGain,
        vorticityReverse: cpuInput.fluidVorticityReverse,
        vorticityMinimum: cpuInput.fluidVorticityMinimum,
        vorticityMaximum: cpuInput.fluidVorticityMaximum,
        colorLow: [...cpuInput.fluidColorLow],
        colorDye: [...cpuInput.fluidColorDye],
        colorSpeed: [...cpuInput.fluidColorSpeed],
        colorAcousticU: [...cpuInput.fluidColorAcousticU],
        colorAcousticV: [...cpuInput.fluidColorAcousticV],
        colorPressureNegative: [...cpuInput.fluidColorPressureNegative],
        colorPressurePositive: [...cpuInput.fluidColorPressurePositive],
      },
      splat: {
        sourceUrl: cpuInput.splatSourceUrl,
        enabled: cpuInput.splatEnabled,
        voxelize: cpuInput.splatVoxelizeEnabled,
        downloadOnLoad: cpuInput.splatDownloadOnLoad,
        splitCompare: cpuInput.splatSplitCompare,
        depthOcclusion: cpuInput.splatDepthOcclusionEnabled,
        cullToEncoding: cpuInput.splatCullToEncodingEnabled,
        opacity: cpuInput.splatOpacity,
        renderScale: cpuInput.splatRenderScale,
        sortHz: cpuInput.splatSortHz,
        nearFadeDistance: cpuInput.splatNearFadeDistance,
        voxelIsoAlpha: cpuInput.splatVoxelIsoAlpha,
        translation: [...cpuInput.splatTranslation],
        rotation: [...cpuInput.splatRotation],
        scale: cpuInput.splatScale,
        flipYAxis: cpuInput.splatFlipY,
        scaleSpace: "normalized",
      },
      telemetryUi: cpuInput.telemetryUiEnabled,
      bitmapDiagnostics: {
        fontmap: cpuInput.bitmapFontmapEnabled,
        particleNeighborhood: cpuInput.bitmapParticleNeighborhoodEnabled,
        drawDistance: cpuInput.bitmapDrawDistance,
      },
      cameraStatus: cpuInput.cameraStatusEnabled,
      cameraSpeedHud: cpuInput.cameraSpeedHudEnabled,
      cameraCollisionHud: cpuInput.cameraCollisionHudEnabled,
      presetsPanel: cpuInput.presetsPanelEnabled,
      presetsPanelPosition: [...cpuInput.presetsPanelPosition],
      sceneGuides: Object.fromEntries(["sceneCubeEnabled","sceneCubeColor","sceneGridEnabled","sceneGridColor","sceneGridResolution","sceneGridFade"].map(key => [key, cpuInput[key]])),
      xyzCapture: {
        resolution: cpuInput.xyzCaptureResolution,
        coverageThreshold: cpuInput.xyzCoverageThreshold,
        surfaceAlphaThreshold: cpuInput.xyzSurfaceAlphaThreshold,
        tsdfTruncationCells: cpuInput.xyzTsdfTruncationCells,
        accumulate: cpuInput.xyzAccumulateEnabled,
      },
      kernelsUi: cpuInput.kernelsUiEnabled,
      demo: {
        onReload: cpuInput.demoModeOnReload,
        durationSeconds: cpuInput.demoDurationSeconds,
      },
      adaptiveFps: {
        enabled: cpuInput.adaptiveFpsEnabled,
        target: cpuInput.adaptiveFpsTarget,
        minimum: cpuInput.adaptiveFpsMinScale,
      },
    },
    ui: {
      panel: panelGeometrySnapshot(),
      fontSize: cpuInput.uiFontSize,
      sliderWidth: cpuInput.uiSliderWidth,
      tints: {
        view: [...cpuInput.uiTintView],
        data: [...cpuInput.uiTintData],
        rendering: [...cpuInput.uiTintRendering],
        simulation: [...cpuInput.uiTintSimulation],
        display: [...cpuInput.uiTintDisplay],
        diagnostics: [...cpuInput.uiTintDiagnostics],
      },
      systems: cpuInput.systemsPanelEnabled,
      expertMode: cpuInput.expertModeEnabled,
      dropdowns: configDropdownStateSnapshot(),
      numericRanges: Object.fromEntries(controlInputs
        .filter((record) => record.kind === "number")
        .map((record) => [specIdentity(record.spec), {
          min: record.min, max: record.max,
        }])),
    },
  };
}

function migrateV1ToV2(document) {
  const defaults = createDefaultState();
  const legacy = document.state ?? document.gpu ?? document;

  const projection = {
    maxIterations: legacy.maxSteps ?? defaults.maxSteps,
    fovY: legacy.fovY ?? defaults.fovY,
    nearPlane: legacy.near ?? defaults.near,
    farPlane: legacy.far ?? defaults.far,
  };

  const cameraPosition = Array.isArray(legacy.cameraPosition)
    ? legacy.cameraPosition
    : defaults.cameraPosition;
  const cameraForward = Array.isArray(legacy.cameraForward)
    ? legacy.cameraForward
    : defaults.cameraForward;
  const rotationScale = Array.isArray(legacy.fractalRotationScale)
    ? legacy.fractalRotationScale
    : defaults.fractalRotationScale;
  const translationScale = Array.isArray(legacy.fractalTranslationScale)
    ? legacy.fractalTranslationScale
    : defaults.fractalTranslationScale;
  const march = Array.isArray(legacy.march) ? legacy.march : defaults.march;
  const light = Array.isArray(legacy.light) ? legacy.light : defaults.light;
  const paletteA = Array.isArray(legacy.paletteA) ? legacy.paletteA : defaults.paletteA;
  const paletteB = Array.isArray(legacy.paletteB) ? legacy.paletteB : defaults.paletteB;
  const atmosphere = Array.isArray(legacy.atmosphere) ? legacy.atmosphere : defaults.atmosphere;
  const render = Array.isArray(legacy.render) ? legacy.render : defaults.render;
  const fieldState = Array.isArray(legacy.field) ? legacy.field : defaults.field;
  const reserved = Array.isArray(legacy.reserved) ? legacy.reserved : defaults.reserved;

  // v1 treated render.z/w as reserved. v2 assigns them metallic/roughness,
  // so old saves intentionally receive sane material defaults here.
  return {
    version: 2,
    savedAt: document.savedAt ?? null,
    gpu: {
      projection,
      camera: {
        position: [...cameraPosition],
        forward: [...cameraForward],
      },
      fractal: {
        rotationScale: [...rotationScale],
        translationScale: [...translationScale],
      },
      march: {
        hitEpsilon: march[0] ?? defaults.march[0],
        normalEpsilon: march[1] ?? defaults.march[1],
        safeStepMultiplier: march[2] ?? defaults.march[2],
        maxStepLength: march[3] ?? defaults.march[3],
      },
      light: {
        direction: [light[0], light[1], light[2]],
        intensity: light[3] ?? defaults.light[3],
      },
      paletteA: [...paletteA],
      paletteB: [...paletteB],
      atmosphere: {
        ambient: atmosphere[0] ?? defaults.atmosphere[0],
        hazeDensity: atmosphere[1] ?? defaults.atmosphere[1],
        brightness: atmosphere[2] ?? defaults.atmosphere[2],
        gamma: atmosphere[3] ?? defaults.atmosphere[3],
      },
      render: {
        scale: render[0] ?? defaults.render[0],
        exposure: render[1] ?? defaults.render[1],
        metallic: 0.0,
        roughness: 0.6,
      },
      field: {
        tintSteps: 192,
        hitPixelFootprintMultiplier: fieldState[1] ?? defaults.field[1],
        normalPixelFootprintMultiplier: fieldState[2] ?? defaults.field[2],
        reservedW: fieldState[3] ?? defaults.field[3],
      },
      navigation: {
        collisionRadius: reserved[0] ?? defaults.reserved[0],
        reservedY: reserved[1] ?? defaults.reserved[1],
        reservedZ: reserved[2] ?? defaults.reserved[2],
        reservedW: reserved[3] ?? defaults.reserved[3],
      },
    },
    cpu: {
      flipX: document.cpu?.flipX ?? document.cpuInput?.flipX ?? false,
      flipY: document.cpu?.flipY ?? document.cpuInput?.flipY ?? false,
      cameraSpeed: document.cpu?.cameraSpeed ?? 0.55,
    },
  };
}

function migrateV2ToV3(document) {
  return {
    ...document,
    version: 3,
    cpu: {
      ...(document.cpu ?? {}),
      collisionEnabled: document.cpu?.collisionEnabled ?? false,
    },
  };
}

function migrateV3ToV4(document) {
  const gpu = document.gpu ?? {};
  const fieldState = gpu.field ?? {};
  const navigation = gpu.navigation ?? {};
  const occlusion = gpu.occlusion ?? {};
  const marchDifficulty = gpu.marchDifficulty ?? {};

  return {
    ...document,
    version: 4,
    gpu: {
      ...gpu,
      field: {
        ...fieldState,
        shadowPixelFootprintMultiplier: 0.5,
      },
      navigation: {
        collisionRadius: navigation.collisionRadius ?? 0.002,
      },
      occlusion: {
        ambientOcclusionStrength: 0.35,
        ambientOcclusionPixelFootprintMultiplier: 1.0,
        shadowStrength: 0.8,
      },
    },
  };
}

function migrateV4ToV5(document) {
  return {
    ...document,
    version: 5,
    cpu: {
      ...(document.cpu ?? {}),
      effects: {
        shadows: document.cpu?.effects?.shadows ?? true,
        ambientOcclusion: document.cpu?.effects?.ambientOcclusion ?? true,
        haze: document.cpu?.effects?.haze ?? true,
        marchEffortTint: document.cpu?.effects?.marchEffortTint ?? true,
      },
    },
  };
}

function migrateV5ToV6(document) {
  return {
    ...document,
    version: 6,
    cpu: {
      ...(document.cpu ?? {}),
      effects: {
        ...(document.cpu?.effects ?? {}),
        pbrShading: document.cpu?.effects?.pbrShading ?? true,
        whiteAlbedo: document.cpu?.effects?.whiteAlbedo ?? false,
      },
    },
  };
}

function migrateV6ToV7(document) {
  return {
    ...document,
    version: 7,
    gpu: {
      ...(document.gpu ?? {}),
      marchDifficulty: {
        color: document.gpu?.marchDifficulty?.color ?? [0.04, 0.012, 0.0],
        skyMultiplier: document.gpu?.marchDifficulty?.skyMultiplier ?? 3.0,
      },
    },
  };
}

function migrateV7ToV8(document) {
  return {
    ...document,
    version: 8,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        preview: document.cpu?.voxel?.preview ?? false,
        splitCompare: document.cpu?.voxel?.splitCompare ?? true,
      },
    },
  };
}

function migrateV8ToV9(document) {
  return {
    ...document,
    version: 9,
    gpu: {
      ...(document.gpu ?? {}),
      light: {
        ...(document.gpu?.light ?? {}),
        shadowAmbientInfluence:
          document.gpu?.light?.shadowAmbientInfluence ?? 0.5,
      },
    },
  };
}

function migrateV9ToV10(document) {
  return {
    ...document,
    version: 10,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        wireframes: document.cpu?.voxel?.wireframes ?? false,
      },
    },
  };
}

function migrateV10ToV11(document) {
  return {
    ...document,
    version: 11,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        tint: Array.isArray(document.cpu?.voxel?.tint)
          ? document.cpu.voxel.tint
          : [1, 1, 1],
      },
    },
  };
}

function migrateV11ToV12(document) {
  return {
    ...document,
    version: 12,
    gpu: {
      ...(document.gpu ?? {}),
      fractal: {
        ...(document.gpu?.fractal ?? {}),
        rotationOfRotationVelocity:
          document.gpu?.fractal?.rotationOfRotationVelocity ?? [0, 0, 0, 0],
      },
    },
  };
}

function migrateV12ToV13(document) {
  return {
    ...document,
    version: 13,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        cellWireframes: document.cpu?.voxel?.cellWireframes ?? false,
      },
    },
  };
}

function migrateV13ToV14(document) {
  return {
    ...document,
    version: 14,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        cellSurfaceBand: document.cpu?.voxel?.cellSurfaceBand ?? 0,
      },
    },
  };
}

function migrateV14ToV15(document) {
  return {
    ...document,
    version: 15,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        traversalMode: document.cpu?.voxel?.traversalMode ?? 0,
      },
    },
  };
}

function migrateV15ToV16(document) {
  return {
    ...document,
    version: 16,
    gpu: {
      ...(document.gpu ?? {}),
      sceneTransform: {
        translationScale: document.gpu?.sceneTransform?.translationScale ??
          [0, 0, 0, 1],
        rotation: document.gpu?.sceneTransform?.rotation ??
          [0, 0, 0, 0],
      },
    },
  };
}

function migrateV16ToV17(document) {
  return {
    ...document, version: 17,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        refinementEnabled: document.cpu?.voxel?.refinementEnabled ?? false,
        refinementThreshold: document.cpu?.voxel?.refinementThreshold ?? 0.15,
        refinementBudget: document.cpu?.voxel?.refinementBudget ?? 192,
      },
    },
  };
}

function migrateV17ToV18(document) {
  return {
    ...document,
    version: 18,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        refinedParentWireframes: document.cpu?.voxel?.refinedParentWireframes ?? false,
        childBrickWireframes: document.cpu?.voxel?.childBrickWireframes ?? false,
      },
    },
  };
}

function migrateV18ToV19(document) {
  return {
    ...document,
    version: 19,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        adaptiveWireframeXray: document.cpu?.voxel?.adaptiveWireframeXray ?? true,
      },
    },
  };
}

function migrateV19ToV20(document) {
  const previousBudget = document.cpu?.voxel?.refinementBudget;
  return {
    ...document,
    version: 20,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        // v19 could never exceed 192. Treat that exact ceiling as the old
        // default/cap and lift it; preserve intentionally smaller budgets.
        refinementBudget:
          previousBudget == null || previousBudget === 192
            ? 1024
            : previousBudget,
      },
    },
  };
}

function migrateV20ToV21(document) {
  const previousBudget = document.cpu?.voxel?.refinementBudget;
  return {
    ...document,
    version: 21,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        // v20 budgets counted refined parents, each of which forced eight
        // child bricks. v21 budgets physical child bricks directly, so
        // multiply by eight to preserve the same memory ceiling.
        refinementBudget:
          previousBudget == null
            ? 8192
            : Math.min(previousBudget * 8, 8192),
      },
    },
  };
}

function migrateV21ToV22(document) {
  return {
    ...document,
    version: 22,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        grandchildBudget: document.cpu?.voxel?.grandchildBudget ?? 0,
      },
    },
  };
}

function migrateV22ToV23(document) {
  return {
    ...document,
    version: 23,
    cpu: {
      ...(document.cpu ?? {}),
      voxel: {
        ...(document.cpu?.voxel ?? {}),
        refinementDepth: document.cpu?.voxel?.refinementDepth ?? 2,
      },
    },
  };
}

function migrateV23ToV24(document) {
  const gpu = document.gpu ?? {};
  const cpu = document.cpu ?? {};
  const effects = cpu.effects ?? {};
  const oldLight = gpu.light ?? {};
  const oldAtmosphere = gpu.atmosphere ?? {};
  const oldRender = gpu.render ?? {};
  const oldField = gpu.field ?? {};
  const oldOcclusion = gpu.occlusion ?? {};
  const oldDifficulty = gpu.marchDifficulty ?? {};
  const materialColor = Array.isArray(gpu.paletteB)
    ? gpu.paletteB.slice(0, 3)
    : [0.76, 0.70, 0.42];
  const materialIntensity =
    Array.isArray(gpu.paletteB) && Number.isFinite(gpu.paletteB[3])
      ? gpu.paletteB[3] : 1.0;

  return {
    ...document,
    version: 24,
    gpu: {
      ...gpu,
      light: {
        position: [-4.0, 8.0, -4.0],
        intensity: oldLight.intensity ?? 2.2,
        color: [1.0, 0.95, 0.82],
        flareSize: 0.035,
      },
      material: {
        color: materialColor,
        intensity: materialIntensity,
        metallic: oldRender.metallic ?? 0.0,
        roughness: oldRender.roughness ?? 0.6,
      },
      ambient: {
        intensity: oldAtmosphere.ambient ?? 0.055,
        color: [1.0, 1.0, 1.0],
      },
      levels: {
        brightness: oldAtmosphere.brightness ?? 1.0,
        contrast: 1.0,
        exposure: oldRender.exposure ?? 1.0,
        gamma: oldAtmosphere.gamma ?? 1.9,
        renderScale: oldRender.scale ?? 0.65,
      },
      field: {
        threshold: oldField.threshold ?? 0.0,
        hitSpread: oldField.hitPixelFootprintMultiplier ?? 0.05,
        normalSpread: oldField.normalPixelFootprintMultiplier ?? 0.5,
        shadowSpread: oldField.shadowPixelFootprintMultiplier ?? 0.5,
        density: 1.0,
        color: oldDifficulty.color ?? [0.04, 0.012, 0.0],
      },
      haze: {
        density: oldAtmosphere.hazeDensity ?? 0.08,
        color: [0.028, 0.045, 0.075],
      },
      curvature: {
        weight: 0.65,
        minimum: 0.0,
        maximum: 1.0,
        spread: 0.75,
      },
      occlusion: {
        ambientOcclusionStrength:
          oldOcclusion.ambientOcclusionStrength ?? 0.35,
        ambientOcclusionSpread:
          oldOcclusion.ambientOcclusionPixelFootprintMultiplier ?? 1.0,
      },
      navigation: {
        collisionRadius: gpu.navigation?.collisionRadius ?? 0.002,
      },
      sky: {
        stars: 0.75,
        fieldMultiplier: oldDifficulty.skyMultiplier ?? 3.0,
      },
      diagnostic: {
        multiplier: 1.0,
        minimum: 0.0,
        maximum: 1.0,
      },
    },
    cpu: {
      ...cpu,
      motion: {
        acceleration: cpu.motion?.acceleration ?? 8.0,
        deceleration: cpu.motion?.deceleration ?? 10.0,
        gear: nearestCameraSpeedGear(cpu.cameraSpeed ?? cpu.motion?.speed ?? CAMERA_SPEED_GEARS[2]),
        turboMultiplier: cpu.motion?.turboMultiplier ?? 4,
      },
      effects: {
        albedo: effects.whiteAlbedo === true ? false : true,
        diffuse: true,
        ambient: true,
        material: effects.pbrShading ?? true,
        curvature: false,
        ambientOcclusion: effects.ambientOcclusion ?? true,
        shadows: effects.shadows ?? true,
        field: effects.marchEffortTint ?? true,
        haze: effects.haze ?? true,
        sky: true,
        lightFlare: true,
        diagnosticDepth: false,
        diagnosticPosition: false,
        diagnosticNormal: false,
        diagnosticCompute: false,
        diagnosticReverse: false,
      },
      telemetryUi: true,
    },
    ui: { panel: document.ui?.panel ?? null },
  };
}

function migrateV24ToV25(document) {
  return {
    ...document,
    version: 25,
    cpu: {
      ...(document.cpu ?? {}),
      splat: {
        sourceUrl: "",
        enabled: false,
        voxelize: false,
        opacity: 1,
        translation: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: 1,
      },
    },
  };
}

function migrateV25ToV26(document) {
  return {
    ...document,
    version: 26,
    gpu: {
      ...(document.gpu ?? {}),
      fractal: {
        ...(document.gpu?.fractal ?? {}),
        iterations: 32,
      },
    },
  };
}

function migrateV26ToV27(document) {
  const oldScale = document.cpu?.splat?.scale;
  const scale = Array.isArray(oldScale)
    ? oldScale.slice(0, 3)
    : [oldScale ?? 1, oldScale ?? 1, oldScale ?? 1];
  while (scale.length < 3) scale.push(scale[scale.length - 1] ?? 1);
  return {
    ...document,
    version: 27,
    cpu: {
      ...(document.cpu ?? {}),
      splat: {
        ...(document.cpu?.splat ?? {}),
        scale,
        renderScale: document.cpu?.splat?.renderScale ?? 0.6,
        voxelIsoAlpha: document.cpu?.splat?.voxelIsoAlpha ?? 0.2,
      },
    },
  };
}

function migrateV27ToV28(document) {
  return {
    ...document,
    version: 28,
    cpu: {
      ...(document.cpu ?? {}),
      sources: {
        fieldRender: document.cpu?.sources?.fieldRender ?? true,
        fieldVoxelize: document.cpu?.sources?.fieldVoxelize ?? true,
      },
    },
  };
}

function migrateV28ToV29(document) {
  return {
    ...document,
    version: 29,
    ui: {
      ...(document.ui ?? {}),
      fontSize: document.ui?.fontSize ?? 12,
      sliderWidth: document.ui?.sliderWidth ?? 82,
    },
  };
}

function migrateV29ToV30(document) {
  return {
    ...document,
    version: 30,
    cpu: {
      ...(document.cpu ?? {}),
      splat: {
        ...(document.cpu?.splat ?? {}),
        sortHz: document.cpu?.splat?.sortHz ?? 30,
      },
    },
  };
}

function migrateV30ToV31(document) {
  return {
    ...document,
    version: 31,
    cpu: {
      ...(document.cpu ?? {}),
      particles: {
        simulate: document.cpu?.particles?.simulate ?? false,
        render: document.cpu?.particles?.render ?? false,
        splats: document.cpu?.particles?.splats ?? true,
        edges: document.cpu?.particles?.edges ?? false,
        implicitCollision:
          document.cpu?.particles?.implicitCollision ?? true,
        voxelCollision:
          document.cpu?.particles?.voxelCollision ?? false,
        count: document.cpu?.particles?.count ?? 262144,
        radius: document.cpu?.particles?.radius ?? 0.002,
        neighborRadius:
          document.cpu?.particles?.neighborRadius ?? 0.015,
        neighborCount:
          document.cpu?.particles?.neighborCount ?? 16,
        gravity: document.cpu?.particles?.gravity ?? 0,
        damping: document.cpu?.particles?.damping ?? 0.05,
        restitution: document.cpu?.particles?.restitution ?? 0.5,
        flow: document.cpu?.particles?.flow ?? 0.2,
        pointSize: document.cpu?.particles?.pointSize ?? 2,
      },
    },
  };
}

function migrateV31ToV32(document) {
  return {
    ...document,
    version: 32,
    cpu: {
      ...(document.cpu ?? {}),
      splat: {
        ...(document.cpu?.splat ?? {}),
        nearFadeDistance:
          document.cpu?.splat?.nearFadeDistance ?? 0.05,
      },
    },
  };
}

function migrateV32ToV33(document) {
  return {
    ...document,
    version: 33,
    cpu: {
      ...(document.cpu ?? {}),
      particles: {
        ...(document.cpu?.particles ?? {}),
        rain: document.cpu?.particles?.rain ?? false,
      },
    },
  };
}

function migrateV33ToV34(document) {
  return {
    ...document,
    version: 34,
    cpu: {
      ...(document.cpu ?? {}),
      fluid: {
        ...(document.cpu?.fluid ?? {}),
      },
    },
  };
}

function migrateV34ToV35(document) {
  return {
    ...document,
    version: 35,
  };
}

function migrateV35ToV36(document) {
  const fractal = document.gpu?.fractal ?? {};
  return {
    ...document,
    version: 36,
    gpu: {
      ...(document.gpu ?? {}),
      fractal: {
        ...fractal,
        rotationAnimation:
          fractal.rotationAnimation ??
          fractal.rotationOfRotationVelocity,
      },
    },
  };
}

function migrateV36ToV37(document) {
  return {
    ...document,
    version: 37,
    ui: {
      ...(document.ui ?? {}),
      tints: {
        view: document.ui?.tints?.view ?? [0.38, 0.68, 1.0],
        data: document.ui?.tints?.data ?? [0.38, 0.92, 0.64],
        rendering: document.ui?.tints?.rendering ?? [1.0, 0.68, 0.30],
        simulation: document.ui?.tints?.simulation ?? [0.82, 0.48, 1.0],
        display: document.ui?.tints?.display ?? [0.30, 0.86, 0.96],
        diagnostics: document.ui?.tints?.diagnostics ?? [1.0, 0.40, 0.42],
      },
    },
  };
}

function migrateV37ToV38(document) {
  const gpu = document.gpu ?? {};
  const implicitFunction = gpu.implicitFunction ?? {};
  const fractalB = implicitFunction.fractalB ?? {};
  const oldFractalBThreshold =
    Array.isArray(fractalB.rotationB) &&
    Number.isFinite(fractalB.rotationB[3])
      ? fractalB.rotationB[3]
      : null;
  const oldThreshold = Number.isFinite(gpu.field?.threshold)
    ? gpu.field.threshold
    : 0;
  const threshold =
    implicitFunction.map === 4 && oldFractalBThreshold !== null
      ? oldFractalBThreshold
      : oldThreshold;

  return {
    ...document,
    version: 38,
    gpu: {
      ...gpu,
      field: {
        ...(gpu.field ?? {}),
        threshold,
      },
      material: {
        ...(gpu.material ?? {}),
        function: gpu.material?.function ?? {
          active: false,
          weight: 0.5,
          coefficients: {
            sphere: [3.0, 0.65, 0.5, 0.0],
            cube: [4.0, 0.75, 0.55, 0.0],
            bunny: [5.0, 0.35, 1.2, 0.0],
            fractal: [1.0, 1.0, 1.0, 0.0],
            fractalB: [1.0, 1.0, 1.0, 0.6],
            asteroid: [12.0, 2.0, 0.35, 0.65],
          },
        },
      },
      sky: {
        ...(gpu.sky ?? {}),
        starNumber: gpu.sky?.starNumber ?? 1.0,
        starScale: gpu.sky?.starScale ?? 1.6,
        rotationAnimation: gpu.sky?.rotationAnimation ?? [0, 0, 0, 0],
      },
    },
  };
}

function migrateV38ToV39(document) {
  const gpu = document.gpu ?? {};
  const material = gpu.material ?? {};
  const field = gpu.field ?? {};
  return {
    ...document,
    version: 39,
    gpu: {
      ...gpu,
      voxelShading: gpu.voxelShading ?? {
        material: {
          color: material.color ?? [0.76, 0.70, 0.42],
          refractiveIndex:
            material.refractiveIndex ??
            material.intensity ??
            1.5,
          roughness: material.roughness ?? 0.6,
        },
        field: {
          density: field.density ?? 1.0,
          color: field.color ?? [0.04, 0.012, 0.0],
        },
      },
    },
  };
}

function migrateV39ToV40(document) {
  const cpu = document.cpu ?? {};
  const splat = cpu.splat ?? {};
  const inferredScaleSpace = Array.isArray(splat.scale)
    ? "absolute-vector"
    : "legacy-absolute-scalar";
  return {
    ...document,
    version: 40,
    cpu: {
      ...cpu,
      splat: {
        ...splat,
        scaleSpace: splat.scaleSpace ?? inferredScaleSpace,
      },
    },
  };
}

function migrateV40ToV41(document) {
  const cpu = document.cpu ?? {};
  const splat = cpu.splat ?? {};
  const normalizedScale = Number(splat.scale);
  const likelyPrematureNormalization =
    splat.scaleSpace === "normalized" &&
    Number.isFinite(normalizedScale) &&
    normalizedScale >= 0.999;

  return {
    ...document,
    version: 41,
    cpu: {
      ...cpu,
      splat: {
        ...splat,
        scaleSpace: likelyPrematureNormalization
          ? "legacy-absolute-scalar"
          : (splat.scaleSpace ?? "normalized"),
      },
    },
  };
}

function migrateV41ToV42(document) {
  const cpu = document.cpu ?? {};
  const splat = cpu.splat ?? {};
  const normalizedScale = Number(splat.scale);
  const likelyPrematureNormalization =
    splat.scaleSpace === "normalized" &&
    Number.isFinite(normalizedScale) &&
    normalizedScale >= 0.999;

  return {
    ...document,
    version: 42,
    cpu: {
      ...cpu,
      splat: {
        ...splat,
        scaleSpace: likelyPrematureNormalization
          ? "legacy-absolute-scalar"
          : (splat.scaleSpace ?? "normalized"),
      },
    },
  };
}

function migrateV42ToV43(document) {
  return {
    ...document,
    version: 43,
  };
}

function migrateV43ToV44(document) {
  const cpu = document.cpu ?? {};
  const splat = cpu.splat ?? {};
  const migratedSplat = { ...splat };
  if (migratedSplat.sortHz === 30) migratedSplat.sortHz = 120;
  return {
    ...document,
    version: 44,
    cpu: {
      ...cpu,
      splat: migratedSplat,
    },
  };
}

function migrateV44ToV45(document) {
  const cpu = document.cpu ?? {};
  const particles = cpu.particles ?? {};
  const { rain, rainMinimumHeight, rainStartingHeight, ...retainedParticles } = particles;
  const dropdowns = { ...(document.ui?.dropdowns ?? {}) };
  for (const [from, to] of [
    ["simulation/particles/collision", "simulation/particles/dynamics/collision"],
    ["simulation/particles/mouse injection", "simulation/particles/dynamics/collision/mouse"],
    ["simulation/particles/agent injection", "simulation/particles/dynamics/communication/mouse"],
  ]) {
    if (from in dropdowns) { dropdowns[to] = dropdowns[from]; delete dropdowns[from]; }
  }
  delete dropdowns["simulation/particles/rain"];
  return {
    ...document, version: 45,
    cpu: { ...cpu, particles: {
      ...retainedParticles,
      emission: particles.emission ?? {
        emit: !!rain, collect: false,
        emitter: { rate: 1500, shape: 0, velocity: [0,0,-0.3], noise: [0,0,0],
          transform: { position: [0,0,0], rotation: [0,0,0], scale: [0.5,0.5,0.5] },
          mouse: { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] } },
        collector: { method: 0, motionThreshold: 0.1, shape: 0,
          transform: { position: [0,0,0], rotation: [0,0,0], scale: [0.5,0.5,0.5] } },
      },
    }},
    ui: { ...document.ui, dropdowns },
  };
}

function migrateV45ToV46(document) {
  const cpu = document.cpu ?? {};
  const particles = cpu.particles ?? {};
  const {
    graphSpacing,
    valenceRadius,
    ...retainedParticles
  } = particles;
  return {
    ...document,
    version: 46,
    cpu: {
      ...cpu,
      particles: {
        ...retainedParticles,
        bondLength:
          Number.isFinite(particles.bondLength)
            ? particles.bondLength
            : (Number.isFinite(graphSpacing) ? graphSpacing : 0.006),
        valenceWidth:
          Number.isFinite(particles.valenceWidth)
            ? particles.valenceWidth
            : (Number.isFinite(valenceRadius)
                ? valenceRadius * 0.35
                : 0.00105),
        valenceLegacyGeometry: true,
        valenceCooperativeStrength:
          Number.isFinite(particles.valenceCooperativeStrength)
            ? particles.valenceCooperativeStrength : 0,
        valenceCooperativeExponent:
          Number.isFinite(particles.valenceCooperativeExponent)
            ? particles.valenceCooperativeExponent : 3,
        valenceBondGrowth:
          Number.isFinite(particles.valenceBondGrowth)
            ? particles.valenceBondGrowth : 12,
        valenceBondDecay:
          Number.isFinite(particles.valenceBondDecay)
            ? particles.valenceBondDecay : 2,
      },
    },
  };
}

function migrateV46ToV47(document) {
  const cpu = document.cpu ?? {};
  const particles = cpu.particles ?? {};
  return {
    ...document,
    version: 47,
    cpu: {
      ...cpu,
      particles: {
        ...particles,
        valenceTorsionRatio:
          Number.isFinite(particles.valenceTorsionRatio)
            ? particles.valenceTorsionRatio : 0,
        valenceGrainWidth:
          Number.isFinite(particles.valenceGrainWidth)
            ? particles.valenceGrainWidth : 0.35,
        valenceGrainSpinDamping:
          Number.isFinite(particles.valenceGrainSpinDamping)
            ? particles.valenceGrainSpinDamping : 0,
        valenceGrainInfluence:
          Number.isFinite(particles.valenceGrainInfluence)
            ? particles.valenceGrainInfluence : 0,
      },
    },
  };
}

function migrateV47ToV48(document) {
  const cpu = document.cpu ?? {};
  const particles = cpu.particles ?? {};
  return {
    ...document,
    version: 48,
    cpu: {
      ...cpu,
      particles: {
        ...particles,
        valenceLegacyGeometry:
          typeof particles.valenceLegacyGeometry === "boolean"
            ? particles.valenceLegacyGeometry : false,
      },
    },
  };
}

function migrateConfig(document) {
  if (!document || typeof document !== "object") {
    throw new Error("saved configuration is not an object");
  }

  let current = document;
  let version = Number.isInteger(current.version) ? current.version : 1;

  if (version > CONFIG_SCHEMA_VERSION) {
    throw new Error(
      "saved configuration schema v" + version +
      " is newer than this Fox build (v" + CONFIG_SCHEMA_VERSION + ")"
    );
  }

  if (version === 1) {
    current = migrateV1ToV2(current);
    version = current.version;
  }

  if (version === 2) {
    current = migrateV2ToV3(current);
    version = current.version;
  }

  if (version === 3) {
    current = migrateV3ToV4(current);
    version = current.version;
  }

  if (version === 4) {
    current = migrateV4ToV5(current);
    version = current.version;
  }

  if (version === 5) {
    current = migrateV5ToV6(current);
    version = current.version;
  }

  if (version === 6) {
    current = migrateV6ToV7(current);
    version = current.version;
  }

  if (version === 7) {
    current = migrateV7ToV8(current);
    version = current.version;
  }

  if (version === 8) {
    current = migrateV8ToV9(current);
    version = current.version;
  }

  if (version === 9) {
    current = migrateV9ToV10(current);
    version = current.version;
  }

  if (version === 10) {
    current = migrateV10ToV11(current);
    version = current.version;
  }

  if (version === 11) {
    current = migrateV11ToV12(current);
    version = current.version;
  }

  if (version === 12) {
    current = migrateV12ToV13(current);
    version = current.version;
  }

  if (version === 13) {
    current = migrateV13ToV14(current);
    version = current.version;
  }

  if (version === 14) {
    current = migrateV14ToV15(current);
    version = current.version;
  }

  if (version === 15) {
    current = migrateV15ToV16(current);
    version = current.version;
  }
  if (version === 16) {
    current = migrateV16ToV17(current);
    version = current.version;
  }
  if (version === 17) {
    current = migrateV17ToV18(current);
    version = current.version;
  }
  if (version === 18) {
    current = migrateV18ToV19(current);
    version = current.version;
  }
  if (version === 19) {
    current = migrateV19ToV20(current);
    version = current.version;
  }
  if (version === 20) {
    current = migrateV20ToV21(current);
    version = current.version;
  }
  if (version === 21) {
    current = migrateV21ToV22(current);
    version = current.version;
  }
  if (version === 22) {
    current = migrateV22ToV23(current);
    version = current.version;
  }
  if (version === 23) {
    current = migrateV23ToV24(current);
    version = current.version;
  }
  if (version === 24) {
    current = migrateV24ToV25(current);
    version = current.version;
  }
  if (version === 25) {
    current = migrateV25ToV26(current);
    version = current.version;
  }
  if (version === 26) {
    current = migrateV26ToV27(current);
    version = current.version;
  }
  if (version === 27) {
    current = migrateV27ToV28(current);
    version = current.version;
  }
  if (version === 28) {
    current = migrateV28ToV29(current);
    version = current.version;
  }
  if (version === 29) {
    current = migrateV29ToV30(current);
    version = current.version;
  }
  if (version === 30) {
    current = migrateV30ToV31(current);
    version = current.version;
  }
  if (version === 31) {
    current = migrateV31ToV32(current);
    version = current.version;
  }
  if (version === 32) {
    current = migrateV32ToV33(current);
    version = current.version;
  }
  if (version === 33) {
    current = migrateV33ToV34(current);
    version = current.version;
  }
  if (version === 34) {
    current = migrateV34ToV35(current);
    version = current.version;
  }
  if (version === 35) {
    current = migrateV35ToV36(current);
    version = current.version;
  }
  if (version === 36) {
    current = migrateV36ToV37(current);
    version = current.version;
  }
  if (version === 37) {
    current = migrateV37ToV38(current);
    version = current.version;
  }
  if (version === 38) {
    current = migrateV38ToV39(current);
    version = current.version;
  }
  if (version === 39) {
    current = migrateV39ToV40(current);
    version = current.version;
  }
  if (version === 40) {
    current = migrateV40ToV41(current);
    version = current.version;
  }
  if (version === 41) {
    current = migrateV41ToV42(current);
    version = current.version;
  }
  if (version === 42) {
    current = migrateV42ToV43(current);
    version = current.version;
  }
  if (version === 43) {
    current = migrateV43ToV44(current);
    version = current.version;
  }
  if (version === 44) {
    current = migrateV44ToV45(current);
    version = current.version;
  }
  if (version === 45) {
    current = migrateV45ToV46(current);
    version = current.version;
  }
  if (version === 46) {
    current = migrateV46ToV47(current);
    version = current.version;
  }
  if (version === 47) {
    current = migrateV47ToV48(current);
    version = current.version;
  }
  if (version !== CONFIG_SCHEMA_VERSION) {
    throw new Error("no migration path for configuration schema v" + version);
  }

  return current;
}

function assignVector(target, source) {
  if (!Array.isArray(source)) return;
  for (let i = 0; i < Math.min(target.length, source.length); i++) {
    if (Number.isFinite(source[i])) target[i] = source[i];
  }
}

let splatConfigLoadGeneration = 0;

async function settleSplatBeforeVoxelBlit() {
  // loadArrayBuffer() uploads the replacement splat through queue.writeBuffer.
  // Make the handoff explicit instead of relying on implicit queue ordering,
  // then allow a complete rendered frame to publish the new T/R/S uniforms
  // before the one-shot voxel pass is armed.
  await device.queue.onSubmittedWorkDone();
  await new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

function applyConfig(
  document,
  {
    reloadSplat = true,
    consumeBlitOnLoad = true,
    persistCurrent = false,
  } = {}
) {
  const splatApplyGeneration = ++splatConfigLoadGeneration;
  const previousSplatSourceUrl = cpuInput.splatSourceUrl;
  const saved = migrateConfig(document);
  // Scene changes start with no encoded geometry, including the camera TSDF.
  // Accumulation remains available for additional captures within this scene.
  clearEncoding({ refresh: false });
  const persistAppliedConfig = () => {
    if (!persistCurrent) return;
    queueMicrotask(() => {
      if (splatApplyGeneration !== splatConfigLoadGeneration) return;
      const snapshot = configSnapshot();
      if (saved.savedAt != null) snapshot.savedAt = saved.savedAt;
      writeLocalStorageJson(CONFIG_STORAGE_KEY, snapshot, "current configuration");
    });
  };
  const gpu = saved.gpu ?? {};
  const projection = gpu.projection ?? {};
  const savedCamera = gpu.camera ?? {};
  const fractal = gpu.fractal ?? {};
  const implicitFunction = gpu.implicitFunction ?? {};
  const fractalB = implicitFunction.fractalB ?? {};
  const asteroid = implicitFunction.asteroid ?? {};
  const sceneTransform = gpu.sceneTransform ?? {};
  const march = gpu.march ?? {};
  const light = gpu.light ?? {};
  const material = gpu.material ?? {};
  const voxelShading = gpu.voxelShading ?? {};
  const voxelMaterial = voxelShading.material ?? {};
  const voxelField = voxelShading.field ?? {};
  const materialFunction = material.function ?? {};
  const materialCoefficients = materialFunction.coefficients ?? {};
  const ambient = gpu.ambient ?? {};
  const levels = gpu.levels ?? {};
  const fieldState = gpu.field ?? {};
  const haze = gpu.haze ?? {};
  const curvature = gpu.curvature ?? {};
  const occlusion = gpu.occlusion ?? {};
  const navigation = gpu.navigation ?? {};
  const sky = gpu.sky ?? {};
  const diagnostic = gpu.diagnostic ?? {};

  if (Number.isFinite(projection.maxIterations)) state.maxSteps = Math.max(1, Math.round(projection.maxIterations));
  if (Number.isFinite(projection.fovY)) state.fovY = projection.fovY;
  if (Number.isFinite(projection.nearPlane)) state.near = projection.nearPlane;
  if (Number.isFinite(projection.farPlane)) state.far = projection.farPlane;

  assignVector(state.cameraPosition, savedCamera.position);
  assignVector(state.cameraForward, savedCamera.forward);
  assignVector(state.fractalRotationScale, fractal.rotationScale);
  assignVector(
    state.fractalRotationVelocity,
    fractal.rotationAnimation ?? fractal.rotationOfRotationVelocity
  );
  assignVector(state.fractalTranslationScale, fractal.translationScale);
  if (Number.isFinite(fractal.iterations)) {
    state.fractalIterations = Math.min(Math.max(Math.round(fractal.iterations), 1), 64);
  }
  if (Number.isFinite(implicitFunction.map)) {
    state.implicitMap = Math.min(Math.max(Math.round(implicitFunction.map), 0), 5);
  }
  assignVector(state.fractalBRotationA, fractalB.rotationA);
  assignVector(state.fractalBRotationB, fractalB.rotationB);
  // Threshold used to be a dead/legacy field in older configs. Never inherit
  // its value from fractalB.rotationB[3] or a previous loaded scene.
  // Only explicitly-authored modern implicitFunction.threshold may override 0.
  state.fractalBRotationB[3] = getSdfThreshold(implicitFunction);
  assignVector(state.fractalBRotationC, fractalB.rotationC);
  assignVector(state.fractalBTranslationScale, fractalB.translationScale);
  if (Number.isFinite(fractalB.iterations)) {
    state.fractalBIterations = Math.min(Math.max(Math.round(fractalB.iterations), 1), 64);
  }
  assignVector(state.asteroidRotationScale, asteroid.rotationScale);
  assignVector(state.asteroidPositionScale, asteroid.positionScale);
  assignVector(state.asteroidFoldWeight, asteroid.foldWeight);
  assignVector(state.asteroidField, asteroid.field);
  if (Number.isFinite(asteroid.iterations)) {
    state.asteroidIterations = Math.min(Math.max(Math.round(asteroid.iterations), 1), 64);
  }
  assignVector(state.sceneTranslationScale, sceneTransform.translationScale);
  assignVector(state.sceneRotation, sceneTransform.rotation);
  assignVector(
    state.sceneRotationVelocity,
    sceneTransform.rotationAnimation
  );
  state.sceneTranslationScale[3] = Math.min(Math.max(state.sceneTranslationScale[3], 0.001), 1000000);

  if (Number.isFinite(march.hitEpsilon)) state.march[0] = march.hitEpsilon;
  if (Number.isFinite(march.normalEpsilon)) state.march[1] = march.normalEpsilon;
  if (Number.isFinite(march.safeStepMultiplier)) state.march[2] = march.safeStepMultiplier;
  if (Number.isFinite(march.maxStepLength)) state.march[3] = march.maxStepLength;

  assignVector(state.light, [
    ...(Array.isArray(light.position) ? light.position.slice(0, 3) : state.light.slice(0, 3)),
    Number.isFinite(light.intensity) ? light.intensity : state.light[3],
  ]);
  assignVector(state.paletteA, light.color);
  assignVector(state.lightRotationVelocity, light.rotationAnimation);
  if (Number.isFinite(light.flareSize)) state.hazeColor[3] = light.flareSize;

  assignVector(state.paletteB, material.color);
  const refractiveIndex = Number.isFinite(material.refractiveIndex)
    ? material.refractiveIndex
    : material.intensity;
  if (Number.isFinite(refractiveIndex)) state.paletteB[3] = refractiveIndex;
  if (Number.isFinite(material.metallic)) state.render[2] = material.metallic;
  if (Number.isFinite(material.roughness)) state.render[3] = material.roughness;
  if (typeof materialFunction.active === "boolean") {
    state.materialFunctionControl[0] = materialFunction.active ? 1 : 0;
  }
  if (Number.isFinite(materialFunction.weight)) {
    state.materialFunctionControl[1] = Math.min(
      Math.max(materialFunction.weight, 0),
      1
    );
  }
  assignVector(state.materialFunctionSphere, materialCoefficients.sphere);
  assignVector(state.materialFunctionCube, materialCoefficients.cube);
  assignVector(state.materialFunctionBunny, materialCoefficients.bunny);
  assignVector(state.materialFunctionFractal, materialCoefficients.fractal);
  assignVector(state.materialFunctionFractalB, materialCoefficients.fractalB);
  assignVector(state.materialFunctionAsteroid, materialCoefficients.asteroid);

  assignVector(state.voxelMaterial, voxelMaterial.color);
  if (Number.isFinite(voxelMaterial.refractiveIndex)) {
    state.voxelMaterial[3] = voxelMaterial.refractiveIndex;
  }
  if (Number.isFinite(voxelMaterial.roughness)) {
    state.voxelShading[0] = Math.min(
      Math.max(voxelMaterial.roughness, 0.045),
      1
    );
  }
  if (Number.isFinite(voxelField.density)) {
    state.voxelShading[1] = Math.max(voxelField.density, 0);
  }
  assignVector(state.voxelFieldColor, voxelField.color);

  if (Number.isFinite(ambient.intensity)) state.atmosphere[0] = ambient.intensity;
  assignVector(state.ambientColor, ambient.color);
  if (Number.isFinite(levels.brightness)) state.atmosphere[2] = levels.brightness;
  if (Number.isFinite(levels.contrast)) state.ambientColor[3] = levels.contrast;
  if (Number.isFinite(levels.exposure)) state.render[1] = levels.exposure;
  if (Number.isFinite(levels.gamma)) state.atmosphere[3] = levels.gamma;
  if (Number.isFinite(levels.renderScale)) state.render[0] = levels.renderScale;

  state.field[0] = Number.isFinite(fieldState.tintSteps) ? Math.max(1, fieldState.tintSteps) : 192;
  if (Number.isFinite(fieldState.hitSpread)) state.field[1] = fieldState.hitSpread;
  if (Number.isFinite(fieldState.normalSpread)) state.field[2] = fieldState.normalSpread;
  if (Number.isFinite(fieldState.shadowSpread)) state.field[3] = fieldState.shadowSpread;
  if (Number.isFinite(fieldState.density)) state.marchDifficulty[3] = fieldState.density;
  assignVector(state.marchDifficulty, fieldState.color);

  if (Number.isFinite(haze.density)) state.atmosphere[1] = haze.density;
  assignVector(state.hazeColor, haze.color);
  if (Number.isFinite(curvature.weight)) state.reserved[3] = curvature.weight;
  if (Number.isFinite(curvature.minimum)) state.lightingExtra[0] = curvature.minimum;
  if (Number.isFinite(curvature.maximum)) state.lightingExtra[1] = curvature.maximum;
  if (Number.isFinite(curvature.spread)) state.lightingExtra[2] = curvature.spread;
  if (Number.isFinite(occlusion.ambientOcclusionStrength)) state.reserved[1] = occlusion.ambientOcclusionStrength;
  if (Number.isFinite(occlusion.ambientOcclusionSpread)) state.reserved[2] = occlusion.ambientOcclusionSpread;
  if (Number.isFinite(navigation.collisionRadius)) state.reserved[0] = navigation.collisionRadius;
  if (Number.isFinite(sky.stars)) state.lightingExtra[3] = sky.stars;
  if (Number.isFinite(sky.starNumber)) state.starControl[0] = Math.max(sky.starNumber, 0);
  if (Number.isFinite(sky.starScale)) state.starControl[1] = Math.max(sky.starScale, 0.05);
  assignVector(state.starRotationVelocity, sky.rotationAnimation);
  if (Number.isFinite(sky.fieldMultiplier)) state.diagnostic[3] = sky.fieldMultiplier;
  if (Number.isFinite(diagnostic.multiplier)) state.diagnostic[0] = diagnostic.multiplier;
  if (Number.isFinite(diagnostic.minimum)) state.diagnostic[1] = diagnostic.minimum;
  if (Number.isFinite(diagnostic.maximum)) state.diagnostic[2] = diagnostic.maximum;

  const cpu = saved.cpu ?? {};
  const adaptiveFps = cpu.adaptiveFps ?? {};
  const encoding = cpu.encoding ?? {};
  const motion = cpu.motion ?? {};
  const collision = cpu.collision ?? {};
  const effects = cpu.effects ?? {};
  const sources = cpu.sources ?? {};
  if (typeof cpu.flipX === "boolean") cpuInput.flipX = cpu.flipX;
  if (typeof cpu.flipY === "boolean") cpuInput.flipY = cpu.flipY;
  if (typeof collision.distanceField === "boolean") {
    cpuInput.collisionDistanceFieldEnabled = collision.distanceField;
  } else if (typeof cpu.collisionEnabled === "boolean") {
    // Legacy single collision toggle always meant analytic distance-field collision.
    cpuInput.collisionDistanceFieldEnabled = cpu.collisionEnabled;
  }
  if (typeof collision.voxels === "boolean") {
    cpuInput.collisionVoxelsEnabled = collision.voxels;
  }
  if (typeof encoding.streaming === "boolean") {
    cpuInput.encoderStreaming = encoding.streaming;
  }
  const blitOnLoadRequested = encoding.blitOnLoad === true;
  // This is a persistent scene preference, not a consumable event.
  // Keep it saved so the same scene re-encodes on every load.
  cpuInput.encoderBlitOnLoad = blitOnLoadRequested;
  if (typeof sources.fieldRender === "boolean") {
    cpuInput.fieldRenderEnabled = sources.fieldRender;
  }
  // Old configurations intentionally default to the uncropped SDF renderer.
  cpuInput.fieldCullOutsideRenderVolume =
    sources.fieldCullOutsideRenderVolume === true;
  if (typeof sources.fieldVoxelize === "boolean") {
    cpuInput.fieldVoxelizeEnabled = sources.fieldVoxelize;
  }
  if (Number.isFinite(motion.acceleration)) cpuInput.motionAcceleration = Math.max(motion.acceleration, 0.01);
  if (Number.isFinite(motion.deceleration)) cpuInput.motionDeceleration = Math.max(motion.deceleration, 0.01);
  if (Number.isFinite(motion.gear)) {
    cpuInput.cameraSpeedGear = Math.min(Math.max(Math.round(motion.gear), 0), 4);
  } else if (Number.isFinite(motion.speed)) {
    cpuInput.cameraSpeedGear = nearestCameraSpeedGear(motion.speed);
  }
  cpuInput.cameraSpeed = cameraSpeedForGear(cpuInput.cameraSpeedGear);
  if (Number.isFinite(motion.turboMultiplier)) {
    cpuInput.cameraTurboMultiplier = Math.min(Math.max(motion.turboMultiplier, 1), 20);
  }

  if (typeof effects.light === "boolean") {
    cpuInput.lightEnabled = effects.light;
  } else if (typeof effects.albedo === "boolean") {
    // Legacy albedo feature became the base light contribution.
    cpuInput.lightEnabled = effects.albedo;
  }
  const effectBindings = [
    ["diffuse", "diffuseEnabled"],
    ["material", "pbrShadingEnabled"], ["curvature", "curvatureEnabled"],
    ["ambientOcclusion", "ambientOcclusionEnabled"], ["shadows", "shadowsEnabled"],
    ["field", "marchEffortTintEnabled"], ["haze", "hazeEnabled"],
    ["sky", "skyEnabled"], ["stars", "starsEnabled"], ["lightFlare", "lightFlareEnabled"],
    ["diagnosticDepth", "diagnosticDepthEnabled"],
    ["diagnosticPosition", "diagnosticPositionEnabled"],
    ["diagnosticNormal", "diagnosticNormalEnabled"],
    ["diagnosticCompute", "diagnosticComputeEnabled"],
    ["diagnosticReverse", "diagnosticReverseEnabled"],
  ];
  for (const [savedKey, inputKey] of effectBindings) {
    if (typeof effects[savedKey] === "boolean") {
      cpuInput[inputKey] = effects[savedKey];
    }
  }
  if (typeof cpu.telemetryUi === "boolean") {
    cpuInput.telemetryUiEnabled = cpu.telemetryUi;
  }
  const savedBitmapDiagnostics = cpu.bitmapDiagnostics ?? {};
  if (typeof savedBitmapDiagnostics.fontmap === "boolean") {
    cpuInput.bitmapFontmapEnabled = savedBitmapDiagnostics.fontmap;
  }
  if (typeof savedBitmapDiagnostics.particleNeighborhood === "boolean") {
    cpuInput.bitmapParticleNeighborhoodEnabled = savedBitmapDiagnostics.particleNeighborhood;
  }
  if (Number.isFinite(savedBitmapDiagnostics.drawDistance)) {
    cpuInput.bitmapDrawDistance = Math.min(
      Math.max(savedBitmapDiagnostics.drawDistance, 0.001),
      5
    );
  }
  if (
    Number.isFinite(cpu.xyzCapture?.resolution) &&
    xyzCaptureResolutionChoices.some(
      (choice) => choice.value === cpu.xyzCapture.resolution
    )
  ) {
    cpuInput.xyzCaptureResolution = cpu.xyzCapture.resolution;
  }
  if (Number.isFinite(cpu.xyzCapture?.coverageThreshold)) {
    cpuInput.xyzCoverageThreshold = Math.min(
      Math.max(cpu.xyzCapture.coverageThreshold, 0.001), 1
    );
  }
  if (Number.isFinite(cpu.xyzCapture?.surfaceAlphaThreshold)) {
    cpuInput.xyzSurfaceAlphaThreshold = Math.min(
      Math.max(cpu.xyzCapture.surfaceAlphaThreshold, 0.05), 0.95
    );
  }
  if (Number.isFinite(cpu.xyzCapture?.tsdfTruncationCells)) {
    cpuInput.xyzTsdfTruncationCells = Math.min(
      Math.max(cpu.xyzCapture.tsdfTruncationCells, 1), 8
    );
  }
  if (typeof cpu.xyzCapture?.accumulate === "boolean") {
    cpuInput.xyzAccumulateEnabled = cpu.xyzCapture.accumulate;
  }
  if (typeof cpu.cameraSpeedHud === "boolean") cpuInput.cameraSpeedHudEnabled = cpu.cameraSpeedHud;
  if (typeof cpu.cameraCollisionHud === "boolean") cpuInput.cameraCollisionHudEnabled = cpu.cameraCollisionHud;
  if (typeof cpu.presetsPanel === "boolean") cpuInput.presetsPanelEnabled = cpu.presetsPanel;
  if (Array.isArray(cpu.presetsPanelPosition) && cpu.presetsPanelPosition.length === 2 && cpu.presetsPanelPosition.every(Number.isFinite)) cpuInput.presetsPanelPosition = [...cpu.presetsPanelPosition];
  const savedGuides = cpu.sceneGuides ?? {};
  for (const key of ["sceneCubeEnabled","sceneGridEnabled","sceneCubeColor","sceneGridColor","sceneGridResolution","sceneGridFade"]) {
    const value = savedGuides[key];
    if (typeof value === "boolean" || Number.isFinite(value) || (Array.isArray(value) && value.length === 3 && value.every(Number.isFinite))) cpuInput[key] = value;
  }
  if (typeof cpu.cameraStatus === "boolean") {
    cpuInput.cameraStatusEnabled = cpu.cameraStatus;
  }
  const savedDemo = cpu.demo ?? {};
  if (typeof savedDemo.onReload === "boolean") {
    cpuInput.demoModeOnReload = savedDemo.onReload;
  }
  cpuInput.demoDurationSeconds = DEMO_DURATION_SECONDS;
  if (typeof cpu.kernelsUi === "boolean") {
    cpuInput.kernelsUiEnabled = cpu.kernelsUi;
  }
  if (typeof adaptiveFps.enabled === "boolean") {
    cpuInput.adaptiveFpsEnabled = adaptiveFps.enabled;
  }
  if (Number.isFinite(adaptiveFps.target)) {
    cpuInput.adaptiveFpsTarget = Math.min(
      Math.max(Math.round(adaptiveFps.target), 10),
      240
    );
  }
  if (Number.isFinite(adaptiveFps.minimum)) {
    cpuInput.adaptiveFpsMinScale = Math.min(
      Math.max(adaptiveFps.minimum, 0.1),
      1
    );
  }
  const particles = cpu.particles ?? {};
  const particleBooleans = [
    ["simulate", "particleSimEnabled"],
    ["physicsIntegration", "particlePhysicsIntegrationEnabled"],
    ["neighborhoodRebuild", "particleNeighborhoodRebuildEnabled"],
    ["render", "particleRenderEnabled"],
    ["splats", "particleSplatsEnabled"],
    ["receiveShadows", "particleShadowsEnabled"],
    ["lighting", "particleLightingEnabled"],
    ["edges", "particleEdgesEnabled"],
    ["mouseInjection", "particleMouseInjectionEnabled"],
    ["communication", "particleCommunicationEnabled"],
        ["agentInjection", "particleAgentInjectionEnabled"],
    ["implicitCollision", "particleImplicitCollision"],
    ["voxelCollision", "particleVoxelCollision"],
    ["velocityReverse", "particleVelocityReverse"],
    ["deltaReverse", "particleDeltaReverse"],
    ["densityReverse", "particleDensityReverse"],
    ["bondOrderReverse", "particleBondOrderReverse"],
    ["grainOrderReverse", "particleGrainOrderReverse"],
    ["localityVaryFrame", "particleLocalityVaryFrame"],
    ["q18PhaseShift", "particleQ18PhaseShiftEnabled"],
    ["localitySort", "particleLocalitySortEnabled"],
    ["localKnn", "particleLocalKnnEnabled"],
    ["neighborPersistence", "particleNeighborPersistenceEnabled"],
    ["neighborRelax", "particleNeighborRelaxEnabled"],
    ["valenceLegacyGeometry", "particleValenceLegacyGeometry"],
  ];
  for (const [savedKey, inputKey] of particleBooleans) {
    if (typeof particles[savedKey] === "boolean") {
      cpuInput[inputKey] = particles[savedKey];
    }
  }
  if (!("splats" in particles)) {
    // Legacy presets rendered particle bodies whenever particle rendering was
    // enabled, so preserve that appearance when the new independent toggle is
    // absent.
    cpuInput.particleSplatsEnabled = true;
  }
  const particleNumbers = [
    ["count", "particleCount", 1024, 262144, true],
    ["simulationSpeed", "particleSimulationSpeed", 0.1, 16, false],
    ["physicsPasses", "particlePhysicsPasses", 1, 16, true],
    ["communicationPasses", "particleCommunicationPasses", 1, 16, true],
    ["lightingPasses", "particleLightingPasses", 1, 16, true],
    ["initializationMode", "particleInitializationMode", 0, 1, true],
    ["initializationSettleFrames", "particleInitializationSettleFrames", 0, 120, true],
    ["initializationLightingWarmupFrames", "particleInitializationLightingWarmupFrames", 0, 120, true],
    ["radius", "particleRadius", 0.00001, 0.1, false],
    ["neighborRadius", "particleNeighborRadius", 0.0001, 0.25, false],
    ["neighborCount", "particleNeighborCount", 1, 24, true],
    ["localityMode", "particleLocalityMode", 0, 5, true],
    ["neighborRelaxPasses", "particleNeighborRelaxPasses", 0, 8, true],
    ["renderEdgeCount", "particleRenderEdgeCount", 1, 24, true],
    ["edgeOpacity", "particleEdgeOpacity", 0, 1, false],
    ["edgeMaxLength", "particleEdgeMaxLength", 0.0001, 0.25, false],
    ["visualSmoothing", "particleVisualSmoothing", 0, 1, false],
    ["colorSmoothing", "particleColorSmoothing", 0, 1, false],
    ["haze", "particleHaze", 0, 1, false],
    ["fluidInfluence", "particleFluidInfluence", 0, 20, false],
    ["fluidVisual", "particleFluidVisual", 0, 4, false],
    ["gravity", "particleGravity", -10, 10, false],
    ["damping", "particleDamping", 0, 10, false],
    ["restitution", "particleRestitution", 0, 1, false],
    ["wallRestitution", "particleWallRestitution", 0, 1, false],
    ["surfaceAttraction", "particleSurfaceAttraction", 0, 10, false],
    ["graphCompression", "particleGraphCompression", 0, 16384, false],
    ["graphTension", "particleGraphTension", 0, 20, false],
    ["graphNormalDamping", "particleGraphNormalDamping", 0, 20, false],
    ["bondLength", "particleBondLength", 0.0001, 0.25, false],
    ["graphCrystal", "particleGraphCrystal", 0, 3, true],
    ["graphBondStrength", "particleGraphBondStrength", 0, 50, false],
    ["graphCrystalSpacing", "particleGraphCrystalSpacing", 0, 0.25, false],
    ["graphHierarchyStrength", "particleGraphHierarchyStrength", 0, 50, false],
    ["valenceMode", "particleValenceMode", 0, 8, true],
    ["valenceInterpolant", "particleValenceInterpolant", 0, 1, false],
    ["valenceWeight", "particleValenceWeight", 0, 8, false],
    ["valenceWidth", "particleValenceWidth", 0.00001, 0.25, false],
    ["valenceStiffness", "particleValenceStiffness", 0, 2000, false],
    ["valenceCutoff", "particleValenceCutoff", 0.0001, 0.5, false],
    ["valenceInertia", "particleValenceInertia", 0.000001, 1, false],
    ["valenceSpinDamping", "particleValenceSpinDamping", 0, 10, false],
    ["valenceCooperativeStrength", "particleValenceCooperativeStrength", 0, 20, false],
    ["valenceCooperativeExponent", "particleValenceCooperativeExponent", 0.1, 8, false],
    ["valenceBondGrowth", "particleValenceBondGrowth", 0, 50, false],
    ["valenceBondDecay", "particleValenceBondDecay", 0, 50, false],
    ["valenceTorsionRatio", "particleValenceTorsionRatio", 0, 8, false],
    ["valenceGrainWidth", "particleValenceGrainWidth", 0.01, 3.14159, false],
    ["valenceGrainSpinDamping", "particleValenceGrainSpinDamping", 0, 50, false],
    ["valenceGrainInfluence", "particleValenceGrainInfluence", 0, 1, false],
    ["agentRate", "particleAgentRate", 0, 20, false],
    ["agentSelfWeight", "particleAgentSelfWeight", 0, 1, false],
    ["agentSource", "particleAgentSource", 0, 10, false],
    ["agentLoss", "particleAgentLoss", 0, 10, false],
    ["agentInjectionAmount", "particleAgentInjectionAmount", 0, 1, false],
    ["agentInjectionRadius", "particleAgentInjectionRadius", 0.001, 1, false],
    ["lightIntensity", "particleLightIntensity", 0, 10, false],
    ["lightTransport", "particleLightTransport", 0, 20, false],
    ["lightAbsorption", "particleLightAbsorption", 0, 20, false],
    ["lightBoundaryGain", "particleLightBoundaryGain", 0, 10, false],
    ["lightSmoothing", "particleLightSmoothing", 0, 1, false],
    ["roughness", "particleRoughness", 0.045, 1, false],
    ["refractiveIndex", "particleRefractiveIndex", 1, 3, false],
    ["ambientLight", "particleAmbientLight", 0, 1, false],
    ["mouseRadius", "particleMouseCapsuleRadius", 0.001, 1, false],
    ["mouseRestitution", "particleMouseCapsuleRestitution", 0, 4, false],
    ["mouseVelocity", "particleMouseCapsuleVelocity", 0.01, 20, false],
    ["renderMode", "particleRenderMode", 0, 8, true],
    ["velocityOpacity", "particleVelocityOpacity", 0, 1, false],
    ["velocityGain", "particleVelocityGain", 0, 20, false],
    ["velocityMinimum", "particleVelocityMinimum", 0, 1, false],
    ["velocityMaximum", "particleVelocityMaximum", 0, 1, false],
    ["directionOpacity", "particleDirectionOpacity", 0, 1, false],
    ["directionGain", "particleDirectionGain", 0, 20, false],
    ["deltaOpacity", "particleDeltaOpacity", 0, 1, false],
    ["deltaGain", "particleDeltaGain", 0, 20, false],
    ["deltaMinimum", "particleDeltaMinimum", 0, 1, false],
    ["deltaMaximum", "particleDeltaMaximum", 0, 1, false],
    ["densityOpacity", "particleDensityOpacity", 0, 1, false],
    ["densityGain", "particleDensityGain", 0, 20, false],
    ["densityPower", "particleDensityPower", 0.05, 8, false],
    ["densityMinimum", "particleDensityMinimum", 0, 1, false],
    ["densityMaximum", "particleDensityMaximum", 0, 1, false],
    ["bondOrderPalette", "particleBondOrderPalette", 0, 4, true],
    ["bondOrderMinimum", "particleBondOrderMinimum", 0, 1, false],
    ["bondOrderMaximum", "particleBondOrderMaximum", 0, 1, false],
    ["bondOrderGain", "particleBondOrderGain", 0, 32, false],
    ["grainOrderPalette", "particleGrainOrderPalette", 0, 4, true],
    ["grainOrderMinimum", "particleGrainOrderMinimum", 0, 1, false],
    ["grainOrderMaximum", "particleGrainOrderMaximum", 0, 1, false],
    ["grainOrderGain", "particleGrainOrderGain", 0, 32, false],
  ];
  for (const [savedKey, inputKey, minimum, maximum, integer] of particleNumbers) {
    const value = restoreFoxConfigNumber(particles[savedKey], {
      integer,
      minimum,
      maximum,
    });
    if (value === null) continue;
    // Slider min/max are editable precision-window bounds. Continuous values
    // therefore round-trip exactly; only discrete structural values clamp.
    cpuInput[inputKey] = value;
  }
  // Legacy material-length migration. Old saves used graphSpacing as the
  // radial equilibrium and valenceRadius as both a field zero and Gaussian
  // scale. Bond Length is now the only equilibrium distance; preserve the
  // old Gaussian sigma exactly via width = 0.35 * valenceRadius.
  if (!Number.isFinite(particles.bondLength) &&
      Number.isFinite(particles.graphSpacing)) {
    cpuInput.particleBondLength = Math.min(
      Math.max(particles.graphSpacing, 0.0001), 0.25
    );
  }
  if (!Number.isFinite(particles.valenceWidth) &&
      Number.isFinite(particles.valenceRadius)) {
    cpuInput.particleValenceWidth = Math.min(
      Math.max(particles.valenceRadius * 0.35, 0.00001), 0.25
    );
  }
  if (!Number.isFinite(particles.bondOrderPalette)) cpuInput.particleBondOrderPalette = 0;
  if (!Number.isFinite(particles.bondOrderMinimum)) cpuInput.particleBondOrderMinimum = 0;
  if (!Number.isFinite(particles.bondOrderMaximum)) cpuInput.particleBondOrderMaximum = 1;
  if (!Number.isFinite(particles.bondOrderGain)) cpuInput.particleBondOrderGain = 1;
  if (typeof particles.bondOrderReverse !== "boolean") cpuInput.particleBondOrderReverse = false;
  if (!Number.isFinite(particles.grainOrderPalette)) cpuInput.particleGrainOrderPalette = 0;
  if (!Number.isFinite(particles.grainOrderMinimum)) cpuInput.particleGrainOrderMinimum = 0;
  if (!Number.isFinite(particles.grainOrderMaximum)) cpuInput.particleGrainOrderMaximum = 1;
  if (!Number.isFinite(particles.grainOrderGain)) cpuInput.particleGrainOrderGain = 1;
  if (typeof particles.grainOrderReverse !== "boolean") cpuInput.particleGrainOrderReverse = false;
  if (Array.isArray(particles.color)) {
    assignVector(cpuInput.particleColor, particles.color);
  }
  if (Array.isArray(particles.agentInjectionColor)) {
    assignVector(cpuInput.particleAgentInjectionColor, particles.agentInjectionColor);
  }
  const emission = particles.emission ?? {};
  cpuInput.particleEmit = !!emission.emit;
  cpuInput.particleCollect = !!emission.collect;
  const emitter = emission.emitter ?? {};
  const collector = emission.collector ?? {};
  cpuInput.particleEmitterShowBounds = emitter.showBounds === true;
  cpuInput.particleCollectorShowBounds = collector.showBounds === true;
  if (Number.isFinite(emitter.rate)) cpuInput.particleEmitterRate = Math.max(0, Math.min(emitter.rate, 262144));
  if (Number.isInteger(emitter.shape)) cpuInput.particleEmitterShape = Math.max(0, Math.min(emitter.shape, 2));
  if (Number.isInteger(collector.method)) cpuInput.particleCollectorMethod = Math.max(0, Math.min(collector.method, 3));
  if (Number.isInteger(collector.shape)) cpuInput.particleCollectorShape = Math.max(0, Math.min(collector.shape, 2));
  // Old configurations used motionThreshold; the same coefficient now also sets density.
  const collectionThreshold = Number.isFinite(collector.collectionThreshold)
    ? collector.collectionThreshold : collector.motionThreshold;
  if (Number.isFinite(collectionThreshold)) cpuInput.particleCollectorThreshold = Math.max(0, Math.min(collectionThreshold, 100));
  for (const [target, source] of [
    [cpuInput.particleEmitterVelocity, emitter.velocity],
    [cpuInput.particleEmitterNoise, emitter.noise],
    [cpuInput.particleEmitterPosition, emitter.transform?.position],
    [cpuInput.particleEmitterRotation, emitter.transform?.rotation],
    [cpuInput.particleEmitterScale, emitter.transform?.scale],
    [cpuInput.particleEmitterMousePosition, emitter.mouse?.position],
    [cpuInput.particleEmitterMouseRotation, emitter.mouse?.rotation],
    [cpuInput.particleEmitterMouseScale, emitter.mouse?.scale],
    [cpuInput.particleCollectorPosition, collector.transform?.position],
    [cpuInput.particleCollectorRotation, collector.transform?.rotation],
    [cpuInput.particleCollectorScale, collector.transform?.scale],
  ]) assignVector(target, source);
  particleSystem.requestReset();

  const fluid = cpu.fluid ?? {};
  const fluidBooleans = [
    ["multigrid", "fluidMultigridEnabled"],
    ["simulate", "fluidSimEnabled"],
    ["render", "fluidRenderEnabled"],
    ["testRender", "fluidTestRenderEnabled"],
    ["depthOcclusion", "fluidDepthOcclusionEnabled"],
    ["mouseInjection", "fluidMouseInjectionEnabled"],
    ["implicitCollision", "fluidImplicitCollision"],
    ["voxelCollision", "fluidVoxelCollision"],
    ["wrapBounds", "fluidWrapBounds"],
    ["laminarEnabled", "fluidLaminarEnabled"],
    ["dyeEnabled", "fluidDyeEnabled"],
    ["pressureEnabled", "fluidPressureEnabled"],
    ["uvEnabled", "fluidUvEnabled"],
    ["velocityEnabled", "fluidVelocityEnabled"],
    ["velocityReverse", "fluidVelocityReverse"],
    ["vorticityEnabled", "fluidVorticityEnabled"],
    ["vorticityReverse", "fluidVorticityReverse"],
  ];
  for (const [savedKey, inputKey] of fluidBooleans) {
    if (typeof fluid[savedKey] === "boolean") {
      cpuInput[inputKey] = fluid[savedKey];
    }
  }
  if (
    !("dyeEnabled" in fluid) &&
    Number.isFinite(fluid.visualizationMode)
  ) {
    const mode = Math.round(fluid.visualizationMode);
    cpuInput.fluidDyeEnabled = mode === 0 || mode === 1;
    cpuInput.fluidPressureEnabled = mode === 0 || mode === 3 || mode === 6;
    cpuInput.fluidUvEnabled = mode === 2;
    cpuInput.fluidVelocityEnabled = mode === 4;
    cpuInput.fluidVorticityEnabled = mode === 5;
  }
  const fluidNumbers = [
    ["resolution", "fluidResolution", 32, 256, true],
    ["pressureIterations", "fluidPressureIterations", 1, 32, true],
    ["acousticSubsteps", "fluidAcousticSubsteps", 0, 16, true],
    ["dtScale", "fluidDtScale", 0, 16, false],
    ["velocityDissipation", "fluidVelocityDissipation", 0, 1, false],
    ["dyeDissipation", "fluidDyeDissipation", 0, 1, false],
    ["vorticity", "fluidVorticity", 0, 0.25, false],
    ["rayForce", "fluidRayForce", 0, 16, false],
    ["rayDye", "fluidRayDye", 0, 16, false],
    ["injectionRadius", "fluidInjectionRadius", 0.25, 4, false],
    ["laminarStrength", "fluidLaminarStrength", 0, 8, false],
    ["laminarDye", "fluidLaminarDye", 0, 1, false],
    ["acousticDt", "fluidAcousticDt", 0, 0.1, false],
    ["acousticC2", "fluidAcousticC2", 0, 512, false],
    ["acousticDamp", "fluidAcousticDamp", 0, 2, false],
    ["acousticNormK", "fluidAcousticNormK", 0, 8, false],
    ["acousticAdvectBlend", "fluidAcousticAdvectBlend", 0, 1, false],
    ["acousticVelocityDissipation",
      "fluidAcousticVelocityDissipation", 0, 1, false],
    ["acousticRayUGain", "fluidAcousticRayUGain", 0, 32, false],
    ["acousticRayVGain", "fluidAcousticRayVGain", 0, 32, false],
    ["acousticToFluidForce", "fluidAcousticToFluidForce", 0, 32, false],
    ["acousticToFluidDye", "fluidAcousticToFluidDye", 0, 32, false],
    ["collisionBounce", "fluidCollisionBounce", 0, 1.5, false],
    ["collisionAbsorption", "fluidCollisionAbsorption", 0, 1, false],
    ["collisionThickness", "fluidCollisionThickness", 0, 4, false],
    ["densityGain", "fluidDensityGain", 0, 16, false],
    ["pressureOpacity", "fluidPressureOpacity", 0, 1, false],
    ["pressureGain", "fluidPressureGain", 0, 32, false],
    ["uvOpacity", "fluidUvOpacity", 0, 1, false],
    ["uvGain", "fluidUvGain", 0, 32, false],
    ["velocityOpacity", "fluidVelocityOpacity", 0, 1, false],
    ["velocityGain", "fluidVelocityGain", 0, 32, false],
    ["vorticityOpacity", "fluidVorticityOpacity", 0, 1, false],
    ["vorticityGain", "fluidVorticityGain", 0, 32, false],
    ["vorticityMinimum", "fluidVorticityMinimum", 0, 1, false],
    ["vorticityMaximum", "fluidVorticityMaximum", 0, 1, false],
  ];
  for (const [savedKey, inputKey, minimum, maximum, integer] of fluidNumbers) {
    if (!Number.isFinite(fluid[savedKey])) continue;
    let value = Math.min(Math.max(fluid[savedKey], minimum), maximum);
    if (integer) value = Math.round(value);
    cpuInput[inputKey] = value;
  }
  const fluidVectors = [
    ["laminarDirection", "fluidLaminarDirection"],
    ["colorLow", "fluidColorLow"],
    ["colorDye", "fluidColorDye"],
    ["colorSpeed", "fluidColorSpeed"],
    ["colorAcousticU", "fluidColorAcousticU"],
    ["colorAcousticV", "fluidColorAcousticV"],
    ["colorPressureNegative", "fluidColorPressureNegative"],
    ["colorPressurePositive", "fluidColorPressurePositive"],
  ];
  for (const [savedKey, inputKey] of fluidVectors) {
    if (Array.isArray(fluid[savedKey])) {
      assignVector(cpuInput[inputKey], fluid[savedKey]);
    }
  }
  fluidSystem.requestReset();

  const splat = cpu.splat ?? {};
  const splatScaleSpace =
    typeof splat.scaleSpace === "string"
      ? splat.scaleSpace
      : Array.isArray(splat.scale)
        ? "absolute-vector"
        : "legacy-absolute-scalar";
  if (typeof splat.sourceUrl === "string") cpuInput.splatSourceUrl = splat.sourceUrl;
  if (typeof splat.enabled === "boolean") cpuInput.splatEnabled = splat.enabled;
  if (typeof splat.downloadOnLoad === "boolean") cpuInput.splatDownloadOnLoad = splat.downloadOnLoad;
  if (typeof splat.splitCompare === "boolean") cpuInput.splatSplitCompare = splat.splitCompare;
  const requestedSplatVoxelize =
    typeof splat.voxelize === "boolean"
      ? splat.voxelize
      : cpuInput.splatVoxelizeEnabled;
  if (typeof splat.voxelize === "boolean") {
    cpuInput.splatVoxelizeEnabled = requestedSplatVoxelize;
  }
  if (typeof splat.depthOcclusion === "boolean") {
    cpuInput.splatDepthOcclusionEnabled = splat.depthOcclusion;
  }
  if (typeof splat.cullToEncoding === "boolean") {
    cpuInput.splatCullToEncodingEnabled = splat.cullToEncoding;
  }
  if (Number.isFinite(splat.opacity)) cpuInput.splatOpacity = Math.max(splat.opacity, 0);
  if (Number.isFinite(splat.renderScale)) {
    cpuInput.splatRenderScale = Math.min(Math.max(splat.renderScale, 0.25), 1);
  }
  if (Number.isFinite(splat.sortHz)) {
    cpuInput.splatSortHz = Math.min(Math.max(Math.round(splat.sortHz), 1), 120);
  }
  if (Number.isFinite(splat.nearFadeDistance)) {
    cpuInput.splatNearFadeDistance = Math.min(
      Math.max(splat.nearFadeDistance, 0),
      1
    );
  }
  if (Number.isFinite(splat.voxelIsoAlpha)) {
    cpuInput.splatVoxelIsoAlpha = Math.min(Math.max(splat.voxelIsoAlpha, 0.01), 0.95);
  }
  if (Number.isFinite(splat.scale)) {
    cpuInput.splatScale = Math.min(
      Math.max(Math.abs(splat.scale), 0.0001),
      100
    );
  } else if (Array.isArray(splat.scale)) {
    const legacyScale = Number(splat.scale[0]);
    if (Number.isFinite(legacyScale)) {
      cpuInput.splatScale = Math.min(
        Math.max(Math.abs(legacyScale), 0.0001),
        100
      );
    }
    if (typeof splat.flipYAxis !== "boolean") {
      cpuInput.splatFlipY = Number(splat.scale[1]) < 0;
    }
  }
  if (typeof splat.flipYAxis === "boolean") {
    cpuInput.splatFlipY = splat.flipYAxis;
  }
  if (Array.isArray(splat.translation)) assignVector(cpuInput.splatTranslation, splat.translation);
  if (Array.isArray(splat.rotation)) assignVector(cpuInput.splatRotation, splat.rotation);
  const splatSourceLoadable =
    /^(https?:\/\/|\/|\.\.?\/)/.test(cpuInput.splatSourceUrl);
  const splatSourceChanged =
    cpuInput.splatSourceUrl !== previousSplatSourceUrl;
  const splatRequiredByScene =
    cpuInput.splatEnabled ||
    requestedSplatVoxelize ||
    cpuInput.splatSplitCompare;
  const splatMayDownload =
    cpuInput.splatDownloadOnLoad || splatRequiredByScene;
  const splatNeedsLoad =
    splatSourceLoadable &&
    splatMayDownload &&
    (reloadSplat || splatSourceChanged || !splatSystem.count);
  const deferSplatBlitUntilLoad =
    blitOnLoadRequested &&
    requestedSplatVoxelize &&
    splatNeedsLoad;
  const requestedSplatUrl = cpuInput.splatSourceUrl;

  if (splatSystem.count && !splatSourceChanged) {
    applySplatSourceNormalization(splatScaleSpace);
  }

  // A deferred Gaussian load must never voxelize the previous capture, but
  // source selection is persistent UI state and must remain untouched.
  // The legacy Gaussian optical-volume encoder is permanently retired.
  // Keep only its buffer-clear role for the analytic staging lattice.
  splatSystem.setVoxelizeEnabled(false, false);

  // Legacy presets that requested Gaussian voxelization now request a fresh
  // TSDF capture instead. Analytic fields may still rasterize immediately.
  if (blitOnLoadRequested && !splatNeedsLoad) {
    if (requestedSplatVoxelize && splatSystem.count > 0) {
      scheduleDefaultTsdfCapture("TSDF on scene apply");
    }
    if (cpuInput.fieldVoxelizeEnabled ||
        (xyzMerged && !requestedSplatVoxelize)) {
      requestEncodingBlit();
    }
  }

  if (splatNeedsLoad) {
    cancelScheduledDefaultTsdfCapture();
    cpuInput.splatStatus = "loading...";
    void splatSystem.loadUrl(requestedSplatUrl).then(async (count) => {
      if (
        splatApplyGeneration !== splatConfigLoadGeneration ||
        cpuInput.splatSourceUrl !== requestedSplatUrl ||
        splatSystem.sourceUrl !== requestedSplatUrl
      ) {
        return;
      }

      cpuInput.splatStatus = count.toLocaleString() + " splats";
      applySplatSourceNormalization(splatScaleSpace);

      const captureTsdfAfterLoad =
        count > 0 &&
        (requestedSplatVoxelize ||
         cpuInput.splatSplitCompare ||
         (cpuInput.systemsPanelEnabled && !demoRunning));
      if (captureTsdfAfterLoad) {
        cpuInput.splatVoxelizeEnabled = true;
        splatSystem.setVoxelizeEnabled(false, false);
        scheduleDefaultTsdfCapture("TSDF on scene load");
      }

      if (blitOnLoadRequested && cpuInput.fieldVoxelizeEnabled) {
        requestEncodingBlit();
      }
      persistAppliedConfig();
      refreshControls();
    }).catch((error) => {
      if (isIntentionalAbortError(error)) return;
      if (
        splatApplyGeneration !== splatConfigLoadGeneration ||
        cpuInput.splatSourceUrl !== requestedSplatUrl
      ) {
        return;
      }
      if (deferSplatBlitUntilLoad) {
        splatSystem.setVoxelizeEnabled(false, false);
      }
      cpuInput.splatStatus = "error: " + error.message;
      refreshControls();
    });
  } else if (splatSourceLoadable) {
    cpuInput.splatStatus = splatSystem.count
      ? splatSystem.count.toLocaleString() + " splats"
      : "deferred / enable Gaussian, Gaussian TSDF, or Split Gaussian to download";
  } else if (cpuInput.splatSourceUrl) {
    cpuInput.splatStatus = "drop " + cpuInput.splatSourceUrl + " to reload";
  } else {
    cpuInput.splatStatus = "drop .ply/.splat, Load File..., or enter a URL";
  }

  const voxel = cpu.voxel ?? {};
  const boolVoxel = [
    ["preview", "voxelPreviewEnabled"], ["splitCompare", "voxelSplitCompare"],
    ["wireframes", "voxelWireframeEnabled"], ["cellWireframes", "voxelCellWireframeEnabled"],
    ["refinementEnabled", "voxelRefinementEnabled"],
    ["refinedParentWireframes", "voxelRefinedParentWireframeEnabled"],
    ["childBrickWireframes", "voxelChildBrickWireframeEnabled"],
    ["adaptiveCellWireframes", "voxelAdaptiveCellWireframeEnabled"],
    ["adaptiveWireframeXray", "voxelAdaptiveWireframeXray"],
  ];
  for (const [savedKey, inputKey] of boolVoxel) {
    if (typeof voxel[savedKey] === "boolean") cpuInput[inputKey] = voxel[savedKey];
  }
  if (cpuInput.splatSplitCompare) {
    cpuInput.voxelPreviewEnabled = true;
    cpuInput.voxelSplitCompare = false;
    cpuInput.splatEnabled = true;
    cpuInput.splatVoxelizeEnabled = true;
    if (!splatNeedsLoad && splatSystem.count > 0) {
      scheduleDefaultTsdfCapture("TSDF on Split Gaussian config");
    }
  }
  if (Number.isFinite(voxel.cellSurfaceBand)) cpuInput.voxelCellSurfaceBand = Math.min(Math.max(voxel.cellSurfaceBand, 0), 4);
  if (Number.isFinite(voxel.traversalMode)) cpuInput.voxelTraversalMode = Math.min(Math.max(Math.round(voxel.traversalMode), 0), 2);
  if (Number.isFinite(voxel.refinementThreshold)) cpuInput.voxelRefinementThreshold = Math.min(Math.max(voxel.refinementThreshold, 0), 16);
  if (Number.isFinite(voxel.refinementBudget)) {
    const savedBudget = Math.max(Math.round(voxel.refinementBudget), 0);
    // 8192 was the old hard maximum. A saved value at that ceiling meant
    // "as much L1 detail as possible", so preserve that intent under the
    // expanded full-child pool.
    cpuInput.voxelRefinementBudget =
      savedBudget >= 8192 ? 32768 : Math.min(savedBudget, 32768);
  }
  if (Number.isFinite(voxel.grandchildBudget)) cpuInput.voxelGrandchildBudget = Math.min(Math.max(Math.round(voxel.grandchildBudget), 0), 8192);
  if (Number.isFinite(voxel.minimumSurfaceDepth)) {
    cpuInput.voxelMinimumSurfaceDepth = Math.min(
      Math.max(Math.round(voxel.minimumSurfaceDepth), 0), 5
    );
  }
  if (Number.isFinite(voxel.refinementDepth)) cpuInput.voxelRefinementDepth = Math.min(Math.max(Math.round(voxel.refinementDepth), 1), 5);
  if (cpuInput.voxelMinimumSurfaceDepth > 0) {
    cpuInput.voxelRefinementEnabled = true;
    cpuInput.voxelRefinementDepth = Math.max(
      cpuInput.voxelRefinementDepth,
      cpuInput.voxelMinimumSurfaceDepth
    );
    if (
      cpuInput.voxelMinimumSurfaceDepth >= 2 &&
      cpuInput.voxelGrandchildBudget === 0
    ) {
      cpuInput.voxelGrandchildBudget = 8192;
    }
  }
  if (Array.isArray(voxel.tint)) {
    for (let i = 0; i < 3; i++) if (Number.isFinite(voxel.tint[i])) cpuInput.voxelWireframeTint[i] = Math.min(Math.max(voxel.tint[i], 0), 1);
  }

  const savedSculpt = voxel.sculpt ?? {};
  if (typeof savedSculpt.enabled === "boolean") {
    cpuInput.sculptEnabled = savedSculpt.enabled;
  }
  if (typeof savedSculpt.add === "boolean") {
    cpuInput.sculptAdd = savedSculpt.add;
  }
  if (Number.isFinite(savedSculpt.radius)) {
    cpuInput.sculptRadius = Math.min(
      Math.max(savedSculpt.radius, 0.002),
      0.25
    );
  }
  sculptCursor = null;
  syncSculptState();

  // Preview/wireframe settings are views of the existing encoded snapshot.
  // They do not implicitly mutate/rebuild it.
  const forward = state.cameraForward;
  const length = Math.hypot(forward[0], forward[1], forward[2]);
  if (length > 1e-8) {
    camera.yaw = Math.atan2(forward[0], forward[2]);
    camera.pitch = Math.asin(Math.max(-1, Math.min(1, forward[1] / length)));
  }
  travel.mode = "idle";
  camera.mode = "free";
  navigationSystem.setPosition(state.cameraPosition);
  if (Number.isFinite(saved.ui?.fontSize)) {
    cpuInput.uiFontSize = Math.min(Math.max(saved.ui.fontSize, 9), 20);
  }
  if (Number.isFinite(saved.ui?.sliderWidth)) {
    cpuInput.uiSliderWidth = Math.min(Math.max(saved.ui.sliderWidth, 48), 140);
  }
  if (typeof saved.ui?.systems === "boolean") {
    cpuInput.systemsPanelEnabled = saved.ui.systems;
  }
  if (typeof saved.ui?.expertMode === "boolean") {
    cpuInput.expertModeEnabled = saved.ui.expertMode;
  }
  const savedTints = saved.ui?.tints ?? {};
  const tintBindings = [
    ["view", cpuInput.uiTintView],
    ["data", cpuInput.uiTintData],
    ["rendering", cpuInput.uiTintRendering],
    ["simulation", cpuInput.uiTintSimulation],
    ["display", cpuInput.uiTintDisplay],
    ["diagnostics", cpuInput.uiTintDiagnostics],
  ];
  for (const [name, target] of tintBindings) {
    assignVector(target, savedTints[name]);
    for (let axis = 0; axis < 3; axis++) {
      target[axis] = Math.min(Math.max(Number(target[axis]) || 0, 0), 1);
    }
  }
  adaptiveRenderScale = null;
  applyUiPreferences();
  applyPanelGeometry(saved.ui?.panel);
  applyConfigDropdownState(saved.ui?.dropdowns);
  applySavedNumericRanges(saved.ui?.numericRanges);
  applyDisplayVisibility();
  refreshSystemsPanel();
  refreshControls();
  if (!splatNeedsLoad) persistAppliedConfig();
  return saved;
}

function setConfigStatus(text) {
  configStatus.textContent = text;
}

function writeLocalStorageJson(key, value, label = "state") {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    setConfigStatus(label + " save failed");
    console.error("Fox " + label + " storage write failed", error);
    return false;
  }
}

function saveConfig() {
  if (writeLocalStorageJson(
    CONFIG_STORAGE_KEY,
    configSnapshot(),
    "configuration"
  )) {
    setConfigStatus("saved v" + CONFIG_SCHEMA_VERSION);
  }
}

function exportEverything() {
  try {
    const liveConfig = configSnapshot();

    let savedConfig = null;
    const savedRaw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (savedRaw) {
      try {
        savedConfig = JSON.parse(savedRaw);
      } catch (error) {
        console.warn("Fox saved configuration export parse failed", error);
      }
    }

    const presetStore = {
      version: PRESET_STORAGE_VERSION,
      presets: readPresetStore(),
    };

    const exportedAt = new Date().toISOString();
    const bundle = {
      kind: "fox-state-export",
      exportVersion: 1,
      exportedAt,
      foxBuildVersion: FOX_BUILD_VERSION,
      configSchemaVersion: CONFIG_SCHEMA_VERSION,
      currentConfig: liveConfig,
      savedConfig,
      presetStore,
    };

    const safeTime = exportedAt
      .replace(/[:.]/g, "-")
      .replace("T", "_")
      .replace("Z", "");
    const blob = new Blob(
      [JSON.stringify(bundle, null, 2) + "\n"],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const download = document.createElement("a");
    download.href = url;
    download.download = "fox-state-" + safeTime + ".json";
    document.body.append(download);
    download.click();
    download.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);

    setConfigStatus(
      "exported " + presetStore.presets.length + " preset" +
      (presetStore.presets.length === 1 ? "" : "s")
    );
  } catch (error) {
    setConfigStatus("export failed");
    console.error("Fox state export failed", error);
  }
}

function loadConfig({ silent = false } = {}) {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) {
      if (!silent) setConfigStatus("no saved config");
      return false;
    }

    if (!silent) recordConfigHistory("load", false);
    applyConfig(JSON.parse(raw));

    // Do not rewrite migrated state here. Gaussian scale migration depends on
    // async-loaded capture bounds; writing configSnapshot() before that load
    // completes can permanently relabel an absolute legacy scale as normalized.
    // The next explicit Save persists the fully resolved semantic state.
    setConfigStatus("loaded v" + CONFIG_SCHEMA_VERSION);
    return true;
  } catch (error) {
    setConfigStatus("load failed");
    console.error("Fox config load failed", error);
    return false;
  }
}

function readPresetStore() {
  try {
    const raw = localStorage.getItem(PRESET_STORAGE_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    const presets = Array.isArray(parsed) ? parsed : parsed?.presets;
    if (!Array.isArray(presets)) return [];

    return presets.filter((preset) =>
      preset &&
      typeof preset.id === "string" &&
      typeof preset.name === "string" &&
      preset.name.trim().length > 0 &&
      preset.config &&
      typeof preset.config === "object"
    );
  } catch (error) {
    console.error("Fox preset store read failed", error);
    return [];
  }
}

function writePresetStore(presets) {
  return writeLocalStorageJson(
    PRESET_STORAGE_KEY,
    {
      version: PRESET_STORAGE_VERSION,
      presets,
    },
    "preset store"
  );
}

function presetId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "preset-" + Date.now() + "-" + Math.random().toString(36).slice(2);
}

function presetMeta(preset) {
  const version = Number.isFinite(preset.config?.version)
    ? "v" + preset.config.version
    : "config";
  const savedAt = preset.config?.savedAt ?? preset.updatedAt ?? preset.createdAt;
  if (!savedAt) return version;

  const date = new Date(savedAt);
  if (Number.isNaN(date.getTime())) return version;
  return version + " · " + date.toLocaleString();
}

let presetDragId = null;

function syncDemoPresetOrder(presets) {
  if (!demoRunning) return;
  demoPresetIds = presets.map((preset) => preset.id);
  if (!demoPresetIds.length) {
    demoPresetIndex = 0;
    return;
  }
  const activeIndex = demoActivePresetId
    ? demoPresetIds.indexOf(demoActivePresetId)
    : -1;
  demoPresetIndex =
    activeIndex >= 0
      ? (activeIndex + 1) % demoPresetIds.length
      : Math.min(demoPresetIndex, demoPresetIds.length - 1);
}

function reorderPreset(draggedId, targetId, placeAfter = false) {
  if (!draggedId || !targetId || draggedId === targetId) return false;
  const presets = readPresetStore();
  const from = presets.findIndex((preset) => preset.id === draggedId);
  if (from < 0) return false;

  const [dragged] = presets.splice(from, 1);
  const target = presets.findIndex((preset) => preset.id === targetId);
  if (target < 0) return false;

  presets.splice(target + (placeAfter ? 1 : 0), 0, dragged);
  if (!writePresetStore(presets)) return false;
  syncDemoPresetOrder(presets);
  renderPresetList();
  return true;
}

function renderPresetList() {
  presetList.replaceChildren();
  const presets = readPresetStore();

  if (presets.length === 0) {
    const empty = document.createElement("div");
    empty.className = "preset-empty";
    empty.textContent = "No presets saved.";
    presetList.append(empty);
    return;
  }

  for (const preset of presets) {
    const row = document.createElement("div");
    row.className = "preset-row";
    row.draggable = true;
    row.dataset.presetId = preset.id;
    row.addEventListener("dragstart", (event) => {
      presetDragId = preset.id;
      row.classList.add("dragging");
      event.dataTransfer?.setData("text/plain", preset.id);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    row.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (!presetDragId || presetDragId === preset.id) return;
      const rect = row.getBoundingClientRect();
      const after = event.clientY > rect.top + rect.height * 0.5;
      row.classList.toggle("drop-before", !after);
      row.classList.toggle("drop-after", after);
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    });
    row.addEventListener("dragleave", () => {
      row.classList.remove("drop-before", "drop-after");
    });
    row.addEventListener("drop", (event) => {
      event.preventDefault();
      const draggedId =
        presetDragId || event.dataTransfer?.getData("text/plain");
      const rect = row.getBoundingClientRect();
      const after = event.clientY > rect.top + rect.height * 0.5;
      row.classList.remove("drop-before", "drop-after");
      reorderPreset(draggedId, preset.id, after);
    });
    row.addEventListener("dragend", () => {
      presetDragId = null;
      for (const candidate of presetList.querySelectorAll(".preset-row")) {
        candidate.classList.remove(
          "dragging",
          "drop-before",
          "drop-after"
        );
      }
    });

    const button = document.createElement("button");
    button.type = "button";
    button.className = "preset-entry";

    const name = document.createElement("span");
    name.className = "preset-entry-name";
    name.textContent = preset.name;

    const meta = document.createElement("span");
    meta.className = "preset-entry-meta";
    meta.textContent = presetMeta(preset);

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "preset-delete";
    deleteButton.textContent = "Delete";
    deleteButton.setAttribute("aria-label", 'Delete preset "' + preset.name + '"');

    button.append(name, meta);
    button.addEventListener("click", () => loadPreset(preset.id));
    deleteButton.addEventListener("click", () => deletePreset(preset.id));
    row.append(button, deleteButton);
    presetList.append(row);
  }
}

function openPresetModal() {
  cpuInput.presetsPanelEnabled = true;
  renderPresetList();
  presetModal.hidden = false;
  presetCloseButton.focus();
}

function closePresetModal() {
  cpuInput.presetsPanelEnabled = false;
  presetModal.hidden = true;
  controlsPanel.focus?.();
}

function saveAsPreset() {
  const requested = window.prompt("Preset name");
  if (requested === null) return false;

  const name = requested.trim();
  if (!name) {
    setConfigStatus("preset needs a name");
    return false;
  }

  try {
    const presets = readPresetStore();
    const snapshot = configSnapshot();
    const existing = presets.find(
      (preset) => preset.name.toLocaleLowerCase() === name.toLocaleLowerCase()
    );

    if (existing) {
      if (!window.confirm('Replace preset "' + existing.name + '"?')) {
        return false;
      }
      existing.name = name;
      existing.config = snapshot;
      existing.updatedAt = snapshot.savedAt;
    } else {
      presets.unshift({
        id: presetId(),
        name,
        createdAt: snapshot.savedAt,
        config: snapshot,
      });
    }

    if (!writePresetStore(presets)) return false;
    renderPresetList();
    setConfigStatus('preset "' + name + '" saved');
    return true;
  } catch (error) {
    setConfigStatus("preset save failed");
    console.error("Fox preset save failed", error);
    return false;
  }
}

function deletePreset(id) {
  try {
    const presets = readPresetStore();
    const index = presets.findIndex((candidate) => candidate.id === id);
    if (index < 0) {
      setConfigStatus("preset not found");
      renderPresetList();
      return false;
    }

    const preset = presets[index];
    if (!window.confirm('Delete preset "' + preset.name + '"?')) {
      return false;
    }

    presets.splice(index, 1);
    if (!writePresetStore(presets)) return false;

    if (demoRunning) {
      demoPresetIds = presets.map((candidate) => candidate.id);
      demoPresetIndex = demoPresetIds.length
        ? demoPresetIndex % demoPresetIds.length
        : 0;

      if (!demoPresetIds.length) {
        cpuInput.demoModeEnabled = false;
        stopDemoMode();
        refreshControls();
      }
    }

    renderPresetList();
    setConfigStatus('preset "' + preset.name + '" deleted');
    return true;
  } catch (error) {
    setConfigStatus("preset delete failed");
    console.error("Fox preset delete failed", error);
    return false;
  }
}

function loadPreset(id, { recordHistory = true } = {}) {
  try {
    const presets = readPresetStore();
    const preset = presets.find((candidate) => candidate.id === id);
    if (!preset) {
      setConfigStatus("preset not found");
      renderPresetList();
      return false;
    }

    if (recordHistory) recordConfigHistory("preset:" + id, false);
    const keepPresetPanel = cpuInput.presetsPanelEnabled;
    const keepPresetPosition = [...cpuInput.presetsPanelPosition];
    applyConfig(preset.config, {
      consumeBlitOnLoad: true,
      persistCurrent: true,
    });
    cpuInput.presetsPanelEnabled = keepPresetPanel;
    cpuInput.presetsPanelPosition = keepPresetPosition;

    // applyConfig persists only after any asynchronous Gaussian source has
    // loaded and its scale-space normalization is stable. The preset itself
    // stays armed in the preset store so every demo cycle can trigger its
    // requested one-shot encoding again.

    setConfigStatus('preset "' + preset.name + '" loaded');
    renderPresetList();
    return true;
  } catch (error) {
    setConfigStatus("preset load failed");
    console.error("Fox preset load failed", error);
    return false;
  }
}

const SYSTEM_SPLAT_SOURCES = [];

let systemsAutomationInitialized = false;
let systemsLastFieldActive = false;
let systemsLastVoxelEncoded = false;
let systemsLastBlendActive = false;

function refreshPanelVisibility() {
  const systemsVisible =
    cpuInput.systemsPanelEnabled && !demoRunning;
  systemsPanel.hidden = !systemsVisible;

  const showExpert =
    demoRunning ||
    !cpuInput.systemsPanelEnabled ||
    cpuInput.expertModeEnabled;
  controlsPanel.style.display = showExpert ? "" : "none";
}

function systemsButton(label, active, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = active ? "[ON]" : "[OFF]";
  button.classList.toggle("active", !!active);
  button.setAttribute("aria-label", label);
  button.addEventListener("click", () => {
    action(!active);
    refreshControls();
    refreshSystemsPanel();
  });
  return button;
}

function systemsActionButton(label, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", () => {
    action();
    refreshControls();
    refreshSystemsPanel();
  });
  return button;
}

function systemsRow(parent, label, control) {
  const row = document.createElement("div");
  row.className = "systems-row";
  const name = document.createElement("span");
  name.textContent = label;
  row.append(name, control);
  parent.append(row);
  return row;
}

function systemsGroup(label, open = true) {
  const details = document.createElement("details");
  details.open = open;
  const summary = document.createElement("summary");
  summary.textContent = label;
  details.append(summary);
  systemsFields.append(details);
  return details;
}

function systemsSourceSelect() {
  const select = document.createElement("select");
  const sources = [...SYSTEM_SPLAT_SOURCES];
  const current = String(cpuInput.splatSourceUrl ?? "").trim();
  if (current && !sources.some((source) => source.url === current)) {
    sources.unshift({ label: "current source", url: current });
  }
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = sources.length ? "select source" : "no source list yet";
  select.append(placeholder);
  for (const source of sources) {
    const option = document.createElement("option");
    option.value = source.url;
    option.textContent = source.label || source.url;
    if (source.url === current) option.selected = true;
    select.append(option);
  }
  select.addEventListener("change", () => {
    if (!select.value) return;
    cpuInput.splatSourceUrl = select.value;
    void loadSplatUrlFromControls();
  });
  return select;
}

function systemMaterialEntries() {
  return readConfigLibrary().filter((entry) =>
    entry.kind === "sub" &&
    typeof entry.path === "string" &&
    entry.path.includes("particles") &&
    entry.path.endsWith("/graph material")
  );
}

function loadSystemScene(id) {
  const keepExpert = cpuInput.expertModeEnabled;
  const loaded = loadPreset(id);
  cpuInput.systemsPanelEnabled = true;
  cpuInput.expertModeEnabled = keepExpert;
  systemsAutomationInitialized = false;
  refreshPanelVisibility();
  refreshSystemsPanel();
  return loaded;
}

function refreshSystemsPanel() {
  if (!systemsFields) return;
  if (
    document.activeElement instanceof HTMLElement &&
    systemsPanel.contains(document.activeElement) &&
    document.activeElement.matches("select")
  ) {
    return;
  }

  systemsFields.replaceChildren();

  const distanceField = systemsGroup("distance fields", true);
  systemsRow(
    distanceField,
    "distance fields",
    systemsButton("distance fields", cpuInput.fieldRenderEnabled, (enabled) => {
      cpuInput.fieldRenderEnabled = enabled;
      if (enabled) systemsAutomationInitialized = false;
    })
  );

  const map = document.createElement("select");
  const mapNames = ["sphere", "cube", "bunny", "fractal", "fractal b", "asteroid"];
  for (let index = 0; index < mapNames.length; index++) {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = mapNames[index];
    option.selected = index === state.implicitMap;
    map.append(option);
  }
  map.addEventListener("change", () => {
    state.implicitMap = Number(map.value);
    cpuInput.fieldRenderEnabled = true;
    cpuInput.fieldVoxelizeEnabled = true;
    requestEncodingBlit();
    systemsAutomationInitialized = false;
    refreshControls();
    refreshSystemsPanel();
  });
  systemsRow(distanceField, "map", map);

  const backgroundActive =
    cpuInput.skyEnabled &&
    cpuInput.starsEnabled &&
    cpuInput.lightFlareEnabled &&
    cpuInput.marchEffortTintEnabled;
  systemsRow(
    distanceField,
    "background",
    systemsButton("background", backgroundActive, (enabled) => {
      cpuInput.skyEnabled = enabled;
      cpuInput.starsEnabled = enabled;
      cpuInput.lightFlareEnabled = enabled;
      cpuInput.marchEffortTintEnabled = enabled;
    })
  );

  const gaussian = systemsGroup("gaussian splats", true);
  systemsRow(
    gaussian,
    "gaussian splats",
    systemsButton("gaussian splats", cpuInput.splatEnabled, (enabled) => {
      cpuInput.splatEnabled = enabled;
      if (enabled) void ensureConfiguredSplatLoaded("Gaussian render");
    })
  );
  systemsRow(gaussian, "load", systemsSourceSelect());
  systemsRow(
    gaussian,
    "local source",
    systemsActionButton("LOAD FILE...", () => splatFilePicker.click())
  );

  const voxels = systemsGroup("voxel collision", true);
  const voxelCollisionActive =
    cpuInput.collisionVoxelsEnabled &&
    cpuInput.particleVoxelCollision &&
    cpuInput.fluidVoxelCollision;
  systemsRow(
    voxels,
    "voxel collision",
    systemsButton("voxel collision", voxelCollisionActive, (enabled) => {
      cpuInput.collisionVoxelsEnabled = enabled;
      cpuInput.particleVoxelCollision = enabled;
      cpuInput.fluidVoxelCollision = enabled;
    })
  );
  systemsRow(
    voxels,
    "encode",
    systemsActionButton("ENCODE TSDF", () => {
      requestDefaultTsdfCapture("SYSTEMS TSDF");
    })
  );
  systemsRow(
    voxels,
    "sculpt",
    systemsButton("sculpt", cpuInput.sculptEnabled, (enabled) => {
      cpuInput.sculptEnabled = enabled;
      if (enabled) cpuInput.voxelPreviewEnabled = true;
    })
  );
  systemsRow(
    voxels,
    "encoding",
    systemsActionButton("CLEAR", () => clearEncoding())
  );

  const simulations = systemsGroup("simulations", true);

  const particleGroup = document.createElement("details");
  particleGroup.open = true;
  const particleSummary = document.createElement("summary");
  particleSummary.textContent = "particles";
  particleGroup.append(particleSummary);
  simulations.append(particleGroup);

  const particleActive =
    cpuInput.particleSimEnabled || cpuInput.particleRenderEnabled;
  systemsRow(
    particleGroup,
    "particles",
    systemsButton("particles", particleActive, (enabled) => {
      cpuInput.particleSimEnabled = enabled;
      cpuInput.particleRenderEnabled = enabled;
    })
  );

  const materials = document.createElement("details");
  const materialsSummary = document.createElement("summary");
  materialsSummary.textContent = "materials";
  materials.append(materialsSummary);
  const materialList = document.createElement("div");
  materialList.className = "systems-list";
  const materialEntries = systemMaterialEntries();
  if (!materialEntries.length) {
    const empty = document.createElement("span");
    empty.textContent = "save graph-material sub-configs to list them here";
    empty.style.opacity = ".55";
    materialList.append(empty);
  } else {
    for (const entry of materialEntries) {
      materialList.append(
        systemsActionButton(entry.name, () => loadLibraryEntry(entry))
      );
    }
  }
  materials.append(materialList);
  particleGroup.append(materials);

  systemsRow(
    particleGroup,
    "light",
    systemsButton("particle light", cpuInput.particleLightingEnabled, (enabled) => {
      cpuInput.particleLightingEnabled = enabled;
    })
  );

  const fluidGroup = document.createElement("details");
  fluidGroup.open = true;
  const fluidSummary = document.createElement("summary");
  fluidSummary.textContent = "fluid";
  fluidGroup.append(fluidSummary);
  simulations.append(fluidGroup);

  const fluidActive = cpuInput.fluidSimEnabled || cpuInput.fluidRenderEnabled;
  systemsRow(
    fluidGroup,
    "fluid",
    systemsButton("fluid", fluidActive, (enabled) => {
      cpuInput.fluidSimEnabled = enabled;
      cpuInput.fluidRenderEnabled = enabled;
    })
  );

  const renderModes = document.createElement("details");
  const renderSummary = document.createElement("summary");
  renderSummary.textContent = "render modes";
  renderModes.append(renderSummary);
  const fluidModes = [
    ["dye", "fluidDyeEnabled"],
    ["pressure", "fluidPressureEnabled"],
    ["uv", "fluidUvEnabled"],
    ["velocity", "fluidVelocityEnabled"],
    ["vorticity", "fluidVorticityEnabled"],
  ];
  for (const [label, key] of fluidModes) {
    systemsRow(
      renderModes,
      label,
      systemsButton(label, cpuInput[key], (enabled) => {
        cpuInput[key] = enabled;
      })
    );
  }
  fluidGroup.append(renderModes);

  const scenes = systemsGroup("scenes", true);
  const sceneList = document.createElement("div");
  sceneList.className = "systems-list";
  const presets = readPresetStore();
  if (!presets.length) {
    const empty = document.createElement("span");
    empty.textContent = "no demo configurations";
    empty.style.opacity = ".55";
    sceneList.append(empty);
  } else {
    for (const preset of presets) {
      sceneList.append(
        systemsActionButton(preset.name, () => loadSystemScene(preset.id))
      );
    }
  }
  scenes.append(sceneList);

  const help = systemsGroup("help", false);
  const hotkeys = document.createElement("div");
  hotkeys.className = "systems-help";
  hotkeys.textContent =
    "SPACE  lock / prior view\n" +
    "O      orbit\n" +
    "X / LEFT   slower\n" +
    "Z / RIGHT  faster\n" +
    "UP / DOWN  sculpt size\n" +
    "SHIFT  turbo\n" +
    "WASD   move / orbit\n" +
    "Q / E  down / up\n" +
    "R      reset simulations\n" +
    "P      pause\n" +
    "double-click  move to";
  help.append(hotkeys);

  const expert = document.createElement("button");
  expert.id = "systems-expert";
  expert.type = "button";
  expert.textContent = cpuInput.expertModeEnabled
    ? "[EXPERT MODE ON]"
    : "[EXPERT MODE]";
  expert.addEventListener("click", () => {
    cpuInput.expertModeEnabled = !cpuInput.expertModeEnabled;
    if (cpuInput.expertModeEnabled) {
      controlsPanel.classList.remove("collapsed");
      controlsToggle.textContent = String.fromCharCode(9660);
    }
    refreshPanelVisibility();
    refreshSystemsPanel();
  });
  systemsFields.append(expert);
}

function applySystemsAutomation() {
  if (!cpuInput.systemsPanelEnabled || demoRunning) {
    systemsAutomationInitialized = false;
    return;
  }

  const fieldActive = !!cpuInput.fieldRenderEnabled;
  const voxelEncoded =
    !!voxelSystem.hasEncoding && !voxelSystem.rebuildRequested;

  if (
    !systemsAutomationInitialized ||
    (fieldActive && !systemsLastFieldActive)
  ) {
    if (fieldActive) {
      cpuInput.collisionDistanceFieldEnabled = true;
      cpuInput.particleImplicitCollision = true;
      cpuInput.fluidImplicitCollision = true;
    }
  }

  if (
    !systemsAutomationInitialized ||
    (voxelEncoded && !systemsLastVoxelEncoded)
  ) {
    if (voxelEncoded) {
      cpuInput.collisionVoxelsEnabled = true;
      cpuInput.particleVoxelCollision = true;
      cpuInput.fluidVoxelCollision = true;
    }
  }

  const blendActive =
    !!cpuInput.splatEnabled &&
    !!cpuInput.voxelPreviewEnabled &&
    voxelEncoded;
  if (
    !systemsAutomationInitialized ||
    blendActive !== systemsLastBlendActive
  ) {
    refreshSystemsPanel();
  }

  systemsLastFieldActive = fieldActive;
  systemsLastVoxelEncoded = voxelEncoded;
  systemsLastBlendActive = blendActive;
  systemsAutomationInitialized = true;
}

function systemsSplatVoxelBlendActive() {
  return (
    cpuInput.systemsPanelEnabled &&
    !demoRunning &&
    cpuInput.splatEnabled &&
    cpuInput.voxelPreviewEnabled &&
    voxelSystem.hasEncoding &&
    !voxelSystem.rebuildRequested
  );
}

const CONFIG_LIBRARY_FULL_PATH = "__full__";
let configPanelMode = "configuration";
let configModeDropdownState = {};
let configEditReturnMode = "configuration";

function bindConfigModeDropdown(details, path, defaultOpen = false) {
  details.dataset.configModeDropdownPath = path;
  details.open =
    typeof configModeDropdownState[path] === "boolean"
      ? configModeDropdownState[path]
      : !!defaultOpen;
  details.addEventListener("toggle", () => {
    configModeDropdownState[path] = details.open;
  });
}

function cloneConfigValue(value) {
  if (value == null || typeof value !== "object") return value;
  if (globalThis.structuredClone) return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function readConfigLibrary() {
  try {
    const raw = localStorage.getItem(CONFIG_LIBRARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const entries = Array.isArray(parsed) ? parsed : parsed?.entries;
    return Array.isArray(entries) ? entries.filter((entry) =>
      entry && typeof entry.id === "string" && typeof entry.name === "string"
    ) : [];
  } catch (error) {
    console.error("Fox configuration library read failed", error);
    return [];
  }
}

function writeConfigLibrary(entries) {
  return writeLocalStorageJson(
    CONFIG_LIBRARY_STORAGE_KEY,
    {
      version: CONFIG_LIBRARY_VERSION,
      entries,
    },
    "configuration library"
  );
}

function configLibraryId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return "config-" + Date.now() + "-" + Math.random().toString(36).slice(2);
}

const CRYSTAL_CUBIC_REFERENCE_ID =
  "reference-crystal-cubic-grain-aligned-20261026";

function ensureCrystalCubicReferenceConfiguration() {
  const entries = readConfigLibrary();
  const existing = entries.find((entry) =>
    entry.id === CRYSTAL_CUBIC_REFERENCE_ID ||
    entry.name === "Crystal Cubic — Grain Aligned (3:10)"
  );
  if (existing) {
    if (existing.config?.version !== CONFIG_SCHEMA_VERSION) {
      existing.config = cloneConfigValue(migrateConfig(
        cloneConfigValue(existing.config)
      ));
      existing.updatedAt = new Date().toISOString();
      writeConfigLibrary(entries);
    }
    return;
  }

  // Rebuild the successful 2026-10-26 15:10 cubic material from the operator
  // screenshots. Start from the existing Crystal preset when available so all
  // unrelated scene/emitter/neighborhood settings remain exactly as authored.
  const crystalPreset = readPresetStore().find((preset) =>
    preset.name.trim().toLocaleLowerCase() === "crystal"
  );
  const snapshot = crystalPreset?.config
    ? cloneConfigValue(migrateConfig(cloneConfigValue(crystalPreset.config)))
    : configSnapshot();

  snapshot.version = CONFIG_SCHEMA_VERSION;
  snapshot.savedAt = new Date().toISOString();
  snapshot.cpu ??= {};
  snapshot.cpu.particles ??= {};
  Object.assign(snapshot.cpu.particles, {
    count: 262144,
    radius: 0.0001,
    gravity: 0,
    damping: 0.05,
    graphCompression: 8192,
    graphTension: 32,
    graphNormalDamping: 512,
    bondLength: 0.006,
    graphCrystal: 0,
    graphBondStrength: 0,
    graphCrystalSpacing: 0,
    graphHierarchyStrength: 0,
    valenceMode: 2,
    valenceInterpolant: 1,
    valenceWeight: 3,
    valenceWidth: 0.0005,
    valenceStiffness: 65536,
    valenceCutoff: 0.8,
    valenceInertia: 512,
    valenceSpinDamping: 10,
    valenceCooperativeStrength: 512,
    valenceCooperativeExponent: 512,
    valenceBondGrowth: 8192,
    valenceBondDecay: 32,
    valenceTorsionRatio: 2,
    valenceGrainWidth: 0.01,
    valenceGrainSpinDamping: 0.5,
    valenceGrainInfluence: 1,
  });

  const now = snapshot.savedAt;
  entries.unshift({
    id: CRYSTAL_CUBIC_REFERENCE_ID,
    kind: "full",
    path: CONFIG_LIBRARY_FULL_PATH,
    name: "Crystal Cubic — Grain Aligned (3:10)",
    createdAt: now,
    updatedAt: now,
    config: snapshot,
  });
  if (!writeConfigLibrary(entries)) {
    console.warn("Could not install recovered cubic crystal reference config");
  }
}

function findConfigNode(path) {
  let found = null;
  const visit = (fields, parentPath) => {
    for (const spec of fields) {
      if (!spec.subgroup) continue;
      const nextPath = configDropdownPath(parentPath, spec.name);
      if (nextPath === path) {
        found = spec;
        return;
      }
      visit(spec.fields, nextPath);
      if (found) return;
    }
  };
  for (const group of CONFIG_GROUPS) {
    const groupPath = configDropdownPath("", group.name);
    if (groupPath === path) return group;
    visit(group.fields, groupPath);
    if (found) return found;
  }
  return null;
}

function collectConfigSpecs(node, output = []) {
  for (const spec of node?.fields ?? []) {
    if (spec.subgroup) collectConfigSpecs(spec, output);
    else if (!spec.action && !spec.readOnly && spec.key) output.push(spec);
  }
  return output;
}

function allConfigSpecs() {
  const output = [];
  for (const group of CONFIG_GROUPS) collectConfigSpecs(group, output);
  return output;
}

function specIdentity(spec) {
  return [
    spec.cpuOnly ? "cpu" : "gpu",
    spec.key,
    spec.index == null ? "" : String(spec.index),
  ].join(":");
}

function captureSubConfiguration(path) {
  const node = findConfigNode(path);
  if (!node) return [];
  return collectConfigSpecs(node).map((spec) => ({
    id: specIdentity(spec),
    value: cloneConfigValue(getSpecValue(spec)),
  }));
}

function applySubConfiguration(values, label) {
  const byId = new Map(allConfigSpecs().map((spec) => [specIdentity(spec), spec]));
  recordConfigHistory("subconfig:" + label, false);
  configHistoryApplying = true;
  try {
    for (const saved of values ?? []) {
      const spec = byId.get(saved.id);
      if (!spec) continue;
      setSpecValue(spec, cloneConfigValue(saved.value));
    }
  } finally {
    configHistoryApplying = false;
  }
  applyUiPreferences();
  refreshControls();
  refreshCameraStatus();
}

function upsertLibraryEntry({ kind, path, name, existingId = null }) {
  const trimmed = String(name ?? "").trim();
  if (!trimmed) return false;
  const entries = readConfigLibrary();
  const now = new Date().toISOString();
  const existing = existingId
    ? entries.find((entry) => entry.id === existingId)
    : entries.find((entry) =>
        entry.kind === kind &&
        entry.path === path &&
        entry.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase()
      );

  if (existing && !existingId &&
      !window.confirm('Overwrite "' + existing.name + '"?')) {
    return false;
  }

  const entry = existing ?? { id: configLibraryId(), createdAt: now };
  entry.kind = kind;
  entry.path = path;
  entry.name = trimmed;
  entry.updatedAt = now;
  if (kind === "sub") {
    entry.values = captureSubConfiguration(path);
    delete entry.config;
  } else {
    entry.config = configSnapshot();
    delete entry.values;
  }

  if (!existing) entries.unshift(entry);
  if (!writeConfigLibrary(entries)) return false;
  writeLocalStorageJson(
    CONFIG_STORAGE_KEY,
    configSnapshot(),
    "current configuration"
  );
  setConfigStatus('saved "' + trimmed + '"');
  return true;
}

function promptSaveLibraryEntry(kind, path, existing = null) {
  if (existing) {
    if (!window.confirm('Overwrite "' + existing.name + '"?')) return false;
    return upsertLibraryEntry({
      kind, path, name: existing.name, existingId: existing.id,
    });
  }
  const requested = window.prompt("Configuration name");
  if (requested === null) return false;
  return upsertLibraryEntry({ kind, path, name: requested });
}

function saveDemoConfiguration(existing = null) {
  const requested = existing
    ? existing.name
    : window.prompt("Demo configuration name");
  if (requested === null) return false;
  const name = String(requested).trim();
  if (!name) return false;
  const presets = readPresetStore();
  const match = existing ?? presets.find((preset) =>
    preset.name.toLocaleLowerCase() === name.toLocaleLowerCase()
  );
  if (match && !existing &&
      !window.confirm('Overwrite demo "' + match.name + '"?')) return false;
  if (existing &&
      !window.confirm('Overwrite demo "' + existing.name + '"?')) return false;

  const snapshot = configSnapshot();
  if (match) {
    match.name = name;
    match.config = snapshot;
    match.updatedAt = snapshot.savedAt;
  } else {
    presets.unshift({
      id: presetId(), name, createdAt: snapshot.savedAt, config: snapshot,
    });
  }
  if (!writePresetStore(presets)) return false;
  renderPresetList();
  writeLocalStorageJson(CONFIG_STORAGE_KEY, snapshot, "current configuration");
  return true;
}

function quickSaveConfiguration() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  const name =
    "quicksave " +
    now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()) +
    " " + pad(now.getHours()) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds());
  return upsertLibraryEntry({
    kind: "quick", path: CONFIG_LIBRARY_FULL_PATH, name,
  });
}

function loadLibraryEntry(entry) {
  if (!entry) return false;
  if (entry.kind === "sub") {
    applySubConfiguration(entry.values, entry.id);
    writeLocalStorageJson(
      CONFIG_STORAGE_KEY,
      configSnapshot(),
      "current configuration"
    );
  } else {
    recordConfigHistory("load:" + entry.id, false);
    applyConfig(entry.config, { persistCurrent: true });
  }
  setConfigStatus('loaded "' + entry.name + '"');
  return true;
}

function quickLoadConfiguration() {
  const quick = readConfigLibrary()
    .filter((entry) => entry.kind === "quick")
    .sort((a, b) =>
      String(b.updatedAt).localeCompare(String(a.updatedAt))
    )[0];
  if (!quick) {
    setConfigStatus("no quicksave");
    return false;
  }
  return loadLibraryEntry(quick);
}

function deleteLibraryEntry(entry) {
  if (!entry || !window.confirm('Delete "' + entry.name + '"?')) return false;
  if (!writeConfigLibrary(
    readConfigLibrary().filter((candidate) => candidate.id !== entry.id)
  )) {
    return false;
  }
  renderConfigPanelMode();
  return true;
}

function renameLibraryEntry(entry) {
  const requested = window.prompt("Rename configuration", entry.name);
  if (requested === null) return false;
  const name = requested.trim();
  if (!name) return false;
  const entries = readConfigLibrary();
  const match = entries.find((candidate) => candidate.id === entry.id);
  if (!match) return false;
  match.name = name;
  match.updatedAt = new Date().toISOString();
  if (!writeConfigLibrary(entries)) return false;
  renderConfigPanelMode();
  return true;
}

function exportConfigurationBundle(prefix = "fox-configurations", { includeAllQuicks = false } = {}) {
  const exportedAt = new Date().toISOString();
  const bundle = {
    kind: "fox-configuration-library",
    exportVersion: 1,
    exportedAt,
    foxBuildVersion: FOX_BUILD_VERSION,
    configSchemaVersion: CONFIG_SCHEMA_VERSION,
    currentConfig: configSnapshot(),
    savedConfig: (() => {
      try { return JSON.parse(localStorage.getItem(CONFIG_STORAGE_KEY) ?? "null"); }
      catch { return null; }
    })(),
    library: {
      version: CONFIG_LIBRARY_VERSION,
      entries: selectFoxExportEntries(readConfigLibrary(), { includeAllQuicks }),
    },
    demos: {
      version: PRESET_STORAGE_VERSION,
      presets: readPresetStore(),
    },
  };
  const safeTime = exportedAt
    .replace(/[:.]/g, "-").replace("T", "_").replace("Z", "");
  const blob = new Blob([JSON.stringify(bundle, null, 2) + "\n"], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const download = document.createElement("a");
  download.href = url;
  download.download = prefix + "-" + safeTime + ".json";
  document.body.append(download);
  download.click();
  download.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  setConfigStatus("configurations exported");
}

function importConfigurationBundle() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    let backup = null;
    try {
      const plan = normalizeFoxImport(JSON.parse(await file.text()), migrateConfig);
      const options = plan.currentConfig && plan.savedConfig ? "CURRENT, SAVED, NONE"
        : plan.currentConfig ? "CURRENT, NONE" : plan.savedConfig ? "SAVED, NONE" : "NONE";
      const selected = plan.kind === "single-config" ? "CURRENT"
        : window.prompt("Load from " + file.name + ": " + options +
          " (Cancel aborts)", plan.currentConfig ? "CURRENT" : plan.savedConfig ? "SAVED" : "NONE")?.trim().toUpperCase();
      if (selected == null) return;
      const selectedConfig = selected === "CURRENT" ? plan.currentConfig
        : selected === "SAVED" ? plan.savedConfig : null;
      if (!["CURRENT", "SAVED", "NONE"].includes(selected) ||
          (selected !== "NONE" && !selectedConfig)) throw Error("Invalid configuration selection");
      const hasSaved = plan.libraryEntries !== null || plan.presets !== null;
      const mode = hasSaved ? window.prompt("Saved configs and demos: MERGE retains existing; REPLACE overwrites imported collections (Cancel aborts)", "MERGE")?.trim().toUpperCase() : "MERGE";
      if (mode == null) return;
      if (!["MERGE", "REPLACE"].includes(mode)) throw Error("Choose MERGE or REPLACE");
      if (!selectedConfig && !hasSaved) throw Error("No configuration selected");
      const library = plan.libraryEntries === null ? null : mode === "REPLACE"
        ? {entries:plan.libraryEntries, added:plan.libraryEntries.length, skipped:0}
        : mergeFoxEntries(readConfigLibrary(), plan.libraryEntries, "library");
      const demos = plan.presets === null ? null : mode === "REPLACE"
        ? {entries:plan.presets, added:plan.presets.length, skipped:0}
        : mergeFoxEntries(readPresetStore(), plan.presets, "presets");
      // A separate download captures the prior live state and complete library.
      exportConfigurationBundle("fox-before-import", { includeAllQuicks: true });
      backup = [CONFIG_LIBRARY_STORAGE_KEY, PRESET_STORAGE_KEY, CONFIG_STORAGE_KEY]
        .map(key => [key, localStorage.getItem(key)]);
      recordConfigHistory("import:" + file.name, false);
      if (library && !writeConfigLibrary(library.entries)) throw Error("Library storage write failed");
      if (demos && !writePresetStore(demos.entries)) throw Error("Demo storage write failed");
      if (selectedConfig) applyConfig(selectedConfig, {persistCurrent:true});
      backup = null;
      renderPresetList();
      renderConfigPanelMode();
      const added = (library?.added ?? 0) + (demos?.added ?? 0);
      const skipped = (library?.skipped ?? 0) + (demos?.skipped ?? 0);
      setConfigStatus("imported " + (selectedConfig ? "configuration" : "library") +
        " · " + added + " entries" + (skipped ? " · " + skipped + " kept" : ""));
    } catch (error) {
      if (backup) {
        try {
          for (const [key, value] of backup) {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
          }
        } catch (restoreError) {
          console.error("Import rollback failed; restore fox-before-import backup", restoreError);
        }
      }
      setConfigStatus("import failed: " + error.message);
      console.error("Fox configuration import failed", error);
    }
  }, {once:true});
  input.click();
}

function configModeButton(label, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "config-mode-action";
  button.textContent = label;
  button.addEventListener("click", action);
  return button;
}

function configModeSpacer() {
  const spacer = document.createElement("span");
  spacer.className = "config-mode-spacer";
  return spacer;
}

function renderSavedEntry(parent, entry, mode) {
  const row = document.createElement("div");
  row.className = "config-saved-row";
  const name = document.createElement("span");
  name.className = "config-saved-name";
  name.textContent = entry.name;
  row.append(name);

  if (mode === "save") {
    name.classList.add("editable");
    name.title = "Overwrite this save";
    name.addEventListener("click", () => {
      if (promptSaveLibraryEntry(entry.kind, entry.path, entry)) {
        setConfigPanelMode("configuration");
      }
    });
  } else if (mode === "load") {
    row.append(configModeButton("LOAD", () => {
      loadLibraryEntry(entry);
      setConfigPanelMode("configuration");
    }));
  } else if (mode === "edit") {
    name.classList.add("editable");
    name.title = "Rename";
    name.addEventListener("click", () => renameLibraryEntry(entry));
    row.append(configModeButton("DELETE", () => deleteLibraryEntry(entry)));
  }
  parent.append(row);
}

function renderDemoEntry(parent, preset, mode) {
  const row = document.createElement("div");
  row.className = "config-saved-row";
  const name = document.createElement("span");
  name.className = "config-saved-name";
  name.textContent = preset.name;
  row.append(name);

  if (mode === "save") {
    name.classList.add("editable");
    name.addEventListener("click", () => {
      if (saveDemoConfiguration(preset)) {
        setConfigPanelMode("configuration");
      }
    });
  } else if (mode === "load") {
    row.append(configModeButton("LOAD", () => {
      loadPreset(preset.id);
      setConfigPanelMode("configuration");
    }));
  } else if (mode === "edit") {
    name.classList.add("editable");
    name.addEventListener("click", () => {
      const requested = window.prompt(
        "Rename demo configuration", preset.name
      );
      if (requested === null || !requested.trim()) return;
      const presets = readPresetStore();
      const match = presets.find((candidate) => candidate.id === preset.id);
      if (!match) return;
      match.name = requested.trim();
      match.updatedAt = new Date().toISOString();
      if (!writePresetStore(presets)) return;
      renderPresetList();
      renderConfigPanelMode();
    });
    row.append(configModeButton("DELETE", () => {
      deletePreset(preset.id);
      renderConfigPanelMode();
    }));
  }
  parent.append(row);
}

function appendConfigurationSaveTree(parent, node, path, mode, depth = 0) {
  const details = document.createElement("details");
  details.classList.add(depth === 0 ? "config-category" : "subgroup");
  details.dataset.configDropdownPath = path;
  bindConfigModeDropdown(details, "tree:" + path, !!node.open);

  const summary = document.createElement("summary");
  summary.className = "config-save-summary";
  const label = document.createElement("span");
  label.textContent = node.name;
  summary.append(label);

  if (mode === "save") {
    const save = configModeButton("SAVE AS", (event) => {
      event.stopPropagation();
      if (promptSaveLibraryEntry("sub", path)) {
        setConfigPanelMode("configuration");
      }
    });
    save.addEventListener("pointerdown", (event) => event.stopPropagation());
    summary.append(save);
  }
  details.append(summary);

  const entries = readConfigLibrary().filter((entry) =>
    entry.kind === "sub" && entry.path === path
  );
  for (const entry of entries) renderSavedEntry(details, entry, mode);

  for (const spec of node.fields ?? []) {
    if (!spec.subgroup) continue;
    appendConfigurationSaveTree(
      details,
      spec,
      configDropdownPath(path, spec.name),
      mode,
      depth + 1
    );
  }
  parent.append(details);
}

function renderConfigPanelMode() {
  const mode = configPanelMode;
  const configurationMode = mode === "configuration";
  controlFields.hidden = !configurationMode;
  configModeView.hidden = configurationMode;

  configActions.replaceChildren();
  configFooter.replaceChildren();

  if (configurationMode) {
    controlsTitleText.textContent =
      "FOX CONFIGURATION \u00b7 v" + FOX_BUILD_VERSION;
    configActions.append(saveConfigButton, loadConfigButton, configStatus);
    configFooter.append(undoConfigButton, redoConfigButton);
    return;
  }

  controlsTitleText.textContent =
    mode.toUpperCase() + " FOX CONFIGURATION \u00b7 v" + FOX_BUILD_VERSION;

  if (mode === "save") {
    configActions.append(
      configModeButton("QUICK SAVE", () => {
        if (quickSaveConfiguration()) {
          setConfigPanelMode("configuration");
        }
      }),
      configModeSpacer(),
      configModeButton("CANCEL", () =>
        setConfigPanelMode("configuration")
      )
    );
    configFooter.append(
      configModeButton("EDIT", () => setConfigPanelMode("edit")),
      configModeButton("EXPORT", () => {
        exportConfigurationBundle();
        setConfigPanelMode("configuration");
      })
    );
  } else if (mode === "load") {
    configActions.append(
      configModeButton("QUICK LOAD", () => {
        if (quickLoadConfiguration()) {
          setConfigPanelMode("configuration");
        }
      }),
      configModeSpacer(),
      configModeButton("CANCEL", () =>
        setConfigPanelMode("configuration")
      )
    );
    configFooter.append(
      configModeButton("EDIT", () => setConfigPanelMode("edit")),
      configModeButton("IMPORT FILE", importConfigurationBundle)
    );
  } else {
    configActions.append(
      configModeSpacer(),
      configModeButton("CANCEL", () =>
        setConfigPanelMode(configEditReturnMode)
      )
    );
    configFooter.append(
      configModeButton("EXPORT", () => exportConfigurationBundle())
    );
  }

  configModeView.replaceChildren();
  const library = readConfigLibrary();

  const root = document.createElement("details");
  root.classList.add("config-category");
  bindConfigModeDropdown(root, "root", true);
  const rootSummary = document.createElement("summary");
  rootSummary.className = "config-save-summary";
  const rootLabel = document.createElement("span");
  rootLabel.textContent =
    mode === "save" ? "full configuration" : "configuration";
  rootSummary.append(rootLabel);
  if (mode === "save") {
    const saveFull = configModeButton("SAVE AS", (event) => {
      event.stopPropagation();
      if (promptSaveLibraryEntry("full", CONFIG_LIBRARY_FULL_PATH)) {
        setConfigPanelMode("configuration");
      }
    });
    saveFull.addEventListener(
      "pointerdown", (event) => event.stopPropagation()
    );
    rootSummary.append(saveFull);
  }
  root.append(rootSummary);
  for (const entry of library.filter(
    (candidate) => candidate.kind === "full"
  )) {
    renderSavedEntry(root, entry, mode);
  }
  for (const group of CONFIG_GROUPS) {
    appendConfigurationSaveTree(
      root,
      group,
      configDropdownPath("", group.name),
      mode,
      0
    );
  }
  configModeView.append(root);

  const demos = document.createElement("details");
  demos.classList.add("config-category");
  bindConfigModeDropdown(demos, "demos", true);
  const demoSummary = document.createElement("summary");
  demoSummary.className = "config-save-summary";
  const demoLabel = document.createElement("span");
  demoLabel.textContent =
    mode === "save" ? "demo configuration" : "demo configurations";
  demoSummary.append(demoLabel);
  if (mode === "save") {
    const saveDemo = configModeButton("SAVE AS", (event) => {
      event.stopPropagation();
      if (saveDemoConfiguration()) {
        setConfigPanelMode("configuration");
      }
    });
    saveDemo.addEventListener(
      "pointerdown", (event) => event.stopPropagation()
    );
    demoSummary.append(saveDemo);
  }
  demos.append(demoSummary);
  for (const preset of readPresetStore()) {
    renderDemoEntry(demos, preset, mode);
  }
  configModeView.append(demos);

  if (mode !== "save") {
    const quicks = document.createElement("details");
    quicks.classList.add("config-category");
    bindConfigModeDropdown(quicks, "quicks", true);
    const quickSummary = document.createElement("summary");
    quickSummary.textContent = "quick saves";
    quicks.append(quickSummary);
    const quickEntries = library
      .filter((entry) => entry.kind === "quick")
      .sort((a, b) =>
        String(b.updatedAt).localeCompare(String(a.updatedAt))
      );
    if (!quickEntries.length) {
      const empty = document.createElement("div");
      empty.className = "config-mode-empty";
      empty.textContent = "No quick saves.";
      quicks.append(empty);
    }
    for (const entry of quickEntries) {
      renderSavedEntry(quicks, entry, mode);
    }
    configModeView.append(quicks);
  }
}

function setConfigPanelMode(mode) {
  if (mode === "edit" && configPanelMode !== "edit") {
    configEditReturnMode = configPanelMode;
  }
  if (configPanelMode === "configuration" &&
      mode !== "configuration") {
    // Save/load/edit browsing has its own transient tree state. Do not borrow
    // the live configuration dropdown state: doing so made browser sections
    // mysteriously inherit and then snap back to unrelated control menus.
    configModeDropdownState = {};
    closePrecisionPanel();
  }
  configPanelMode = mode;
  renderConfigPanelMode();
}

saveConfigButton.addEventListener(
  "click", () => setConfigPanelMode("save")
);
loadConfigButton.addEventListener(
  "click", () => setConfigPanelMode("load")
);

applyUiPreferences();
buildControls();
renderConfigPanelMode();
refreshPanelVisibility();
refreshSystemsPanel();

let fieldTexture = null;
let fieldView = null;
let fieldDepthTexture = null;
let fieldDepthView = null;
let presentBindGroup = null;
let renderWidth = 0;
let renderHeight = 0;
let adaptiveRenderScale = null;

function configuredRenderScale() {
  return Math.min(Math.max(state.render[0], 0.1), 1.0);
}

function adaptiveMinimumScale() {
  return Math.min(
    configuredRenderScale(),
    Math.min(Math.max(cpuInput.adaptiveFpsMinScale, 0.1), 1.0)
  );
}

function effectiveRenderScale() {
  const configured = configuredRenderScale();
  if (!cpuInput.adaptiveFpsEnabled) return configured;

  const minimum = adaptiveMinimumScale();
  if (!Number.isFinite(adaptiveRenderScale)) {
    adaptiveRenderScale = configured;
  }
  adaptiveRenderScale = Math.min(
    Math.max(adaptiveRenderScale, minimum),
    configured
  );
  return adaptiveRenderScale;
}

function updateAdaptiveRenderScale(measuredFps) {
  const configured = configuredRenderScale();
  if (!cpuInput.adaptiveFpsEnabled) {
    adaptiveRenderScale = configured;
    return false;
  }

  const minimum = adaptiveMinimumScale();
  const target = Math.min(
    Math.max(cpuInput.adaptiveFpsTarget, 10),
    240
  );
  const current = effectiveRenderScale();
  if (!Number.isFinite(measuredFps) || measuredFps <= 0) return false;

  let desired = current;
  if (measuredFps < target * 0.97) {
    desired = current * Math.sqrt(
      Math.max(measuredFps, 1) / target
    );
    desired = Math.max(desired, current - 0.12);
  } else if (measuredFps > target * 1.08) {
    desired = current * Math.sqrt(measuredFps / target);
    desired = Math.min(desired, current + 0.04);
  } else {
    return false;
  }

  desired = Math.min(Math.max(desired, minimum), configured);
  const next = Math.round(desired * 100) / 100;
  if (Math.abs(next - current) < 0.005) return false;
  adaptiveRenderScale = next;
  return true;
}

function rebuildTargets() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const displayWidth = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const displayHeight = Math.max(1, Math.floor(canvas.clientHeight * dpr));

  if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
    canvas.width = displayWidth;
    canvas.height = displayHeight;
  }

  const scale = effectiveRenderScale();
  const nextWidth = Math.max(1, Math.floor(displayWidth * scale));
  const nextHeight = Math.max(1, Math.floor(displayHeight * scale));

  if (nextWidth === renderWidth && nextHeight === renderHeight && fieldTexture) {
    return;
  }

  fieldTexture?.destroy();
  fieldDepthTexture?.destroy();
  renderWidth = nextWidth;
  renderHeight = nextHeight;

  fieldTexture = device.createTexture({
    label: "Field Color",
    size: [renderWidth, renderHeight],
    format: "rgba8unorm",
    usage:
      GPUTextureUsage.STORAGE_BINDING |
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.RENDER_ATTACHMENT |
      GPUTextureUsage.COPY_SRC,
  });
  fieldView = fieldTexture.createView();

  fieldDepthTexture = device.createTexture({
    label: "Field Depth",
    size: [renderWidth, renderHeight],
    format: "r32float",
    usage:
      GPUTextureUsage.STORAGE_BINDING |
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_SRC,
  });
  fieldDepthView = fieldDepthTexture.createView();
  gpuMemoryInspector.registerTexture("field-color", fieldTexture, {
    name:"Render Pass / Field Color", width:renderWidth, height:renderHeight,
    format:"rgba8unorm", writer:"field shader + compositing"
  });
  gpuMemoryInspector.registerTexture("field-depth", fieldDepthTexture, {
    name:"Render Pass / Field Depth", width:renderWidth, height:renderHeight,
    format:"r32float", writer:"field shader"
  });

  voxelSystem.createRenderBindGroup(fieldView, fieldDepthView);
  sceneGuides.setDepthView(fieldDepthView);
  splatSystem.setFieldDepthView(fieldDepthView);
  particleSystem.setRenderSize(renderWidth, renderHeight);
  particleSystem.setFieldDepthView(fieldDepthView);
  fluidSystem.setFieldDepthView(fieldDepthView);

  presentBindGroup = device.createBindGroup({
    label: "Present Bind Group",
    layout: presentPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: fieldView },
      { binding: 1, resource: sampler },
    ],
  });
}

const camera = {
  mode: "free",
  yaw: Math.atan2(state.cameraForward[0], state.cameraForward[2]),
  pitch: Math.asin(state.cameraForward[1]),
  velocity: [0, 0, 0],
  orbitTarget: [0, 0, 0],
  orbitRadius: 1,
};
let previousUnlockedViewMode = "free";

undoConfigButton.addEventListener("click", undoConfig);
redoConfigButton.addEventListener("click", redoConfig);
presetCloseButton.addEventListener("click", closePresetModal);
presetModal.addEventListener("click", (event) => {
  if (event.target === presetModal) closePresetModal();
});

function keyboardEditingTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.matches("textarea,select")) return true;
  if (!(target instanceof HTMLInputElement)) return false;
  return ["text", "search", "url", "email", "password", "tel"].includes(
    target.type
  );
}

document.addEventListener("keydown", (event) => {
  const target = event.target;
  const editing = keyboardEditingTarget(target);
  const modifier = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();

  if (modifier && !editing && key === "z") {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.shiftKey) redoConfig();
    else undoConfig();
    return;
  }
  if (event.ctrlKey && !editing && key === "y") {
    event.preventDefault();
    event.stopImmediatePropagation();
    redoConfig();
    return;
  }
  if (event.key === "Escape" && !presetModal.hidden) {
    closePresetModal();
  }
});

const travel = {
  mode: "idle",
  target: [0, 0, 0],
  stop: [0, 0, 0],
  initialDistance: 0,
  hasTarget: false,
};

const isPublicFoxHost = () => ["alleycatsphinx.github.io", "fox.secantastronomy.com"].includes(location.hostname);
const RETIRED_PUBLIC_CONFIG_IDS = new Set([
  "af902691-17dc-4933-b021-16b3b88d1d73", // RTS - Basic Plane
  "fddbe1b7-4e6a-4e76-a859-e3766d9f29a3", // RTS - Complex Terrain
  "reference-crystal-cubic-grain-aligned-20261026", // incorrect generated fallback
]);
async function initializePublishedConfigurations() {
  const bundleMarkerKey = "fox.published.bundle";
  const bundleVersion = "2026-11-29-crystal-local-v1";
  try {
    if (localStorage.getItem(bundleMarkerKey) === bundleVersion) return;
    const response = await fetch("./fox-configurations.json?v=20261129-crystal-local-v1", {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("Published FOX config bundle HTTP " + response.status);
    const bundle = await response.json();
    const plan = normalizeFoxImport(bundle, migrateConfig);
    const cedar = plan.libraryEntries?.find((entry) =>
      entry.kind === "full" && entry.name === "Cedar Mill Creek Falls"
    );
    if (!cedar?.config) throw new Error("Cedar Mill Creek Falls scene missing from bundle");

    const existingLibrary = readConfigLibrary();
    const libraryResult = mergeFoxEntries(
      isPublicFoxHost() ? existingLibrary.filter(entry => !RETIRED_PUBLIC_CONFIG_IDS.has(entry.id)) : existingLibrary,
      plan.libraryEntries, "library"
    );
    const demoResult = mergeFoxEntries(
      readPresetStore(), plan.presets ?? [], "presets"
    );
    if (!writeConfigLibrary(libraryResult.entries)) {
      throw new Error("Could not store published FOX configuration library");
    }
    if (!writePresetStore(demoResult.entries)) {
      throw new Error("Could not store published FOX demo presets");
    }
    // Public default is Cedar, but never replace the visitor's own saved scene.
    if (!localStorage.getItem(CONFIG_STORAGE_KEY) &&
        !writeLocalStorageJson(CONFIG_STORAGE_KEY, cedar.config, "default scene")) {
      throw new Error("Could not store Cedar default scene");
    }
    localStorage.setItem(bundleMarkerKey, bundleVersion);
  } catch (error) {
    console.warn("Published FOX scene library unavailable; retaining existing settings", error);
  }
}

// Initialize status metrics before any saved configuration refreshes the HUD.
let cameraMeasuredVelocity = 0;
let cameraVelocitySamplePosition = [...state.cameraPosition.slice(0, 3)];
let cameraVelocitySampleTime = performance.now();
const keys = new Set();

let encodingRestartSnapshot = null;
try {
  encodingRestartSnapshot = sessionStorage.getItem("fox.encodingRestart");
  sessionStorage.removeItem("fox.encodingRestart");
} catch { /* Saved configuration still works when session storage is unavailable. */ }
// Material Atlas trials are isolated scratch contexts: do not load the saved
// scene, boot a Gaussian, or initialize the published preset library.
if (new URLSearchParams(location.search).has("foxMaterialTrial")) {
  console.log("FOX MATERIAL ATLAS clean particle-only initialization");
} else if (encodingRestartSnapshot) {
  try { applyConfig(JSON.parse(encodingRestartSnapshot)); }
  catch (error) { console.warn("Encoding restart configuration failed", error); loadConfig({ silent: true }); }
} else {
  await initializePublishedConfigurations();
  // Public builds use the exported, actual local Crystal scene, never a synthesized substitute.
  if (!isPublicFoxHost()) ensureCrystalCubicReferenceConfiguration();
  loadConfig({ silent: true });
}
// Isolated, opt-in Material Atlas trials. No preset or localStorage writes.
// The research harness opens an incognito browser context, so these values
// never replace the operator's personal FOX configuration.
const foxMaterialTrial = new URLSearchParams(location.search).get("foxMaterialTrial");
const trialModes = {control:0,tetra:1,cube:2,dodeca:6,triaconta:7};
if (Object.prototype.hasOwnProperty.call(trialModes, foxMaterialTrial)) {
  // Never apply scene snapshots here: they can trigger Gaussian extraction.
  Object.assign(cpuInput, {
    splatEnabled:false,
    splatVoxelizeEnabled:false,
    fieldRenderEnabled:false,
    fieldVoxelizeEnabled:false,
    voxelPreviewEnabled:false,
    fluidRenderEnabled:false,
    particleSimEnabled:true,
    particlePhysicsIntegrationEnabled:true,
    particleNeighborhoodRebuildEnabled:true,
    particleRenderEnabled:true,
    particleSplatsEnabled:true,
    particleEdgesEnabled:false,
    particleCount:262144,
    particleInitializationMode:0,
    particleInitializationSettleFrames:1,
    particleSimulationSpeed:2,
    particlePhysicsPasses:1,
    particleGravity:0,
    particleDamping:0.05,
    particleImplicitCollision:false,
    particleVoxelCollision:false,
    particleSurfaceAttraction:0,
    particleGraphCrystal:0,
    particleGraphBondStrength:0,
    particleGraphHierarchyStrength:0,
    particleGraphCompression:20,
    particleGraphTension:20,
    particleGraphNormalDamping:20,
    particleBondLength:0.006,
    particleNeighborCount:24,
    particleNeighborRadius:0.03,
    particleNeighborPersistenceEnabled:true,
    particleValenceMode:trialModes[foxMaterialTrial],
    particleValenceInterpolant:0.85,
    particleValenceWeight:2,
    particleValenceWidth:0.00105,
    particleValenceStiffness:300,
    particleValenceCutoff:0.03,
    particleValenceInertia:0.001,
    particleValenceSpinDamping:0.2,
    particleValenceCooperativeStrength:0,
    particleValenceCooperativeExponent:3,
    particleValenceBondGrowth:12,
    particleValenceBondDecay:2,
    particleValenceLegacyGeometry:false,
    particleValenceTorsionRatio:1,
    particleValenceGrainWidth:0.35,
    particleValenceGrainSpinDamping:4,
    particleValenceGrainInfluence:1
  });
  // Keep the experiment volume in frame; the default camera is at its center.
  state.cameraPosition[0] = 0;
  state.cameraPosition[1] = 0;
  state.cameraPosition[2] = -2.6;
  state.cameraForward = [0, 0, 1, 0];
  camera.mode = "free";
  camera.yaw = 0;
  camera.pitch = 0;
  camera.velocity.fill(0);
  navigationSystem.setPosition(state.cameraPosition);
  particleSystem.requestReset();
  refreshControls();
  console.log("FOX MATERIAL ATLAS trial", foxMaterialTrial, "initial count", particleSystem.count);
  // One-shot offline observation. GPU handles all simulation and interactions;
  // one COPY_SRC readback produces quantitative evidence after the trial runs.
  window.setTimeout(async () => {
    const capacity=262144, stride=32, bytes=capacity*stride;
    const readback=device.createBuffer({
      label:"FOX Atlas One-shot Particle State Readback",size:bytes,
      usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ
    });
    try {
      const encoder=device.createCommandEncoder({label:"FOX Atlas Readback"});
      encoder.copyBufferToBuffer(particleSystem.stateBuffer,0,readback,0,bytes);
      device.queue.submit([encoder.finish()]);
      await readback.mapAsync(GPUMapMode.READ);
      const f=new Float32Array(readback.getMappedRange());
      let n=0, speedSum=0, speed2=0, extent=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
      const m=[0,0,0]; const grid=new Uint32Array(16*16*16);
      const lo=voxelSystem.volumeMin, hi=voxelSystem.volumeMax;
      for(let k=0;k<capacity;k++){
        const o=k*8, x=f[o],y=f[o+1],z=f[o+2];
        if(!(f[o+3]>0)||!Number.isFinite(x+y+z)) continue;
        n++;
        m[0]+=x;m[1]+=y;m[2]+=z;
        extent[0]=Math.min(extent[0],x);extent[1]=Math.min(extent[1],y);
        extent[2]=Math.min(extent[2],z);extent[3]=Math.max(extent[3],x);
        extent[4]=Math.max(extent[4],y);extent[5]=Math.max(extent[5],z);
        const speed=Math.hypot(f[o+4],f[o+5],f[o+6]);
        speedSum+=speed;speed2+=speed*speed;
        const bx=Math.max(0,Math.min(15,Math.floor((x-lo[0])/Math.max(hi[0]-lo[0],1e-5)*16)));
        const by=Math.max(0,Math.min(15,Math.floor((y-lo[1])/Math.max(hi[1]-lo[1],1e-5)*16)));
        const bz=Math.max(0,Math.min(15,Math.floor((z-lo[2])/Math.max(hi[2]-lo[2],1e-5)*16)));
        grid[bx+16*by+256*bz]++;
      }
      const centroid=m.map(v=>v/Math.max(n,1));
      let variance=0, voxels=0, maxVoxel=0, entropy=0;
      for(const c of grid){
        if(!c)continue;voxels++;maxVoxel=Math.max(maxVoxel,c);
        const p=c/Math.max(n,1);entropy-=p*Math.log2(p);
      }
      for(let k=0;k<capacity;k++){
        const o=k*8,x=f[o],y=f[o+1],z=f[o+2];
        if(!(f[o+3]>0)||!Number.isFinite(x+y+z))continue;
        variance+=(x-centroid[0])**2+(y-centroid[1])**2+(z-centroid[2])**2;
      }
      const report={trial:foxMaterialTrial,configuredCount:particleSystem.count,active:n,centroid,
        meanSpeed:speedSum/Math.max(n,1),rmsSpeed:Math.sqrt(speed2/Math.max(n,1)),
        rmsRadius:Math.sqrt(variance/Math.max(n,1)),occupiedCells16:voxels,
        maxCellFraction:maxVoxel/Math.max(n,1),spatialEntropyBits:entropy,extent};
      console.log("FOX MATERIAL ATLAS METRICS",JSON.stringify(report));
    }catch(error){console.error("FOX MATERIAL ATLAS METRICS FAILED",String(error));}
    finally{try{readback.unmap()}catch{}readback.destroy();}
  },8000);

}
if (cpuInput.demoModeOnReload) {
  cpuInput.demoModeEnabled = true;
}
refreshConfigHistoryButtons();

function scheduleParticleStartupReset() {
  window.setTimeout(() => {
    particleSystem.requestReset();
  }, 1000);
}
if (document.readyState === "complete") {
  scheduleParticleStartupReset();
} else {
  window.addEventListener("load", scheduleParticleStartupReset, { once: true });
}

refreshCameraStatus();
document.addEventListener("pointerlockchange", () => {
  cpuInput.cameraLockedEnabled = document.pointerLockElement !== canvas;
  refreshControls();
  refreshCameraStatus();
  if (document.pointerLockElement !== canvas) {
    sculptPainting = false;
  } else {
    interactionPointer.inside = false;
    interactionCrosshair.hidden = true;
  }
  syncSculptState();
});

let pickBusy = false;
let interactionPickHit = null;
let interactionPickLastAt = -Infinity;
const interactionPointer = {
  clientX: 0,
  clientY: 0,
  inside: false,
};

const MOVE_TO_HOVER_MS = 1500;
const MOVE_TO_HOVER_PIXELS = 5;
let moveToHoverSince = 0;
let moveToHoverAnchor = null;
let moveToReady = false;

function resetMoveToHover() {
  moveToHoverSince = 0;
  moveToHoverAnchor = null;
  moveToReady = false;
  interactionCrosshair.classList.remove("travel-ready");
}

function canvasCenterPoint() {
  const rect = canvas.getBoundingClientRect();
  return [
    rect.left + rect.width * 0.5,
    rect.top + rect.height * 0.5,
  ];
}

function interactionClientPoint() {
  if (document.pointerLockElement === canvas) {
    return canvasCenterPoint();
  }
  if (interactionPointer.inside) {
    return [interactionPointer.clientX, interactionPointer.clientY];
  }
  return canvasCenterPoint();
}

function updateInteractionPointer(event) {
  if (document.pointerLockElement === canvas) return;

  const rect = canvas.getBoundingClientRect();
  const overCanvas =
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom;
  const overControls =
    event.target instanceof Node && controlsPanel.contains(event.target);

  // Moving across the overlaid control panel must not hide/reposition the
  // terrain cursor; preserve the last canvas hover state until the pointer
  // actually returns to the image or leaves it.
  if (overControls) return;

  const nextX = Math.min(Math.max(event.clientX, rect.left), rect.right);
  const nextY = Math.min(Math.max(event.clientY, rect.top), rect.bottom);
  if (moveToHoverAnchor) {
    const hoverDelta = Math.hypot(
      nextX - moveToHoverAnchor[0],
      nextY - moveToHoverAnchor[1]
    );
    if (hoverDelta > MOVE_TO_HOVER_PIXELS) resetMoveToHover();
  }
  interactionPointer.clientX = nextX;
  interactionPointer.clientY = nextY;
  interactionPointer.inside = overCanvas;

  if (cameraInteractionLocked() && interactionPointer.inside) {
    interactionCrosshair.hidden = false;
    interactionCrosshair.style.left = interactionPointer.clientX + "px";
    interactionCrosshair.style.top = interactionPointer.clientY + "px";
  } else {
    interactionCrosshair.hidden = true;
    resetMoveToHover();
  }
}

function syncSculptState() {
  const locked = cameraInteractionLocked();
  voxelSystem.writeSculptState(
    sculptCursor
      ? [
          sculptCursor[0],
          sculptCursor[1],
          sculptCursor[2],
          cpuInput.sculptRadius,
        ]
      : null,
    cpuInput.sculptEnabled && locked && !!sculptCursor,
    cpuInput.sculptAdd
  );
}

function canvasUvFromClient(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return [
    ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1,
    1 - ((clientY - rect.top) / Math.max(rect.height, 1)) * 2,
  ];
}

function cameraRayForClient(clientX, clientY) {
  const uv = canvasUvFromClient(clientX, clientY);
  const rect = canvas.getBoundingClientRect();
  const aspect = rect.width / Math.max(rect.height, 1);
  const tanHalfFov = Math.tan(state.fovY * 0.5);
  return normalize3([
    state.cameraForward[0] +
      state.cameraRight[0] * (uv[0] * aspect * tanHalfFov) +
      state.cameraUp[0] * (uv[1] * tanHalfFov),
    state.cameraForward[1] +
      state.cameraRight[1] * (uv[0] * aspect * tanHalfFov) +
      state.cameraUp[1] * (uv[1] * tanHalfFov),
    state.cameraForward[2] +
      state.cameraRight[2] * (uv[0] * aspect * tanHalfFov) +
      state.cameraUp[2] * (uv[1] * tanHalfFov),
  ]);
}

async function sculptPickAt(clientX, clientY) {
  if (sculptPickBusy) return undefined;
  sculptPickBusy = true;
  try {
    rebuildTargets();
    state.resolution[0] = renderWidth;
    state.resolution[1] = renderHeight;
    packEffectiveConfig();
    device.queue.writeBuffer(configBuffer, 0, packedConfig);
    const uv = canvasUvFromClient(clientX, clientY);
    device.queue.writeBuffer(
      pickRequestBuffer,
      0,
      new Float32Array([uv[0], uv[1], 0, 0])
    );

    const encoder = device.createCommandEncoder({
      label: "Voxel Sculpt Pick",
    });
    const pass = encoder.beginComputePass({
      label: "voxel sculpt pick",
    });
    pass.setPipeline(sculptPickPipeline);
    pass.setBindGroup(0, sculptPickBindGroup);
    pass.dispatchWorkgroups(1, 1, 1);
    pass.end();
    encoder.copyBufferToBuffer(
      sculptPickResultBuffer,
      0,
      sculptPickReadbackBuffer,
      0,
      PICK_RESULT_BYTES
    );
    device.queue.submit([encoder.finish()]);

    await sculptPickReadbackBuffer.mapAsync(GPUMapMode.READ);
    const bytes = sculptPickReadbackBuffer.getMappedRange().slice(0);
    sculptPickReadbackBuffer.unmap();
    const u32 = new Uint32Array(bytes);
    const f32 = new Float32Array(bytes);
    if (u32[0] === 0) return null;
    return {
      position: [f32[4], f32[5], f32[6]],
      normal: [f32[8], f32[9], f32[10]],
    };
  } finally {
    sculptPickBusy = false;
  }
}

function sculptBottomPlaneFallback(clientX, clientY) {
  const direction = cameraRayForClient(clientX, clientY);
  const dy = direction[1];
  if (Math.abs(dy) < 1e-6) return null;

  const planeY = voxelSystem.volumeMin[1];
  const t = (planeY - state.cameraPosition[1]) / dy;
  if (!(t > 0)) return null;

  const position = [
    state.cameraPosition[0] + direction[0] * t,
    planeY,
    state.cameraPosition[2] + direction[2] * t,
  ];
  const radius = Math.max(cpuInput.sculptRadius, 0);
  if (
    position[0] < voxelSystem.volumeMin[0] - radius ||
    position[0] > voxelSystem.volumeMax[0] + radius ||
    position[2] < voxelSystem.volumeMin[2] - radius ||
    position[2] > voxelSystem.volumeMax[2] + radius
  ) {
    return null;
  }
  return position;
}

function updateSculptCursor(now) {
  const locked = cameraInteractionLocked();
  if (!cpuInput.sculptEnabled || !locked) {
    if (sculptCursor) {
      sculptCursor = null;
      syncSculptState();
    }
    return;
  }

  if (
    !cpuInput.voxelPreviewEnabled ||
    cpuInput.voxelSplitCompare
  ) {
    cpuInput.voxelPreviewEnabled = true;
    cpuInput.voxelSplitCompare = false;
    refreshControls();
  }
  if (sculptPickBusy || now - sculptLastPickAt < 80) {
    syncSculptState();
    return;
  }
  sculptLastPickAt = now;
  const [clientX, clientY] = interactionClientPoint();
  void sculptPickAt(clientX, clientY).then((hit) => {
    sculptCursor =
      hit?.position ?? sculptBottomPlaneFallback(clientX, clientY);
    syncSculptState();
    if (sculptPainting && sculptCursor) {
      stampSculpt(true);
    }
  }).catch((error) => {
    console.warn("Voxel sculpt pick failed", error);
  });
}

function stampSculpt(continuous = false) {
  if (
    !cpuInput.sculptEnabled ||
    !cameraInteractionLocked() ||
    !sculptCursor
  ) {
    return false;
  }
  syncSculptState();
  voxelSystem.applySculptStroke();
  fluidSystem.invalidateObstacles();
  if (!continuous) sculptLastPickAt = -Infinity;
  return true;
}

function encodingCenter() {
  return [
    (voxelSystem.volumeMin[0] + voxelSystem.volumeMax[0]) * 0.5,
    (voxelSystem.volumeMin[1] + voxelSystem.volumeMax[1]) * 0.5,
    (voxelSystem.volumeMin[2] + voxelSystem.volumeMax[2]) * 0.5,
  ];
}

function setOrbitMode(enabled, { requestPointerLock = false } = {}) {
  const orbitEnabled = !!enabled;
  cpuInput.cameraOrbitEnabled = orbitEnabled;

  if (!orbitEnabled) {
    camera.mode = "free";
    camera.velocity.fill(0);
    camera.orbitTarget = [0, 0, 0];
    travel.mode = "idle";
    travel.hasTarget = false;
    // Do not release pointer lock: orbit -> free must stay free-look.
    if (requestPointerLock && document.pointerLockElement !== canvas) {
      canvas.requestPointerLock?.()?.catch?.(() => {});
    }
    return;
  }

  travel.mode = "idle";
  keys.clear();
  camera.mode = "orbit";
  camera.orbitTarget = travel.hasTarget ? [...travel.target] : encodingCenter();

  const towardTarget = [
    camera.orbitTarget[0] - state.cameraPosition[0],
    camera.orbitTarget[1] - state.cameraPosition[1],
    camera.orbitTarget[2] - state.cameraPosition[2],
  ];
  const targetDistance = Math.hypot(...towardTarget);
  camera.orbitRadius = Math.max(
    targetDistance,
    Math.max(state.reserved[0] * 4, 0.15)
  );
  if (targetDistance > 1e-5) {
    const direction = normalize3(towardTarget);
    camera.yaw = Math.atan2(direction[0], direction[2]);
    camera.pitch = Math.asin(Math.max(-1, Math.min(1, direction[1])));
  }
  camera.velocity.fill(0);

  if (
    requestPointerLock &&
    document.pointerLockElement !== canvas
  ) {
    const request = canvas.requestPointerLock?.();
    request?.catch?.(() => {});
  }
}

function cameraFreeLookActive() {
  return (
    travel.mode === "idle" &&
    camera.mode !== "orbit" &&
    document.pointerLockElement === canvas
  );
}

function cameraInteractionLocked() {
  return (
    travel.mode === "idle" &&
    camera.mode !== "orbit" &&
    document.pointerLockElement !== canvas
  );
}

function setCameraLocked(locked) {
  if (travel.mode !== "idle") return;

  if (locked) {
    const current = currentCameraMode();
    if (current === "orbit" || current === "free") {
      previousUnlockedViewMode = current;
    }
    if (camera.mode === "orbit") {
      cpuInput.cameraOrbitEnabled = false;
      camera.mode = "free";
      camera.velocity.fill(0);
      camera.orbitTarget = [0, 0, 0];
    }
    cpuInput.cameraLockedEnabled = true;
    document.exitPointerLock?.();
  } else {
    cpuInput.cameraLockedEnabled = false;
    if (previousUnlockedViewMode === "orbit") {
      if (document.pointerLockElement === canvas) {
        document.exitPointerLock?.();
      }
      setOrbitMode(true, { requestPointerLock: false });
    } else {
      setOrbitMode(false, { requestPointerLock: true });
    }
  }

  refreshControls();
  refreshCameraStatus();
}

function activateViewMode(mode) {
  if (travel.mode !== "idle") return;

  if (mode === "locked") {
    setCameraLocked(true);
    return;
  }

  if (mode === "orbit") {
    previousUnlockedViewMode = "orbit";
    cpuInput.cameraLockedEnabled = false;
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock?.();
    }
    setOrbitMode(true, { requestPointerLock: false });
  } else if (mode === "free") {
    previousUnlockedViewMode = "free";
    cpuInput.cameraLockedEnabled = false;
    setOrbitMode(false, { requestPointerLock: true });
  }

  refreshControls();
  refreshCameraStatus();
}

for (const button of viewModeButtons) {
  button.addEventListener("click", () => activateViewMode(button.dataset.viewMode));
}

cameraResetButton.addEventListener("click", resetCameraPosition);
collisionToggleButton.addEventListener("click", () => {
  const allOn =
    cpuInput.collisionDistanceFieldEnabled &&
    cpuInput.collisionVoxelsEnabled;
  cpuInput.collisionDistanceFieldEnabled = !allOn;
  cpuInput.collisionVoxelsEnabled = !allOn;
  refreshControls();
  refreshCameraStatus();
});

function adjustSculptRadius(direction) {
  const factor = direction > 0 ? 1.25 : 0.8;
  cpuInput.sculptRadius = Math.min(0.25, Math.max(0.002, cpuInput.sculptRadius * factor));
  refreshControls();
  refreshCameraStatus();
}

sculptToggleButton.addEventListener("click", () => {
  cpuInput.sculptEnabled = !cpuInput.sculptEnabled;
  if (cpuInput.sculptEnabled) travel.mode = "idle";
  refreshControls();
  refreshCameraStatus();
});
sculptMinusButton.addEventListener("click", () => adjustSculptRadius(-1));
sculptPlusButton.addEventListener("click", () => adjustSculptRadius(1));

function currentCameraMode() {
  if (travel.mode !== "idle") return "move to";
  if (camera.mode === "orbit") return "orbit";
  return cameraFreeLookActive() ? "free" : "locked";
}

function currentCameraActivity() {
  if (travel.mode === "look") return "view look";
  if (travel.mode === "move") return "view move";
  if (camera.mode === "orbit") return "view orbit";
  return cameraFreeLookActive() ? "view free" : "view locked";
}

function adjustCameraSpeed(direction) {
  cpuInput.cameraSpeedGear = Math.min(
    Math.max(cpuInput.cameraSpeedGear + (direction > 0 ? 1 : -1), 0),
    CAMERA_SPEED_GEARS.length - 1
  );
  cpuInput.cameraSpeed = cameraSpeedForGear(cpuInput.cameraSpeedGear);
  refreshControls();
  refreshCameraStatus();
}
document.querySelector("#speed-minus").addEventListener("click", () => adjustCameraSpeed(-1));
document.querySelector("#speed-plus").addEventListener("click", () => adjustCameraSpeed(1));
let presetPanelDrag = null;
presetHeader.addEventListener("pointerdown", (event) => {
  if (event.target.closest("button")) return;
  const rect = presetModal.getBoundingClientRect();
  presetPanelDrag = [event.clientX - rect.left, event.clientY - rect.top];
  presetHeader.setPointerCapture(event.pointerId);
});
presetHeader.addEventListener("pointermove", (event) => {
  if (!presetPanelDrag) return;
  const maxX = Math.max(8, innerWidth - Math.min(420, innerWidth - 24) - 8);
  cpuInput.presetsPanelPosition = [Math.max(8, Math.min(maxX, event.clientX - presetPanelDrag[0])), Math.max(8, Math.min(innerHeight - 40, event.clientY - presetPanelDrag[1]))];
  presetModal.style.left = cpuInput.presetsPanelPosition[0] + "px";
  presetModal.style.top = cpuInput.presetsPanelPosition[1] + "px";
});
presetHeader.addEventListener("pointerup", () => { presetPanelDrag = null; });
presetHeader.addEventListener("pointercancel", () => { presetPanelDrag = null; });
presetHeader.addEventListener("lostpointercapture", () => { presetPanelDrag = null; });
function formatInputSpeed() {
  const speed = cameraSpeedForGear(cpuInput.cameraSpeedGear);
  return speed < 0.01 ? speed.toExponential(2) : speed.toFixed(3);
}

function formatMeasuredSpeed() {
  if (cameraMeasuredVelocity < 0.01) return cameraMeasuredVelocity.toExponential(2);
  return cameraMeasuredVelocity.toFixed(3);
}


function resetCameraPosition() {
  const position = [0, 0, -1];
  // Positive Z points from the reset position to the world origin.
  travel.mode = "idle";
  travel.hasTarget = false;
  camera.velocity.fill(0);
  camera.yaw = 0;
  camera.pitch = 0;
  camera.orbitTarget = [0, 0, 0];
  camera.orbitRadius = 1;
  keys.clear();

  state.cameraPosition[0] = position[0];
  state.cameraPosition[1] = position[1];
  state.cameraPosition[2] = position[2];
  state.cameraForward = [0, 0, 1, 0];
  state.cameraRight = [1, 0, 0, 0];
  state.cameraUp = [0, 1, 0, 0];
  navigationSystem.setPosition(position);

  cameraResetNoticeUntil = performance.now() + 1400;
  if (cameraResetNoticeTimer !== null) window.clearTimeout(cameraResetNoticeTimer);
  cameraResetNoticeTimer = window.setTimeout(() => {
    cameraResetNoticeTimer = null;
    refreshCameraStatus();
  }, 1450);
  refreshCameraStatus();
}

function refreshCameraStatus() {
  const mode = currentCameraMode();
  const travelling = travel.mode !== "idle";
  const velocityLabel = formatMeasuredSpeed();
  const gearIndex = Math.min(
    Math.max(Math.round(cpuInput.cameraSpeedGear), 0),
    CAMERA_SPEED_GEAR_LABELS.length - 1
  );
  const turboActive =
    keys.has("ShiftLeft") || keys.has("ShiftRight");
  cameraStatus.hidden = !cpuInput.cameraStatusEnabled;
  cameraSpeedHud.hidden = !cpuInput.cameraSpeedHudEnabled;
  collisionHud.hidden = !cpuInput.cameraCollisionHudEnabled;
  sculptHud.hidden = !cpuInput.voxelPreviewEnabled;
  cameraStatus.classList.toggle("travelling", travelling);
  for (const button of viewModeButtons) {
    const active = !travelling && button.dataset.viewMode === mode;
    button.classList.toggle("active", active);
    button.disabled = travelling;
  }
  cameraSpeedGear.textContent = CAMERA_SPEED_HUD_LABELS[gearIndex];
  cameraVelocityValue.textContent = velocityLabel;
  turboStatus.hidden = !turboActive;
  const collisionOn =
    cpuInput.collisionDistanceFieldEnabled &&
    cpuInput.collisionVoxelsEnabled;
  collisionToggleButton.textContent = collisionOn ? "[ON]" : "[OFF]";
  collisionToggleButton.classList.toggle("active", collisionOn);
  sculptToggleButton.textContent = cpuInput.sculptEnabled ? "[on]" : "[off]";
  sculptToggleButton.classList.toggle("active", cpuInput.sculptEnabled);
  sculptRadiusValue.textContent = cpuInput.sculptRadius.toFixed(3);
  const key = [
    mode, travelling, cameraStatus.hidden, cameraSpeedHud.hidden,
    collisionHud.hidden, sculptHud.hidden, gearIndex, turboActive,
    collisionOn, velocityLabel, cpuInput.sculptRadius,
    cpuInput.sculptEnabled, innerWidth
  ].join("|");
  if (cameraHudLayoutKey !== key) {
    const anchor = cameraStatus.hidden
      ? { left: innerWidth * 0.5 - 90, right: innerWidth * 0.5 + 90 }
      : cameraStatus.getBoundingClientRect();
    if (!cameraSpeedHud.hidden) {
      const desired = anchor.right + 8;
      cameraSpeedHud.style.left = Math.max(8, Math.min(innerWidth - cameraSpeedHud.offsetWidth - 8, desired)) + "px";
    }
    if (!collisionHud.hidden) {
      const collisionAnchor = cameraSpeedHud.hidden
        ? anchor
        : cameraSpeedHud.getBoundingClientRect();
      const desired = collisionAnchor.right + 8;
      collisionHud.style.left = Math.max(
        8,
        Math.min(innerWidth - collisionHud.offsetWidth - 8, desired)
      ) + "px";
    }
    if (!sculptHud.hidden) {
      const desired = anchor.left - sculptHud.offsetWidth - 8;
      sculptHud.style.left = Math.max(8, Math.min(innerWidth - sculptHud.offsetWidth - 8, desired)) + "px";
    }
  }
  cameraHudLayoutKey = key;
}
window.addEventListener("resize", () => {
  cameraHudLayoutKey = "";
  applyPanelGeometry(panelGeometrySnapshot());
  refreshControls();
  refreshCameraStatus();
});

const fluidPointer = {
  x: 0,
  y: 0,
  down: false,
};
let fluidInjectionHud = null;

function injectionHudPosition(event) {
  const rect = canvas.getBoundingClientRect();
  const locked = document.pointerLockElement === canvas;
  return [
    locked ? rect.left + rect.width * 0.5 : event.clientX,
    locked ? rect.top + rect.height * 0.5 : event.clientY,
  ];
}

function showParticleInjectionPulse(event) {
  if (!cpuInput.particleMouseInjectionEnabled) return;
  const [x, y] = injectionHudPosition(event);
  const pulse = document.createElement("div");
  pulse.className = "particle-injection-pulse";
  pulse.style.left = x + "px";
  pulse.style.top = y + "px";
  document.body.appendChild(pulse);
  pulse.addEventListener("animationend", () => pulse.remove(), { once: true });
}

function showFluidInjectionHold(event) {
  if (!cpuInput.fluidMouseInjectionEnabled) return;
  fluidInjectionHud?.remove();
  const [x, y] = injectionHudPosition(event);
  const hud = document.createElement("div");
  hud.className = "fluid-injection-hold";
  hud.style.left = x + "px";
  hud.style.top = y + "px";
  document.body.appendChild(hud);
  fluidInjectionHud = hud;
}

function moveFluidInjectionHold(event) {
  if (!fluidInjectionHud) return;
  const [x, y] = injectionHudPosition(event);
  fluidInjectionHud.style.left = x + "px";
  fluidInjectionHud.style.top = y + "px";
}

function releaseFluidInjectionHold() {
  const hud = fluidInjectionHud;
  fluidInjectionHud = null;
  if (!hud) return;
  hud.classList.add("release");
  window.setTimeout(() => hud.remove(), 180);
}

function showMoveToIndicator(clientX, clientY) {
  const arrow = document.createElement("div");
  arrow.className = "move-to-indicator";
  arrow.innerHTML =
    '<svg viewBox="0 0 48 64" aria-hidden="true">' +
    '<path d="M24 58V10M9 25L24 10L39 25"/>' +
    '</svg>';
  arrow.style.left = clientX + "px";
  arrow.style.top = clientY + "px";
  document.body.appendChild(arrow);
  arrow.addEventListener("animationend", () => arrow.remove(), { once: true });
}

function updateFluidPointer(event) {
  if (document.pointerLockElement === canvas) {
    fluidPointer.x = 0;
    fluidPointer.y = 0;
    return;
  }
  const rect = canvas.getBoundingClientRect();
  fluidPointer.x =
    ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
  fluidPointer.y =
    1 - ((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2;
  if (fluidPointer.down) moveFluidInjectionHold(event);
}

document.addEventListener("pointermove", updateInteractionPointer, {
  capture: true,
});
canvas.addEventListener("pointerenter", updateFluidPointer);
canvas.addEventListener("pointermove", updateFluidPointer);
canvas.addEventListener("pointermove", (event) => {
  if (!orbitDragPointer || event.pointerId !== orbitDragPointer.id ||
      document.pointerLockElement === canvas || camera.mode !== "orbit") return;
  const dx = event.clientX - orbitDragPointer.x;
  const dy = event.clientY - orbitDragPointer.y;
  orbitDragPointer.x = event.clientX;
  orbitDragPointer.y = event.clientY;
  camera.yaw += (cpuInput.flipX ? 1 : -1) * dx * 0.002;
  camera.pitch = Math.max(-1.54, Math.min(1.54,
    camera.pitch + (cpuInput.flipY ? 1 : -1) * dy * 0.002));
});
canvas.addEventListener("pointerleave", () => {
  if (document.pointerLockElement !== canvas) {
    fluidPointer.down = false;
  }
});
let orbitDragPointer = null;
canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  if (camera.mode === "orbit" && document.pointerLockElement !== canvas) {
    // Pointer-lock may be released by Escape; dragging must still orbit.
    orbitDragPointer = {id: event.pointerId, x: event.clientX, y: event.clientY};
    canvas.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    return;
  }
  updateInteractionPointer(event);
  if (
    cpuInput.sculptEnabled &&
    cameraInteractionLocked()
  ) {
    sculptPainting = true;
    stampSculpt();
    event.preventDefault();
    return;
  }
  updateFluidPointer(event);
  fluidPointer.down = true;
  showParticleInjectionPulse(event);
  showFluidInjectionHold(event);
});
addEventListener("pointerup", (event) => {
  if (orbitDragPointer && orbitDragPointer.id === event.pointerId) {
    orbitDragPointer = null;
    canvas.releasePointerCapture?.(event.pointerId);
  }
  if (event.button === 0) {
    fluidPointer.down = false;
    sculptPainting = false;
    releaseFluidInjectionHold();
  }
});
addEventListener("pointercancel", () => {
  orbitDragPointer = null;
  fluidPointer.down = false;
  sculptPainting = false;
  releaseFluidInjectionHold();
});
function releaseTransientInputState() {
  keys.clear();
  camera.velocity.fill(0);
  orbitDragPointer = null;
  fluidPointer.down = false;
  sculptPainting = false;
  interactionPointer.inside = false;
  interactionPickHit = null;
  interactionCrosshair.hidden = true;
  resetMoveToHover();
  releaseFluidInjectionHold();
}

addEventListener("blur", releaseTransientInputState);

addEventListener("keydown", (e) => {
  const target = e.target;
  const editing = keyboardEditingTarget(target);
  if (!e.repeat && e.code === "KeyT" && !editing &&
      !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    toggleSimulationFreeze();
    return;
  }
  if (!e.repeat && e.code === "KeyP" && !editing) {
    e.preventDefault();
    togglePause();
    return;
  }

  if (e.code === "Space" && !editing) {
    e.preventDefault();
    e.stopPropagation();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (e.repeat) return;

    const mode = currentCameraMode();
    if (mode === "locked") {
      activateViewMode(previousUnlockedViewMode);
    } else {
      previousUnlockedViewMode = mode === "orbit" ? "orbit" : "free";
      activateViewMode("locked");
    }
    return;
  }
  if (editing) return;
  if (!e.repeat && e.code === "KeyO") {
    e.preventDefault();
    setOrbitMode(camera.mode !== "orbit", { requestPointerLock: true });
    refreshControls();
    refreshCameraStatus();
    return;
  }
  if (
    !e.repeat &&
    e.code === "KeyR" &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey
  ) {
    e.preventDefault();
    particleSystem.requestReset();
    fluidSystem.requestReset();
    return;
  }
  if (!e.repeat && e.code === "KeyZ") {
    e.preventDefault();
    resetCameraPosition();
    return;
  }
  if (!e.repeat && e.code === "ArrowRight") {
    e.preventDefault();
    adjustCameraSpeed(1);
    return;
  }
  if (!e.repeat && (e.code === "KeyX" || e.code === "ArrowLeft")) {
    e.preventDefault();
    adjustCameraSpeed(-1);
    return;
  }
  if (!e.repeat && e.code === "ArrowUp") {
    e.preventDefault();
    adjustSculptRadius(1);
    return;
  }
  if (!e.repeat && e.code === "ArrowDown") {
    e.preventDefault();
    adjustSculptRadius(-1);
    return;
  }
  if (
    camera.mode !== "orbit" &&
    ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE"].includes(e.code)
  ) {
    travel.mode = "idle";
  }
  keys.add(e.code);
});
addEventListener("keyup", (e) => keys.delete(e.code));

canvas.addEventListener("dblclick", (e) => {
  e.preventDefault();
  updateInteractionPointer(e);
  if (cpuInput.sculptEnabled || !moveToReady || !interactionPickHit) return;
  const [x, y] = interactionClientPoint();
  beginTravel(interactionPickHit.target, interactionPickHit.normal);
  showMoveToIndicator(x, y);
  resetMoveToHover();
});
canvas.addEventListener("wheel", (event) => {
  if (camera.mode !== "orbit") return;
  event.preventDefault();

  const unit =
    event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
    event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? Math.max(window.innerHeight, 1) :
    1;
  const delta = Math.max(-1000, Math.min(1000, event.deltaY * unit));
  const zoomFactor = Math.exp(delta * 0.0015);
  const minRadius = Math.max(state.reserved[0] * 2, 1e-5);
  camera.orbitRadius = Math.max(minRadius, camera.orbitRadius * zoomFactor);
}, { passive: false });

canvas.addEventListener("dragover", (event) => {
  event.preventDefault();
});
canvas.addEventListener("drop", (event) => {
  event.preventDefault();
  const file = [...(event.dataTransfer?.files ?? [])].find((candidate) => {
    const name = candidate.name.toLowerCase();
    return name.endsWith(".splat") || name.endsWith(".ply") || name.endsWith(".zip");
  });
  if (!file) return;
  void loadLocalSplatFile(file);
});

addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== canvas) return;
  if (travel.mode !== "idle") return;
  const mouseX = (cpuInput.flipX ? 1 : -1) * e.movementX * 0.002;
  const mouseY = (cpuInput.flipY ? 1 : -1) * e.movementY * 0.002;
  camera.yaw += mouseX;
  camera.pitch += mouseY;
  camera.pitch = Math.max(-1.54, Math.min(1.54, camera.pitch));
});

function normalize3(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function angleDelta(target, current) {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function beginTravel(target, normal) {
  camera.mode = "free";
  const fromSurface = normalize3([
    state.cameraPosition[0] - target[0],
    state.cameraPosition[1] - target[1],
    state.cameraPosition[2] - target[2],
  ]);
  const normalLength = Math.hypot(normal[0], normal[1], normal[2]);
  let outward = normalLength > 1e-8 ? normalize3(normal) : fromSurface;
  if (outward[0] * fromSurface[0] + outward[1] * fromSurface[1] + outward[2] * fromSurface[2] < 0) {
    outward = outward.map((v) => -v);
  }

  const radius = Math.max(state.reserved[0], 1e-6);
  travel.target = [...target];
  travel.hasTarget = true;
  travel.stop = [
    target[0] + outward[0] * radius,
    target[1] + outward[1] * radius,
    target[2] + outward[2] * radius,
  ];
  travel.initialDistance = Math.max(
    Math.hypot(
      travel.stop[0] - state.cameraPosition[0],
      travel.stop[1] - state.cameraPosition[1],
      travel.stop[2] - state.cameraPosition[2]
    ),
    1e-6
  );
  travel.mode = "look";
}

function updateTravel(dt) {
  if (travel.mode === "idle") {
    return { active: false, target: null, alpha: 0 };
  }

  const toTarget = [
    travel.target[0] - state.cameraPosition[0],
    travel.target[1] - state.cameraPosition[1],
    travel.target[2] - state.cameraPosition[2],
  ];
  const direction = normalize3(toTarget);
  const targetYaw = Math.atan2(direction[0], direction[2]);
  const targetPitch = Math.asin(Math.max(-1, Math.min(1, direction[1])));

  const lookAlpha = 1 - Math.exp(-8 * dt);
  camera.yaw += angleDelta(targetYaw, camera.yaw) * lookAlpha;
  camera.pitch += (targetPitch - camera.pitch) * lookAlpha;

  if (
    travel.mode === "look" &&
    Math.abs(angleDelta(targetYaw, camera.yaw)) < 0.005 &&
    Math.abs(targetPitch - camera.pitch) < 0.005
  ) {
    travel.mode = "move";
  }

  if (travel.mode === "move") {
    const delta = [
      travel.stop[0] - state.cameraPosition[0],
      travel.stop[1] - state.cameraPosition[1],
      travel.stop[2] - state.cameraPosition[2],
    ];
    const distance = Math.hypot(delta[0], delta[1], delta[2]);
    const radius = Math.max(state.reserved[0], 1e-6);
    const moveAlpha = 1 - Math.exp(-2.5 * dt);
    const commandedVelocity = distance * moveAlpha / Math.max(dt, 1e-6);
    const relativeVelocity = commandedVelocity / Math.max(travel.initialDistance, 1e-6);
    if (
      distance <= Math.max(radius * 0.05, 1e-5) ||
      relativeVelocity < 0.02
    ) {
      state.cameraPosition[0] = travel.stop[0];
      state.cameraPosition[1] = travel.stop[1];
      state.cameraPosition[2] = travel.stop[2];
      navigationSystem.setPosition(travel.stop);
      travel.mode = "idle";
      camera.velocity.fill(0);
      return { active: false, target: null, alpha: 0 };
    }

    return {
      active: true,
      target: travel.stop,
      alpha: moveAlpha,
    };
  }

  return { active: true, target: null, alpha: 0 };
}

async function readPickAt(clientX, clientY) {
  if (pickBusy) return undefined;
  pickBusy = true;

  try {
    rebuildTargets();
    state.resolution[0] = renderWidth;
    state.resolution[1] = renderHeight;
    packEffectiveConfig();
    device.queue.writeBuffer(configBuffer, 0, packedConfig);

    const pointerUv = canvasUvFromClient(clientX, clientY);
    const uv = new Float32Array([pointerUv[0], pointerUv[1], 0, 0]);
    device.queue.writeBuffer(pickRequestBuffer, 0, uv);

    const encoder = device.createCommandEncoder({ label: "Fox Pick" });
    const pass = encoder.beginComputePass({ label: "pick" });
    pass.setPipeline(pickPipeline);
    pass.setBindGroup(0, pickBindGroup);
    pass.dispatchWorkgroups(1, 1, 1);
    pass.end();
    encoder.copyBufferToBuffer(
      pickResultBuffer, 0,
      pickReadbackBuffer, 0,
      PICK_RESULT_BYTES
    );
    device.queue.submit([encoder.finish()]);

    await pickReadbackBuffer.mapAsync(GPUMapMode.READ);
    const bytes = pickReadbackBuffer.getMappedRange().slice(0);
    pickReadbackBuffer.unmap();

    const u32 = new Uint32Array(bytes);
    const f32 = new Float32Array(bytes);
    if (u32[0] === 0) return null;

    return {
      target: [f32[4], f32[5], f32[6]],
      distance: f32[7],
      normal: [f32[8], f32[9], f32[10]],
    };
  } finally {
    pickBusy = false;
  }
}

async function readTerrainPickAt(clientX, clientY) {
  const fieldHit = cpuInput.fieldRenderEnabled
    ? await readPickAt(clientX, clientY)
    : null;
  if (fieldHit === undefined) return undefined;

  let voxelHit = null;
  if (
    cpuInput.voxelPreviewEnabled &&
    voxelSystem.hasEncoding &&
    !voxelSystem.rebuildRequested
  ) {
    const hit = await sculptPickAt(clientX, clientY);
    if (hit === undefined) return undefined;
    if (hit) {
      const dx = hit.position[0] - state.cameraPosition[0];
      const dy = hit.position[1] - state.cameraPosition[1];
      const dz = hit.position[2] - state.cameraPosition[2];
      voxelHit = {
        target: [...hit.position],
        normal: [...hit.normal],
        distance: Math.hypot(dx, dy, dz),
        source: "voxels",
      };
    }
  }
  if (!fieldHit) return voxelHit;
  const analyticHit = { ...fieldHit, source: "distance field" };
  if (!voxelHit) return analyticHit;
  return voxelHit.distance < analyticHit.distance ? voxelHit : analyticHit;
}


async function pickAt(clientX, clientY) {
  const hit = await readTerrainPickAt(clientX, clientY);
  if (!hit) return false;
  beginTravel(hit.target, hit.normal);
  showMoveToIndicator(clientX, clientY);
  return true;
}

function updateInteractionCrosshair(now) {
  refreshCameraStatus();
  const locked = cameraInteractionLocked();
  const pointerAvailable = locked && interactionPointer.inside;
  interactionCrosshair.hidden = !pointerAvailable;
  if (!pointerAvailable) {
    interactionPickHit = null;
    interactionCrosshair.classList.remove("hit");
    interactionCrosshair.style.setProperty("--crosshair-scale", "1");
    resetMoveToHover();
    return;
  }

  const [x, y] = interactionClientPoint();
  interactionCrosshair.style.left = x + "px";
  interactionCrosshair.style.top = y + "px";

  if (cpuInput.sculptEnabled) {
    interactionPickHit = null;
    interactionCrosshair.classList.remove("hit");
    interactionCrosshair.style.setProperty("--crosshair-scale", "1");
    resetMoveToHover();
    return;
  }

  if (now - interactionPickLastAt < 90) return;
  interactionPickLastAt = now;

  void readTerrainPickAt(x, y).then((hit) => {
    if (hit === undefined) return;
    interactionPickHit = hit;
    if (!hit) {
      interactionCrosshair.classList.remove("hit");
      interactionCrosshair.style.setProperty("--crosshair-scale", "1");
      resetMoveToHover();
      return;
    }

    interactionCrosshair.classList.add("hit");
    if (!moveToHoverAnchor) {
      moveToHoverAnchor = [x, y];
      moveToHoverSince = performance.now();
      moveToReady = false;
    }
    const stableFor = performance.now() - moveToHoverSince;
    moveToReady = stableFor >= MOVE_TO_HOVER_MS;
    interactionCrosshair.classList.toggle("travel-ready", moveToReady);

    if (moveToReady) {
      interactionCrosshair.style.setProperty("--crosshair-scale", "1");
      return;
    }
    const distance = Math.max(Number(hit.distance) || 0, 0);
    const scale = Math.min(
      1.55,
      Math.max(0.55, 1.45 / Math.sqrt(1 + distance * 2))
    );
    interactionCrosshair.style.setProperty(
      "--crosshair-scale",
      scale.toFixed(3)
    );
  }).catch((error) => {
    console.warn("Fox interaction pick failed", error);
  });
}


let orbitCollisionTarget = null;
function updateCamera(dt, suppressMovement = false) {
  orbitCollisionTarget = null;
  const cp = Math.cos(camera.pitch);
  const forward = normalize3([
    Math.sin(camera.yaw) * cp,
    Math.sin(camera.pitch),
    Math.cos(camera.yaw) * cp,
  ]);
  const right = normalize3(cross([0, 1, 0], forward));
  const up = normalize3(cross(forward, right));

  state.cameraForward = [...forward, 0];
  state.cameraRight = [...right, 0];
  state.cameraUp = [...up, 0];

  if (camera.mode === "orbit" && !suppressMovement) {
    const boost = keys.has("ShiftLeft") || keys.has("ShiftRight") ? Math.max(cpuInput.cameraTurboMultiplier, 1) : 1;
    // Orbit navigation is independent of free-camera movement speed.
    const orbitStep = Math.max(camera.orbitRadius, 0.15) * 0.9 * boost * dt;

    if (keys.has("KeyW")) camera.orbitRadius -= orbitStep;
    if (keys.has("KeyS")) camera.orbitRadius += orbitStep;
    camera.orbitRadius = Math.max(
      camera.orbitRadius,
      Math.max(state.reserved[0] * 2, 1e-5)
    );

    const pan = [0, 0, 0];
    const addPan = (axis, amount) => {
      pan[0] += axis[0] * amount;
      pan[1] += axis[1] * amount;
      pan[2] += axis[2] * amount;
    };
    if (keys.has("KeyD")) addPan(right, orbitStep);
    if (keys.has("KeyA")) addPan(right, -orbitStep);
    if (keys.has("KeyE")) addPan(up, orbitStep);
    if (keys.has("KeyQ")) addPan(up, -orbitStep);
    for (let axis = 0; axis < 3; axis++) {
      camera.orbitTarget[axis] += pan[axis];
    }

    const nextPosition = [
      camera.orbitTarget[0] - forward[0] * camera.orbitRadius,
      camera.orbitTarget[1] - forward[1] * camera.orbitRadius,
      camera.orbitTarget[2] - forward[2] * camera.orbitRadius,
    ];
    if (cpuInput.collisionDistanceFieldEnabled || cpuInput.collisionVoxelsEnabled) {
      // Orbit must never teleport through the scene when collision is on.
      // Ask the existing GPU navigation kernel to resolve the orbit target.
      orbitCollisionTarget = nextPosition;
    } else {
      state.cameraPosition[0] = nextPosition[0];
      state.cameraPosition[1] = nextPosition[1];
      state.cameraPosition[2] = nextPosition[2];
      navigationSystem.setPosition(nextPosition);
    }
    camera.velocity.fill(0);
    return [0, 0, 0];
  }

  if (suppressMovement) {
    camera.velocity[0] = 0;
    camera.velocity[1] = 0;
    camera.velocity[2] = 0;
    return [0, 0, 0];
  }

  const input = [0, 0, 0];
  const add = (axis, amount) => {
    input[0] += axis[0] * amount;
    input[1] += axis[1] * amount;
    input[2] += axis[2] * amount;
  };
  if (keys.has("KeyW")) add(forward, 1);
  if (keys.has("KeyS")) add(forward, -1);
  if (keys.has("KeyD")) add(right, 1);
  if (keys.has("KeyA")) add(right, -1);
  if (keys.has("KeyE")) add(up, 1);
  if (keys.has("KeyQ")) add(up, -1);

  const inputLength = Math.hypot(input[0], input[1], input[2]);
  const turboActive = keys.has("ShiftLeft") || keys.has("ShiftRight");
  const boost = turboActive ? Math.max(cpuInput.cameraTurboMultiplier, 1) : 1;
  const targetSpeed = cameraSpeedForGear(cpuInput.cameraSpeedGear) * boost;
  const target = [0, 0, 0];
  if (inputLength > 1e-8) {
    target[0] = input[0] / inputLength * targetSpeed;
    target[1] = input[1] / inputLength * targetSpeed;
    target[2] = input[2] / inputLength * targetSpeed;
  }

  const rate = inputLength > 1e-8
    ? Math.max(cpuInput.motionAcceleration, 0.01)
    : Math.max(cpuInput.motionDeceleration, 0.01);
  const blend = 1 - Math.exp(-rate * dt);
  for (let i = 0; i < 3; i++) {
    camera.velocity[i] += (target[i] - camera.velocity[i]) * blend;
    if (inputLength <= 1e-8 && Math.abs(camera.velocity[i]) < 1e-7) {
      camera.velocity[i] = 0;
    }
  }

  return [
    camera.velocity[0] * dt,
    camera.velocity[1] * dt,
    camera.velocity[2] * dt,
  ];
}

let lastKernelHudText = "";

function trackedFrameEncoder(encoder, kernels) {
  return new Proxy(encoder, {
    get(target, property) {
      if (property === "beginComputePass") {
        return (descriptor = {}) => {
          kernels.push({
            kind: "compute",
            label: descriptor?.label || "compute",
          });
          return target.beginComputePass(descriptor);
        };
      }
      if (property === "beginRenderPass") {
        return (descriptor) => {
          kernels.push({
            kind: "render",
            label: descriptor?.label || "render",
          });
          return target.beginRenderPass(descriptor);
        };
      }
      const value = target[property];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

function updateKernelHud(kernels) {
  if (!cpuInput.kernelsUiEnabled) return;
  const lines = kernels.map((kernel, index) =>
    String(index + 1).padStart(2, "0") + " " +
    (kernel.kind === "compute" ? "C" : "R") + "  " +
    kernel.label
  );
  const text = "GPU PASS TIMES\n" + gpuProfiler.summary + "\n\nGPU KERNELS\n" + (lines.length ? lines.join("\n") : "idle");
  if (text === lastKernelHudText) return;
  lastKernelHudText = text;
  kernelHud.textContent = text;
}

const gpuProfiler = createGpuProfiler(device);
function encodeFrame() {
  voxelEncodedThisFrame = false;
  splatVoxelizedThisFrame = false;
  const rawEncoder = gpuProfiler.wrap(device.createCommandEncoder({ label: "Fox Frame" }));
  const kernels = cpuInput.kernelsUiEnabled ? [] : null;
  const encoder = kernels
    ? trackedFrameEncoder(rawEncoder, kernels)
    : rawEncoder;

  for (const system of systems) {
    if (system.enabled && !system.enabled()) continue;

    if (system.kind === "custom") {
      system.encode(encoder);
      continue;
    }

    if (system.kind === "compute") {
      const passDescriptor = system.getPassDescriptor
        ? system.getPassDescriptor()
        : { label: system.name };
      const pass = encoder.beginComputePass(passDescriptor);
      pass.setPipeline(system.getPipeline ? system.getPipeline() : system.pipeline);
      pass.setBindGroup(0, system.getBindGroup());
      pass.dispatchWorkgroups(...system.dispatch(renderWidth, renderHeight));
      pass.end();
      continue;
    }

    const pass = encoder.beginRenderPass({
      label: system.name,
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
        loadOp: "clear",
        storeOp: "store",
      }],
    });
    pass.setPipeline(system.pipeline);
    pass.setBindGroup(0, presentBindGroup);
    pass.draw(3);
    pass.end();
  }

  navigationSystem.encodeTelemetry(encoder, performance.now());
  gpuProfiler.resolve(encoder);
  device.queue.submit([encoder.finish()]);
  void gpuProfiler.poll();

  // Publish after the ordinary frame, then rebuild sparse bricks NEXT frame.
  // Keep this experimental conversion out of the validated Fox Frame command.
  if (xyzMergePending) {
    device.pushErrorScope("validation");
    try {
      const mergeEncoder = device.createCommandEncoder({label: "Fox XYZ Encoded Merge"});
      if (xyzOccupancy.encodeMerge(mergeEncoder)) {
        device.queue.submit([mergeEncoder.finish()]);
        xyzMergePending = false;
        xyzMerged = true;
        requestEncodingBlit();
        cpuInput.voxelPreviewEnabled = true;
        cpuInput.voxelSplitCompare = false;
        cpuInput.xyzStatus = "Publishing to encoded bricks...";
        cpuInput.xyzBrickStatus = "building";
        cpuInput.xyzKernelAudit = "GPU dispatch pending";
        cpuInput.xyzSourcePages = "auditing GPU source";
        cpuInput.xyzCompositePages = "auditing GPU composition";
        cpuInput.xyzPageBounds = "auditing";
        fluidSystem.invalidateObstacles();
        refreshControls();
      }
    } catch (error) {
      reportGpuError("XYZ encoded merge", error);
      xyzMergePending = false;
      cpuInput.xyzStatus = "XYZ voxel merge failed: " + error.message;
      refreshControls();
    }
    void device.popErrorScope().then(error => {
      if (!error) return;
      reportGpuError("XYZ encoded merge", error);
      xyzMergePending = false;
      xyzMerged = false;
      cpuInput.xyzStatus = "XYZ voxel merge validation: " + error.message;
      refreshControls();
    }).catch(error => reportGpuError("XYZ encoded merge scope", error));
  }

  // Capture uses its own command buffer and validation scope. An invalid
  // experimental XYZ pass must not poison the normal Fox Frame submission.
  if (xyzOccupancy.pending && xyzOccupancy.hasPositionView &&
      splatSystem.count > 0) {
    device.pushErrorScope("validation");
    let captureEncoded = false;
    try {
      const xyzEncoder = device.createCommandEncoder({ label: "Fox XYZ Capture" });
      const rendered = splatSystem.encodeXYZCapture(xyzEncoder);
      if (rendered) {
        captureEncoded = xyzOccupancy.encode(xyzEncoder, {
          width: splatSystem.xyzWidth,
          height: splatSystem.xyzHeight,
          boundsMin: voxelSystem.volumeMin,
          boundsMax: voxelSystem.volumeMax,
          // Surface alpha threshold now applies to the final composited
          // Gaussian coverage, never to an individual splat.
          coverageThreshold: cpuInput.xyzSurfaceAlphaThreshold,
          truncationCells: cpuInput.xyzTsdfTruncationCells,
          accumulate: cpuInput.xyzAccumulateEnabled,
          cameraPosition: state.cameraPosition,
          cameraForward: state.cameraForward,
          cameraRight: state.cameraRight,
          cameraUp: state.cameraUp,
          fovY: state.fovY,
        });
      }
      if (captureEncoded) device.queue.submit([xyzEncoder.finish()]);
    } catch (error) {
      reportGpuError("XYZ capture encoder", error);
      cpuInput.xyzStatus = "XYZ capture validation failed: " + error.message;
      refreshControls();
    }
    void device.popErrorScope().then(error => {
      if (!error) return;
      reportGpuError("XYZ capture", error);
      cpuInput.xyzStatus = "XYZ GPU validation: " + error.message;
      refreshControls();
    }).catch(error => reportGpuError("XYZ error scope", error));
  }
  if (kernels) updateKernelHud(kernels);
}

let lastTime = performance.now();
let fpsClock = lastTime;
let fpsFrames = 0;
let fps = 0;
let animationFrameId = 0;
let rendering = false;
let paused = false;
// T freezes only particle/fluid simulation; RAF, camera and rendering live on.
let simulationFrozen = false;
function updateSimulationFreezeLabel() {
  controlsTitleText.textContent =
    "FOX CONFIGURATION v" + FOX_BUILD_VERSION +
    (paused ? " - PAUSED" : simulationFrozen ? " - SIM FROZEN [T]" : "");
}
function toggleSimulationFreeze() {
  simulationFrozen = !simulationFrozen;
  updateSimulationFreezeLabel();
}

function currentVoxelMode() {
  if (
    !cpuInput.voxelPreviewEnabled ||
    !voxelSystem.hasEncoding ||
    voxelSystem.rebuildRequested
  ) {
    return 0;
  }
  return (cpuInput.voxelSplitCompare || cpuInput.splatSplitCompare) ? 2 : 1;
}

function writeCurrentVoxelConfig() {
  const xyzOnly = cpuInput.splatSplitCompare ||
    (xyzMerged && !cpuInput.fieldVoxelizeEnabled);
  // Camera TSDF and analytic SDF share exactly one refinement policy.
  // TSDF source resolution is independent; adaptive detail is controlled only by
  // the common adaptive-subdivision controls below.
  voxelSystem.writeConfig(
    currentVoxelMode(),
    cpuInput.voxelWireframeEnabled,
    cpuInput.voxelCellWireframeEnabled,
    cpuInput.voxelCellSurfaceBand,
    cpuInput.voxelWireframeTint,
    cpuInput.voxelTraversalMode,
    cpuInput.voxelRefinementEnabled,
    cpuInput.voxelRefinementThreshold,
    cpuInput.voxelRefinementBudget,
    cpuInput.voxelGrandchildBudget,
    cpuInput.voxelRefinedParentWireframeEnabled,
    cpuInput.voxelChildBrickWireframeEnabled,
    cpuInput.voxelAdaptiveCellWireframeEnabled,
    cpuInput.voxelAdaptiveWireframeXray,
    cpuInput.voxelRefinementDepth,
    cpuInput.voxelMinimumSurfaceDepth,
    cpuInput.fieldVoxelizeEnabled,
    false,
    cpuInput.encoderStreaming || encodingRequested,
    xyzOnly
  );
}

function syncVoxelSourceRevision() {
  // Voxel encoding is a stable snapshot of the source parameters. Do not
  // invalidate it from animation time: destructive adaptive rebuilds clear,
  // re-score, and reallocate the hierarchy, which causes visible topology
  // flicker. Live animated voxelization needs a future double-buffered or
  // hysteretic topology path rather than rebuilding the active cache.
  voxelSystem.setSourceRevision([
    state.implicitMap,
    ...state.fractalRotationScale,
    ...state.fractalRotationVelocity,
    ...state.fractalTranslationScale,
    state.fractalBIterations,
    ...state.fractalBRotationA,
    ...state.fractalBRotationB,
    ...state.fractalBRotationC,
    ...state.fractalBTranslationScale,
    state.asteroidIterations,
    ...state.asteroidRotationScale,
    ...state.asteroidPositionScale,
    ...state.asteroidFoldWeight,
    ...state.asteroidField,
    ...state.sceneTranslationScale,
    ...state.sceneRotation,
    ...state.sceneRotationVelocity,
    ...cpuInput.splatTranslation,
    ...cpuInput.splatRotation,
    cpuInput.splatScale,
    cpuInput.splatFlipY ? 1 : 0,
    cpuInput.splatVoxelIsoAlpha,
    splatSourceNormalization,
    cpuInput.splatSourceUrl,
  ].join("|"), cpuInput.encoderStreaming || encodingRequested);
}
let lastObstacleSourceKey = "";
function frame(now) {
  if (!rendering) {
    animationFrameId = 0;
    return;
  }
  if (sceneXYZClearPending && xyzOccupancy.clear()) {
    sceneXYZClearPending = false;
  }
  const dt = Math.min((now - lastTime) * 0.001, 0.05);
  lastTime = now;

  updateDemoMode(now);
  applySystemsAutomation();
  refreshCameraStatus();

  const travelIntent = updateTravel(dt);
  const movement = updateCamera(dt, travelIntent.active);

  updateInteractionCrosshair(now);
  updateSculptCursor(now);
  navigationSystem.writeIntent({
    movement,
    collisionDistanceField: cpuInput.collisionDistanceFieldEnabled,
    collisionVoxels: cpuInput.collisionVoxelsEnabled,
    travelTarget: travelIntent.active ? travelIntent.target : orbitCollisionTarget,
    travelAlpha: travelIntent.active ? travelIntent.alpha :
      (orbitCollisionTarget ? 1 : 0),
  });
  rebuildTargets();

  state.frame++;
  gpuMemoryInspector.setFrame(state.frame);
  state.time = now * 0.001;
  state.resolution[0] = renderWidth;
  state.resolution[1] = renderHeight;
  state.sourceControl[0] =
    cpuInput.fieldRenderEnabled ? 1 : 0;
  // The fourth component of voxelFieldColor is reserved and available in
  // Config already; no new buffer/bindings needed for the SDF render flag.
  state.voxelFieldColor[3] = cpuInput.fieldCullOutsideRenderVolume ? 1 : 0;
  state.sourceControl[1] = cpuInput.fieldVoxelizeEnabled ? 1 : 0;
  // Distinguish an explicitly selected Gaussian source from a published XYZ
  // source: the latter keeps the shared source flag on independently.
  state.sourceControl[3] = 0;

  syncVoxelSourceRevision();
  writeCurrentVoxelConfig();

  if (cpuInput.encoderStreaming && encodingSourceSelected()) {
    clearEncoding({ clearXYZ: false, refresh: false });
    requestEncodingBlit();
  }
  const pointerLocked = document.pointerLockElement === canvas;
  const particleInjectionDirection = (() => {
    if (pointerLocked) return state.cameraForward;
    const tanY = Math.tan(state.fovY * 0.5);
    const aspect = renderWidth / Math.max(renderHeight, 1);
    const x = fluidPointer.x * tanY * aspect;
    const y = fluidPointer.y * tanY;
    const direction = [
      state.cameraForward[0] + state.cameraRight[0] * x + state.cameraUp[0] * y,
      state.cameraForward[1] + state.cameraRight[1] * x + state.cameraUp[1] * y,
      state.cameraForward[2] + state.cameraRight[2] * x + state.cameraUp[2] * y,
    ];
    const magnitude = Math.hypot(...direction) || 1;
    return direction.map((component) => component / magnitude);
  })();

  ensureFluidResolution();

  if (!simulationFrozen) {
  fluidSystem.updateFrame({
    simulate: cpuInput.fluidSimEnabled,
    render: cpuInput.fluidRenderEnabled,
    testRender: cpuInput.fluidTestRenderEnabled,
    depthOcclusion: cpuInput.fluidDepthOcclusionEnabled,
    implicitCollision: cpuInput.fluidImplicitCollision,
    voxelCollision: cpuInput.fluidVoxelCollision,
    wrapBounds: cpuInput.fluidWrapBounds,
    laminarEnabled: cpuInput.fluidLaminarEnabled,
    mouseInjection: cpuInput.fluidMouseInjectionEnabled,
    mouseDown: fluidPointer.down,
    mouseX: pointerLocked ? 0 : fluidPointer.x,
    mouseY: pointerLocked ? 0 : fluidPointer.y,
    multigrid: cpuInput.fluidMultigridEnabled,
    pressureIterations: cpuInput.fluidPressureIterations,
    acousticSubsteps: cpuInput.fluidAcousticSubsteps,
    dt,
    dtScale: cpuInput.fluidDtScale,
    velocityDissipation: cpuInput.fluidVelocityDissipation,
    dyeDissipation: cpuInput.fluidDyeDissipation,
    vorticity: cpuInput.fluidVorticity,
    rayForce: cpuInput.fluidRayForce,
    rayDye: cpuInput.fluidRayDye,
    injectionRadius: cpuInput.fluidInjectionRadius,
    laminarStrength: cpuInput.fluidLaminarStrength,
    laminarDirection: cpuInput.fluidLaminarDirection,
    laminarDye: cpuInput.fluidLaminarDye,
    acousticDt: cpuInput.fluidAcousticDt,
    acousticC2: cpuInput.fluidAcousticC2,
    acousticDamp: cpuInput.fluidAcousticDamp,
    acousticNormK: cpuInput.fluidAcousticNormK,
    acousticAdvectBlend: cpuInput.fluidAcousticAdvectBlend,
    acousticVelocityDissipation:
      cpuInput.fluidAcousticVelocityDissipation,
    acousticRayUGain: cpuInput.fluidAcousticRayUGain,
    acousticRayVGain: cpuInput.fluidAcousticRayVGain,
    acousticToFluidForce: cpuInput.fluidAcousticToFluidForce,
    acousticToFluidDye: cpuInput.fluidAcousticToFluidDye,
    collisionBounce: cpuInput.fluidCollisionBounce,
    collisionAbsorption: cpuInput.fluidCollisionAbsorption,
    collisionThickness: cpuInput.fluidCollisionThickness,
    dyeEnabled: cpuInput.fluidDyeEnabled,
    pressureEnabled: cpuInput.fluidPressureEnabled,
    uvEnabled: cpuInput.fluidUvEnabled,
    velocityEnabled: cpuInput.fluidVelocityEnabled,
    vorticityEnabled: cpuInput.fluidVorticityEnabled,
    densityGain: cpuInput.fluidDensityGain,
    pressureOpacity: cpuInput.fluidPressureOpacity,
    pressureGain: cpuInput.fluidPressureGain,
    uvOpacity: cpuInput.fluidUvOpacity,
    uvGain: cpuInput.fluidUvGain,
    velocityOpacity: cpuInput.fluidVelocityOpacity,
    velocityGain: cpuInput.fluidVelocityGain,
    velocityReverse: cpuInput.fluidVelocityReverse,
    vorticityOpacity: cpuInput.fluidVorticityOpacity,
    vorticityGain: cpuInput.fluidVorticityGain,
    vorticityReverse: cpuInput.fluidVorticityReverse,
    vorticityMinimum: cpuInput.fluidVorticityMinimum,
    vorticityMaximum: cpuInput.fluidVorticityMaximum,
    colorLow: cpuInput.fluidColorLow,
    colorDye: cpuInput.fluidColorDye,
    colorSpeed: cpuInput.fluidColorSpeed,
    colorAcousticU: cpuInput.fluidColorAcousticU,
    colorAcousticV: cpuInput.fluidColorAcousticV,
    colorPressureNegative: cpuInput.fluidColorPressureNegative,
    colorPressurePositive: cpuInput.fluidColorPressurePositive,
    volumeMin: voxelSystem.volumeMin,
    volumeMax: voxelSystem.volumeMax,
  });
  }

  particleSystem.updateFrame({
    particleCount: cpuInput.particleCount,
    initializationMode: cpuInput.particleInitializationMode,
    initializationSettle: cpuInput.particleInitializationSettleFrames,
    initializationLightingWarmup: cpuInput.particleInitializationLightingWarmupFrames,
    simulate: cpuInput.particleSimEnabled,
    physicsIntegration: cpuInput.particlePhysicsIntegrationEnabled,
    neighborhoodRebuild: cpuInput.particleNeighborhoodRebuildEnabled,
    render: cpuInput.particleRenderEnabled,
    renderSplats: cpuInput.particleSplatsEnabled,
    renderEdges:
      cpuInput.particleRenderEnabled &&
      cpuInput.particleEdgesEnabled,
    renderEdgeCount: cpuInput.particleRenderEdgeCount,
    edgeOpacity: cpuInput.particleEdgeOpacity,
    edgeMaxLength: cpuInput.particleEdgeMaxLength,
    receiveShadows: cpuInput.particleShadowsEnabled,
    visualSmoothing: cpuInput.particleVisualSmoothing,
    colorSmoothing: cpuInput.particleColorSmoothing,
    haze: cpuInput.particleHaze,
    fluidInfluence: cpuInput.particleFluidInfluence,
    fluidVisual: cpuInput.particleFluidVisual,
    fluidUseA: fluidSystem.finalFluidA,
    implicitCollision: cpuInput.particleImplicitCollision,
    voxelCollision: cpuInput.particleVoxelCollision,
    emission: {
      emit: cpuInput.particleEmit, collect: cpuInput.particleCollect,
      emitter: {
        rate: cpuInput.particleEmitterRate, velocity: cpuInput.particleEmitterVelocity,
        noise: cpuInput.particleEmitterNoise, shape: cpuInput.particleEmitterShape,
        transform: { position: cpuInput.particleEmitterPosition, rotation: cpuInput.particleEmitterRotation, scale: cpuInput.particleEmitterScale },
        mouse: { position: cpuInput.particleEmitterMousePosition, rotation: cpuInput.particleEmitterMouseRotation, scale: cpuInput.particleEmitterMouseScale },
      },
      collector: {
        method: cpuInput.particleCollectorMethod, collectionThreshold: cpuInput.particleCollectorThreshold,
        shape: cpuInput.particleCollectorShape,
        transform: { position: cpuInput.particleCollectorPosition, rotation: cpuInput.particleCollectorRotation, scale: cpuInput.particleCollectorScale },
      },
    },
    mouseInjection: cpuInput.particleMouseInjectionEnabled,
    mouseDown: fluidPointer.down,
    capsuleRadius: cpuInput.particleMouseCapsuleRadius,
    capsuleRestitution: cpuInput.particleMouseCapsuleRestitution,
    capsuleVelocity: cpuInput.particleMouseCapsuleVelocity,
    cameraPosition: state.cameraPosition,
    cameraForward: particleInjectionDirection,
    dt,
    simulationRate: cpuInput.particleSimulationSpeed,
    physicsUpdates: cpuInput.particlePhysicsPasses,
    communicationUpdates: cpuInput.particleCommunicationPasses,
    lightingUpdates: cpuInput.particleLightingPasses,
    diagnosticNormal: cpuInput.diagnosticNormalEnabled,
    gravity: cpuInput.particleGravity,
    damping: cpuInput.particleDamping,
    restitution: cpuInput.particleRestitution,
    wallRestitution: cpuInput.particleWallRestitution,
    surfaceAttraction: cpuInput.particleSurfaceAttraction,
    graphCompression: cpuInput.particleGraphCompression,
    graphTension: cpuInput.particleGraphTension,
    graphNormalDamping: cpuInput.particleGraphNormalDamping,
    bondLength: cpuInput.particleBondLength,
    graphCrystal: cpuInput.particleGraphCrystal,
    graphBondStrength: cpuInput.particleGraphBondStrength,
    graphCrystalSpacing: cpuInput.particleGraphCrystalSpacing,
    graphHierarchyStrength: cpuInput.particleGraphHierarchyStrength,
        valenceMode: cpuInput.particleValenceMode,
        valenceInterpolant: cpuInput.particleValenceInterpolant,
        valenceWeight: cpuInput.particleValenceWeight,
        valenceWidth: cpuInput.particleValenceWidth,
        valenceStiffness: cpuInput.particleValenceStiffness,
        valenceCutoff: cpuInput.particleValenceCutoff,
        valenceInertia: cpuInput.particleValenceInertia,
        valenceSpinDamping: cpuInput.particleValenceSpinDamping,
        valenceCooperativeStrength: cpuInput.particleValenceCooperativeStrength,
        valenceCooperativeExponent: cpuInput.particleValenceCooperativeExponent,
        valenceBondGrowth: cpuInput.particleValenceBondGrowth,
        valenceBondDecay: cpuInput.particleValenceBondDecay,
        valenceLegacyGeometry: cpuInput.particleValenceLegacyGeometry,
        valenceTorsionRatio: cpuInput.particleValenceTorsionRatio,
        valenceGrainWidth: cpuInput.particleValenceGrainWidth,
        valenceGrainSpinDamping: cpuInput.particleValenceGrainSpinDamping,
        valenceGrainInfluence: cpuInput.particleValenceGrainInfluence,
    agentCommunication: cpuInput.particleCommunicationEnabled,
    agentRate: cpuInput.particleAgentRate,
    agentSelfWeight: cpuInput.particleAgentSelfWeight,
    agentSource: cpuInput.particleAgentSource,
    agentLoss: cpuInput.particleAgentLoss,
    agentInjection: cpuInput.particleAgentInjectionEnabled,
    agentInjectionColor: cpuInput.particleAgentInjectionColor,
    agentInjectionAmount: cpuInput.particleAgentInjectionAmount,
    agentInjectionRadius: cpuInput.particleAgentInjectionRadius,
    lightIntensity: cpuInput.particleLightIntensity,
    lightTransport: cpuInput.particleLightTransport,
    lightAbsorption: cpuInput.particleLightAbsorption,
    lightBoundaryGain: cpuInput.particleLightBoundaryGain,
    lighting: cpuInput.particleLightingEnabled,
    lightSmoothing: cpuInput.particleLightSmoothing,
    roughness: cpuInput.particleRoughness,
    refractiveIndex: cpuInput.particleRefractiveIndex,
    ambientLight: cpuInput.particleAmbientLight,
    radius: cpuInput.particleRadius,
    neighborRadius: cpuInput.particleNeighborRadius,
    renderMode: cpuInput.particleRenderMode,
    renderColor: cpuInput.particleColor,
    velocityOpacity: cpuInput.particleVelocityOpacity,
    velocityGain: cpuInput.particleVelocityGain,
    velocityMinimum: cpuInput.particleVelocityMinimum,
    velocityMaximum: cpuInput.particleVelocityMaximum,
    velocityReverse: cpuInput.particleVelocityReverse,
    directionOpacity: cpuInput.particleDirectionOpacity,
    directionGain: cpuInput.particleDirectionGain,
    deltaOpacity: cpuInput.particleDeltaOpacity,
    deltaGain: cpuInput.particleDeltaGain,
    deltaMinimum: cpuInput.particleDeltaMinimum,
    deltaMaximum: cpuInput.particleDeltaMaximum,
    deltaReverse: cpuInput.particleDeltaReverse,
    densityOpacity: cpuInput.particleDensityOpacity,
    densityGain: cpuInput.particleDensityGain,
    densityPower: cpuInput.particleDensityPower,
    densityMinimum: cpuInput.particleDensityMinimum,
    densityMaximum: cpuInput.particleDensityMaximum,
    densityReverse: cpuInput.particleDensityReverse,
    bondOrderPalette: cpuInput.particleBondOrderPalette,
    bondOrderMinimum: cpuInput.particleBondOrderMinimum,
    bondOrderMaximum: cpuInput.particleBondOrderMaximum,
    bondOrderGain: cpuInput.particleBondOrderGain,
    bondOrderReverse: cpuInput.particleBondOrderReverse,
    grainOrderPalette: cpuInput.particleGrainOrderPalette,
    grainOrderMinimum: cpuInput.particleGrainOrderMinimum,
    grainOrderMaximum: cpuInput.particleGrainOrderMaximum,
    grainOrderGain: cpuInput.particleGrainOrderGain,
    grainOrderReverse: cpuInput.particleGrainOrderReverse,
    time: state.time,
    volumeMin: voxelSystem.volumeMin,
    volumeMax: voxelSystem.volumeMax,
    nearestNeighbors: cpuInput.particleNeighborCount,
    localityMode: cpuInput.particleLocalityMode,
    localityVary: cpuInput.particleLocalityVaryFrame,
    q18PhaseShift: cpuInput.particleQ18PhaseShiftEnabled,
    localitySort: cpuInput.particleLocalitySortEnabled,
    localKnn: cpuInput.particleLocalKnnEnabled,
    neighborPersistence: cpuInput.particleNeighborPersistenceEnabled,
    neighborRelax: cpuInput.particleNeighborRelaxEnabled,
    neighborRelaxationPasses: cpuInput.particleNeighborRelaxPasses,
  });

  bitmapDiagnostics.updateFrame({
    fontmap: cpuInput.bitmapFontmapEnabled,
    particleNeighborhood: cpuInput.bitmapParticleNeighborhoodEnabled,
    drawDistance: cpuInput.bitmapDrawDistance,
    width: renderWidth,
    height: renderHeight,
    fovY: state.fovY,
    cameraPosition: state.cameraPosition,
    cameraForward: state.cameraForward,
    cameraRight: state.cameraRight,
    cameraUp: state.cameraUp,
    count: particleSystem.count,
  });



  if (splatSystem.count > 0) {
    const systemsBlend = systemsSplatVoxelBlendActive() && !cpuInput.splatSplitCompare;
    const encodingSpan = Math.max(
      voxelSystem.volumeMax[0] - voxelSystem.volumeMin[0],
      voxelSystem.volumeMax[1] - voxelSystem.volumeMin[1],
      voxelSystem.volumeMax[2] - voxelSystem.volumeMin[2],
      1e-4
    );
    splatSystem.updateFrame({
      width: renderWidth,
      height: renderHeight,
      fovY: state.fovY,
      opacity: systemsBlend ? 0.5 : cpuInput.splatOpacity,
      renderEnabled: cpuInput.splatEnabled,
      depthOcclusion:
        cpuInput.splatDepthOcclusionEnabled &&
        (cpuInput.fieldRenderEnabled || cpuInput.voxelPreviewEnabled),
      cullToEncoding: cpuInput.splatCullToEncodingEnabled,
      renderScale: cpuInput.splatRenderScale,
      sortHz: cpuInput.splatSortHz,
      nearFadeDistance: cpuInput.splatNearFadeDistance,
      splitCompare: cpuInput.splatSplitCompare,
      depthBias: systemsBlend ? encodingSpan * 0.001 : 0,
      voxelIsoAlpha: cpuInput.splatVoxelIsoAlpha,
      xyzCaptureThreshold: cpuInput.xyzSurfaceAlphaThreshold,
      diagnosticPosition: cpuInput.diagnosticPositionEnabled,
      cameraPosition: state.cameraPosition,
      cameraRight: state.cameraRight,
      cameraUp: state.cameraUp,
      cameraForward: state.cameraForward,
      translation: cpuInput.splatTranslation,
      rotation: cpuInput.splatRotation,
      scale: splatModelScale(),
      boundsMin: voxelSystem.volumeMin,
      boundsMax: voxelSystem.volumeMax,
    });
  }
  particleSystem.setSplatCoverageView(
    cpuInput.splatEnabled && splatSystem.count > 0
      ? splatSystem.coverageView
      : null
  );
  particleSystem.setSplatSurfaceView(
    cpuInput.splatEnabled && splatSystem.count > 0
      ? splatSystem.particleSurfaceView
      : null
  );
  xyzOccupancy.setPositionView(splatSystem.xyzView);

  packEffectiveConfig();
  device.queue.writeBuffer(configBuffer, 0, packedConfig);
  sceneGuides.update(cpuInput, voxelSystem.volumeMin, voxelSystem.volumeMax,
    state.cameraPosition, particleInjectionDirection);
  // Only the source-dependent prefix participates: camera and frame timing do not.
  const obstacleSourceKey = JSON.stringify([state.implicitMap, state.fractalIterations, state.fractalRotationScale, state.fractalTranslationScale, state.fractalBIterations, state.fractalBRotationA, state.fractalBRotationB, state.fractalBRotationC, state.fractalBTranslationScale, state.asteroidIterations, state.asteroidRotationScale, state.asteroidPositionScale, state.asteroidFoldWeight, state.asteroidField, state.sceneTranslationScale, state.sceneRotation, state.field]);
  if (obstacleSourceKey !== lastObstacleSourceKey || [...state.fractalRotationVelocity, ...state.sceneRotationVelocity].some(v => v !== 0)) {
    fluidSystem.invalidateObstacles();
    lastObstacleSourceKey = obstacleSourceKey;
  }
  encodeFrame();
  void xyzOccupancy.pollSourceAudit().then(result => {
    if (!result || xyzDiscardCapture) return;
    cpuInput.xyzSourcePages = result.xyzPages.toLocaleString() +
      (result.xyzEnabled ? " pages (enabled)" : " pages (DISABLED)");
    cpuInput.xyzCompositePages = result.conventionalPages.toLocaleString() +
      (result.conventionalEnabled
        ? " conventional pages (enabled)"
        : " conventional pages (disabled)");
    cpuInput.xyzPageBounds = result.xyzPageBounds
      ? ["x", "y", "z"].map((axis, i) =>
          axis + result.xyzPageBounds.min[i] + "-" +
          result.xyzPageBounds.max[i]
        ).join(" / ")
      : "no captured pages";
    if (!result.xyzEnabled || result.xyzPages === 0) {
      cpuInput.xyzStatus = "TSDF source-page audit failed";
    }
    refreshControls();
  }).catch(error => {
    cpuInput.xyzSourcePages = "audit error: " + error.message;
    refreshControls();
  });
  void xyzOccupancy.poll().then(result => {
    if (!result || xyzDiscardCapture) return;
    cpuInput.xyzCapturedCount = result.occupied.toLocaleString();
    cpuInput.xyzCoveredCount = result.coveredPixels.toLocaleString();
    cpuInput.xyzStatus = result.occupied > 0
      ? (result.accumulated
          ? "Fused camera TSDF view " + result.captureNumber
          : "Captured replacement TSDF view " + result.captureNumber)
      : "No XYZ points inside encoding volume";
    cpuInput.xyzBrickStatus = result.occupied > 0 ? "queued" : "none";
    if (result.occupied > 0) {
      // A replacement capture overwrites only the independent TSDF source.
      // Conventional analytic/Gaussian sources remain untouched.
      xyzMergePending = true;
      cpuInput.xyzStatus = "Captured; awaiting merge";
    }
    refreshControls();
  }).catch(error => {
    cpuInput.xyzStatus = "XYZ capture error: " + error.message;
    console.error("Fox XYZ capture failed", error);
    refreshControls();
  });
  void navigationSystem.pollTelemetry((telemetry) => {
    const sampleNow = performance.now();
    const sampleDt = Math.max((sampleNow - cameraVelocitySampleTime) * 0.001, 1e-6);
    const dx = telemetry.position[0] - cameraVelocitySamplePosition[0];
    const dy = telemetry.position[1] - cameraVelocitySamplePosition[1];
    const dz = telemetry.position[2] - cameraVelocitySamplePosition[2];
    const sampleVelocity = Math.hypot(dx, dy, dz) / sampleDt;
    cameraMeasuredVelocity = cameraMeasuredVelocity * 0.55 + sampleVelocity * 0.45;
    cameraVelocitySamplePosition = [...telemetry.position];
    cameraVelocitySampleTime = sampleNow;
    state.cameraPosition[0] = telemetry.position[0];
    state.cameraPosition[1] = telemetry.position[1];
    state.cameraPosition[2] = telemetry.position[2];
    navigationLastClearance = telemetry.clearance;
    navigationLastCollision = telemetry.collision;
    refreshCameraStatus();
  });
  void voxelSystem.pollStats();
  if (xyzMerged && voxelSystem.hasEncoding &&
      !voxelSystem.rebuildRequested &&
      voxelSystem.statsCurrent &&
      xyzPublishedBrickCount !== voxelSystem.brickCount) {
    xyzPublishedBrickCount = voxelSystem.brickCount;
    // Source pixels are not encoded geometry: report actual residency.
    cpuInput.xyzBrickStatus = xyzPublishedBrickCount.toLocaleString() +
      (xyzPublishedBrickCount === 0 ? " - none generated" : " resident");
    cpuInput.xyzAllocatedPages = voxelSystem.allocatedPages.toLocaleString() +
      " / 4,096 page-table entries";
    cpuInput.xyzAllocationAudit =
      voxelSystem.xyzMaskPages.toLocaleString() + " GPU mask / " +
      voxelSystem.allocatedOutsideXYZ.toLocaleString() + " outside / " +
      voxelSystem.unallocatedXYZ.toLocaleString() + " missed";
    cpuInput.xyzKernelAudit =
      voxelSystem.xyzKernelVisited.toLocaleString() + " tested / " +
      voxelSystem.xyzKernelAccepted.toLocaleString() + " accepted / " +
      voxelSystem.xyzKernelRejected.toLocaleString() + " rejected";
    const xyzOnly = cpuInput.xyzVoxelInputStatus === "independent XYZ only";
    const dispatchMismatch = xyzOnly &&
      (voxelSystem.xyzKernelVisited !== 4096 ||
       voxelSystem.xyzKernelAccepted !== voxelSystem.xyzMaskPages ||
       voxelSystem.xyzKernelRejected !==
         4096 - voxelSystem.xyzMaskPages);
    const allocationMismatch = xyzOnly &&
      (voxelSystem.allocatedOutsideXYZ > 0 ||
       voxelSystem.unallocatedXYZ > 0 ||
       voxelSystem.brickCount !== voxelSystem.allocatedPages);
    if (dispatchMismatch || allocationMismatch) {
      cpuInput.xyzStatus = dispatchMismatch
        ? "XYZ kernel / source mismatch"
        : "XYZ page allocation mismatch";
      console.warn("Fox XYZ allocation audit:",
        cpuInput.xyzKernelAudit, cpuInput.xyzAllocationAudit,
        "bricks", voxelSystem.brickCount);
    } else {
      cpuInput.xyzStatus = xyzPublishedBrickCount > 0
        ? "camera TSDF encoded"
        : "camera TSDF captured; brick allocation empty";
    }
    refreshControls();
  }
  void fluidSystem.pollStats();
  void voxelSystem.pollTraversalStats();
  void voxelSystem.pollTraversalTiming();

  fpsFrames++;
  if (now - fpsClock >= 500) {
    fps = fpsFrames * 1000 / (now - fpsClock);
    fpsFrames = 0;
    fpsClock = now;
    updateAdaptiveRenderScale(fps);
    refreshControls();
    refreshCameraStatus();
    hud.textContent =
      "FOX / FIELD · Gaussian encoding " + GAUSSIAN_ENCODING_DIM + "³\n" +
      renderWidth + "x" + renderHeight + " -> " +
      canvas.width + "x" + canvas.height + "  " +
      fps.toFixed(1) + " fps  " + currentCameraActivity() +
      "  speed " + formatInputSpeed() +
      (cpuInput.adaptiveFpsEnabled
        ? "  sub " + effectiveRenderScale().toFixed(2)
        : "") +
      (splatSystem.count > 0
        ? "  splat " +
          (splatSystem.count >= 1e6
            ? (splatSystem.count / 1e6).toFixed(2) + "M"
            : splatSystem.count.toLocaleString()) +
          " resident " +
          (splatSystem.visibleCount >= 1e6
            ? (splatSystem.visibleCount / 1e6).toFixed(2) + "M"
            : splatSystem.visibleCount.toLocaleString()) +
          " @" + Math.round(cpuInput.splatRenderScale * 100) + "%" +
          " sort " +
          (splatSystem.sortBusy
            ? "busy"
            : splatSystem.sortMilliseconds.toFixed(1) + "ms")
        : "") +
      ((cpuInput.voxelPreviewEnabled ||
         cpuInput.voxelRefinedParentWireframeEnabled ||
         cpuInput.voxelChildBrickWireframeEnabled ||
         cpuInput.voxelAdaptiveCellWireframeEnabled)
        ? "  voxel " +
          (voxelSystem.statsCurrent ? voxelSystem.brickCount : "sync") +
          "/" + voxelSystem.maxBricks + " bricks" +
          (cpuInput.voxelRefinementEnabled
            ? "  fine " +
              (voxelSystem.statsCurrent ? voxelSystem.refinedChildren : "sync") +
              "/" + cpuInput.voxelRefinementBudget +
              (voxelSystem.statsCurrent
                ? " child candidates " + voxelSystem.classifiedChildren +
                  " parents " + voxelSystem.refinedParents +
                  " select " + voxelSystem.refinementSelectionBackend +
                  " cutoff " + voxelSystem.refinementCutoffScore +
                  (voxelSystem.refinementAuditIssue
                    ? " ! " + voxelSystem.refinementAuditIssue
                    : "") +
                  (cpuInput.voxelGrandchildBudget > 0
                    ? "  L2 " + voxelSystem.refinedGrandchildren +
                      "/" + cpuInput.voxelGrandchildBudget +
                      " candidates " + voxelSystem.grandchildCandidates +
                      " parents " + voxelSystem.grandchildParents +
                      " cutoff " + voxelSystem.grandchildCutoffScore +
                      (voxelSystem.grandchildAuditIssue
                        ? " ! " + voxelSystem.grandchildAuditIssue
                        : "")
                    : "")
                : "")
            : "")
        : "") + "\n" +
      (cpuInput.voxelPreviewEnabled
        ? (() => {
            const stats = voxelSystem.traversalStats;
            const rays = Math.max(stats.rays, 1);
            const backend = cpuInput.voxelTraversalMode === 2
              ? "dir6"
              : cpuInput.voxelTraversalMode === 1
                ? "macro4"
                : "multidda";
            return (
              "traversal " + backend +
              "  steps/ray " + (stats.steps / rays).toFixed(2) +
              "  hit " + (stats.hits * 100 / rays).toFixed(1) + "%" +
              "  macro-skip/ray " +
              (stats.macroSkips / rays).toFixed(2) + "\n"
            );
          })()
        : "") +
      (cpuInput.particleSimEnabled || cpuInput.particleRenderEnabled
        ? "particles " + particleSystem.count.toLocaleString() +
          (
            cpuInput.particleRenderEnabled &&
            cpuInput.particleEdgesEnabled
              ? " edges " + cpuInput.particleNeighborCount
              : ""
          ) + "\n"
        : "") +
      (cpuInput.fluidSimEnabled || cpuInput.fluidRenderEnabled ||
       cpuInput.fluidTestRenderEnabled
        ? "fluid " + fluidSystem.dimension + "^3" +
          " sim " + (cpuInput.fluidSimEnabled ? "on" : "off") +
          " render " + (fluidSystem.rendering ? "on" : "off") +
          " test " + (cpuInput.fluidTestRenderEnabled ? "on" : "off") +
          " data " + fluidSystem.fluidBufferLabel +
          " acoustic " + fluidSystem.acousticBufferLabel + " dye " + fluidSystem.maxDye.toFixed(3) + " speed " + fluidSystem.maxSpeed.toFixed(3) + " wave " + fluidSystem.maxAcoustic.toFixed(3) + "\n"
        : "") +
      "double-click move-to / O orbit / R reset simulations / space lock-prior\n" +
      "WASDQE / Z reset / right faster / X or left slower / up-down sculpt / shift turbo";
  }

  gpuMemoryInspector.renderGpu();
  animationFrameId = requestAnimationFrame(frame);
}

function startRendering() {
  if (paused) return;
  if (rendering && animationFrameId) return;
  rendering = true;
  const now = performance.now();
  lastTime = now;
  fpsClock = now;
  fpsFrames = 0;
  animationFrameId = requestAnimationFrame(frame);
}

function stopRendering() {
  rendering = false;
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = 0;
  }
}

function togglePause() {
  paused = !paused;
  controlsTitleText.textContent =
    paused ? "FOX CONFIGURATION · v" + FOX_BUILD_VERSION + " - PAUSED" : "FOX CONFIGURATION · v" + FOX_BUILD_VERSION;
  if (paused) {
    stopRendering();
  } else if (!document.hidden) {
    startRendering();
  }
}

function formatTraversalBakeoff(report) {
  const lines = [
    "TRAVERSAL BAKE-OFF",
    report.width + "x" + report.height +
      " rays | " + report.repeats + " repeats | " +
      report.samples + " samples",
    "timing: " + report.timingSource,
    "",
  ];

  report.ranked.forEach((result, index) => {
    lines.push(
      (index + 1) + ". " + result.label +
      "  " + result.ms.toFixed(3) + " ms" +
      "  (" + result.speedVsBaseline.toFixed(3) + "x)"
    );
    lines.push(
      "   " + result.stepsPerRay.toFixed(2) +
      " steps/ray | " +
      (result.hitRate * 100).toFixed(1) + "% hits"
    );
    lines.push(
      "   " + result.skipsPerRay.toFixed(2) +
      " skips/ray | noise +/-" +
      (result.madMs * 1000).toFixed(2) + " us"
    );
  });

  lines.push("");
  if (report.practicalTie) {
    lines.push(
      "RESULT: practical tie between " +
      report.ranked[0].label + " and " +
      report.ranked[1].label +
      " (noise / 3% threshold)."
    );
  } else {
    const best = report.ranked[0];
    const runnerUp = report.ranked[1];
    const lead = (runnerUp.ms / best.ms - 1) * 100;
    lines.push(
      "WINNER: " + best.label +
      " (" + lead.toFixed(1) +
      "% faster than " + runnerUp.label + ")"
    );
  }

  return lines.join(String.fromCharCode(10));
}

function formatSubdivisionScaling(report) {
  const lines = [
    "SUBDIVISION SCALING",
    report.width + "x" + report.height + " rays | fixed volume",
    "error: independent analytic samples",
    "units: coarse sample-cell widths",
    "timing: " + report.timingSource,
    "selection: " + (report.selectionBackend ?? "portable"),
    "threshold: " + report.threshold.toFixed(2) + " cells",
    "",
  ];
  const baseline = report.results[0];
  for (const item of report.results) {
    const reduction = baseline.meanAbsCell > 1e-9
      ? 100 * (1 - item.meanAbsCell / baseline.meanAbsCell)
      : 0;
    lines.push(item.label);
    lines.push(
      "  " + item.fineBricks + "/" + item.candidates +
      " fine bricks selected | " + item.bricks + " coarse bricks"
    );
    if ((item.grandchildBudget ?? 0) > 0) {
      lines.push(
        "  L2 " + item.grandchildBricks + "/" + item.grandchildCandidates +
        " grandchild bricks selected"
      );
    }
    lines.push(
      "  " + item.memoryMiB.toFixed(2) + " MiB resident" +
      " | " + item.ms.toFixed(3) + " ms GPU"
    );
    lines.push("  build " + item.rebuildWallMs.toFixed(1) + " ms wall");
    lines.push(
      "  mean error " + item.meanAbsCell.toFixed(4) +
      " cells | max " + item.maxAbsCell.toFixed(3) +
      " | n=" + item.count
    );
    lines.push(
      "  near-surface error " +
      (Number.isFinite(item.nearSurfaceMeanAbsCell)
        ? item.nearSurfaceMeanAbsCell.toFixed(4)
        : "n/a") +
      " cells | n=" + item.nearSurfaceCount
    );
    lines.push(
      "  error reduction " + reduction.toFixed(1) + "%" +
      " | " + item.stepsPerRay.toFixed(1) + " steps/ray"
    );
  }
  lines.push("");
  const best = [...report.results].sort(
    (a, b) => a.meanAbsCell - b.meanAbsCell
  )[0];
  lines.push(
    "LOWEST SAMPLED ERROR: " + best.label
  );
  lines.push("Note: sampled field error, not surface Hausdorff distance.");
  return lines.join(String.fromCharCode(10));
}

let analysisRunning = false;

async function runSelectedAnalysis() {
  if (analysisRunning) return;
  if (
    analysisTest.value !== "traversal-bakeoff" &&
    analysisTest.value !== "subdivision-scaling"
  ) return;

  analysisRunning = true;
  runAnalysisButton.disabled = true;
  analysisResults.textContent =
    "running " + analysisTest.value + "..." +
    String.fromCharCode(10) +
    "camera/config frozen; normal renderer paused";

  const resumeAfter = rendering;
  stopRendering();

  try {
    await device.queue.onSubmittedWorkDone();

    packEffectiveConfig();
    device.queue.writeBuffer(configBuffer, 0, packedConfig);

    syncVoxelSourceRevision();
    const benchmarkWidth = 1024;
    const benchmarkHeight = Math.max(
      1,
      Math.round(benchmarkWidth * renderHeight / renderWidth)
    );
    if (analysisTest.value === "subdivision-scaling") {
      const report = await voxelSystem.runSubdivisionScaling({
        width: benchmarkWidth,
        height: benchmarkHeight,
        threshold: cpuInput.voxelRefinementThreshold,
        traversalMode: cpuInput.voxelTraversalMode,
      });
      analysisResults.textContent = formatSubdivisionScaling(report);
    } else {
      const report = await voxelSystem.runTraversalBakeoff({
        width: benchmarkWidth,
        height: benchmarkHeight,
        refinement: {
          enabled: cpuInput.voxelRefinementEnabled,
          threshold: cpuInput.voxelRefinementThreshold,
          budget: cpuInput.voxelRefinementBudget,
          grandchildBudget: cpuInput.voxelGrandchildBudget,
        },
      });
      analysisResults.textContent = formatTraversalBakeoff(report);
    }
  } catch (error) {
    console.error("Fox analysis failed", error);
    const message =
      error && error.message ? error.message : String(error);
    analysisResults.textContent = "analysis failed\n" + message;
  } finally {
    writeCurrentVoxelConfig();
    analysisRunning = false;
    runAnalysisButton.disabled = false;
    if (resumeAfter && !document.hidden) {
      startRendering();
    }
  }
}

runAnalysisButton.addEventListener("click", () => {
  void runSelectedAnalysis();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    releaseTransientInputState();
    stopRendering();
  } else if (!paused) {
    startRendering();
  }
});

startupProgress?.update("Rendering first frame…", 98);
rebuildTargets();
startRendering();
window.__foxReady = true;
// The rendering callback was queued by startRendering(); dismiss the overlay
// after it has had an opportunity to submit the first real scene frame.
requestAnimationFrame(() => startupProgress?.complete());
