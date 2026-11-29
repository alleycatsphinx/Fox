const PARTICLE_MAX_COUNT = 262144;
const PARTICLE_CELL_DIM = 64;
const PARTICLE_CELL_COUNT = PARTICLE_CELL_DIM ** 3;
const PARTICLE_NEIGHBOR_SLOTS = 24;
const PARTICLE_NEIGHBOR_MAX_RELAXATIONS = 8;
const PARTICLE_STATE_BYTES = 32;
const PARTICLE_CONFIG_BYTES = 496;
// Browser/UI stalls must not become oversized particle-physics impulses.
const PARTICLE_MAX_STABLE_FRAME_DT = 1 / 60;
const PARTICLE_HIERARCHY_FANOUT = 32;
const PARTICLE_HIERARCHY_LEVEL_MAX_COUNTS = [8192, 256, 8, 1];
const PARTICLE_HIERARCHY_NODE_COUNT = 8457;
const PARTICLE_HIERARCHY_NODE_BYTES = 96;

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

function fract(value) {
  return value - Math.floor(value);
}

export function localityQuaternion(index) {
  // Low-discrepancy R3 sequence -> Shoemake map -> uniform SO(3).
  // Successive locality rebuilds therefore see well-separated orientations
  // without Euler-angle bias or slow temporal drift.
  const g = 1.2207440846057595;
  const n = Number(index >>> 0) + 0.5;
  const u1 = fract(n / g + 0.5);
  const u2 = fract(n / (g * g) + 0.5);
  const u3 = fract(n / (g * g * g) + 0.5);
  const a = Math.sqrt(Math.max(1 - u1, 0));
  const b = Math.sqrt(Math.max(u1, 0));
  const theta0 = Math.PI * 2 * u2;
  const theta1 = Math.PI * 2 * u3;
  return [
    a * Math.sin(theta0),
    a * Math.cos(theta0),
    b * Math.sin(theta1),
    b * Math.cos(theta1),
  ];
}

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

