const PARTICLE_MAX_COUNT = 262144;
const PARTICLE_CELL_DIM = 64;
const PARTICLE_CELL_COUNT = PARTICLE_CELL_DIM ** 3;
const PARTICLE_NEIGHBOR_SLOTS = 8;
const PARTICLE_STATE_BYTES = 32;
const PARTICLE_CONFIG_BYTES = 160;

const blend = {
  color: {
    srcFactor: "src-alpha",
    dstFactor: "one-minus-src-alpha",
    operation: "add",
  },
  alpha: {
    srcFactor: "one",
    dstFactor: "one-minus-src-alpha",
    operation: "add",
  },
};

function normalized3(value, fallback = [0, 0, 1]) {
  const x = Number(value?.[0] ?? 0);
  const y = Number(value?.[1] ?? 0);
  const z = Number(value?.[2] ?? 0);
  const length = Math.hypot(x, y, z);
  if (!Number.isFinite(length) || length <= 1e-9) {
    return [...fallback];
  }
  return [x / length, y / length, z / length];
}

function rayBoxInterval(origin, direction, boxMin, boxMax) {
  let near = -Infinity;
  let far = Infinity;
  for (let axis = 0; axis < 3; axis++) {
    const o = Number(origin?.[axis] ?? 0);
    const d = Number(direction?.[axis] ?? 0);
    const lo = Number(boxMin?.[axis] ?? -0.5);
    const hi = Number(boxMax?.[axis] ?? 0.5);
    if (Math.abs(d) <= 1e-9) {
      if (o < lo || o > hi) return null;
      continue;
    }
    let a = (lo - o) / d;
    let b = (hi - o) / d;
    if (a > b) [a, b] = [b, a];
    near = Math.max(near, a);
    far = Math.min(far, b);
    if (far < near) return null;
  }
  return [near, far];
}

