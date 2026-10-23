const PARTICLE_MAX_COUNT = 262144;
const PARTICLE_CELL_DIM = 64;
const PARTICLE_CELL_COUNT = PARTICLE_CELL_DIM ** 3;
const PARTICLE_NEIGHBOR_SLOTS = 24;
const PARTICLE_NEIGHBOR_RELAXATIONS = 2;
const PARTICLE_MAX_NEIGHBOR_SEARCHES = 8;
const PARTICLE_STATE_BYTES = 32;
const PARTICLE_CONFIG_BYTES = 384;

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

function localityQuaternion(index) {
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
  const colorResetPipeline = device.createComputePipeline({ label: "Particles / Render Color Reset", layout: "auto", compute: { module: renderModule, entryPoint: "particleColorResetMain" } });
  const colorSmoothPipeline = device.createComputePipeline({ label: "Particles / Render Color Smooth", layout: "auto", compute: { module: renderModule, entryPoint: "particleColorSmoothMain" } });
  const shadowPipeline = device.createComputePipeline({ label: "Particles / SDF Shadows", layout: "auto", compute: { module: fieldModule, entryPoint: "particleShadowMain" } });

  const renderResetBindGroup = device.createBindGroup({ label: "Particles / Render Position Reset Bind Group", layout: renderResetPipeline.getBindGroupLayout(0), entries: [{ binding: 35, resource: { buffer: particleConfigBuffer } }, { binding: 36, resource: { buffer: particleBuffer } }, { binding: 43, resource: { buffer: renderPositionBuffer } }] });
  const renderSmoothBindGroup = device.createBindGroup({ label: "Particles / Render Position Smooth Bind Group", layout: renderSmoothPipeline.getBindGroupLayout(0), entries: [{ binding: 35, resource: { buffer: particleConfigBuffer } }, { binding: 36, resource: { buffer: particleBuffer } }, { binding: 39, resource: { buffer: neighborBuffer } }, { binding: 43, resource: { buffer: renderPositionBuffer } }] });
  const colorResetBindGroup = device.createBindGroup({ label: "Particles / Render Color Reset Bind Group", layout: colorResetPipeline.getBindGroupLayout(0), entries: [{ binding: 35, resource: { buffer: particleConfigBuffer } }, { binding: 36, resource: { buffer: particleBuffer } }, { binding: 39, resource: { buffer: neighborBuffer } }, { binding: 61, resource: { buffer: renderColorBuffer } }, { binding: 63, resource: { buffer: agentStateBuffer } }, { binding: 66, resource: { buffer: intrinsicIdentityBuffer } }] });
  const colorSmoothBindGroup = device.createBindGroup({ label: "Particles / Render Color Smooth Bind Group", layout: colorSmoothPipeline.getBindGroupLayout(0), entries: [{ binding: 35, resource: { buffer: particleConfigBuffer } }, { binding: 36, resource: { buffer: particleBuffer } }, { binding: 39, resource: { buffer: neighborBuffer } }, { binding: 61, resource: { buffer: renderColorBuffer } }, { binding: 63, resource: { buffer: agentStateBuffer } }, { binding: 66, resource: { buffer: intrinsicIdentityBuffer } }] });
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
  let initializationModeValue = 0;
  let initializationSettleFrames = 8;
  let initializationSettleRemaining = 0;
  let initializationLightingWarmupFrames = 8;
  let initializationLightingWarmupRemaining = 0;
  let graphDynamicsActive = false;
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
  let capsuleMouseWasDown = false;
  let capsuleActive = false;
  let capsulePrevious = [0, 0, 0];
  let capsuleCurrent = [0, 0, 0];
  let capsuleVelocityVector = [0, 0, 0];
  let capsuleLength = 0;
  let localityRotationIndex = 0;
  let neighborSearches = 1;
  let spaceFillingCurveEnabled = true;
  let curveRotationEnabled = true;
  let neighborSubgraphEnabled = true;
  let sortDimensionality = 3; // 6D selection is a saved stub; the 3D path remains active.
  let searchConfigCursor = 0;
  // Up to eight complete uniform snapshots keep GPU locality rotations distinct
  // within one command encoder. No intermediate CPU readback or queue.submit.
  const searchConfigBuffers = Array.from({length:PARTICLE_MAX_NEIGHBOR_SEARCHES},
    (_, index) => device.createBuffer({
      label: "Particles / Locality Search Config " + (index + 1),
      size: PARTICLE_CONFIG_BYTES,
      usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    }));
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
    graphSpacing = 0.006,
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
    neighborSearchUpdates = 1,
    sortSpaceFillingCurve = true,
    sortCurveRotation = true,
    sortDimensionalityRequested = 3,
    sortNeighborSubgraph = true,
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
    time = 0,
    volumeMin = [-0.5, -0.5, -0.5],
    volumeMax = [0.5, 0.5, 0.5],
    nearestNeighbors = 16,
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
    renderModeValue = Math.min(Math.max(Math.floor(renderMode), 0), 6);
    const previousSort = spaceFillingCurveEnabled + ":" + curveRotationEnabled +
      ":" + sortDimensionality + ":" + neighborSubgraphEnabled;
    spaceFillingCurveEnabled = !!sortSpaceFillingCurve;
    curveRotationEnabled = !!sortCurveRotation;
    neighborSubgraphEnabled = !!sortNeighborSubgraph;
    sortDimensionality = sortDimensionalityRequested === 6 ? 6 : 3;
    if (previousSort !== spaceFillingCurveEnabled + ":" + curveRotationEnabled +
      ":" + sortDimensionality + ":" + neighborSubgraphEnabled) spatialDirty = true;
    const nextSearches = Math.min(Math.max(Math.round(Number(neighborSearchUpdates) || 1), 1),
      PARTICLE_MAX_NEIGHBOR_SEARCHES);
    if (nextSearches !== neighborSearches) spatialDirty = true;
    neighborSearches = nextSearches;
    searchConfigCursor = 0;
    graphDynamicsActive =
      Math.abs(graphCompression) +
      Math.abs(graphTension) +
      Math.abs(graphNormalDamping) > 1e-6;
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

    const frameDt = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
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

    // Equidistribute locality-frame orientations per graph rebuild. Morton
    // binning sees this quaternion; physical particle state remains world-space.
    f32.set(curveRotationEnabled
      ? localityQuaternion(localityRotationIndex)
      : [0, 0, 0, 1], 60);
    f32.set([
      Math.max(Number(graphCompression) || 0, 0),
      Math.max(Number(graphTension) || 0, 0),
      Math.max(Number(graphNormalDamping) || 0, 0),
      Math.max(Number(graphSpacing) || 0, 1e-6),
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
    u32.set([
      renderNeighborCount,
      (spaceFillingCurveEnabled ? 1 : 0) |
      (curveRotationEnabled ? 2 : 0) |
      (neighborSubgraphEnabled ? 4 : 0) |
      (sortDimensionality === 6 ? 8 : 0),
      0,
      0,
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
    if (neighborSearches > 1) {
      for (let search = 0; search < neighborSearches; search++) {
        const snapshot = buffer.slice(0);
        new Float32Array(snapshot).set(curveRotationEnabled
          ? localityQuaternion((localityRotationIndex + search) >>> 0)
          : [0, 0, 0, 1], 60);
        device.queue.writeBuffer(searchConfigBuffers[search], 0, snapshot);
      }
    }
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

  function encodeNeighborGraph(encoder, workgroups) {
    if (neighborSearches > 1) {
      // Each pass consumes a different SO(3) locality frame while preserving
      // the candidate KNN from previous passes. The configuration is copied
      // before the pass, not overwritten by subsequent queue.writeBuffer calls.
      encoder.copyBufferToBuffer(
        searchConfigBuffers[searchConfigCursor % neighborSearches],
        0, particleConfigBuffer, 0, PARTICLE_CONFIG_BYTES
      );
    }
    searchConfigCursor++;
    encodeCellGrid(
      encoder,
      workgroups,
      "Particles / Build 64^3 " +
        (spaceFillingCurveEnabled ? "Morton" : "Linear") + " Locality"
    );

    const neighbors = encoder.beginComputePass({
      label: "Particles / " +
        (spaceFillingCurveEnabled ? "Morton" : "Linear") +
        " Local KNN " + searchConfigCursor,
    });
    neighbors.setPipeline(neighborPipeline);
    neighbors.setBindGroup(0, neighborBindGroup);
    neighbors.dispatchWorkgroups(Math.ceil(count / 64));
    neighbors.end();

    for (
      let iteration = 0;
      iteration < (neighborSubgraphEnabled ? PARTICLE_NEIGHBOR_RELAXATIONS : 0);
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
    if (curveRotationEnabled) localityRotationIndex = (localityRotationIndex + 1) >>> 0;
  }

  function encodeNeighborSearches(encoder, workgroups) {
    for (let search = 0; search < neighborSearches; search++) {
      encodeNeighborGraph(encoder, workgroups);
    }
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
      const colorReset = encoder.beginComputePass({ label: "Particles / Reset Render Colors" });
      colorReset.setPipeline(colorResetPipeline);
      colorReset.setBindGroup(0, colorResetBindGroup);
      colorReset.dispatchWorkgroups(workgroups);
      colorReset.end();
      resetRequested = false;
      spatialDirty = true;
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
      // frozen. Each encodeNeighborGraph call advances the locality rotation,
      // so N settle frames genuinely refine the neighborhood instead of merely
      // waiting N frames before simulation.
      encodeNeighborSearches(encoder, workgroups);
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
        if (spatialDirty) {
          encodeNeighborSearches(encoder, workgroups);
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
        (graphDynamicsActive || surfaceAttractionNeighborGraphActive) &&
        spatialDirty
      ) {
        encodeNeighborSearches(encoder, workgroups);
        graphBuiltForSimulation = true;
      }

      for (let iteration = 0; iteration < physicsPasses; iteration++) {
        if (graphDynamicsActive || surfaceAttractionNeighborGraphActive) {
          const graphDynamics = encoder.beginComputePass({
            label: `Particles / Graph Material Dynamics ${iteration + 1}`,
          });
          graphDynamics.setPipeline(graphDynamicsPipeline);
          graphDynamics.setBindGroup(0, graphDynamicsBindGroup);
          graphDynamics.dispatchWorkgroups(workgroups);
          graphDynamics.end();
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
      }
      spatialDirty = true;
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
      !graphBuiltForSimulation
    ) {
      encodeNeighborSearches(encoder, workgroups);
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
    get neighborBuffer() { return neighborBuffer; },
    get agentStateBuffer() { return agentStateBuffer; },
    get cellCount() { return PARTICLE_CELL_COUNT; },
  };
}
