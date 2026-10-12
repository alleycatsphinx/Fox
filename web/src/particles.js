const PARTICLE_MAX_COUNT = 262144;
const PARTICLE_CELL_DIM = 64;
const PARTICLE_CELL_COUNT = PARTICLE_CELL_DIM ** 3;
const PARTICLE_NEIGHBOR_SLOTS = 8;
const PARTICLE_LOCALITY_SLICE_TARGET = 8192;
const PARTICLE_STATE_BYTES = 32;
const PARTICLE_CONFIG_BYTES = 96;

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

export function createParticleSystem(
  device,
  fieldModule,
  renderModule,
  configBuffer,
  activeCameraBuffer,
  voxelResources,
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
  const nextBuffer = device.createBuffer({
    label: "Particles / Linked Cell Next",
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

  const simulateBindGroup = device.createBindGroup({
    label: "Particles / Simulation Bind Group",
    layout: simulatePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: configBuffer } },
      { binding: 6, resource: { buffer: voxelResources.voxelConfigBuffer } },
      { binding: 7, resource: { buffer: voxelResources.pageTableBuffer } },
      { binding: 9, resource: { buffer: voxelResources.brickDistanceBuffer } },
      { binding: 15, resource: { buffer: voxelResources.refinedDistanceBuffer } },
      { binding: 20, resource: { buffer: voxelResources.refinedNodeBuffer } },
      { binding: 25, resource: { buffer: voxelResources.grandchildDistanceBuffer } },
      { binding: 30, resource: { buffer: activeCameraBuffer } },
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 41, resource: { buffer: steeringBuffer } },
    ],
  });

  const flockingBindGroup = device.createBindGroup({
    label: "Particles / Boids Steering Bind Group",
    layout: flockingPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 41, resource: { buffer: steeringBuffer } },
    ],
  });

  const buildBindGroup = device.createBindGroup({
    label: "Particles / Locality Bind Group",
    layout: buildPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 37, resource: { buffer: cellHeadBuffer } },
      { binding: 38, resource: { buffer: nextBuffer } },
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
    ],
  });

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
  });

  let fieldDepthView = null;
  let splatCoverageView = fallbackSplatCoverageView;
  let pointBindGroup = null;
  let edgeBindGroup = null;

  function rebuildRenderBindGroups() {
    if (!fieldDepthView) {
      pointBindGroup = null;
      edgeBindGroup = null;
      return;
    }

    pointBindGroup = device.createBindGroup({
      label: "Particles / Point Render Bind Group",
      layout: pointPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: configBuffer } },
        { binding: 30, resource: { buffer: activeCameraBuffer } },
        { binding: 35, resource: { buffer: particleConfigBuffer } },
        { binding: 36, resource: { buffer: particleBuffer } },
        { binding: 39, resource: { buffer: neighborBuffer } },
        { binding: 40, resource: fieldDepthView },
        { binding: 42, resource: splatCoverageView },
      ],
    });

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
      ],
    });
  }

  let count = PARTICLE_MAX_COUNT;
  let enabled = false;
  let renderEnabled = false;
  let edgeEnabled = false;
  let neighborCount = 8;
  let renderModeValue = 0;
  let flockingActive = false;
  let resetRequested = true;
  let spatialDirty = true;
  let localityStart = 0;

  function updateFrame({
    particleCount = PARTICLE_MAX_COUNT,
    simulate = false,
    render = false,
    renderEdges = false,
    implicitCollision = true,
    voxelCollision = false,
    rain = false,
    rainMinimumHeight = -0.5,
    rainStartingHeight = 0.5,
    mouseInjection = false,
    mouseRate = 1024,
    mouseForce = 2,
    dt = 0,
    gravity = 0,
    damping = 0.05,
    restitution = 0.5,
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
      localityStart = 0;
    }

    const nextEnabled = !!simulate;
    if (nextEnabled && !enabled) {
      // Starting simulation is a deterministic initialization boundary. This
      // guarantees that a previously render-only/static particle buffer cannot
      // enter simulation before being seeded from the current Fox volume.
      resetRequested = true;
      spatialDirty = true;
      localityStart = 0;
    }
    enabled = nextEnabled;
    renderEnabled = !!render;
    edgeEnabled = !!renderEdges;
    const nextNeighborCount = Math.min(
      Math.max(Math.floor(nearestNeighbors), 1),
      8
    );
    if (nextNeighborCount !== neighborCount) {
      neighborCount = nextNeighborCount;
      spatialDirty = true;
      localityStart = 0;
    }

    renderModeValue = Math.min(Math.max(Math.floor(renderMode), 0), 3);
    const nextFlockingActive =
      Math.abs(boidsSeparation) +
      Math.abs(boidsAlignment) +
      Math.abs(boidsCohesion) > 1e-6;
    if (nextFlockingActive && !flockingActive) {
      spatialDirty = true;
      localityStart = 0;
    }
    flockingActive = nextFlockingActive;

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
      (mouseInjection ? 8 : 0) |
      (renderModeValue << 8);

    f32[4] = Math.min(Math.max(dt, 0), 0.05);
    f32[5] = gravity;
    f32[6] = Math.max(damping, 0);
    f32[7] = Math.min(Math.max(restitution, 0), 1);

    f32[8] = Math.max(radius, 1e-6);
    f32[9] = Math.max(neighborRadius, 0);
    f32[10] = rainMinimumHeight;
    // Reuse the previously unused shapeTime.w lane for the first particle
    // index in this frame's staggered nearest-neighbor slice.
    f32[11] = localityStart;

    f32.set(
      [volumeMin[0], volumeMin[1], volumeMin[2], rainStartingHeight],
      12
    );
    f32.set(
      [volumeMax[0], volumeMax[1], volumeMax[2], Math.max(mouseRate, 0)],
      16
    );
    f32.set([
      Math.max(boidsSeparation, 0),
      Math.max(boidsAlignment, 0),
      Math.max(boidsCohesion, 0),
      Math.max(mouseForce, 0),
    ], 20);

    device.queue.writeBuffer(particleConfigBuffer, 0, buffer);
  }

  function encodeLocality(encoder, fullWorkgroups) {
    const sliceStart = Math.min(localityStart, Math.max(count - 1, 0));
    const sliceCount = Math.min(
      PARTICLE_LOCALITY_SLICE_TARGET,
      Math.max(count - sliceStart, 0)
    );
    if (sliceCount <= 0) {
      localityStart = 0;
      spatialDirty = false;
      return false;
    }

    // Rebuild the linked-cell grid once at the start of each locality cycle.
    // The expensive nearest-neighbor graph is then refreshed in slices over
    // subsequent frames so it cannot monopolize the frame ahead of rendering.
    if (sliceStart === 0) {
      encoder.clearBuffer(cellHeadBuffer);

      const build = encoder.beginComputePass({
        label: "Particles / Build 64^3 Locality",
      });
      build.setPipeline(buildPipeline);
      build.setBindGroup(0, buildBindGroup);
      build.dispatchWorkgroups(fullWorkgroups);
      build.end();
    }

    const neighbors = encoder.beginComputePass({
      label: "Particles / Nearest Neighbor Graph / Slice",
    });
    neighbors.setPipeline(neighborPipeline);
    neighbors.setBindGroup(0, neighborBindGroup);
    neighbors.dispatchWorkgroups(Math.ceil(sliceCount / 256));
    neighbors.end();

    localityStart = sliceStart + sliceCount;
    if (localityStart >= count) {
      localityStart = 0;
      spatialDirty = enabled;
    } else {
      spatialDirty = true;
    }
    return true;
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
      resetRequested = false;
      spatialDirty = true;
      localityStart = 0;
      return true;
    }

    let localityUpdated = false;

    if (enabled) {
      if (flockingActive) {
        if (spatialDirty) {
          localityUpdated = encodeLocality(encoder, workgroups);
        }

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
      simulate.setBindGroup(0, simulateBindGroup);
      simulate.dispatchWorkgroups(workgroups);
      simulate.end();
      spatialDirty = true;
    }

    if (
      (edgeEnabled || renderModeValue === 1) &&
      spatialDirty &&
      !localityUpdated
    ) {
      encodeLocality(encoder, workgroups);
    }

    return true;
  }

  function encodeRender(encoder, targetView) {
    if (
      (!renderEnabled && !edgeEnabled) ||
      !count ||
      !pointBindGroup ||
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
    });

    if (edgeEnabled) {
      pass.setPipeline(edgePipeline);
      pass.setBindGroup(0, edgeBindGroup);
      pass.draw(2, count * neighborCount);
    }

    if (renderEnabled) {
      pass.setPipeline(pointPipeline);
      pass.setBindGroup(0, pointBindGroup);
      pass.draw(4, count);
    }

    pass.end();
    return true;
  }

  return {
    updateFrame,
    encodeSimulation,
    encodeRender,
    requestReset() {
      resetRequested = true;
      spatialDirty = true;
    },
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
