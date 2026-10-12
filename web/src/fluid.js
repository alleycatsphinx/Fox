
const FLUID_DIM = 64;
const FLUID_CELL_COUNT = FLUID_DIM ** 3;
const FLUID_CONFIG_BYTES = 384;

function createStorageBuffer(device, label, bytes) {
  return device.createBuffer({
    label,
    size: bytes,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
}

export function createFluidSystem(
  device,
  simulationModule,
  renderModule,
  configBuffer,
  activeCameraBuffer,
  voxelResources,
  canvasFormat = "rgba8unorm"
) {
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
  const fluidConfigBuffer = device.createBuffer({
    label: "Fluid / Configuration",
    size: FLUID_CONFIG_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  const computeEntries = [
    { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } },
    { binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } },
    { binding: 7, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
    { binding: 9, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
    { binding: 15, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
    { binding: 20, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
    { binding: 25, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
    { binding: 30, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } },
    { binding: 41, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } },
  ];
  for (let binding = 42; binding <= 50; binding++) {
    computeEntries.push({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type: "storage" },
    });
  }
  const computeBindGroupLayout = device.createBindGroupLayout({
    label: "Fluid / Compute Bind Group Layout",
    entries: computeEntries,
  });
  const computePipelineLayout = device.createPipelineLayout({
    label: "Fluid / Compute Pipeline Layout",
    bindGroupLayouts: [computeBindGroupLayout],
  });

  const computePipeline = (entryPoint, label) => device.createComputePipeline({
    label: "Fluid / " + label,
    layout: computePipelineLayout,
    compute: { module: simulationModule, entryPoint },
  });

  const pipelines = {
    reset: computePipeline("fluidResetMain", "Reset"),
    advect: computePipeline("fluidAdvectMain", "Advect"),
    inject: computePipeline("fluidInjectMain", "Mouse Injection"),
    divergence: computePipeline("fluidDivergenceMain", "Divergence"),
    pressureInit: computePipeline("fluidPressureInitMain", "Pressure Init"),
    pressureAB: computePipeline("fluidPressureABMain", "Pressure A to B"),
    pressureBA: computePipeline("fluidPressureBAMain", "Pressure B to A"),
    projectA: computePipeline("fluidProjectAMain", "Project Pressure A"),
    projectB: computePipeline("fluidProjectBMain", "Project Pressure B"),
    vorticity: computePipeline("fluidVorticityMain", "Vorticity"),
    acousticAdvectAB: computePipeline(
      "fluidAcousticAdvectABMain", "Acoustic Advect A to B"
    ),
    acousticAdvectBA: computePipeline(
      "fluidAcousticAdvectBAMain", "Acoustic Advect B to A"
    ),
    acousticStepAB: computePipeline(
      "fluidAcousticStepABMain", "Acoustic Step A to B"
    ),
    acousticStepBA: computePipeline(
      "fluidAcousticStepBAMain", "Acoustic Step B to A"
    ),
    coupleA: computePipeline(
      "fluidCoupleAcousticAMain", "Acoustic Coupling A"
    ),
    coupleB: computePipeline(
      "fluidCoupleAcousticBMain", "Acoustic Coupling B"
    ),
    collision: computePipeline("fluidCollisionMain", "Fox Collision"),
  };

  const computeBindGroup = device.createBindGroup({
    label: "Fluid / Compute Bind Group",
    layout: computeBindGroupLayout,
    entries: [
      { binding: 0, resource: { buffer: configBuffer } },
      { binding: 6, resource: { buffer: voxelResources.voxelConfigBuffer } },
      { binding: 7, resource: { buffer: voxelResources.pageTableBuffer } },
      { binding: 9, resource: { buffer: voxelResources.brickDistanceBuffer } },
      { binding: 15, resource: { buffer: voxelResources.refinedDistanceBuffer } },
      { binding: 20, resource: { buffer: voxelResources.refinedNodeBuffer } },
      { binding: 25, resource: { buffer: voxelResources.grandchildDistanceBuffer } },
      { binding: 30, resource: { buffer: activeCameraBuffer } },
      { binding: 41, resource: { buffer: fluidConfigBuffer } },
      { binding: 42, resource: { buffer: fluidA } },
      { binding: 43, resource: { buffer: fluidB } },
      { binding: 44, resource: { buffer: pressureA } },
      { binding: 45, resource: { buffer: pressureB } },
      { binding: 46, resource: { buffer: divergence } },
      { binding: 47, resource: { buffer: acousticUA } },
      { binding: 48, resource: { buffer: acousticUB } },
      { binding: 49, resource: { buffer: acousticVA } },
      { binding: 50, resource: { buffer: acousticVB } },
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

  let renderBindGroup = null;
  let renderEnabled = false;
  let simulateEnabled = false;
  let resetRequested = true;
  let startupSeedRequested = false;
  let fluidReadA = true;
  let acousticReadA = true;
  let pressureIterations = 16;
  let acousticSubsteps = 4;
  let finalFluidA = true;
  let finalAcousticA = true;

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

  function updateFrame(options = {}) {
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
    renderEnabled = !!options.render || !!options.testRender;
    pressureIterations = Math.min(
      Math.max(Math.round(options.pressureIterations ?? 16), 1),
      32
    );
    acousticSubsteps = Math.min(
      Math.max(Math.round(options.acousticSubsteps ?? 4), 0),
      16
    );

    finalFluidA = simulateEnabled ? !fluidReadA : fluidReadA;
    let acousticParity = acousticReadA;
    if (simulateEnabled) {
      acousticParity = !acousticParity; // once-per-frame acoustic advection
      for (let i = 0; i < acousticSubsteps; i++) {
        acousticParity = !acousticParity;
      }
    }
    finalAcousticA = acousticParity;

    const data = new ArrayBuffer(FLUID_CONFIG_BYTES);
    const u32 = new Uint32Array(data);
    const f32 = new Float32Array(data);

    u32[0] = simulateEnabled ? 1 : 0;
    u32[1] = renderEnabled ? 1 : 0;
    u32[2] =
      (options.implicitCollision ? 1 : 0) |
      (options.voxelCollision ? 2 : 0);
    u32[3] = Math.min(Math.max(Math.round(options.visualizationMode ?? 0), 0), 6);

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
    u32[15] = options.testRender ? 1 : 0;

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
      options.acousticGain ?? 1,
      options.edgeGain ?? 0.2,
      options.gamma ?? 0.8,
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
    writeVec4(f32, 88, options.colorVorticity ?? [0.9, 0.2, 1.0, 1], 1);

    device.queue.writeBuffer(fluidConfigBuffer, 0, data);
  }

  function dispatchVolume(pass) {
    const groups = Math.ceil(FLUID_DIM / 4);
    pass.dispatchWorkgroups(groups, groups, groups);
  }

  function encodeVolumePass(encoder, pipeline, label) {
    const pass = encoder.beginComputePass({ label: "fluid " + label });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, computeBindGroup);
    dispatchVolume(pass);
    pass.end();
  }

  function encodeSimulation(encoder) {
    if (resetRequested) {
      encodeVolumePass(encoder, pipelines.reset, "reset");
      resetRequested = false;
    }
    if (!simulateEnabled) return;

    encodeVolumePass(encoder, pipelines.advect, "advect");

    const inject = encoder.beginComputePass({
      label: startupSeedRequested
        ? "fluid startup injection"
        : "fluid mouse injection",
    });
    inject.setPipeline(pipelines.inject);
    inject.setBindGroup(0, computeBindGroup);
    inject.dispatchWorkgroups(1);
    inject.end();
    startupSeedRequested = false;

    encodeVolumePass(encoder, pipelines.divergence, "divergence");
    encodeVolumePass(encoder, pipelines.pressureInit, "pressure init");

    for (let i = 0; i < pressureIterations; i++) {
      encodeVolumePass(
        encoder,
        i % 2 === 0 ? pipelines.pressureAB : pipelines.pressureBA,
        "pressure " + (i + 1)
      );
    }

    encodeVolumePass(
      encoder,
      pressureIterations % 2 === 0 ? pipelines.projectA : pipelines.projectB,
      "projection"
    );
    encodeVolumePass(encoder, pipelines.vorticity, "vorticity");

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

    encodeVolumePass(
      encoder,
      acousticA ? pipelines.coupleA : pipelines.coupleB,
      "acoustic coupling"
    );
    encodeVolumePass(encoder, pipelines.collision, "Fox collision");

    fluidReadA = finalFluidA;
    acousticReadA = finalAcousticA;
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
    resetRequested = true;
    startupSeedRequested = true;
    fluidReadA = true;
    acousticReadA = true;
    finalFluidA = true;
    finalAcousticA = true;
  }

  return {
    updateFrame,
    encodeSimulation,
    encodeRender,
    setFieldDepthView,
    requestReset,
    get enabled() { return simulateEnabled; },
    get rendering() { return renderEnabled; },
    get dimension() { return FLUID_DIM; },
  };
}