export function createParticleSystem(
  device,
  fieldModule,
  renderModule,
  configBuffer,
  activeCameraBuffer,
  voxelResources,
  fluidResources,
  canvasFormat = "rgba8unorm"
) {
  const particleBuffer = device.createBuffer({
    label: "Particles / State",
    size: PARTICLE_MAX_COUNT * PARTICLE_STATE_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const cellHeadBuffer = device.createBuffer({
    label: "Particles / Cell Heads 64^3",
    size: PARTICLE_CELL_COUNT * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const cellOffsetBuffer = device.createBuffer({ label: "Particles / Cell Ranges", size: (PARTICLE_CELL_COUNT + 1024) * 4, usage: GPUBufferUsage.STORAGE });
  const nextBuffer = device.createBuffer({
    label: "Particles / Compact Cell Indices",
    size: PARTICLE_MAX_COUNT * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const neighborBuffer = device.createBuffer({
    label: "Particles / Nearest Neighbors",
    size: PARTICLE_MAX_COUNT * PARTICLE_NEIGHBOR_SLOTS * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const steeringBuffer = device.createBuffer({
    label: "Particles / Boids Steering",
    size: PARTICLE_MAX_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const renderPositionBuffer = device.createBuffer({ label: "Particles / Render Positions", size: PARTICLE_MAX_COUNT * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const shadowVisibilityBuffer = device.createBuffer({ label: "Particles / Shadow Visibility", size: PARTICLE_MAX_COUNT * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const shadowResetValues = new Float32Array(PARTICLE_MAX_COUNT);
  shadowResetValues.fill(1);
  device.queue.writeBuffer(
    shadowVisibilityBuffer,
    0,
    shadowResetValues
  );
  const fallbackSplatCoverageTexture = device.createTexture({
    label: "Particles / Transparent Splat Coverage",
    size: [1, 1],
    format: "rgba8unorm",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture(
    { texture: fallbackSplatCoverageTexture },
    new Uint8Array([0, 0, 0, 0]),
    { bytesPerRow: 4 },
    [1, 1]
  );
  const fallbackSplatCoverageView =
    fallbackSplatCoverageTexture.createView();

  const particleConfigBuffer = device.createBuffer({
    label: "Particles / Configuration",
    size: PARTICLE_CONFIG_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  const resetPipeline = device.createComputePipeline({
    label: "Particles / Reset",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleResetMain" },
  });
  const flockingPipeline = device.createComputePipeline({
    label: "Particles / Boids Steering",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleFlockingMain" },
  });
  const simulatePipeline = device.createComputePipeline({
    label: "Particles / Simulate",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleSimulateMain" },
  });
  const buildPipeline = device.createComputePipeline({
    label: "Particles / Build Locality",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleBuildCellsMain" },
  });
  const neighborPipeline = device.createComputePipeline({
    label: "Particles / Nearest Neighbors",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleNeighborsMain" },
  });

  const resetBindGroup = device.createBindGroup({
    label: "Particles / Reset Bind Group",
    layout: resetPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 41, resource: { buffer: steeringBuffer } },
    ],
  });

  let fluidStateA = fluidResources.fluidA;
  let fluidStateB = fluidResources.fluidB;
  let fluidConfigBuffer = fluidResources.configBuffer;

  const createSimulationBindGroup = (fluidBuffer, label) =>
    device.createBindGroup({
      label,
      layout: simulatePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: configBuffer } },
        { binding: 6, resource: { buffer: voxelResources.voxelConfigBuffer } },
        { binding: 7, resource: { buffer: voxelResources.pageTableBuffer } },
        { binding: 9, resource: { buffer: voxelResources.brickDistanceBuffer } },
        { binding: 15, resource: { buffer: voxelResources.refinedDistanceBuffer } },
        { binding: 20, resource: { buffer: voxelResources.refinedNodeBuffer } },
        { binding: 25, resource: { buffer: voxelResources.grandchildDistanceBuffer } },
        { binding: 35, resource: { buffer: particleConfigBuffer } },
        { binding: 36, resource: { buffer: particleBuffer } },
        { binding: 41, resource: { buffer: steeringBuffer } },
        { binding: 53, resource: { buffer: fluidBuffer } },
        { binding: 54, resource: { buffer: fluidConfigBuffer } },
      ],
    });

  let simulateBindGroupA = createSimulationBindGroup(
    fluidStateA,
    "Particles / Simulation Fluid A"
  );
  let simulateBindGroupB = createSimulationBindGroup(
    fluidStateB,
    "Particles / Simulation Fluid B"
  );

  const flockingBindGroup = device.createBindGroup({
    label: "Particles / Boids Steering Bind Group",
    layout: flockingPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 37, resource: { buffer: cellHeadBuffer } },
      { binding: 38, resource: { buffer: nextBuffer } },
      { binding: 41, resource: { buffer: steeringBuffer } },
      { binding: 58, resource: { buffer: cellOffsetBuffer } },
    ],
  });

  const buildBindGroup = device.createBindGroup({
    label: "Particles / Locality Bind Group",
    layout: buildPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 37, resource: { buffer: cellHeadBuffer } },
    ],
  });

  const neighborBindGroup = device.createBindGroup({
    label: "Particles / Neighbor Bind Group",
    layout: neighborPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 37, resource: { buffer: cellHeadBuffer } },
      { binding: 38, resource: { buffer: nextBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 58, resource: { buffer: cellOffsetBuffer } },
    ],
  });

  const localityResources = new Map([[35,particleConfigBuffer],[36,particleBuffer],[37,cellHeadBuffer],[38,nextBuffer],[58,cellOffsetBuffer]]);
  const localityStages = [
    ["particleScanCells", [37,58]],
    ["particleScanGroups", [58]],
    ["particleCombineCells", [37,58]],
    ["particleScatterCells", [35,36,37,38]],
  ].map(([entryPoint,bindings]) => {
    const pipeline = device.createComputePipeline({ label: "Particles / " + entryPoint, layout: "auto", compute: { module: fieldModule, entryPoint } });
    const bindGroup = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:bindings.map(binding=>({binding,resource:{buffer:localityResources.get(binding)}}))});
    return { pipeline, bindGroup, entryPoint };
  });

  const renderResetPipeline = device.createComputePipeline({ label: "Particles / Render Position Reset", layout: "auto", compute: { module: fieldModule, entryPoint: "particleRenderResetMain" } });
  const renderSmoothPipeline = device.createComputePipeline({ label: "Particles / Render Position Smooth", layout: "auto", compute: { module: fieldModule, entryPoint: "particleRenderSmoothMain" } });
  const shadowPipeline = device.createComputePipeline({ label: "Particles / SDF Shadows", layout: "auto", compute: { module: fieldModule, entryPoint: "particleShadowMain" } });

  const renderResetBindGroup = device.createBindGroup({ label: "Particles / Render Position Reset Bind Group", layout: renderResetPipeline.getBindGroupLayout(0), entries: [{ binding: 35, resource: { buffer: particleConfigBuffer } }, { binding: 36, resource: { buffer: particleBuffer } }, { binding: 43, resource: { buffer: renderPositionBuffer } }] });
  const renderSmoothBindGroup = device.createBindGroup({ label: "Particles / Render Position Smooth Bind Group", layout: renderSmoothPipeline.getBindGroupLayout(0), entries: [{ binding: 35, resource: { buffer: particleConfigBuffer } }, { binding: 36, resource: { buffer: particleBuffer } }, { binding: 39, resource: { buffer: neighborBuffer } }, { binding: 43, resource: { buffer: renderPositionBuffer } }] });
  const shadowBindGroup = device.createBindGroup({ label: "Particles / SDF Shadow Bind Group", layout: shadowPipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: configBuffer } }, { binding: 35, resource: { buffer: particleConfigBuffer } }, { binding: 36, resource: { buffer: particleBuffer } }, { binding: 43, resource: { buffer: renderPositionBuffer } }, { binding: 44, resource: { buffer: shadowVisibilityBuffer } }] });

  const pointPipeline = device.createRenderPipeline({
    label: "Particles / Points",
    layout: "auto",
    vertex: { module: renderModule, entryPoint: "particlePointVertex" },
    fragment: {
      module: renderModule,
      entryPoint: "particlePointFragment",
      targets: [{ format: canvasFormat, blend }],
    },
    primitive: { topology: "triangle-strip", stripIndexFormat: undefined },
    depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
  });

  const edgePipeline = device.createRenderPipeline({
    label: "Particles / Neighbor Edges",
    layout: "auto",
    vertex: { module: renderModule, entryPoint: "particleEdgeVertex" },
    fragment: {
      module: renderModule,
      entryPoint: "particleEdgeFragment",
      targets: [{ format: canvasFormat, blend }],
    },
    primitive: { topology: "line-list" },
    depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "less-equal" },
  });

  let fieldDepthView = null;
  let splatCoverageView = fallbackSplatCoverageView;
  let pointBindGroupA = null;
  let pointBindGroupB = null;
  let edgeBindGroup = null;
  let particleDepthTexture = null;
  let particleDepthView = null;
  let particleDepthWidth = 0;
  let particleDepthHeight = 0;

  function setRenderSize(width, height) {
    const nextWidth = Math.max(Math.floor(width), 1);
    const nextHeight = Math.max(Math.floor(height), 1);
    if (particleDepthTexture && nextWidth === particleDepthWidth && nextHeight === particleDepthHeight) return;
    particleDepthTexture?.destroy();
    particleDepthWidth = nextWidth;
    particleDepthHeight = nextHeight;
    particleDepthTexture = device.createTexture({
      label: "Particles / Depth",
      size: [nextWidth, nextHeight],
      format: "depth24plus",
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    particleDepthView = particleDepthTexture.createView();
  }

  function rebuildRenderBindGroups() {
    if (!fieldDepthView) {
      pointBindGroupA = null;
      pointBindGroupB = null;
      edgeBindGroup = null;
      return;
    }

    const createPointBindGroup = (fluidBuffer, label) =>
      device.createBindGroup({
        label,
        layout: pointPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: configBuffer } },
          { binding: 30, resource: { buffer: activeCameraBuffer } },
          { binding: 35, resource: { buffer: particleConfigBuffer } },
          { binding: 36, resource: { buffer: particleBuffer } },
          { binding: 39, resource: { buffer: neighborBuffer } },
          { binding: 40, resource: fieldDepthView },
          { binding: 42, resource: splatCoverageView },
          { binding: 43, resource: { buffer: renderPositionBuffer } },
          { binding: 44, resource: { buffer: shadowVisibilityBuffer } },
          { binding: 53, resource: { buffer: fluidBuffer } },
          { binding: 54, resource: { buffer: fluidConfigBuffer } },
        ],
      });
    pointBindGroupA = createPointBindGroup(
      fluidStateA,
      "Particles / Point Render Fluid A"
    );
    pointBindGroupB = createPointBindGroup(
      fluidStateB,
      "Particles / Point Render Fluid B"
    );

    edgeBindGroup = device.createBindGroup({
      label: "Particles / Edge Render Bind Group",
      layout: edgePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: configBuffer } },
        { binding: 30, resource: { buffer: activeCameraBuffer } },
        { binding: 35, resource: { buffer: particleConfigBuffer } },
        { binding: 36, resource: { buffer: particleBuffer } },
        { binding: 39, resource: { buffer: neighborBuffer } },
        { binding: 40, resource: fieldDepthView },
        { binding: 42, resource: splatCoverageView },
        { binding: 43, resource: { buffer: renderPositionBuffer } },
      ],
    });
  }

  let count = PARTICLE_MAX_COUNT;
  let enabled = false;
  let renderEnabled = false;
  let edgeEnabled = false;
  let shadowsEnabled = false;
  let fluidStateUseA = true;
  let neighborCount = 8;
  let renderModeValue = 0;
  let initializationModeValue = 0;
  let flockingActive = false;
  let resetRequested = true;
  let spatialDirty = true;
  let capsuleMouseWasDown = false;
  let capsuleActive = false;
  let capsulePrevious = [0, 0, 0];
  let capsuleCurrent = [0, 0, 0];
  let capsuleVelocityVector = [0, 0, 0];
  let capsuleTravelRemaining = 0;

  function updateFrame({
    particleCount = PARTICLE_MAX_COUNT,
    initializationMode = 0,
    simulate = false,
    render = false,
    renderEdges = false,
    edgeOpacity = 0.22,
    receiveShadows = false,
    visualSmoothing = 0,
    haze = 1,
    fluidInfluence = 1,
    fluidVisual = 1,
    fluidUseA = true,
    implicitCollision = true,
    voxelCollision = false,
    rain = false,
    rainMinimumHeight = -0.5,
    rainStartingHeight = 0.5,
    mouseInjection = false,
    mouseDown = false,
    capsuleRadius = 0.05,
    capsuleRestitution = 1,
    capsuleVelocity = 2,
    cameraPosition = [0, 0, 0],
    cameraForward = [0, 0, 1],
    dt = 0,
    gravity = 0,
    damping = 0.05,
    restitution = 0.5,
    wallRestitution = 1,
    surfaceAttraction = 0,
    radius = 0.002,
    neighborRadius = 0.015,
    renderMode = 0,
    boidsSeparation = 1,
    boidsAlignment = 0.5,
    boidsCohesion = 0.35,
    time = 0,
    volumeMin = [-0.5, -0.5, -0.5],
    volumeMax = [0.5, 0.5, 0.5],
    nearestNeighbors = 8,
  } = {}) {
    const nextCount = Math.min(
      Math.max(Math.floor(particleCount), 1),
      PARTICLE_MAX_COUNT
    );
    if (nextCount !== count) {
      count = nextCount;
      resetRequested = true;
      spatialDirty = true;
    }

    const nextInitializationMode = Math.min(
      Math.max(Math.round(initializationMode), 0),
      1
    );
    if (nextInitializationMode !== initializationModeValue) {
      initializationModeValue = nextInitializationMode;
      resetRequested = true;
      spatialDirty = true;
    }

    const nextEnabled = !!simulate;
    if (nextEnabled && !enabled) {
      // Starting simulation is a deterministic initialization boundary. This
      // guarantees that a previously render-only/static particle buffer cannot
      // enter simulation before being seeded from the current Fox volume.
      resetRequested = true;
      spatialDirty = true;
    }
    enabled = nextEnabled;
    renderEnabled = !!render;
    edgeEnabled = !!renderEdges;
    const nextShadowsEnabled = !!receiveShadows;
    if (nextShadowsEnabled && !shadowsEnabled) {
      device.queue.writeBuffer(
        shadowVisibilityBuffer,
        0,
        shadowResetValues
      );
    }
    shadowsEnabled = nextShadowsEnabled;
    fluidStateUseA = !!fluidUseA;
    neighborCount = Math.min(Math.max(Math.floor(nearestNeighbors), 1), 8);
    renderModeValue = Math.min(Math.max(Math.floor(renderMode), 0), 3);
    flockingActive =
      Math.abs(boidsSeparation) +
      Math.abs(boidsAlignment) +
      Math.abs(boidsCohesion) > 1e-6;

    const safeCapsuleRadius = Math.min(
      Math.max(Number(capsuleRadius) || 0, 0.001),
      1
    );
    const safeCapsuleRestitution = Math.min(
      Math.max(Number(capsuleRestitution) || 0, 0),
      4
    );
    const safeCapsuleSpeed = Math.min(
      Math.max(Number(capsuleVelocity) || 0, 0.01),
      20
    );
    const capsuleTrigger = !!mouseInjection && !!mouseDown;

    if (capsuleTrigger && (!capsuleMouseWasDown || !capsuleActive)) {
      const direction = normalized3(cameraForward);
      const expandedMin = [
        volumeMin[0] - safeCapsuleRadius,
        volumeMin[1] - safeCapsuleRadius,
        volumeMin[2] - safeCapsuleRadius,
      ];
      const expandedMax = [
        volumeMax[0] + safeCapsuleRadius,
        volumeMax[1] + safeCapsuleRadius,
        volumeMax[2] + safeCapsuleRadius,
      ];
      const interval = rayBoxInterval(
        cameraPosition,
        direction,
        expandedMin,
        expandedMax
      );

      if (interval && interval[1] >= Math.max(interval[0], 0)) {
        const start = Math.max(interval[0], 0);
        capsuleCurrent = [
          cameraPosition[0] + direction[0] * start,
          cameraPosition[1] + direction[1] * start,
          cameraPosition[2] + direction[2] * start,
        ];
        capsulePrevious = [...capsuleCurrent];
        capsuleVelocityVector = direction.map(
          (component) => component * safeCapsuleSpeed
        );
        capsuleTravelRemaining =
          Math.max(interval[1] - start, 0) + safeCapsuleRadius * 2;
        capsuleActive = true;
      }
    }
    capsuleMouseWasDown = capsuleTrigger;

    let capsuleActiveForFrame = capsuleActive;
    if (capsuleActive) {
      capsulePrevious = [...capsuleCurrent];
      const frameDt = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
      const travel = safeCapsuleSpeed * frameDt;
      capsuleCurrent = [
        capsuleCurrent[0] + capsuleVelocityVector[0] * frameDt,
        capsuleCurrent[1] + capsuleVelocityVector[1] * frameDt,
        capsuleCurrent[2] + capsuleVelocityVector[2] * frameDt,
      ];
      capsuleTravelRemaining -= travel;
      capsuleActiveForFrame = true;
      if (capsuleTravelRemaining <= 0) capsuleActive = false;
    }

    const buffer = new ArrayBuffer(PARTICLE_CONFIG_BYTES);
    const u32 = new Uint32Array(buffer);
    const f32 = new Float32Array(buffer);

    u32[0] = count;
    u32[1] = (implicitCollision ? 1 : 0) | (voxelCollision ? 2 : 0);
    u32[2] = neighborCount;
    u32[3] =
      (rain ? 1 : 0) |
      (renderEnabled ? 2 : 0) |
      (edgeEnabled ? 4 : 0) |
      (capsuleActiveForFrame ? 8 : 0) |
      (initializationModeValue << 4) |
      (receiveShadows ? 32 : 0) |
      (renderModeValue << 8);

    f32[4] = Math.min(Math.max(dt, 0), 0.05);
    f32[5] = gravity;
    f32[6] = Math.max(damping, 0);
    f32[7] = Math.min(Math.max(restitution, 0), 1);

    f32[8] = Math.max(radius, 1e-6);
    f32[9] = Math.max(neighborRadius, 0);
    f32[10] = rainMinimumHeight;
    f32[11] = Math.min(Math.max(Number(visualSmoothing) || 0, 0), 1);

    f32.set(
      [volumeMin[0], volumeMin[1], volumeMin[2], rainStartingHeight],
      12
    );
    f32.set(
      [
        volumeMax[0],
        volumeMax[1],
        volumeMax[2],
        Math.min(Math.max(wallRestitution, 0), 1),
      ],
      16
    );
    f32.set([
      Math.max(boidsSeparation, 0),
      Math.max(boidsAlignment, 0),
      Math.max(boidsCohesion, 0),
      Math.max(surfaceAttraction, 0),
    ], 20);
    f32.set([
      capsulePrevious[0],
      capsulePrevious[1],
      capsulePrevious[2],
      safeCapsuleRadius,
    ], 24);
    f32.set([
      capsuleCurrent[0],
      capsuleCurrent[1],
      capsuleCurrent[2],
      safeCapsuleRestitution,
    ], 28);
    f32.set([
      capsuleVelocityVector[0],
      capsuleVelocityVector[1],
      capsuleVelocityVector[2],
      Math.min(Math.max(edgeOpacity, 0), 1),
    ], 32);
    f32.set([
      Math.min(Math.max(Number(haze) || 0, 0), 1),
      Math.max(Number(fluidInfluence) || 0, 0),
      Math.max(Number(fluidVisual) || 0, 0),
      0,
    ], 36);

    device.queue.writeBuffer(particleConfigBuffer, 0, buffer);
  }

  function encodeCellGrid(encoder, workgroups, label) {
    encoder.clearBuffer(cellHeadBuffer);

    const build = encoder.beginComputePass({ label });
    build.setPipeline(buildPipeline);
    build.setBindGroup(0, buildBindGroup);
    build.dispatchWorkgroups(workgroups);
    build.end();
    for (const [index, stage] of localityStages.entries()) {
      const pass = encoder.beginComputePass({ label: "Particles / " + stage.entryPoint });
      pass.setPipeline(stage.pipeline); pass.setBindGroup(0, stage.bindGroup);
      pass.dispatchWorkgroups(index === 1 ? 1 : index === 3 ? workgroups : PARTICLE_CELL_COUNT / 256);
      pass.end();
    }
  }

  function encodeNeighborGraph(encoder, workgroups) {
    encodeCellGrid(
      encoder,
      workgroups,
      "Particles / Build 64^3 Locality"
    );

    const neighbors = encoder.beginComputePass({
      label: "Particles / Nearest Neighbor Graph",
    });
    neighbors.setPipeline(neighborPipeline);
    neighbors.setBindGroup(0, neighborBindGroup);
    neighbors.dispatchWorkgroups(workgroups);
    neighbors.end();

    spatialDirty = false;
  }

  function encodeSimulation(encoder) {
    if (!enabled && !renderEnabled && !edgeEnabled) return false;

    const workgroups = Math.ceil(count / 256);

    if (resetRequested) {
      const reset = encoder.beginComputePass({ label: "Particles / Reset" });
      reset.setPipeline(resetPipeline);
      reset.setBindGroup(0, resetBindGroup);
      reset.dispatchWorkgroups(workgroups);
      reset.end();
      const renderReset = encoder.beginComputePass({ label: "Particles / Reset Render Positions" });
      renderReset.setPipeline(renderResetPipeline);
      renderReset.setBindGroup(0, renderResetBindGroup);
      renderReset.dispatchWorkgroups(workgroups);
      renderReset.end();
      resetRequested = false;
      spatialDirty = true;

      if (renderEnabled && shadowsEnabled) {
        const shadows = encoder.beginComputePass({ label: "Particles / Reset SDF Shadows" });
        shadows.setPipeline(shadowPipeline);
        shadows.setBindGroup(0, shadowBindGroup);
        shadows.dispatchWorkgroups(workgroups);
        shadows.end();
      }

      // Preserve the original FOX initialization boundary: render the freshly
      // seeded particles for one frame before integration starts.
      return true;
    }

    if (enabled) {
      if (flockingActive) {
        // Boids uses the compact cell ranges directly. It does not depend
        // on the render/diagnostic nearest-neighbor graph.
        encodeCellGrid(
          encoder,
          workgroups,
          "Particles / Build Boids Locality"
        );

        const flocking = encoder.beginComputePass({
          label: "Particles / Boids Steering",
        });
        flocking.setPipeline(flockingPipeline);
        flocking.setBindGroup(0, flockingBindGroup);
        flocking.dispatchWorkgroups(workgroups);
        flocking.end();
      }

      const simulate = encoder.beginComputePass({
        label: "Particles / Simulate",
      });
      simulate.setPipeline(simulatePipeline);
      simulate.setBindGroup(
        0, fluidStateUseA ? simulateBindGroupA : simulateBindGroupB
      );
      simulate.dispatchWorkgroups(workgroups);
      simulate.end();
      spatialDirty = true;
    }

    if (renderEnabled || edgeEnabled) {
      const smooth = encoder.beginComputePass({ label: "Particles / Smooth Render Positions" });
      smooth.setPipeline(renderSmoothPipeline);
      smooth.setBindGroup(0, renderSmoothBindGroup);
      smooth.dispatchWorkgroups(workgroups);
      smooth.end();
    }

    if (renderEnabled && shadowsEnabled) {
      const shadows = encoder.beginComputePass({ label: "Particles / SDF Shadows" });
      shadows.setPipeline(shadowPipeline);
      shadows.setBindGroup(0, shadowBindGroup);
      shadows.dispatchWorkgroups(workgroups);
      shadows.end();
    }

    // Restore original FOX behavior: this graph only exists for edge/density
    // rendering, never as a prerequisite for simulation.
    if ((edgeEnabled || renderModeValue === 1) && spatialDirty) {
      encodeNeighborGraph(encoder, workgroups);
    }

    return true;
  }

  function encodeRender(encoder, targetView) {
    if (
      (!renderEnabled && !edgeEnabled) ||
      !count ||
      !pointBindGroupA ||
      !pointBindGroupB ||
      !edgeBindGroup
    ) {
      return false;
    }

    const pass = encoder.beginRenderPass({
      label: "Particles / Render",
      colorAttachments: [{
        view: targetView,
        loadOp: "load",
        storeOp: "store",
      }],
      depthStencilAttachment: particleDepthView ? {
        view: particleDepthView,
        depthLoadOp: "clear",
        depthClearValue: 1,
        depthStoreOp: "store",
      } : undefined,
    });

    if (renderEnabled) {
      pass.setPipeline(pointPipeline);
      pass.setBindGroup(
        0, fluidStateUseA ? pointBindGroupA : pointBindGroupB
      );
      pass.draw(4, count);
    }

    if (edgeEnabled) {
      pass.setPipeline(edgePipeline);
      pass.setBindGroup(0, edgeBindGroup);
      pass.draw(2, count * neighborCount);
    }

    pass.end();
    return true;
  }

  function setFluidResources(resources) {
    if (!resources?.fluidA || !resources?.fluidB || !resources?.configBuffer) {
      return;
    }
    fluidStateA = resources.fluidA;
    fluidStateB = resources.fluidB;
    fluidConfigBuffer = resources.configBuffer;
    simulateBindGroupA = createSimulationBindGroup(
      fluidStateA,
      "Particles / Simulation Fluid A"
    );
    simulateBindGroupB = createSimulationBindGroup(
      fluidStateB,
      "Particles / Simulation Fluid B"
    );
    rebuildRenderBindGroups();
  }

  return {
    updateFrame,
    encodeSimulation,
    encodeRender,
    requestReset() {
      resetRequested = true;
      spatialDirty = true;
      capsuleActive = false;
      capsuleMouseWasDown = false;
      capsuleTravelRemaining = 0;
    },
    setRenderSize,
    setFluidResources,
    setFieldDepthView(view) {
      if (view === fieldDepthView) return;
      fieldDepthView = view;
      rebuildRenderBindGroups();
    },
    setSplatCoverageView(view) {
      const next = view || fallbackSplatCoverageView;
      if (next === splatCoverageView) return;
      splatCoverageView = next;
      rebuildRenderBindGroups();
    },
    get count() { return count; },
    get maxCount() { return PARTICLE_MAX_COUNT; },
    get enabled() { return enabled; },
    get renderEnabled() { return renderEnabled; },
    get edgeEnabled() { return edgeEnabled; },
    get stateBuffer() { return particleBuffer; },
    get neighborBuffer() { return neighborBuffer; },
    get cellCount() { return PARTICLE_CELL_COUNT; },
  };
}