// Emission volumes are orthogonal scaled frames; sampling uses the columns,
// collection uses inverse rows. Camera-local -Z follows the actual mouse ray.
export function emissionFrame(shape, transform, cameraPosition, mouseRay, mouse = null) {
  const position = transform?.position ?? [0, 0, 0];
  const angles = transform?.rotation ?? [0, 0, 0];
  const scale = transform?.scale ?? [0.5, 0.5, 0.5];
  const camera = shape === 2;
  const forward = normalized3(mouseRay, [0, 0, -1]);
  const cross = (a, b) => [
    a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]
  ];
  const right = normalized3(cross(forward, Math.abs(forward[1]) > 0.98 ? [0,0,1] : [0,1,0]), [1,0,0]);
  const up = normalized3(cross(right, forward), [0,1,0]);
  const parent = camera ? [right, up, forward.map(v => -v)] : [[1,0,0],[0,1,0],[0,0,1]];
  const localRotate = (v, e) => {
    const [x,y,z] = e.map(a => Number(a) || 0);
    const [cx,sx,cy,sy,cz,sz] = [Math.cos(x),Math.sin(x),Math.cos(y),Math.sin(y),Math.cos(z),Math.sin(z)];
    const u=[v[0],v[1]*cx-v[2]*sx,v[1]*sx+v[2]*cx];
    const w=[u[0]*cy+u[2]*sy,u[1],-u[0]*sy+u[2]*cy];
    return [w[0]*cz-w[1]*sz,w[0]*sz+w[1]*cz,w[2]];
  };
  const apply = (axes, v) => [
    axes[0][0]*v[0]+axes[1][0]*v[1]+axes[2][0]*v[2],
    axes[0][1]*v[0]+axes[1][1]*v[1]+axes[2][1]*v[2],
    axes[0][2]*v[0]+axes[1][2]*v[1]+axes[2][2]*v[2],
  ];
  const parentOrigin = camera ? cameraPosition : [0,0,0];
  const offset = apply(parent, position);
  const mousePosition = camera ? (mouse?.position ?? [0,0,0]) : [0,0,0];
  const mouseAngles = camera ? (mouse?.rotation ?? [0,0,0]) : [0,0,0];
  const mouseScale = camera ? (mouse?.scale ?? [1,1,1]) : [1,1,1];
  const origin = parentOrigin.map((v,i) => v+offset[i]+apply(parent, mousePosition)[i]);
  const axes = [[1,0,0],[0,1,0],[0,0,1]].map(v =>
    normalized3(apply(parent, localRotate(localRotate(v, mouseAngles), angles)), v));
  const lengths=scale.map((v,i)=> Math.max(Math.abs((Number(v) || 0)* (Number(mouseScale[i]) || 0)), 1e-6) * Math.sign((Number(v)||0) * (Number(mouseScale[i])||0) || 1));
  const scaled = axes.map((a,i) => a.map(v => v*lengths[i]));
  const inverse = axes.map((a,i) => a.map(v => v/lengths[i]));
  return { origin, axes, scaled, inverse };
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
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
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
  const sortedKeyBuffer = device.createBuffer({
    label: "Particles / Sorted Locality Keys",
    size: PARTICLE_MAX_COUNT * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const neighborBuffer = device.createBuffer({
    label: "Particles / Nearest Neighbors",
    size: PARTICLE_MAX_COUNT * PARTICLE_NEIGHBOR_SLOTS * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const neighborScratchBuffer = device.createBuffer({
    label: "Particles / Neighbor Relaxation Scratch",
    size: PARTICLE_MAX_COUNT * PARTICLE_NEIGHBOR_SLOTS * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const graphForceBuffer = device.createBuffer({
    label: "Particles / Graph Material Force",
    size: PARTICLE_MAX_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const agentStateBuffer = device.createBuffer({
    label: "Particles / Agent State",
    size: PARTICLE_MAX_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const agentScratchBuffer = device.createBuffer({
    label: "Particles / Agent State Scratch",
    size: PARTICLE_MAX_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const intrinsicIdentityBuffer = device.createBuffer({
    label: "Particles / Intrinsic Agent Identity",
    size: PARTICLE_MAX_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const topologyBuffer = device.createBuffer({
    label: "Particles / Topology Normal + Confidence",
    size: PARTICLE_MAX_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const crystalFrameBuffer = device.createBuffer({
    label: "Particles / Crystal Frame",
    size: PARTICLE_MAX_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const valenceTorqueBuffer = device.createBuffer({
    label: "Particles / Polytope Valence Torque",
    size: PARTICLE_MAX_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const valenceAngularBuffer = device.createBuffer({
    label: "Particles / Polytope Valence Angular Momentum",
    size: PARTICLE_MAX_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const bondOrderBuffer = device.createBuffer({
    label: "Particles / Cooperative Bond Order",
    size: PARTICLE_MAX_COUNT * 8,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const bondOrderScratchBuffer = device.createBuffer({
    label: "Particles / Cooperative Bond Order Scratch",
    size: PARTICLE_MAX_COUNT * 8,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const hierarchyFrameBuffer = device.createBuffer({
    label: "Particles / Multilevel Field Orientation",
    size: PARTICLE_HIERARCHY_NODE_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const hierarchyForceBuffer = device.createBuffer({
    label: "Particles / Multilevel Pair Forces",
    size: PARTICLE_HIERARCHY_NODE_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const hierarchyTorqueBuffer = device.createBuffer({
    label: "Particles / Multilevel Pair Torques",
    size: PARTICLE_HIERARCHY_NODE_COUNT * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const hierarchyNodeBuffer = device.createBuffer({
    label: "Particles / Multilevel Graph Nodes",
    size: PARTICLE_HIERARCHY_NODE_COUNT * PARTICLE_HIERARCHY_NODE_BYTES,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_DST |
      GPUBufferUsage.COPY_SRC,
  });
  const hierarchyLinkBuffer = device.createBuffer({
    label: "Particles / Typed Hierarchy Parent Links",
    size: PARTICLE_MAX_COUNT * 4,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_DST |
      GPUBufferUsage.COPY_SRC,
  });
  const hierarchyLevelConfigBuffers =
    PARTICLE_HIERARCHY_LEVEL_MAX_COUNTS.map((_, level) => {
      const buffer = device.createBuffer({
        label: `Particles / Hierarchy Level ${level} Config`,
        size: 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(
        buffer,
        0,
        new Uint32Array([level, 0, 0, 0])
      );
      return buffer;
    });
  const renderPositionBuffer = device.createBuffer({ label: "Particles / Render Positions", size: PARTICLE_MAX_COUNT * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const renderColorBuffer = device.createBuffer({ label: "Particles / Render Colors", size: PARTICLE_MAX_COUNT * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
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

  const emissionConfigBuffer = device.createBuffer({
    label: "Particles / Emission + Collection Config", size: 224,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const emissionCounterBuffer = device.createBuffer({
    label: "Particles / Available Hidden Slot Claim", size: 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const particleConfigBuffer = device.createBuffer({
    label: "Particles / Configuration",
    size: PARTICLE_CONFIG_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const valenceContinuityBuffer = device.createBuffer({
    label: "Particles / Valence Continuity",
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(
    valenceContinuityBuffer,
    0,
    new Float32Array([1, 0, 0, 0])
  );

  const collectPipeline = device.createComputePipeline({
    label: "Particles / Collect into Hidden Pool", layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleCollectMain" },
  });
  const emitPipeline = device.createComputePipeline({
    label: "Particles / Emit from Hidden Pool", layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleEmitMain" },
  });
  const seedEmissionPipeline = device.createComputePipeline({
    label: "Particles / Seed Emitted Neighbors", layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleSeedEmissionNeighborsMain" },
  });
  const collectBindGroup = device.createBindGroup({
    label: "Particles / Collect Bind Group", layout: collectPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 67, resource: { buffer: emissionConfigBuffer } },
    ],
  });
  const emitBindGroup = device.createBindGroup({
    label: "Particles / Emit Bind Group", layout: emitPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 62, resource: { buffer: graphForceBuffer } },
      { binding: 63, resource: { buffer: agentStateBuffer } },
      { binding: 65, resource: { buffer: topologyBuffer } },
      { binding: 66, resource: { buffer: intrinsicIdentityBuffer } },
      { binding: 67, resource: { buffer: emissionConfigBuffer } },
      { binding: 82, resource: { buffer: crystalFrameBuffer } },
      { binding: 91, resource: { buffer: bondOrderBuffer } },
      { binding: 92, resource: { buffer: bondOrderScratchBuffer } },
      { binding: 68, resource: { buffer: emissionCounterBuffer } },
    ],
  });
  const seedEmissionBindGroup = device.createBindGroup({
    label: "Particles / Seed Emitted Neighbors Bind Group",
    layout: seedEmissionPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 67, resource: { buffer: emissionConfigBuffer } },
    ],
  });
  const resetPipeline = device.createComputePipeline({
    label: "Particles / Reset",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleResetMain" },
  });
  const graphDynamicsPipeline = device.createComputePipeline({
    label: "Particles / Graph Material Dynamics",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleGraphDynamicsMain" },
  });
  const valenceSpinPipeline = device.createComputePipeline({
    label: "Particles / Polytope Valence Spin",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleValenceSpinMain" },
  });
  const valenceRescalePipeline = device.createComputePipeline({
    label: "Particles / Preserve Valence Angular Velocity",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleValenceRescaleMain" },
  });
  const bondOrderCommitPipeline = device.createComputePipeline({
    label: "Particles / Cooperative Bond Order Commit",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleBondOrderCommitMain" },
  });
  const hierarchyReducePipeline = device.createComputePipeline({
    label: "Particles / Multilevel Graph Reduction",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleHierarchyReduceMain" },
  });
  const hierarchyPairPipeline = device.createComputePipeline({
    label: "Particles / Multilevel Particle Pair Dynamics",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleHierarchyPairMain" },
  });
  const hierarchyCollidePipeline = device.createComputePipeline({
    label: "Particles / Structural Cluster Collision",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleHierarchyCollideMain" },
  });
  const hierarchyApplyPipeline = device.createComputePipeline({
    label: "Particles / Multilevel Graph Broadcast",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleHierarchyApplyMain" },
  });
  const topologyPipeline = device.createComputePipeline({
    label: "Particles / Topology",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleTopologyMain" },
  });
  const agentCommunicatePipeline = device.createComputePipeline({
    label: "Particles / Agent Communication",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleAgentCommunicateMain" },
  });
  const agentInjectPipeline = device.createComputePipeline({
    label: "Particles / Agent Injection",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleAgentInjectMain" },
  });
  const lightTransportPipeline = device.createComputePipeline({
    label: "Particles / Light Transport",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleLightTransportMain" },
  });
  const agentCommitPipeline = device.createComputePipeline({
    label: "Particles / Agent State Commit",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleAgentCommitMain" },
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
  const identityOrderPipeline = device.createComputePipeline({
    label: "Particles / Identity Locality Order",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleIdentityOrderMain" },
  });
  const depthBuildPipeline = device.createComputePipeline({
    label: "Particles / Build Depth Order",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleBuildDepthCellsMain" },
  });
  const depthScatterPipeline = device.createComputePipeline({
    label: "Particles / Scatter Depth Order",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleScatterDepthCellsMain" },
  });
  const neighborPipeline = device.createComputePipeline({
    label: "Particles / Nearest Neighbors",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleNeighborsMain" },
  });
  const crystalBondPipeline = device.createComputePipeline({
    label: "Particles / Crystal Bond Formation",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleCrystalBondMain" },
  });
  const neighborRelaxPipeline = device.createComputePipeline({
    label: "Particles / Neighbor Graph Relaxation",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleNeighborRelaxMain" },
  });
  const neighborCommitPipeline = device.createComputePipeline({
    label: "Particles / Neighbor Graph Commit",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "particleNeighborCommitMain" },
  });

  const resetBindGroup = device.createBindGroup({
    label: "Particles / Reset Bind Group",
    layout: resetPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 63, resource: { buffer: agentStateBuffer } },
      { binding: 65, resource: { buffer: topologyBuffer } },
      { binding: 66, resource: { buffer: intrinsicIdentityBuffer } },
      { binding: 82, resource: { buffer: crystalFrameBuffer } },
      { binding: 91, resource: { buffer: bondOrderBuffer } },
      { binding: 92, resource: { buffer: bondOrderScratchBuffer } },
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
        { binding: 62, resource: { buffer: graphForceBuffer } },
        { binding: 63, resource: { buffer: agentStateBuffer } },
        { binding: 66, resource: { buffer: intrinsicIdentityBuffer } },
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

  const graphDynamicsBindGroup = device.createBindGroup({
    label: "Particles / Graph Material Dynamics Bind Group",
    layout: graphDynamicsPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 62, resource: { buffer: graphForceBuffer } },
      { binding: 82, resource: { buffer: crystalFrameBuffer } },
      { binding: 83, resource: { buffer: hierarchyNodeBuffer } },
      { binding: 84, resource: { buffer: hierarchyLinkBuffer } },
      { binding: 86, resource: { buffer: valenceTorqueBuffer } },
      { binding: 91, resource: { buffer: bondOrderBuffer } },
      { binding: 92, resource: { buffer: bondOrderScratchBuffer } },
    ],
  });
  const bondOrderCommitBindGroup = device.createBindGroup({
    label: "Particles / Cooperative Bond Order Commit Bind Group",
    layout: bondOrderCommitPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 91, resource: { buffer: bondOrderBuffer } },
      { binding: 92, resource: { buffer: bondOrderScratchBuffer } },
    ],
  });
  const valenceSpinBindGroup = device.createBindGroup({
    label: "Particles / Polytope Valence Spin Bind Group",
    layout: valenceSpinPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 82, resource: { buffer: crystalFrameBuffer } },
      { binding: 86, resource: { buffer: valenceTorqueBuffer } },
      { binding: 87, resource: { buffer: valenceAngularBuffer } },
      { binding: 91, resource: { buffer: bondOrderBuffer } },
    ],
  });
  const valenceRescaleBindGroup = device.createBindGroup({
    label: "Particles / Preserve Valence Angular Velocity Bind Group",
    layout: valenceRescalePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 87, resource: { buffer: valenceAngularBuffer } },
      { binding: 93, resource: { buffer: valenceContinuityBuffer } },
    ],
  });
  const hierarchyReduceBindGroups = hierarchyLevelConfigBuffers.map(
    (levelBuffer, level) =>
      device.createBindGroup({
        label: `Particles / Hierarchy Reduce L${level} Bind Group`,
        layout: hierarchyReducePipeline.getBindGroupLayout(0),
        entries: [
          { binding: 35, resource: { buffer: particleConfigBuffer } },
          { binding: 36, resource: { buffer: particleBuffer } },
          { binding: 38, resource: { buffer: nextBuffer } },
          { binding: 83, resource: { buffer: hierarchyNodeBuffer } },
          { binding: 84, resource: { buffer: hierarchyLinkBuffer } },
          { binding: 85, resource: { buffer: levelBuffer } },
          { binding: 87, resource: { buffer: valenceAngularBuffer } },
          { binding: 82, resource: { buffer: crystalFrameBuffer } },
          { binding: 88, resource: { buffer: hierarchyFrameBuffer } },
        ],
      })
  );
  const hierarchyPairBindGroups = hierarchyLevelConfigBuffers.map(
    (levelBuffer, level) => device.createBindGroup({
      label: `Particles / Dynamic Coarse Pairs L${level} Bind Group`,
      layout: hierarchyPairPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 35, resource: { buffer: particleConfigBuffer } },
        { binding: 83, resource: { buffer: hierarchyNodeBuffer } },
        { binding: 85, resource: { buffer: levelBuffer } },
        { binding: 88, resource: { buffer: hierarchyFrameBuffer } },
        { binding: 89, resource: { buffer: hierarchyForceBuffer } },
        { binding: 90, resource: { buffer: hierarchyTorqueBuffer } },
      ],
    })
  );
  const hierarchyCollideBindGroup = device.createBindGroup({
    label: "Particles / Structural Cluster Collision Bind Group",
    layout: hierarchyCollidePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 83, resource: { buffer: hierarchyNodeBuffer } },
      { binding: 85, resource: { buffer: hierarchyLevelConfigBuffers[0] } },
    ],
  });

  const hierarchyApplyBindGroup = device.createBindGroup({
    label: "Particles / Hierarchy Broadcast Bind Group",
    layout: hierarchyApplyPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 83, resource: { buffer: hierarchyNodeBuffer } },
      { binding: 84, resource: { buffer: hierarchyLinkBuffer } },
      { binding: 87, resource: { buffer: valenceAngularBuffer } },
      { binding: 89, resource: { buffer: hierarchyForceBuffer } },
      { binding: 90, resource: { buffer: hierarchyTorqueBuffer } },
    ],
  });

  const topologyBindGroup = device.createBindGroup({
    label: "Particles / Topology Bind Group",
    layout: topologyPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 43, resource: { buffer: renderPositionBuffer } },
      { binding: 65, resource: { buffer: topologyBuffer } },
    ],
  });
  const agentCommunicateBindGroup = device.createBindGroup({
    label: "Particles / Agent Communication Bind Group",
    layout: agentCommunicatePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 63, resource: { buffer: agentStateBuffer } },
      { binding: 64, resource: { buffer: agentScratchBuffer } },
      { binding: 66, resource: { buffer: intrinsicIdentityBuffer } },
    ],
  });
  const agentInjectBindGroup = device.createBindGroup({
    label: "Particles / Agent Injection Bind Group",
    layout: agentInjectPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 63, resource: { buffer: agentStateBuffer } },
    ],
  });
  const lightTransportBindGroup = device.createBindGroup({
    label: "Particles / Light Transport Bind Group",
    layout: lightTransportPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: configBuffer } },
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 44, resource: { buffer: shadowVisibilityBuffer } },
      { binding: 63, resource: { buffer: agentStateBuffer } },
      { binding: 64, resource: { buffer: agentScratchBuffer } },
      { binding: 65, resource: { buffer: topologyBuffer } },
    ],
  });
  const agentCommitBindGroup = device.createBindGroup({
    label: "Particles / Agent Communication Commit Bind Group",
    layout: agentCommitPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 63, resource: { buffer: agentStateBuffer } },
      { binding: 64, resource: { buffer: agentScratchBuffer } },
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
  const identityOrderBindGroup = device.createBindGroup({
    label: "Particles / Identity Locality Order Bind Group",
    layout: identityOrderPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 38, resource: { buffer: nextBuffer } },
      { binding: 76, resource: { buffer: sortedKeyBuffer } },
    ],
  });
  const depthBuildBindGroup = device.createBindGroup({
    label: "Particles / Depth Order Build Bind Group",
    layout: depthBuildPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: configBuffer } },
      { binding: 30, resource: { buffer: activeCameraBuffer } },
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 37, resource: { buffer: cellHeadBuffer } },
      { binding: 43, resource: { buffer: renderPositionBuffer } },
    ],
  });
  const depthScatterBindGroup = device.createBindGroup({
    label: "Particles / Depth Order Scatter Bind Group",
    layout: depthScatterPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: configBuffer } },
      { binding: 30, resource: { buffer: activeCameraBuffer } },
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 37, resource: { buffer: cellHeadBuffer } },
      { binding: 38, resource: { buffer: nextBuffer } },
      { binding: 43, resource: { buffer: renderPositionBuffer } },
    ],
  });

  const neighborBindGroup = device.createBindGroup({
    label: "Particles / Neighbor Bind Group",
    layout: neighborPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 38, resource: { buffer: nextBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 59, resource: { buffer: neighborScratchBuffer } },
      { binding: 82, resource: { buffer: crystalFrameBuffer } },
    ],
  });
  const crystalBondBindGroup = device.createBindGroup({
    label: "Particles / Crystal Bond Formation Bind Group",
    layout: crystalBondPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 59, resource: { buffer: neighborScratchBuffer } },
      { binding: 82, resource: { buffer: crystalFrameBuffer } },
    ],
  });
  const neighborRelaxBindGroup = device.createBindGroup({
    label: "Particles / Neighbor Relaxation Bind Group",
    layout: neighborRelaxPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 59, resource: { buffer: neighborScratchBuffer } },
    ],
  });
  const neighborCommitBindGroup = device.createBindGroup({
    label: "Particles / Neighbor Commit Bind Group",
    layout: neighborCommitPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 35, resource: { buffer: particleConfigBuffer } },
      { binding: 36, resource: { buffer: particleBuffer } },
      { binding: 39, resource: { buffer: neighborBuffer } },
      { binding: 59, resource: { buffer: neighborScratchBuffer } },
    ],
  });

  const localityResources = new Map([[35,particleConfigBuffer],[36,particleBuffer],[37,cellHeadBuffer],[38,nextBuffer],[58,cellOffsetBuffer],[76,sortedKeyBuffer]]);
  const localityStages = [
    ["particleScanCells", [37,58]],
    ["particleScanGroups", [58]],
    ["particleCombineCells", [37,58]],
    ["particleScatterCells", [35,36,37,38,76]],
  ].map(([entryPoint,bindings]) => {
    const pipeline = device.createComputePipeline({ label: "Particles / " + entryPoint, layout: "auto", compute: { module: fieldModule, entryPoint } });
    const bindGroup = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:bindings.map(binding=>({binding,resource:{buffer:localityResources.get(binding)}}))});
    return { pipeline, bindGroup, entryPoint };
  });

  const renderResetPipeline = device.createComputePipeline({ label: "Particles / Render Position Reset", layout: "auto", compute: { module: fieldModule, entryPoint: "particleRenderResetMain" } });
  const renderSmoothPipeline = device.createComputePipeline({ label: "Particles / Render Position Smooth", layout: "auto", compute: { module: fieldModule, entryPoint: "particleRenderSmoothMain" } });
  const colorResetPipeline = device.createComputePipeline({ label: "Particles / Render Color Reset", layout: "auto", compute: { module: renderModule, entryPoint: "particleColorResetMain" } });
  const colorSmoothPipeline = device.createComputePipeline({ label: "Particles / Render Color Smooth", layout: "auto", compute: { module: renderModule, entryPoint: "particleColorSmoothMain" } });
  const shadowPipeline = device.createComputePipeline({ label: "Particles / SDF Shadows", layout: "auto", compute: { module: fieldModule, entryPoint: "particleShadowMain" } });

  const renderResetBindGroup = device.createBindGroup({ label: "Particles / Render Position Reset Bind Group", layout: renderResetPipeline.getBindGroupLayout(0), entries: [{ binding: 35, resource: { buffer: particleConfigBuffer } }, { binding: 36, resource: { buffer: particleBuffer } }, { binding: 43, resource: { buffer: renderPositionBuffer } }] });
  const renderSmoothBindGroup = device.createBindGroup({ label: "Particles / Render Position Smooth Bind Group", layout: renderSmoothPipeline.getBindGroupLayout(0), entries: [{ binding: 35, resource: { buffer: particleConfigBuffer } }, { binding: 36, resource: { buffer: particleBuffer } }, { binding: 39, resource: { buffer: neighborBuffer } }, { binding: 43, resource: { buffer: renderPositionBuffer } }] });
  const colorResetBindGroup = device.createBindGroup({ label: "Particles / Render Color Reset Bind Group", layout: colorResetPipeline.getBindGroupLayout(0), entries: [{ binding: 35, resource: { buffer: particleConfigBuffer } }, { binding: 36, resource: { buffer: particleBuffer } }, { binding: 39, resource: { buffer: neighborBuffer } }, { binding: 61, resource: { buffer: renderColorBuffer } }, { binding: 63, resource: { buffer: agentStateBuffer } },  { binding: 66, resource: { buffer: intrinsicIdentityBuffer } }, { binding: 91, resource: { buffer: bondOrderBuffer } }] });
  const colorSmoothBindGroup = device.createBindGroup({ label: "Particles / Render Color Smooth Bind Group", layout: colorSmoothPipeline.getBindGroupLayout(0), entries: [{ binding: 35, resource: { buffer: particleConfigBuffer } }, { binding: 36, resource: { buffer: particleBuffer } }, { binding: 39, resource: { buffer: neighborBuffer } }, { binding: 61, resource: { buffer: renderColorBuffer } }, { binding: 63, resource: { buffer: agentStateBuffer } },  { binding: 66, resource: { buffer: intrinsicIdentityBuffer } }, { binding: 91, resource: { buffer: bondOrderBuffer } }] });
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
  let splatSurfaceView = fallbackSplatCoverageView;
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
          { binding: 45, resource: splatSurfaceView },
          { binding: 44, resource: { buffer: shadowVisibilityBuffer } },
          { binding: 53, resource: { buffer: fluidBuffer } },
          { binding: 54, resource: { buffer: fluidConfigBuffer } },
          { binding: 60, resource: { buffer: renderColorBuffer } },
          { binding: 63, resource: { buffer: agentStateBuffer } },
          { binding: 65, resource: { buffer: topologyBuffer } },
          { binding: 66, resource: { buffer: intrinsicIdentityBuffer } },
          { binding: 91, resource: { buffer: bondOrderBuffer } },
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
        { binding: 38, resource: { buffer: nextBuffer } },
        { binding: 39, resource: { buffer: neighborBuffer } },
        { binding: 40, resource: fieldDepthView },
        { binding: 42, resource: splatCoverageView },
        { binding: 43, resource: { buffer: renderPositionBuffer } },
        { binding: 44, resource: { buffer: shadowVisibilityBuffer } },
        { binding: 45, resource: splatSurfaceView },
        { binding: 60, resource: { buffer: renderColorBuffer } },
        { binding: 63, resource: { buffer: agentStateBuffer } },
        { binding: 65, resource: { buffer: topologyBuffer } },
      ],
    });
  }

  let count = PARTICLE_MAX_COUNT;
  let enabled = false;
  let renderEnabled = false;
  let edgeEnabled = false;
  let shadowsEnabled = false;
  let fluidStateUseA = true;
  let neighborCount = 16;
  let renderNeighborCount = 16;
  let renderModeValue = 0;
  let localityModeValue = 1;
  let physicsIntegrationEnabled = true;
  let neighborhoodRebuildEnabled = true;
  let localityVaryFrame = true;
  let q18PhaseShiftEnabled = false;
  let localitySortEnabled = true;
  let localKnnEnabled = true;
  let neighborPersistenceEnabled = true;
  let neighborRelaxEnabled = true;
  let neighborRelaxPasses = 2;
  let initializationModeValue = 0;
  let initializationSettleFrames = 8;
  let initializationSettleRemaining = 0;
  let initializationLightingWarmupFrames = 8;
  let initializationLightingWarmupRemaining = 0;
  let graphDynamicsActive = false;
  let valenceActive = false;
  let graphMaterialDynamicsActive = false;
  let graphCrystalModeValue = 0;
  let graphCrystalBondStrengthValue = 0;
  let graphHierarchyStrengthValue = 0;
  let surfaceAttractionNeighborGraphActive = false;
  let agentCommunicationActive = false;
  let agentInjectionActive = false;
  let lightingActive = false;
  let topologyActive = false;
  let simulationSpeed = 1;
  let physicsPasses = 1;
  let communicationPasses = 1;
  let lightingPasses = 1;
  let resetRequested = true;
  let spatialDirty = true;
  let previousValenceInertia = null;
  let pendingValenceInertiaScale = 1;
  let capsuleMouseWasDown = false;
  let capsuleActive = false;
  let capsulePrevious = [0, 0, 0];
  let capsuleCurrent = [0, 0, 0];
  let capsuleVelocityVector = [0, 0, 0];
  let capsuleLength = 0;
  let localityRotationIndex = 0;
  let emissionAccumulator = 0;
  let wasEmissionEnabled = false;
  let emissionTick = 0;
  let emissionBudget = 0;
  let collectionMethod = 0;


  function updateFrame({
    particleCount = PARTICLE_MAX_COUNT,
    initializationMode = 0,
    initializationSettle = 8,
    initializationLightingWarmup = 8,
    simulate = false,
    physicsIntegration = true,
    neighborhoodRebuild = true,
    render = false,
    renderSplats = true,
    renderEdges = false,
    renderEdgeCount = 16,
    edgeOpacity = 0.22,
    edgeMaxLength = 0.25,
    receiveShadows = false,
    visualSmoothing = 0,
    colorSmoothing = 0,
    haze = 1,
    fluidInfluence = 1,
    fluidVisual = 1,
    fluidUseA = true,
    implicitCollision = true,
    voxelCollision = false,
    emission = null,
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
    graphCompression = 0,
    graphTension = 0,
    graphNormalDamping = 0,
    bondLength = 0.006,
    graphCrystal = 0,
    graphBondStrength = 0,
    graphHierarchyStrength = 0,
    graphCrystalSpacing = 0,
    valenceMode = 0,
    valenceInterpolant = 0.85,
    valenceWeight = 2,
    valenceWidth = 0.00105,
    valenceStiffness = 0,
    valenceCutoff = 0.015,
    valenceInertia = 0.001,
    valenceSpinDamping = 0,
    valenceCooperativeStrength = 4,
    valenceCooperativeExponent = 3,
    valenceBondGrowth = 12,
    valenceBondDecay = 2,
    valenceLegacyGeometry = false,
    valenceTorsionRatio = 1,
    valenceGrainWidth = 0.35,
    valenceGrainSpinDamping = 4,
    valenceGrainInfluence = 1,
    agentCommunication = true,
    agentRate = 0,
    agentSelfWeight = 0.5,
    agentSource = 0,
    agentLoss = 0,
    agentInjection = false,
    agentInjectionColor = [1, 0, 0],
    agentInjectionAmount = 1,
    agentInjectionRadius = 0.05,
    simulationRate = 1,
    physicsUpdates = 1,
    communicationUpdates = 1,
    lightingUpdates = 1,
    diagnosticNormal = false,
    lighting = false,
    lightIntensity = 1,
    lightTransport = 5,
    lightAbsorption = 1,
    lightBoundaryGain = 2,
    lightSmoothing = 0.35,
    roughness = 0.55,
    refractiveIndex = 1.45,
    ambientLight = 0.08,
    radius = 0.002,
    neighborRadius = 0.015,
    renderMode = 0,
    renderColor = [1, 1, 1, 0.95],
    velocityOpacity = 0.95,
    velocityGain = 1,
    velocityMinimum = 0,
    velocityMaximum = 1,
    velocityReverse = false,
    directionOpacity = 0.95,
    directionGain = 1,
    deltaOpacity = 0.95,
    deltaGain = 1,
    deltaMinimum = 0,
    deltaMaximum = 1,
    deltaReverse = false,
    densityOpacity = 0.95,
    densityGain = 1,
    densityPower = 1,
    densityMinimum = 0,
    densityMaximum = 1,
    densityReverse = false,
    bondOrderPalette = 0,
    bondOrderMinimum = 0,
    bondOrderMaximum = 1,
    bondOrderGain = 1,
    bondOrderReverse = false,
    grainOrderPalette = 0,
    grainOrderMinimum = 0,
    grainOrderMaximum = 1,
    grainOrderGain = 1,
    grainOrderReverse = false,
    time = 0,
    volumeMin = [-0.5, -0.5, -0.5],
    volumeMax = [0.5, 0.5, 0.5],
    nearestNeighbors = 16,
    localityMode = 1,
    localityVary = true,
    q18PhaseShift = false,
    localitySort = true,
    localKnn = true,
    neighborPersistence = true,
    neighborRelax = true,
    neighborRelaxationPasses = 2,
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

    initializationSettleFrames = Math.min(
      Math.max(Math.round(Number(initializationSettle) || 0), 0),
      120
    );
    initializationLightingWarmupFrames = Math.min(
      Math.max(Math.round(Number(initializationLightingWarmup) || 0), 0),
      120
    );

    const nextEmitEnabled = !!emission?.emit;
    if (nextEmitEnabled && !wasEmissionEnabled) {
      // The existing allocated slots were initialized active. A rising emit
      // edge creates the hidden pool without adding GPU memory.
      resetRequested = true;
      spatialDirty = true;
      emissionAccumulator = 0;
    }
    wasEmissionEnabled = nextEmitEnabled;
    const nextEnabled = !!simulate;
    const nextPhysicsIntegrationEnabled = !!physicsIntegration;
    const nextNeighborhoodRebuildEnabled = !!neighborhoodRebuild;
    if (nextNeighborhoodRebuildEnabled && !neighborhoodRebuildEnabled) {
      spatialDirty = true;
    }
    physicsIntegrationEnabled = nextPhysicsIntegrationEnabled;
    neighborhoodRebuildEnabled = nextNeighborhoodRebuildEnabled;
    if (nextEnabled && !enabled) {
      // Starting simulation is a deterministic initialization boundary. This
      // guarantees that a previously render-only/static particle buffer cannot
      // enter simulation before being seeded from the current Fox volume.
      resetRequested = true;
      spatialDirty = true;
    }
    enabled = nextEnabled;
    renderEnabled = !!render && !!renderSplats;
    edgeEnabled = !!render && !!renderEdges;
    const nextShadowsEnabled = !!receiveShadows;
    const nextLightingActive =
      !!lighting && !!render && (!!renderSplats || !!renderEdges);
    if (
      (nextShadowsEnabled || nextLightingActive) &&
      !(shadowsEnabled || lightingActive)
    ) {
      device.queue.writeBuffer(
        shadowVisibilityBuffer,
        0,
        shadowResetValues
      );
    }
    shadowsEnabled = nextShadowsEnabled;
    fluidStateUseA = !!fluidUseA;
    neighborCount = Math.min(Math.max(Math.floor(nearestNeighbors), 1), PARTICLE_NEIGHBOR_SLOTS);
    renderNeighborCount = Math.min(
      Math.max(Math.floor(Number(renderEdgeCount) || 1), 1),
      PARTICLE_NEIGHBOR_SLOTS
    );
    renderModeValue = Math.min(Math.max(Math.floor(renderMode), 0), 8);
    const nextLocalityMode = Math.min(Math.max(Math.round(Number(localityMode) || 0), 0), 5);
    const nextLocalityVaryFrame = !!localityVary;
    const nextQ18PhaseShiftEnabled = !!q18PhaseShift;
    const nextLocalitySortEnabled = !!localitySort;
    const nextLocalKnnEnabled = !!localKnn;
    const nextNeighborPersistenceEnabled = !!neighborPersistence;
    const nextNeighborRelaxEnabled = !!neighborRelax;
    const nextNeighborRelaxPasses = Math.min(
      Math.max(Math.round(Number(neighborRelaxationPasses) || 0), 0),
      PARTICLE_NEIGHBOR_MAX_RELAXATIONS
    );
    if (
      nextLocalityMode !== localityModeValue ||
      nextLocalityVaryFrame !== localityVaryFrame ||
      nextQ18PhaseShiftEnabled !== q18PhaseShiftEnabled ||
      nextLocalitySortEnabled !== localitySortEnabled ||
      nextLocalKnnEnabled !== localKnnEnabled ||
      nextNeighborPersistenceEnabled !== neighborPersistenceEnabled ||
      nextNeighborRelaxEnabled !== neighborRelaxEnabled ||
      nextNeighborRelaxPasses !== neighborRelaxPasses
    ) {
      spatialDirty = true;
    }
    localityModeValue = nextLocalityMode;
    localityVaryFrame = nextLocalityVaryFrame;
    q18PhaseShiftEnabled = nextQ18PhaseShiftEnabled;
    localitySortEnabled = nextLocalitySortEnabled;
    localKnnEnabled = nextLocalKnnEnabled;
    neighborPersistenceEnabled = nextNeighborPersistenceEnabled;
    neighborRelaxEnabled = nextNeighborRelaxEnabled;
    neighborRelaxPasses = nextNeighborRelaxPasses;
    const nextGraphCrystalMode = Math.min(
      Math.max(Math.round(Number(graphCrystal) || 0), 0),
      3
    );
    const nextGraphBondStrength = Math.max(
      Number(graphBondStrength) || 0,
      0
    );
    const nextGraphHierarchyStrength = Math.max(
      Number(graphHierarchyStrength) || 0,
      0
    );
    if (
      nextGraphCrystalMode !== graphCrystalModeValue ||
      (nextGraphBondStrength > 1e-6) !==
        (graphCrystalBondStrengthValue > 1e-6)
    ) {
      spatialDirty = true;
    }
    graphCrystalModeValue = nextGraphCrystalMode;
    graphCrystalBondStrengthValue = nextGraphBondStrength;
    graphHierarchyStrengthValue = nextGraphHierarchyStrength;
    valenceActive = Number(valenceMode) > 0 && Number(valenceStiffness) > 1e-6 &&
      graphCrystalModeValue === 0;
    const safeValenceInertia = Math.max(Number(valenceInertia) || 0, 1e-8);
    if (previousValenceInertia !== null && !resetRequested) {
      const ratio = safeValenceInertia / previousValenceInertia;
      if (Number.isFinite(ratio) && Math.abs(ratio - 1) > 1e-9) {
        pendingValenceInertiaScale *= ratio;
        device.queue.writeBuffer(
          valenceContinuityBuffer,
          0,
          new Float32Array([pendingValenceInertiaScale, 0, 0, 0])
        );
      }
    }
    previousValenceInertia = safeValenceInertia;
    graphMaterialDynamicsActive =
      Math.abs(graphCompression) +
      Math.abs(graphTension) +
      Math.abs(graphNormalDamping) +
      (graphCrystalModeValue > 0
        ? graphCrystalBondStrengthValue
        : 0) +
      (valenceActive ? Number(valenceStiffness) : 0) > 1e-6;
    graphDynamicsActive =
      graphMaterialDynamicsActive ||
      graphHierarchyStrengthValue > 1e-6;
    surfaceAttractionNeighborGraphActive =
      Math.abs(Number(surfaceAttraction) || 0) > 1e-6;
    agentCommunicationActive =
      !!agentCommunication &&
      Math.abs(agentRate) + Math.abs(agentSource) > 1e-6;
    lightingActive = nextLightingActive;
    topologyActive =
      edgeEnabled || lightingActive || (!!diagnosticNormal && renderEnabled);
    const requestedSimulationSpeed = Number(simulationRate);
    simulationSpeed = Number.isFinite(requestedSimulationSpeed)
      ? Math.min(Math.max(requestedSimulationSpeed, 0.1), 16)
      : 1;
    physicsPasses = Math.min(
      Math.max(Math.round(Number(physicsUpdates) || 1), 1),
      16
    );
    const requestedCommunicationPasses = Math.min(
      Math.max(Math.round(Number(communicationUpdates) || 1), 1),
      16
    );
    const rateDrivenCommunicationPasses = Math.min(
      Math.max(Math.ceil(Math.max(Number(agentRate) || 0, 0) / 4), 1),
      16
    );
    communicationPasses = Math.max(
      requestedCommunicationPasses,
      rateDrivenCommunicationPasses
    );
    lightingPasses = Math.min(
      Math.max(Math.round(Number(lightingUpdates) || 1), 1),
      16
    );

    const safeCapsuleRadius = Math.min(
      Math.max(Number(capsuleRadius) || 0, 0.001),
      1
    );
    const safeAgentInjectionRadius = Math.min(
      Math.max(Number(agentInjectionRadius) || 0, 0.001),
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
    const physicalCapsuleTrigger = !!mouseInjection && !!mouseDown;
    const agentCapsuleTrigger =
      !!agentInjection &&
      !!mouseDown &&
      Math.max(Number(agentInjectionAmount) || 0, 0) > 0;
    const capsuleTrigger = physicalCapsuleTrigger || agentCapsuleTrigger;
    const direction = normalized3(cameraForward);
    const interactionRadius = Math.max(
      physicalCapsuleTrigger ? safeCapsuleRadius : 0,
      agentCapsuleTrigger ? safeAgentInjectionRadius : 0
    );
    const expandedMin = [
      volumeMin[0] - interactionRadius,
      volumeMin[1] - interactionRadius,
      volumeMin[2] - interactionRadius,
    ];
    const expandedMax = [
      volumeMax[0] + interactionRadius,
      volumeMax[1] + interactionRadius,
      volumeMax[2] + interactionRadius,
    ];

    if (capsuleTrigger) {
      const interval = rayBoxInterval(
        cameraPosition,
        direction,
        expandedMin,
        expandedMax
      );
      if (interval && interval[1] >= Math.max(interval[0], 0)) {
        const start = Math.max(interval[0], 0);
        const maxLength =
          Math.max(interval[1] - start, 0) + interactionRadius * 2;
        if (!capsuleMouseWasDown) capsuleLength = 0;
        const frameDt = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
        capsuleLength = Math.min(
          capsuleLength + safeCapsuleSpeed * frameDt,
          maxLength
        );
        capsulePrevious = [
          cameraPosition[0] + direction[0] * start,
          cameraPosition[1] + direction[1] * start,
          cameraPosition[2] + direction[2] * start,
        ];
        capsuleCurrent = [
          capsulePrevious[0] + direction[0] * capsuleLength,
          capsulePrevious[1] + direction[1] * capsuleLength,
          capsulePrevious[2] + direction[2] * capsuleLength,
        ];
        capsuleVelocityVector = direction.map(
          (component) => component * safeCapsuleSpeed
        );
        capsuleActive = true;
      } else {
        capsuleActive = false;
      }
    } else {
      capsuleActive = false;
      capsuleLength = 0;
    }
    capsuleMouseWasDown = capsuleTrigger;
    const capsuleActiveForFrame = capsuleActive && physicalCapsuleTrigger;
    agentInjectionActive = capsuleActive && agentCapsuleTrigger;

    const buffer = new ArrayBuffer(PARTICLE_CONFIG_BYTES);
    const u32 = new Uint32Array(buffer);
    const f32 = new Float32Array(buffer);

    u32[0] = count;
    u32[1] = (implicitCollision ? 1 : 0) | (voxelCollision ? 2 : 0);
    u32[2] = neighborCount;
    u32[3] =
      (emission?.emit ? 1 : 0) |
      (renderEnabled ? 2 : 0) |
      (edgeEnabled ? 4 : 0) |
      (capsuleActiveForFrame ? 8 : 0) |
      (initializationModeValue << 4) |
      (receiveShadows ? 32 : 0) |
      (lightingActive ? 64 : 0) |
      (renderModeValue << 8);

    const frameDt = Math.min(
      Math.max(Number(dt) || 0, 0),
      PARTICLE_MAX_STABLE_FRAME_DT
    );
    const simulatedDt = frameDt * simulationSpeed;
    const physicsDt = Math.min(simulatedDt / physicsPasses, 0.05);
    // Communication passes are graph hops, not numerical substeps. Give each
    // hop the full frame interval so a high rate can actually carry a message
    // across the graph; source/loss use a divided decay interval below.
    const communicationDt = Math.min(frameDt, 0.05);
    const communicationDecayDt =
      Math.min(frameDt / communicationPasses, 0.05);
    const lightingDt = Math.min(frameDt / lightingPasses, 0.05);

    f32[4] = physicsDt;
    f32[5] = gravity;
    f32[6] = Math.max(damping, 0);
    f32[7] = Math.min(Math.max(restitution, 0), 1);

    f32[8] = Math.max(radius, 1e-6);
    f32[9] = Math.max(neighborRadius, 0);
    f32[10] = 0;
    f32[11] = Math.min(Math.max(Number(visualSmoothing) || 0, 0), 1);

    f32.set(
      [volumeMin[0], volumeMin[1], volumeMin[2], 0],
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
      Math.max(Number(edgeMaxLength) || 0, 0),
      0,
      0,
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
      Math.min(Math.max(Number(colorSmoothing) || 0, 0), 1),
    ], 36);
    const safeRenderColor = Array.isArray(renderColor) ? renderColor : [1, 1, 1, 0.95];
    f32.set([
      Math.min(Math.max(Number(safeRenderColor[0]) || 0, 0), 1),
      Math.min(Math.max(Number(safeRenderColor[1]) || 0, 0), 1),
      Math.min(Math.max(Number(safeRenderColor[2]) || 0, 0), 1),
      Math.min(Math.max(Number(safeRenderColor[3]) || 0, 0), 1),
    ], 40);
    f32.set([
      (velocityReverse ? -1 : 1) * Math.max(Number(velocityGain) || 0, 0),
      Math.min(Math.max(Number(velocityOpacity) || 0, 0), 1),
      Math.min(Math.max(Number(velocityMinimum) || 0, 0), 1),
      Math.min(Math.max(Number(velocityMaximum) || 0, 0), 1),
    ], 44);
    f32.set([
      Math.max(Number(directionGain) || 0, 0),
      Math.min(Math.max(Number(directionOpacity) || 0, 0), 1),
      0,
      0,
    ], 48);
    f32.set([
      (deltaReverse ? -1 : 1) * Math.max(Number(deltaGain) || 0, 0),
      Math.min(Math.max(Number(deltaOpacity) || 0, 0), 1),
      Math.min(Math.max(Number(deltaMinimum) || 0, 0), 1),
      Math.min(Math.max(Number(deltaMaximum) || 0, 0), 1),
    ], 52);
    f32.set([
      (densityReverse ? -1 : 1) * Math.max(Number(densityGain) || 0, 0),
      Math.min(Math.max(Number(densityOpacity) || 0, 0), 1),
      Math.min(Math.max(Number(densityMinimum) || 0, 0), 1),
      Math.min(Math.max(Number(densityMaximum) || 0, 0), 1),
    ], 56);

    // All spatial encoders use the same low-discrepancy rigid SO(3) frame.
    // Q18's optional six-axis phase dither is independent in renderControl.z.
    // Diagnostics can freeze rotation and phase at their canonical state.
    f32.set(
      localityVaryFrame ? localityQuaternion(localityRotationIndex) : [0, 0, 0, 1],
      60
    );
    f32.set([
      Math.max(Number(graphCompression) || 0, 0),
      Math.max(Number(graphTension) || 0, 0),
      Math.max(Number(graphNormalDamping) || 0, 0),
      Math.max(Number(bondLength) || 0, 1e-6),
    ], 64);
    f32.set([
      Math.max(Number(agentRate) || 0, 0),
      Math.min(Math.max(Number(agentSelfWeight) || 0, 0), 1),
      Math.max(Number(agentSource) || 0, 0),
      Math.max(Number(agentLoss) || 0, 0),
    ], 68);
    f32.set([
      Math.max(Number(lightIntensity) || 0, 0),
      Math.max(Number(lightTransport) || 0, 0),
      Math.max(Number(lightAbsorption) || 0, 0),
      Math.max(Number(lightBoundaryGain) || 0, 0),
    ], 72);
    f32.set([
      Math.min(Math.max(Number(roughness) || 0.55, 0.045), 1),
      Math.min(Math.max(Number(refractiveIndex) || 1.45, 1), 3),
      Math.min(Math.max(Number(ambientLight) || 0, 0), 1),
      Math.min(Math.max(Number(lightSmoothing) || 0, 0), 1),
    ], 76);
    f32.set([
      Math.min(Math.max(Number(densityPower) || 1, 0.05), 8),
      communicationDt,
      lightingDt,
      communicationDecayDt,
    ], 80);
    const localityStageFlags =
      (localityVaryFrame ? 1 : 0) |
      (localitySortEnabled ? 2 : 0) |
      (localKnnEnabled ? 4 : 0) |
      (neighborPersistenceEnabled ? 8 : 0) |
      (q18PhaseShiftEnabled ? 16 : 0) |
      (valenceLegacyGeometry ? 32 : 0);
    u32.set([
      renderNeighborCount,
      localityRotationIndex,
      localityStageFlags,
      localityModeValue,
    ], 84);
    f32.set([
      0,
      Math.min(Math.max(Number(agentInjectionAmount) || 0, 0), 1),
      safeAgentInjectionRadius,
      agentInjectionActive ? 1 : 0,
    ], 88);
    f32.set([
      Math.min(Math.max(Number(agentInjectionColor?.[0]) || 0, 0), 1),
      Math.min(Math.max(Number(agentInjectionColor?.[1]) || 0, 0), 1),
      Math.min(Math.max(Number(agentInjectionColor?.[2]) || 0, 0), 1),
      0,
    ], 92);
    f32.set([
      graphCrystalModeValue,
      graphCrystalBondStrengthValue,
      Math.max(Number(graphCrystalSpacing) || 0, 0),
      graphHierarchyStrengthValue,
    ], 96);
    f32.set([
      Math.min(Math.max(Number(valenceInterpolant) || 0, 0), 1),
      Math.max(Number(valenceWeight) || 0, 0),
      Math.max(Number(valenceWidth) || 0, 1e-5),
      Math.max(Number(valenceStiffness) || 0, 0),
    ], 100);
    f32.set([
      valenceActive ? Math.min(Math.max(Math.round(valenceMode), 1), 8) : 0,
      Math.max(Number(valenceCutoff) || 0, 1e-6),
      safeValenceInertia,
      Math.max(Number(valenceSpinDamping) || 0, 0),
    ], 104);
    f32.set([
      Math.max(Number(valenceCooperativeStrength) || 0, 0),
      Math.max(Number(valenceCooperativeExponent) || 1, 0.01),
      Math.max(Number(valenceBondGrowth) || 0, 0),
      Math.max(Number(valenceBondDecay) || 0, 0),
    ], 108);
    f32.set([
      Math.max(Number(valenceTorsionRatio) || 0, 0),
      Math.max(Number(valenceGrainWidth) || 0.35, 0.001),
      Math.max(Number(valenceGrainSpinDamping) || 0, 0),
      Math.min(Math.max(Number(valenceGrainInfluence) || 0, 0), 1),
    ], 112);
    f32.set([
      Math.min(Math.max(Number(bondOrderMinimum) || 0, 0), 1),
      Math.min(Math.max(Number(bondOrderMaximum) || 0, 0), 1),
      Math.min(Math.max(Math.round(Number(bondOrderPalette) || 0), 0), 4) +
        (bondOrderReverse ? 0.5 : 0),
      Math.max(Number(bondOrderGain) || 0, 0),
    ], 116);
    f32.set([
      Math.min(Math.max(Number(grainOrderMinimum) || 0, 0), 1),
      Math.min(Math.max(Number(grainOrderMaximum) || 0, 0), 1),
      Math.min(Math.max(Math.round(Number(grainOrderPalette) || 0), 0), 4) +
        (grainOrderReverse ? 0.5 : 0),
      Math.max(Number(grainOrderGain) || 0, 0),
    ], 120);

    const emitter = emission?.emitter ?? {};
    const collector = emission?.collector ?? {};
    const rate = Math.max(0, Math.min(Number(emitter.rate) || 0, PARTICLE_MAX_COUNT));
    const emissionDelta = Math.min(Math.max(Number(dt) || 0, 0), 1);
    emissionAccumulator = emission?.emit
      ? Math.min(emissionAccumulator + rate * emissionDelta, PARTICLE_MAX_COUNT)
      : 0;
    emissionBudget = emission?.emit ? Math.floor(emissionAccumulator) : 0;
    emissionAccumulator -= emissionBudget;
    collectionMethod = emission?.collect ? (collector.method ?? 0) : 0;
    const emitterShape = Math.max(0, Math.min(emitter.shape ?? 0, 2));
    const collectorShape = Math.max(0, Math.min(collector.shape ?? 0, 2));
    const emitterFrame = emissionFrame(emitterShape, emitter.transform, cameraPosition, cameraForward, emitter.mouse);
    const collectorFrame = emissionFrame(collectorShape, collector.transform, cameraPosition, cameraForward);
    const lifecycle = new ArrayBuffer(224);
    const lu32 = new Uint32Array(lifecycle);
    const lf32 = new Float32Array(lifecycle);
    emissionTick = (emissionTick + 1) >>> 0;
    lu32.set([emissionBudget, collectionMethod, emitterShape, collectorShape], 0);
    lf32.set([
      Math.max(Number(collector.collectionThreshold ?? collector.motionThreshold) || 0, 0),
      Math.min(rate * emissionDelta / Math.max(count, 1), 1),
      emissionTick, Math.max(radius, 1e-6),
    ], 4);
    const pack4 = (offset, xyz) => lf32.set([xyz[0],xyz[1],xyz[2],0], offset);
    pack4(8, emitterFrame.origin);
    for (let axis = 0; axis < 3; axis++) pack4(12 + axis*4, emitterFrame.scaled[axis]);
    const velocity = emitter.velocity ?? [0,0,0];
    const noise = emitter.noise ?? [0,0,0];
    const worldVel=[0,1,2].map(i => emitterFrame.axes.reduce((sum,axis,j) => sum+axis[i]*(Number(velocity[j])||0),0));
    pack4(24, worldVel);
    for (let axis=0;axis<3;axis++) pack4(28+axis*4,
      emitterFrame.axes[axis].map(v => v*(Number(noise[axis])||0)));
    pack4(40, collectorFrame.origin);
    for (let axis=0;axis<3;axis++) pack4(44+axis*4, collectorFrame.inverse[axis]);
    device.queue.writeBuffer(emissionConfigBuffer, 0, lifecycle);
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

  function encodeDepthOrder(encoder, workgroups) {
    encoder.clearBuffer(cellHeadBuffer);

    const build = encoder.beginComputePass({
      label: "Particles / Build Camera Depth Order",
    });
    build.setPipeline(depthBuildPipeline);
    build.setBindGroup(0, depthBuildBindGroup);
    build.dispatchWorkgroups(workgroups);
    build.end();

    for (const [index, stage] of localityStages.slice(0, 3).entries()) {
      const pass = encoder.beginComputePass({
        label: "Particles / Depth " + stage.entryPoint,
      });
      pass.setPipeline(stage.pipeline);
      pass.setBindGroup(0, stage.bindGroup);
      pass.dispatchWorkgroups(
        index === 1 ? 1 : PARTICLE_CELL_COUNT / 256
      );
      pass.end();
    }

    const scatter = encoder.beginComputePass({
      label: "Particles / Scatter Camera Depth Order",
    });
    scatter.setPipeline(depthScatterPipeline);
    scatter.setBindGroup(0, depthScatterBindGroup);
    scatter.dispatchWorkgroups(workgroups);
    scatter.end();
  }

  function hierarchyLevelCounts() {
    const levels = [];
    let levelCount = Math.ceil(count / PARTICLE_HIERARCHY_FANOUT);
    for (let level = 0; level < 4; level++) {
      levels.push(levelCount);
      levelCount = Math.ceil(levelCount / PARTICLE_HIERARCHY_FANOUT);
    }
    return levels;
  }

  function encodeStructuralHierarchy(encoder, workgroups) {
    if (graphHierarchyStrengthValue <= 1e-6) return;
    const levelCounts = hierarchyLevelCounts();
    if (levelCounts[0] <= 0) return;

    // First aggregate leaf motion into local structural contact clusters.
    const reduceL0 = encoder.beginComputePass({
      label: "Particles / Hierarchy Reduce L0",
    });
    reduceL0.setPipeline(hierarchyReducePipeline);
    reduceL0.setBindGroup(0, hierarchyReduceBindGroups[0]);
    reduceL0.dispatchWorkgroups(Math.ceil(levelCounts[0] / 256));
    reduceL0.end();

    // Resolve walls and the mouse capsule at L0 so contact impulses enter the
    // hierarchy before upper levels compute body translation and rotation.
    // Only the legacy bonded material receives artificial cluster-sphere
    // collisions. Free valence materials collide via existing leaf physics.
    if (!valenceActive) {
      const collide = encoder.beginComputePass({
        label: "Particles / Structural Cluster Collision",
      });
      collide.setPipeline(hierarchyCollidePipeline);
      collide.setBindGroup(0, hierarchyCollideBindGroup);
      collide.dispatchWorkgroups(Math.ceil(levelCounts[0] / 256));
      collide.end();
    }

    for (let level = 1; level < 4; level++) {
      if (levelCounts[level] <= 0) break;
      const reduce = encoder.beginComputePass({
        label: `Particles / Hierarchy Reduce L${level}`,
      });
      reduce.setPipeline(hierarchyReducePipeline);
      reduce.setBindGroup(0, hierarchyReduceBindGroups[level]);
      reduce.dispatchWorkgroups(Math.ceil(levelCounts[level] / 256));
      reduce.end();
    }
  }

  function encodeHierarchyBroadcast(encoder, workgroups, iteration) {
    if (graphHierarchyStrengthValue <= 1e-6) return;
    if (valenceActive) {
      const levels = hierarchyLevelCounts();
      for (let level = 0; level < levels.length; level++) {
        if (levels[level] <= 0) continue;
        const pairPass = encoder.beginComputePass({
          label: `Particles / Coarse Particle Dynamics L${level} / ${iteration + 1}`,
        });
        pairPass.setPipeline(hierarchyPairPipeline);
        pairPass.setBindGroup(0, hierarchyPairBindGroups[level]);
        pairPass.dispatchWorkgroups(Math.ceil(levels[level] / 256));
        pairPass.end();
      }
    }
    const broadcast = encoder.beginComputePass({
      label: `Particles / Hierarchy Broadcast ${iteration + 1}`,
    });
    broadcast.setPipeline(hierarchyApplyPipeline);
    broadcast.setBindGroup(0, hierarchyApplyBindGroup);
    broadcast.dispatchWorkgroups(workgroups);
    broadcast.end();
  }

  function encodeNeighborGraph(encoder, workgroups) {
    if (localitySortEnabled) {
      encodeCellGrid(
        encoder,
        workgroups,
        "Particles / Build Positional Locality"
      );
    } else {
      const identity = encoder.beginComputePass({
        label: "Particles / Identity Locality Order",
      });
      identity.setPipeline(identityOrderPipeline);
      identity.setBindGroup(0, identityOrderBindGroup);
      identity.dispatchWorkgroups(workgroups);
      identity.end();
    }

    if (localKnnEnabled) {
      const neighbors = encoder.beginComputePass({
        label: localityModeValue === 5
          ? "Particles / Cube Moore Cyclic Local KNN"
          : localityModeValue === 4
            ? "Particles / Q18 Hilbert Local KNN"
            : localityModeValue === 3
              ? "Particles / Cube Hilbert Local KNN"
            : localityModeValue === 2
              ? "Particles / Q18 Gray Local KNN"
              : localityModeValue === 1
                ? "Particles / Q18 Local KNN"
                : "Particles / Morton Local KNN",
      });
      neighbors.setPipeline(neighborPipeline);
      neighbors.setBindGroup(0, neighborBindGroup);
      neighbors.dispatchWorkgroups(Math.ceil(count / 64));
      neighbors.end();

      if (
        graphCrystalModeValue > 0 &&
        graphCrystalBondStrengthValue > 1e-6
      ) {
        const crystal = encoder.beginComputePass({
          label: "Particles / Reciprocal Crystal Bond Formation",
        });
        crystal.setPipeline(crystalBondPipeline);
        crystal.setBindGroup(0, crystalBondBindGroup);
        crystal.dispatchWorkgroups(workgroups);
        crystal.end();
      }
    }

    const relaxationCount = neighborRelaxEnabled ? neighborRelaxPasses : 0;
    for (
      let iteration = 0;
      iteration < relaxationCount;
      iteration++
    ) {
      const relax = encoder.beginComputePass({
        label: `Particles / Neighbor Relax ${iteration + 1}`,
      });
      relax.setPipeline(neighborRelaxPipeline);
      relax.setBindGroup(0, neighborRelaxBindGroup);
      relax.dispatchWorkgroups(workgroups);
      relax.end();

      const commit = encoder.beginComputePass({
        label: `Particles / Neighbor Commit ${iteration + 1}`,
      });
      commit.setPipeline(neighborCommitPipeline);
      commit.setBindGroup(0, neighborCommitBindGroup);
      commit.dispatchWorkgroups(workgroups);
      commit.end();
    }

    spatialDirty = false;
    if (localityVaryFrame) {
      localityRotationIndex = (localityRotationIndex + 1) >>> 0;
    }
  }

  function encodeSimulation(encoder) {
    if (!enabled && !renderEnabled && !edgeEnabled) return false;

    const workgroups = Math.ceil(count / 256);

    if (resetRequested) {
      encoder.clearBuffer(valenceAngularBuffer);
      encoder.clearBuffer(valenceTorqueBuffer);
      encoder.clearBuffer(bondOrderBuffer);
      encoder.clearBuffer(bondOrderScratchBuffer);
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
      const colorReset = encoder.beginComputePass({ label: "Particles / Reset Render Colors" });
      colorReset.setPipeline(colorResetPipeline);
      colorReset.setBindGroup(0, colorResetBindGroup);
      colorReset.dispatchWorkgroups(workgroups);
      colorReset.end();
      resetRequested = false;
      spatialDirty = true;
      pendingValenceInertiaScale = 1;
      initializationSettleRemaining = initializationSettleFrames;
      initializationLightingWarmupRemaining = initializationLightingWarmupFrames;

      if ((renderEnabled || edgeEnabled) && shadowsEnabled) {
        const shadows = encoder.beginComputePass({ label: "Particles / Reset SDF Shadows" });
        shadows.setPipeline(shadowPipeline);
        shadows.setBindGroup(0, shadowBindGroup);
        shadows.dispatchWorkgroups(workgroups);
        shadows.end();
      }

      // Preserve the initialization boundary: render freshly seeded particles
      // before integration starts. The configured neighborhood-settle phase
      // begins on the following frame.
      return true;
    }

    if (Math.abs(pendingValenceInertiaScale - 1) > 1e-9) {
      const rescale = encoder.beginComputePass({
        label: "Particles / Preserve Valence Angular Velocity",
      });
      rescale.setPipeline(valenceRescalePipeline);
      rescale.setBindGroup(0, valenceRescaleBindGroup);
      rescale.dispatchWorkgroups(workgroups);
      rescale.end();
      pendingValenceInertiaScale = 1;
    }

    if (enabled || renderEnabled || edgeEnabled) {
      if (collectionMethod > 0) {
        const pass = encoder.beginComputePass({ label: "Particles / Collect" });
        pass.setPipeline(collectPipeline);
        pass.setBindGroup(0, collectBindGroup);
        pass.dispatchWorkgroups(workgroups);
        pass.end();
        spatialDirty = true;
      }
      if (emissionBudget > 0) {
        encoder.clearBuffer(emissionCounterBuffer);
        const pass = encoder.beginComputePass({ label: "Particles / Emit" });
        pass.setPipeline(emitPipeline);
        pass.setBindGroup(0, emitBindGroup);
        pass.dispatchWorkgroups(workgroups);
        pass.end();
        // A second dispatch ensures all newly emitted states are visible
        // before randomly choosing active neighbors (no cross-thread races).
        const seed = encoder.beginComputePass({ label: "Particles / Seed Emitted Neighbors" });
        seed.setPipeline(seedEmissionPipeline);
        seed.setBindGroup(0, seedEmissionBindGroup);
        seed.dispatchWorkgroups(workgroups);
        seed.end();
        spatialDirty = true;
      }
    }

    if (initializationSettleRemaining > 0) {
      // Rebuild + relax the graph once per rendered frame while positions are
      // frozen when neighborhood maintenance is enabled.
      if (neighborhoodRebuildEnabled) {
        encodeNeighborGraph(encoder, workgroups);
      }
      initializationSettleRemaining--;

      if (topologyActive) {
        const topology = encoder.beginComputePass({
          label: "Particles / Initialization Topology",
        });
        topology.setPipeline(topologyPipeline);
        topology.setBindGroup(0, topologyBindGroup);
        topology.dispatchWorkgroups(workgroups);
        topology.end();
      }

      if (renderEnabled || edgeEnabled) {
        const smooth = encoder.beginComputePass({
          label: "Particles / Initialization Render Positions",
        });
        smooth.setPipeline(renderSmoothPipeline);
        smooth.setBindGroup(0, renderSmoothBindGroup);
        smooth.dispatchWorkgroups(workgroups);
        smooth.end();

        const colorSmooth = encoder.beginComputePass({
          label: "Particles / Initialization Render Colors",
        });
        colorSmooth.setPipeline(colorSmoothPipeline);
        colorSmooth.setBindGroup(0, colorSmoothBindGroup);
        colorSmooth.dispatchWorkgroups(workgroups);
        colorSmooth.end();
      }

      if (edgeEnabled) {
        encodeDepthOrder(encoder, workgroups);
      }

      return true;
    }

    if (initializationLightingWarmupRemaining > 0) {
      if (!lightingActive) {
        initializationLightingWarmupRemaining = 0;
      } else {
        if (spatialDirty && neighborhoodRebuildEnabled) {
          encodeNeighborGraph(encoder, workgroups);
        }

        if (topologyActive) {
          const topology = encoder.beginComputePass({
            label: "Particles / Initialization Lighting Topology",
          });
          topology.setPipeline(topologyPipeline);
          topology.setBindGroup(0, topologyBindGroup);
          topology.dispatchWorkgroups(workgroups);
          topology.end();
        }

        if ((renderEnabled || edgeEnabled) && shadowsEnabled) {
          const shadows = encoder.beginComputePass({
            label: "Particles / Initialization Lighting Shadows",
          });
          shadows.setPipeline(shadowPipeline);
          shadows.setBindGroup(0, shadowBindGroup);
          shadows.dispatchWorkgroups(workgroups);
          shadows.end();
        }

        for (let iteration = 0; iteration < lightingPasses; iteration++) {
          const lighting = encoder.beginComputePass({
            label: `Particles / Initialization Light Transport ${iteration + 1}`,
          });
          lighting.setPipeline(lightTransportPipeline);
          lighting.setBindGroup(0, lightTransportBindGroup);
          lighting.dispatchWorkgroups(workgroups);
          lighting.end();

          const commitLight = encoder.beginComputePass({
            label: `Particles / Initialization Light Commit ${iteration + 1}`,
          });
          commitLight.setPipeline(agentCommitPipeline);
          commitLight.setBindGroup(0, agentCommitBindGroup);
          commitLight.dispatchWorkgroups(workgroups);
          commitLight.end();
        }

        initializationLightingWarmupRemaining--;

        if (renderEnabled || edgeEnabled) {
          const smooth = encoder.beginComputePass({
            label: "Particles / Initialization Lighting Render Positions",
          });
          smooth.setPipeline(renderSmoothPipeline);
          smooth.setBindGroup(0, renderSmoothBindGroup);
          smooth.dispatchWorkgroups(workgroups);
          smooth.end();

          const colorSmooth = encoder.beginComputePass({
            label: "Particles / Initialization Lighting Render Colors",
          });
          colorSmooth.setPipeline(colorSmoothPipeline);
          colorSmooth.setBindGroup(0, colorSmoothBindGroup);
          colorSmooth.dispatchWorkgroups(workgroups);
          colorSmooth.end();
        }

        if (edgeEnabled) {
          encodeDepthOrder(encoder, workgroups);
        }

        return true;
      }
    }

    let graphBuiltForSimulation = false;
    if (enabled) {
      if (
        neighborhoodRebuildEnabled &&
        (graphDynamicsActive || surfaceAttractionNeighborGraphActive) &&
        spatialDirty
      ) {
        encodeNeighborGraph(encoder, workgroups);
        graphBuiltForSimulation = true;
      }

      if (physicsIntegrationEnabled) {
        for (let iteration = 0; iteration < physicsPasses; iteration++) {
          // Legacy crystal collisions require pre-integration reductions.
          // The free valence hierarchy instead samples the updated particle
          // state and intrinsic spin after force integration.
          if (!valenceActive) encodeStructuralHierarchy(encoder, workgroups);

          if (
            graphMaterialDynamicsActive ||
            surfaceAttractionNeighborGraphActive
          ) {
            const graphDynamics = encoder.beginComputePass({
              label: `Particles / Graph Material Dynamics ${iteration + 1}`,
            });
            graphDynamics.setPipeline(graphDynamicsPipeline);
            graphDynamics.setBindGroup(0, graphDynamicsBindGroup);
            graphDynamics.dispatchWorkgroups(workgroups);
            graphDynamics.end();
          }

          if (valenceActive) {
            const bondCommit = encoder.beginComputePass({
              label: "Particles / Cooperative Bond Order Commit " + (iteration + 1),
            });
            bondCommit.setPipeline(bondOrderCommitPipeline);
            bondCommit.setBindGroup(0, bondOrderCommitBindGroup);
            bondCommit.dispatchWorkgroups(workgroups);
            bondCommit.end();
          }

          if (valenceActive) {
            const spin = encoder.beginComputePass({
              label: "Particles / Polytope Spin " + (iteration + 1),
            });
            spin.setPipeline(valenceSpinPipeline);
            spin.setBindGroup(0, valenceSpinBindGroup);
            spin.dispatchWorkgroups(workgroups);
            spin.end();
          }

          if (!valenceActive) {
            encodeHierarchyBroadcast(encoder, workgroups, iteration);
          }

          const simulate = encoder.beginComputePass({
            label: `Particles / Simulate ${iteration + 1}`,
          });
          simulate.setPipeline(simulatePipeline);
          simulate.setBindGroup(
            0, fluidStateUseA ? simulateBindGroupA : simulateBindGroupB
          );
          simulate.dispatchWorkgroups(workgroups);
          simulate.end();

          if (valenceActive) {
            // Leaves establish local material order first. The hierarchy
            // then evaluates the same field in non-overlapping, scale-separated
            // bands, gated by symmetry-aware orientational order.
            encodeStructuralHierarchy(encoder, workgroups);
            encodeHierarchyBroadcast(encoder, workgroups, iteration);
          }
        }
        spatialDirty = true;
      } else if (neighborhoodRebuildEnabled) {
        // Research mode: advance locality/sort/KNN while particle state is
        // bit-for-bit frozen. This isolates the neighborhood solver itself.
        encodeNeighborGraph(encoder, workgroups);
        graphBuiltForSimulation = true;
      }
    }

    if (renderEnabled || edgeEnabled) {
      const smooth = encoder.beginComputePass({
        label: "Particles / Smooth Render Positions",
      });
      smooth.setPipeline(renderSmoothPipeline);
      smooth.setBindGroup(0, renderSmoothBindGroup);
      smooth.dispatchWorkgroups(workgroups);
      smooth.end();
    }

    if ((renderEnabled || edgeEnabled) && shadowsEnabled) {
      const shadows = encoder.beginComputePass({
        label: "Particles / SDF Shadows",
      });
      shadows.setPipeline(shadowPipeline);
      shadows.setBindGroup(0, shadowBindGroup);
      shadows.dispatchWorkgroups(workgroups);
      shadows.end();
    }

    // Reuse one persistent graph per rendered frame. Physics substeps update
    // forces against that stable neighborhood; expensive KNN reconstruction
    // does not multiply with the requested physics pass count.
    if (
      (agentCommunicationActive || lightingActive || topologyActive ||
       renderModeValue === 3 || renderModeValue === 4) &&
      spatialDirty &&
      neighborhoodRebuildEnabled &&
      !graphBuiltForSimulation
    ) {
      encodeNeighborGraph(encoder, workgroups);
    }

    if (topologyActive) {
      const topology = encoder.beginComputePass({
        label: "Particles / Topology",
      });
      topology.setPipeline(topologyPipeline);
      topology.setBindGroup(0, topologyBindGroup);
      topology.dispatchWorkgroups(workgroups);
      topology.end();
    }

    if (agentInjectionActive) {
      const inject = encoder.beginComputePass({
        label: "Particles / Agent Injection",
      });
      inject.setPipeline(agentInjectPipeline);
      inject.setBindGroup(0, agentInjectBindGroup);
      inject.dispatchWorkgroups(workgroups);
      inject.end();
    }

    if (agentCommunicationActive) {
      for (
        let iteration = 0;
        iteration < communicationPasses;
        iteration++
      ) {
        const communicate = encoder.beginComputePass({
          label: `Particles / Agent Communication ${iteration + 1}`,
        });
        communicate.setPipeline(agentCommunicatePipeline);
        communicate.setBindGroup(0, agentCommunicateBindGroup);
        communicate.dispatchWorkgroups(workgroups);
        communicate.end();

        const commitMessages = encoder.beginComputePass({
          label: `Particles / Agent Communication Commit ${iteration + 1}`,
        });
        commitMessages.setPipeline(agentCommitPipeline);
        commitMessages.setBindGroup(0, agentCommitBindGroup);
        commitMessages.dispatchWorkgroups(workgroups);
        commitMessages.end();
      }
    }

    if (lightingActive) {
      for (let iteration = 0; iteration < lightingPasses; iteration++) {
        const lighting = encoder.beginComputePass({
          label: `Particles / Light Transport ${iteration + 1}`,
        });
        lighting.setPipeline(lightTransportPipeline);
        lighting.setBindGroup(0, lightTransportBindGroup);
        lighting.dispatchWorkgroups(workgroups);
        lighting.end();

        const commitLight = encoder.beginComputePass({
          label: `Particles / Light Transport Commit ${iteration + 1}`,
        });
        commitLight.setPipeline(agentCommitPipeline);
        commitLight.setBindGroup(0, agentCommitBindGroup);
        commitLight.dispatchWorkgroups(workgroups);
        commitLight.end();
      }
    }

    if (renderEnabled || edgeEnabled) {
      const colorSmooth = encoder.beginComputePass({ label: "Particles / Smooth Render Colors" });
      colorSmooth.setPipeline(colorSmoothPipeline);
      colorSmooth.setBindGroup(0, colorSmoothBindGroup);
      colorSmooth.dispatchWorkgroups(workgroups);
      colorSmooth.end();
    }

    if (edgeEnabled) {
      encodeDepthOrder(encoder, workgroups);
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
      pass.draw(2, count * renderNeighborCount);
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
      initializationSettleRemaining = 0;
      initializationLightingWarmupRemaining = 0;
      spatialDirty = true;
      capsuleActive = false;
      capsuleMouseWasDown = false;
      capsuleLength = 0;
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
    setSplatSurfaceView(view) {
      const next = view || fallbackSplatCoverageView;
      if (next === splatSurfaceView) return;
      splatSurfaceView = next;
      rebuildRenderBindGroups();
    },
    get count() { return count; },
    get maxCount() { return PARTICLE_MAX_COUNT; },
    get enabled() { return enabled; },
    get renderEnabled() { return renderEnabled; },
    get edgeEnabled() { return edgeEnabled; },
    get stateBuffer() { return particleBuffer; },
    get configBuffer() { return particleConfigBuffer; },
    get localityMode() { return localityModeValue; },
    get localityVaryFrame() { return localityVaryFrame; },
    get q18PhaseShiftEnabled() { return q18PhaseShiftEnabled; },
    get localityRotationIndex() { return localityRotationIndex; },
    get physicsIntegrationEnabled() { return physicsIntegrationEnabled; },
    get neighborhoodRebuildEnabled() { return neighborhoodRebuildEnabled; },
    get localityOrderBuffer() { return nextBuffer; },
    get localityKeyBuffer() { return sortedKeyBuffer; },
    get neighborBuffer() { return neighborBuffer; },
    get agentStateBuffer() { return agentStateBuffer; },
    get cellCount() { return PARTICLE_CELL_COUNT; },
  };
}
