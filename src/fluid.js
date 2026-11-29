import { createMultigrid } from "./multigrid.js";

const DEFAULT_FLUID_DIM = 64;
const FLUID_CONFIG_BYTES = 400;

function createStorageBuffer(device, label, bytes) {
  return device.createBuffer({
    label,
    size: bytes,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  });
}

export function createFluidSystem(
  device,
  simulationModule,
  renderModule,
  configBuffer,
  activeCameraBuffer,
  voxelResources,
  canvasFormat = "rgba8unorm",
  dimension = DEFAULT_FLUID_DIM
) {
  const FLUID_DIM = Math.max(
    16,
    Math.floor(Number(dimension) || DEFAULT_FLUID_DIM)
  );
  const FLUID_CELL_COUNT = FLUID_DIM ** 3;
  const fluidA = createStorageBuffer(
    device, "Fluid / State A", FLUID_CELL_COUNT * 16
  );
  const fluidB = createStorageBuffer(
    device, "Fluid / State B", FLUID_CELL_COUNT * 16
  );
  const pressureA = createStorageBuffer(
    device, "Fluid / Pressure A", FLUID_CELL_COUNT * 4
  );
  const pressureB = createStorageBuffer(
    device, "Fluid / Pressure B", FLUID_CELL_COUNT * 4
  );
  const divergence = createStorageBuffer(
    device, "Fluid / Divergence", FLUID_CELL_COUNT * 4
  );
  const multigrid = createMultigrid(device, FLUID_DIM, pressureA, pressureB, divergence);
  const acousticUA = createStorageBuffer(
    device, "Fluid / Acoustic U A", FLUID_CELL_COUNT * 8
  );
  const acousticUB = createStorageBuffer(
    device, "Fluid / Acoustic U B", FLUID_CELL_COUNT * 8
  );
  const acousticVA = createStorageBuffer(
    device, "Fluid / Acoustic V A", FLUID_CELL_COUNT * 8
  );
  const acousticVB = createStorageBuffer(
    device, "Fluid / Acoustic V B", FLUID_CELL_COUNT * 8
  );
  const obstacleBuffer = createStorageBuffer(device, "Fluid / Cached Obstacles", FLUID_CELL_COUNT * 16);
  const curlBuffer = createStorageBuffer(device, "Fluid / Curl", FLUID_CELL_COUNT * 16);
  const fluidConfigBuffer = device.createBuffer({
    label: "Fluid / Configuration",
    size: FLUID_CONFIG_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const stepUploadBuffer = device.createBuffer({ label: "Fluid / Fixed Step Configs", size: FLUID_CONFIG_BYTES * 4, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  const fluidStatsBuffer = device.createBuffer({
    label: "Fluid / Stats",
    size: 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  });
  const fluidStatsReadbackBuffer = device.createBuffer({
    label: "Fluid / Stats Readback",
    size: 16,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });

  const computeResources = new Map([
    [0, { buffer: configBuffer }],
    [6, { buffer: voxelResources.voxelConfigBuffer }],
    [7, { buffer: voxelResources.pageTableBuffer }],
    [9, { buffer: voxelResources.brickDistanceBuffer }],
    [15, { buffer: voxelResources.refinedDistanceBuffer }],
    [20, { buffer: voxelResources.refinedNodeBuffer }],
    [25, { buffer: voxelResources.grandchildDistanceBuffer }],
    [56, { buffer: obstacleBuffer }],
    [57, { buffer: curlBuffer }],
    [30, { buffer: activeCameraBuffer }],
    [41, { buffer: fluidConfigBuffer }],
    [42, { buffer: fluidA }],
    [43, { buffer: fluidB }],
    [44, { buffer: pressureA }],
    [45, { buffer: pressureB }],
    [46, { buffer: divergence }],
    [47, { buffer: acousticUA }],
    [48, { buffer: acousticUB }],
    [49, { buffer: acousticVA }],
    [50, { buffer: acousticVB }],
  ]);

  const computeStage = (entryPoint, label, bindings) => {
    const pipeline = device.createComputePipeline({
      label: "Fluid / " + label,
      layout: "auto",
      compute: { module: simulationModule, entryPoint },
    });
    const bindGroup = device.createBindGroup({
      label: "Fluid / " + label + " Bind Group",
      layout: pipeline.getBindGroupLayout(0),
      entries: bindings.map((binding) => ({
        binding,
        resource: computeResources.get(binding),
      })),
    });
    return { pipeline, bindGroup };
  };

  // Keep every compute entry point under the WebGPU minimum guarantee of
  // eight storage buffers per shader stage. A single shared layout previously
  // declared fourteen storage bindings and failed on adapters exposing only
  // the guaranteed minimum.
  const pipelines = {
    obstacles: computeStage("fluidObstacleMain", "Cache Obstacles", [0, 6, 7, 9, 15, 20, 25, 41, 56]),
    curl: computeStage("fluidCurlMain", "Curl", [41, 42, 43, 57]),
    resetState: computeStage(
      "fluidResetStateMain", "Reset State",
      [41, 42, 43, 44, 45, 46]
    ),
    resetAcoustic: computeStage(
      "fluidResetAcousticMain", "Reset Acoustic",
      [41, 47, 48, 49, 50]
    ),
    advect: computeStage(
      "fluidAdvectMain", "Advect",
      [41, 42, 43]
    ),
    inject: computeStage(
      "fluidInjectMain", "Mouse Injection",
      [0, 30, 41, 42, 43, 47, 48, 49, 50]
    ),
    divergence: computeStage(
      "fluidDivergenceMain", "Divergence",
      [41, 42, 43, 46]
    ),
    pressureInit: computeStage(
      "fluidPressureInitMain", "Pressure Init",
      [41, 44, 45]
    ),
    pressureAB: computeStage(
      "fluidPressureABMain", "Pressure A to B",
      [41, 44, 45, 46]
    ),
    pressureBA: computeStage(
      "fluidPressureBAMain", "Pressure B to A",
      [41, 44, 45, 46]
    ),
    projectA: computeStage(
      "fluidProjectAMain", "Project Pressure A",
      [41, 42, 43, 44, 45]
    ),
    projectB: computeStage(
      "fluidProjectBMain", "Project Pressure B",
      [41, 42, 43, 44, 45]
    ),
    vorticity: computeStage(
      "fluidVorticityMain", "Vorticity",
      [41, 42, 43, 57]
    ),
    acousticAdvectAB: computeStage(
      "fluidAcousticAdvectABMain", "Acoustic Advect A to B",
      [41, 42, 43, 47, 48, 49, 50]
    ),
    acousticAdvectBA: computeStage(
      "fluidAcousticAdvectBAMain", "Acoustic Advect B to A",
      [41, 42, 43, 47, 48, 49, 50]
    ),
    acousticStepAB: computeStage(
      "fluidAcousticStepABMain", "Acoustic Step A to B",
      [41, 47, 48, 49, 50, 56]
    ),
    acousticStepBA: computeStage(
      "fluidAcousticStepBAMain", "Acoustic Step B to A",
      [41, 47, 48, 49, 50, 56]
    ),
    coupleA: computeStage(
      "fluidCoupleAcousticAMain", "Acoustic Coupling A",
      [41, 42, 43, 47, 48, 49, 50, 56]
    ),
    coupleB: computeStage(
      "fluidCoupleAcousticBMain", "Acoustic Coupling B",
      [41, 42, 43, 47, 48, 49, 50, 56]
    ),
    collision: computeStage(
      "fluidCollisionMain", "Fox Collision",
      [41, 42, 43, 56]
    ),
  };

  const statsPipeline = device.createComputePipeline({
    label: "Fluid / Stats",
    layout: "auto",
    compute: { module: simulationModule, entryPoint: "fluidStatsMain" },
  });
  const statsBindGroup = device.createBindGroup({
    label: "Fluid / Stats Bind Group",
    layout: statsPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 41, resource: { buffer: fluidConfigBuffer } },
      { binding: 42, resource: { buffer: fluidA } },
      { binding: 43, resource: { buffer: fluidB } },
      { binding: 47, resource: { buffer: acousticUA } },
      { binding: 48, resource: { buffer: acousticUB } },
      { binding: 49, resource: { buffer: acousticVA } },
      { binding: 50, resource: { buffer: acousticVB } },
      { binding: 52, resource: { buffer: fluidStatsBuffer } },
    ],
  });

  const renderBindGroupLayout = device.createBindGroupLayout({
    label: "Fluid / Render Bind Group Layout",
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.FRAGMENT,
        buffer: { type: "uniform" },
      },
      {
        binding: 30,
        visibility: GPUShaderStage.FRAGMENT,
        buffer: { type: "uniform" },
      },
      {
        binding: 41,
        visibility: GPUShaderStage.FRAGMENT,
        buffer: { type: "uniform" },
      },
      ...[42, 43, 46, 47, 48, 49, 50].map((binding) => ({
        binding,
        visibility: GPUShaderStage.FRAGMENT,
        buffer: { type: "read-only-storage" },
      })),
      {
        binding: 51,
        visibility: GPUShaderStage.FRAGMENT,
        texture: { sampleType: "unfilterable-float" },
      },
    ],
  });
  const renderPipelineLayout = device.createPipelineLayout({
    label: "Fluid / Render Pipeline Layout",
    bindGroupLayouts: [renderBindGroupLayout],
  });
  const renderPipeline = device.createRenderPipeline({
    label: "Fluid / Volume Render",
    layout: renderPipelineLayout,
    vertex: { module: renderModule, entryPoint: "fluidVertex" },
    fragment: {
      module: renderModule,
      entryPoint: "fluidFragment",
      targets: [{
        format: canvasFormat,
        blend: {
          color: {
            srcFactor: "one",
            dstFactor: "one-minus-src-alpha",
            operation: "add",
          },
          alpha: {
            srcFactor: "one",
            dstFactor: "one-minus-src-alpha",
            operation: "add",
          },
        },
      }],
    },
    primitive: { topology: "triangle-list" },
  });

  let accumulator = 0;
  let stepPlans = [];
  let configUploadOffset = -1;
  let renderBindGroup = null;
  let renderEnabled = false;
  let simulateEnabled = false;
  let resetRequested = true;
  let startupSeedRequested = false;
  let fluidReadA = true;
  let acousticReadA = true;
  let pressureIterations = 16;
  let useMultigrid = false;
  let acousticSubsteps = 4;
  let finalFluidA = true;
  let finalAcousticA = true;
  let statsCopyPending = false;
  let statsMapPending = false;
  let obstaclesDirty = true;
  let obstacleKey = "";
  let vorticityEnabled = true;
  let couplingEnabled = false;
  let injectionEnabled = false;
  let lastStatsAt = -Infinity;
  let maxDye = 0;
  let maxSpeed = 0;
  let maxAcoustic = 0;

  function setFieldDepthView(view) {
    if (!view) {
      renderBindGroup = null;
      return;
    }
    renderBindGroup = device.createBindGroup({
      label: "Fluid / Render Bind Group",
      layout: renderBindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: configBuffer } },
        { binding: 30, resource: { buffer: activeCameraBuffer } },
        { binding: 41, resource: { buffer: fluidConfigBuffer } },
        { binding: 42, resource: { buffer: fluidA } },
        { binding: 43, resource: { buffer: fluidB } },
        { binding: 46, resource: { buffer: divergence } },
        { binding: 47, resource: { buffer: acousticUA } },
        { binding: 48, resource: { buffer: acousticUB } },
        { binding: 49, resource: { buffer: acousticVA } },
        { binding: 50, resource: { buffer: acousticVB } },
        { binding: 51, resource: view },
      ],
    });
  }

  function writeVec4(f32, base, value, fallbackW = 0) {
    f32[base] = value?.[0] ?? 0;
    f32[base + 1] = value?.[1] ?? 0;
    f32[base + 2] = value?.[2] ?? 0;
    f32[base + 3] = value?.[3] ?? fallbackW;
  }

  function writeFrameConfig(options = {}) {
    const nextObstacleKey = JSON.stringify([options.implicitCollision, options.voxelCollision, options.collisionThickness, options.volumeMin, options.volumeMax]);
    if (nextObstacleKey !== obstacleKey) { obstaclesDirty = true; obstacleKey = nextObstacleKey; }
    vorticityEnabled = (options.vorticity ?? 0.005) > 0;
    couplingEnabled = (options.acousticToFluidForce ?? 0) !== 0 || (options.acousticToFluidDye ?? 0) !== 0;
    const nextSimulateEnabled = !!options.simulate;
    if (nextSimulateEnabled && !simulateEnabled) {
      // Start from a known empty state and inject one bounded center-ray plume
      // through the same source path used by mouse interaction. This makes the
      // renderer immediately observable without restoring the old volume-wide
      // acoustic reset pulse.
      resetRequested = true;
      startupSeedRequested = true;
    }
    simulateEnabled = nextSimulateEnabled;
    injectionEnabled = startupSeedRequested || !!(options.mouseDown && options.mouseInjection);
    renderEnabled = !!options.render || !!options.testRender;
    useMultigrid = !!options.multigrid;
    multigrid.configure(!!options.wrapBounds);
    pressureIterations = Math.min(
      Math.max(Math.round(options.pressureIterations ?? 16), 1),
      32
    );
    acousticSubsteps = Math.min(
      Math.max(Math.round(options.acousticSubsteps ?? 4), 0),
      16
    );

    const stepping = simulateEnabled && options.step !== false;
    finalFluidA = stepping ? !fluidReadA : fluidReadA;
    let acousticParity = acousticReadA;
    if (stepping) {
      acousticParity = !acousticParity; // once-per-tick acoustic advection
      for (let i = 0; i < acousticSubsteps; i++) {
        acousticParity = !acousticParity;
      }
    }
    finalAcousticA = acousticParity;

    const data = new ArrayBuffer(FLUID_CONFIG_BYTES);
    const u32 = new Uint32Array(data);
    const f32 = new Float32Array(data);

    u32[0] = stepping ? 1 : 0;
    u32[1] = renderEnabled ? 1 : 0;
    u32[2] =
      (options.implicitCollision ? 1 : 0) |
      (options.voxelCollision ? 2 : 0);
    u32[3] =
      (options.dyeEnabled !== false ? 1 : 0) |
      (options.pressureEnabled !== false ? 2 : 0) |
      (options.uvEnabled !== false ? 4 : 0) |
      (options.velocityEnabled !== false ? 8 : 0) |
      (options.vorticityEnabled !== false ? 16 : 0);

    u32[4] = FLUID_DIM;
    u32[5] = pressureIterations;
    u32[6] = acousticSubsteps;
    u32[7] = 0;

    u32[8] = fluidReadA ? 1 : 0;
    u32[9] = acousticReadA ? 1 : 0;
    u32[10] = finalFluidA ? 1 : 0;
    u32[11] = finalAcousticA ? 1 : 0;

    u32[12] =
      startupSeedRequested ||
      (options.mouseDown && options.mouseInjection)
        ? 1
        : 0;
    u32[13] = options.wrapBounds ? 1 : 0;
    u32[14] = options.laminarEnabled ? 1 : 0;
    u32[15] =
      (options.testRender ? 1 : 0) |
      (options.depthOcclusion !== false ? 2 : 0);

    const volumeMin = options.volumeMin ?? [-0.5, -0.5, -0.5];
    const volumeMax = options.volumeMax ?? [0.5, 0.5, 0.5];
    const extent = [
      Math.max(volumeMax[0] - volumeMin[0], 1e-6),
      Math.max(volumeMax[1] - volumeMin[1], 1e-6),
      Math.max(volumeMax[2] - volumeMin[2], 1e-6),
    ];
    const cellSize = Math.min(...extent) / FLUID_DIM;

    writeVec4(f32, 16, [...volumeMin, Math.min(Math.max(options.dt ?? 0, 0), 0.05)]);
    writeVec4(f32, 20, [...volumeMax, cellSize]);
    writeVec4(
      f32,
      24,
      startupSeedRequested
        ? [0, 0, 0, 0]
        : [options.mouseX ?? 0, options.mouseY ?? 0, 0, 0]
    );
    writeVec4(f32, 28, [
      options.velocityDissipation ?? 0.999,
      options.dyeDissipation ?? 1,
      options.dtScale ?? 1,
      options.vorticity ?? 0.005,
    ]);
    writeVec4(f32, 32, [
      options.rayForce ?? 1.5,
      options.rayDye ?? 3,
      options.injectionRadius ?? 1.5,
      options.laminarStrength ?? 0.2,
    ]);
    writeVec4(f32, 36, [
      ...(options.laminarDirection ?? [0, 0, 1]),
      options.laminarDye ?? 0.025,
    ]);
    writeVec4(f32, 40, [
      options.acousticDt ?? 0.007,
      options.acousticC2 ?? 64,
      options.acousticDamp ?? 0.09,
      options.acousticNormK ?? 1.49,
    ]);
    writeVec4(f32, 44, [
      options.acousticAdvectBlend ?? 1,
      options.acousticVelocityDissipation ?? 0.999,
      options.acousticToFluidForce ?? 0,
      options.acousticToFluidDye ?? 0,
    ]);
    writeVec4(f32, 48, [
      options.acousticRayUGain ?? 0,
      options.acousticRayVGain ?? 0.5,
      0,
      0,
    ]);
    writeVec4(f32, 52, [
      options.collisionBounce ?? 0.5,
      options.collisionAbsorption ?? 0.05,
      options.collisionThickness ?? 0.75,
      0,
    ]);
    writeVec4(f32, 56, [
      options.densityGain ?? 1,
      0,
      0,
      0,
    ]);

    writeVec4(f32, 60, options.colorLow ?? [0.03, 0.05, 0.08, 1], 1);
    writeVec4(f32, 64, options.colorDye ?? [0.75, 0.9, 1.0, 1], 1);
    writeVec4(f32, 68, options.colorSpeed ?? [1.0, 0.7, 0.25, 1], 1);
    writeVec4(f32, 72, options.colorAcousticU ?? [0.2, 0.5, 1.0, 1], 1);
    writeVec4(f32, 76, options.colorAcousticV ?? [1.0, 0.2, 0.15, 1], 1);
    writeVec4(
      f32, 80, options.colorPressureNegative ?? [0.15, 0.35, 1.0, 1], 1
    );
    writeVec4(
      f32, 84, options.colorPressurePositive ?? [1.0, 0.25, 0.1, 1], 1
    );
    writeVec4(f32, 88, [
      options.vorticityMinimum ?? 0,
      options.vorticityMaximum ?? 1,
      0,
      0,
    ]);
    writeVec4(f32, 92, [
      options.pressureOpacity ?? 1,
      options.pressureGain ?? 1,
      options.uvOpacity ?? 1,
      options.uvGain ?? 1,
    ]);
    writeVec4(f32, 96, [
      options.velocityOpacity ?? 1,
      (options.velocityReverse ? -1 : 1) * (options.velocityGain ?? 1),
      options.vorticityOpacity ?? 1,
      (options.vorticityReverse ? -1 : 1) * (options.vorticityGain ?? 1),
    ]);

    device.queue.writeBuffer(fluidConfigBuffer, 0, data);
    if (configUploadOffset >= 0) device.queue.writeBuffer(stepUploadBuffer, configUploadOffset, data);
  }

  function updateFrame(options = {}) {
    stepPlans = [];
    const fixedDt = 1 / 60;
    if (!options.simulate) accumulator = 0;
    else accumulator = Math.min(accumulator + Math.max(0, Math.min(options.dt ?? 0, 0.05)), fixedDt * 4);
    // A newly enabled simulation gets its startup seed even at zero wall dt.
    if (options.simulate && !simulateEnabled) accumulator = Math.max(accumulator, fixedDt);
    const steps = options.simulate ? Math.min(4, Math.floor((accumulator + 1e-10) / fixedDt)) : 0;
    if (steps === 0) {
      configUploadOffset = -1;
      writeFrameConfig({ ...options, step: false, dt: 0 });
      return;
    }
    accumulator -= steps * fixedDt;
    for (let i = 0; i < steps; i++) {
      configUploadOffset = i * FLUID_CONFIG_BYTES;
      writeFrameConfig({ ...options, step: true, dt: fixedDt });
      stepPlans.push({ fluidReadA, acousticReadA, finalFluidA, finalAcousticA, injectionEnabled, startupSeedRequested });
      fluidReadA = finalFluidA;
      acousticReadA = finalAcousticA;
      startupSeedRequested = false;
    }
    configUploadOffset = -1;
  }

  function dispatchVolume(pass) {
    const groups = Math.ceil(FLUID_DIM / 4);
    pass.dispatchWorkgroups(groups, groups, groups);
  }

  function encodeVolumePass(encoder, stage, label) {
    const pass = encoder.beginComputePass({ label: "fluid " + label });
    pass.setPipeline(stage.pipeline);
    pass.setBindGroup(0, stage.bindGroup);
    dispatchVolume(pass);
    pass.end();
  }

  function encodeStats(encoder) {
    if (statsCopyPending || statsMapPending || performance.now() - lastStatsAt < 250) return;
    lastStatsAt = performance.now();
    encoder.clearBuffer(fluidStatsBuffer);
    const pass = encoder.beginComputePass({ label: "fluid stats" });
    pass.setPipeline(statsPipeline);
    pass.setBindGroup(0, statsBindGroup);
    pass.dispatchWorkgroups(Math.ceil(FLUID_CELL_COUNT / 256));
    pass.end();
    encoder.copyBufferToBuffer(
      fluidStatsBuffer,
      0,
      fluidStatsReadbackBuffer,
      0,
      16
    );
    statsCopyPending = true;
  }

  function encodeStep(encoder) {
    if (!simulateEnabled) {
      return;
    }

    if (obstaclesDirty) {
      encodeVolumePass(encoder, pipelines.obstacles, "cache obstacles");
      obstaclesDirty = false;
    }
    encodeVolumePass(encoder, pipelines.advect, "advect");

    if (injectionEnabled) {
      const inject = encoder.beginComputePass({
        label: startupSeedRequested
          ? "fluid startup injection"
          : "fluid mouse injection",
      });
      inject.setPipeline(pipelines.inject.pipeline);
      inject.setBindGroup(0, pipelines.inject.bindGroup);
      dispatchVolume(inject);
      inject.end();
    }
    startupSeedRequested = false;

    encodeVolumePass(encoder, pipelines.divergence, "divergence");
    encodeVolumePass(encoder, pipelines.pressureInit, "pressure init");

    if (useMultigrid) {
      multigrid.encode(encoder, Math.max(1, Math.ceil(pressureIterations / 8)));
    } else for (let i = 0; i < pressureIterations; i++) {
      encodeVolumePass(
        encoder,
        i % 2 === 0 ? pipelines.pressureAB : pipelines.pressureBA,
        "pressure " + (i + 1)
      );
    }

    encodeVolumePass(
      encoder,
      (useMultigrid || pressureIterations % 2 === 0) ? pipelines.projectA : pipelines.projectB,
      "projection"
    );
    if (vorticityEnabled) {
      encodeVolumePass(encoder, pipelines.curl, "curl");
      encodeVolumePass(encoder, pipelines.vorticity, "vorticity");
    }

    let acousticA = acousticReadA;
    encodeVolumePass(
      encoder,
      acousticA ? pipelines.acousticAdvectAB : pipelines.acousticAdvectBA,
      "acoustic advection"
    );
    acousticA = !acousticA;

    for (let i = 0; i < acousticSubsteps; i++) {
      encodeVolumePass(
        encoder,
        acousticA ? pipelines.acousticStepAB : pipelines.acousticStepBA,
        "acoustic step " + (i + 1)
      );
      acousticA = !acousticA;
    }

    if (couplingEnabled) encodeVolumePass(
      encoder,
      acousticA ? pipelines.coupleA : pipelines.coupleB,
      "acoustic coupling"
    );
    encodeVolumePass(encoder, pipelines.collision, "Fox collision");

    fluidReadA = finalFluidA;
    acousticReadA = finalAcousticA;
  }

  function encodeSimulation(encoder) {
    if (resetRequested) {
      encodeVolumePass(encoder, pipelines.resetState, "reset state");
      encodeVolumePass(encoder, pipelines.resetAcoustic, "reset acoustic");
      resetRequested = false;
    }
    for (let i = 0; i < stepPlans.length; i++) {
      const plan = stepPlans[i];
      fluidReadA = plan.fluidReadA; acousticReadA = plan.acousticReadA;
      finalFluidA = plan.finalFluidA; finalAcousticA = plan.finalAcousticA;
      injectionEnabled = plan.injectionEnabled; startupSeedRequested = plan.startupSeedRequested;
      encoder.copyBufferToBuffer(stepUploadBuffer, i * FLUID_CONFIG_BYTES, fluidConfigBuffer, 0, FLUID_CONFIG_BYTES);
      encodeStep(encoder);
    }
    stepPlans = [];
    encodeStats(encoder);
  }

  async function pollStats() {
    if (!statsCopyPending || statsMapPending) return;
    statsCopyPending = false;
    statsMapPending = true;
    try {
      await fluidStatsReadbackBuffer.mapAsync(GPUMapMode.READ);
      const values = new Uint32Array(
        fluidStatsReadbackBuffer.getMappedRange().slice(0)
      );
      maxDye = (values[0] ?? 0) / 100000;
      maxSpeed = (values[1] ?? 0) / 100000;
      maxAcoustic = (values[2] ?? 0) / 100000;
      fluidStatsReadbackBuffer.unmap();
    } catch (error) {
      console.warn("Fluid stats readback failed", error);
      try { fluidStatsReadbackBuffer.unmap(); } catch {}
    } finally {
      statsMapPending = false;
    }
  }

  function encodeRender(encoder, targetView) {
    if (!renderEnabled || !renderBindGroup || !targetView) return;
    const pass = encoder.beginRenderPass({
      label: "fluid volume render",
      colorAttachments: [{
        view: targetView,
        loadOp: "load",
        storeOp: "store",
      }],
    });
    pass.setPipeline(renderPipeline);
    pass.setBindGroup(0, renderBindGroup);
    pass.draw(3);
    pass.end();
  }

  function requestReset() {
    accumulator = 0;
    resetRequested = true;
    startupSeedRequested = true;
    fluidReadA = true;
    acousticReadA = true;
    finalFluidA = true;
    finalAcousticA = true;
  }

  function destroy() {
    multigrid.destroy();
    try { fluidStatsReadbackBuffer.unmap(); } catch {}
    for (const buffer of [
      fluidA,
      fluidB,
      pressureA,
      pressureB,
      divergence,
      acousticUA,
      acousticUB,
      acousticVA,
      acousticVB,
      stepUploadBuffer,
      obstacleBuffer,
      curlBuffer,
      fluidConfigBuffer,
      fluidStatsBuffer,
      fluidStatsReadbackBuffer,
    ]) {
      try { buffer.destroy(); } catch {}
    }
  }

  return {
    updateFrame,
    encodeSimulation,
    encodeRender,
    setFieldDepthView,
    requestReset,
    invalidateObstacles() { obstaclesDirty = true; },
    pollStats,
    destroy,
    particleResources: {
      fluidA,
      fluidB,
      configBuffer: fluidConfigBuffer,
    },
    get enabled() { return simulateEnabled; },
    get rendering() { return renderEnabled; },
    get dimension() { return FLUID_DIM; },
    get finalFluidA() { return finalFluidA; },
    get fluidBufferLabel() { return finalFluidA ? "A" : "B"; },
    get acousticBufferLabel() { return finalAcousticA ? "A" : "B"; },
    get maxDye() { return maxDye; },
    get maxSpeed() { return maxSpeed; },
    get maxAcoustic() { return maxAcoustic; },
  };
}
