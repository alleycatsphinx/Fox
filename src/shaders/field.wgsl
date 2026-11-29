struct Config {
  resolution: vec2<u32>,
  frame: u32,
  maxSteps: u32,

  time: f32,
  fovY: f32,
  nearPlane: f32,
  farPlane: f32,

  cameraPosition: vec4<f32>,
  cameraForward: vec4<f32>,
  cameraRight: vec4<f32>,
  cameraUp: vec4<f32>,

  fractalRotationScale: vec4<f32>,
  fractalTranslationScale: vec4<f32>,

  march: vec4<f32>,
  light: vec4<f32>,
  paletteA: vec4<f32>,
  paletteB: vec4<f32>,
  atmosphere: vec4<f32>,
  render: vec4<f32>,
  field: vec4<f32>,
  reserved: vec4<f32>,
  marchDifficulty: vec4<f32>,
  lightingExtra: vec4<f32>,
  fractalRotationVelocity: vec4<f32>,
  sceneTranslationScale: vec4<f32>,
  sceneRotation: vec4<f32>,
  ambientColor: vec4<f32>,
  hazeColor: vec4<f32>,
  diagnosticSettings: vec4<f32>,
  fractalControl: vec4<u32>,
  sourceControl: vec4<u32>,
  fractalBRotationA: vec4<f32>,
  fractalBRotationB: vec4<f32>,
  fractalBRotationC: vec4<f32>,
  fractalBTranslationScale: vec4<f32>,
  fractalBControl: vec4<u32>,
  asteroidRotationScale: vec4<f32>,
  asteroidPositionScale: vec4<f32>,
  asteroidFoldWeight: vec4<f32>,
  asteroidField: vec4<f32>,
  asteroidControl: vec4<u32>,
  sceneRotationVelocity: vec4<f32>,
  materialFunctionControl: vec4<f32>,
  materialFunctionSphere: vec4<f32>,
  materialFunctionCube: vec4<f32>,
  materialFunctionBunny: vec4<f32>,
  materialFunctionFractal: vec4<f32>,
  materialFunctionFractalB: vec4<f32>,
  materialFunctionAsteroid: vec4<f32>,
  starControl: vec4<f32>,
  starRotationVelocity: vec4<f32>,
  voxelMaterial: vec4<f32>,
  voxelShading: vec4<f32>,
  voxelFieldColor: vec4<f32>,
};

struct FieldSample {
  distance: f32,
  step: f32,
  lowerBound: f32,
  material: u32,
  flags: u32,
};

struct TraceHit {
  hit: u32,
  steps: u32,
  material: u32,
  _pad: u32,
  distance: f32,
  fieldDistance: f32,
  position: vec3<f32>,
};

struct DebugWire {
  colorAlpha: vec4<f32>,
  distance: f32,
};

struct PickRequest {
  uv: vec2<f32>,
  _pad: vec2<f32>,
};

struct PickResult {
  info: vec4<u32>,
  positionDistance: vec4<f32>,
  normalField: vec4<f32>,
};

struct NavigationRequest {
  movementCollision: vec4<f32>,
  travelTargetAlpha: vec4<f32>,
};

struct NavigationState {
  positionClearance: vec4<f32>,
  normalCollision: vec4<f32>,
  remaining: vec4<f32>,
};

struct ActiveCamera {
  positionClearance: vec4<f32>,
};

struct VoxelConfig {
  originPageSize: vec4<f32>,
  shape: vec4<u32>,
  tintSurfaceBand: vec4<f32>,
  refinement: vec4<f32>,
};

struct VoxelSculptConfig {
  control: vec4<u32>,
  cursor: vec4<f32>,
};

struct DeepBuildConfig {
  depth: u32,
  sourceBase: u32,
  targetBase: u32,
  _pad: u32,
};

const VOXEL_L1_SLOT_CAPACITY: u32 = 32768u;
const VOXEL_DEEP_LEVEL_CAPACITY: u32 = 8192u;
const VOXEL_MAX_REFINEMENT_DEPTH: u32 = 5u;

@group(0) @binding(0) var<uniform> config: Config;
@group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> pickRequest: PickRequest;
@group(0) @binding(3) var<storage, read_write> pickResult: PickResult;
@group(0) @binding(4) var<uniform> navigationRequest: NavigationRequest;
@group(0) @binding(5) var<storage, read_write> navigationState: NavigationState;
@group(0) @binding(6) var<uniform> voxelConfig: VoxelConfig;
@group(0) @binding(7) var<storage, read_write> voxelPages: array<atomic<u32>>;
@group(0) @binding(8) var<storage, read_write> voxelBrickCount: array<atomic<u32>>;
@group(0) @binding(9) var<storage, read_write> voxelDistances: array<f32>;
@group(0) @binding(10) var<storage, read_write> voxelTraversalStats: array<atomic<u32>>;
@group(0) @binding(11) var<storage, read_write> voxelMacroOccupancy: array<u32>;
@group(0) @binding(12) var<storage, read_write> voxelDirectionalSkips: array<u32>;
@group(0) @binding(13) var<storage, read_write> voxelRefinedChildren: array<u32>;
@group(0) @binding(14) var<storage, read_write> voxelRefinedCount: array<atomic<u32>>;
@group(0) @binding(15) var<storage, read_write> voxelFineDistances: array<f32>;
@group(0) @binding(18) var<storage, read_write> voxelRefineScores: array<u32>;
@group(0) @binding(31) var<storage, read_write> voxelDeepDescriptors: array<vec4<u32>>;
@group(0) @binding(32) var<uniform> voxelDeepBuild: DeepBuildConfig;
@group(0) @binding(33) var<storage, read_write> splatVoxelSource: array<atomic<u32>>;
// Camera XYZ page residency is authoritative, independent of the optical
// Gaussian source lifecycle. Only voxelizeMain consumes this extra binding.
@group(0) @binding(56) var<storage, read> xyzIndependentPages: array<u32>;
@group(0) @binding(34) var fieldDepthTexture: texture_storage_2d<r32float, write>;
@group(0) @binding(19) var<storage, read_write> voxelRefineHistogram: array<atomic<u32>>;
@group(0) @binding(20) var<storage, read_write> voxelRefinedNodes: array<vec2<u32>>;
@group(0) @binding(21) var<storage, read_write> voxelRefinedWorklist: array<u32>;
@group(0) @binding(23) var<storage, read_write> voxelGrandchildLookup: array<u32>;
@group(0) @binding(24) var<storage, read_write> voxelGrandchildCount: array<atomic<u32>>;
@group(0) @binding(25) var<storage, read_write> voxelGrandchildDistances: array<f32>;
@group(0) @binding(26) var<storage, read_write> voxelGrandchildScores: array<u32>;
@group(0) @binding(27) var<storage, read_write> voxelGrandchildHistogram: array<atomic<u32>>;
@group(0) @binding(29) var<storage, read_write> voxelGrandchildWorklist: array<u32>;
@group(0) @binding(30) var<uniform> activeCamera: ActiveCamera;
@group(0) @binding(55) var<uniform> voxelSculpt: VoxelSculptConfig;

struct ParticleConfig {
  control: vec4<u32>,
  dynamics: vec4<f32>,
  shapeTime: vec4<f32>,
  volumeMin: vec4<f32>,
  volumeMax: vec4<f32>,
  flow: vec4<f32>,
  capsuleA: vec4<f32>,
  capsuleB: vec4<f32>,
  capsuleVelocityActive: vec4<f32>,
  renderParams: vec4<f32>,
  renderColor: vec4<f32>,
  renderVelocity: vec4<f32>,
  renderDirection: vec4<f32>,
  renderDelta: vec4<f32>,
  renderDensity: vec4<f32>,
  encodingRotation: vec4<f32>,
  graphDynamics: vec4<f32>,
  agentCommunication: vec4<f32>,
  lightTransport: vec4<f32>,
  lightMaterial: vec4<f32>,
  renderExtra: vec4<f32>,
  renderControl: vec4<u32>,
  agentInjection: vec4<f32>,
  agentInjectionColor: vec4<f32>,
  crystalMaterial: vec4<f32>,
  valenceParams: vec4<f32>, // interpolant, weight, well width, stiffness
  valenceControl: vec4<f32>, // mode, cutoff, inertia, damping
  valenceBondOrder: vec4<f32>, // strength, exponent, growth rate, decay rate
  valenceGrain: vec4<f32>, // torsion ratio, grain width(rad), grain spin damping, grain influence
  bondOrderVisualization: vec4<f32>, // minimum, maximum, palette+reverse, gain
  grainOrderVisualization: vec4<f32>, // minimum, maximum, palette+reverse, gain
};

struct ParticleState {
  positionRadius: vec4<f32>,
  velocityLife: vec4<f32>,
};

struct ParticleFluidConfig {
  control: vec4<u32>,
  shape: vec4<u32>,
  state: vec4<u32>,
  flags: vec4<u32>,
  volumeMinDt: vec4<f32>,
  volumeMaxCell: vec4<f32>,
};

@group(0) @binding(35) var<uniform> particleConfig: ParticleConfig;
@group(0) @binding(36) var<storage, read_write> particleStates: array<ParticleState>;
@group(0) @binding(37) var<storage, read_write> particleCellHeads: array<atomic<u32>>;
@group(0) @binding(38) var<storage, read_write> particleNext: array<u32>;
@group(0) @binding(39) var<storage, read_write> particleNeighbors: array<u32>;
@group(0) @binding(43) var<storage, read_write> particleRenderPositions: array<vec4<f32>>;
@group(0) @binding(44) var<storage, read_write> particleShadowVisibility: array<f32>;
@group(0) @binding(53) var<storage, read> particleFluidState: array<vec4<f32>>;
@group(0) @binding(54) var<uniform> particleFluidConfig: ParticleFluidConfig;
@group(0) @binding(59) var<storage, read_write> particleNeighborScratch: array<u32>;
@group(0) @binding(62) var<storage, read_write> particleGraphForce: array<vec4<f32>>;
@group(0) @binding(63) var<storage, read_write> particleAgentState: array<vec4<f32>>;
@group(0) @binding(64) var<storage, read_write> particleAgentScratch: array<vec4<f32>>;
@group(0) @binding(65) var<storage, read_write> particleTopologyState: array<vec4<f32>>;
@group(0) @binding(66) var<storage, read_write> particleIntrinsicIdentity: array<vec4<f32>>;
@group(0) @binding(82) var<storage, read_write> particleCrystalFrame: array<vec4<f32>>;
@group(0) @binding(86) var<storage, read_write> particleValenceTorque: array<vec4<f32>>;
@group(0) @binding(87) var<storage, read_write> particleValenceAngular: array<vec4<f32>>;
@group(0) @binding(88) var<storage, read_write> particleHierarchyFrame: array<vec4<f32>>;
@group(0) @binding(89) var<storage, read_write> particleHierarchyForce: array<vec4<f32>>;
@group(0) @binding(90) var<storage, read_write> particleHierarchyTorque: array<vec4<f32>>;
@group(0) @binding(91) var<storage, read_write> particleBondOrder: array<vec2<f32>>;
@group(0) @binding(92) var<storage, read_write> particleBondOrderScratch: array<vec2<f32>>;
@group(0) @binding(93) var<uniform> particleValenceContinuity: vec4<f32>;

const PARTICLE_HIERARCHY_FANOUT: u32 = 32u;
const PARTICLE_HIERARCHY_L0_BASE: u32 = 0u;
const PARTICLE_HIERARCHY_L1_BASE: u32 = 8192u;
const PARTICLE_HIERARCHY_L2_BASE: u32 = 8448u;
const PARTICLE_HIERARCHY_L3_BASE: u32 = 8456u;
const PARTICLE_HIERARCHY_NODE_COUNT: u32 = 8457u;

const PARTICLE_HIERARCHY_NODE_MASK: u32 = 0x0000ffffu;
const PARTICLE_HIERARCHY_PARENT: u32 = 0x00010000u;
const PARTICLE_HIERARCHY_CHILD: u32 = 0x00020000u;
const PARTICLE_HIERARCHY_PEER: u32 = 0x00040000u;
const PARTICLE_HIERARCHY_STRUCTURAL: u32 = 0x00100000u;
const PARTICLE_HIERARCHY_COMMAND: u32 = 0x00200000u;
const PARTICLE_HIERARCHY_RELAY: u32 = 0x00400000u;
const PARTICLE_HIERARCHY_SENSOR: u32 = 0x00800000u;
const PARTICLE_HIERARCHY_CRYSTAL: u32 = 0x01000000u;

struct ParticleHierarchyNode {
  positionMass: vec4<f32>,
  velocityExtent: vec4<f32>,
  angularMomentum: vec4<f32>,
  angularVelocity: vec4<f32>,
  inertiaA: vec4<f32>, // xx, xy, xz, yy
  inertiaB: vec4<f32>, // yz, zz, childCount, level
};

struct ParticleHierarchyConfig {
  control: vec4<u32>, // level, reserved...
};

@group(0) @binding(83) var<storage, read_write> particleHierarchyNodes:
  array<ParticleHierarchyNode>;
@group(0) @binding(84) var<storage, read_write> particleHierarchyLinks:
  array<u32>;
@group(0) @binding(85) var<uniform> particleHierarchyConfig:
  ParticleHierarchyConfig;

struct ParticleLocalityDebugConfig {
  control: vec4<u32>,
};
@group(0) @binding(69) var<uniform> particleLocalityDebugConfig: ParticleLocalityDebugConfig;
@group(0) @binding(70) var<storage, read> particleDebugStates: array<ParticleState>;
@group(0) @binding(71) var<storage, read> particleDebugOrder: array<u32>;
@group(0) @binding(73) var<storage, read_write> localityDebugCellHeads: array<atomic<u32>>;
@group(0) @binding(74) var<storage, read_write> localityDebugCellOffsets: array<u32>;
@group(0) @binding(75) var<storage, read_write> localityDebugVolumeOrder: array<u32>;
@group(0) @binding(76) var<storage, read_write> particleSortedKeys: array<u32>;
@group(0) @binding(77) var<storage, read> particleDebugSortedKeys: array<u32>;
@group(0) @binding(79) var<storage, read> localityDebugVolumeOrderRead: array<u32>;
@group(0) @binding(80) var<storage, read_write> localityDebugDrawIndirect: array<u32>;
@group(0) @binding(81) var<storage, read> localityDebugCellStatsRead: array<u32>;

fn particleFluidFetch(coord: vec3<u32>, dim: u32) -> vec4<f32> {
  let index = coord.x + coord.y * dim + coord.z * dim * dim;
  let value = particleFluidState[index];
  if (!all(value == value) || any(abs(value) > vec4<f32>(1e6))) {
    return vec4<f32>(0.0);
  }
  return value;
}

fn particleFluidSample(position: vec3<f32>) -> vec4<f32> {
  let dim = max(particleFluidConfig.shape.x, 1u);
  let volumeMin = particleFluidConfig.volumeMinDt.xyz;
  let volumeMax = particleFluidConfig.volumeMaxCell.xyz;
  let extent = max(volumeMax - volumeMin, vec3<f32>(1e-6));
  let uv = (position - volumeMin) / extent;
  if (any(uv < vec3<f32>(0.0)) || any(uv > vec3<f32>(1.0))) {
    return vec4<f32>(0.0);
  }

  let maxIndex = f32(dim - 1u);
  let q = clamp(uv * maxIndex, vec3<f32>(0.0), vec3<f32>(maxIndex));
  let baseF = min(floor(q), vec3<f32>(max(maxIndex - 1.0, 0.0)));
  let base = vec3<u32>(baseF);
  let fraction = q - baseF;
  let hi = min(base + vec3<u32>(1u), vec3<u32>(dim - 1u));

  let c000 = particleFluidFetch(base, dim);
  let c100 = particleFluidFetch(vec3<u32>(hi.x, base.y, base.z), dim);
  let c010 = particleFluidFetch(vec3<u32>(base.x, hi.y, base.z), dim);
  let c110 = particleFluidFetch(vec3<u32>(hi.x, hi.y, base.z), dim);
  let c001 = particleFluidFetch(vec3<u32>(base.x, base.y, hi.z), dim);
  let c101 = particleFluidFetch(vec3<u32>(hi.x, base.y, hi.z), dim);
  let c011 = particleFluidFetch(vec3<u32>(base.x, hi.y, hi.z), dim);
  let c111 = particleFluidFetch(hi, dim);

  let z0 = mix(
    mix(c000, c100, fraction.x),
    mix(c010, c110, fraction.x),
    fraction.y
  );
  let z1 = mix(
    mix(c001, c101, fraction.x),
    mix(c011, c111, fraction.x),
    fraction.y
  );
  return mix(z0, z1, fraction.z);
}

const PARTICLE_CELL_DIM: u32 = 64u;
const PARTICLE_NEIGHBOR_SLOTS: u32 = 24u;
const PARTICLE_LOCALITY_VARY_FRAME: u32 = 1u;
const PARTICLE_LOCALITY_SORT: u32 = 2u;
const PARTICLE_LOCAL_KNN: u32 = 4u;
const PARTICLE_NEIGHBOR_PERSISTENCE: u32 = 8u;
const PARTICLE_Q18_PHASE_SHIFT: u32 = 16u;
const PARTICLE_VALENCE_LEGACY_GEOMETRY: u32 = 32u;
const PARTICLE_EMPTY: u32 = 0xffffffffu;

// Neighbor slots are 32 bits, while FOX particle IDs occupy only 18 bits.
// Keep durable edge semantics in the otherwise-unused high bits so crystals
// and later RTS graph channels do not require a parallel per-edge buffer.
const PARTICLE_EDGE_INDEX_MASK: u32 = 0x0003ffffu;
const PARTICLE_EDGE_SITE_SHIFT: u32 = 18u;
const PARTICLE_EDGE_SITE_MASK: u32 = 0x00fcu << 16u;
const PARTICLE_EDGE_CRYSTAL: u32 = 0x01000000u;
const PARTICLE_EDGE_LOCKED: u32 = 0x02000000u;
const PARTICLE_EDGE_AGE_SHIFT: u32 = 26u;
const PARTICLE_EDGE_AGE_MASK: u32 = 0x1c000000u;
const PARTICLE_EDGE_AGE_MAX: u32 = 3u;

fn particleEdgeIndex(edge: u32) -> u32 {
  return edge & PARTICLE_EDGE_INDEX_MASK;
}

fn particleEdgeSite(edge: u32) -> u32 {
  return (edge >> PARTICLE_EDGE_SITE_SHIFT) & 63u;
}

fn particleEdgeAge(edge: u32) -> u32 {
  return (edge >> PARTICLE_EDGE_AGE_SHIFT) & 7u;
}

fn particleEdgeIsCrystal(edge: u32) -> bool {
  return edge != PARTICLE_EMPTY && (edge & PARTICLE_EDGE_CRYSTAL) != 0u;
}

fn particleEdgeIsLocked(edge: u32) -> bool {
  return edge != PARTICLE_EMPTY && (edge & PARTICLE_EDGE_LOCKED) != 0u;
}

fn particleEdgePackCrystal(
  index: u32,
  site: u32,
  age: u32,
  locked: bool
) -> u32 {
  return
    (index & PARTICLE_EDGE_INDEX_MASK) |
    ((site & 63u) << PARTICLE_EDGE_SITE_SHIFT) |
    ((min(age, 7u) & 7u) << PARTICLE_EDGE_AGE_SHIFT) |
    PARTICLE_EDGE_CRYSTAL |
    select(0u, PARTICLE_EDGE_LOCKED, locked);
}

fn particleNeighborIndexAt(offset: u32) -> u32 {
  let edge = particleNeighbors[offset];
  if (edge == PARTICLE_EMPTY) { return PARTICLE_EMPTY; }
  return particleEdgeIndex(edge);
}

var<workgroup> voxelSharedBrick: u32;
var<workgroup> voxelSharedGenerate: u32;
var<workgroup> voxelWorkRays: atomic<u32>;
var<workgroup> voxelWorkSteps: atomic<u32>;
var<workgroup> voxelWorkHits: atomic<u32>;
var<workgroup> voxelWorkMacroSkips: atomic<u32>;

const EFFECT_SHADOWS: u32 = 1u;
const EFFECT_AMBIENT_OCCLUSION: u32 = 2u;
const EFFECT_HAZE: u32 = 4u;
const EFFECT_FIELD: u32 = 8u;
const EFFECT_MATERIAL: u32 = 16u;
const EFFECT_LIGHT: u32 = 32u;
const EFFECT_DIFFUSE: u32 = 64u;
const EFFECT_CURVATURE: u32 = 128u;
const EFFECT_SKY: u32 = 256u;
const EFFECT_LIGHT_FLARE: u32 = 512u;
const EFFECT_STARS: u32 = 32768u;
const DIAGNOSTIC_DEPTH: u32 = 1024u;
const DIAGNOSTIC_POSITION: u32 = 2048u;
const DIAGNOSTIC_NORMAL: u32 = 4096u;
const DIAGNOSTIC_COMPUTE: u32 = 8192u;
const DIAGNOSTIC_REVERSE: u32 = 16384u;

fn effectEnabled(flag: u32) -> bool {
  let mask = u32(max(config.cameraPosition.w, 0.0) + 0.5);
  return (mask & flag) != 0u;
}

fn activeCameraPosition() -> vec3<f32> {
  return activeCamera.positionClearance.xyz;
}

fn sampleMake(distance: f32, step: f32, lowerBound: f32, material: u32) -> FieldSample {
  return FieldSample(
    distance,
    max(step, 0.0),
    max(lowerBound, 0.0),
    material,
    0u
  );
}

// The three scalar quantities have distinct contracts:
// - distance: implicit field value used to locate the surface,
// - step: tunable rendering step,
// - lowerBound: rigorous minimum distance to any possible zero surface.
//
// Hard CSG can conservatively inherit the minimum constituent lower bound.
// Smooth operations can create a new zero surface between constituents, so
// they deliberately drop to zero until a tighter operator-specific proof exists.
fn opUnion(a: FieldSample, b: FieldSample) -> FieldSample {
  let lowerBound = min(a.lowerBound, b.lowerBound);
  if (a.distance < b.distance) {
    return FieldSample(a.distance, min(a.step, b.step), lowerBound, a.material, a.flags | b.flags);
  }
  return FieldSample(b.distance, min(a.step, b.step), lowerBound, b.material, a.flags | b.flags);
}

fn opIntersection(a: FieldSample, b: FieldSample) -> FieldSample {
  let lowerBound = min(a.lowerBound, b.lowerBound);
  if (a.distance > b.distance) {
    return FieldSample(a.distance, min(a.step, b.step), lowerBound, a.material, a.flags | b.flags);
  }
  return FieldSample(b.distance, min(a.step, b.step), lowerBound, b.material, a.flags | b.flags);
}

fn opSubtract(a: FieldSample, b: FieldSample) -> FieldSample {
  let d = max(a.distance, -b.distance);
  let material = select(b.material, a.material, a.distance >= -b.distance);
  return FieldSample(
    d,
    min(a.step, b.step),
    min(a.lowerBound, b.lowerBound),
    material,
    a.flags | b.flags
  );
}

fn opSmoothUnion(a: FieldSample, b: FieldSample, k: f32) -> FieldSample {
  let kk = max(k, 1e-6);
  let h = clamp(0.5 + 0.5 * (b.distance - a.distance) / kk, 0.0, 1.0);
  let d = mix(b.distance, a.distance, h) - kk * h * (1.0 - h);
  let material = select(b.material, a.material, h >= 0.5);
  return FieldSample(d, min(a.step, b.step), 0.0, material, a.flags | b.flags);
}

fn rotateEulerXYZ(v: vec3<f32>, angles: vec3<f32>) -> vec3<f32> {
  let sx = sin(angles.x);
  let cx = cos(angles.x);
  let sy = sin(angles.y);
  let cy = cos(angles.y);
  let sz = sin(angles.z);
  let cz = cos(angles.z);

  let vx = vec3<f32>(
    v.x,
    v.y * cx - v.z * sx,
    v.y * sx + v.z * cx
  );
  let vy = vec3<f32>(
    vx.x * cy + vx.z * sy,
    vx.y,
    -vx.x * sy + vx.z * cy
  );
  return vec3<f32>(
    vy.x * cz - vy.y * sz,
    vy.x * sz + vy.y * cz,
    vy.z
  );
}

// Inverse of outer Euler XYZ: undo Z, then Y, then X.
fn sceneInverseRotate(p: vec3<f32>, angles: vec3<f32>) -> vec3<f32> {
  let sx = sin(angles.x);
  let cx = cos(angles.x);
  let sy = sin(angles.y);
  let cy = cos(angles.y);
  let sz = sin(angles.z);
  let cz = cos(angles.z);

  let vz = vec3<f32>(
    p.x * cz + p.y * sz,
    -p.x * sz + p.y * cz,
    p.z
  );
  let vy = vec3<f32>(
    vz.x * cy - vz.z * sy,
    vz.y,
    vz.x * sy + vz.z * cy
  );
  return vec3<f32>(
    vy.x,
    vy.y * cx + vy.z * sx,
    -vy.y * sx + vy.z * cx
  );
}

fn rmat(r: vec3<f32>) -> mat3x3<f32> {
  let a = vec3<f32>(cos(r.x) * cos(r.y), sin(r.y), sin(r.x) * cos(r.y));
  let c = cos(r.z);
  let s = sin(r.z);
  let as_ = a * s;
  let ac = a * a * (1.0 - c);
  let ad = a.yzx * a.zxy * (1.0 - c);

  return mat3x3<f32>(
    vec3<f32>(c + ac.x,      ad.z - as_.z, ad.y + as_.y),
    vec3<f32>(ad.z + as_.z, c + ac.y,      ad.x - as_.x),
    vec3<f32>(ad.y - as_.y, ad.x + as_.x, c + ac.z)
  );
}

fn fractalDistance(p0: vec3<f32>) -> f32 {
  let rawRotationPhase =
    config.fractalRotationVelocity.xyz * config.time;
  let tau = 6.283185307179586;
  let rotationPhase =
    rawRotationPhase - tau * round(rawRotationPhase / tau);
  let rotation = rotateEulerXYZ(
    config.fractalRotationScale.xyz,
    rotationPhase
  );
  let scale = config.fractalRotationScale.w;
  let translation = config.fractalTranslationScale.xyz * config.fractalTranslationScale.w;
  let rotationMatrix = rmat(rotation);
  let iterations = clamp(config.fractalControl.x, 1u, 64u);

  var p = p0;
  for (var i = 0u; i < iterations; i = i + 1u) {
    p = abs(p * rotationMatrix) * scale - translation;
  }

  let norm = pow(abs(scale), -(f32(iterations) + 1.0));
  return max(max(p.x, p.y), p.z) * norm;
}

fn fieldFractal(p: vec3<f32>) -> FieldSample {
  let d = fractalDistance(p);
  let scale = abs(config.fractalRotationScale.w);
  let lowerBound = abs(d) * scale;
  return sampleMake(d, abs(d) * config.march.z, lowerBound, 1u);
}

fn fractalBBranchWeights(p: vec3<f32>) -> vec3<f32> {
  let region = abs(p);
  let direction = region / max(length(region), 1e-6);
  // Softmax keeps the old dominant-axis character while making the
  // transition between branch rotations continuous in space.
  let sharpness = 8.0;
  let weights = exp(direction * sharpness);
  let total = weights.x + weights.y + weights.z;
  return weights / max(total, 1e-6);
}

fn fractalBRotationQuaternion(r: vec3<f32>) -> vec4<f32> {
  // rmat() encodes an axis with r.x/r.y and a rotation angle with r.z.
  let axis = vec3<f32>(
    cos(r.x) * cos(r.y),
    sin(r.y),
    sin(r.x) * cos(r.y)
  );
  let halfAngle = r.z * 0.5;
  return vec4<f32>(axis * sin(halfAngle), cos(halfAngle));
}

fn fractalBAlignQuaternion(reference: vec4<f32>, q: vec4<f32>) -> vec4<f32> {
  return select(-q, q, dot(reference, q) >= 0.0);
}

fn fractalBRotateByQuaternion(p: vec3<f32>, q0: vec4<f32>) -> vec3<f32> {
  let q = q0 / max(length(q0), 1e-6);
  let u = q.xyz;
  let s = q.w;
  return
    2.0 * dot(u, p) * u +
    (s * s - dot(u, u)) * p +
    2.0 * s * cross(u, p);
}

fn fractalBDistance(p0: vec3<f32>) -> f32 {
  let scale = config.fractalBRotationA.w;
  let translation =
    config.fractalBTranslationScale.xyz * config.fractalBTranslationScale.w;
  let qa = fractalBRotationQuaternion(config.fractalBRotationA.xyz);
  let qb = fractalBAlignQuaternion(
    qa,
    fractalBRotationQuaternion(config.fractalBRotationB.xyz)
  );
  let qc = fractalBAlignQuaternion(
    qa,
    fractalBRotationQuaternion(config.fractalBRotationC.xyz)
  );
  let iterations = clamp(config.fractalBControl.x, 1u, 64u);

  var p = p0;
  for (var i = 0u; i < iterations; i = i + 1u) {
    let branch = fractalBBranchWeights(p);
    let blendedRotation = normalize(
      qa * branch.x +
      qb * branch.y +
      qc * branch.z
    );
    let rotated = fractalBRotateByQuaternion(p, blendedRotation);
    p = abs(rotated) * scale - translation;
  }

  let norm = pow(abs(scale), -(f32(iterations) + 1.0));
  return max(max(p.x, p.y), p.z) * norm;
}

fn fieldFractalB(p: vec3<f32>) -> FieldSample {
  let d = fractalBDistance(p);
  // The branch blend is continuous, but no rigorous global lower bound yet.
  return sampleMake(d, abs(d) * config.march.z, 0.0, 2u);
}

fn fieldSphere(p: vec3<f32>, radius: f32, material: u32) -> FieldSample {
  let d = length(p) - radius;
  return sampleMake(d, abs(d), abs(d), material);
}

fn fieldCube(p: vec3<f32>, halfExtent: f32, material: u32) -> FieldSample {
  let q = abs(p) - vec3<f32>(halfExtent);
  let d =
    length(max(q, vec3<f32>(0.0))) +
    min(max(q.x, max(q.y, q.z)), 0.0);
  return sampleMake(d, abs(d), abs(d), material);
}

fn bunnyDistance(p0: vec3<f32>) -> f32 {
  var p = p0;
p = p.zxy * 1.3 + vec3<f32>(0.02, 0.04, 0.08);

        // Unity neural bunny field; undefined outside the unit sphere.

        //neural networks can be really compact... when they want to be
        var f00 =sin(p.y*vec4<f32>(-3.02,1.95,-3.42,-0.60)+p.z*vec4<f32>(3.08,0.85,-2.25,-0.24)-p.x*vec4<f32>(-0.29,1.16,-3.74,2.89)+vec4<f32>(-0.71,4.50,-3.24,-3.50));
        var f01 =sin(p.y*vec4<f32>(-0.40,-3.61,3.23,-0.14)+p.z*vec4<f32>(-0.36,3.64,-3.91,2.66)-p.x*vec4<f32>(2.90,-0.54,-2.75,2.71)+vec4<f32>(7.02,-5.41,-1.12,-7.41));
        var f02 =sin(p.y*vec4<f32>(-1.77,-1.28,-4.29,-3.20)+p.z*vec4<f32>(-3.49,-2.81,-0.64,2.79)-p.x*vec4<f32>(3.15,2.14,-3.85,1.83)+vec4<f32>(-2.07,4.49,5.33,-2.17));
        var f03 =sin(p.y*vec4<f32>(-0.49,0.68,3.05,0.42)+p.z*vec4<f32>(-2.87,0.78,3.78,-3.41)-p.x*vec4<f32>(-2.65,0.33,0.07,-0.64)+vec4<f32>(-3.24,-5.90,1.14,-4.71));

        var f10 =sin(
            (mat4x4<f32>(vec4<f32>(-0.34,0.06,-0.59,-0.76),vec4<f32>(0.10,-0.19,-0.12,0.44),vec4<f32>(0.64,-0.02,-0.26,0.15),vec4<f32>(-0.16,0.21,0.91,0.15)) * f00)
            + (mat4x4<f32>(vec4<f32>(0.01,0.54,-0.77,0.11),vec4<f32>(0.06,-0.14,0.43,0.51),vec4<f32>(-0.18,0.08,0.39,0.20),vec4<f32>(0.33,-0.49,-0.10,0.19)) * f01)
            + (mat4x4<f32>(vec4<f32>(0.27,0.22,0.43,0.53),vec4<f32>(0.18,-0.17,0.23,-0.64),vec4<f32>(-0.14,0.02,-0.10,0.16),vec4<f32>(-0.13,-0.06,-0.04,-0.36)) * f02)
            + (mat4x4<f32>(vec4<f32>(-0.13,0.29,-0.29,0.08),vec4<f32>(1.13,0.02,-0.83,0.32),vec4<f32>(-0.32,0.04,-0.31,-0.16),vec4<f32>(0.14,-0.03,-0.20,0.39)) * f03)
            + vec4<f32>(0.73,-4.28,-1.56,-1.80))/1.0 + f00;

        var f11 =sin(
            (mat4x4<f32>(vec4<f32>(-1.11,0.55,-0.12,-1.00),vec4<f32>(0.16,0.15,-0.30,0.31),vec4<f32>(-0.01,0.01,0.31,-0.42),vec4<f32>(-0.29,0.38,-0.04,0.71)) * f00)
            + (mat4x4<f32>(vec4<f32>(0.96,-0.02,0.86,0.52),vec4<f32>(-0.14,0.60,0.44,0.43),vec4<f32>(0.02,-0.15,-0.49,-0.05),vec4<f32>(-0.06,-0.25,-0.03,-0.22)) * f01)
            + (mat4x4<f32>(vec4<f32>(0.52,0.44,-0.05,-0.11),vec4<f32>(-0.56,-0.10,-0.61,-0.40),vec4<f32>(-0.04,0.55,0.32,-0.07),vec4<f32>(-0.02,0.28,0.26,-0.49)) * f02)
            + (mat4x4<f32>(vec4<f32>(0.02,-0.32,0.06,-0.17),vec4<f32>(-0.59,0.00,-0.24,0.60),vec4<f32>(-0.06,0.13,-0.21,-0.27),vec4<f32>(-0.12,-0.14,0.58,-0.55)) * f03)
            + vec4<f32>(-2.24,-3.48,-0.80,1.41))/1.0 + f01;

        var f12 =sin(
            (mat4x4<f32>(vec4<f32>(0.44,-0.06,-0.79,-0.46),vec4<f32>(0.05,-0.60,0.30,0.36),vec4<f32>(0.35,0.12,0.02,0.12),vec4<f32>(0.40,-0.26,0.63,-0.21)) * f00)
            + (mat4x4<f32>(vec4<f32>(-0.48,0.43,-0.73,-0.40),vec4<f32>(0.11,-0.01,0.71,0.05),vec4<f32>(-0.25,0.25,-0.28,-0.20),vec4<f32>(0.32,-0.02,-0.84,0.16)) * f01)
            + (mat4x4<f32>(vec4<f32>(0.39,-0.07,0.90,0.36),vec4<f32>(-0.38,-0.27,-1.86,-0.39),vec4<f32>(0.48,-0.20,-0.05,0.10),vec4<f32>(-0.00,-0.21,0.29,0.63)) * f02)
            + (mat4x4<f32>(vec4<f32>(0.46,-0.32,0.06,0.09),vec4<f32>(0.72,-0.47,0.81,0.78),vec4<f32>(0.90,0.02,-0.21,0.08),vec4<f32>(-0.16,0.22,0.32,-0.13)) * f03)
            + vec4<f32>(3.38,1.20,0.84,1.41))/1.0+f02;

        var f13 =sin(
            (mat4x4<f32>(vec4<f32>(-0.41,-0.24,-0.71,-0.25),vec4<f32>(-0.24,-0.75,-0.09,0.02),vec4<f32>(-0.27,-0.42,0.02,0.03),vec4<f32>(-0.01,0.51,-0.12,-1.24)) * f00)
            + (mat4x4<f32>(vec4<f32>(0.64,0.31,-1.36,0.61),vec4<f32>(-0.34,0.11,0.14,0.79),vec4<f32>(0.22,-0.16,-0.29,-0.70),vec4<f32>(0.02,-0.37,0.49,0.39)) * f01)
            + (mat4x4<f32>(vec4<f32>(0.79,0.47,0.54,-0.47),vec4<f32>(-1.13,-0.35,-1.03,-0.22),vec4<f32>(-0.67,-0.26,0.10,0.21),vec4<f32>(-0.07,-0.73,-0.11,0.72)) * f02)
            + (mat4x4<f32>(vec4<f32>(0.43,-0.23,0.13,0.09),vec4<f32>(1.38,-0.63,1.57,-0.20),vec4<f32>(0.39,-0.14,0.42,0.13),vec4<f32>(-0.57,-0.08,-0.21,0.21)) * f03)
            + vec4<f32>(-0.34,-3.28,0.43,-0.52))/1.0+f03;

        f00=sin(
            (mat4x4<f32>(vec4<f32>(-0.72,0.23,-0.89,0.52),vec4<f32>(0.38,0.19,-0.16,-0.88),vec4<f32>(0.26,-0.37,0.09,0.63),vec4<f32>(0.29,-0.72,0.30,-0.95)) * f10)
            + (mat4x4<f32>(vec4<f32>(-0.22,-0.51,-0.42,-0.73),vec4<f32>(-0.32,0.00,-1.03,1.17),vec4<f32>(-0.20,-0.03,-0.13,-0.16),vec4<f32>(-0.41,0.09,0.36,-0.84)) * f11)
            + (mat4x4<f32>(vec4<f32>(-0.21,0.01,0.33,0.47),vec4<f32>(0.05,0.20,-0.44,-1.04),vec4<f32>(0.13,0.12,-0.13,0.31),vec4<f32>(0.01,-0.34,0.41,-0.34)) * f12)
            + (mat4x4<f32>(vec4<f32>(-0.13,-0.06,-0.39,-0.22),vec4<f32>(0.48,0.25,0.24,-0.97),vec4<f32>(-0.34,0.14,0.42,-0.00),vec4<f32>(-0.44,0.05,0.09,-0.95)) * f13)
            + vec4<f32>(0.48,0.87,-0.87,-2.06))/1.4+f10;

        f01=sin(
            (mat4x4<f32>(vec4<f32>(-0.27,0.29,-0.21,0.15),vec4<f32>(0.34,-0.23,0.85,-0.09),vec4<f32>(-1.15,-0.24,-0.05,-0.25),vec4<f32>(-0.12,-0.73,-0.17,-0.37)) * f10)
            + (mat4x4<f32>(vec4<f32>(-1.11,0.35,-0.93,-0.06),vec4<f32>(-0.79,-0.03,-0.46,-0.37),vec4<f32>(0.60,-0.37,-0.14,0.45),vec4<f32>(-0.03,-0.21,0.02,0.59)) * f11)
            + (mat4x4<f32>(vec4<f32>(-0.92,-0.17,-0.58,-0.18),vec4<f32>(0.58,0.60,0.83,-1.04),vec4<f32>(-0.80,-0.16,0.23,-0.11),vec4<f32>(0.08,0.16,0.76,0.61)) * f12)
            + (mat4x4<f32>(vec4<f32>(0.29,0.45,0.30,0.39),vec4<f32>(-0.91,0.66,-0.35,-0.35),vec4<f32>(0.21,0.16,-0.54,-0.63),vec4<f32>(1.10,-0.38,0.20,0.15)) * f13)
            + vec4<f32>(-1.72,-0.14,1.92,2.08))/1.4+f11;

        f02=sin(
            (mat4x4<f32>(vec4<f32>(1.00,0.66,1.30,-0.51),vec4<f32>(0.88,0.25,-0.67,0.03),vec4<f32>(-0.68,-0.08,-0.12,-0.14),vec4<f32>(0.46,1.15,0.38,-0.10)) * f10)
            + (mat4x4<f32>(vec4<f32>(0.51,-0.57,0.41,-0.09),vec4<f32>(0.68,-0.50,-0.04,-1.01),vec4<f32>(0.20,0.44,-0.60,0.46),vec4<f32>(-0.09,-0.37,-1.30,0.04)) * f11)
            + (mat4x4<f32>(vec4<f32>(0.14,0.29,-0.45,-0.06),vec4<f32>(-0.65,0.33,-0.37,-0.95),vec4<f32>(0.71,-0.07,1.00,-0.60),vec4<f32>(-1.68,-0.20,-0.00,-0.70)) * f12)
            + (mat4x4<f32>(vec4<f32>(-0.31,0.69,0.56,0.13),vec4<f32>(0.95,0.36,0.56,0.59),vec4<f32>(-0.63,0.52,-0.30,0.17),vec4<f32>(1.23,0.72,0.95,0.75)) * f13)
            + vec4<f32>(-0.90,-3.26,-0.44,-3.11))/1.4+f12;

        f03=sin(
            (mat4x4<f32>(vec4<f32>(0.51,-0.98,-0.28,0.16),vec4<f32>(-0.22,-0.17,-1.03,0.22),vec4<f32>(0.70,-0.15,0.12,0.43),vec4<f32>(0.78,0.67,-0.85,-0.25)) * f10)
            + (mat4x4<f32>(vec4<f32>(0.81,0.60,-0.89,0.61),vec4<f32>(-1.03,-0.33,0.60,-0.11),vec4<f32>(-0.06,0.01,-0.02,-0.44),vec4<f32>(0.73,0.69,1.02,0.62)) * f11)
            + (mat4x4<f32>(vec4<f32>(-0.10,0.52,0.80,-0.65),vec4<f32>(0.40,-0.75,0.47,1.56),vec4<f32>(0.03,0.05,0.08,0.31),vec4<f32>(-0.03,0.22,-1.63,0.07)) * f12)
            + (mat4x4<f32>(vec4<f32>(-0.18,-0.07,-1.22,0.48),vec4<f32>(-0.01,0.56,0.07,0.15),vec4<f32>(0.24,0.25,-0.09,-0.54),vec4<f32>(0.23,-0.08,0.20,0.36)) * f13)
            + vec4<f32>(-1.11,-4.28,1.02,-0.23))/1.4+f13;
  if (length(p) > 1.0) {
    return max(length(p), 0.0);
  }
  return dot(f00, vec4<f32>(0.09,0.12,-0.07,-0.03))
       + dot(f01, vec4<f32>(-0.04,0.07,-0.08,0.05))
       + dot(f02, vec4<f32>(-0.01,0.06,-0.02,0.07))
       + dot(f03, vec4<f32>(-0.05,0.07,0.03,0.04))
       - 0.15;
}

fn fieldBunny(p: vec3<f32>) -> FieldSample {
  let d = bunnyDistance(p);
  return sampleMake(d, abs(d) * config.march.z, 0.0, 3u);
}

fn tri0(x: f32) -> f32 {
  return abs(fract(x) - 0.5);
}

fn asteroidDistance(p0: vec3<f32>) -> f32 {
  let rotationEuler = config.asteroidRotationScale.xyz;
  let rotationScale = config.asteroidRotationScale.w;
  let positionOffset = config.asteroidPositionScale.xyz;
  let positionScale = config.asteroidPositionScale.w;
  let foldScale = config.asteroidFoldWeight.x;
  let weightScale = config.asteroidFoldWeight.y;
  let radiusScale = config.asteroidFoldWeight.z;
  let radiusFieldScale = config.asteroidFoldWeight.w;
  let fieldScale = config.asteroidField.x;
  let amplitude = config.asteroidField.y;
  let massOffset = config.asteroidField.z;
  let rangeBlend = config.asteroidField.w;
  let iterations = clamp(config.asteroidControl.x, 1u, 64u);

  var position = p0;
  var mass = length(position) * positionScale;
  let rotation = rmat(rotationEuler) * rotationScale;
  var field = 0.0;
  var radius = 0.0;
  var fold = vec3<f32>(0.0);
  var fmax = 0.0;
  var fmin = 999999999.0;

  for (var i = 0u; i < iterations; i = i + 1u) {
    let weight = f32(i + 1u) / f32(iterations);
    position = (position + positionOffset) * rotation;
    position = position * pow(1.0 + weight, weightScale);

    fold = fold + vec3<f32>(
      tri0(position.z),
      tri0(position.y),
      tri0(position.x)
    );
    fold = fold * rotation;

    radius =
      tri0(tri0(tri0(fold.x) + fold.y) + fold.z) * foldScale;
    radius = radius * radiusScale;
    radius = radius + field * (1.0 - weight) * radiusFieldScale;

    field = field + tri0(radius) * weight;
    field = field * fieldScale;
    fmin = min(field, fmin);
    fmax = max(field, fmax);
  }

  field = mix(fmin, fmax, rangeBlend) * 0.0000001;
  return (mass + field * amplitude) - massOffset;
}

fn fieldAsteroid(p: vec3<f32>) -> FieldSample {
  let d = asteroidDistance(p);
  return sampleMake(d, abs(d) * config.march.z, 0.0, 4u);
}

fn animatedSceneRotation() -> vec3<f32> {
  let tau = 6.283185307179586;
  let rawPhase = config.sceneRotationVelocity.xyz * config.time;
  let phase = rawPhase - tau * round(rawPhase / tau);
  return config.sceneRotation.xyz + phase;
}

fn sceneLocalPosition(p: vec3<f32>) -> vec3<f32> {
  let worldScale = max(config.sceneTranslationScale.w, 0.001);
  return sceneInverseRotate(
    (p - config.sceneTranslationScale.xyz) / worldScale,
    animatedSceneRotation()
  );
}

fn mapScene(p: vec3<f32>) -> FieldSample {
  let worldScale = max(config.sceneTranslationScale.w, 0.001);
  let localPosition = sceneLocalPosition(p);

  var localSample = fieldFractal(localPosition);
  switch config.sourceControl.z {
    case 0u: { localSample = fieldSphere(localPosition, 0.5, 5u); }
    case 1u: { localSample = fieldCube(localPosition, 0.5, 6u); }
    case 2u: { localSample = fieldBunny(localPosition); }
    case 3u: { localSample = fieldFractal(localPosition); }
    case 4u: { localSample = fieldFractalB(localPosition); }
    case 5u: { localSample = fieldAsteroid(localPosition); }
    default: { localSample = fieldFractal(localPosition); }
  }

  // One signed iso-offset for every implicit map, applied *after* evaluating
  // the base function and *before* the outer scene transform. Positive
  // threshold expands the zero set (d - threshold); negative contracts it.
  // This same FieldSample feeds rendering, encoding, collision, normals, and picking.
  let threshold = config.fractalBRotationB.w;
  let shiftedDistance = localSample.distance - threshold;
  let exactSdf = config.sourceControl.z <= 1u; // sphere and box only
  // Steps/bounds must refer to the *shifted* surface, not the base zero set.
  // Other maps are estimators or neural/procedural fields with no proven lower bound.
  // At threshold=0, preserve the original estimator's step and bound exactly.
  let shiftedStep = select(
    abs(shiftedDistance) * select(max(config.march.z, 0.0), 1.0, exactSdf),
    localSample.step,
    threshold == 0.0
  );
  let shiftedLowerBound = select(
    select(0.0, localSample.lowerBound, threshold == 0.0),
    abs(shiftedDistance),
    exactSdf
  );
  return FieldSample(
    shiftedDistance * worldScale,
    shiftedStep * worldScale,
    shiftedLowerBound * worldScale,
    localSample.material,
    localSample.flags
  );
}

const SPLAT_VOXEL_DIM: u32 = 128u;
const SPLAT_VOXEL_COUNT: u32 =
  SPLAT_VOXEL_DIM * SPLAT_VOXEL_DIM * SPLAT_VOXEL_DIM;

// Camera TSDF and the conventional source grid use the same source-grid
// resolution. They remain separate buffers because the TSDF is persistent and
// multi-view fused while the conventional grid is rebuilt on explicit encode.
const XYZ_VOXEL_DIM: u32 = 128u;
const XYZ_VOXEL_COUNT: u32 =
  XYZ_VOXEL_DIM * XYZ_VOXEL_DIM * XYZ_VOXEL_DIM;

const SOURCE_GRID_DISPATCH_GROUPS_X: u32 = 256u;
const SOURCE_GRID_DISPATCH_ROW_INVOCATIONS: u32 =
  SOURCE_GRID_DISPATCH_GROUPS_X * 256u;

fn sourceGridLinearDispatchIndex(id: vec3<u32>) -> u32 {
  return id.x + id.y * SOURCE_GRID_DISPATCH_ROW_INVOCATIONS;
}

fn orderedFloatDecode(key: u32) -> f32 {
  let bits = select(
    ~key,
    key ^ 0x80000000u,
    (key & 0x80000000u) != 0u
  );
  return bitcast<f32>(bits);
}

fn orderedFloatEncode(value: f32) -> u32 {
  let bits = bitcast<u32>(value);
  return select(
    ~bits,
    bits ^ 0x80000000u,
    value >= 0.0
  );
}

fn splatVoxelEnabled() -> bool {
  return atomicLoad(&splatVoxelSource[SPLAT_VOXEL_COUNT]) != 0u;
}

fn splatPageSupported(page: vec3<u32>) -> bool {
  return atomicLoad(
    &splatVoxelSource[
      SPLAT_VOXEL_COUNT + 1u +
      page.x + page.y * 16u + page.z * 256u
    ]
  ) != 0u;
}

fn splatVoxelIndex(coord: vec3<u32>) -> u32 {
  return coord.x +
    coord.y * SPLAT_VOXEL_DIM +
    coord.z * SPLAT_VOXEL_DIM * SPLAT_VOXEL_DIM;
}

fn xyzVoxelIndex(coord: vec3<u32>) -> u32 {
  return coord.x +
    coord.y * XYZ_VOXEL_DIM +
    coord.z * XYZ_VOXEL_DIM * XYZ_VOXEL_DIM;
}

fn splatVoxelRead(coord: vec3<u32>) -> f32 {
  return orderedFloatDecode(
    atomicLoad(&splatVoxelSource[splatVoxelIndex(coord)])
  );
}

struct SplatVoxelSample {
  distance: f32,
  support: f32,
};

fn splatPageForPosition(p: vec3<f32>) -> vec3<u32> {
  let normalized = clamp(
    p + vec3<f32>(0.5),
    vec3<f32>(0.0),
    vec3<f32>(0.999999)
  );
  return min(
    vec3<u32>(floor(normalized * 16.0)),
    vec3<u32>(15u)
  );
}

fn splatVoxelSample(p: vec3<f32>) -> SplatVoxelSample {
  if (any(p < vec3<f32>(-0.5)) || any(p > vec3<f32>(0.5))) {
    return SplatVoxelSample(1e6, 0.0);
  }

  // The shared support mask is authoritative for both Gaussian and analytic
  // source data. Unsupported cells may contain sentinel or stale values and
  // must never influence source interpolation.
  if (!splatPageSupported(splatPageForPosition(p))) {
    return SplatVoxelSample(1e6, 0.0);
  }

  let maxIndex = f32(SPLAT_VOXEL_DIM - 1u);
  let q = clamp(
    (p + vec3<f32>(0.5)) * maxIndex,
    vec3<f32>(0.0),
    vec3<f32>(maxIndex)
  );
  let baseF = min(floor(q), vec3<f32>(maxIndex - 1.0));
  let base = vec3<u32>(baseF);
  let f = q - baseF;
  let x1 = min(base.x + 1u, SPLAT_VOXEL_DIM - 1u);
  let y1 = min(base.y + 1u, SPLAT_VOXEL_DIM - 1u);
  let z1 = min(base.z + 1u, SPLAT_VOXEL_DIM - 1u);
  let a = splatVoxelRead(base);
  let b = splatVoxelRead(vec3<u32>(x1, base.y, base.z));
  let c = splatVoxelRead(vec3<u32>(base.x, y1, base.z));
  let d = splatVoxelRead(vec3<u32>(x1, y1, base.z));
  let e = splatVoxelRead(vec3<u32>(base.x, base.y, z1));
  let g = splatVoxelRead(vec3<u32>(x1, base.y, z1));
  let h = splatVoxelRead(vec3<u32>(base.x, y1, z1));
  let i = splatVoxelRead(vec3<u32>(x1, y1, z1));

  let wx0 = 1.0 - f.x;
  let wy0 = 1.0 - f.y;
  let wz0 = 1.0 - f.z;
  let weights = array<f32, 8>(
    wx0 * wy0 * wz0,
    f.x * wy0 * wz0,
    wx0 * f.y * wz0,
    f.x * f.y * wz0,
    wx0 * wy0 * f.z,
    f.x * wy0 * f.z,
    wx0 * f.y * f.z,
    f.x * f.y * f.z
  );
  let values = array<f32, 8>(a, b, c, d, e, g, h, i);

  var support = 0.0;
  var weightedDistance = 0.0;
  for (var corner = 0u; corner < 8u; corner = corner + 1u) {
    if (abs(values[corner]) < 5e5) {
      support = support + weights[corner];
      weightedDistance =
        weightedDistance + values[corner] * weights[corner];
    }
  }

  if (support <= 1e-6) {
    return SplatVoxelSample(1e6, 0.0);
  }
  return SplatVoxelSample(
    weightedDistance / support,
    clamp(support, 0.0, 1.0)
  );
}

fn conventionalVoxelSourceSample(p: vec3<f32>) -> FieldSample {
  if (!splatVoxelEnabled()) {
    return sampleMake(1e6, 1e6, 1e6, 0u);
  }
  let source = splatVoxelSample(p);
  if (source.support <= 1e-6) {
    return sampleMake(1e6, 1e6, 1e6, 0u);
  }

  // Dense source grids are already signed-distance-like. Keep lowerBound zero
  // so adaptive allocation stays conservative across interpolated source data.
  return sampleMake(
    source.distance,
    abs(source.distance),
    0.0,
    2u
  );
}

// Analytic/procedural fields own the conventional high-resolution source
// lattice. Gaussian geometry is reconstructed exclusively through the
// independent TSDF source, so this lattice no longer contains Gaussian
// covariance/optical-volume data.
@compute @workgroup_size(256)
fn sourceGridFieldMain(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  let index = sourceGridLinearDispatchIndex(id);
  if (index >= SPLAT_VOXEL_COUNT) { return; }

  let dim = SPLAT_VOXEL_DIM;
  let q = vec3<u32>(
    index % dim,
    (index / dim) % dim,
    index / (dim * dim)
  );
  let p =
    vec3<f32>(-0.5) +
    vec3<f32>(q) / f32(dim - 1u);

  let analytic = mapScene(p);
  let current = orderedFloatDecode(
    atomicLoad(&splatVoxelSource[index])
  );
  let cell = 1.0 / f32(dim - 1u);
  let localMargin = 1.75 * sqrt(3.0) * cell;
  let sourceBand = 8.0 * sqrt(3.0) * cell;
  let analyticRelevant =
    analytic.distance < 0.0 ||
    analytic.lowerBound <= sourceBand;

  var merged = current;
  if (analyticRelevant) {
    if (abs(current) < 5e5) {
      let analyticSurfaceProximity = max(
        abs(analytic.distance),
        analytic.lowerBound
      );
      if (
        analyticSurfaceProximity <=
          abs(current) + localMargin
      ) {
        merged = min(current, analytic.distance);
      }
    } else {
      merged = analytic.distance;
    }
  }

  atomicStore(
    &splatVoxelSource[index],
    orderedFloatEncode(merged)
  );

  let relevant = analyticRelevant;
  if (relevant) {
    let page = min(
      q * 16u / max(dim - 1u, 1u),
      vec3<u32>(15u)
    );
    let pageIndex =
      page.x + 16u * (page.y + 16u * page.z);
    atomicStore(
      &splatVoxelSource[
        SPLAT_VOXEL_COUNT + 1u + pageIndex
      ],
      1u
    );
  }

  if (index == 0u) {
    atomicStore(
      &splatVoxelSource[SPLAT_VOXEL_COUNT],
      1u
    );
  }
}

fn pixelFootprint(distance: f32) -> f32 {
  let height = max(f32(config.resolution.y), 1.0);
  return 2.0 * max(distance, 0.0) * tan(config.fovY * 0.5) / height;
}

fn hitEpsilon(distance: f32) -> f32 {
  return max(config.march.x, pixelFootprint(distance) * max(config.field.y, 0.0));
}

fn normalEpsilon(distance: f32) -> f32 {
  let base = max(config.march.y, 1e-10);
  let footprint = pixelFootprint(distance) * max(config.field.z, 0.0);

  // Smoothly join near-field precision to footprint-driven filtering. Unlike
  // max(base, footprint), this has no first-derivative kink at the crossover.
  return sqrt(base * base + footprint * footprint);
}

fn fieldNormalWithEpsilon(p: vec3<f32>, epsilon: f32) -> vec3<f32> {
  let e = max(epsilon, 1e-10);
  let ex = vec2<f32>(e, -e);
  let n =
      ex.xyy * mapScene(p + ex.xyy).distance +
      ex.yyx * mapScene(p + ex.yyx).distance +
      ex.yxy * mapScene(p + ex.yxy).distance +
      ex.xxx * mapScene(p + ex.xxx).distance;
  return normalize(n);
}

fn fieldNormal(p: vec3<f32>, distance: f32) -> vec3<f32> {
  let base = max(config.march.y, 1e-10);
  let targetScale = max(normalEpsilon(distance), base);

  // Continuous normal LOD. Evaluate the two neighboring powers-of-two sample
  // radii and blend in log space. At every scale boundary the previous upper
  // sample becomes the next lower sample, so the normal is continuous.
  let level = max(log2(targetScale / base), 0.0);
  let levelFloor = floor(level);
  let lowerEpsilon = base * exp2(levelFloor);
  let upperEpsilon = lowerEpsilon * 2.0;

  let lowerNormal = fieldNormalWithEpsilon(p, lowerEpsilon);
  var upperNormal = fieldNormalWithEpsilon(p, upperEpsilon);

  // Finite differences of the high-frequency estimator can occasionally choose
  // opposite hemispheres at adjacent radii. Align before interpolation so the
  // blend cannot collapse through zero or visibly flip.
  if (dot(lowerNormal, upperNormal) < 0.0) {
    upperNormal = -upperNormal;
  }

  let blend = smoothstep(0.0, 1.0, fract(level));
  return normalize(mix(lowerNormal, upperNormal, blend));
}

fn voxelNormal(p: vec3<f32>) -> vec3<f32> {
  let baseSpacing =
    voxelConfig.originPageSize.w /
    f32(max(voxelConfig.shape.y - 1u, 1u));
  var spacing = baseSpacing;
  let pageCoord = voxelPageCoord(p);
  if (voxelCoordInside(pageCoord)) {
    spacing = voxelCellSpacingAt(p, pageCoord);
  }
  let e = max(spacing * 0.5, 1e-7);
  let ex = vec3<f32>(e, 0.0, 0.0);
  let ey = vec3<f32>(0.0, e, 0.0);
  let ez = vec3<f32>(0.0, 0.0, e);
  let g = vec3<f32>(
    voxelSampleWorld(p + ex) - voxelSampleWorld(p - ex),
    voxelSampleWorld(p + ey) - voxelSampleWorld(p - ey),
    voxelSampleWorld(p + ez) - voxelSampleWorld(p - ez)
  );
  let m = length(g);
  return select(
    vec3<f32>(0.0, 1.0, 0.0),
    g / max(m, 1e-8),
    m > 1e-8
  );
}

fn faceNormalToRay(normal: vec3<f32>, ray: vec3<f32>) -> vec3<f32> {
  return select(normal, -normal, dot(normal, ray) > 0.0);
}

// The encoding volume is a fixed world-space AABB, regardless of scene transform.
// This boolean is used only by primary analytic ray tracing, not physics.
fn sdfInsideRenderVolume(position: vec3<f32>) -> bool {
  let lower = voxelConfig.originPageSize.xyz;
  let upper = lower +
    vec3<f32>(f32(voxelConfig.shape.x) * voxelConfig.originPageSize.w);
  return all(position >= lower) && all(position <= upper);
}

fn sdfRayRenderWindow(origin: vec3<f32>, direction: vec3<f32>) -> vec2<f32> {
  let lower = voxelConfig.originPageSize.xyz;
  let upper = lower +
    vec3<f32>(f32(voxelConfig.shape.x) * voxelConfig.originPageSize.w);
  var enter = 0.0;
  var leave = config.farPlane;
  for (var axis = 0u; axis < 3u; axis = axis + 1u) {
    let d = direction[axis];
    if (abs(d) < 1e-8) {
      if (origin[axis] < lower[axis] || origin[axis] > upper[axis]) {
        return vec2<f32>(1.0, 0.0);
      }
    } else {
      let a = (lower[axis] - origin[axis]) / d;
      let b = (upper[axis] - origin[axis]) / d;
      enter = max(enter, min(a, b));
      leave = min(leave, max(a, b));
    }
  }
  return vec2<f32>(enter, leave);
}

fn traceRay(origin: vec3<f32>, direction: vec3<f32>) -> TraceHit {
  var t = 0.0;
  var rayLimit = config.farPlane;
  if (config.voxelFieldColor.w >= 0.5) {
    let interval = sdfRayRenderWindow(origin, direction);
    if (interval.x > interval.y || interval.y < 0.0) {
      return TraceHit(0u, 0u, 0u, 0u, config.farPlane,
        1e6, origin + direction * config.farPlane);
    }
    t = max(interval.x, 0.0);
    rayLimit = min(rayLimit, interval.y);
  }
  var lastDistance = 0.0;
  var stepsTaken = 0u;
  var previousT = t;
  var previousDistance = 1e6;

  for (var i = 0u; i < config.maxSteps; i = i + 1u) {
    if (t > rayLimit || t >= config.farPlane) {
      break;
    }

    let p = origin + direction * t;
    let sample = mapScene(p);
    lastDistance = sample.distance;
    stepsTaken = i + 1u;

    // The signed field denotes an *occupied solid* for d < 0, not a hollow
    // two-sided skin. An abs(d) hit test incorrectly ignores an entire
    // negative interior until the ray leaves it again, producing cavities.
    let epsilon = hitEpsilon(t);
    if (sample.distance <= epsilon &&
        (config.voxelFieldColor.w < 0.5 || sdfInsideRenderVolume(p))) {
      var hitT = t;
      var hitSample = sample;
      // When a coarse estimator step crosses directly from positive to
      // negative, refine the entry boundary before shading. This retains
      // visible surface detail without allowing the ray to traverse solids.
      if (i > 0u && previousDistance > epsilon && sample.distance < 0.0) {
        var lo = previousT;
        var hi = t;
        for (var j = 0u; j < 8u; j = j + 1u) {
          let mid = 0.5 * (lo + hi);
          let d = mapScene(origin + direction * mid).distance;
          if (d > 0.0) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        hitT = hi;
        hitSample = mapScene(origin + direction * hitT);
      }
      return TraceHit(1u, stepsTaken, hitSample.material, 0u,
        hitT, hitSample.distance, origin + direction * hitT);
    }

    previousT = t;
    previousDistance = sample.distance;
    let step = clamp(sample.step, epsilon * 0.5, config.march.w);
    t = t + step;
  }

  return TraceHit(
    0u, stepsTaken, 0u, 0u, t, lastDistance,
    origin + direction * t
  );
}


const VOXEL_PAGE_OVERFLOW: u32 = 0xffffffffu;

fn voxelPageIndex(coord: vec3<u32>) -> u32 {
  let n = voxelConfig.shape.x;
  return coord.x + coord.y * n + coord.z * n * n;
}

fn voxelCoordInside(coord: vec3<i32>) -> bool {
  let n = i32(voxelConfig.shape.x);
  return all(coord >= vec3<i32>(0)) && all(coord < vec3<i32>(n));
}

fn voxelPageCoord(position: vec3<f32>) -> vec3<i32> {
  let local = (position - voxelConfig.originPageSize.xyz) / voxelConfig.originPageSize.w;
  return vec3<i32>(floor(local));
}

fn voxelPageEntry(coord: vec3<i32>) -> u32 {
  if (!voxelCoordInside(coord)) {
    return 0u;
  }
  return atomicLoad(&voxelPages[voxelPageIndex(vec3<u32>(coord))]);
}

fn voxelBrickOffset(brick: u32, local: vec3<u32>) -> u32 {
  let b = voxelConfig.shape.y;
  return brick * b * b * b + local.x + local.y * b + local.z * b * b;
}

fn voxelSampleBrick(brick: u32, pageCoord: vec3<i32>, position: vec3<f32>) -> f32 {
  let b = voxelConfig.shape.y;
  let pageSize = voxelConfig.originPageSize.w;
  let pageMin = voxelConfig.originPageSize.xyz + vec3<f32>(pageCoord) * pageSize;
  let sampleMax = f32(b - 1u);
  let local = clamp((position - pageMin) / pageSize * sampleMax, vec3<f32>(0.0), vec3<f32>(sampleMax));

  let baseFloat = min(floor(local), vec3<f32>(f32(b - 2u)));
  let base = vec3<u32>(baseFloat);
  let f = local - baseFloat;

  let p000 = voxelDistances[voxelBrickOffset(brick, base)];
  let p100 = voxelDistances[voxelBrickOffset(brick, base + vec3<u32>(1u, 0u, 0u))];
  let p010 = voxelDistances[voxelBrickOffset(brick, base + vec3<u32>(0u, 1u, 0u))];
  let p110 = voxelDistances[voxelBrickOffset(brick, base + vec3<u32>(1u, 1u, 0u))];
  let p001 = voxelDistances[voxelBrickOffset(brick, base + vec3<u32>(0u, 0u, 1u))];
  let p101 = voxelDistances[voxelBrickOffset(brick, base + vec3<u32>(1u, 0u, 1u))];
  let p011 = voxelDistances[voxelBrickOffset(brick, base + vec3<u32>(0u, 1u, 1u))];
  let p111 = voxelDistances[voxelBrickOffset(brick, base + vec3<u32>(1u, 1u, 1u))];

  let z0 = mix(mix(p000, p100, f.x), mix(p010, p110, f.x), f.y);
  let z1 = mix(mix(p001, p101, f.x), mix(p011, p111, f.x), f.y);
  return mix(z0, z1, f.z);
}

// Selective child-brick refinement. Each parent page has eight half-width
// child regions, but only children actually allocated in the compact fine pool
// have non-zero entries in voxelRefinedChildren.
fn voxelChildIdForPosition(
  pageCoord: vec3<i32>,
  position: vec3<f32>
) -> u32 {
  let pageSize = voxelConfig.originPageSize.w;
  let pageMin =
    voxelConfig.originPageSize.xyz + vec3<f32>(pageCoord) * pageSize;
  let local = clamp(
    (position - pageMin) / pageSize,
    vec3<f32>(0.0), vec3<f32>(0.999999)
  );
  let child = vec3<u32>(floor(local * 2.0));
  return child.x + child.y * 2u + child.z * 4u;
}

fn voxelChildTableIndex(pageCoord: vec3<i32>, childId: u32) -> u32 {
  return voxelPageIndex(vec3<u32>(pageCoord)) * 8u + childId;
}

fn voxelLevel1Node(pageCoord: vec3<i32>) -> vec2<u32> {
  if (!voxelCoordInside(pageCoord)) { return vec2<u32>(0u); }
  return voxelRefinedNodes[voxelPageIndex(vec3<u32>(pageCoord))];
}

fn voxelRefinedChildMask(pageCoord: vec3<i32>) -> u32 {
  return voxelLevel1Node(pageCoord).x;
}

fn voxelRefinedChildEntry(pageCoord: vec3<i32>, childId: u32) -> u32 {
  let node = voxelLevel1Node(pageCoord);
  let bit = 1u << childId;
  if ((node.x & bit) == 0u || node.y == 0u) { return 0u; }
  let lowerMask = node.x & (bit - 1u);
  return node.y + countOneBits(lowerMask);
}

fn voxelLevel2Node(parentSlot: u32) -> vec2<u32> {
  let n = voxelConfig.shape.x;
  let pageCount = n * n * n;
  return voxelRefinedNodes[pageCount + parentSlot];
}

fn voxelNodeChildEntry(node: vec2<u32>, childId: u32) -> u32 {
  let bit = 1u << childId;
  if ((node.x & bit) == 0u || node.y == 0u) { return 0u; }
  return node.y + countOneBits(node.x & (bit - 1u));
}

fn voxelGrandchildEntry(parentSlot: u32, grandchildId: u32) -> u32 {
  return voxelNodeChildEntry(voxelLevel2Node(parentSlot), grandchildId);
}

fn voxelDeepNode(slot: u32) -> vec2<u32> {
  let n = voxelConfig.shape.x;
  let pageCount = n * n * n;
  return voxelRefinedNodes[
    pageCount + VOXEL_L1_SLOT_CAPACITY + slot
  ];
}

fn voxelDeepChildEntry(parentSlot: u32, childId: u32) -> u32 {
  return voxelNodeChildEntry(voxelDeepNode(parentSlot), childId);
}

fn voxelDeepLevelBase(depth: u32) -> u32 {
  return (depth - 2u) * VOXEL_DEEP_LEVEL_CAPACITY;
}

fn voxelPageCoordFromIndex(pageIndex: u32) -> vec3<i32> {
  let n = voxelConfig.shape.x;
  return vec3<i32>(
    i32(pageIndex % n),
    i32((pageIndex / n) % n),
    i32(pageIndex / (n * n))
  );
}

fn voxelPathCoord(pathBits: u32, depth: u32) -> vec3<u32> {
  var coord = vec3<u32>(0u);
  for (var level = 0u; level < VOXEL_MAX_REFINEMENT_DEPTH; level = level + 1u) {
    if (level >= depth) { break; }
    let childId = (pathBits >> (level * 3u)) & 7u;
    coord = coord * 2u + vec3<u32>(
      childId & 1u,
      (childId >> 1u) & 1u,
      (childId >> 2u) & 1u
    );
  }
  return coord;
}

fn voxelDeepBrickSize(depth: u32) -> f32 {
  return voxelConfig.originPageSize.w / f32(1u << depth);
}

fn voxelDeepBrickMin(descriptor: vec4<u32>) -> vec3<f32> {
  let pageCoord = voxelPageCoordFromIndex(descriptor.x);
  let pageMin =
    voxelConfig.originPageSize.xyz +
    vec3<f32>(pageCoord) * voxelConfig.originPageSize.w;
  let brickSize = voxelDeepBrickSize(descriptor.z);
  return pageMin + vec3<f32>(
    voxelPathCoord(descriptor.y, descriptor.z)
  ) * brickSize;
}

fn voxelL1Descriptor(parentSlot: u32) -> vec4<u32> {
  let encodedChild = voxelRefinedWorklist[parentSlot];
  if (encodedChild == 0u) { return vec4<u32>(0u); }
  let childIndex = encodedChild - 1u;
  return vec4<u32>(
    childIndex / 8u,
    childIndex & 7u,
    1u,
    1u
  );
}

fn voxelDeepParentDescriptor(
  parentSlot: u32,
  parentDepth: u32,
  sourceBase: u32
) -> vec4<u32> {
  if (parentDepth == 1u) {
    return voxelL1Descriptor(parentSlot);
  }
  return voxelDeepDescriptors[sourceBase + parentSlot];
}

fn voxelChildDescriptor(
  parent: vec4<u32>,
  childId: u32
) -> vec4<u32> {
  let depth = parent.z + 1u;
  return vec4<u32>(
    parent.x,
    parent.y | (childId << (parent.z * 3u)),
    depth,
    1u
  );
}

fn voxelChildIsRefined(pageCoord: vec3<i32>, childId: u32) -> bool {
  return (voxelRefinedChildMask(pageCoord) & (1u << childId)) != 0u;
}

fn voxelSampleFine(
  slot: u32,
  coord: vec3<i32>,
  position: vec3<f32>
) -> f32 {
  let b = voxelConfig.shape.y;
  let size = voxelConfig.originPageSize.w;
  let pageMin = voxelConfig.originPageSize.xyz + vec3<f32>(coord) * size;
  let pageP = clamp(
    (position - pageMin) / size,
    vec3<f32>(0.0),
    vec3<f32>(0.999999)
  );
  let child = vec3<u32>(floor(pageP * 2.0));
  let maxIndex = f32(b - 1u);
  let local = clamp(
    (pageP * 2.0 - vec3<f32>(child)) * maxIndex,
    vec3<f32>(0.0),
    vec3<f32>(maxIndex)
  );
  let cornerFloat = min(floor(local), vec3<f32>(f32(b - 2u)));
  let corner = vec3<u32>(cornerFloat);
  let fraction = local - cornerFloat;
  let offset = slot * b * b * b;
  let row = b;
  let plane = b * b;
  let idx = offset + corner.x + corner.y * row + corner.z * plane;
  let a = voxelFineDistances[idx];
  let b0 = voxelFineDistances[idx + 1u];
  let c = voxelFineDistances[idx + row];
  let d = voxelFineDistances[idx + row + 1u];
  let e = voxelFineDistances[idx + plane];
  let f = voxelFineDistances[idx + plane + 1u];
  let g = voxelFineDistances[idx + plane + row];
  let h = voxelFineDistances[idx + plane + row + 1u];
  let lo = mix(mix(a, b0, fraction.x), mix(c, d, fraction.x), fraction.y);
  let hi = mix(mix(e, f, fraction.x), mix(g, h, fraction.x), fraction.y);
  return mix(lo, hi, fraction.z);
}

fn voxelSampleGrandchild(
  slot: u32,
  coord: vec3<i32>,
  position: vec3<f32>
) -> f32 {
  let b = voxelConfig.shape.y;
  let size = voxelConfig.originPageSize.w;
  let pageMin = voxelConfig.originPageSize.xyz + vec3<f32>(coord) * size;
  let pageP = clamp(
    (position - pageMin) / size,
    vec3<f32>(0.0),
    vec3<f32>(0.999999)
  );
  let child = vec3<u32>(floor(pageP * 2.0));
  let childLocal = clamp(
    pageP * 2.0 - vec3<f32>(child),
    vec3<f32>(0.0),
    vec3<f32>(0.999999)
  );
  let grandchild = vec3<u32>(floor(childLocal * 2.0));
  let maxIndex = f32(b - 1u);
  let local = clamp(
    (childLocal * 2.0 - vec3<f32>(grandchild)) * maxIndex,
    vec3<f32>(0.0),
    vec3<f32>(maxIndex)
  );
  let cornerFloat = min(floor(local), vec3<f32>(f32(b - 2u)));
  let corner = vec3<u32>(cornerFloat);
  let fraction = local - cornerFloat;
  let offset = slot * b * b * b;
  let row = b;
  let plane = b * b;
  let idx = offset + corner.x + corner.y * row + corner.z * plane;
  let a = voxelGrandchildDistances[idx];
  let b0 = voxelGrandchildDistances[idx + 1u];
  let c = voxelGrandchildDistances[idx + row];
  let d = voxelGrandchildDistances[idx + row + 1u];
  let e = voxelGrandchildDistances[idx + plane];
  let f = voxelGrandchildDistances[idx + plane + 1u];
  let g = voxelGrandchildDistances[idx + plane + row];
  let h = voxelGrandchildDistances[idx + plane + row + 1u];
  let lo = mix(mix(a, b0, fraction.x), mix(c, d, fraction.x), fraction.y);
  let hi = mix(mix(e, f, fraction.x), mix(g, h, fraction.x), fraction.y);
  return mix(lo, hi, fraction.z);
}

fn voxelSampleDeepLocal(
  slot: u32,
  localUnit: vec3<f32>
) -> f32 {
  let b = voxelConfig.shape.y;
  let maxIndex = f32(b - 1u);
  let local = clamp(
    localUnit * maxIndex,
    vec3<f32>(0.0),
    vec3<f32>(maxIndex)
  );
  let cornerFloat = min(
    floor(local),
    vec3<f32>(f32(b - 2u))
  );
  let corner = vec3<u32>(cornerFloat);
  let fraction = local - cornerFloat;
  let offset = slot * b * b * b;
  let row = b;
  let plane = b * b;
  let idx = offset + corner.x + corner.y * row + corner.z * plane;
  let a = voxelGrandchildDistances[idx];
  let b0 = voxelGrandchildDistances[idx + 1u];
  let c = voxelGrandchildDistances[idx + row];
  let d = voxelGrandchildDistances[idx + row + 1u];
  let e = voxelGrandchildDistances[idx + plane];
  let f = voxelGrandchildDistances[idx + plane + 1u];
  let g = voxelGrandchildDistances[idx + plane + row];
  let h = voxelGrandchildDistances[idx + plane + row + 1u];
  let lo = mix(mix(a, b0, fraction.x), mix(c, d, fraction.x), fraction.y);
  let hi = mix(mix(e, f, fraction.x), mix(g, h, fraction.x), fraction.y);
  return mix(lo, hi, fraction.z);
}

fn voxelSampleDeepWorld(
  slot: u32,
  descriptor: vec4<u32>,
  position: vec3<f32>
) -> f32 {
  let brickMin = voxelDeepBrickMin(descriptor);
  let brickSize = voxelDeepBrickSize(descriptor.z);
  let local = clamp(
    (position - brickMin) / brickSize,
    vec3<f32>(0.0),
    vec3<f32>(0.999999)
  );
  return voxelSampleDeepLocal(slot, local);
}
fn voxelCellSpacingAt(position: vec3<f32>, pageCoord: vec3<i32>) -> f32 {
  var spacing = voxelConfig.originPageSize.w /
    f32(max(voxelConfig.shape.y - 1u, 1u));
  if ((voxelConfig.shape.w & 64u) == 0u ||
      !voxelCoordInside(pageCoord)) {
    return spacing;
  }

  let childId = voxelChildIdForPosition(pageCoord, position);
  let childEntry = voxelRefinedChildEntry(pageCoord, childId);
  if (childEntry == 0u) { return spacing; }
  spacing = spacing * 0.5;

  let maxDepth = min(
    VOXEL_MAX_REFINEMENT_DEPTH,
    max(1u, u32(round(voxelConfig.refinement.w)))
  );
  if (maxDepth <= 1u) { return spacing; }

  let pageSize = voxelConfig.originPageSize.w;
  let pageMin =
    voxelConfig.originPageSize.xyz +
    vec3<f32>(pageCoord) * pageSize;
  let pageP = clamp(
    (position - pageMin) / pageSize,
    vec3<f32>(0.0), vec3<f32>(0.999999)
  );
  let child = vec3<u32>(floor(pageP * 2.0));
  var parentLocal = clamp(
    pageP * 2.0 - vec3<f32>(child),
    vec3<f32>(0.0), vec3<f32>(0.999999)
  );
  var parentDeepSlot = 0u;

  for (
    var depth = 2u;
    depth <= VOXEL_MAX_REFINEMENT_DEPTH;
    depth = depth + 1u
  ) {
    if (depth > maxDepth) { break; }
    let subCoord = vec3<u32>(floor(parentLocal * 2.0));
    let subId =
      subCoord.x + subCoord.y * 2u + subCoord.z * 4u;
    let node = select(
      voxelDeepNode(parentDeepSlot),
      voxelLevel2Node(childEntry - 1u),
      depth == 2u
    );
    let deepEntry = voxelNodeChildEntry(node, subId);
    if (deepEntry == 0u) { break; }

    spacing = spacing * 0.5;
    parentDeepSlot = deepEntry - 1u;
    parentLocal = clamp(
      parentLocal * 2.0 - vec3<f32>(subCoord),
      vec3<f32>(0.0), vec3<f32>(0.999999)
    );
  }
  return spacing;
}

fn voxelFallbackFaceDistance(
  local: vec3<f32>,
  coord: vec3<u32>,
  cellId: u32,
  residentMask: u32,
  cellSize: f32
) -> f32 {
  var distance = 1e30;

  if (coord.x == 0u) {
    distance = min(distance, local.x * cellSize);
  } else if ((residentMask & (1u << (cellId - 1u))) == 0u) {
    distance = min(distance, local.x * cellSize);
  }
  if (coord.x == 1u) {
    distance = min(distance, (1.0 - local.x) * cellSize);
  } else if ((residentMask & (1u << (cellId + 1u))) == 0u) {
    distance = min(distance, (1.0 - local.x) * cellSize);
  }

  if (coord.y == 0u) {
    distance = min(distance, local.y * cellSize);
  } else if ((residentMask & (1u << (cellId - 2u))) == 0u) {
    distance = min(distance, local.y * cellSize);
  }
  if (coord.y == 1u) {
    distance = min(distance, (1.0 - local.y) * cellSize);
  } else if ((residentMask & (1u << (cellId + 2u))) == 0u) {
    distance = min(distance, (1.0 - local.y) * cellSize);
  }

  if (coord.z == 0u) {
    distance = min(distance, local.z * cellSize);
  } else if ((residentMask & (1u << (cellId - 4u))) == 0u) {
    distance = min(distance, local.z * cellSize);
  }
  if (coord.z == 1u) {
    distance = min(distance, (1.0 - local.z) * cellSize);
  } else if ((residentMask & (1u << (cellId + 4u))) == 0u) {
    distance = min(distance, (1.0 - local.z) * cellSize);
  }

  return distance;
}

fn voxelL1NeighborResident(
  pageCoord: vec3<i32>,
  childCoord: vec3<u32>,
  axis: u32,
  direction: i32
) -> bool {
  var neighborPage = pageCoord;
  var neighborChild = vec3<i32>(childCoord);

  if (axis == 0u) {
    if (direction < 0) {
      if (neighborChild.x > 0) {
        neighborChild.x = neighborChild.x - 1;
      } else {
        neighborPage.x = neighborPage.x - 1;
        neighborChild.x = 1;
      }
    } else {
      if (neighborChild.x < 1) {
        neighborChild.x = neighborChild.x + 1;
      } else {
        neighborPage.x = neighborPage.x + 1;
        neighborChild.x = 0;
      }
    }
  } else if (axis == 1u) {
    if (direction < 0) {
      if (neighborChild.y > 0) {
        neighborChild.y = neighborChild.y - 1;
      } else {
        neighborPage.y = neighborPage.y - 1;
        neighborChild.y = 1;
      }
    } else {
      if (neighborChild.y < 1) {
        neighborChild.y = neighborChild.y + 1;
      } else {
        neighborPage.y = neighborPage.y + 1;
        neighborChild.y = 0;
      }
    }
  } else {
    if (direction < 0) {
      if (neighborChild.z > 0) {
        neighborChild.z = neighborChild.z - 1;
      } else {
        neighborPage.z = neighborPage.z - 1;
        neighborChild.z = 1;
      }
    } else {
      if (neighborChild.z < 1) {
        neighborChild.z = neighborChild.z + 1;
      } else {
        neighborPage.z = neighborPage.z + 1;
        neighborChild.z = 0;
      }
    }
  }

  if (!voxelCoordInside(neighborPage)) { return false; }
  let c = vec3<u32>(neighborChild);
  let id = c.x + c.y * 2u + c.z * 4u;
  return
    (voxelRefinedChildMask(neighborPage) & (1u << id)) != 0u;
}

fn voxelL1FallbackFaceDistance(
  local: vec3<f32>,
  childCoord: vec3<u32>,
  pageCoord: vec3<i32>,
  cellSize: f32
) -> f32 {
  var distance = 1e30;
  if (!voxelL1NeighborResident(pageCoord, childCoord, 0u, -1)) {
    distance = min(distance, local.x * cellSize);
  }
  if (!voxelL1NeighborResident(pageCoord, childCoord, 0u, 1)) {
    distance = min(distance, (1.0 - local.x) * cellSize);
  }
  if (!voxelL1NeighborResident(pageCoord, childCoord, 1u, -1)) {
    distance = min(distance, local.y * cellSize);
  }
  if (!voxelL1NeighborResident(pageCoord, childCoord, 1u, 1)) {
    distance = min(distance, (1.0 - local.y) * cellSize);
  }
  if (!voxelL1NeighborResident(pageCoord, childCoord, 2u, -1)) {
    distance = min(distance, local.z * cellSize);
  }
  if (!voxelL1NeighborResident(pageCoord, childCoord, 2u, 1)) {
    distance = min(distance, (1.0 - local.z) * cellSize);
  }
  return distance;
}

fn voxelL2NeighborResident(
  pageCoord: vec3<i32>,
  parentChild: vec3<u32>,
  subCoord: vec3<u32>,
  axis: u32,
  direction: i32
) -> bool {
  var parentGlobal =
    pageCoord * 2 + vec3<i32>(parentChild);
  var neighborSub = vec3<i32>(subCoord);

  if (axis == 0u) {
    if (direction < 0) {
      if (neighborSub.x > 0) {
        neighborSub.x = neighborSub.x - 1;
      } else {
        parentGlobal.x = parentGlobal.x - 1;
        neighborSub.x = 1;
      }
    } else {
      if (neighborSub.x < 1) {
        neighborSub.x = neighborSub.x + 1;
      } else {
        parentGlobal.x = parentGlobal.x + 1;
        neighborSub.x = 0;
      }
    }
  } else if (axis == 1u) {
    if (direction < 0) {
      if (neighborSub.y > 0) {
        neighborSub.y = neighborSub.y - 1;
      } else {
        parentGlobal.y = parentGlobal.y - 1;
        neighborSub.y = 1;
      }
    } else {
      if (neighborSub.y < 1) {
        neighborSub.y = neighborSub.y + 1;
      } else {
        parentGlobal.y = parentGlobal.y + 1;
        neighborSub.y = 0;
      }
    }
  } else {
    if (direction < 0) {
      if (neighborSub.z > 0) {
        neighborSub.z = neighborSub.z - 1;
      } else {
        parentGlobal.z = parentGlobal.z - 1;
        neighborSub.z = 1;
      }
    } else {
      if (neighborSub.z < 1) {
        neighborSub.z = neighborSub.z + 1;
      } else {
        parentGlobal.z = parentGlobal.z + 1;
        neighborSub.z = 0;
      }
    }
  }

  if (any(parentGlobal < vec3<i32>(0)) ||
      any(parentGlobal >= vec3<i32>(32))) {
    return false;
  }

  let neighborPage = parentGlobal / 2;
  let neighborParentChild = vec3<u32>(parentGlobal % 2);
  let parentId =
    neighborParentChild.x +
    neighborParentChild.y * 2u +
    neighborParentChild.z * 4u;
  let parentEntry =
    voxelRefinedChildEntry(neighborPage, parentId);
  if (parentEntry == 0u) { return false; }

  let node = voxelLevel2Node(parentEntry - 1u);
  let c = vec3<u32>(neighborSub);
  let id = c.x + c.y * 2u + c.z * 4u;
  return (node.x & (1u << id)) != 0u;
}

fn voxelL2FallbackFaceDistance(
  local: vec3<f32>,
  subCoord: vec3<u32>,
  pageCoord: vec3<i32>,
  parentChild: vec3<u32>,
  cellSize: f32
) -> f32 {
  var distance = 1e30;
  if (!voxelL2NeighborResident(
      pageCoord, parentChild, subCoord, 0u, -1)) {
    distance = min(distance, local.x * cellSize);
  }
  if (!voxelL2NeighborResident(
      pageCoord, parentChild, subCoord, 0u, 1)) {
    distance = min(distance, (1.0 - local.x) * cellSize);
  }
  if (!voxelL2NeighborResident(
      pageCoord, parentChild, subCoord, 1u, -1)) {
    distance = min(distance, local.y * cellSize);
  }
  if (!voxelL2NeighborResident(
      pageCoord, parentChild, subCoord, 1u, 1)) {
    distance = min(distance, (1.0 - local.y) * cellSize);
  }
  if (!voxelL2NeighborResident(
      pageCoord, parentChild, subCoord, 2u, -1)) {
    distance = min(distance, local.z * cellSize);
  }
  if (!voxelL2NeighborResident(
      pageCoord, parentChild, subCoord, 2u, 1)) {
    distance = min(distance, (1.0 - local.z) * cellSize);
  }
  return distance;
}



fn voxelSampleWorldBase(position: vec3<f32>) -> f32 {
  let pageCoord = voxelPageCoord(position);
  let entry = voxelPageEntry(pageCoord);
  if (entry == 0u || entry == VOXEL_PAGE_OVERFLOW) {
    return 1e6;
  }

  let coarseValue = voxelSampleBrick(
    entry - 1u, pageCoord, position
  );
  if ((voxelConfig.shape.w & 64u) == 0u) {
    return coarseValue;
  }

  let childId = voxelChildIdForPosition(pageCoord, position);
  let childEntry = voxelRefinedChildEntry(pageCoord, childId);
  if (childEntry == 0u) { return coarseValue; }

  let fineValue = voxelSampleFine(
    childEntry - 1u, pageCoord, position
  );
  let pageSize = voxelConfig.originPageSize.w;
  let halfSize = pageSize * 0.5;
  let pageMin =
    voxelConfig.originPageSize.xyz +
    vec3<f32>(pageCoord) * pageSize;
  let pageP = clamp(
    (position - pageMin) / pageSize,
    vec3<f32>(0.0), vec3<f32>(0.999999)
  );
  let child = vec3<u32>(floor(pageP * 2.0));
  let childLocal = clamp(
    pageP * 2.0 - vec3<f32>(child),
    vec3<f32>(0.0), vec3<f32>(0.999999)
  );
  var parentLocal = childLocal;

  var resolvedFine = fineValue;
  var parentSize = halfSize;
  var parentDeepSlot = 0u;
  let maxDepth = min(
    VOXEL_MAX_REFINEMENT_DEPTH,
    max(1u, u32(round(voxelConfig.refinement.w)))
  );

  for (
    var depth = 2u;
    depth <= VOXEL_MAX_REFINEMENT_DEPTH;
    depth = depth + 1u
  ) {
    if (depth > maxDepth) { break; }

    let subCoord = vec3<u32>(floor(parentLocal * 2.0));
    let subId =
      subCoord.x + subCoord.y * 2u + subCoord.z * 4u;
    var node = voxelLevel2Node(childEntry - 1u);
    if (depth > 2u) {
      node = voxelDeepNode(parentDeepSlot);
    }
    let deepEntry = voxelNodeChildEntry(node, subId);
    if (deepEntry == 0u) { break; }

    let deepSlot = deepEntry - 1u;
    let deepLocal = clamp(
      parentLocal * 2.0 - vec3<f32>(subCoord),
      vec3<f32>(0.0), vec3<f32>(1.0)
    );
    let childSize = parentSize * 0.5;
    let deepValue = voxelSampleDeepLocal(
      deepSlot, deepLocal
    );
    var fallbackDistance = voxelFallbackFaceDistance(
      deepLocal,
      subCoord,
      subId,
      node.x,
      childSize
    );
    if (depth == 2u) {
      fallbackDistance = voxelL2FallbackFaceDistance(
        deepLocal,
        subCoord,
        pageCoord,
        child,
        childSize
      );
    }
    let deepTransition =
      childSize / f32(max(voxelConfig.shape.y - 1u, 1u));
    let deepWeight = smoothstep(
      0.0, deepTransition, fallbackDistance
    );
    resolvedFine = mix(
      resolvedFine, deepValue, deepWeight
    );

    parentLocal = clamp(
      deepLocal,
      vec3<f32>(0.0), vec3<f32>(0.999999)
    );
    parentSize = childSize;
    parentDeepSlot = deepSlot;
  }

  // Resident L1 siblings meet directly at shared analytic samples.
  let faceDistance = voxelL1FallbackFaceDistance(
    childLocal,
    child,
    pageCoord,
    halfSize
  );
  let transition =
    halfSize / f32(max(voxelConfig.shape.y - 1u, 1u));
  let fineWeight = smoothstep(
    0.0, transition, faceDistance
  );
  return mix(coarseValue, resolvedFine, fineWeight);
}

fn voxelSampleWorld(position: vec3<f32>) -> f32 {
  return voxelSampleWorldBase(position);
}

fn voxelSculptCoarseDistance(position: vec3<f32>) -> f32 {
  return voxelSampleWorldBase(position);
}

fn voxelSculptNormal(position: vec3<f32>, epsilon: f32) -> vec3<f32> {
  let e = max(epsilon, 1e-5);
  let ex = vec3<f32>(e, 0.0, 0.0);
  let ey = vec3<f32>(0.0, e, 0.0);
  let ez = vec3<f32>(0.0, 0.0, e);
  let gradient = vec3<f32>(
    voxelSampleWorld(position + ex) -
      voxelSampleWorld(position - ex),
    voxelSampleWorld(position + ey) -
      voxelSampleWorld(position - ey),
    voxelSampleWorld(position + ez) -
      voxelSampleWorld(position - ez)
  );
  let magnitude = length(gradient);
  return select(
    vec3<f32>(0.0, 1.0, 0.0),
    gradient / max(magnitude, 1e-8),
    magnitude > 1e-8
  );
}

fn traceSculptVoxel(
  origin: vec3<f32>,
  direction: vec3<f32>
) -> TraceHit {
  let n = f32(voxelConfig.shape.x);
  let pageSize = voxelConfig.originPageSize.w;
  let boxMin = voxelConfig.originPageSize.xyz;
  let boxMax = boxMin + vec3<f32>(n * pageSize);
  let interval = voxelRayBox(origin, direction, boxMin, boxMax);
  if (interval.y < max(interval.x, 0.0)) {
    return TraceHit(0u, 0u, 0u, 0u, 0.0, 1e6, origin);
  }

  let spacing =
    pageSize / f32(max(voxelConfig.shape.y - 1u, 1u));
  var t = max(interval.x, 0.0);
  var lastDistance = 1e6;
  var steps = 0u;
  for (var step = 0u; step < 256u; step = step + 1u) {
    if (t > interval.y) { break; }
    let position = origin + direction * t;
    let distance = voxelSampleWorld(position);
    lastDistance = distance;
    steps = steps + 1u;
    let epsilon = max(spacing * 0.55, 1e-5);
    if (abs(distance) <= epsilon) {
      return TraceHit(
        1u, steps, 1u, 0u, t, distance, position
      );
    }
    let advance = clamp(
      abs(distance) * 0.4,
      spacing * 0.10,
      spacing * 0.75
    );
    t = t + advance;
  }

  return TraceHit(
    0u, steps, 0u, 0u, min(t, interval.y), lastDistance,
    origin + direction * min(t, interval.y)
  );
}

fn sculptCursorOverlay(
  color: vec3<f32>,
  origin: vec3<f32>,
  direction: vec3<f32>,
  sceneDistance: f32,
  sceneHit: u32
) -> vec3<f32> {
  if (voxelSculpt.control.y == 0u || voxelSculpt.cursor.w <= 0.0) {
    return color;
  }
  let center = voxelSculpt.cursor.xyz;
  let radius = voxelSculpt.cursor.w;
  let oc = origin - center;
  let b = dot(oc, direction);
  let c = dot(oc, oc) - radius * radius;
  let discriminant = b * b - c;
  if (discriminant < 0.0) { return color; }
  let t = -b - sqrt(max(discriminant, 0.0));
  if (t <= 0.0) { return color; }
  if (sceneHit != 0u && t > sceneDistance + radius * 0.10) {
    return color;
  }
  let position = origin + direction * t;
  let normal = normalize(position - center);
  let facing = 0.35 + 0.65 * abs(dot(normal, -direction));
  let alpha = 0.16 + 0.10 * facing;
  return mix(color, vec3<f32>(1.0), alpha);
}
fn voxelRayBox(origin: vec3<f32>, direction: vec3<f32>, boxMin: vec3<f32>, boxMax: vec3<f32>) -> vec2<f32> {
  let directionSign = select(vec3<f32>(-1.0), vec3<f32>(1.0), direction >= vec3<f32>(0.0));
  let inverse = directionSign / max(abs(direction), vec3<f32>(1e-8));
  let a = (boxMin - origin) * inverse;
  let b = (boxMax - origin) * inverse;
  let nearAxis = min(a, b);
  let farAxis = max(a, b);
  return vec2<f32>(
    max(max(nearAxis.x, nearAxis.y), nearAxis.z),
    min(min(farAxis.x, farAxis.y), farAxis.z)
  );
}

const VOXEL_MACRO_DIM: u32 = 4u;
const VOXEL_MACRO_PAGE_SPAN: u32 = 4u;

fn voxelMacroCoord(position: vec3<f32>) -> vec3<i32> {
  let macroSize =
    voxelConfig.originPageSize.w * f32(VOXEL_MACRO_PAGE_SPAN);
  let local =
    (position - voxelConfig.originPageSize.xyz) / macroSize;
  return vec3<i32>(floor(local));
}

fn voxelMacroInside(coord: vec3<i32>) -> bool {
  let n = i32(VOXEL_MACRO_DIM);
  return
    all(coord >= vec3<i32>(0)) &&
    all(coord < vec3<i32>(n));
}

fn voxelMacroIndex(coord: vec3<u32>) -> u32 {
  return
    coord.x +
    coord.y * VOXEL_MACRO_DIM +
    coord.z * VOXEL_MACRO_DIM * VOXEL_MACRO_DIM;
}

fn voxelMacroExitDelta(
  position: vec3<f32>,
  direction: vec3<f32>,
  macroCoord: vec3<i32>
) -> f32 {
  let macroSize =
    voxelConfig.originPageSize.w * f32(VOXEL_MACRO_PAGE_SPAN);
  let macroMin =
    voxelConfig.originPageSize.xyz +
    vec3<f32>(macroCoord) * macroSize;
  let macroMax = macroMin + vec3<f32>(macroSize);
  let boundary = select(
    macroMin,
    macroMax,
    direction >= vec3<f32>(0.0)
  );
  let directionSign = select(
    vec3<f32>(-1.0),
    vec3<f32>(1.0),
    direction >= vec3<f32>(0.0)
  );
  let inverse =
    directionSign / max(abs(direction), vec3<f32>(1e-8));
  let delta = (boundary - position) * inverse;

  let tx = select(1e30, delta.x, delta.x > 1e-7);
  let ty = select(1e30, delta.y, delta.y > 1e-7);
  let tz = select(1e30, delta.z, delta.z > 1e-7);
  return min(tx, min(ty, tz));
}


fn voxelDirectionalClearance(
  coord: vec3<i32>,
  stepDirection: vec3<i32>
) -> u32 {
  var cursor = coord;
  var count = 0u;
  for (var i = 0u; i < VOXEL_MACRO_DIM; i = i + 1u) {
    if (!voxelMacroInside(cursor)) {
      break;
    }
    let index = voxelMacroIndex(vec3<u32>(cursor));
    if (voxelMacroOccupancy[index] != 0u) {
      break;
    }
    count = count + 1u;
    cursor = cursor + stepDirection;
  }
  return count;
}

fn voxelDirectionalCount(
  macroCoord: vec3<i32>,
  axis: u32,
  positive: bool
) -> u32 {
  let packed =
    voxelDirectionalSkips[
      voxelMacroIndex(vec3<u32>(macroCoord))
    ];
  var shift = 0u;
  if (axis == 0u) {
    shift = select(4u, 0u, positive);
  } else if (axis == 1u) {
    shift = select(12u, 8u, positive);
  } else {
    shift = select(20u, 16u, positive);
  }
  return (packed >> shift) & 15u;
}

fn voxelDirectionalSkipDelta(
  position: vec3<f32>,
  direction: vec3<f32>,
  macroCoord: vec3<i32>
) -> vec2<f32> {
  let absDirection = abs(direction);
  var axis = 0u;
  if (absDirection.y > absDirection.x) {
    axis = 1u;
  }
  if (
    (axis == 0u && absDirection.z > absDirection.x) ||
    (axis == 1u && absDirection.z > absDirection.y)
  ) {
    axis = 2u;
  }

  var positive = direction.x >= 0.0;
  if (axis == 1u) {
    positive = direction.y >= 0.0;
  } else if (axis == 2u) {
    positive = direction.z >= 0.0;
  }

  let clearance = max(
    voxelDirectionalCount(macroCoord, axis, positive),
    1u
  );
  if (clearance <= 1u) {
    return vec2<f32>(
      voxelMacroExitDelta(position, direction, macroCoord),
      1.0
    );
  }

  let macroSize =
    voxelConfig.originPageSize.w * f32(VOXEL_MACRO_PAGE_SPAN);
  let macroMin =
    voxelConfig.originPageSize.xyz +
    vec3<f32>(macroCoord) * macroSize;
  let macroMax = macroMin + vec3<f32>(macroSize);
  let boundary = select(
    macroMin,
    macroMax,
    direction >= vec3<f32>(0.0)
  );
  let directionSign = select(
    vec3<f32>(-1.0),
    vec3<f32>(1.0),
    direction >= vec3<f32>(0.0)
  );
  let inverse =
    directionSign / max(abs(direction), vec3<f32>(1e-8));
  let delta = (boundary - position) * inverse;

  let tx = select(1e30, delta.x, delta.x > 1e-7);
  let ty = select(1e30, delta.y, delta.y > 1e-7);
  let tz = select(1e30, delta.z, delta.z > 1e-7);

  var targetDelta = tx;
  var orthogonalDelta = min(ty, tz);

  if (axis == 0u) {
    let boundaryIndex = select(
      macroCoord.x + 1 - i32(clearance),
      macroCoord.x + i32(clearance),
      positive
    );
    let targetBoundary =
      voxelConfig.originPageSize.x +
      f32(boundaryIndex) * macroSize;
    targetDelta =
      (targetBoundary - position.x) /
      select(-max(abs(direction.x), 1e-8), max(abs(direction.x), 1e-8), positive);
    orthogonalDelta = min(ty, tz);
  } else if (axis == 1u) {
    let boundaryIndex = select(
      macroCoord.y + 1 - i32(clearance),
      macroCoord.y + i32(clearance),
      positive
    );
    let targetBoundary =
      voxelConfig.originPageSize.y +
      f32(boundaryIndex) * macroSize;
    targetDelta =
      (targetBoundary - position.y) /
      select(-max(abs(direction.y), 1e-8), max(abs(direction.y), 1e-8), positive);
    orthogonalDelta = min(tx, tz);
  } else {
    let boundaryIndex = select(
      macroCoord.z + 1 - i32(clearance),
      macroCoord.z + i32(clearance),
      positive
    );
    let targetBoundary =
      voxelConfig.originPageSize.z +
      f32(boundaryIndex) * macroSize;
    targetDelta =
      (targetBoundary - position.z) /
      select(-max(abs(direction.z), 1e-8), max(abs(direction.z), 1e-8), positive);
    orthogonalDelta = min(tx, ty);
  }

  let useFullClearance = targetDelta <= orthogonalDelta;
  let jump = min(targetDelta, orthogonalDelta);
  let skipped = select(1u, clearance, useFullClearance);
  return vec2<f32>(max(jump, 1e-7), f32(skipped));
}

fn voxelPageExitDelta(position: vec3<f32>, direction: vec3<f32>, pageCoord: vec3<i32>) -> f32 {
  let pageSize = voxelConfig.originPageSize.w;
  let pageMin = voxelConfig.originPageSize.xyz + vec3<f32>(pageCoord) * pageSize;
  let pageMax = pageMin + vec3<f32>(pageSize);
  let boundary = select(pageMin, pageMax, direction >= vec3<f32>(0.0));
  let directionSign = select(vec3<f32>(-1.0), vec3<f32>(1.0), direction >= vec3<f32>(0.0));
  let inverse = directionSign / max(abs(direction), vec3<f32>(1e-8));
  let delta = (boundary - position) * inverse;

  let tx = select(1e30, delta.x, delta.x > 1e-7);
  let ty = select(1e30, delta.y, delta.y > 1e-7);
  let tz = select(1e30, delta.z, delta.z > 1e-7);
  return min(tx, min(ty, tz));
}

fn traceVoxelMultiDDA(origin: vec3<f32>, direction: vec3<f32>) -> TraceHit {
  let n = f32(voxelConfig.shape.x);
  let pageSize = voxelConfig.originPageSize.w;
  let boxMin = voxelConfig.originPageSize.xyz;
  let boxMax = boxMin + vec3<f32>(n * pageSize);
  let interval = voxelRayBox(origin, direction, boxMin, boxMax);

  if (interval.y < max(interval.x, 0.0)) {
    return TraceHit(0u, 0u, 0u, 0u, 0.0, 0.0, origin);
  }

  let sampleSpacing = pageSize / f32(max(voxelConfig.shape.y - 1u, 1u));
  let nudge = max(pageSize * 1e-5, 1e-7);
  var t = max(interval.x, 0.0);
  var stepsTaken = 0u;
  var lastDistance = 0.0;

  for (var pageStep = 0u; pageStep < 128u; pageStep = pageStep + 1u) {
    if (t > interval.y) {
      break;
    }

    let pagePoint = origin + direction * min(t + nudge, interval.y);
    let pageCoord = voxelPageCoord(pagePoint);
    if (!voxelCoordInside(pageCoord)) {
      break;
    }

    let entry = voxelPageEntry(pageCoord);
    let exitDelta = voxelPageExitDelta(pagePoint, direction, pageCoord);
    let pageExit = min(interval.y, t + max(exitDelta, nudge));

    if ((entry != 0u && entry != VOXEL_PAGE_OVERFLOW)) {
      var localT = t;
      var previousT = localT;
      var previousDistance = 0.0;
      var havePreviousDistance = false;
      for (var localStep = 0u; localStep < 48u; localStep = localStep + 1u) {
        if (localT > pageExit) {
          break;
        }

        let position = origin + direction * localT;
        let sampleSpacing = voxelCellSpacingAt(position, pageCoord);
        let d = voxelSampleWorld(position);
        lastDistance = d;
        stepsTaken = stepsTaken + 1u;

        let epsilon = max(hitEpsilon(localT), sampleSpacing * 0.60);
        if (abs(d) <= epsilon) {
          return TraceHit(1u, stepsTaken, 1u, 0u, localT, d, position);
        }
        if (
          havePreviousDistance &&
          ((d < 0.0) != (previousDistance < 0.0))
        ) {
          let denominator = previousDistance - d;
          let alpha = clamp(
            previousDistance / select(1e-8, denominator, abs(denominator) > 1e-8),
            0.0,
            1.0
          );
          let crossingT = mix(previousT, localT, alpha);
          return TraceHit(
            1u, stepsTaken, 1u, 0u, crossingT, 0.0,
            origin + direction * crossingT
          );
        }
        previousT = localT;
        previousDistance = d;
        havePreviousDistance = true;

        // The stored field is interpolated, so retain a conservative fraction
        // of the analytic lower bound and never cross more than one sample cell.
        let lowerBound = abs(d) * abs(config.fractalRotationScale.w);
        let stepLength = clamp(lowerBound * 0.35, sampleSpacing * 0.05, sampleSpacing * 0.75);
        localT = localT + stepLength;
      }
    }

    stepsTaken = stepsTaken + 1u;
    t = pageExit + nudge;
  }

  return TraceHit(
    0u, stepsTaken, 0u, 0u, min(t, interval.y), lastDistance,
    origin + direction * min(t, interval.y)
  );
}

fn traceVoxelMacroDDA(
  origin: vec3<f32>,
  direction: vec3<f32>
) -> TraceHit {
  let n = f32(voxelConfig.shape.x);
  let pageSize = voxelConfig.originPageSize.w;
  let macroSize = pageSize * f32(VOXEL_MACRO_PAGE_SPAN);
  let boxMin = voxelConfig.originPageSize.xyz;
  let boxMax = boxMin + vec3<f32>(n * pageSize);
  let interval = voxelRayBox(origin, direction, boxMin, boxMax);

  if (interval.y < max(interval.x, 0.0)) {
    return TraceHit(0u, 0u, 0u, 0u, 0.0, 0.0, origin);
  }


  let nudge = max(pageSize * 1e-5, 1e-7);
  var t = max(interval.x, 0.0);
  var stepsTaken = 0u;
  var macroSkips = 0u;
  var lastDistance = 0.0;

  for (
    var macroStep = 0u;
    macroStep < 32u;
    macroStep = macroStep + 1u
  ) {
    if (t > interval.y) {
      break;
    }

    let macroPoint =
      origin + direction * min(t + nudge, interval.y);
    let macroCoord = voxelMacroCoord(macroPoint);
    if (!voxelMacroInside(macroCoord)) {
      break;
    }

    let macroIndex =
      voxelMacroIndex(vec3<u32>(macroCoord));
    let occupied = voxelMacroOccupancy[macroIndex] != 0u;
    let macroExitDelta =
      voxelMacroExitDelta(macroPoint, direction, macroCoord);
    let macroExit =
      min(interval.y, t + max(macroExitDelta, nudge));

    stepsTaken = stepsTaken + 1u;

    if (!occupied) {
      macroSkips = macroSkips + 1u;
      t = macroExit + nudge;
      continue;
    }

    var pageT = t;
    for (
      var pageStep = 0u;
      pageStep < 16u;
      pageStep = pageStep + 1u
    ) {
      if (pageT > macroExit) {
        break;
      }

      let pagePoint =
        origin + direction * min(pageT + nudge, macroExit);
      let pageCoord = voxelPageCoord(pagePoint);
      if (!voxelCoordInside(pageCoord)) {
        break;
      }

      let entry = voxelPageEntry(pageCoord);
      let pageExitDelta =
        voxelPageExitDelta(pagePoint, direction, pageCoord);
      let pageExit =
        min(macroExit, pageT + max(pageExitDelta, nudge));

      if ((entry != 0u && entry != VOXEL_PAGE_OVERFLOW)) {
        var localT = pageT;
        var previousT = localT;
        var previousDistance = 0.0;
        var havePreviousDistance = false;
        for (
          var localStep = 0u;
          localStep < 48u;
          localStep = localStep + 1u
        ) {
          if (localT > pageExit) {
            break;
          }

          let position = origin + direction * localT;
          let sampleSpacing = voxelCellSpacingAt(position, pageCoord);
          let d = voxelSampleWorld(position);
          lastDistance = d;
          stepsTaken = stepsTaken + 1u;

          let epsilon =
            max(hitEpsilon(localT), sampleSpacing * 0.60);
          if (abs(d) <= epsilon) {
            return TraceHit(
              1u,
              stepsTaken,
              1u,
              macroSkips,
              localT,
              d,
              position
            );
          }
          if (
            havePreviousDistance &&
            ((d < 0.0) != (previousDistance < 0.0))
          ) {
            let denominator = previousDistance - d;
            let alpha = clamp(
              previousDistance /
                select(1e-8, denominator, abs(denominator) > 1e-8),
              0.0,
              1.0
            );
            let crossingT = mix(previousT, localT, alpha);
            return TraceHit(
              1u,
              stepsTaken,
              1u,
              macroSkips,
              crossingT,
              0.0,
              origin + direction * crossingT
            );
          }
          previousT = localT;
          previousDistance = d;
          havePreviousDistance = true;

          let lowerBound =
            abs(d) * abs(config.fractalRotationScale.w);
          let stepLength = clamp(
            lowerBound * 0.35,
            sampleSpacing * 0.05,
            sampleSpacing * 0.75
          );
          localT = localT + stepLength;
        }
      }

      stepsTaken = stepsTaken + 1u;
      pageT = pageExit + nudge;
    }

    t = macroExit + nudge;
  }

  return TraceHit(
    0u,
    stepsTaken,
    0u,
    macroSkips,
    min(t, interval.y),
    lastDistance,
    origin + direction * min(t, interval.y)
  );
}

fn traceVoxelDirectional(
  origin: vec3<f32>,
  direction: vec3<f32>
) -> TraceHit {
  let n = f32(voxelConfig.shape.x);
  let pageSize = voxelConfig.originPageSize.w;
  let macroSize = pageSize * f32(VOXEL_MACRO_PAGE_SPAN);
  let boxMin = voxelConfig.originPageSize.xyz;
  let boxMax = boxMin + vec3<f32>(n * pageSize);
  let interval = voxelRayBox(origin, direction, boxMin, boxMax);

  if (interval.y < max(interval.x, 0.0)) {
    return TraceHit(0u, 0u, 0u, 0u, 0.0, 0.0, origin);
  }


  let nudge = max(pageSize * 1e-5, 1e-7);
  var t = max(interval.x, 0.0);
  var stepsTaken = 0u;
  var macroSkips = 0u;
  var lastDistance = 0.0;

  for (
    var macroStep = 0u;
    macroStep < 32u;
    macroStep = macroStep + 1u
  ) {
    if (t > interval.y) {
      break;
    }

    let macroPoint =
      origin + direction * min(t + nudge, interval.y);
    let macroCoord = voxelMacroCoord(macroPoint);
    if (!voxelMacroInside(macroCoord)) {
      break;
    }

    let macroIndex =
      voxelMacroIndex(vec3<u32>(macroCoord));
    let occupied = voxelMacroOccupancy[macroIndex] != 0u;
    let macroExitDelta =
      voxelMacroExitDelta(macroPoint, direction, macroCoord);
    let macroExit =
      min(interval.y, t + max(macroExitDelta, nudge));

    stepsTaken = stepsTaken + 1u;

    if (!occupied) {
      let skip = voxelDirectionalSkipDelta(
        macroPoint,
        direction,
        macroCoord
      );
      macroSkips = macroSkips + u32(max(skip.y, 1.0));
      t = min(interval.y, t + max(skip.x, nudge)) + nudge;
      continue;
    }

    var pageT = t;
    for (
      var pageStep = 0u;
      pageStep < 16u;
      pageStep = pageStep + 1u
    ) {
      if (pageT > macroExit) {
        break;
      }

      let pagePoint =
        origin + direction * min(pageT + nudge, macroExit);
      let pageCoord = voxelPageCoord(pagePoint);
      if (!voxelCoordInside(pageCoord)) {
        break;
      }

      let entry = voxelPageEntry(pageCoord);
      let pageExitDelta =
        voxelPageExitDelta(pagePoint, direction, pageCoord);
      let pageExit =
        min(macroExit, pageT + max(pageExitDelta, nudge));

      if ((entry != 0u && entry != VOXEL_PAGE_OVERFLOW)) {
        var localT = pageT;
        var previousT = localT;
        var previousDistance = 0.0;
        var havePreviousDistance = false;
        for (
          var localStep = 0u;
          localStep < 48u;
          localStep = localStep + 1u
        ) {
          if (localT > pageExit) {
            break;
          }

          let position = origin + direction * localT;
          let sampleSpacing = voxelCellSpacingAt(position, pageCoord);
          let d = voxelSampleWorld(position);
          lastDistance = d;
          stepsTaken = stepsTaken + 1u;

          let epsilon =
            max(hitEpsilon(localT), sampleSpacing * 0.60);
          if (abs(d) <= epsilon) {
            return TraceHit(
              1u,
              stepsTaken,
              1u,
              macroSkips,
              localT,
              d,
              position
            );
          }
          if (
            havePreviousDistance &&
            ((d < 0.0) != (previousDistance < 0.0))
          ) {
            let denominator = previousDistance - d;
            let alpha = clamp(
              previousDistance /
                select(1e-8, denominator, abs(denominator) > 1e-8),
              0.0,
              1.0
            );
            let crossingT = mix(previousT, localT, alpha);
            return TraceHit(
              1u,
              stepsTaken,
              1u,
              macroSkips,
              crossingT,
              0.0,
              origin + direction * crossingT
            );
          }
          previousT = localT;
          previousDistance = d;
          havePreviousDistance = true;

          let lowerBound =
            abs(d) * abs(config.fractalRotationScale.w);
          let stepLength = clamp(
            lowerBound * 0.35,
            sampleSpacing * 0.05,
            sampleSpacing * 0.75
          );
          localT = localT + stepLength;
        }
      }

      stepsTaken = stepsTaken + 1u;
      pageT = pageExit + nudge;
    }

    t = macroExit + nudge;
  }

  return TraceHit(
    0u,
    stepsTaken,
    0u,
    macroSkips,
    min(t, interval.y),
    lastDistance,
    origin + direction * min(t, interval.y)
  );
}

// Traversal backend seam: all backends consume the same page/brick cache.
fn traceVoxel(origin: vec3<f32>, direction: vec3<f32>) -> TraceHit {
  let traversalMode = (voxelConfig.shape.w >> 4u) & 3u;
  if (traversalMode == 1u) {
    return traceVoxelMacroDDA(origin, direction);
  }
  if (traversalMode == 2u) {
    return traceVoxelDirectional(origin, direction);
  }
  return traceVoxelMultiDDA(origin, direction);
}

fn voxelBoxEdgeFactor(
  point: vec3<f32>,
  boxMin: vec3<f32>,
  boxMax: vec3<f32>,
  thickness: f32
) -> f32 {
  let d = min(abs(point - boxMin), abs(point - boxMax));
  let width = max(thickness, 1e-8);
  let xy = 1.0 - smoothstep(width, width * 2.0, max(d.x, d.y));
  let yz = 1.0 - smoothstep(width, width * 2.0, max(d.y, d.z));
  let zx = 1.0 - smoothstep(width, width * 2.0, max(d.z, d.x));
  return max(xy, max(yz, zx));
}

fn voxelBoxWireSample(
  origin: vec3<f32>,
  direction: vec3<f32>,
  boxMin: vec3<f32>,
  boxMax: vec3<f32>
) -> vec2<f32> {
  let interval = voxelRayBox(origin, direction, boxMin, boxMax);
  if (interval.y < max(interval.x, 0.0)) {
    return vec2<f32>(0.0, 1e30);
  }

  let boxScale = max(max(boxMax.x - boxMin.x, boxMax.y - boxMin.y), boxMax.z - boxMin.z);
  let nearT = max(interval.x, 0.0);
  let nearThickness = max(pixelFootprint(nearT) * 0.4, boxScale * 0.00035);
  let nearFactor = voxelBoxEdgeFactor(
    origin + direction * nearT,
    boxMin,
    boxMax,
    nearThickness
  );
  if (nearFactor > 0.0) {
    return vec2<f32>(nearFactor, nearT);
  }

  if (interval.y >= 0.0) {
    let farThickness = max(pixelFootprint(interval.y) * 0.4, boxScale * 0.00035);
    let farFactor = voxelBoxEdgeFactor(
      origin + direction * interval.y,
      boxMin,
      boxMax,
      farThickness
    );
    if (farFactor > 0.0) {
      return vec2<f32>(farFactor, interval.y);
    }
  }

  return vec2<f32>(0.0, 1e30);
}

fn voxelDebugCellOccupied(
  brick: u32,
  cellCoord: vec3<u32>,
  cellSize: f32
) -> bool {
  let p000 = voxelDistances[voxelBrickOffset(brick, cellCoord)];
  let p100 = voxelDistances[voxelBrickOffset(brick, cellCoord + vec3<u32>(1u, 0u, 0u))];
  let p010 = voxelDistances[voxelBrickOffset(brick, cellCoord + vec3<u32>(0u, 1u, 0u))];
  let p110 = voxelDistances[voxelBrickOffset(brick, cellCoord + vec3<u32>(1u, 1u, 0u))];
  let p001 = voxelDistances[voxelBrickOffset(brick, cellCoord + vec3<u32>(0u, 0u, 1u))];
  let p101 = voxelDistances[voxelBrickOffset(brick, cellCoord + vec3<u32>(1u, 0u, 1u))];
  let p011 = voxelDistances[voxelBrickOffset(brick, cellCoord + vec3<u32>(0u, 1u, 1u))];
  let p111 = voxelDistances[voxelBrickOffset(brick, cellCoord + vec3<u32>(1u, 1u, 1u))];

  let minValue = min(
    min(min(p000, p100), min(p010, p110)),
    min(min(p001, p101), min(p011, p111))
  );
  let maxValue = max(
    max(max(p000, p100), max(p010, p110)),
    max(max(p001, p101), max(p011, p111))
  );

  // Trilinear interpolation stays inside the corner value range. Signed
  // fields therefore contribute a zero surface when the range straddles zero.
  // Keep the voxel tracer's minimum 0.60-cell hit band as a conservative
  // sampling guard for zero crossings that can occur between same-sign corners.
  // The debug band adds an optional extra shell in the same units.
  let straddlesZero = minValue <= 0.0 && maxValue >= 0.0;
  let minAbsValue = min(
    min(min(abs(p000), abs(p100)), min(abs(p010), abs(p110))),
    min(min(abs(p001), abs(p101)), min(abs(p011), abs(p111)))
  );
  let band = (0.60 + voxelConfig.tintSurfaceBand.w) * cellSize;
  return straddlesZero || minAbsValue <= band;
}

fn voxelDebugCellWire(
  origin: vec3<f32>,
  direction: vec3<f32>,
  pageCoord: vec3<i32>,
  brick: u32,
  pageEntry: f32,
  pageExit: f32
) -> DebugWire {
  let b = voxelConfig.shape.y;
  let intervals = max(b - 1u, 1u);
  let pageSize = voxelConfig.originPageSize.w;
  let pageMin =
    voxelConfig.originPageSize.xyz
    + vec3<f32>(pageCoord) * pageSize;
  let cellSize = pageSize / f32(intervals);
  let nudge = max(cellSize * 1e-4, 1e-7);
  let tint = clamp(
    voxelConfig.tintSurfaceBand.rgb,
    vec3<f32>(0.0),
    vec3<f32>(1.0)
  );

  var best = DebugWire(vec4<f32>(0.0), 1e30);
  var t = max(pageEntry, 0.0);

  // A ray can cross at most 3*(b-1) cell boundaries in one brick.
  for (var cellStep = 0u; cellStep < 24u; cellStep = cellStep + 1u) {
    if (t > pageExit || t > best.distance) {
      break;
    }

    let point = origin + direction * min(t + nudge, pageExit);
    let rawCoord = vec3<i32>(floor((point - pageMin) / cellSize));
    let maxCell = i32(intervals) - 1;
    let cellCoord = clamp(
      rawCoord,
      vec3<i32>(0),
      vec3<i32>(maxCell)
    );

    let cellMin = pageMin + vec3<f32>(cellCoord) * cellSize;
    let cellMax = cellMin + vec3<f32>(cellSize);
    let occupied = voxelDebugCellOccupied(
      brick,
      vec3<u32>(cellCoord),
      cellSize
    );

    if (occupied) {
      let sample = voxelBoxWireSample(
        origin,
        direction,
        cellMin,
        cellMax
      );

      if (sample.x > 0.0 && sample.y < best.distance) {
        best = DebugWire(
          vec4<f32>(tint * 0.92, sample.x * 0.62),
          sample.y
        );
      }
    }

    let cellInterval = voxelRayBox(
      origin,
      direction,
      cellMin,
      cellMax
    );
    let nextT = cellInterval.y + nudge;
    if (nextT <= t + nudge) {
      t = t + nudge;
    } else {
      t = nextT;
    }
  }

  return best;
}
fn voxelDebugAdaptiveCellOccupied(
  slot: u32,
  cellCoord: vec3<u32>,
  cellSize: f32,
  level: u32
) -> bool {
  let b = voxelConfig.shape.y;
  let row = b;
  let plane = b * b;
  let offset = slot * b * b * b;
  let idx =
    offset + cellCoord.x + cellCoord.y * row + cellCoord.z * plane;

  var p000 = 0.0;
  var p100 = 0.0;
  var p010 = 0.0;
  var p110 = 0.0;
  var p001 = 0.0;
  var p101 = 0.0;
  var p011 = 0.0;
  var p111 = 0.0;

  if (level == 1u) {
    p000 = voxelFineDistances[idx];
    p100 = voxelFineDistances[idx + 1u];
    p010 = voxelFineDistances[idx + row];
    p110 = voxelFineDistances[idx + row + 1u];
    p001 = voxelFineDistances[idx + plane];
    p101 = voxelFineDistances[idx + plane + 1u];
    p011 = voxelFineDistances[idx + plane + row];
    p111 = voxelFineDistances[idx + plane + row + 1u];
  } else {
    p000 = voxelGrandchildDistances[idx];
    p100 = voxelGrandchildDistances[idx + 1u];
    p010 = voxelGrandchildDistances[idx + row];
    p110 = voxelGrandchildDistances[idx + row + 1u];
    p001 = voxelGrandchildDistances[idx + plane];
    p101 = voxelGrandchildDistances[idx + plane + 1u];
    p011 = voxelGrandchildDistances[idx + plane + row];
    p111 = voxelGrandchildDistances[idx + plane + row + 1u];
  }

  let minValue = min(
    min(min(p000, p100), min(p010, p110)),
    min(min(p001, p101), min(p011, p111))
  );
  let maxValue = max(
    max(max(p000, p100), max(p010, p110)),
    max(max(p001, p101), max(p011, p111))
  );
  let minAbsValue = min(
    min(min(abs(p000), abs(p100)), min(abs(p010), abs(p110))),
    min(min(abs(p001), abs(p101)), min(abs(p011), abs(p111)))
  );
  let band = (0.60 + voxelConfig.tintSurfaceBand.w) * cellSize;
  return
    (minValue <= 0.0 && maxValue >= 0.0) ||
    minAbsValue <= band;
}

fn voxelDebugAdaptiveBrickCellWire(
  origin: vec3<f32>,
  direction: vec3<f32>,
  brickMin: vec3<f32>,
  brickSize: f32,
  slot: u32,
  level: u32,
  tint: vec3<f32>,
  alphaScale: f32
) -> DebugWire {
  let intervals = max(voxelConfig.shape.y - 1u, 1u);
  let cellSize = brickSize / f32(intervals);
  let brickMax = brickMin + vec3<f32>(brickSize);
  let interval = voxelRayBox(origin, direction, brickMin, brickMax);
  var best = DebugWire(vec4<f32>(0.0), 1e30);
  if (interval.y < max(interval.x, 0.0)) { return best; }

  let nudge = max(cellSize * 1e-4, 1e-7);
  var t = max(interval.x, 0.0);
  for (var cellStep = 0u; cellStep < 24u; cellStep = cellStep + 1u) {
    if (t > interval.y || t > best.distance) { break; }

    let point = origin + direction * min(t + nudge, interval.y);
    let rawCoord = vec3<i32>(floor((point - brickMin) / cellSize));
    let maxCell = i32(intervals) - 1;
    let cellCoord = clamp(
      rawCoord,
      vec3<i32>(0),
      vec3<i32>(maxCell)
    );
    let cellMin = brickMin + vec3<f32>(cellCoord) * cellSize;
    let cellMax = cellMin + vec3<f32>(cellSize);

    if (voxelDebugAdaptiveCellOccupied(
      slot, vec3<u32>(cellCoord), cellSize, level
    )) {
      let sample = voxelBoxWireSample(
        origin, direction, cellMin, cellMax
      );
      if (sample.x > 0.0 && sample.y < best.distance) {
        best = DebugWire(
          vec4<f32>(tint, sample.x * alphaScale),
          sample.y
        );
      }
    }

    let cellInterval = voxelRayBox(
      origin, direction, cellMin, cellMax
    );
    let nextT = cellInterval.y + nudge;
    t = select(
      nextT,
      t + nudge,
      nextT <= t + nudge
    );
  }
  return best;
}

fn voxelDebugAdaptiveCellWire(
  origin: vec3<f32>,
  direction: vec3<f32>,
  pageCoord: vec3<i32>,
  pageMin: vec3<f32>,
  pageSize: f32,
  tint: vec3<f32>
) -> DebugWire {
  let halfSize = pageSize * 0.5;
  let quarterSize = pageSize * 0.25;
  var best = DebugWire(vec4<f32>(0.0), 1e30);
  let childMask = voxelRefinedChildMask(pageCoord);
  if (childMask == 0u) { return best; }

  for (var child = 0u; child < 8u; child = child + 1u) {
    if ((childMask & (1u << child)) == 0u) { continue; }
    let childEntry = voxelRefinedChildEntry(pageCoord, child);
    if (childEntry == 0u) { continue; }

    let childCoord = vec3<f32>(
      f32(child & 1u),
      f32((child >> 1u) & 1u),
      f32((child >> 2u) & 1u)
    );
    let childMin = pageMin + childCoord * halfSize;
    let l1Wire = voxelDebugAdaptiveBrickCellWire(
      origin, direction, childMin, halfSize,
      childEntry - 1u, 1u, tint * 0.82, 0.56
    );
    if (l1Wire.colorAlpha.a > 0.0 &&
        l1Wire.distance <=
          best.distance + max(pixelFootprint(l1Wire.distance) * 0.01, 1e-8)) {
      best = l1Wire;
    }

    if (voxelConfig.refinement.z > 0.5) {
      let grandchildMask = voxelLevel2Node(childEntry - 1u).x;
      for (
        var grandchild = 0u;
        grandchild < 8u;
        grandchild = grandchild + 1u
      ) {
        if ((grandchildMask & (1u << grandchild)) == 0u) { continue; }
        let grandchildEntry =
          voxelGrandchildEntry(childEntry - 1u, grandchild);
        if (grandchildEntry == 0u) { continue; }

        let grandchildCoord = vec3<f32>(
          f32(grandchild & 1u),
          f32((grandchild >> 1u) & 1u),
          f32((grandchild >> 2u) & 1u)
        );
        let grandchildMin =
          childMin + grandchildCoord * quarterSize;
        let l2Wire = voxelDebugAdaptiveBrickCellWire(
          origin, direction, grandchildMin, quarterSize,
          grandchildEntry - 1u, 2u,
          min(tint * 1.12, vec3<f32>(1.0)), 0.82
        );
        if (l2Wire.colorAlpha.a > 0.0 &&
            l2Wire.distance <=
              best.distance + max(pixelFootprint(l2Wire.distance) * 0.01, 1e-8)) {
          best = l2Wire;
        }
      }
    }
  }
  return best;
}


// A refined parent may own any subset of its eight half-size child bricks.
// Only one page crossed by this ray is considered at a time; no global
// per-pixel enumeration of resident child bricks.
fn voxelDebugAdaptiveChildWire(
  origin: vec3<f32>,
  direction: vec3<f32>,
  pageCoord: vec3<i32>,
  pageMin: vec3<f32>,
  pageSize: f32,
  tint: vec3<f32>
) -> DebugWire {
  let halfSize = pageSize * 0.5;
  var best = DebugWire(vec4<f32>(0.0), 1e30);
  let childMask = voxelRefinedChildMask(pageCoord);
  if (childMask == 0u) { return best; }
  for (var child = 0u; child < 8u; child = child + 1u) {
    if ((childMask & (1u << child)) == 0u) { continue; }
    let childCoord = vec3<f32>(
      f32(child & 1u),
      f32((child >> 1u) & 1u),
      f32((child >> 2u) & 1u)
    );
    let childMin = pageMin + childCoord * halfSize;
    let wire = voxelBoxWireSample(
      origin, direction, childMin, childMin + vec3<f32>(halfSize)
    );
    if (wire.x > 0.0 &&
        wire.y <= best.distance + max(pixelFootprint(wire.y) * 0.01, 1e-8)) {
      best = DebugWire(vec4<f32>(tint * 0.98, wire.x * 0.82), wire.y);
    }
  }
  return best;
}

fn voxelDebugAdaptiveGrandchildWire(
  origin: vec3<f32>,
  direction: vec3<f32>,
  pageCoord: vec3<i32>,
  pageMin: vec3<f32>,
  pageSize: f32,
  tint: vec3<f32>
) -> DebugWire {
  let halfSize = pageSize * 0.5;
  let quarterSize = pageSize * 0.25;
  var best = DebugWire(vec4<f32>(0.0), 1e30);
  let childMask = voxelRefinedChildMask(pageCoord);
  if (childMask == 0u) { return best; }

  for (var child = 0u; child < 8u; child = child + 1u) {
    if ((childMask & (1u << child)) == 0u) { continue; }
    let childEntry = voxelRefinedChildEntry(pageCoord, child);
    if (childEntry == 0u) { continue; }
    let grandchildMask = voxelLevel2Node(childEntry - 1u).x;
    if (grandchildMask == 0u) { continue; }

    let childCoord = vec3<f32>(
      f32(child & 1u),
      f32((child >> 1u) & 1u),
      f32((child >> 2u) & 1u)
    );
    let childMin = pageMin + childCoord * halfSize;
    for (var grandchild = 0u; grandchild < 8u; grandchild = grandchild + 1u) {
      if ((grandchildMask & (1u << grandchild)) == 0u) { continue; }
      let grandchildCoord = vec3<f32>(
        f32(grandchild & 1u),
        f32((grandchild >> 1u) & 1u),
        f32((grandchild >> 2u) & 1u)
      );
      let grandchildMin = childMin + grandchildCoord * quarterSize;
      let wire = voxelBoxWireSample(
        origin, direction,
        grandchildMin, grandchildMin + vec3<f32>(quarterSize)
      );
      if (wire.x > 0.0 &&
          wire.y <= best.distance + max(pixelFootprint(wire.y) * 0.01, 1e-8)) {
        let brightTint = min(tint * 1.15, vec3<f32>(1.0));
        best = DebugWire(vec4<f32>(brightTint, wire.x * 0.96), wire.y);
      }
    }
  }
  return best;
}

fn voxelDebugAdaptiveRayWire(
  origin: vec3<f32>,
  direction: vec3<f32>,
  pageCoord: vec3<i32>,
  pageMin: vec3<f32>,
  pageSize: f32,
  tint: vec3<f32>,
  drawCells: bool
) -> DebugWire {
  let pageMax = pageMin + vec3<f32>(pageSize);
  let interval = voxelRayBox(
    origin, direction, pageMin, pageMax
  );
  var best = DebugWire(vec4<f32>(0.0), 1e30);
  if (interval.y < max(interval.x, 0.0)) { return best; }

  let maxDepth = min(
    VOXEL_MAX_REFINEMENT_DEPTH,
    max(1u, u32(round(voxelConfig.refinement.w)))
  );
  let baseNudge = max(pageSize * 1e-6, 1e-8);
  let halfSize = pageSize * 0.5;
  var t = max(interval.x, 0.0);

  // Ray-local hierarchy walk: resolve only the deepest resident brick crossed
  // by this pixel, draw it, then jump directly to that brick's exit.
  for (var brickStep = 0u; brickStep < 128u; brickStep = brickStep + 1u) {
    if (t > interval.y || t > best.distance) { break; }

    let point = origin + direction * min(t + baseNudge, interval.y);
    let pageP = clamp(
      (point - pageMin) / pageSize,
      vec3<f32>(0.0), vec3<f32>(0.999999)
    );
    let childCoord = vec3<u32>(floor(pageP * 2.0));
    let childId =
      childCoord.x + childCoord.y * 2u + childCoord.z * 4u;
    let childMin =
      pageMin + vec3<f32>(childCoord) * halfSize;
    let childMax = childMin + vec3<f32>(halfSize);
    let childEntry = voxelRefinedChildEntry(pageCoord, childId);

    if (childEntry == 0u) {
      let childInterval = voxelRayBox(
        origin, direction, childMin, childMax
      );
      t = max(t + baseNudge, childInterval.y + baseNudge);
      continue;
    }

    let l1Slot = childEntry - 1u;
    var depth = 1u;
    var slot = l1Slot;
    var deepSlot = 0u;
    var brickMin = childMin;
    var brickSize = halfSize;
    var local = clamp(
      (point - brickMin) / brickSize,
      vec3<f32>(0.0), vec3<f32>(0.999999)
    );

    for (
      var nextDepth = 2u;
      nextDepth <= VOXEL_MAX_REFINEMENT_DEPTH;
      nextDepth = nextDepth + 1u
    ) {
      if (nextDepth > maxDepth) { break; }

      let subCoord = vec3<u32>(floor(local * 2.0));
      let subId =
        subCoord.x + subCoord.y * 2u + subCoord.z * 4u;
      var node = voxelLevel2Node(l1Slot);
      if (nextDepth > 2u) {
        node = voxelDeepNode(deepSlot);
      }
      let deepEntry = voxelNodeChildEntry(node, subId);
      if (deepEntry == 0u) { break; }

      brickSize = brickSize * 0.5;
      brickMin =
        brickMin + vec3<f32>(subCoord) * brickSize;
      slot = deepEntry - 1u;
      deepSlot = slot;
      depth = nextDepth;
      local = clamp(
        local * 2.0 - vec3<f32>(subCoord),
        vec3<f32>(0.0), vec3<f32>(0.999999)
      );
    }

    let depthMix =
      f32(depth - 1u) /
      f32(max(VOXEL_MAX_REFINEMENT_DEPTH - 1u, 1u));
    let wireTint = min(
      tint * (0.90 + depthMix * 0.25),
      vec3<f32>(1.0)
    );
    var wire = DebugWire(vec4<f32>(0.0), 1e30);
    if (drawCells) {
      wire = voxelDebugAdaptiveBrickCellWire(
        origin,
        direction,
        brickMin,
        brickSize,
        slot,
        depth,
        wireTint,
        0.55 + depthMix * 0.40
      );
    } else {
      let sample = voxelBoxWireSample(
        origin,
        direction,
        brickMin,
        brickMin + vec3<f32>(brickSize)
      );
      if (sample.x > 0.0) {
        wire = DebugWire(
          vec4<f32>(
            wireTint,
            sample.x * (0.76 + depthMix * 0.22)
          ),
          sample.y
        );
      }
    }

    if (wire.colorAlpha.a > 0.0 &&
        wire.distance <=
          best.distance +
          max(pixelFootprint(wire.distance) * 0.01, 1e-8)) {
      best = wire;
    }

    let brickInterval = voxelRayBox(
      origin,
      direction,
      brickMin,
      brickMin + vec3<f32>(brickSize)
    );
    t = max(t + baseNudge, brickInterval.y + baseNudge);
  }

  return best;
}

fn voxelDebugWire(
  origin: vec3<f32>,
  direction: vec3<f32>,
  debugFlags: u32
) -> DebugWire {
  let n = f32(voxelConfig.shape.x);
  let pageSize = voxelConfig.originPageSize.w;
  let rootMin = voxelConfig.originPageSize.xyz;
  let rootMax = rootMin + vec3<f32>(n * pageSize);
  let showPages = (debugFlags & 4u) != 0u;
  let showCells = (debugFlags & 8u) != 0u;
  let showRefinedParents = (debugFlags & 128u) != 0u;
  let showRefinedChildren = (debugFlags & 256u) != 0u;
  let showAdaptiveCells = (debugFlags & 1024u) != 0u;
  let hasAdaptiveRefinement = (debugFlags & 64u) != 0u;
  let tint = clamp(
    voxelConfig.tintSurfaceBand.rgb,
    vec3<f32>(0.0),
    vec3<f32>(1.0)
  );

  var best = DebugWire(vec4<f32>(0.0), 1e30);
  if (showPages) {
    let rootSample = voxelBoxWireSample(
      origin,
      direction,
      rootMin,
      rootMax
    );
    if (rootSample.x > 0.0) {
      best = DebugWire(
        vec4<f32>(tint * 0.34, rootSample.x * 0.72),
        rootSample.y
      );
    }
  }

  let interval = voxelRayBox(origin, direction, rootMin, rootMax);
  if (interval.y < max(interval.x, 0.0)) {
    return best;
  }

  let nudge = max(pageSize * 1e-5, 1e-7);
  var t = max(interval.x, 0.0);

  for (var pageStep = 0u; pageStep < 64u; pageStep = pageStep + 1u) {
    if (t > interval.y || t > best.distance) {
      break;
    }

    let pagePoint = origin + direction * min(t + nudge, interval.y);
    let pageCoord = voxelPageCoord(pagePoint);
    if (!voxelCoordInside(pageCoord)) {
      break;
    }

    let entry = voxelPageEntry(pageCoord);
    let exitDelta = voxelPageExitDelta(
      pagePoint,
      direction,
      pageCoord
    );
    let pageExit = min(interval.y, t + max(exitDelta, nudge));

    if (entry != 0u && entry != VOXEL_PAGE_OVERFLOW) {
      let pageMin =
        voxelConfig.originPageSize.xyz
        + vec3<f32>(pageCoord) * pageSize;
      let pageMax = pageMin + vec3<f32>(pageSize);
      var isRefined = false;
      if (hasAdaptiveRefinement &&
          (showRefinedParents || showRefinedChildren || showAdaptiveCells)) {
        isRefined = voxelRefinedChildMask(pageCoord) != 0u;
      }

      if (showPages && !(showRefinedParents && isRefined)) {
        let pageSample = voxelBoxWireSample(
          origin,
          direction,
          pageMin,
          pageMax
        );

        if (
          pageSample.x > 0.0 &&
          pageSample.y < best.distance
        ) {
          best = DebugWire(
            vec4<f32>(tint * 0.72, pageSample.x * 0.78),
            pageSample.y
          );
        }
      }

      if (showRefinedParents && isRefined) {
        let parentSample = voxelBoxWireSample(
          origin, direction, pageMin, pageMax
        );
        if (parentSample.x > 0.0 &&
            parentSample.y < best.distance) {
          best = DebugWire(
            vec4<f32>(tint * 0.82, parentSample.x * 0.76),
            parentSample.y
          );
        }
      }

      if (showRefinedChildren && isRefined) {
        let adaptiveWire = voxelDebugAdaptiveRayWire(
          origin,
          direction,
          pageCoord,
          pageMin,
          pageSize,
          tint,
          false
        );
        if (adaptiveWire.colorAlpha.a > 0.0 &&
            adaptiveWire.distance <=
              best.distance +
              max(pixelFootprint(adaptiveWire.distance) * 0.01, 1e-8)) {
          best = adaptiveWire;
        }
      }

      if (showAdaptiveCells && isRefined) {
        let adaptiveCellWire = voxelDebugAdaptiveRayWire(
          origin,
          direction,
          pageCoord,
          pageMin,
          pageSize,
          tint,
          true
        );
        if (adaptiveCellWire.colorAlpha.a > 0.0 &&
            adaptiveCellWire.distance < best.distance) {
          best = adaptiveCellWire;
        }
      }

      if (showCells) {
        let cellWire = voxelDebugCellWire(
          origin,
          direction,
          pageCoord,
          entry - 1u,
          t,
          pageExit
        );
        if (
          cellWire.colorAlpha.a > 0.0 &&
          cellWire.distance < best.distance
        ) {
          best = cellWire;
        }
      }
    }

    t = pageExit + nudge;
  }

  return best;
}


fn proceduralWave(
  p: vec3<f32>,
  frequency: f32,
  contrast: f32,
  phase: f32
) -> vec3<f32> {
  let phases = vec3<f32>(phase, phase + 2.0943951, phase + 4.1887902);
  let wave = 0.5 + 0.5 * sin(p * frequency + phases);
  let shaped = pow(
    clamp(wave, vec3<f32>(0.0), vec3<f32>(1.0)),
    vec3<f32>(max(contrast, 0.05))
  );
  // Return a multiplicative color factor centered broadly around 1.
  return vec3<f32>(0.30) + shaped * 1.25;
}

fn materialSphereFunction(p: vec3<f32>) -> vec3<f32> {
  let c = config.materialFunctionSphere;
  let n = p / max(length(p), 1e-6);
  let bands = proceduralWave(
    n * max(c.x, 0.01),
    3.14159265,
    max(c.y, 0.05),
    c.w
  );
  let axis = vec3<f32>(0.35) + abs(n) * 1.2;
  return mix(bands, axis, clamp(c.z, 0.0, 1.0));
}

fn materialCubeFunction(p: vec3<f32>) -> vec3<f32> {
  let c = config.materialFunctionCube;
  let q = abs(p);
  let face = q / max(max(q.x, max(q.y, q.z)), 1e-6);
  let bands = proceduralWave(
    p,
    max(c.x, 0.01),
    max(c.y, 0.05),
    c.w
  );
  let edge = vec3<f32>(0.35) + pow(face, vec3<f32>(2.0)) * 1.25;
  return mix(bands, edge, clamp(c.z, 0.0, 1.0));
}

fn materialBunnyFunction(p: vec3<f32>) -> vec3<f32> {
  let c = config.materialFunctionBunny;
  let detail = vec3<f32>(
    sin((p.y + p.z) * max(c.x, 0.01) + c.w),
    sin((p.z + p.x) * max(c.x, 0.01) + c.w + 2.1),
    sin((p.x + p.y) * max(c.x, 0.01) + c.w + 4.2)
  );
  let shaped = pow(
    clamp(0.5 + 0.5 * detail, vec3<f32>(0.0), vec3<f32>(1.0)),
    vec3<f32>(max(c.z, 0.05))
  );
  let spatial = vec3<f32>(0.45) + abs(normalize(p + vec3<f32>(1e-5))) * c.y;
  return mix(vec3<f32>(0.30) + shaped * 1.25, spatial, 0.35);
}

fn materialFractalFunction(p0: vec3<f32>) -> vec3<f32> {
  let c = config.materialFunctionFractal;
  let rawRotationPhase =
    config.fractalRotationVelocity.xyz * config.time;
  let tau = 6.283185307179586;
  let rotationPhase =
    rawRotationPhase - tau * round(rawRotationPhase / tau);
  let rotation = rotateEulerXYZ(
    config.fractalRotationScale.xyz,
    rotationPhase
  );
  let rotationMatrix = rmat(rotation);
  let scale = config.fractalRotationScale.w;
  let scaleMagnitude = max(abs(scale), 1e-4);
  let translation =
    config.fractalTranslationScale.xyz * config.fractalTranslationScale.w;
  let iterations = clamp(config.fractalControl.x, 1u, 64u);

  var p = p0;
  var inverseScale = 1.0;
  var orbit = vec3<f32>(0.0);
  var orbitWeight = 0.0;

  for (var i = 0u; i < iterations; i = i + 1u) {
    p = abs(p * rotationMatrix) * scale - translation;

    // The raw iterate grows approximately as scale^i. Feeding that directly
    // into material color made tiny camera-dependent hit-position errors
    // explode into completely different colors at deep iterations. Normalize
    // every orbit sample back to object-space scale and favor the stable early
    // orbit. The geometry remains full-depth; only material coordinates are
    // conditioned.
    inverseScale = inverseScale / scaleMagnitude;
    let stableOrbit = abs(p) * inverseScale;
    let fi = f32(i + 1u);
    let weight = 1.0 / (fi * fi);
    orbit = orbit + stableOrbit * weight;
    orbitWeight = orbitWeight + weight;
  }

  let source = orbit / max(orbitWeight, 1e-6);
  return proceduralWave(
    source * max(c.x, 0.001),
    max(c.y, 0.001),
    max(c.z, 0.05),
    c.w
  );
}

fn materialFractalBFunction(p0: vec3<f32>) -> vec3<f32> {
  let c = config.materialFunctionFractalB;
  let scale = config.fractalBRotationA.w;
  let scaleMagnitude = max(abs(scale), 1e-4);
  let translation =
    config.fractalBTranslationScale.xyz * config.fractalBTranslationScale.w;
  let qa = fractalBRotationQuaternion(config.fractalBRotationA.xyz);
  let qb = fractalBAlignQuaternion(
    qa,
    fractalBRotationQuaternion(config.fractalBRotationB.xyz)
  );
  let qc = fractalBAlignQuaternion(
    qa,
    fractalBRotationQuaternion(config.fractalBRotationC.xyz)
  );
  let iterations = clamp(config.fractalBControl.x, 1u, 64u);

  var p = p0;
  var inverseScale = 1.0;
  var orbit = vec3<f32>(0.0);
  var branches = vec3<f32>(0.0);
  var orbitWeight = 0.0;

  for (var i = 0u; i < iterations; i = i + 1u) {
    let branch = fractalBBranchWeights(p);
    let blendedRotation = normalize(
      qa * branch.x + qb * branch.y + qc * branch.z
    );
    p =
      abs(fractalBRotateByQuaternion(p, blendedRotation))
      * scale - translation;

    inverseScale = inverseScale / scaleMagnitude;
    let stableOrbit = abs(p) * inverseScale;
    let fi = f32(i + 1u);
    let weight = 1.0 / (fi * fi);
    orbit = orbit + stableOrbit * weight;
    branches = branches + branch * weight;
    orbitWeight = orbitWeight + weight;
  }

  let stableOrbit = orbit / max(orbitWeight, 1e-6);
  let orbitColor = proceduralWave(
    stableOrbit * max(c.x, 0.001),
    max(c.y, 0.001),
    max(c.z, 0.05),
    0.0
  );
  let branchColor =
    vec3<f32>(0.30) +
    (branches / max(orbitWeight, 1e-6)).zxy * 1.25;
  return mix(orbitColor, branchColor, clamp(c.w, 0.0, 1.0));
}

fn materialAsteroidFunction(p0: vec3<f32>) -> vec3<f32> {
  let c = config.materialFunctionAsteroid;
  let rotation = rmat(config.asteroidRotationScale.xyz)
    * config.asteroidRotationScale.w;
  let positionOffset = config.asteroidPositionScale.xyz;
  let positionScale = config.asteroidPositionScale.w;
  let iterations = clamp(config.asteroidControl.x, 1u, 64u);
  var p = p0;
  var field = 0.0;
  var fold = vec3<f32>(0.0);
  var radius = 0.0;
  for (var i = 0u; i < iterations; i = i + 1u) {
    let weight = f32(i + 1u) / f32(iterations);
    p = (p + positionOffset) * rotation;
    p = p * pow(1.0 + weight, config.asteroidFoldWeight.y);
    fold += vec3<f32>(tri0(p.z), tri0(p.y), tri0(p.x));
    fold = fold * rotation;
    radius =
      tri0(tri0(tri0(fold.x) + fold.y) + fold.z)
      * config.asteroidFoldWeight.x
      * config.asteroidFoldWeight.z;
    field += tri0(radius) * weight;
    field *= config.asteroidField.x;
  }
  let radial = length(p0) * max(positionScale, 1e-5);
  let strata = 0.5 + 0.5 * sin(
    radial * max(c.x, 0.01) + field * max(c.y, 0.01)
  );
  let mineral = 0.5 + 0.5 * sin(
    vec3<f32>(fold.x, fold.y, fold.z) * (4.0 + c.z * 24.0)
  );
  let strataColor = vec3<f32>(
    0.45 + strata * 0.85,
    0.38 + strata * 0.60,
    0.30 + strata * 0.42
  );
  let mineralColor = vec3<f32>(0.25) + mineral * 1.15;
  return mix(mineralColor, strataColor, clamp(c.w, 0.0, 1.0));
}

fn materialFunctionColor(worldPosition: vec3<f32>) -> vec3<f32> {
  if (config.materialFunctionControl.x < 0.5) {
    return vec3<f32>(1.0);
  }
  let p = sceneLocalPosition(worldPosition);
  switch config.sourceControl.z {
    case 0u: { return materialSphereFunction(p); }
    case 1u: { return materialCubeFunction(p); }
    case 2u: { return materialBunnyFunction(p); }
    case 3u: { return materialFractalFunction(p); }
    case 4u: { return materialFractalBFunction(p); }
    case 5u: { return materialAsteroidFunction(p); }
    default: { return vec3<f32>(1.0); }
  }
}

fn hash31(p0: vec3<f32>) -> f32 {
  var p = fract(p0 * 0.1031);
  p = p + dot(p, p.yzx + vec3<f32>(33.33));
  return fract((p.x + p.y) * p.z);
}

fn starfield(ray: vec3<f32>) -> vec3<f32> {
  let strength = max(config.lightingExtra.w, 0.0);
  if (strength <= 0.0) { return vec3<f32>(0.0); }

  let count = max(config.starControl.x, 0.0);
  if (count <= 0.0) { return vec3<f32>(0.0); }
  let size = max(config.starControl.y, 0.05);
  let tau = 6.283185307179586;
  let rawRotationPhase = config.starRotationVelocity.xyz * config.time;
  let rotationPhase =
    rawRotationPhase - tau * round(rawRotationPhase / tau);
  let rotatedRay = sceneInverseRotate(ray, rotationPhase);
  let cellScale = 190.0;
  let cell = floor(rotatedRay * cellScale);
  let local = fract(rotatedRay * cellScale) - vec3<f32>(0.5);
  let seed = hash31(cell);
  let seed2 = hash31(cell + vec3<f32>(17.0, 41.0, 73.0));
  let seed3 = hash31(cell + vec3<f32>(91.0, 13.0, 29.0));
  let seed4 = hash31(cell + vec3<f32>(47.0, 83.0, 11.0));

  let rarity = pow(seed2, 4.0);
  let radius = clamp(
    mix(0.075, 0.34, rarity) * size,
    0.035,
    0.49
  );
  let exponent = mix(3.0, 11.0, seed3);
  let core = pow(
    clamp(1.0 - length(local) / max(radius, 1e-4), 0.0, 1.0),
    exponent
  );
  let densityWidth = clamp(0.010 * count, 0.0, 0.12);
  let present = smoothstep(
    1.0 - densityWidth,
    0.9998,
    seed
  );
  let cool = vec3<f32>(0.58, 0.74, 1.0);
  let neutral = vec3<f32>(1.0, 0.96, 0.88);
  let warm = vec3<f32>(1.0, 0.62, 0.38);
  let tint = select(
    mix(cool, neutral, seed4 * 2.0),
    mix(neutral, warm, (seed4 - 0.5) * 2.0),
    seed4 >= 0.5
  );
  let brightness = mix(0.35, 2.6, pow(seed3, 5.0));
  return tint * present * core * strength * brightness;
}

fn background(ray: vec3<f32>) -> vec3<f32> {
  let up = clamp(ray.y * 0.5 + 0.5, 0.0, 1.0);
  let horizon = pow(clamp(1.0 - abs(ray.y), 0.0, 1.0), 4.0);
  let base = mix(
    vec3<f32>(0.008, 0.012, 0.020),
    vec3<f32>(0.028, 0.045, 0.075),
    up
  );
  return base
    + horizon * vec3<f32>(0.018, 0.022, 0.020);
}

fn lightFlare(ray: vec3<f32>) -> vec3<f32> {
  if (!effectEnabled(EFFECT_LIGHT_FLARE)) {
    return vec3<f32>(0.0);
  }
  let toLight = config.light.xyz - activeCameraPosition();
  let lightDistance = length(toLight);
  if (lightDistance <= 1e-6) { return vec3<f32>(0.0); }
  let lightDirection = toLight / lightDistance;
  let size = max(config.hazeColor.w, 1e-4);
  let angularError = max(1.0 - dot(ray, lightDirection), 0.0);
  let flare = exp(-angularError / max(size * size, 1e-7));
  return config.paletteA.rgb * max(config.light.w, 1.0) * flare;
}

fn finishColor(color: vec3<f32>) -> vec3<f32> {
  var result = color * config.atmosphere.z * config.render.y;
  let contrast = max(config.ambientColor.w, 0.0);
  result = (result - vec3<f32>(0.5)) * contrast + vec3<f32>(0.5);
  let gamma = max(config.atmosphere.w, 0.01);
  return pow(max(result, vec3<f32>(0.0)), vec3<f32>(1.0 / gamma));
}

fn shadowProbeScale(_distance: f32) -> f32 {
  // Shadow traversal is a world-space lighting query, not a screen-space
  // reconstruction filter. Camera-footprint scaling made the same shadow
  // change shape as the viewer moved closer or farther away.
  return max(
    max(config.march.x * 4.0, config.march.y * 2.0),
    1e-7
  );
}

fn ambientOcclusion(p: vec3<f32>, n: vec3<f32>, distance: f32) -> f32 {
  let strength = clamp(config.reserved.y, 0.0, 1.0);
  if (strength <= 0.0) {
    return 1.0;
  }

  let base = max(normalEpsilon(distance) * 4.0, 1e-8);
  let footprint = pixelFootprint(distance) * max(config.reserved.z, 0.0);
  let radius = sqrt(base * base + footprint * footprint);

  var occlusion = 0.0;
  var weight = 1.0;

  for (var i = 1u; i <= 5u; i = i + 1u) {
    let fi = f32(i);
    let h = radius * fi * fi;
    let fieldDistance = mapScene(p + n * h).distance;

    // Outside an isolated surface an ideal distance field grows roughly by h.
    // Nearby geometry makes it grow more slowly; accumulate that deficit.
    occlusion = occlusion + max(h - fieldDistance, 0.0) / max(h, 1e-8) * weight;
    weight = weight * 0.55;
  }

  return clamp(1.0 - strength * occlusion, 0.0, 1.0);
}

fn softShadow(
  p: vec3<f32>,
  normal: vec3<f32>,
  lightDirection: vec3<f32>,
  distance: f32
) -> f32 {
  let probeScale = shadowProbeScale(distance);
  let surfaceEnvelope = max(
    max(hitEpsilon(distance), normalEpsilon(distance)),
    probeScale
  );
  // Start beyond the same reconstructed surface envelope used for the primary
  // hit and normal. This prevents the first shadow sample from immediately
  // colliding with the source surface on folded/high-frequency SDFs.
  let origin =
    p
    + normal * surfaceEnvelope * 2.5
    + lightDirection * surfaceEnvelope;
  let maxDistance = length(config.light.xyz - origin);
  let spread = max(config.field.w, 0.0);
  let softnessK = 24.0 / (1.0 + spread * 2.0);

  var t = surfaceEnvelope;
  var visibility = 1.0;

  // Enough iterations to actually reach the light along grazing paths.
  // Spread changes penumbra softness only; it no longer controls traversal
  // distance through a camera-dependent minimum step.
  for (var i = 0u; i < 64u; i = i + 1u) {
    if (t >= maxDistance) {
      break;
    }

    let samplePosition = origin + lightDirection * t;
    let shadowSample = mapScene(samplePosition);
    let fieldDistance = shadowSample.distance;
    let epsilon = surfaceEnvelope;

    if (fieldDistance <= epsilon * 0.5) {
      visibility = 0.0;
      break;
    }

    visibility = min(
      visibility,
      softnessK * fieldDistance / max(t, epsilon)
    );

    // Shadow visibility must not depend on the primary ray's safe-step
    // multiplier. Prefer the rigorous lower bound when the field supplies one;
    // otherwise fall back to the unsigned field distance.
    let conservativeAdvance = select(
      abs(fieldDistance),
      shadowSample.lowerBound,
      shadowSample.lowerBound > 0.0
    );
    let stepLength = clamp(
      conservativeAdvance,
      epsilon,
      max(config.march.w, epsilon)
    );
    t = t + stepLength;
  }

  return clamp(visibility, 0.0, 1.0);
}

const PI: f32 = 3.14159265358979323846;

fn D_GGX(NoH: f32, roughness: f32) -> f32 {
  let a2 = roughness * roughness;
  let f = (NoH * a2 - NoH) * NoH + 1.0;
  return a2 / max(PI * f * f, 1e-7);
}

fn F_Schlick(u: f32, f0: vec3<f32>) -> vec3<f32> {
  let f = pow(1.0 - u, 5.0);
  return vec3<f32>(f) + f0 * (1.0 - f);
}

fn V_SmithGGXCorrelated(NoV: f32, NoL: f32, roughness: f32) -> f32 {
  let a2 = roughness * roughness;
  let GGXL = NoV * sqrt((-NoL * a2 + NoL) * NoL + a2);
  let GGXV = NoL * sqrt((-NoV * a2 + NoV) * NoV + a2);
  return 0.5 / max(GGXV + GGXL, 1e-7);
}

fn bump3y(x: vec3<f32>, yoffset: vec3<f32>) -> vec3<f32> {
  let y = vec3<f32>(1.0) - x * x - yoffset;
  return clamp(y, vec3<f32>(0.0), vec3<f32>(1.0));
}

fn spectralZucconi6(x0: f32) -> vec3<f32> {
  let x = clamp(x0, 0.0, 1.0);
  let c1 = vec3<f32>(3.54585104, 2.93225262, 2.41593945);
  let x1 = vec3<f32>(0.69549072, 0.49228336, 0.27699880);
  let y1 = vec3<f32>(0.02312639, 0.15225084, 0.52607955);
  let c2 = vec3<f32>(3.90307140, 3.21182957, 3.96587128);
  let x2 = vec3<f32>(0.11748627, 0.86755042, 0.66077860);
  let y2 = vec3<f32>(0.84897130, 0.88445281, 0.73949448);
  return bump3y(c1 * (x - x1), y1)
    + bump3y(c2 * (x - x2), y2);
}

fn spectralZucconi6W(w: f32) -> vec3<f32> {
  return spectralZucconi6(clamp((w - 400.0) / 300.0, 0.0, 1.0));
}

fn fieldCurvature(p: vec3<f32>, width: f32) -> f32 {
  let w = max(width, 1e-8);
  let e = vec2<f32>(-1.0, 1.0) * w;
  let t1 = mapScene(p + e.yxx).distance;
  let t2 = mapScene(p + e.xxy).distance;
  let t3 = mapScene(p + e.xyx).distance;
  let t4 = mapScene(p + e.yyy).distance;
  return 0.25 / e.y *
    (t1 + t2 + t3 + t4 - 4.0 * mapScene(p).distance);
}

fn diagnosticGradient(value0: f32) -> vec3<f32> {
  var value = value0;
  if (effectEnabled(DIAGNOSTIC_REVERSE)) {
    value = 1.0 - value;
  }
  value = clamp(
    value * max(config.diagnosticSettings.x, 0.0),
    0.0, 1.0
  );
  value = mix(config.diagnosticSettings.y, config.diagnosticSettings.z, value);
  return spectralZucconi6(clamp(value, 0.0, 1.0));
}

fn shade(
  hit: TraceHit,
  ray: vec3<f32>,
  voxelSurface: bool
) -> vec3<f32> {
  let effort = clamp(f32(hit.steps) / max(config.field.x, 1.0), 0.0, 1.0);

  if (hit.hit == 0u) {
    var sky = vec3<f32>(0.0);
    if (effectEnabled(EFFECT_SKY)) {
      sky = background(ray) + lightFlare(ray);
      if (effectEnabled(EFFECT_FIELD)) {
        sky += config.marchDifficulty.rgb
          * effort
          * max(config.diagnosticSettings.w, 0.0);
      }
    }
    if (effectEnabled(EFFECT_STARS)) {
      sky += starfield(ray);
    }

    if (effectEnabled(DIAGNOSTIC_DEPTH)) {
      return diagnosticGradient(1.0);
    }
    if (effectEnabled(DIAGNOSTIC_COMPUTE)) {
      return diagnosticGradient(effort);
    }
    return finishColor(sky);
  }

  let surfaceNormal = select(
    fieldNormal(hit.position, hit.distance),
    voxelNormal(hit.position),
    voxelSurface
  );
  // Keep the geometric field normal for lighting. Camera-facing normal
  // flipping made the same surface change lighting/color as the camera crossed
  // the tangent plane.
  let n = normalize(surfaceNormal);
  let toLight = config.light.xyz - hit.position;
  let lightDistance = max(length(toLight), 1e-6);
  let l = toLight / lightDistance;
  let v = normalize(-ray);
  let h = normalize(v + l);

  let NoV = clamp(dot(n, v), 0.0, 1.0) + 1e-5;
  let NoL = clamp(dot(n, l), 0.0, 1.0);
  let NoH = clamp(dot(n, h), 0.0, 1.0);
  let LoH = clamp(dot(l, h), 0.0, 1.0);

  var materialColor = select(
    config.paletteB.rgb,
    config.voxelMaterial.rgb,
    voxelSurface
  );
  if (!voxelSurface && config.materialFunctionControl.x >= 0.5) {
    let functionColor = materialFunctionColor(hit.position);
    let weight = clamp(config.materialFunctionControl.y, 0.0, 1.0);
    materialColor *= mix(vec3<f32>(1.0), functionColor, weight);
  }

  let perceptualRoughness = clamp(
    select(config.render.w, config.voxelShading.x, voxelSurface),
    0.045,
    1.0
  );
  let roughness = perceptualRoughness * perceptualRoughness;
  let refractiveIndex = max(
    select(config.paletteB.a, config.voxelMaterial.a, voxelSurface),
    1.0
  );
  let fresnel0 =
    pow((refractiveIndex - 1.0) / (refractiveIndex + 1.0), 2.0);
  let f0 = vec3<f32>(fresnel0);

  let D = D_GGX(NoH, roughness);
  let F = F_Schlick(LoH, f0);
  let V = V_SmithGGXCorrelated(NoV, NoL, roughness);
  let materialEnabled = effectEnabled(EFFECT_MATERIAL);
  let surfaceColor = select(vec3<f32>(1.0), materialColor, materialEnabled);
  let Fr = surfaceColor * ((D * V) * F.x);

  var shadow = 1.0;
  if (!voxelSurface && effectEnabled(EFFECT_SHADOWS)) {
    // Diffuse-off is a full-light diagnostic mode, so shadow evaluation must
    // not switch discontinuously at dot(n,l) == 0. When diffuse is enabled,
    // NoL still suppresses the direct contribution naturally.
    let shadowNormal = select(-n, n, dot(n, l) >= 0.0);
    shadow = softShadow(hit.position, shadowNormal, l, hit.distance);
  }

  // Diffuse controls only directional Lambert response. Material color is a
  // separate layer and appears only when the material feature is enabled.
  let diffuseNoL = select(1.0, NoL, effectEnabled(EFFECT_DIFFUSE));
  var directLobe = surfaceColor * diffuseNoL;
  if (materialEnabled) {
    directLobe += Fr * NoL;
  }

  var direct = vec3<f32>(0.0);
  if (effectEnabled(EFFECT_LIGHT)) {
    direct =
      directLobe
      * max(config.light.w, 0.0)
      * config.paletteA.rgb
      * shadow;
  }

  var ambientContribution = vec3<f32>(0.0);
  if (effectEnabled(EFFECT_AMBIENT_OCCLUSION)) {
    var ao = 1.0;
    if (!voxelSurface && config.reserved.y > 0.0) {
      ao = ambientOcclusion(hit.position, n, hit.distance);
    }
    // Ambient is additive illumination; occlusion modulates that contribution
    // multiplicatively rather than adding another lighting term.
    ambientContribution =
      config.atmosphere.x
      * config.ambientColor.rgb
      * ao;
  }

  var color = direct + ambientContribution;

  if (!voxelSurface && effectEnabled(EFFECT_CURVATURE)) {
    let baseWidth = max(normalEpsilon(hit.distance), 1e-8);
    let footprintWidth =
      pixelFootprint(hit.distance)
      * max(config.lightingExtra.z, 0.0);
    let width = sqrt(
      baseWidth * baseWidth +
      footprintWidth * footprintWidth
    );
    let curvature = abs(fieldCurvature(hit.position, width));
    let lo = min(
      config.lightingExtra.x,
      config.lightingExtra.y
    );
    let hi = max(
      config.lightingExtra.x,
      config.lightingExtra.y
    );
    let normalized = clamp(
      (curvature - lo) / max(hi - lo, 1e-8),
      0.0, 1.0
    );
    let curvatureWeight = config.reserved.w;
    let edge = clamp(
      normalized * abs(curvatureWeight),
      0.0, 1.0
    );
    let curvatureTarget = select(
      vec3<f32>(0.0),
      vec3<f32>(1.0),
      curvatureWeight >= 0.0
    );
    color = mix(color, curvatureTarget, edge);
  }

  if (effectEnabled(EFFECT_HAZE)) {
    let haze =
      1.0 - exp(
        -hit.distance * max(config.atmosphere.y, 0.0)
      );
    color = mix(
      color,
      config.hazeColor.rgb,
      clamp(haze, 0.0, 0.94)
    );
  }

  if (effectEnabled(EFFECT_FIELD)) {
    let fieldColor = select(
      config.marchDifficulty.rgb,
      config.voxelFieldColor.rgb,
      voxelSurface
    );
    let fieldDensity = select(
      config.marchDifficulty.w,
      config.voxelShading.y,
      voxelSurface
    );
    color +=
      fieldColor
      * effort
      * max(fieldDensity, 0.0);
  }

  if (effectEnabled(DIAGNOSTIC_DEPTH)) {
    return diagnosticGradient(
      clamp(
        hit.distance / max(config.farPlane, 1e-6),
        0.0, 1.0
      )
    );
  }
  if (effectEnabled(DIAGNOSTIC_POSITION)) {
    // FOX's reference/encoding world is [-0.5, +0.5]^3. Visualize XYZ
    // directly as RGB so the center is neutral 0.5 and opposing bounds map
    // cleanly to 0/1 instead of wrapping at integer boundaries.
    return clamp(
      hit.position + vec3<f32>(0.5),
      vec3<f32>(0.0),
      vec3<f32>(1.0)
    );
  }
  if (effectEnabled(DIAGNOSTIC_NORMAL)) {
    return n * 0.5 + vec3<f32>(0.5);
  }
  if (effectEnabled(DIAGNOSTIC_COMPUTE)) {
    return diagnosticGradient(effort);
  }

  return finishColor(color);
}

fn cameraRay(uv: vec2<f32>) -> vec3<f32> {
  let size = vec2<f32>(config.resolution);
  let aspect = size.x / max(size.y, 1.0);
  let tanHalfFov = tan(config.fovY * 0.5);
  return normalize(
    config.cameraForward.xyz
    + config.cameraRight.xyz * (uv.x * aspect * tanHalfFov)
    + config.cameraUp.xyz * (uv.y * tanHalfFov)
  );
}

fn navigationCollisionDistance(
  position: vec3<f32>,
  distanceFieldEnabled: bool,
  voxelEnabled: bool
) -> f32 {
  var distance = 1e6;
  if (distanceFieldEnabled) {
    distance = min(distance, mapScene(position).distance);
  }
  if (voxelEnabled) {
    distance = min(distance, voxelSampleWorld(position));
  }
  return distance;
}

fn navigationCollisionNormal(
  position: vec3<f32>,
  normalDistance: f32,
  distanceFieldEnabled: bool,
  voxelEnabled: bool
) -> vec3<f32> {
  var fieldDistance = 1e6;
  var voxelDistance = 1e6;
  if (distanceFieldEnabled) {
    fieldDistance = mapScene(position).distance;
  }
  if (voxelEnabled) {
    voxelDistance = voxelSampleWorld(position);
  }
  if (voxelEnabled && voxelDistance < fieldDistance) {
    return voxelNormal(position);
  }
  return fieldNormal(position, normalDistance);
}

@compute @workgroup_size(1, 1, 1)
fn navigationMain() {
  var position = navigationState.positionClearance.xyz;
  let collisionMask =
    u32(max(navigationRequest.movementCollision.w, 0.0) + 0.5);
  let distanceFieldCollisionEnabled = (collisionMask & 1u) != 0u;
  let voxelCollisionEnabled = (collisionMask & 2u) != 0u;
  let collisionEnabled =
    distanceFieldCollisionEnabled || voxelCollisionEnabled;
  let travelAlpha = clamp(navigationRequest.travelTargetAlpha.w, 0.0, 1.0);

  var remaining = navigationState.remaining.xyz + navigationRequest.movementCollision.xyz;
  if (travelAlpha > 0.0) {
    remaining =
      (navigationRequest.travelTargetAlpha.xyz - position) * travelAlpha;
  }

  let coordinateScale = max(max(abs(position.x), abs(position.y)), max(abs(position.z), 1.0));
  let numericFloor = coordinateScale * 4.7683716e-7;

  if (length(remaining) <= max(numericFloor, 1e-9)) {
    // A scene can translate/rotate/scale *into* a stationary camera.
    // Resolve that penetration even without a movement key or travel command.
    if (collisionEnabled) {
      let radius = max(config.reserved.x, 1e-8);
      let skin = max(config.march.x * 4.0, radius * 0.01);
      let d = navigationCollisionDistance(
        position, distanceFieldCollisionEnabled, voxelCollisionEnabled);
      let clearance = d - radius;
      if (clearance < skin) {
        let normalEpsilon = max(config.march.y, radius * 0.25);
        var normal = navigationCollisionNormal(
          position, normalEpsilon,
          distanceFieldCollisionEnabled, voxelCollisionEnabled);
        if (dot(normal, normal) < 1e-6) {
          normal = vec3<f32>(0.0, 1.0, 0.0);
        }
        let probe = max(normalEpsilon * 2.0, skin * 2.0);
        let plusDistance = navigationCollisionDistance(
          position + normal * probe,
          distanceFieldCollisionEnabled, voxelCollisionEnabled);
        let minusDistance = navigationCollisionDistance(
          position - normal * probe,
          distanceFieldCollisionEnabled, voxelCollisionEnabled);
        if (plusDistance < minusDistance) { normal = -normal; }
        // Cap the response to avoid a sudden jump if a large transformed
        // object entirely engulfs the camera in one frame.
        position += normal * min(max(skin - clearance, 0.0), radius * 4.0);
        navigationState.normalCollision = vec4<f32>(normal, 1.0);
      } else {
        navigationState.normalCollision = vec4<f32>(0.0);
      }
      navigationState.positionClearance = vec4<f32>(
        position,
        navigationCollisionDistance(
          position, distanceFieldCollisionEnabled, voxelCollisionEnabled) -
          radius);
    } else {
      navigationState.normalCollision = vec4<f32>(0.0);
    }
    navigationState.remaining = vec4<f32>(0.0, 0.0, 0.0, travelAlpha);
    return;
  }

  if (!collisionEnabled) {
    position = position + remaining;
    navigationState.positionClearance = vec4<f32>(position, 1e30);
    navigationState.normalCollision = vec4<f32>(0.0);
    navigationState.remaining = vec4<f32>(0.0, 0.0, 0.0, travelAlpha);
    return;
  }

  let radius = max(config.reserved.x, 1e-8);
  let skin = max(max(config.march.x * 4.0, radius * 0.01), numericFloor);

  var collision = 0.0;
  var collisionNormal = vec3<f32>(0.0);
  var clearance = navigationState.positionClearance.w;

  for (var i = 0u; i < 32u; i = i + 1u) {
    let movementLength = length(remaining);
    if (movementLength <= max(numericFloor, 1e-9)) {
      remaining = vec3<f32>(0.0);
      break;
    }

    let surfaceDistance = navigationCollisionDistance(
      position,
      distanceFieldCollisionEnabled,
      voxelCollisionEnabled
    );
    clearance = surfaceDistance - radius;

    if (clearance <= skin) {
      let collisionEpsilon = max(max(config.march.y, radius * 0.25), numericFloor);
      let normalDistance = max(collisionEpsilon / max(config.field.z, 1e-6), 0.0);
      var normal = navigationCollisionNormal(
        position,
        normalDistance,
        distanceFieldCollisionEnabled,
        voxelCollisionEnabled
      );

      let probe = max(collisionEpsilon * 2.0, skin * 2.0);
      let plusDistance = navigationCollisionDistance(
        position + normal * probe,
        distanceFieldCollisionEnabled,
        voxelCollisionEnabled
      );
      let minusDistance = navigationCollisionDistance(
        position - normal * probe,
        distanceFieldCollisionEnabled,
        voxelCollisionEnabled
      );
      if (plusDistance < minusDistance) {
        normal = -normal;
      }

      collision = 1.0;
      collisionNormal = normal;

      let correction = max(skin - clearance, 0.0);
      position = position + normal * correction;

      let inward = min(dot(remaining, normal), 0.0);
      remaining = remaining - normal * inward;

      let slideLength = length(remaining);
      if (slideLength <= max(numericFloor, 1e-9)) {
        remaining = vec3<f32>(0.0);
        break;
      }

      let slideStep = min(slideLength, max(max(radius * 0.25, skin), numericFloor));
      let slideDirection = remaining / slideLength;
      position = position + slideDirection * slideStep;
      remaining = remaining - slideDirection * slideStep;
      continue;
    }

    let direction = remaining / movementLength;
    let safeAdvance = max(clearance * max(config.march.z, 0.01), skin);
    let advance = min(movementLength, safeAdvance);
    position = position + direction * advance;
    remaining = remaining - direction * advance;
  }

  clearance = navigationCollisionDistance(
    position,
    distanceFieldCollisionEnabled,
    voxelCollisionEnabled
  ) - radius;
  navigationState.positionClearance = vec4<f32>(position, clearance);
  navigationState.normalCollision = vec4<f32>(collisionNormal, collision);
  navigationState.remaining = vec4<f32>(remaining, travelAlpha);
}

@compute @workgroup_size(1, 1, 1)
fn pickMain() {
  let direction = cameraRay(pickRequest.uv);
  let hit = traceRay(activeCameraPosition(), direction);

  var normal = vec3<f32>(0.0);
  if (hit.hit != 0u) {
    normal = faceNormalToRay(fieldNormal(hit.position, hit.distance), direction);
  }

  pickResult.info = vec4<u32>(hit.hit, hit.steps, hit.material, 0u);
  pickResult.positionDistance = vec4<f32>(hit.position, hit.distance);
  pickResult.normalField = vec4<f32>(normal, hit.fieldDistance);
}

@compute @workgroup_size(1, 1, 1)
fn sculptPickMain() {
  let direction = cameraRay(pickRequest.uv);
  let hit = traceSculptVoxel(activeCameraPosition(), direction);
  var normal = vec3<f32>(0.0);
  if (hit.hit != 0u) {
    let spacing =
      voxelConfig.originPageSize.w /
      f32(max(voxelConfig.shape.y - 1u, 1u));
    normal = faceNormalToRay(
      voxelSculptNormal(hit.position, spacing * 0.5),
      direction
    );
  }
  pickResult.info = vec4<u32>(hit.hit, hit.steps, hit.material, 0u);
  pickResult.positionDistance = vec4<f32>(hit.position, hit.distance);
  pickResult.normalField = vec4<f32>(normal, hit.fieldDistance);
}


@compute @workgroup_size(64, 1, 1)
fn voxelHierarchyMain(
  @builtin(local_invocation_index) localIndex: u32
) {
  if (localIndex >= 64u) {
    return;
  }

  let mx = localIndex % VOXEL_MACRO_DIM;
  let my = (localIndex / VOXEL_MACRO_DIM) % VOXEL_MACRO_DIM;
  let mz = localIndex /
    (VOXEL_MACRO_DIM * VOXEL_MACRO_DIM);

  let macroCoord = vec3<u32>(mx, my, mz);
  let pageBase = macroCoord * VOXEL_MACRO_PAGE_SPAN;
  var occupied = 0u;

  for (var z = 0u; z < VOXEL_MACRO_PAGE_SPAN; z = z + 1u) {
    for (var y = 0u; y < VOXEL_MACRO_PAGE_SPAN; y = y + 1u) {
      for (var x = 0u; x < VOXEL_MACRO_PAGE_SPAN; x = x + 1u) {
        let pageCoord = pageBase + vec3<u32>(x, y, z);
        let entry = atomicLoad(
          &voxelPages[voxelPageIndex(pageCoord)]
        );
        if (entry != 0u) {
          occupied = 1u;
        }
      }
    }
  }

  voxelMacroOccupancy[localIndex] = occupied;
}

@compute @workgroup_size(64, 1, 1)
fn voxelDirectionalMain(
  @builtin(local_invocation_index) localIndex: u32
) {
  if (localIndex >= 64u) {
    return;
  }

  let mx = localIndex % VOXEL_MACRO_DIM;
  let my = (localIndex / VOXEL_MACRO_DIM) % VOXEL_MACRO_DIM;
  let mz = localIndex /
    (VOXEL_MACRO_DIM * VOXEL_MACRO_DIM);
  let coord = vec3<i32>(
    i32(mx),
    i32(my),
    i32(mz)
  );

  if (voxelMacroOccupancy[localIndex] != 0u) {
    voxelDirectionalSkips[localIndex] = 0u;
    return;
  }

  let xp = voxelDirectionalClearance(
    coord, vec3<i32>(1, 0, 0)
  );
  let xm = voxelDirectionalClearance(
    coord, vec3<i32>(-1, 0, 0)
  );
  let yp = voxelDirectionalClearance(
    coord, vec3<i32>(0, 1, 0)
  );
  let ym = voxelDirectionalClearance(
    coord, vec3<i32>(0, -1, 0)
  );
  let zp = voxelDirectionalClearance(
    coord, vec3<i32>(0, 0, 1)
  );
  let zm = voxelDirectionalClearance(
    coord, vec3<i32>(0, 0, -1)
  );

  voxelDirectionalSkips[localIndex] =
    (xp & 15u) |
    ((xm & 15u) << 4u) |
    ((yp & 15u) << 8u) |
    ((ym & 15u) << 12u) |
    ((zp & 15u) << 16u) |
    ((zm & 15u) << 20u);
}

// The standalone camera XYZ path must NEVER read splatVoxelSource, since
// that shared buffer can still hold an old optical reconstruction or an
// explicitly composited analytic field. Only the voxelize pipeline reads this
// separate binding. Other pipelines continue to use the shared source.
const XYZ_PACKED_DISTANCE_RANGE: f32 = 0.125;

fn xyzStandaloneRead(q: vec3<u32>) -> f32 {
  let bits = xyzIndependentPages[xyzVoxelIndex(q)];
  let weight = bits >> 16u;
  if (weight == 0u) { return 1e6; }
  let signedBits = bitcast<i32>((bits & 0xffffu) << 16u) >> 16;
  return
    f32(signedBits) /
    32767.0 *
    XYZ_PACKED_DISTANCE_RANGE;
}

fn xyzStandaloneSample(p: vec3<f32>) -> FieldSample {
  if (any(p < vec3<f32>(-0.5)) || any(p > vec3<f32>(0.5))) {
    return sampleMake(1e6, 1e6, 1e6, 0u);
  }
  let maxIndex = f32(XYZ_VOXEL_DIM - 1u);
  let q = clamp((p + vec3<f32>(0.5)) * maxIndex,
                vec3<f32>(0.0), vec3<f32>(maxIndex));
  let lower = min(floor(q), vec3<f32>(maxIndex - 1.0));
  let base = vec3<u32>(lower);
  let upper = min(base + vec3<u32>(1u),
                  vec3<u32>(XYZ_VOXEL_DIM - 1u));
  let f = q - lower;
  var weighted = 0.0;
  var support = 0.0;
  for (var z = 0u; z < 2u; z++) {
    for (var y = 0u; y < 2u; y++) {
      for (var x = 0u; x < 2u; x++) {
        let corner = vec3<u32>(
          select(base.x, upper.x, x != 0u),
          select(base.y, upper.y, y != 0u),
          select(base.z, upper.z, z != 0u));
        let d = xyzStandaloneRead(corner);
        if (d >= 5e5) { continue; }
        let wx = select(1.0 - f.x, f.x, x != 0u);
        let wy = select(1.0 - f.y, f.y, y != 0u);
        let wz = select(1.0 - f.z, f.z, z != 0u);
        let w = wx * wy * wz;
        weighted += w * d;
        support += w;
      }
    }
  }
  if (support <= 1e-6) { return sampleMake(1e6, 1e6, 1e6, 0u); }
  let d = weighted / support;
  return sampleMake(d, abs(d), 0.0, 2u);
}

// Source composition happens here, at world-space sample time. Analytic,
// Gaussian and camera TSDF sources may therefore use different source-grid
// resolutions without ever indexing or copying into one another's buffers.
fn voxelSourceSample(p: vec3<f32>) -> FieldSample {
  let conventional = conventionalVoxelSourceSample(p);
  let xyzActive = xyzIndependentPages[XYZ_VOXEL_COUNT] != 0u;
  if (!xyzActive) {
    return conventional;
  }

  let xyz = xyzStandaloneSample(p);
  if (xyz.material == 0u) {
    return conventional;
  }
  if (conventional.material == 0u) {
    return xyz;
  }
  return opUnion(conventional, xyz);
}

// Adaptive refinement resamples the same unified source field used by the
// base brick. Source resolution is independent of hierarchy depth.

// In XYZ-only mode this preserves the high-resolution camera capture instead
// of falling back to the conventional Gaussian/analytic source.
fn adaptiveVoxelSourceSample(p: vec3<f32>) -> FieldSample {
  return voxelSourceSample(p);
}

fn voxelMinimumSurfaceDepth() -> u32 {
  return (voxelConfig.shape.w >> 17u) & 7u;
}

// Two deliberately separate materialization entries: XYZ capture cannot
// accidentally inherit the conventional source branch on the GPU.
fn voxelizePage(
  pageCoord: vec3<u32>, localIndex: u32, xyzOnly: bool
) {
  let n = voxelConfig.shape.x;
  if (pageCoord.x >= n || pageCoord.y >= n || pageCoord.z >= n) {
    return;
  }

  let pageSize = voxelConfig.originPageSize.w;
  let pageIndex = voxelPageIndex(pageCoord);

  if (localIndex == 0u) {
    let pageMin = voxelConfig.originPageSize.xyz + vec3<f32>(pageCoord) * pageSize;
    let center = pageMin + vec3<f32>(pageSize * 0.5);
    var fieldSample = sampleMake(1e6, 1e6, 1e6, 0u);
    if (xyzOnly) {
      fieldSample = xyzStandaloneSample(center);
    } else {
      fieldSample = voxelSourceSample(center);
    }

    // Voxelization consumes only the field contract. It does not know which
    // analytic/procedural provider produced the conservative lower bound.
    let lowerBound = fieldSample.lowerBound;
    let halfDiagonal = pageSize * 0.8660254037844386;
    // Preserve solid negative interiors, not just the surface band.
    var generate = fieldSample.distance < 0.0 || lowerBound <= halfDiagonal + pageSize * 1e-5;
    // Camera-captured XYZ support must allocate a brick even if the optical
    // Gaussian source flag is disabled. Its source page mask is independent
    // of the composed SDF and cannot be reset by a regular Gaussian blit.
    let xyzIndex = XYZ_VOXEL_COUNT + 1u + pageIndex;
    let xyzActive = xyzIndependentPages[XYZ_VOXEL_COUNT] != 0u;
    let xyzPage = xyzActive && xyzIndependentPages[xyzIndex] != 0u;
    // A camera-only scan is a bounded surface, NOT permission to allocate
    // unrelated bricks from an old analytic map or optical Gaussian buffer.
    // The independent page mask is authoritative until another source is
    // explicitly selected for union with it.
    if (xyzOnly) {
      generate = xyzPage;
    } else if (xyzPage) {
      generate = true;
    } else if (splatVoxelEnabled()) {
      // The unified conventional source-grid mask is authoritative for both
      // Gaussian and analytic encodes. Sparse materialization never reaches
      // back into the original providers after source-grid preparation.
      generate = splatPageSupported(pageCoord);
    }

    voxelSharedGenerate = select(0u, 1u, generate);
    voxelSharedBrick = VOXEL_PAGE_OVERFLOW;

    if (generate) {
      let brick = atomicAdd(&voxelBrickCount[0], 1u);
      if (brick < voxelConfig.shape.z) {
        voxelSharedBrick = brick;
        atomicStore(&voxelPages[pageIndex], brick + 1u);
      } else {
        atomicStore(&voxelPages[pageIndex], VOXEL_PAGE_OVERFLOW);
      }
    } else {
      atomicStore(&voxelPages[pageIndex], 0u);
    }
  }

  workgroupBarrier();

  if (voxelSharedGenerate == 0u || voxelSharedBrick == VOXEL_PAGE_OVERFLOW) {
    return;
  }

  let b = voxelConfig.shape.y;
  let sampleMax = f32(b - 1u);
  let pageMin = voxelConfig.originPageSize.xyz + vec3<f32>(pageCoord) * pageSize;

  for (var batch = 0u; batch < 2u; batch = batch + 1u) {
    let sampleIndex = localIndex + batch * 256u;
    if (sampleIndex >= b * b * b) {
      continue;
    }

    let x = sampleIndex % b;
    let y = (sampleIndex / b) % b;
    let z = sampleIndex / (b * b);
    let local = vec3<f32>(f32(x), f32(y), f32(z)) / sampleMax;
    let position = pageMin + local * pageSize;
    if (xyzOnly) {
      voxelDistances[voxelSharedBrick * b * b * b + sampleIndex] =
        xyzStandaloneSample(position).distance;
    } else {
      voxelDistances[voxelSharedBrick * b * b * b + sampleIndex] =
        voxelSourceSample(position).distance;
    }
  }
}

// Selective child-brick classification and compact allocation.
// This mirrors sparse-brick systems: only half-page regions that can contain
// the zero surface and whose coarse interpolation exceeds the error threshold
// receive a physical 8^3 child brick.
@compute @workgroup_size(256, 1, 1)
fn voxelizeMain(
  @builtin(workgroup_id) pageCoord: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32
) {
  voxelizePage(pageCoord, localIndex, false);
}

@compute @workgroup_size(256, 1, 1)
fn xyzVoxelizeMain(
  @builtin(workgroup_id) pageCoord: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32
) {
  // Standalone XYZ materialization. Intentionally does NOT call the
  // conventional voxelizePage helper: its only input is the independent
  // camera-position source and its page support mask.
  let n = voxelConfig.shape.x;
  if (any(pageCoord >= vec3<u32>(n))) { return; }
  let index = voxelPageIndex(pageCoord);
  let supported =
    xyzIndependentPages[XYZ_VOXEL_COUNT] != 0u &&
    xyzIndependentPages[XYZ_VOXEL_COUNT + 1u + index] != 0u;
  if (localIndex == 0u) {
    // Three counters audit the entry point itself, before any page writes.
    // The physical brick counter is element zero.
    atomicAdd(&voxelBrickCount[1], 1u);
    voxelSharedBrick = VOXEL_PAGE_OVERFLOW;
    voxelSharedGenerate = select(0u, 1u, supported);
    if (supported) {
      atomicAdd(&voxelBrickCount[2], 1u);
      let brick = atomicAdd(&voxelBrickCount[0], 1u);
      if (brick < voxelConfig.shape.z) {
        voxelSharedBrick = brick;
        atomicStore(&voxelPages[index], brick + 1u);
      } else {
        atomicStore(&voxelPages[index], VOXEL_PAGE_OVERFLOW);
      }
    } else {
      atomicAdd(&voxelBrickCount[3], 1u);
      atomicStore(&voxelPages[index], 0u);
    }
  }
  workgroupBarrier();
  if (voxelSharedGenerate == 0u || voxelSharedBrick == VOXEL_PAGE_OVERFLOW) {
    return;
  }
  let b = voxelConfig.shape.y;
  let pageSize = voxelConfig.originPageSize.w;
  let pageMin = voxelConfig.originPageSize.xyz + vec3<f32>(pageCoord) * pageSize;
  let samplesPerBrick = b * b * b;
  for (var batch = 0u; batch < 2u; batch++) {
    let sampleIndex = localIndex + batch * 256u;
    if (sampleIndex >= samplesPerBrick) { continue; }
    let localCoord = vec3<f32>(
      f32(sampleIndex % b),
      f32((sampleIndex / b) % b),
      f32(sampleIndex / (b * b))
    ) / f32(max(b - 1u, 1u));
    let p = pageMin + localCoord * pageSize;
    voxelDistances[voxelSharedBrick * samplesPerBrick + sampleIndex] =
      xyzStandaloneSample(p).distance;
  }
}

fn voxelSculptCombine(current: f32, sphere: f32) -> f32 {
  return select(
    max(current, -sphere),
    min(current, sphere),
    voxelSculpt.control.z != 0u
  );
}

@compute @workgroup_size(256, 1, 1)
fn voxelSculptWriteMain(
  @builtin(workgroup_id) pageCoord: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32
) {
  let n = voxelConfig.shape.x;
  if (pageCoord.x >= n || pageCoord.y >= n || pageCoord.z >= n) {
    return;
  }

  let radius = max(voxelSculpt.cursor.w, 0.0);
  if (radius <= 0.0) { return; }

  let pageSize = voxelConfig.originPageSize.w;
  let pageMin =
    voxelConfig.originPageSize.xyz +
    vec3<f32>(pageCoord) * pageSize;
  let pageMax = pageMin + vec3<f32>(pageSize);
  let closest = clamp(voxelSculpt.cursor.xyz, pageMin, pageMax);
  let sampleSpacing =
    pageSize / f32(max(voxelConfig.shape.y - 1u, 1u));
  let overlaps =
    distance(closest, voxelSculpt.cursor.xyz) <=
    radius + sampleSpacing;
  if (!overlaps) { return; }

  let pageIndex = voxelPageIndex(pageCoord);
  if (localIndex == 0u) {
    voxelSharedBrick = VOXEL_PAGE_OVERFLOW;
    voxelSharedGenerate = 0u;

    let entry = atomicLoad(&voxelPages[pageIndex]);
    if (entry != 0u && entry != VOXEL_PAGE_OVERFLOW) {
      voxelSharedBrick = entry - 1u;
      voxelSharedGenerate = 2u;
    } else if (voxelSculpt.control.z != 0u) {
      let brick = atomicAdd(&voxelBrickCount[0], 1u);
      if (brick < voxelConfig.shape.z) {
        voxelSharedBrick = brick;
        voxelSharedGenerate = 1u;
        atomicStore(&voxelPages[pageIndex], brick + 1u);
      }
    }
  }

  workgroupBarrier();

  if (voxelSharedBrick == VOXEL_PAGE_OVERFLOW) {
    return;
  }

  let b = voxelConfig.shape.y;
  let sampleMax = f32(max(b - 1u, 1u));
  for (var batch = 0u; batch < 2u; batch = batch + 1u) {
    let sampleIndex = localIndex + batch * 256u;
    if (sampleIndex >= b * b * b) { continue; }

    let x = sampleIndex % b;
    let y = (sampleIndex / b) % b;
    let z = sampleIndex / (b * b);
    let local =
      vec3<f32>(f32(x), f32(y), f32(z)) / sampleMax;
    let position = pageMin + local * pageSize;
    let sphere =
      length(position - voxelSculpt.cursor.xyz) - radius;

    let offset =
      voxelSharedBrick * b * b * b + sampleIndex;
    var current = voxelDistances[offset];
    if (voxelSharedGenerate == 1u) {
      current = 1e6;
    }

    voxelDistances[offset] = voxelSculptCombine(current, sphere);
  }
}

@compute @workgroup_size(256, 1, 1)
fn voxelSculptRefinedMain(
  @builtin(workgroup_id) groupId: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32
) {
  let slot = groupId.x;
  if (slot >= arrayLength(&voxelRefinedWorklist)) { return; }
  let descriptor = voxelL1Descriptor(slot);
  if (descriptor.w == 0u) { return; }

  let radius = max(voxelSculpt.cursor.w, 0.0);
  if (radius <= 0.0) { return; }
  let brickSize = voxelDeepBrickSize(1u);
  let brickMin = voxelDeepBrickMin(descriptor);
  let brickMax = brickMin + vec3<f32>(brickSize);
  let closest = clamp(voxelSculpt.cursor.xyz, brickMin, brickMax);
  let spacing =
    brickSize / f32(max(voxelConfig.shape.y - 1u, 1u));
  if (distance(closest, voxelSculpt.cursor.xyz) > radius + spacing) {
    return;
  }

  let sampleCount =
    voxelConfig.shape.y * voxelConfig.shape.y * voxelConfig.shape.y;
  for (var batch = 0u; batch < 2u; batch = batch + 1u) {
    let sample = localIndex + batch * 256u;
    if (sample >= sampleCount) { continue; }
    let b = voxelConfig.shape.y;
    let pointCoord = vec3<u32>(
      sample % b,
      (sample / b) % b,
      sample / (b * b)
    );
    let point =
      brickMin +
      vec3<f32>(pointCoord) / f32(max(b - 1u, 1u)) * brickSize;
    let sphere = length(point - voxelSculpt.cursor.xyz) - radius;
    let offset = slot * sampleCount + sample;
    voxelFineDistances[offset] =
      voxelSculptCombine(voxelFineDistances[offset], sphere);
  }
}

@compute @workgroup_size(256, 1, 1)
fn voxelSculptDeepMain(
  @builtin(workgroup_id) groupId: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32
) {
  let slot = groupId.x;
  if (slot >= arrayLength(&voxelDeepDescriptors)) { return; }
  let descriptor = voxelDeepDescriptors[slot];
  if (descriptor.w == 0u || descriptor.z < 2u) { return; }

  let radius = max(voxelSculpt.cursor.w, 0.0);
  if (radius <= 0.0) { return; }
  let brickSize = voxelDeepBrickSize(descriptor.z);
  let brickMin = voxelDeepBrickMin(descriptor);
  let brickMax = brickMin + vec3<f32>(brickSize);
  let closest = clamp(voxelSculpt.cursor.xyz, brickMin, brickMax);
  let spacing =
    brickSize / f32(max(voxelConfig.shape.y - 1u, 1u));
  if (distance(closest, voxelSculpt.cursor.xyz) > radius + spacing) {
    return;
  }

  let sampleCount =
    voxelConfig.shape.y * voxelConfig.shape.y * voxelConfig.shape.y;
  for (var batch = 0u; batch < 2u; batch = batch + 1u) {
    let sample = localIndex + batch * 256u;
    if (sample >= sampleCount) { continue; }
    let b = voxelConfig.shape.y;
    let pointCoord = vec3<u32>(
      sample % b,
      (sample / b) % b,
      sample / (b * b)
    );
    let point =
      brickMin +
      vec3<f32>(pointCoord) / f32(max(b - 1u, 1u)) * brickSize;
    let sphere = length(point - voxelSculpt.cursor.xyz) - radius;
    let offset = slot * sampleCount + sample;
    voxelGrandchildDistances[offset] =
      voxelSculptCombine(voxelGrandchildDistances[offset], sphere);
  }
}

@compute @workgroup_size(64, 1, 1)
fn voxelClassifyRefinementMain(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  let childIndex = id.x;
  let n = voxelConfig.shape.x;
  let pageCount = n * n * n;
  let childCount = pageCount * 8u;
  if (childIndex >= childCount) { return; }

  voxelRefineScores[childIndex] = 0u;

  let pageIndex = childIndex / 8u;
  let childId = childIndex & 7u;
  let entry = atomicLoad(&voxelPages[pageIndex]);
  if (entry == 0u || entry == VOXEL_PAGE_OVERFLOW) { return; }

  let cx = pageIndex % n;
  let cy = (pageIndex / n) % n;
  let cz = pageIndex / (n * n);
  let pageCoord = vec3<i32>(i32(cx), i32(cy), i32(cz));
  let pageSize = voxelConfig.originPageSize.w;
  let halfSize = pageSize * 0.5;
  let pageMin =
    voxelConfig.originPageSize.xyz + vec3<f32>(pageCoord) * pageSize;
  let childCoord = vec3<u32>(
    childId & 1u,
    (childId >> 1u) & 1u,
    (childId >> 2u) & 1u
  );
  let childMin = pageMin + vec3<f32>(childCoord) * halfSize;
  let childCenter = childMin + vec3<f32>(halfSize * 0.5);

  // Conservative surface relevance: if the proven lower bound at the child
  // center exceeds the child cube's circumradius, no zero can be inside it.
  let centerSample = adaptiveVoxelSourceSample(childCenter);
  let childRadius = halfSize * 0.8660254037844386;
  let coarseSpacing =
    pageSize / f32(max(voxelConfig.shape.y - 1u, 1u));
  if (centerSample.lowerBound >
      childRadius + coarseSpacing * 0.25) {
    return;
  }

  var discrepancy = 0.0;
  for (var probe = 0u; probe < 8u; probe = probe + 1u) {
    let fraction = vec3<f32>(
      select(0.25, 0.75, (probe & 1u) != 0u),
      select(0.25, 0.75, (probe & 2u) != 0u),
      select(0.25, 0.75, (probe & 4u) != 0u)
    );
    let point = childMin + fraction * halfSize;
    let exact = adaptiveVoxelSourceSample(point).distance;
    let coarse = voxelSampleBrick(
      entry - 1u, pageCoord, point
    );
    discrepancy = max(
      discrepancy,
      abs(exact - coarse) / coarseSpacing
    );
  }

  let forceSurfaceDetail = voxelMinimumSurfaceDepth() >= 1u;
  if (!forceSurfaceDetail &&
      discrepancy <= voxelConfig.refinement.x) { return; }

  // MAP: encode candidate utility. Surface relevance is strongest when the
  // proven lower bound is near zero; error measures failure of the coarse
  // interpolation; projected importance weakly favors nearby/screen-large
  // regions without starving distant geometry.
  let relevanceRadius = childRadius + coarseSpacing * 0.25;
  let surfaceRelevance = clamp(
    1.0 - centerSample.lowerBound / max(relevanceRadius, 1e-8),
    0.0,
    1.0
  );
  let errorImportance = select(
    clamp(
      discrepancy / max(voxelConfig.refinement.x * 4.0, 1e-4),
      0.0,
      1.0
    ),
    1.0,
    forceSurfaceDetail
  );
  let cameraDistance = length(
    childCenter - navigationState.positionClearance.xyz
  );
  let projectedImportance = clamp(
    (halfSize / max(cameraDistance, halfSize)) * 32.0,
    0.35,
    1.0
  );
  let priority = clamp(
    surfaceRelevance * errorImportance * projectedImportance,
    0.0,
    1.0
  );
  let score = max(
    1u,
    min(255u, u32(round(priority * 254.0)) + 1u)
  );

  voxelRefineScores[childIndex] = score;
  atomicAdd(&voxelRefineHistogram[score], 1u);
  atomicAdd(&voxelRefinedCount[0], 1u);
}

@compute @workgroup_size(256, 1, 1)
fn voxelBuildRefinementMain(
  @builtin(workgroup_id) groupId: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32
) {
  let slot = groupId.x;
  let encodedChild = voxelRefinedWorklist[slot];
  if (encodedChild == 0u) { return; }
  let childIndex = encodedChild - 1u;
  let entry = voxelRefinedChildren[childIndex];
  if (entry != slot + 1u) { return; }

  let n = voxelConfig.shape.x;
  let pageIndex = childIndex / 8u;
  let childId = childIndex & 7u;
  let b = voxelConfig.shape.y;
  let cx = pageIndex % n;
  let cy = (pageIndex / n) % n;
  let cz = pageIndex / (n * n);
  let pageMin =
    voxelConfig.originPageSize.xyz +
    vec3<f32>(f32(cx), f32(cy), f32(cz)) *
    voxelConfig.originPageSize.w;
  let halfSize = voxelConfig.originPageSize.w * 0.5;
  let childCoord = vec3<u32>(
    childId & 1u,
    (childId >> 1u) & 1u,
    (childId >> 2u) & 1u
  );
  let childMin = pageMin + vec3<f32>(childCoord) * halfSize;

  for (var batch = 0u; batch < 2u; batch = batch + 1u) {
    let sample = localIndex + batch * 256u;
    if (sample >= b * b * b) { continue; }
    let pointCoord = vec3<u32>(
      sample % b,
      (sample / b) % b,
      sample / (b * b)
    );
    let point =
      childMin +
      vec3<f32>(pointCoord) / f32(b - 1u) * halfSize;
    voxelFineDistances[
      slot * b * b * b + sample
    ] = adaptiveVoxelSourceSample(point).distance;
  }
}

// LEVEL 2: score quarter-page grandchildren only beneath resident L1 bricks.
@compute @workgroup_size(64, 1, 1)
fn voxelClassifyGrandchildMain(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  let candidateIndex = id.x;
  let parentSlot = candidateIndex / 8u;
  let grandchildId = candidateIndex & 7u;
  voxelGrandchildScores[candidateIndex] = 0u;

  let encodedChild = voxelRefinedWorklist[parentSlot];
  if (encodedChild == 0u) { return; }
  let childIndex = encodedChild - 1u;
  let n = voxelConfig.shape.x;
  let pageIndex = childIndex / 8u;
  let childId = childIndex & 7u;
  let cx = pageIndex % n;
  let cy = (pageIndex / n) % n;
  let cz = pageIndex / (n * n);
  let pageCoord = vec3<i32>(i32(cx), i32(cy), i32(cz));

  let pageSize = voxelConfig.originPageSize.w;
  let halfSize = pageSize * 0.5;
  let quarterSize = pageSize * 0.25;
  let pageMin =
    voxelConfig.originPageSize.xyz + vec3<f32>(pageCoord) * pageSize;
  let childCoord = vec3<u32>(
    childId & 1u,
    (childId >> 1u) & 1u,
    (childId >> 2u) & 1u
  );
  let childMin = pageMin + vec3<f32>(childCoord) * halfSize;
  let grandchildCoord = vec3<u32>(
    grandchildId & 1u,
    (grandchildId >> 1u) & 1u,
    (grandchildId >> 2u) & 1u
  );
  let grandchildMin =
    childMin + vec3<f32>(grandchildCoord) * quarterSize;
  let grandchildCenter = grandchildMin + vec3<f32>(quarterSize * 0.5);

  let centerSample = adaptiveVoxelSourceSample(grandchildCenter);
  let grandchildRadius = quarterSize * 0.8660254037844386;
  let fineSpacing =
    halfSize / f32(max(voxelConfig.shape.y - 1u, 1u));
  if (centerSample.lowerBound >
      grandchildRadius + fineSpacing * 0.25) {
    return;
  }

  // L2 ranking deliberately decouples eligibility from score scale. A zero
  // threshold is useful for analysis, but must not saturate every nonzero
  // residual to the same score. Measure residual magnitude and variation in
  // units of the resident L1 sample spacing instead.
  let centerFine = voxelSampleFine(parentSlot, pageCoord, grandchildCenter);
  let centerResidual =
    (centerSample.distance - centerFine) / fineSpacing;
  var discrepancy = abs(centerResidual);
  var residualMin = centerResidual;
  var residualMax = centerResidual;
  var minAbsDistance = abs(centerSample.distance);
  for (var probe = 0u; probe < 8u; probe = probe + 1u) {
    let fraction = vec3<f32>(
      select(0.25, 0.75, (probe & 1u) != 0u),
      select(0.25, 0.75, (probe & 2u) != 0u),
      select(0.25, 0.75, (probe & 4u) != 0u)
    );
    let point = grandchildMin + fraction * quarterSize;
    let exact = adaptiveVoxelSourceSample(point).distance;
    let fine = voxelSampleFine(parentSlot, pageCoord, point);
    let residual = (exact - fine) / fineSpacing;
    discrepancy = max(discrepancy, abs(residual));
    residualMin = min(residualMin, residual);
    residualMax = max(residualMax, residual);
    minAbsDistance = min(minAbsDistance, abs(exact));
  }

  let forceSurfaceDetail = voxelMinimumSurfaceDepth() >= 2u;
  if (!forceSurfaceDetail &&
      discrepancy <= voxelConfig.refinement.x) { return; }

  let relevanceRadius = grandchildRadius + fineSpacing * 0.25;
  let conservativeSurface = clamp(
    1.0 - centerSample.lowerBound / max(relevanceRadius, 1e-8),
    0.0, 1.0
  );

  // Direct distance samples are a much sharper indication that this quarter
  // brick is actually near the zero surface. Retain a conservative floor so
  // sparsely sampled crossings are still eligible rather than disappearing.
  let sampledSurface = clamp(
    1.0 - minAbsDistance /
      max(grandchildRadius * 0.75, fineSpacing),
    0.0, 1.0
  );
  let surfaceImportance = max(
    sampledSurface,
    conservativeSurface * 0.25
  );

  // Absolute residual catches systematic L1 error; residual span favors
  // rapidly changing error, which is the signal for high-frequency detail
  // that a second level is best at recovering. Neither term depends on the
  // user threshold, so threshold=0 remains well ranked.
  let residualSpan = residualMax - residualMin;
  let errorImportance =
    discrepancy / (discrepancy + 0.20);
  let variationImportance =
    residualSpan / (residualSpan + 0.35);
  var detailImportance = clamp(
    errorImportance * 0.65 + variationImportance * 0.35,
    0.0, 1.0
  );
  if (forceSurfaceDetail) {
    detailImportance = 1.0;
  }

  let cameraDistance = length(
    grandchildCenter - navigationState.positionClearance.xyz
  );
  let projectedImportance = clamp(
    (quarterSize / max(cameraDistance, quarterSize)) * 64.0,
    0.35, 1.0
  );

  // Squaring detail importance makes the finite L2 budget concentrate on the
  // strongest under-resolved regions instead of painting the whole surface.
  let priority = clamp(
    surfaceImportance *
    detailImportance * detailImportance *
    projectedImportance,
    0.0, 1.0
  );
  let score = max(
    1u,
    min(255u, u32(round(priority * 254.0)) + 1u)
  );

  voxelGrandchildScores[candidateIndex] = score;
  atomicAdd(&voxelGrandchildHistogram[score], 1u);
  atomicAdd(&voxelGrandchildCount[0], 1u);
}

@compute @workgroup_size(256, 1, 1)
fn voxelBuildGrandchildMain(
  @builtin(workgroup_id) groupId: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32
) {
  let slot = groupId.x;
  let encodedCandidate = voxelGrandchildWorklist[slot];
  if (encodedCandidate == 0u) { return; }
  let candidateIndex = encodedCandidate - 1u;
  let entry = voxelGrandchildLookup[candidateIndex];
  if (entry != slot + 1u) { return; }

  let parentSlot = candidateIndex / 8u;
  let grandchildId = candidateIndex & 7u;
  let encodedChild = voxelRefinedWorklist[parentSlot];
  if (encodedChild == 0u) { return; }
  let childIndex = encodedChild - 1u;

  let n = voxelConfig.shape.x;
  let pageIndex = childIndex / 8u;
  let childId = childIndex & 7u;
  let b = voxelConfig.shape.y;
  let cx = pageIndex % n;
  let cy = (pageIndex / n) % n;
  let cz = pageIndex / (n * n);
  let pageMin =
    voxelConfig.originPageSize.xyz +
    vec3<f32>(f32(cx), f32(cy), f32(cz)) *
    voxelConfig.originPageSize.w;
  let halfSize = voxelConfig.originPageSize.w * 0.5;
  let quarterSize = voxelConfig.originPageSize.w * 0.25;
  let childCoord = vec3<u32>(
    childId & 1u,
    (childId >> 1u) & 1u,
    (childId >> 2u) & 1u
  );
  let childMin = pageMin + vec3<f32>(childCoord) * halfSize;
  let grandchildCoord = vec3<u32>(
    grandchildId & 1u,
    (grandchildId >> 1u) & 1u,
    (grandchildId >> 2u) & 1u
  );
  let grandchildMin =
    childMin + vec3<f32>(grandchildCoord) * quarterSize;

  for (var batch = 0u; batch < 2u; batch = batch + 1u) {
    let sample = localIndex + batch * 256u;
    if (sample >= b * b * b) { continue; }
    let pointCoord = vec3<u32>(
      sample % b,
      (sample / b) % b,
      sample / (b * b)
    );
    let point =
      grandchildMin +
      vec3<f32>(pointCoord) / f32(b - 1u) * quarterSize;
    voxelGrandchildDistances[
      slot * b * b * b + sample
    ] = adaptiveVoxelSourceSample(point).distance;
  }
}

@compute @workgroup_size(64, 1, 1)
fn voxelBuildGrandchildTreeMain(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  let parentSlot = id.x;
  if (parentSlot >= arrayLength(&voxelRefinedWorklist)) { return; }

  var mask = 0u;
  var baseEntry = 0u;
  let lookupBase = parentSlot * 8u;
  for (var child = 0u; child < 8u; child = child + 1u) {
    let entry = voxelGrandchildLookup[lookupBase + child];
    if (entry != 0u) {
      if (baseEntry == 0u) { baseEntry = entry; }
      mask = mask | (1u << child);
    }
  }

  let n = voxelConfig.shape.x;
  let pageCount = n * n * n;
  voxelRefinedNodes[pageCount + parentSlot] =
    vec2<u32>(mask, baseEntry);
}

@compute @workgroup_size(64, 1, 1)
fn voxelClassifyDeepMain(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  let candidateIndex = id.x;
  let parentSlot = candidateIndex / 8u;
  let childId = candidateIndex & 7u;
  if (candidateIndex >= arrayLength(&voxelGrandchildScores)) { return; }
  voxelGrandchildScores[candidateIndex] = 0u;

  let depth = voxelDeepBuild.depth;
  if (depth < 2u || depth > VOXEL_MAX_REFINEMENT_DEPTH) { return; }
  let parentDepth = depth - 1u;
  let parent = voxelDeepParentDescriptor(
    parentSlot, parentDepth, voxelDeepBuild.sourceBase
  );
  if (parent.w == 0u || parent.z != parentDepth) { return; }

  let descriptor = voxelChildDescriptor(parent, childId);
  let brickSize = voxelDeepBrickSize(depth);
  let brickMin = voxelDeepBrickMin(descriptor);
  let brickCenter = brickMin + vec3<f32>(brickSize * 0.5);
  let centerSample = adaptiveVoxelSourceSample(brickCenter);

  let parentSize = voxelDeepBrickSize(parentDepth);
  let parentSpacing =
    parentSize / f32(max(voxelConfig.shape.y - 1u, 1u));
  let brickRadius = brickSize * 0.8660254037844386;
  if (centerSample.lowerBound >
      brickRadius + parentSpacing * 0.25) {
    return;
  }

  let pageCoord = voxelPageCoordFromIndex(parent.x);
  var centerParent = 0.0;
  if (parentDepth == 1u) {
    centerParent = voxelSampleFine(
      parentSlot, pageCoord, brickCenter
    );
  } else {
    centerParent = voxelSampleDeepWorld(
      voxelDeepBuild.sourceBase + parentSlot,
      parent,
      brickCenter
    );
  }

  let centerResidual =
    (centerSample.distance - centerParent) / parentSpacing;
  var discrepancy = abs(centerResidual);
  var residualMin = centerResidual;
  var residualMax = centerResidual;
  var minAbsDistance = abs(centerSample.distance);

  for (var probe = 0u; probe < 8u; probe = probe + 1u) {
    let fraction = vec3<f32>(
      select(0.25, 0.75, (probe & 1u) != 0u),
      select(0.25, 0.75, (probe & 2u) != 0u),
      select(0.25, 0.75, (probe & 4u) != 0u)
    );
    let point = brickMin + fraction * brickSize;
    let exact = adaptiveVoxelSourceSample(point).distance;
    var parentValue = 0.0;
    if (parentDepth == 1u) {
      parentValue = voxelSampleFine(parentSlot, pageCoord, point);
    } else {
      parentValue = voxelSampleDeepWorld(
        voxelDeepBuild.sourceBase + parentSlot,
        parent,
        point
      );
    }
    let residual = (exact - parentValue) / parentSpacing;
    discrepancy = max(discrepancy, abs(residual));
    residualMin = min(residualMin, residual);
    residualMax = max(residualMax, residual);
    minAbsDistance = min(minAbsDistance, abs(exact));
  }

  let forceSurfaceDetail = voxelMinimumSurfaceDepth() >= depth;
  if (!forceSurfaceDetail &&
      discrepancy <= voxelConfig.refinement.x) { return; }

  let relevanceRadius = brickRadius + parentSpacing * 0.25;
  let conservativeSurface = clamp(
    1.0 - centerSample.lowerBound / max(relevanceRadius, 1e-8),
    0.0, 1.0
  );
  let sampledSurface = clamp(
    1.0 - minAbsDistance /
      max(brickRadius * 0.75, parentSpacing),
    0.0, 1.0
  );
  let surfaceImportance = max(
    sampledSurface,
    conservativeSurface * 0.25
  );
  let residualSpan = residualMax - residualMin;
  let errorImportance =
    discrepancy / (discrepancy + 0.20);
  let variationImportance =
    residualSpan / (residualSpan + 0.35);
  var detailImportance = clamp(
    errorImportance * 0.65 + variationImportance * 0.35,
    0.0, 1.0
  );
  if (forceSurfaceDetail) {
    detailImportance = 1.0;
  }
  let cameraDistance = length(
    brickCenter - config.cameraPosition.xyz
  );
  let projectedScale = f32(1u << min(depth + 4u, 10u));
  let projectedImportance = clamp(
    (brickSize / max(cameraDistance, brickSize)) * projectedScale,
    0.35, 1.0
  );
  let priority = clamp(
    surfaceImportance *
    detailImportance * detailImportance *
    projectedImportance,
    0.0, 1.0
  );
  let score = max(
    1u,
    min(255u, u32(round(priority * 254.0)) + 1u)
  );

  voxelGrandchildScores[candidateIndex] = score;
  atomicAdd(&voxelGrandchildHistogram[score], 1u);
  atomicAdd(&voxelGrandchildCount[0], 1u);
}

@compute @workgroup_size(256, 1, 1)
fn voxelBuildDeepMain(
  @builtin(workgroup_id) groupId: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32
) {
  let slot = groupId.x;
  let encodedCandidate = voxelGrandchildWorklist[slot];
  if (encodedCandidate == 0u) { return; }
  let candidateIndex = encodedCandidate - 1u;
  let entry = voxelGrandchildLookup[candidateIndex];
  if (entry != slot + 1u) { return; }

  let depth = voxelDeepBuild.depth;
  let parentDepth = depth - 1u;
  let parentSlot = candidateIndex / 8u;
  let childId = candidateIndex & 7u;
  let parent = voxelDeepParentDescriptor(
    parentSlot, parentDepth, voxelDeepBuild.sourceBase
  );
  if (parent.w == 0u || parent.z != parentDepth) { return; }

  let descriptor = voxelChildDescriptor(parent, childId);
  let targetSlot = voxelDeepBuild.targetBase + slot;
  if (targetSlot >= arrayLength(&voxelDeepDescriptors)) { return; }
  if (localIndex == 0u) {
    voxelDeepDescriptors[targetSlot] = descriptor;
  }

  let b = voxelConfig.shape.y;
  let brickSize = voxelDeepBrickSize(depth);
  let brickMin = voxelDeepBrickMin(descriptor);
  for (var batch = 0u; batch < 2u; batch = batch + 1u) {
    let sample = localIndex + batch * 256u;
    if (sample >= b * b * b) { continue; }
    let pointCoord = vec3<u32>(
      sample % b,
      (sample / b) % b,
      sample / (b * b)
    );
    let point =
      brickMin +
      vec3<f32>(pointCoord) / f32(b - 1u) * brickSize;
    voxelGrandchildDistances[
      targetSlot * b * b * b + sample
    ] = adaptiveVoxelSourceSample(point).distance;
  }
}

@compute @workgroup_size(64, 1, 1)
fn voxelBuildDeepTreeMain(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  let parentSlot = id.x;
  let depth = voxelDeepBuild.depth;
  let parentDepth = depth - 1u;
  let parentCapacity = select(
    VOXEL_DEEP_LEVEL_CAPACITY,
    VOXEL_L1_SLOT_CAPACITY,
    parentDepth == 1u
  );
  if (parentSlot >= parentCapacity) { return; }
  let parent = voxelDeepParentDescriptor(
    parentSlot, parentDepth, voxelDeepBuild.sourceBase
  );
  if (parent.w == 0u || parent.z != parentDepth) { return; }

  var mask = 0u;
  var baseEntry = 0u;
  let lookupBase = parentSlot * 8u;
  for (var child = 0u; child < 8u; child = child + 1u) {
    let relativeEntry = voxelGrandchildLookup[lookupBase + child];
    if (relativeEntry != 0u) {
      let globalEntry = voxelDeepBuild.targetBase + relativeEntry;
      if (baseEntry == 0u) { baseEntry = globalEntry; }
      mask = mask | (1u << child);
    }
  }

  let n = voxelConfig.shape.x;
  let pageCount = n * n * n;
  var nodeIndex = pageCount + parentSlot;
  if (parentDepth > 1u) {
    nodeIndex =
      pageCount +
      VOXEL_L1_SLOT_CAPACITY +
      voxelDeepBuild.sourceBase +
      parentSlot;
  }
  voxelRefinedNodes[nodeIndex] = vec2<u32>(mask, baseEntry);
}

// TREE: collapse the sparse child lookup into recursive parent metadata.
// The mask says which logical children exist; baseEntry is the first selected
// physical child slot as slot+1. Prefix allocation makes each parent's selected
// children contiguous and child-index ordered.
@compute @workgroup_size(64, 1, 1)
fn voxelBuildRefinementTreeMain(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  let pageIndex = id.x;
  let n = voxelConfig.shape.x;
  let pageCount = n * n * n;
  if (pageIndex >= pageCount) { return; }

  var mask = 0u;
  var baseEntry = 0u;
  let childBase = pageIndex * 8u;
  for (var child = 0u; child < 8u; child = child + 1u) {
    let entry = voxelRefinedChildren[childBase + child];
    if (entry != 0u) {
      if (baseEntry == 0u) { baseEntry = entry; }
      mask = mask | (1u << child);
    }
  }
  voxelRefinedNodes[pageIndex] = vec2<u32>(mask, baseEntry);
}

@compute @workgroup_size(8, 8, 1)
fn voxelFieldMain(
  @builtin(global_invocation_id) id: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32
) {
  if (localIndex == 0u) {
    atomicStore(&voxelWorkRays, 0u);
    atomicStore(&voxelWorkSteps, 0u);
    atomicStore(&voxelWorkHits, 0u);
    atomicStore(&voxelWorkMacroSkips, 0u);
  }
  workgroupBarrier();

  let inBounds =
    id.x < config.resolution.x &&
    id.y < config.resolution.y;

  var useVoxel = false;
  var hit = TraceHit(
    0u, 0u, 0u, 0u, 0.0, 0.0, vec3<f32>(0.0)
  );
  var analyticHit = TraceHit(
    0u, 0u, 0u, 0u, 0.0, 0.0, vec3<f32>(0.0)
  );
  var color = vec3<f32>(0.0);

  if (inBounds) {
    let size = vec2<f32>(config.resolution);
    let pixel = vec2<f32>(id.xy) + vec2<f32>(0.5);
    var uv = pixel / size * 2.0 - 1.0;
    uv.y = -uv.y;

    let direction = cameraRay(uv);
    let cameraPosition = activeCameraPosition();
    let debugFlags = voxelConfig.shape.w;
    let mode = debugFlags & 3u;
    useVoxel =
      mode == 1u ||
      (mode == 2u && id.x >= config.resolution.x / 2u);

    if (config.sourceControl.x != 0u) {
      analyticHit = traceRay(cameraPosition, direction);
    } else {
      analyticHit = TraceHit(
        0u, 0u, 0u, 0u,
        config.farPlane,
        1e6,
        cameraPosition + direction * config.farPlane
      );
    }
    hit = analyticHit;
    var voxelSurface = false;
    if (useVoxel) {
      let voxelHit = traceVoxel(cameraPosition, direction);
      atomicAdd(&voxelWorkRays, 1u);
      atomicAdd(&voxelWorkSteps, voxelHit.steps);
      atomicAdd(&voxelWorkHits, voxelHit.hit);
      atomicAdd(&voxelWorkMacroSkips, voxelHit._pad);

      if (mode == 1u && config.sourceControl.x != 0u) {
        // Normal combined rendering: analytic SDF and encoded voxels share
        // one compositor and the nearest actual surface wins. The previous
        // unconditional voxel assignment made encoded geometry draw in front
        // of nearer analytic surfaces.
        let voxelWins =
          voxelHit.hit != 0u &&
          (
            analyticHit.hit == 0u ||
            voxelHit.distance < analyticHit.distance
          );
        if (voxelWins) {
          hit = voxelHit;
          voxelSurface = true;
        }
      } else {
        // Split-comparison mode intentionally shows the selected representation
        // for each half of the screen rather than compositing them.
        hit = voxelHit;
        voxelSurface = voxelHit.hit != 0u;
      }
    }

    color = shade(hit, direction, voxelSurface);
    color = sculptCursorOverlay(
      color, cameraPosition, direction, hit.distance, hit.hit
    );
    if ((debugFlags & 1420u) != 0u) {
      let wire = voxelDebugWire(
        cameraPosition,
        direction,
        debugFlags
      );
      if (wire.colorAlpha.a > 0.0) {
        let depthEpsilon =
          max(
            pixelFootprint(max(wire.distance, 0.0)) * 2.0,
            1e-6
          );
        let wireVisible =
          hit.hit == 0u ||
          wire.distance <= hit.distance + depthEpsilon;
        let adaptiveWiresEnabled =
          (debugFlags & 1408u) != 0u;
        let showHiddenWires =
          (debugFlags & 512u) != 0u;
        if (wireVisible) {
          color = mix(
            color,
            wire.colorAlpha.rgb,
            wire.colorAlpha.a
          );
        } else if (adaptiveWiresEnabled && showHiddenWires) {
          // Debug-only X-ray mode. Keep hidden edges visible at reduced
          // contrast, including when analytic rendering obscures the
          // refined cache. Unchecking X-ray restores strict depth culling.
          color = mix(
            color,
            wire.colorAlpha.rgb * 0.62,
            wire.colorAlpha.a * 0.72
          );
        }
      }
    }

    textureStore(
      outputTexture,
      vec2<i32>(id.xy),
      vec4<f32>(color, 1.0)
    );
    let rayForward = max(dot(direction, config.cameraForward.xyz), 1e-6);
    // Shared compositor depth must match the actually visible field
    // surface. Scene guides, splats, particles and fluids all consume this
    // depth; using analyticHit here made the grid draw over voxel/TSDF hits.
    let depth = select(
      config.farPlane,
      hit.distance * rayForward,
      hit.hit != 0u
    );
    textureStore(
      fieldDepthTexture,
      vec2<i32>(id.xy),
      vec4<f32>(depth, 0.0, 0.0, 0.0)
    );
  }

  workgroupBarrier();
  if (localIndex == 0u) {
    atomicAdd(
      &voxelTraversalStats[0],
      atomicLoad(&voxelWorkRays)
    );
    atomicAdd(
      &voxelTraversalStats[1],
      atomicLoad(&voxelWorkSteps)
    );
    atomicAdd(
      &voxelTraversalStats[2],
      atomicLoad(&voxelWorkHits)
    );
    atomicAdd(
      &voxelTraversalStats[3],
      atomicLoad(&voxelWorkMacroSkips)
    );
  }
}

@compute @workgroup_size(8, 8, 1)
fn fieldMain(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= config.resolution.x || id.y >= config.resolution.y) {
    return;
  }

  let size = vec2<f32>(config.resolution);
  let pixel = vec2<f32>(id.xy) + vec2<f32>(0.5);
  var uv = pixel / size * 2.0 - 1.0;
  uv.y = -uv.y;

  let direction = cameraRay(uv);
  let cameraPosition = activeCameraPosition();
  var hit = TraceHit(
    0u, 0u, 0u, 0u,
    config.farPlane,
    1e6,
    cameraPosition + direction * config.farPlane
  );
  if (config.sourceControl.x != 0u) {
    hit = traceRay(cameraPosition, direction);
  }
  let color = shade(hit, direction, false);
  textureStore(outputTexture, vec2<i32>(id.xy), vec4<f32>(color, 1.0));
  let rayForward = max(dot(direction, config.cameraForward.xyz), 1e-6);
  let depth = select(
    config.farPlane,
    hit.distance * rayForward,
    hit.hit != 0u
  );
  textureStore(
    fieldDepthTexture,
    vec2<i32>(id.xy),
    vec4<f32>(depth, 0.0, 0.0, 0.0)
  );
}

@group(0) @binding(58) var<storage, read_write> particleCellOffsets: array<u32>;

fn particleHash(value: u32) -> u32 {
  var x = value;
  x = x ^ (x >> 16u);
  x = x * 0x7feb352du;
  x = x ^ (x >> 15u);
  x = x * 0x846ca68bu;
  x = x ^ (x >> 16u);
  return x;
}

fn particleRandom01(value: u32) -> f32 {
  return f32(particleHash(value) & 0x00ffffffu) / 16777216.0;
}

fn particleAgentIdentity(position: vec3<f32>) -> vec4<f32> {
  let extent = max(
    particleConfig.volumeMax.xyz - particleConfig.volumeMin.xyz,
    vec3<f32>(1e-6)
  );
  let normalizedPosition = clamp(
    (position - particleConfig.volumeMin.xyz) / extent,
    vec3<f32>(0.0),
    vec3<f32>(1.0)
  );

  // Continuous irrational projection: nearby world-space positions receive
  // related intrinsic identities without collapsing onto an index hash.
  let hue = fract(dot(
    normalizedPosition,
    vec3<f32>(0.754877666, 0.569840296, 0.438447187)
  ));
  return vec4<f32>(spectralZucconi6(hue), 0.0);
}

fn particleCellCoord(position: vec3<f32>) -> vec3<u32> {
  let extent = max(
    particleConfig.volumeMax.xyz - particleConfig.volumeMin.xyz,
    vec3<f32>(1e-6)
  );
  let center =
    (particleConfig.volumeMin.xyz + particleConfig.volumeMax.xyz) * 0.5;
  let local = (position - center) / extent;

  // Rotate only the locality encoding frame. The host supplies a
  // low-discrepancy unit quaternion, so successive locality rebuilds sample
  // SO(3) rather than drifting through neighboring orientations.
  let q = normalize(particleConfig.encodingRotation);
  let qv = q.xyz;
  let twiceCross = 2.0 * cross(qv, local);
  let rotated =
    local + q.w * twiceCross + cross(qv, twiceCross);

  // Smallest isotropic enclosing scale for the rotated unit cube. This avoids
  // clipping cube corners into the outer cells while preserving cubic cells.
  let x = q.x;
  let y = q.y;
  let z = q.z;
  let w = q.w;
  let xx = x * x;
  let yy = y * y;
  let zz = z * z;
  let xy = x * y;
  let xz = x * z;
  let yz = y * z;
  let wx = w * x;
  let wy = w * y;
  let wz = w * z;
  let row0 = vec3<f32>(
    1.0 - 2.0 * (yy + zz),
    2.0 * (xy - wz),
    2.0 * (xz + wy)
  );
  let row1 = vec3<f32>(
    2.0 * (xy + wz),
    1.0 - 2.0 * (xx + zz),
    2.0 * (yz - wx)
  );
  let row2 = vec3<f32>(
    2.0 * (xz - wy),
    2.0 * (yz + wx),
    1.0 - 2.0 * (xx + yy)
  );
  let rowExtent = vec3<f32>(
    dot(abs(row0), vec3<f32>(1.0)),
    dot(abs(row1), vec3<f32>(1.0)),
    dot(abs(row2), vec3<f32>(1.0))
  );
  let enclosingScale = max(max(rowExtent.x, rowExtent.y), rowExtent.z);
  let unit = clamp(
    rotated / max(enclosingScale, 1e-6) + vec3<f32>(0.5),
    vec3<f32>(0.0),
    vec3<f32>(0.999999)
  );
  return vec3<u32>(floor(unit * f32(PARTICLE_CELL_DIM)));
}

fn particleCellIndex(coord: vec3<u32>) -> u32 {
  // The prefix-sum compaction stage doubles as a spatial sort. Interleave
  // the six bits of each 64^3 cell coordinate so adjacent output ranges
  // follow a Morton/Z curve rather than raster-order slabs.
  var x = coord.x & 0x3fu;
  var y = coord.y & 0x3fu;
  var z = coord.z & 0x3fu;

  x = (x | (x << 12u)) & 0x000003ffu;
  x = (x | (x << 10u)) & 0x000f801fu;
  x = (x | (x << 4u)) & 0x00e181c3u;
  x = (x | (x << 2u)) & 0x03248649u;
  x = (x | (x << 2u)) & 0x09249249u;

  y = (y | (y << 12u)) & 0x000003ffu;
  y = (y | (y << 10u)) & 0x000f801fu;
  y = (y | (y << 4u)) & 0x00e181c3u;
  y = (y | (y << 2u)) & 0x03248649u;
  y = (y | (y << 2u)) & 0x09249249u;

  z = (z | (z << 12u)) & 0x000003ffu;
  z = (z | (z << 10u)) & 0x000f801fu;
  z = (z | (z << 4u)) & 0x00e181c3u;
  z = (z | (z << 2u)) & 0x03248649u;
  z = (z | (z << 2u)) & 0x09249249u;

  return x | (y << 1u) | (z << 2u);
}

fn particleQ18Axis(axis: u32) -> vec3<f32> {
  let a = 0.5257311121191336;
  let b = 0.8506508083520399;
  let axes = array<vec3<f32>, 6>(
    vec3<f32>( a,  b, 0.0),
    vec3<f32>( b, 0.0,  a),
    vec3<f32>(0.0,  a,  b),
    vec3<f32>(-a,  b, 0.0),
    vec3<f32>( b, 0.0, -a),
    vec3<f32>(0.0, -a,  b)
  );
  return axes[axis];
}

fn particleQ18Phase(axis: u32) -> f32 {
  // Optional independent six-axis phase experiment. Rigid SO(3) locality
  // rotation is controlled separately by encodingRotation.
  if ((particleConfig.renderControl.z & PARTICLE_Q18_PHASE_SHIFT) == 0u) {
    return 0.0;
  }
  let n = f32(particleConfig.renderControl.y) + 0.5;
  let rates = array<f32, 6>(
    0.7548776662466928,
    0.5698402909980534,
    0.4301597090019469,
    0.3247179572447462,
    0.2451223337533074,
    0.1850373752486396
  );
  return fract(n * rates[axis]) - 0.5;
}

fn particleInverseGray6(value: u32) -> u32 {
  var binary = value & 63u;
  binary = binary ^ (binary >> 1u);
  binary = binary ^ (binary >> 2u);
  binary = binary ^ (binary >> 4u);
  return binary & 63u;
}

fn particleHilbertIndexFromAxes(
  inputAxes: array<u32, 6>,
  dim: u32,
  bits: u32
) -> u32 {
  var axes = inputAxes;
  var q = 1u << (bits - 1u);

  // John Skilling's AxesToTranspose transform.
  while (q > 1u) {
    let p = q - 1u;
    for (var axis = 0u; axis < dim; axis = axis + 1u) {
      if ((axes[axis] & q) != 0u) {
        axes[0] = axes[0] ^ p;
      } else {
        let t = (axes[0] ^ axes[axis]) & p;
        axes[0] = axes[0] ^ t;
        axes[axis] = axes[axis] ^ t;
      }
    }
    q = q >> 1u;
  }

  for (var axis = 1u; axis < dim; axis = axis + 1u) {
    axes[axis] = axes[axis] ^ axes[axis - 1u];
  }

  var t = 0u;
  q = 1u << (bits - 1u);
  while (q > 1u) {
    if ((axes[dim - 1u] & q) != 0u) {
      t = t ^ (q - 1u);
    }
    q = q >> 1u;
  }
  for (var axis = 0u; axis < dim; axis = axis + 1u) {
    axes[axis] = axes[axis] ^ t;
  }

  // Pack the transposed Hilbert bits in the convention Skilling describes:
  // X[0] contributes the most-significant bit in each bit-plane, followed
  // by X[1]...X[n-1], then the next lower bit-plane.
  var index = 0u;
  for (var step = 0u; step < bits; step = step + 1u) {
    let bit = bits - step - 1u;
    for (var axis = 0u; axis < dim; axis = axis + 1u) {
      index = (index << 1u) | ((axes[axis] >> bit) & 1u);
    }
  }
  return index;
}

fn particleMoore3Index(coord: vec3<u32>) -> u32 {
  // Canonical 3D Moore construction: eight oriented order-5 Hilbert copies
  // arranged around the cyclic 3-bit Gray traversal. The resulting 18-bit
  // path visits all 64^3 cells once and its final cell is adjacent to its first.
  let topCell =
    ((coord.x >> 5u) & 1u) |
    (((coord.y >> 5u) & 1u) << 1u) |
    (((coord.z >> 5u) & 1u) << 2u);
  let copy = particleInverseGray6(topCell) & 7u;
  let mask = 31u;
  let x = coord.x & mask;
  let y = coord.y & mask;
  let z = coord.z & mask;
  var canonical = vec3<u32>(x, y, z);

  switch copy {
    case 0u: {
      canonical = vec3<u32>(x, y, mask - z);
    }
    case 1u: {
      canonical = vec3<u32>(y, x, mask - z);
    }
    case 2u: {
      canonical = vec3<u32>(y, x, mask - z);
    }
    case 3u: {
      canonical = vec3<u32>(mask - x, mask - y, mask - z);
    }
    case 4u: {
      canonical = vec3<u32>(x, mask - y, z);
    }
    case 5u: {
      canonical = vec3<u32>(mask - y, x, z);
    }
    case 6u: {
      canonical = vec3<u32>(mask - y, x, z);
    }
    case 7u: {
      canonical = vec3<u32>(mask - x, y, z);
    }
    default: {}
  }

  var axes = array<u32, 6>(
    canonical.x, canonical.y, canonical.z, 0u, 0u, 0u
  );
  let localRank = particleHilbertIndexFromAxes(axes, 3u, 5u);
  return (copy << 15u) | localRank;
}

fn particleQ18Coordinates(position: vec3<f32>) -> array<u32, 6> {
  let extent = max(
    particleConfig.volumeMax.xyz - particleConfig.volumeMin.xyz,
    vec3<f32>(1e-6)
  );
  let center =
    (particleConfig.volumeMin.xyz + particleConfig.volumeMax.xyz) * 0.5;
  var local = (position - center) / extent;

  let q = normalize(particleConfig.encodingRotation);
  let qv = q.xyz;
  let twiceCross = 2.0 * cross(qv, local);
  local = local + q.w * twiceCross + cross(qv, twiceCross);

  let halfProjectionSpan = 0.6881909602355868;
  var coordinate: array<u32, 6>;
  for (var axis = 0u; axis < 6u; axis = axis + 1u) {
    let projected = dot(local, particleQ18Axis(axis));
    let bin = clamp(
      ((projected / halfProjectionSpan) * 0.5 + 0.5) * 8.0 +
        particleQ18Phase(axis),
      0.0,
      7.999999
    );
    coordinate[axis] = u32(floor(bin));
  }
  return coordinate;
}

fn particleQ18Index(position: vec3<f32>, grayOrder: bool) -> u32 {
  let coordinate = particleQ18Coordinates(position);

  // Interlace one bit from every golden coordinate at each scale. Group zero
  // is the finest bit plane; group two is the coarsest, matching Q18 storage.
  var key = 0u;
  for (var level = 0u; level < 3u; level = level + 1u) {
    var child = 0u;
    for (var axis = 0u; axis < 6u; axis = axis + 1u) {
      child = child |
        (((coordinate[axis] >> level) & 1u) << axis);
    }
    let rankedChild = select(
      child,
      particleInverseGray6(child),
      grayOrder
    );
    key = key | (rankedChild << (level * 6u));
  }
  return key;
}

fn particleLocalityIndex(position: vec3<f32>) -> u32 {
  let mode = particleConfig.renderControl.w;
  let cubeCoord = particleCellCoord(position);
  let cubeMorton = particleCellIndex(cubeCoord);
  if (mode == 0u) {
    return cubeMorton;
  }
  if (mode == 1u) {
    return particleQ18Index(position, false);
  }
  if (mode == 2u) {
    return particleQ18Index(position, true);
  }
  if (mode == 3u) {
    var cubeAxes = array<u32, 6>(
      cubeCoord.x, cubeCoord.y, cubeCoord.z, 0u, 0u, 0u
    );
    return particleHilbertIndexFromAxes(cubeAxes, 3u, 6u);
  }
  if (mode == 4u) {
    return particleHilbertIndexFromAxes(
      particleQ18Coordinates(position),
      6u,
      3u
    );
  }
  if (mode == 5u) {
    return particleMoore3Index(cubeCoord);
  }
  return cubeMorton;
}

var<workgroup> localityDebugScan: array<u32, 256>;
var<workgroup> localityDebugGroupScan: array<u32, 1024>;

@compute @workgroup_size(256)
fn particleLocalityDebugInitRepresentatives(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  if (id.x >= 262144u) { return; }
  let base = id.x * 4u;
  atomicStore(&localityDebugCellHeads[base], 0u);
  atomicStore(&localityDebugCellHeads[base + 1u], 0u);
  atomicStore(&localityDebugCellHeads[base + 2u], 0u);
  atomicStore(&localityDebugCellHeads[base + 3u], 0u);
  localityDebugCellOffsets[id.x] = 0u;
}

@compute @workgroup_size(256)
fn particleLocalityDebugBuildVolumeMain(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  let index = id.x;
  if (index >= 262144u) { return; }
  let coord = vec3<u32>(
    index & 63u,
    (index >> 6u) & 63u,
    (index >> 12u) & 63u
  );
  let unit = (vec3<f32>(coord) + vec3<f32>(0.5)) / 64.0;
  let position = mix(
    particleConfig.volumeMin.xyz,
    particleConfig.volumeMax.xyz,
    unit
  );
  let key = particleLocalityIndex(position);
  let base = key * 4u;
  atomicAdd(&localityDebugCellHeads[base], coord.x);
  atomicAdd(&localityDebugCellHeads[base + 1u], coord.y);
  atomicAdd(&localityDebugCellHeads[base + 2u], coord.z);
  atomicAdd(&localityDebugCellHeads[base + 3u], 1u);
}

@compute @workgroup_size(256)
fn particleLocalityDebugScanCells(
  @builtin(global_invocation_id) id: vec3<u32>,
  @builtin(local_invocation_index) lane: u32,
  @builtin(workgroup_id) group: vec3<u32>
) {
  let sampleCount = atomicLoad(&localityDebugCellHeads[id.x * 4u + 3u]);
  let count = select(0u, 1u, sampleCount > 0u);
  localityDebugScan[lane] = count;
  workgroupBarrier();
  for (var offset = 1u; offset < 256u; offset *= 2u) {
    var previous = 0u;
    if (lane >= offset) {
      previous = localityDebugScan[lane - offset];
    }
    workgroupBarrier();
    localityDebugScan[lane] += previous;
    workgroupBarrier();
  }
  localityDebugCellOffsets[id.x] = localityDebugScan[lane] - count;
  if (lane == 255u) {
    localityDebugCellOffsets[262144u + group.x] = localityDebugScan[lane];
  }
}

@compute @workgroup_size(256)
fn particleLocalityDebugScanGroups(
  @builtin(local_invocation_index) lane: u32
) {
  var original: array<u32, 4>;
  for (var batch = 0u; batch < 4u; batch++) {
    let i = lane + batch * 256u;
    original[batch] = localityDebugCellOffsets[262144u + i];
    localityDebugGroupScan[i] = original[batch];
  }
  workgroupBarrier();
  for (var offset = 1u; offset < 1024u; offset *= 2u) {
    var previous: array<u32, 4>;
    for (var batch = 0u; batch < 4u; batch++) {
      let i = lane + batch * 256u;
      previous[batch] = 0u;
      if (i >= offset) {
        previous[batch] = localityDebugGroupScan[i - offset];
      }
    }
    workgroupBarrier();
    for (var batch = 0u; batch < 4u; batch++) {
      localityDebugGroupScan[lane + batch * 256u] += previous[batch];
    }
    workgroupBarrier();
  }
  for (var batch = 0u; batch < 4u; batch++) {
    let i = lane + batch * 256u;
    localityDebugCellOffsets[262144u + i] =
      localityDebugGroupScan[i] - original[batch];
  }
}

@compute @workgroup_size(256)
fn particleLocalityDebugCombineCells(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  let start =
    localityDebugCellOffsets[id.x] +
    localityDebugCellOffsets[262144u + id.x / 256u];
  localityDebugCellOffsets[id.x] = start;
}

@compute @workgroup_size(256)
fn particleLocalityDebugScatterVolumeMain(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  let key = id.x;
  if (key >= 262144u) { return; }
  let sampleCount = atomicLoad(&localityDebugCellHeads[key * 4u + 3u]);
  if (sampleCount == 0u) { return; }
  localityDebugVolumeOrder[localityDebugCellOffsets[key]] = key;
}

@compute @workgroup_size(1)
fn particleLocalityDebugFinalizeDraw() {
  let last = 262143u;
  let lastOccupied = select(
    0u,
    1u,
    atomicLoad(&localityDebugCellHeads[last * 4u + 3u]) > 0u
  );
  let occupiedCount = localityDebugCellOffsets[last] + lastOccupied;
  localityDebugDrawIndirect[0] =
    select((occupiedCount - 1u) * 2u, 0u, occupiedCount < 2u);
  localityDebugDrawIndirect[1] = 1u;
  localityDebugDrawIndirect[2] = 0u;
  localityDebugDrawIndirect[3] = 0u;
}

fn particleLocalityDebugMortonPosition(address: u32) -> vec3<f32> {
  var coord = vec3<u32>(0u);
  for (var bit = 0u; bit < 6u; bit = bit + 1u) {
    coord.x = coord.x | (((address >> (bit * 3u)) & 1u) << bit);
    coord.y = coord.y | (((address >> (bit * 3u + 1u)) & 1u) << bit);
    coord.z = coord.z | (((address >> (bit * 3u + 2u)) & 1u) << bit);
  }
  var position =
    (vec3<f32>(coord) + vec3<f32>(0.5)) / 64.0 - vec3<f32>(0.5);

  let q = normalize(particleConfig.encodingRotation);
  let x = q.x;
  let y = q.y;
  let z = q.z;
  let w = q.w;
  let xx = x * x;
  let yy = y * y;
  let zz = z * z;
  let xy = x * y;
  let xz = x * z;
  let yz = y * z;
  let wx = w * x;
  let wy = w * y;
  let wz = w * z;
  let row0 = vec3<f32>(
    1.0 - 2.0 * (yy + zz),
    2.0 * (xy - wz),
    2.0 * (xz + wy)
  );
  let row1 = vec3<f32>(
    2.0 * (xy + wz),
    1.0 - 2.0 * (xx + zz),
    2.0 * (yz - wx)
  );
  let row2 = vec3<f32>(
    2.0 * (xz - wy),
    2.0 * (yz + wx),
    1.0 - 2.0 * (xx + yy)
  );
  let rowExtent = vec3<f32>(
    dot(abs(row0), vec3<f32>(1.0)),
    dot(abs(row1), vec3<f32>(1.0)),
    dot(abs(row2), vec3<f32>(1.0))
  );
  let enclosingScale = max(max(rowExtent.x, rowExtent.y), rowExtent.z);
  position = position * enclosingScale;

  let inverseQv = -q.xyz;
  let twiceCross = 2.0 * cross(inverseQv, position);
  position =
    position + q.w * twiceCross + cross(inverseQv, twiceCross);
  return position;
}

fn particleLocalityDebugQ18Position(address: u32) -> vec3<f32> {
  var coordinate: array<u32, 6>;
  for (var axis = 0u; axis < 6u; axis = axis + 1u) {
    var value = 0u;
    for (var level = 0u; level < 3u; level = level + 1u) {
      value = value |
        (((address >> (level * 6u + axis)) & 1u) << level);
    }
    coordinate[axis] = value;
  }

  // The six golden axes form a tight frame: A^T A = 2I. Therefore the
  // least-squares inverse of six projected coordinates is exactly 1/2 A^T.
  let halfProjectionSpan = 0.6881909602355868;
  var position = vec3<f32>(0.0);
  for (var axis = 0u; axis < 6u; axis = axis + 1u) {
    let projected =
      (((f32(coordinate[axis]) + 0.5 - particleQ18Phase(axis)) / 8.0) -
        0.5) * 2.0 * halfProjectionSpan;
    position = position + particleQ18Axis(axis) * projected * 0.5;
  }

  // The encoder rotates world -> Q18 frame. Decode back to world/debug space.
  let q = normalize(particleConfig.encodingRotation);
  let inverseQv = -q.xyz;
  let twiceCross = 2.0 * cross(inverseQv, position);
  return position + q.w * twiceCross + cross(inverseQv, twiceCross);
}

fn particleLocalityDebugProject(position: vec3<f32>) -> vec4<f32> {
  let cy = 0.7648421873;
  let sy = 0.6442176872;
  let cx = 0.9004471024;
  let sx = 0.4349655341;
  let yawed = vec3<f32>(
    cy * position.x + sy * position.z,
    position.y,
    -sy * position.x + cy * position.z
  );
  let viewed = vec3<f32>(
    yawed.x,
    cx * yawed.y - sx * yawed.z,
    sx * yawed.y + cx * yawed.z
  );
  let depth = viewed.z + 2.15;
  let perspective = 1.45 / max(depth, 0.35);
  return vec4<f32>(
    viewed.x * perspective,
    viewed.y * perspective,
    clamp(depth / 4.0, 0.0, 1.0),
    1.0
  );
}

struct ParticleLocalityDebugVertexOut {
  @builtin(position) position: vec4<f32>,
  @location(0) color: vec3<f32>,
};

@vertex
fn particleLocalityDebugVertex(
  @builtin(vertex_index) vertexIndex: u32
) -> ParticleLocalityDebugVertexOut {
  let address = min(vertexIndex, 262143u);
  let mode = particleLocalityDebugConfig.control.x;
  var position = particleLocalityDebugMortonPosition(address);
  if (mode != 0u) {
    position = particleLocalityDebugQ18Position(address);
    position = position * 0.72;
  }

  let t = f32(address) / 262143.0;
  var out: ParticleLocalityDebugVertexOut;
  out.position = particleLocalityDebugProject(position);
  out.color = spectralZucconi6(t);
  return out;
}

@fragment
fn particleLocalityDebugFragment(
  input: ParticleLocalityDebugVertexOut
) -> @location(0) vec4<f32> {
  return vec4<f32>(input.color * 0.92 + vec3<f32>(0.03), 0.24);
}

struct ParticleLocalityWorldVertexOut {
  @builtin(position) position: vec4<f32>,
  @location(0) colorAlpha: vec4<f32>,
  @location(1) viewDepth: f32,
};

fn particleLocalityWorldProject(
  world: vec3<f32>,
  colorAlpha: vec4<f32>,
  valid: bool
) -> ParticleLocalityWorldVertexOut {
  var out: ParticleLocalityWorldVertexOut;
  if (!valid) {
    out.position = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    out.colorAlpha = vec4<f32>(0.0);
    out.viewDepth = -1.0;
    return out;
  }

  let relative = world - activeCamera.positionClearance.xyz;
  let viewDepth = dot(relative, config.cameraForward.xyz);
  let tanY = max(tan(config.fovY * 0.5), 1e-6);
  let aspect =
    f32(config.resolution.x) / max(f32(config.resolution.y), 1.0);
  out.position = vec4<f32>(
    dot(relative, config.cameraRight.xyz) / (tanY * aspect),
    dot(relative, config.cameraUp.xyz) / tanY,
    viewDepth * 0.5,
    viewDepth
  );
  out.colorAlpha = colorAlpha;
  out.viewDepth = viewDepth;
  return out;
}

@vertex
fn particleLocalityWorldVertex(
  @builtin(vertex_index) vertexIndex: u32
) -> ParticleLocalityWorldVertexOut {
  let curveKind = particleLocalityDebugConfig.control.y;
  let maxAddressGap = max(particleLocalityDebugConfig.control.z, 1u);
  let segment = vertexIndex >> 1u;
  let endpoint = vertexIndex & 1u;

  var world = vec3<f32>(0.0);
  var key = 0u;
  var otherKey = 0u;
  var valid = true;

  if (curveKind == 0u) {
    let slot = min(segment + endpoint, 262143u);
    let otherSlot = min(segment + (1u - endpoint), 262143u);
    key = localityDebugVolumeOrderRead[slot];
    otherKey = localityDebugVolumeOrderRead[otherSlot];
    let statsBase = key * 4u;
    let sampleCount = localityDebugCellStatsRead[statsBase + 3u];
    valid = sampleCount > 0u;
    if (valid) {
      let meanCoord = vec3<f32>(
        f32(localityDebugCellStatsRead[statsBase]),
        f32(localityDebugCellStatsRead[statsBase + 1u]),
        f32(localityDebugCellStatsRead[statsBase + 2u])
      ) / f32(sampleCount);
      let unit = (meanCoord + vec3<f32>(0.5)) / 64.0;
      world = mix(
        particleConfig.volumeMin.xyz,
        particleConfig.volumeMax.xyz,
        unit
      );
    }
  } else {
    let count = particleConfig.control.x;
    if (count < 2u || segment >= count - 1u) {
      valid = false;
    } else {
      let slot = segment + endpoint;
      let otherSlot = segment + (1u - endpoint);
      let index = particleDebugOrder[slot];
      let otherIndex = particleDebugOrder[otherSlot];
      valid =
        index < count &&
        otherIndex < count &&
        particleDebugStates[index].positionRadius.w > 0.0 &&
        particleDebugStates[otherIndex].positionRadius.w > 0.0;
      if (valid) {
        world = particleDebugStates[index].positionRadius.xyz;
        key = particleDebugSortedKeys[slot];
        otherKey = particleDebugSortedKeys[otherSlot];
      }
    }
  }

  let gap = select(otherKey - key, key - otherKey, key > otherKey);
  valid = valid && gap > 0u && gap <= maxAddressGap;
  let t = f32(key) / 262143.0;
  let spectral = spectralZucconi6(t);
  let addressColor = spectral * 0.92 + vec3<f32>(0.06);
  let colorAlpha = select(
    vec4<f32>(addressColor, 0.58),
    vec4<f32>(addressColor, 0.92),
    curveKind != 0u
  );
  return particleLocalityWorldProject(world, colorAlpha, valid);
}

@fragment
fn particleLocalityWorldFragment(
  input: ParticleLocalityWorldVertexOut
) -> @location(0) vec4<f32> {
  if (input.viewDepth <= max(config.nearPlane, 0.00001)) {
    discard;
  }
  return input.colorAlpha;
}

fn particleCollisionSample(position: vec3<f32>) -> vec2<f32> {
  let mask = particleConfig.control.y;
  var distance = 1e6;
  var safe = 1e6;

  if ((mask & 1u) != 0u) {
    let fieldSample = mapScene(position);
    distance = min(distance, fieldSample.distance);
    safe = min(safe, fieldSample.lowerBound);
  }

  if ((mask & 2u) != 0u) {
    let voxelDistance = voxelSampleWorld(position);
    distance = min(distance, voxelDistance);
    safe = min(safe, max(voxelDistance, 0.0) * 0.5);
  }

  return vec2<f32>(distance, safe);
}

fn particleCollisionNormal(position: vec3<f32>, epsilon: f32) -> vec3<f32> {
  let ex = vec3<f32>(epsilon, 0.0, 0.0);
  let ey = vec3<f32>(0.0, epsilon, 0.0);
  let ez = vec3<f32>(0.0, 0.0, epsilon);
  let gradient = vec3<f32>(
    particleCollisionSample(position + ex).x -
      particleCollisionSample(position - ex).x,
    particleCollisionSample(position + ey).x -
      particleCollisionSample(position - ey).x,
    particleCollisionSample(position + ez).x -
      particleCollisionSample(position - ez).x
  );
  let magnitude = length(gradient);
  return select(
    vec3<f32>(0.0, 1.0, 0.0),
    gradient / max(magnitude, 1e-8),
    magnitude > 1e-8
  );
}

fn particleSurfaceGraphEqualization(
  index: u32,
  position: vec3<f32>,
  particleRadius: f32,
  guidanceState: vec4<f32>
) -> vec3<f32> {
  let strength = max(particleConfig.flow.w, 0.0);
  if (strength <= 0.0 || guidanceState.w >= 0.0) {
    return vec3<f32>(0.0);
  }

  let axis = particleSafeDirection(guidanceState.xyz);
  if (dot(axis, axis) <= 1e-12) { return vec3<f32>(0.0); }

  // Negative w is a tag written by particleSurfaceAttraction after simulation:
  // -(surfaceError + epsilon). Positive w remains the graph neighbor count.
  let surfaceError = max(-guidanceState.w - 1e-6, 0.0);
  let neighborRadius = max(
    particleConfig.shapeTime.y,
    particleRadius * 4.0
  );
  let nearBand = max(neighborRadius * 0.65, particleRadius * 6.0);
  let proximity = 1.0 - smoothstep(
    particleRadius * 1.5,
    nearBand,
    surfaceError
  );
  if (proximity <= 1e-4) { return vec3<f32>(0.0); }

  let targetSpacing = max(
    particleConfig.graphDynamics.w,
    particleRadius * 2.5
  );
  let influenceRadius = min(
    neighborRadius,
    max(targetSpacing * 1.5, particleRadius * 3.0)
  );
  let requested = max(
    min(particleConfig.control.z, PARTICLE_NEIGHBOR_SLOTS),
    1u
  );
  let base = index * PARTICLE_NEIGHBOR_SLOTS;
  var force = vec3<f32>(0.0);
  var found = 0u;

  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    if (slot >= requested) { break; }
    let neighbor = particleNeighborIndexAt(base + slot);
    if (
      neighbor == PARTICLE_EMPTY ||
      neighbor == index ||
      neighbor >= particleConfig.control.x ||
      particleStates[neighbor].positionRadius.w <= 0.0
    ) {
      continue;
    }

    let delta = particleStates[neighbor].positionRadius.xyz - position;
    var tangentDelta = delta - axis * dot(delta, axis);
    var tangentDistance = length(tangentDelta);
    if (tangentDistance >= influenceRadius) { continue; }

    if (tangentDistance <= 1e-6) {
      let lo = min(index, neighbor);
      let hi = max(index, neighbor);
      let seed = particleHash((lo * 1664525u) ^ (hi * 1013904223u));
      let raw = vec3<f32>(
        particleRandom01(seed + 17u) * 2.0 - 1.0,
        particleRandom01(seed + 43u) * 2.0 - 1.0,
        particleRandom01(seed + 71u) * 2.0 - 1.0
      );
      tangentDelta = raw - axis * dot(raw, axis);
      let pairDirection = particleSafeDirection(tangentDelta);
      if (dot(pairDirection, pairDirection) <= 1e-12) { continue; }
      let pairSign = select(-1.0, 1.0, index < neighbor);
      tangentDelta = pairDirection * pairSign;
      tangentDistance = 0.0;
    }

    let tangentDirection = particleSafeDirection(tangentDelta);
    if (dot(tangentDirection, tangentDirection) <= 1e-12) { continue; }
    let compression = clamp(
      (influenceRadius - tangentDistance) /
        max(influenceRadius, 1e-6),
      0.0,
      1.0
    );
    force = force - tangentDirection * compression * compression;
    found = found + 1u;
  }

  if (found > 0u) {
    force = force / f32(found);
  }
  return particleClampMagnitude(
    force * strength * proximity * 0.75,
    strength * 0.75
  );
}

fn particleSurfaceAttraction(
  index: u32,
  position: vec3<f32>,
  particleRadius: f32
) -> vec3<f32> {
  let strength = max(particleConfig.flow.w, 0.0);
  if (strength <= 0.0) { return vec3<f32>(0.0); }

  let sample = mapScene(position);
  let distance = sample.distance;
  let surfaceError = abs(distance);

  // Search a meaningful fraction of the simulation volume. The previous
  // implementation only probed at ~neighbor-radius scale, which remained
  // trapped inside the fractal field's large derivative basins.
  let volumeExtent =
    particleConfig.volumeMax.xyz - particleConfig.volumeMin.xyz;
  let minExtent = max(
    min(volumeExtent.x, min(volumeExtent.y, volumeExtent.z)),
    particleRadius * 16.0
  );
  let searchMaximum = max(
    minExtent * 0.35,
    max(particleConfig.shapeTime.y * 8.0, particleRadius * 24.0)
  );
  let searchMinimum = max(
    minExtent * 0.08,
    max(particleConfig.shapeTime.y * 4.0, particleRadius * 12.0)
  );
  let searchRadius = clamp(
    max(surfaceError * 2.0, searchMinimum),
    searchMinimum,
    searchMaximum
  );

  // Stable per-particle rotation prevents the ray fan from becoming a global
  // lattice. Opposite cube corners give eight evenly spread directions.
  let seed = particleHash(index * 747796405u + 2891336453u);
  var basisZ = particleSafeDirection(vec3<f32>(
    particleRandom01(seed + 17u) * 2.0 - 1.0,
    particleRandom01(seed + 43u) * 2.0 - 1.0,
    particleRandom01(seed + 71u) * 2.0 - 1.0
  ));
  if (dot(basisZ, basisZ) <= 1e-12) {
    basisZ = vec3<f32>(0.0, 0.0, 1.0);
  }
  let helper = select(
    vec3<f32>(0.0, 1.0, 0.0),
    vec3<f32>(1.0, 0.0, 0.0),
    abs(basisZ.y) > 0.8
  );
  let basisX = particleSafeDirection(cross(helper, basisZ));
  let basisY = particleSafeDirection(cross(basisZ, basisX));

  let corner = 0.5773502691896258;
  var bestCrossingDistance = 1e30;
  var bestCrossingDirection = vec3<f32>(0.0);
  var bestCandidateError = surfaceError;
  var bestCandidateRadius = 0.0;
  var bestCandidateDirection = vec3<f32>(0.0);

  // Four radial shells make this a surface-search rather than local gradient
  // descent. We explicitly look for sign changes, which depend on the zero
  // surface itself rather than on how badly scaled the fractal field is.
  for (var probe = 0u; probe < 8u; probe = probe + 1u) {
    let local = vec3<f32>(
      select(-corner, corner, (probe & 1u) != 0u),
      select(-corner, corner, (probe & 2u) != 0u),
      select(-corner, corner, (probe & 4u) != 0u)
    );
    let direction = particleSafeDirection(
      basisX * local.x +
      basisY * local.y +
      basisZ * local.z
    );

    var previousDistance = distance;
    var previousRadius = 0.0;

    for (var shell = 1u; shell <= 4u; shell = shell + 1u) {
      let shellRadius = searchRadius * f32(shell) * 0.25;
      let candidateDistance =
        mapScene(position + direction * shellRadius).distance;
      if (!(candidateDistance == candidateDistance)) { continue; }

      let candidateError = abs(candidateDistance);
      if (candidateError < bestCandidateError) {
        bestCandidateError = candidateError;
        bestCandidateRadius = shellRadius;
        bestCandidateDirection = direction;
      }

      let crossed =
        previousDistance * candidateDistance <= 0.0 &&
        abs(previousDistance - candidateDistance) > 1e-8;
      if (crossed) {
        let previousError = abs(previousDistance);
        let intervalError = previousError + candidateError;
        let alpha = select(
          0.5,
          previousError / intervalError,
          intervalError > 1e-8
        );
        let crossingRadius = mix(
          previousRadius,
          shellRadius,
          clamp(alpha, 0.0, 1.0)
        );
        if (crossingRadius < bestCrossingDistance) {
          bestCrossingDistance = crossingRadius;
          bestCrossingDirection = direction;
        }
        // The first crossing on a ray is the nearest one on that ray.
        break;
      }

      previousDistance = candidateDistance;
      previousRadius = shellRadius;
    }
  }

  var guidance = vec3<f32>(0.0);
  var targetDistance = 0.0;
  if (bestCrossingDistance < 1e29) {
    guidance = bestCrossingDirection;
    targetDistance = bestCrossingDistance;
  } else if (bestCandidateRadius > 0.0) {
    // No ray bracketed the zero surface. Fall back to the direction whose
    // sampled point came closest to zero, but never to the raw gradient.
    guidance = bestCandidateDirection;
    targetDistance = bestCandidateRadius;
  } else {
    return vec3<f32>(0.0);
  }

  guidance = particleSafeDirection(guidance);
  if (dot(guidance, guidance) <= 1e-12) {
    return vec3<f32>(0.0);
  }

  let falloffDistance = max(
    particleConfig.shapeTime.y * 4.0,
    particleRadius * 12.0
  );
  let approach = clamp(
    targetDistance / max(falloffDistance, 1e-6),
    0.0,
    1.0
  );
  let attraction = guidance * strength * approach;

  // graphForce has already been consumed for this simulation step. Reuse it as
  // a one-frame guidance mailbox for the neighbor-only graph pass. Negative w
  // distinguishes this state from the graph pass's nonnegative neighbor count.
  particleGraphForce[index] = vec4<f32>(
    guidance,
    -(targetDistance + 1e-6)
  );
  return particleClampMagnitude(
    attraction,
    strength
  );
}

fn sphericalFibonacciHighp(i: u32, count: u32) -> vec3<f32> {
  // Port of Fox-Unity Assets/Resources/Compute/Includes/
  // spherical_fibonacci.cginc::spherical_fibonacci_highp.
  //
  // The original deliberately performs the multiplicative hash in uint
  // arithmetic before conversion to float. Preserve that 32-bit wrap here.
  let n = max(count - 1u, 1u);
  let hashed = i * 2654435769u;
  let wrappedDenominator = max(n * 0xffffffffu, 1u);
  let phiGolden = 1.6180339887498948482;
  let tau = 6.283185307179586;
  let phaseInput =
    f32(hashed) / f32(wrappedDenominator);
  let phaseRemainder =
    phaseInput - phiGolden * trunc(phaseInput / phiGolden);
  let phi = tau * fract(phaseRemainder);
  let zi =
    1.0 -
    (2.0 * f32(i) + phiGolden) / f32(n);
  let safeZi = clamp(zi, -1.0, 1.0);
  let sinTheta =
    sqrt(max(1.0 - safeZi * safeZi, 0.0));
  return vec3<f32>(
    cos(phi) * sinTheta,
    sin(phi) * sinTheta,
    safeZi
  );
}

@compute @workgroup_size(256)
fn particleResetMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }

  let extent = max(
    particleConfig.volumeMax.xyz - particleConfig.volumeMin.xyz,
    vec3<f32>(1e-6)
  );
  let center =
    (particleConfig.volumeMin.xyz + particleConfig.volumeMax.xyz) * 0.5;
  let initializationMode = (particleConfig.control.w >> 4u) & 1u;

  var position = center;
  var velocity = vec3<f32>(0.0);

  if (initializationMode == 1u) {
    // Unity used yzx swizzling for the spherical Fibonacci seed.
    let direction =
      sphericalFibonacciHighp(
        index,
        particleConfig.control.x + 1u
      ).yzx;
    let shellRadius =
      min(min(extent.x, extent.y), extent.z) * 0.42;
    position = center + direction * shellRadius;
    // Give the shell only a tiny outward breath. This avoids the old
    // immediate inward collapse while still breaking a perfectly static seed.
    let outward = particleSafeDirection(position - center);
    let initialSpeed = max(
      shellRadius * 0.0005,
      particleConfig.shapeTime.x * 0.05
    );
    velocity = outward * initialSpeed;
  } else {
    // Neighborhood research initialization: fill the complete configured
    // volume with no hidden inset/margin bias.
    let random = vec3<f32>(
      particleRandom01(index * 3u + 1u),
      particleRandom01(index * 3u + 2u),
      particleRandom01(index * 3u + 3u)
    );
    position = particleConfig.volumeMin.xyz + random * extent;
  }

  particleStates[index] = ParticleState(
    vec4<f32>(position, select(particleConfig.shapeTime.x, -particleConfig.shapeTime.x, (particleConfig.control.w & 1u) != 0u)),
    vec4<f32>(velocity, 1.0)
  );
  let intrinsicIdentity = particleAgentIdentity(position);
  particleIntrinsicIdentity[index] = intrinsicIdentity;
  particleAgentState[index] = vec4<f32>(intrinsicIdentity.rgb, 0.5);
  particleTopologyState[index] = vec4<f32>(0.0, 1.0, 0.0, 0.0);
  let valenceSeed = u32(round(particleConfig.valenceControl.x)) != 0u &&
    particleConfig.crystalMaterial.x < 0.5;
  var initialFrame = vec4<f32>(0.0, 0.0, 0.0, 1.0);
  if (valenceSeed) {
    let u = particleRandom01(index * 13u + 17u);
    let v = particleRandom01(index * 13u + 31u);
    let w = particleRandom01(index * 13u + 53u);
    let t1 = 6.283185307179586 * v;
    let t2 = 6.283185307179586 * w;
    let left = sqrt(max(1.0 - u, 0.0));
    let right = sqrt(max(u, 0.0));
    initialFrame = vec4<f32>(
      left * sin(t1), left * cos(t1),
      right * sin(t2), right * cos(t2));
  }
  particleCrystalFrame[index] = initialFrame;
  particleBondOrder[index] = vec2<f32>(0.0);
  particleBondOrderScratch[index] = vec2<f32>(0.0);

  let base = index * PARTICLE_NEIGHBOR_SLOTS;
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    particleNeighbors[base + slot] = PARTICLE_EMPTY;
  }
}

@compute @workgroup_size(256)
fn particleRenderResetMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  let state = particleStates[index];
  particleRenderPositions[index] = vec4<f32>(state.positionRadius.xyz, state.velocityLife.w);
}

@compute @workgroup_size(256)
fn particleRenderSmoothMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }
  let state = particleStates[index];
  let current = state.positionRadius.xyz;
  let previous = particleRenderPositions[index];
  let coefficient = clamp(particleConfig.shapeTime.w, 0.0, 0.985);
  let generationChanged = abs(previous.w - state.velocityLife.w) > 0.5;
  if (generationChanged) {
    let neighborBase = index * PARTICLE_NEIGHBOR_SLOTS;
    for (
      var neighborSlot = 0u;
      neighborSlot < PARTICLE_NEIGHBOR_SLOTS;
      neighborSlot = neighborSlot + 1u
    ) {
      particleNeighbors[neighborBase + neighborSlot] = PARTICLE_EMPTY;
    }
  }
  let smoothed = select(
    mix(current, previous.xyz, coefficient),
    current,
    generationChanged
  );
  particleRenderPositions[index] = vec4<f32>(smoothed, state.velocityLife.w);
}

@compute @workgroup_size(256)
fn particleShadowMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }
  if ((particleConfig.control.w & 32u) == 0u) {
    particleShadowVisibility[index] = 1.0;
    return;
  }

  let state = particleStates[index];
  let center = particleRenderPositions[index].xyz;
  let radius = max(state.positionRadius.w, 1e-6);
  let toLight = config.light.xyz - center;
  let lightDistance = length(toLight);
  if (lightDistance <= radius * 2.0) {
    particleShadowVisibility[index] = 1.0;
    return;
  }

  let direction = toLight / lightDistance;

  // Start on the light-facing point of the sphere, not at its center.
  // This prevents nearby geometry beneath or beside the particle from
  // becoming an immediate false occluder simply because it lies within
  // one particle radius of the center.
  let originEpsilon = max(radius * 0.02, 1e-5);
  let origin =
    center + direction * (radius + originEpsilon);
  let remainingDistance =
    max(lightDistance - radius - originEpsilon, 0.0);

  var t = 0.0;
  var targetVisibility = 1.0;
  for (var step = 0u; step < 8u; step = step + 1u) {
    if (t >= remainingDistance) { break; }
    let samplePosition = origin + direction * t;
    let clearance = mapScene(samplePosition).distance;
    let hitEpsilon = max(radius * 0.05, 1e-5);
    let shadowSpread = max(config.field.w, 0.05);
    let penumbraWidth = max(
      radius * (0.5 + shadowSpread),
      hitEpsilon * 4.0
    );

    // Convert closest SDF clearance into a continuous visibility estimate.
    // This is intentionally cheap rather than a full area-light shadow.
    let sampleVisibility = smoothstep(
      hitEpsilon,
      penumbraWidth,
      clearance
    );
    targetVisibility = min(targetVisibility, sampleVisibility);

    if (targetVisibility <= 0.001) {
      break;
    }

    let advance = clamp(
      max(clearance, hitEpsilon) * 0.85,
      max(radius * 0.25, hitEpsilon),
      max(remainingDistance * 0.25, hitEpsilon)
    );
    t = t + advance;
  }

  // Ease into/out of shadow so particles do not pop when a sparse
  // eight-sample cast crosses an occluder boundary.
  let previousRaw = particleShadowVisibility[index];
  let previousValid =
    previousRaw == previousRaw &&
    previousRaw >= 0.0 &&
    previousRaw <= 1.0;
  let previous = select(targetVisibility, previousRaw, previousValid);
  let dt = min(max(particleConfig.dynamics.x, 0.0), 0.05);
  let response = 1.0 - exp(-dt * 12.0);
  particleShadowVisibility[index] = mix(
    previous,
    targetVisibility,
    response
  );
}

fn particleVectorValid(value: vec3<f32>) -> bool {
  return
    all(value == value) &&
    all(abs(value) < vec3<f32>(1e10));
}

fn particleSafeDirection(value: vec3<f32>) -> vec3<f32> {
  let magnitude2 = dot(value, value);
  if (
    !particleVectorValid(value) ||
    !(magnitude2 > 1e-12) ||
    !(magnitude2 < 1e20)
  ) {
    return vec3<f32>(0.0);
  }
  return value / sqrt(magnitude2);
}

fn particleClampMagnitude(value: vec3<f32>, maximum: f32) -> vec3<f32> {
  let magnitude2 = dot(value, value);
  let limit = max(maximum, 0.0);
  if (
    !particleVectorValid(value) ||
    !(magnitude2 > 1e-12) ||
    !(magnitude2 < 1e20)
  ) {
    return vec3<f32>(0.0);
  }
  if (magnitude2 <= limit * limit) {
    return value;
  }
  return value * (limit / sqrt(magnitude2));
}

fn particleCapsuleClosestPoint(
  point: vec3<f32>,
  a: vec3<f32>,
  b: vec3<f32>
) -> vec3<f32> {
  let ab = b - a;
  let denominator = dot(ab, ab);
  if (denominator <= 1e-12) { return a; }
  let t = clamp(dot(point - a, ab) / denominator, 0.0, 1.0);
  return a + ab * t;
}

fn particleCapsuleSdf(
  point: vec3<f32>,
  a: vec3<f32>,
  b: vec3<f32>,
  radius: f32
) -> f32 {
  return length(point - particleCapsuleClosestPoint(point, a, b)) - radius;
}

struct ParticleCapsuleResult {
  position: vec3<f32>,
  velocity: vec3<f32>,
};

fn particleApplyCapsuleImpulse(
  position0: vec3<f32>,
  velocity0: vec3<f32>,
  particleRadius: f32
) -> ParticleCapsuleResult {
  var position = position0;
  var velocity = velocity0;

  if ((particleConfig.control.w & 8u) == 0u) {
    return ParticleCapsuleResult(position, velocity);
  }

  let a = particleConfig.capsuleA.xyz;
  let b = particleConfig.capsuleB.xyz;
  let capsuleRadius = max(particleConfig.capsuleA.w, 1e-6);
  let restitution = max(particleConfig.capsuleB.w, 0.0);
  let capsuleVelocity = particleConfig.capsuleVelocityActive.xyz;
  let combinedRadius = capsuleRadius + particleRadius;
  let signedDistance = particleCapsuleSdf(position, a, b, combinedRadius);

  if (signedDistance >= 0.0) {
    return ParticleCapsuleResult(position, velocity);
  }

  let closest = particleCapsuleClosestPoint(position, a, b);
  var normal = particleSafeDirection(position - closest);
  if (dot(normal, normal) <= 1e-12) {
    normal = -particleSafeDirection(capsuleVelocity);
  }
  if (dot(normal, normal) <= 1e-12) {
    normal = vec3<f32>(0.0, 1.0, 0.0);
  }

  position = position + normal * (-signedDistance + particleRadius * 0.02);

  let relativeVelocity = velocity - capsuleVelocity;
  let inward = dot(relativeVelocity, normal);
  if (inward < 0.0) {
    velocity = velocity - normal * inward * (1.0 + restitution);
  }

  return ParticleCapsuleResult(position, velocity);
}

@compute @workgroup_size(256)
fn particleTopologyMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }

  let point = particleRenderPositions[index].xyz;
  let requested = max(
    min(particleConfig.control.z, PARTICLE_NEIGHBOR_SLOTS),
    1u
  );
  let base = index * PARTICLE_NEIGHBOR_SLOTS;
  var inwardBias = vec3<f32>(0.0);
  var found = 0u;

  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    if (slot >= requested) { break; }
    let neighbor = particleNeighborIndexAt(base + slot);
    if (
      neighbor == PARTICLE_EMPTY ||
      neighbor == index ||
      neighbor >= particleConfig.control.x ||
      particleStates[neighbor].positionRadius.w <= 0.0
    ) { continue; }
    let delta = particleRenderPositions[neighbor].xyz - point;
    let distance2 = dot(delta, delta);
    if (distance2 > 1e-12) {
      inwardBias = inwardBias + delta * inverseSqrt(distance2);
      found = found + 1u;
    }
  }

  if (found > 0u) {
    inwardBias = inwardBias / f32(found);
  }
  let anisotropy = length(inwardBias);
  var outward = vec3<f32>(0.0, 1.0, 0.0);
  if (anisotropy > 1e-6) {
    outward = -inwardBias / anisotropy;
  }
  particleTopologyState[index] = vec4<f32>(outward, anisotropy);
}

@compute @workgroup_size(256)
fn particleAgentInjectMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }
  if (particleConfig.agentInjection.w <= 0.0) { return; }

  let position = particleStates[index].positionRadius.xyz;
  let closest = particleCapsuleClosestPoint(
    position,
    particleConfig.capsuleA.xyz,
    particleConfig.capsuleB.xyz
  );
  let radius = max(particleConfig.agentInjection.z, 1e-6);
  let distance = length(position - closest);
  if (distance >= radius) { return; }

  let normalizedDistance = clamp(1.0 - distance / radius, 0.0, 1.0);
  let falloff =
    normalizedDistance * normalizedDistance *
    (3.0 - 2.0 * normalizedDistance);
  let amount =
    clamp(particleConfig.agentInjection.y, 0.0, 1.0) * falloff;
  let injectedIdentity = clamp(
    particleConfig.agentInjectionColor.rgb,
    vec3<f32>(0.0),
    vec3<f32>(1.0)
  );
  let current = particleAgentState[index];
  particleAgentState[index] = vec4<f32>(
    mix(current.rgb, injectedIdentity, amount),
    current.w
  );
}

@compute @workgroup_size(256)
fn particleAgentCommunicateMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }

  let current = particleAgentState[index];
  let intrinsic = particleIntrinsicIdentity[index].rgb;
  let currentDelta = current.rgb - intrinsic;
  let requested = max(
    min(particleConfig.control.z, PARTICLE_NEIGHBOR_SLOTS),
    1u
  );
  let base = index * PARTICLE_NEIGHBOR_SLOTS;
  var weightedDelta = vec3<f32>(0.0);
  var totalWeight = 0.0;

  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    if (slot >= requested) { break; }
    let neighbor = particleNeighborIndexAt(base + slot);
    if (
      neighbor == PARTICLE_EMPTY ||
      neighbor == index ||
      neighbor >= particleConfig.control.x ||
      particleStates[neighbor].positionRadius.w <= 0.0
    ) { continue; }
    let neighborDelta =
      particleAgentState[neighbor].rgb -
      particleIntrinsicIdentity[neighbor].rgb;
    let messageWeight = max(dot(neighborDelta, neighborDelta), 1e-6);
    weightedDelta = weightedDelta + neighborDelta * messageWeight;
    totalWeight = totalWeight + messageWeight;
  }

  var incomingDelta = currentDelta;
  if (totalWeight > 1e-6) {
    incomingDelta = weightedDelta / totalWeight;
  }

  let configuredDt = particleConfig.renderExtra.y;
  let dt = min(
    max(select(particleConfig.dynamics.x, configuredDt, configuredDt > 0.0), 0.0),
    0.05
  );
  let configuredDecayDt = particleConfig.renderExtra.w;
  let decayDt = min(
    max(select(dt, configuredDecayDt, configuredDecayDt > 0.0), 0.0),
    0.05
  );
  let communicationRate = max(particleConfig.agentCommunication.x, 0.0);
  let selfWeight = clamp(particleConfig.agentCommunication.y, 0.0, 1.0);
  let sourceRate = max(particleConfig.agentCommunication.z, 0.0);
  let lossRate = max(particleConfig.agentCommunication.w, 0.0);

  // Messaging is intentionally more responsive than physical diffusion:
  // rate controls how strongly each graph hop adopts an incoming message.
  let communicationAlpha =
    1.0 - exp(-communicationRate * dt * 4.0);
  let sourceAlpha = 1.0 - exp(-sourceRate * decayDt);

  // Quiet/unmodified receivers should not resist a new message merely because
  // self-weight is nonzero; once carrying a message, self-weight retains it.
  let currentMagnitude = length(currentDelta);
  let incomingMagnitude = length(incomingDelta);
  let selfPresence = smoothstep(
    0.0,
    max(incomingMagnitude * 0.25, 0.02),
    currentMagnitude
  );
  let effectiveSelfWeight = selfWeight * selfPresence;
  let consensusDelta = mix(
    incomingDelta,
    currentDelta,
    effectiveSelfWeight
  );
  var nextDelta = mix(
    currentDelta,
    consensusDelta,
    communicationAlpha
  );

  // Source and loss both restore toward the particle intrinsic identity,
  // never toward black. This preserves the positional identity field while
  // message deltas propagate over it.
  nextDelta = mix(nextDelta, vec3<f32>(0.0), sourceAlpha);
  nextDelta = nextDelta * exp(-lossRate * decayDt);

  particleAgentScratch[index] = vec4<f32>(
    clamp(intrinsic + nextDelta, vec3<f32>(0.0), vec3<f32>(1.0)),
    current.w
  );
}

@compute @workgroup_size(256)
fn particleLightTransportMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }

  let current = particleAgentState[index];
  let position = particleStates[index].positionRadius.xyz;
  let requested = max(
    min(particleConfig.control.z, PARTICLE_NEIGHBOR_SLOTS),
    1u
  );
  let base = index * PARTICLE_NEIGHBOR_SLOTS;
  var averageLight = 0.0;
  var found = 0u;

  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    if (slot >= requested) { break; }
    let neighbor = particleNeighborIndexAt(base + slot);
    if (
      neighbor == PARTICLE_EMPTY ||
      neighbor == index ||
      neighbor >= particleConfig.control.x ||
      particleStates[neighbor].positionRadius.w <= 0.0
    ) { continue; }
    averageLight = averageLight + particleAgentState[neighbor].w;
    found = found + 1u;
  }

  if (found > 0u) {
    averageLight = averageLight / f32(found);
  } else {
    averageLight = current.w;
  }

  let configuredDt = particleConfig.renderExtra.z;
  let dt = min(
    max(select(particleConfig.dynamics.x, configuredDt, configuredDt > 0.0), 0.0),
    0.05
  );
  let topology = particleTopologyState[index];
  let anisotropy = max(topology.w, 0.0);
  let outwardNormal = particleSafeDirection(topology.xyz);
  let lightDirection = particleSafeDirection(config.light.xyz - position);
  let facing = max(dot(outwardNormal, lightDirection), 0.0);
  let boundary = clamp(
    anisotropy * max(particleConfig.lightTransport.w, 0.0),
    0.0,
    1.0
  );

  let ior = max(particleConfig.lightMaterial.y, 1.0);
  let f0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
  let fresnel = f0 + (1.0 - f0) * pow(1.0 - facing, 5.0);
  let transmission = clamp(1.0 - fresnel, 0.0, 1.0);
  let sdfVisibility = select(
    1.0,
    clamp(particleShadowVisibility[index], 0.0, 1.0),
    (particleConfig.control.w & 32u) != 0u
  );
  let directIrradiance =
    boundary * facing * transmission * sdfVisibility;

  let transportAlpha =
    1.0 - exp(-max(particleConfig.lightTransport.y, 0.0) * dt);
  var targetIrradiance = mix(current.w, averageLight, transportAlpha);
  targetIrradiance = targetIrradiance *
    exp(-max(particleConfig.lightTransport.z, 0.0) * dt);
  targetIrradiance = max(targetIrradiance, directIrradiance);

  let smoothing = clamp(particleConfig.lightMaterial.w, 0.0, 1.0);
  let responseRate = mix(120.0, 0.35, smoothing * smoothing);
  let response = 1.0 - exp(-responseRate * dt);
  let irradiance = mix(current.w, targetIrradiance, response);

  particleAgentScratch[index] = vec4<f32>(
    current.rgb,
    clamp(irradiance, 0.0, 1.0)
  );
}

@compute @workgroup_size(256)
fn particleAgentCommitMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }
  particleAgentState[index] = particleAgentScratch[index];
}

const PARTICLE_TETRA_SYMMETRY: array<vec4<f32>, 12> = array<vec4<f32>, 12>(
  vec4<f32>(0.0,0.0,0.0,1.0), vec4<f32>(1.0,0.0,0.0,0.0),
  vec4<f32>(0.0,1.0,0.0,0.0), vec4<f32>(0.0,0.0,1.0,0.0),
  vec4<f32>(-0.5,-0.5,-0.5,0.5), vec4<f32>(-0.5,-0.5,0.5,0.5),
  vec4<f32>(-0.5,0.5,-0.5,0.5), vec4<f32>(-0.5,0.5,0.5,0.5),
  vec4<f32>(0.5,-0.5,-0.5,0.5), vec4<f32>(0.5,-0.5,0.5,0.5),
  vec4<f32>(0.5,0.5,-0.5,0.5), vec4<f32>(0.5,0.5,0.5,0.5)
);
const PARTICLE_OCTA_SYMMETRY: array<vec4<f32>, 24> = array<vec4<f32>, 24>(
  vec4<f32>(0.,0.,1.,0.),vec4<f32>(0.,1.,0.,0.),vec4<f32>(1.,0.,0.,0.),vec4<f32>(0.,0.,0.,1.),
  vec4<f32>(0.,0.707106781,-0.707106781,0.),vec4<f32>(0.,0.707106781,0.707106781,0.),
  vec4<f32>(0.707106781,0.,0.,0.707106781),vec4<f32>(-0.707106781,0.,0.,0.707106781),
  vec4<f32>(0.707106781,-0.707106781,0.,0.),vec4<f32>(0.,0.,0.707106781,0.707106781),
  vec4<f32>(0.,0.,-0.707106781,0.707106781),vec4<f32>(0.707106781,0.707106781,0.,0.),
  vec4<f32>(0.5,-0.5,0.5,0.5),vec4<f32>(-0.5,0.5,0.5,0.5),vec4<f32>(0.5,0.5,-0.5,0.5),
  vec4<f32>(-0.5,-0.5,-0.5,0.5),vec4<f32>(0.5,-0.5,-0.5,0.5),vec4<f32>(-0.5,-0.5,0.5,0.5),
  vec4<f32>(-0.5,0.5,-0.5,0.5),vec4<f32>(0.5,0.5,0.5,0.5),
  vec4<f32>(0.707106781,0.,-0.707106781,0.),vec4<f32>(0.,-0.707106781,0.,0.707106781),
  vec4<f32>(0.707106781,0.,0.707106781,0.),vec4<f32>(0.,0.707106781,0.,0.707106781)
);
const PARTICLE_ICOSA_SYMMETRY: array<vec4<f32>, 60> = array<vec4<f32>, 60>(
  vec4<f32>(0.,0.,0.,1.),vec4<f32>(0.,-0.309016994,-0.809016994,0.5),vec4<f32>(0.,0.309016994,0.809016994,0.5),vec4<f32>(0.,1.,0.,0.),
  vec4<f32>(-0.809016994,-0.5,0.,0.309016994),vec4<f32>(-0.809016994,0.5,0.,0.309016994),vec4<f32>(0.,0.,1.,0.),
  vec4<f32>(0.309016994,0.,-0.5,0.809016994),vec4<f32>(0.309016994,0.,0.5,0.809016994),vec4<f32>(1.,0.,0.,0.),
  vec4<f32>(0.5,0.809016994,-0.309016994,0.),vec4<f32>(0.5,-0.809016994,0.309016994,0.),vec4<f32>(-0.309016994,0.,-0.5,0.809016994),
  vec4<f32>(0.,0.5,0.309016994,0.809016994),vec4<f32>(0.309016994,0.5,0.809016994,0.),vec4<f32>(0.5,0.809016994,0.309016994,0.),
  vec4<f32>(-0.309016994,0.809016994,0.,0.5),vec4<f32>(-0.809016994,0.,-0.309016994,0.5),vec4<f32>(0.,0.309016994,-0.809016994,0.5),
  vec4<f32>(0.5,0.,0.809016994,0.309016994),vec4<f32>(0.5,0.309016994,0.,0.809016994),vec4<f32>(0.809016994,0.5,0.,0.309016994),
  vec4<f32>(0.809016994,-0.309016994,0.5,0.),vec4<f32>(0.,0.809016994,-0.5,0.309016994),vec4<f32>(-0.309016994,0.,0.5,0.809016994),
  vec4<f32>(0.,-0.5,-0.309016994,0.809016994),vec4<f32>(0.309016994,-0.5,-0.809016994,0.),vec4<f32>(0.5,-0.809016994,-0.309016994,0.),
  vec4<f32>(-0.309016994,-0.809016994,0.,0.5),vec4<f32>(-0.809016994,0.,0.309016994,0.5),vec4<f32>(0.,-0.309016994,0.809016994,0.5),
  vec4<f32>(0.5,0.,-0.809016994,0.309016994),vec4<f32>(0.5,-0.309016994,0.,0.809016994),vec4<f32>(0.809016994,-0.5,0.,0.309016994),
  vec4<f32>(0.809016994,0.309016994,-0.5,0.),vec4<f32>(0.,-0.809016994,0.5,0.309016994),vec4<f32>(0.,0.5,-0.309016994,0.809016994),
  vec4<f32>(-0.5,0.,-0.809016994,0.309016994),vec4<f32>(0.5,0.5,0.5,0.5),vec4<f32>(0.309016994,0.809016994,0.,0.5),
  vec4<f32>(0.809016994,0.309016994,0.5,0.),vec4<f32>(-0.5,0.5,-0.5,0.5),vec4<f32>(0.,-0.5,0.309016994,0.809016994),
  vec4<f32>(-0.5,0.,0.809016994,0.309016994),vec4<f32>(0.5,-0.5,-0.5,0.5),vec4<f32>(0.309016994,-0.809016994,0.,0.5),
  vec4<f32>(0.809016994,-0.309016994,-0.5,0.),vec4<f32>(-0.5,-0.5,0.5,0.5),vec4<f32>(0.,0.809016994,0.5,0.309016994),
  vec4<f32>(-0.5,0.309016994,0.,0.809016994),vec4<f32>(-0.5,-0.5,-0.5,0.5),vec4<f32>(0.809016994,0.,0.309016994,0.5),
  vec4<f32>(0.309016994,-0.5,0.809016994,0.),vec4<f32>(0.5,0.5,-0.5,0.5),vec4<f32>(0.,-0.809016994,-0.5,0.309016994),
  vec4<f32>(-0.5,-0.309016994,0.,0.809016994),vec4<f32>(-0.5,0.5,0.5,0.5),vec4<f32>(0.809016994,0.,-0.309016994,0.5),
  vec4<f32>(0.309016994,0.5,-0.809016994,0.),vec4<f32>(0.5,-0.5,0.5,0.5)
);
fn particleCrystalQuatMul(a: vec4<f32>, b: vec4<f32>) -> vec4<f32> {
  return vec4<f32>(
    a.w*b.xyz + b.w*a.xyz + cross(a.xyz,b.xyz),
    a.w*b.w - dot(a.xyz,b.xyz)
  );
}
fn particleFieldSymmetryCount(mode: u32) -> u32 {
  if (mode == 1u) { return 12u; }
  if (mode >= 2u && mode <= 4u) { return 24u; }
  return 60u;
}
fn particleFieldSymmetry(mode: u32, index: u32) -> vec4<f32> {
  if (mode == 1u) { return PARTICLE_TETRA_SYMMETRY[index % 12u]; }
  if (mode >= 2u && mode <= 4u) { return PARTICLE_OCTA_SYMMETRY[index % 24u]; }
  return PARTICLE_ICOSA_SYMMETRY[index % 60u];
}
fn particleAlignEquivalentFieldFrame(
  reference0: vec4<f32>, candidate0: vec4<f32>, mode: u32
) -> vec4<f32> {
  let reference = normalize(reference0);
  let candidate = normalize(candidate0);
  let count = particleFieldSymmetryCount(mode);
  var best = candidate;
  var bestScore = -1.0;
  for (var k = 0u; k < 60u; k++) {
    if (k >= count) { break; }
    var q = normalize(particleCrystalQuatMul(candidate, particleFieldSymmetry(mode,k)));
    let signedDot = dot(reference,q);
    if (signedDot < 0.0) { q = -q; }
    let score = abs(signedDot);
    if (score > bestScore) { bestScore = score; best = q; }
  }
  return best;
}

fn particleCrystalQuatConjugate(q0: vec4<f32>) -> vec4<f32> {
  let q = normalize(q0);
  return vec4<f32>(-q.xyz, q.w);
}

fn particleGrainMisorientation(
  qi0: vec4<f32>, qj0: vec4<f32>, mode: u32
) -> vec4<f32> {
  let qi = normalize(qi0);
  let qj = particleAlignEquivalentFieldFrame(qi, qj0, mode);
  var relative = normalize(
    particleCrystalQuatMul(particleCrystalQuatConjugate(qi), qj)
  );
  if (relative.w < 0.0) { relative = -relative; }
  let sinHalf = length(relative.xyz);
  let angle = 2.0 * atan2(sinHalf, max(relative.w, 1e-8));
  let axisLocal = select(
    vec3<f32>(0.0),
    relative.xyz / max(sinHalf, 1e-8),
    sinHalf > 1e-8
  );
  let axisWorld = particleCrystalQuatRotate(qi, axisLocal);
  return vec4<f32>(axisWorld, angle);
}

fn particleCrystalQuatRotate(q0: vec4<f32>, v: vec3<f32>) -> vec3<f32> {
  let q = normalize(q0);
  let twiceCross = 2.0 * cross(q.xyz, v);
  return v + q.w * twiceCross + cross(q.xyz, twiceCross);
}

fn particleCrystalQuatInverseRotate(q0: vec4<f32>, v: vec3<f32>) -> vec3<f32> {
  let q = normalize(q0);
  let inverseV = -q.xyz;
  let twiceCross = 2.0 * cross(inverseV, v);
  return v + q.w * twiceCross + cross(inverseV, twiceCross);
}

fn particleCrystalIntegrateFrame(
  q0: vec4<f32>,
  angularVelocity: vec3<f32>,
  dt: f32
) -> vec4<f32> {
  let q = normalize(q0);
  let qdot = vec4<f32>(
    q.w * angularVelocity + cross(angularVelocity, q.xyz),
    -dot(angularVelocity, q.xyz)
  ) * 0.5;
  return normalize(q + qdot * dt);
}


// Polytope support functions and exact piecewise gradients from the user's GLSL.
// 1 tetra, 2 cube, 3 rhombic dodeca, 4 octa, 5 icosa, 6 dodeca,
// 7 rhombic triaconta, 8 truncated icosa.
fn particlePolytopeSupport(point: vec3<f32>, mode: u32) -> vec4<f32> {
  let k = 0.30901699437;
  let q = 0.80901699437;
  let a = 0.8660254037844386;
  let p = select(abs(point), point, mode == 1u);
  let signP = select(vec3<f32>(-1.0), vec3<f32>(1.0), point >= vec3<f32>(0.0));
  if (mode == 4u) {
    return vec4<f32>(signP * 0.5, dot(abs(point), vec3<f32>(0.5)) + 2.0);
  }
  var normals: array<vec3<f32>, 6>;
  var count = 0u;
  if (mode == 1u) {
    normals[0] = vec3<f32>(-a, a, a) / 1.5;
    normals[1] = vec3<f32>(a, -a, a) / 1.5;
    normals[2] = vec3<f32>(a, a, -a) / 1.5;
    normals[3] = vec3<f32>(-a, -a, -a) / 1.5;
    count = 4u;
  } else if (mode == 2u) {
    normals[0] = vec3<f32>(1.0, 0.0, 0.0);
    normals[1] = vec3<f32>(0.0, 1.0, 0.0);
    normals[2] = vec3<f32>(0.0, 0.0, 1.0);
    count = 3u;
  } else if (mode == 3u) {
    normals[0] = vec3<f32>(0.0, a, a);
    normals[1] = vec3<f32>(a, 0.0, a);
    normals[2] = vec3<f32>(a, a, 0.0);
    count = 3u;
  } else if (mode == 5u) {
    normals[0] = vec3<f32>(0.0, k, q);
    normals[1] = vec3<f32>(0.5, 0.5, 0.5);
    normals[2] = vec3<f32>(q, 0.0, k);
    normals[3] = vec3<f32>(k, q, 0.0);
    count = 4u;
  } else if (mode == 6u) {
    normals[0] = vec3<f32>(0.5, 0.0, q);
    normals[1] = vec3<f32>(q, 0.5, 0.0);
    normals[2] = vec3<f32>(0.0, q, 0.5);
    count = 3u;
  } else if (mode == 7u || mode == 8u) {
    normals[0] = vec3<f32>(1.0, 0.0, 0.0);
    normals[1] = vec3<f32>(0.0, 1.0, 0.0);
    normals[2] = vec3<f32>(0.0, 0.0, 1.0);
    normals[3] = vec3<f32>(q, k, 0.5);
    normals[4] = vec3<f32>(k, 0.5, q);
    normals[5] = vec3<f32>(0.5, q, k);
    count = 6u;
  }
  var value = -1e20;
  var gradient = vec3<f32>(0.0);
  for (var n = 0u; n < count; n++) {
    let test = dot(p, normals[n]);
    if (test > value) { value = test; gradient = normals[n]; }
  }
  if (mode == 8u) {
    let secondary = array<vec3<f32>, 3>(
      vec3<f32>(0.5, 0.0, q),
      vec3<f32>(q, 0.5, 0.0),
      vec3<f32>(0.0, q, 0.5));
    var second = -1e20;
    var secondGrad = vec3<f32>(0.0);
    for (var n = 0u; n < 3u; n++) {
      let test = dot(p, secondary[n]);
      if (test > second) { second = test; secondGrad = secondary[n]; }
    }
    if (second > value - 0.125) {
      value = second - 0.125;
      gradient = secondGrad;
    } else {
      value -= 0.25;
    }
  }
  if (mode != 1u) { gradient *= signP; }
  return vec4<f32>(gradient, value);
}

struct ParticleValenceSample {
  value: f32,
  gradient: vec3<f32>,
};
fn particleValenceSample(
  directionLocal0: vec3<f32>,
  mode: u32,
  bondLength: f32
) -> ParticleValenceSample {
  // The polytope is now purely angular. Radial equilibrium belongs to the
  // shared material Bond Length in graphDynamics.w.
  let directionLocal =
    directionLocal0 / max(length(directionLocal0), 1e-9);
  let p = directionLocal * bondLength;
  let support = particlePolytopeSupport(p, mode);
  let difference = support.w - bondLength;
  let side = select(-1.0, 1.0, difference >= 0.0);
  let interpolant = clamp(particleConfig.valenceParams.x, 0.0, 1.0);
  let weight = max(particleConfig.valenceParams.y, 0.0);
  let value = weight * interpolant * abs(difference);
  let gradient =
    weight * interpolant * side * (support.xyz - directionLocal);
  return ParticleValenceSample(value, gradient);
}

struct ParticleValencePair {
  force: vec3<f32>,
  torque: vec3<f32>,
  compatibility: f32,
  grainCompatibility: f32,
};

fn particleValenceLegacySample(
  p: vec3<f32>, mode: u32
) -> ParticleValenceSample {
  let support = particlePolytopeSupport(p, mode);
  let distance = length(p);
  let unit = p / max(distance, 1e-9);
  let interpolant = clamp(particleConfig.valenceParams.x, 0.0, 1.0);
  let weight = max(particleConfig.valenceParams.y, 0.0);
  let difference = support.w - distance;
  let side = select(-1.0, 1.0, difference >= 0.0);
  // v45 stored valenceRadius. v46 migrated its Gaussian sigma into
  // valenceParams.z as 0.35 * radius; invert that migration here so old
  // configurations recover the exact pre-unification zero surface.
  let legacyRadius = max(particleConfig.valenceParams.z / 0.35, 1e-5);
  let value =
    weight * mix(distance, abs(difference), interpolant) - legacyRadius;
  let gradient = weight * (
    (1.0 - interpolant) * unit +
    interpolant * side * (support.xyz - unit)
  );
  return ParticleValenceSample(value, gradient);
}

fn particleValenceLegacyPairForFirst(
  delta: vec3<f32>, qi: vec4<f32>, qj: vec4<f32>,
  mode: u32, cutoff: f32, stiffness: f32, torsionGate: f32
) -> ParticleValencePair {
  let r = length(delta);
  let cutoffSafe = max(cutoff, 1e-6);
  if (r <= 1e-9 || r >= cutoffSafe) {
    return ParticleValencePair(
      vec3<f32>(0.0), vec3<f32>(0.0), 0.0, 0.0
    );
  }
  let a = particleValenceLegacySample(
    particleCrystalQuatInverseRotate(qi, delta), mode);
  let b = particleValenceLegacySample(
    particleCrystalQuatInverseRotate(qj, -delta), mode);
  let t = r / cutoffSafe;
  let window = 1.0 - t*t;
  let envelope = window * window;
  let derivative = -4.0 * t * window / cutoffSafe;
  let sigma = max(particleConfig.valenceParams.z, 1e-5);
  let wellA = exp(-0.5 * pow(a.value / sigma, 2.0));
  let wellB = exp(-0.5 * pow(b.value / sigma, 2.0));
  let baseEnergy =
    -0.5 * stiffness * sigma * sigma * (wellA + wellB);
  let first =
    0.5 * stiffness * envelope * wellA * a.value *
    particleCrystalQuatRotate(qi, a.gradient);
  let second =
    0.5 * stiffness * envelope * wellB * b.value *
    particleCrystalQuatRotate(qj, b.gradient);
  let compatibility =
    envelope * sqrt(max(wellA * wellB, 0.0));

  let direction = delta / r;
  let grainError = particleGrainMisorientation(qi, qj, mode);
  let grainWidth = max(particleConfig.valenceGrain.y, 1e-4);
  let grainCompatibility =
    exp(-0.5 * pow(grainError.w / grainWidth, 2.0));
  let twistAngle =
    grainError.w * dot(grainError.xyz, direction);
  let torsionTorque =
    direction *
    (stiffness * max(particleConfig.valenceGrain.x, 0.0)) *
    compatibility * clamp(torsionGate, 0.0, 1.0) * twistAngle;

  return ParticleValencePair(
    first - second + baseEnergy * derivative * direction,
    cross(delta, first) + torsionTorque,
    compatibility,
    grainCompatibility
  );
}
fn particleValencePairForFirst(
  delta: vec3<f32>, qi: vec4<f32>, qj: vec4<f32>,
  mode: u32, cutoff: f32, stiffness: f32, torsionGate: f32
) -> ParticleValencePair {
  if (
    (particleConfig.renderControl.z &
      PARTICLE_VALENCE_LEGACY_GEOMETRY) != 0u
  ) {
    return particleValenceLegacyPairForFirst(
      delta, qi, qj, mode, cutoff, stiffness, torsionGate
    );
  }
  let r = length(delta);
  let bondLength = max(particleConfig.graphDynamics.w, 1e-6);
  let sigma = max(particleConfig.valenceParams.z, 1e-5);
  let cutoffSafe = max(cutoff, bondLength + sigma);
  if (r <= 1e-9 || r >= cutoffSafe) {
    return ParticleValencePair(
      vec3<f32>(0.0), vec3<f32>(0.0), 0.0, 0.0
    );
  }

  let direction = delta / r;
  let a = particleValenceSample(
    particleCrystalQuatInverseRotate(qi, direction),
    mode, bondLength
  );
  let b = particleValenceSample(
    particleCrystalQuatInverseRotate(qj, -direction),
    mode, bondLength
  );

  // Keep cutoff taper flat through the equilibrium region. This is essential:
  // the cutoff may reduce bond depth, but it must never move the zero-force
  // radius away from Bond Length.
  let taperStart = min(
    bondLength + max(2.0 * sigma, bondLength * 0.25),
    cutoffSafe - 1e-6
  );
  var envelope = 1.0;
  var envelopeDerivative = 0.0;
  if (r > taperStart) {
    let span = max(cutoffSafe - taperStart, 1e-6);
    let x = clamp((r - taperStart) / span, 0.0, 1.0);
    envelope = 1.0 - x*x*(3.0 - 2.0*x);
    envelopeDerivative = -6.0 * x * (1.0 - x) / span;
  }

  let radialError = r - bondLength;
  let radialWell = exp(-0.5 * pow(radialError / sigma, 2.0));
  let angularWellA = exp(-0.5 * pow(a.value / sigma, 2.0));
  let angularWellB = exp(-0.5 * pow(b.value / sigma, 2.0));

  // U = -1/2 k sigma^2 E(r) R(r) [A(q_i,d^) + B(q_j,-d^)].
  // R has its exact minimum at the shared Bond Length.
  let angularSum = angularWellA + angularWellB;
  let radialWellDerivative =
    -radialError * radialWell / (sigma * sigma);
  let radialDerivative =
    -0.5 * stiffness * sigma * sigma *
    (envelopeDerivative * radialWell +
      envelope * radialWellDerivative) *
    angularSum;

  // Angular gradients are projected onto the tangent plane of the bond
  // direction, so polytope selectivity cannot change radial equilibrium.
  let scale = bondLength / max(r, 1e-9);
  let rawA = particleCrystalQuatRotate(qi, a.gradient);
  let rawB = particleCrystalQuatRotate(qj, b.gradient);
  let tangentA = rawA - direction * dot(rawA, direction);
  let tangentB = rawB - direction * dot(rawB, direction);
  let angularCoefficientA =
    0.5 * stiffness * envelope * radialWell *
    angularWellA * a.value;
  let angularCoefficientB =
    0.5 * stiffness * envelope * radialWell *
    angularWellB * b.value;
  let first = angularCoefficientA * scale * tangentA;
  let second = angularCoefficientB * scale * tangentB;

  let bondVector = direction * bondLength;
  let compatibility =
    envelope * radialWell *
    sqrt(max(angularWellA * angularWellB, 0.0));

  // A face/axis bond leaves one rotational degree of freedom unconstrained:
  // roll about the bond itself. Align the complete frames modulo the actual
  // polytope symmetry group, then penalize only that residual bond-axis twist.
  let grainError = particleGrainMisorientation(qi, qj, mode);
  let grainWidth = max(particleConfig.valenceGrain.y, 1e-4);
  let grainCompatibility =
    exp(-0.5 * pow(grainError.w / grainWidth, 2.0));
  let twistAngle = grainError.w * dot(grainError.xyz, direction);
  let torsionTorque =
    direction *
    (stiffness * max(particleConfig.valenceGrain.x, 0.0)) *
    compatibility * clamp(torsionGate, 0.0, 1.0) * twistAngle;

  let torqueFirst =
    cross(bondVector, angularCoefficientA * rawA) + torsionTorque;

  return ParticleValencePair(
    first - second + radialDerivative * direction,
    torqueFirst,
    compatibility,
    grainCompatibility
  );
}
fn particleValenceTargetCoordination(mode: u32) -> f32 {
  if (mode == 1u) { return 4.0; }   // tetrahedron faces
  if (mode == 2u) { return 6.0; }   // cube faces
  if (mode == 3u) { return 12.0; }  // rhombic dodecahedron faces
  if (mode == 4u) { return 8.0; }   // octahedron faces
  if (mode == 5u) { return 20.0; }  // icosahedron faces
  if (mode == 6u) { return 12.0; }  // dodecahedron faces
  return 24.0; // limited by the 24-neighbor graph for 30/32-face fields
}

@compute @workgroup_size(256)
fn particleBondOrderCommitMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) {
    particleBondOrder[index] = vec2<f32>(0.0);
    particleBondOrderScratch[index] = vec2<f32>(0.0);
    return;
  }
  particleBondOrder[index] =
    clamp(particleBondOrderScratch[index], vec2<f32>(0.0), vec2<f32>(1.0));
}

// Only mutually listed neighbors participate, so evaluating a pair from
// either endpoint yields equal opposite forces, and balanced orbital + spin torque.
fn particleValenceReciprocal(i: u32, j: u32) -> bool {
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot++) {
    if (slot >= particleConfig.control.z) { break; }
    let edge = particleNeighbors[j * PARTICLE_NEIGHBOR_SLOTS + slot];
    if (edge != PARTICLE_EMPTY && particleEdgeIndex(edge) == i) {
      return true;
    }
  }
  return false;
}

@compute @workgroup_size(256)
fn particleValenceRescaleMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  let generation = abs(particleStates[index].velocityLife.w);
  let old = particleValenceAngular[index];
  if (
    particleStates[index].positionRadius.w <= 0.0 ||
    abs(old.w - generation) >= 0.01
  ) {
    return;
  }
  let scale = max(particleValenceContinuity.x, 0.0);
  particleValenceAngular[index] = vec4<f32>(old.xyz * scale, old.w);
}

@compute @workgroup_size(256)
fn particleValenceSpinMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  let generation = abs(particleStates[index].velocityLife.w);
  if (particleStates[index].positionRadius.w <= 0.0) {
    particleValenceAngular[index] = vec4<f32>(0.0, 0.0, 0.0, generation);
    return;
  }
  let dt = clamp(particleConfig.dynamics.x, 0.0, 0.05);
  let old = particleValenceAngular[index];
  var L = select(vec3<f32>(0.0), old.xyz, abs(old.w - generation) < 0.01);
  L += dt * particleValenceTorque[index].xyz;
  let grainOrder = clamp(particleBondOrder[index].y, 0.0, 1.0);
  let spinDamping =
    max(particleConfig.valenceControl.w, 0.0) +
    max(particleConfig.valenceGrain.z, 0.0) *
      pow(grainOrder, max(particleConfig.valenceBondOrder.y, 0.01));
  L *= exp(-spinDamping * dt);
  let inertia = max(particleConfig.valenceControl.z, 1e-8);
  var omega = L / inertia;
  // Numerical safety rail only: no leaf may rotate by more than 0.25 rad in
  // one physics substep. This prevents low damping / transient parameter edits
  // from accumulating a spin state that can destroy the neighborhood before
  // damping has a chance to recover it.
  let omegaMagnitude = length(omega);
  let maxOmega = select(0.0, 0.25 / dt, dt > 1e-8);
  if (omegaMagnitude > maxOmega && maxOmega > 0.0) {
    omega *= maxOmega / omegaMagnitude;
    L = omega * inertia;
  }
  var q = particleCrystalFrame[index];
  if (dot(q,q) < 0.5) { q = vec4<f32>(0.0, 0.0, 0.0, 1.0); }
  // The leaf owns its rotational frame. Hierarchy passes may add angular
  // momentum later, but never overwrite orientation; that impulse naturally
  // affects the next substep.
  particleCrystalFrame[index] =
    particleCrystalIntegrateFrame(q, omega, dt);
  particleValenceAngular[index] = vec4<f32>(L, generation);
}

const PARTICLE_CRYSTAL_SIMPLE_CUBIC_SITE: array<u32, 64> = array<u32, 64>(
  1u, 5u, 1u, 2u, 3u, 0u, 4u, 0u, 5u, 5u, 5u, 0u, 0u, 0u, 0u, 0u,
  1u, 2u, 1u, 2u, 1u, 2u, 1u, 2u, 5u, 5u, 5u, 2u, 5u, 5u, 2u, 2u,
  3u, 3u, 4u, 4u, 3u, 4u, 4u, 4u, 3u, 0u, 3u, 0u, 3u, 0u, 3u, 0u,
  1u, 1u, 1u, 1u, 1u, 4u, 4u, 4u, 1u, 5u, 1u, 2u, 3u, 0u, 4u, 0u
);

const PARTICLE_CRYSTAL_BCC_SITE: array<u32, 64> = array<u32, 64>(
  0u, 0u, 0u, 3u, 0u, 2u, 7u, 1u, 0u, 2u, 2u, 6u, 2u, 2u, 2u, 1u,
  0u, 4u, 3u, 3u, 4u, 4u, 3u, 1u, 0u, 4u, 4u, 4u, 6u, 6u, 1u, 1u,
  0u, 0u, 7u, 7u, 5u, 5u, 5u, 1u, 0u, 2u, 5u, 5u, 2u, 2u, 5u, 1u,
  0u, 3u, 3u, 3u, 7u, 3u, 3u, 1u, 0u, 6u, 3u, 1u, 2u, 1u, 1u, 1u
);

const PARTICLE_CRYSTAL_DIAMOND_A_SITE: array<u32, 64> = array<u32, 64>(
  0u, 1u, 2u, 1u, 0u, 0u, 2u, 3u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 3u,
  1u, 1u, 1u, 1u, 1u, 1u, 2u, 3u, 1u, 1u, 1u, 1u, 0u, 1u, 3u, 3u,
  2u, 2u, 2u, 2u, 2u, 2u, 2u, 3u, 0u, 0u, 2u, 3u, 0u, 0u, 0u, 3u,
  2u, 1u, 2u, 2u, 2u, 3u, 2u, 3u, 0u, 1u, 2u, 3u, 0u, 3u, 3u, 3u
);

const PARTICLE_CRYSTAL_DIAMOND_B_SITE: array<u32, 64> = array<u32, 64>(
  3u, 3u, 3u, 0u, 3u, 2u, 1u, 0u, 3u, 2u, 3u, 2u, 2u, 2u, 1u, 2u,
  3u, 0u, 0u, 0u, 3u, 2u, 0u, 0u, 3u, 2u, 2u, 2u, 2u, 2u, 2u, 2u,
  3u, 3u, 1u, 0u, 1u, 1u, 1u, 1u, 3u, 2u, 1u, 1u, 1u, 1u, 1u, 1u,
  3u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 3u, 2u, 0u, 0u, 1u, 2u, 1u, 0u
);

fn particleCrystalClassify(localDirection: vec3<f32>) -> u32 {
  var code = 0u;
  for (var axis = 0u; axis < 6u; axis = axis + 1u) {
    if (dot(localDirection, particleQ18Axis(axis)) >= 0.0) {
      code = code | (1u << axis);
    }
  }
  return code;
}

fn particleCrystalSiteCount(mode: u32) -> u32 {
  if (mode == 1u) { return 4u; } // diamond A/B
  if (mode == 2u) { return 6u; } // simple cubic
  if (mode == 3u) { return 8u; } // body-centered cubic coordination
  return 0u;
}

fn particleCrystalSublattice(mode: u32, index: u32) -> u32 {
  return select(0u, index & 1u, mode == 1u);
}

fn particleCrystalSiteFromCode(
  mode: u32,
  sublattice: u32,
  code: u32
) -> u32 {
  let c = code & 63u;
  if (mode == 1u) {
    return select(
      PARTICLE_CRYSTAL_DIAMOND_A_SITE[c],
      PARTICLE_CRYSTAL_DIAMOND_B_SITE[c],
      sublattice != 0u
    );
  }
  if (mode == 2u) {
    return PARTICLE_CRYSTAL_SIMPLE_CUBIC_SITE[c];
  }
  if (mode == 3u) {
    return PARTICLE_CRYSTAL_BCC_SITE[c];
  }
  return PARTICLE_EMPTY;
}

fn particleCrystalCandidateCompatible(
  mode: u32,
  index: u32,
  candidate: u32
) -> bool {
  if (mode == 1u) {
    return ((index ^ candidate) & 1u) != 0u;
  }
  return true;
}

fn particleCrystalReciprocalSite(mode: u32, site: u32) -> u32 {
  if (mode == 1u) {
    return site;
  }
  return site ^ 1u;
}

fn particleCrystalTargetDirection(
  mode: u32,
  sublattice: u32,
  site: u32
) -> vec3<f32> {
  // These tiny motif tables are compiled from actual subgraphs of the
  // down-projected hexeract. Runtime crystallography is only table lookup.
  if (mode == 1u) {
    var targetDirection = vec3<f32>(0.0);
    switch site {
      case 0u: {
        targetDirection = vec3<f32>(
          -0.934172358962716, 0.356822089773090, 0.0
        );
      }
      case 1u: {
        targetDirection = vec3<f32>(
          0.356822089773090, 0.0, -0.934172358962716
        );
      }
      case 2u: {
        targetDirection = vec3<f32>(
          0.0, -0.934172358962716, 0.356822089773090
        );
      }
      case 3u: {
        targetDirection = vec3<f32>(
          0.577350269189626, 0.577350269189626, 0.577350269189626
        );
      }
      default: {}
    }
    return select(targetDirection, -targetDirection, sublattice != 0u);
  }

  if (mode == 2u) {
    switch site {
      case 0u: {
        return vec3<f32>(
          -0.309016994374947, 0.809016994374947, 0.5
        );
      }
      case 1u: {
        return vec3<f32>(
          0.309016994374947, -0.809016994374947, -0.5
        );
      }
      case 2u: {
        return vec3<f32>(
          0.809016994374947, 0.5, -0.309016994374947
        );
      }
      case 3u: {
        return vec3<f32>(
          -0.809016994374947, -0.5, 0.309016994374947
        );
      }
      case 4u: {
        return vec3<f32>(
          0.5, -0.309016994374947, 0.809016994374947
        );
      }
      case 5u: {
        return vec3<f32>(
          -0.5, 0.309016994374947, -0.809016994374947
        );
      }
      default: { return vec3<f32>(0.0); }
    }
  }

  if (mode == 3u) {
    switch site {
      case 0u: {
        return vec3<f32>(
          -0.577350269189626, -0.577350269189626, -0.577350269189626
        );
      }
      case 1u: {
        return vec3<f32>(
          0.577350269189626, 0.577350269189626, 0.577350269189626
        );
      }
      case 2u: {
        return vec3<f32>(
          -0.934172358962716, 0.356822089773090, 0.0
        );
      }
      case 3u: {
        return vec3<f32>(
          0.934172358962716, -0.356822089773090, 0.0
        );
      }
      case 4u: {
        return vec3<f32>(
          0.356822089773090, 0.0, -0.934172358962716
        );
      }
      case 5u: {
        return vec3<f32>(
          -0.356822089773090, 0.0, 0.934172358962716
        );
      }
      case 6u: {
        return vec3<f32>(
          0.0, 0.934172358962716, -0.356822089773090
        );
      }
      case 7u: {
        return vec3<f32>(
          0.0, -0.934172358962716, 0.356822089773090
        );
      }
      default: { return vec3<f32>(0.0); }
    }
  }

  return vec3<f32>(0.0);
}

fn particleCrystalEffectiveNeighborCount(mode: u32) -> u32 {
  return min(
    max(particleConfig.control.z, particleCrystalSiteCount(mode)),
    PARTICLE_NEIGHBOR_SLOTS
  );
}

fn particleCrystalRestLength(mode: u32, radius: f32) -> f32 {
  let bondLength = max(
    particleConfig.graphDynamics.w,
    max(radius * 2.0, 1e-6)
  );
  let spacingOverride = max(particleConfig.crystalMaterial.z, 0.0);
  return max(
    select(bondLength, spacingOverride, spacingOverride > 1e-6),
    max(radius * 2.0, 1e-6)
  );
}



fn particleHierarchyLevelCount(level: u32) -> u32 {
  var count =
    (particleConfig.control.x + PARTICLE_HIERARCHY_FANOUT - 1u) /
    PARTICLE_HIERARCHY_FANOUT;
  if (level == 0u) { return count; }
  count = (count + PARTICLE_HIERARCHY_FANOUT - 1u) /
    PARTICLE_HIERARCHY_FANOUT;
  if (level == 1u) { return count; }
  count = (count + PARTICLE_HIERARCHY_FANOUT - 1u) /
    PARTICLE_HIERARCHY_FANOUT;
  if (level == 2u) { return count; }
  return (count + PARTICLE_HIERARCHY_FANOUT - 1u) /
    PARTICLE_HIERARCHY_FANOUT;
}

fn particleHierarchyLevelBase(level: u32) -> u32 {
  if (level == 0u) { return PARTICLE_HIERARCHY_L0_BASE; }
  if (level == 1u) { return PARTICLE_HIERARCHY_L1_BASE; }
  if (level == 2u) { return PARTICLE_HIERARCHY_L2_BASE; }
  return PARTICLE_HIERARCHY_L3_BASE;
}

fn particleHierarchyEmptyNode(level: u32) -> ParticleHierarchyNode {
  return ParticleHierarchyNode(
    vec4<f32>(0.0),
    vec4<f32>(0.0),
    vec4<f32>(0.0),
    vec4<f32>(0.0),
    vec4<f32>(0.0),
    vec4<f32>(0.0, 0.0, 0.0, f32(level))
  );
}

fn particleHierarchyAccumulatePointInertia(
  r: vec3<f32>,
  mass: f32,
  inertiaA: ptr<function, vec4<f32>>,
  inertiaB: ptr<function, vec4<f32>>
) {
  (*inertiaA).x = (*inertiaA).x + mass * (r.y * r.y + r.z * r.z);
  (*inertiaA).y = (*inertiaA).y - mass * r.x * r.y;
  (*inertiaA).z = (*inertiaA).z - mass * r.x * r.z;
  (*inertiaA).w = (*inertiaA).w + mass * (r.x * r.x + r.z * r.z);
  (*inertiaB).x = (*inertiaB).x - mass * r.y * r.z;
  (*inertiaB).y = (*inertiaB).y + mass * (r.x * r.x + r.y * r.y);
}

@compute @workgroup_size(256)
fn particleHierarchyReduceMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let level = min(particleHierarchyConfig.control.x, 3u);
  let localNode = id.x;
  let levelCount = particleHierarchyLevelCount(level);
  if (localNode >= levelCount) { return; }

  let outputIndex = particleHierarchyLevelBase(level) + localNode;
  let childStart = localNode * PARTICLE_HIERARCHY_FANOUT;

  var totalMass = 0.0;
  var weightedPosition = vec3<f32>(0.0);
  var weightedVelocity = vec3<f32>(0.0);
  var childCount = 0u;

  if (level == 0u) {
    let childEnd = min(
      childStart + PARTICLE_HIERARCHY_FANOUT,
      particleConfig.control.x
    );
    for (var sortedSlot = childStart; sortedSlot < childEnd; sortedSlot++) {
      let particleIndex = particleNext[sortedSlot];
      if (
        particleIndex >= particleConfig.control.x ||
        particleStates[particleIndex].positionRadius.w <= 0.0
      ) {
        continue;
      }
      let mass = 1.0;
      totalMass = totalMass + mass;
      weightedPosition = weightedPosition +
        particleStates[particleIndex].positionRadius.xyz * mass;
      weightedVelocity = weightedVelocity +
        particleStates[particleIndex].velocityLife.xyz * mass;
      childCount = childCount + 1u;

      var link =
        (localNode & PARTICLE_HIERARCHY_NODE_MASK) |
        PARTICLE_HIERARCHY_PARENT |
        PARTICLE_HIERARCHY_STRUCTURAL;
      if (u32(round(max(particleConfig.crystalMaterial.x, 0.0))) != 0u) {
        link = link | PARTICLE_HIERARCHY_CRYSTAL;
      }
      particleHierarchyLinks[particleIndex] = link;
    }
  } else {
    let childLevel = level - 1u;
    let childBase = particleHierarchyLevelBase(childLevel);
    let childLevelCount = particleHierarchyLevelCount(childLevel);
    let childEnd = min(
      childStart + PARTICLE_HIERARCHY_FANOUT,
      childLevelCount
    );
    for (var childLocal = childStart; childLocal < childEnd; childLocal++) {
      let child = particleHierarchyNodes[childBase + childLocal];
      let mass = child.positionMass.w;
      if (mass <= 0.0) { continue; }
      totalMass = totalMass + mass;
      weightedPosition = weightedPosition + child.positionMass.xyz * mass;
      weightedVelocity = weightedVelocity + child.velocityExtent.xyz * mass;
      childCount = childCount + 1u;
    }
  }

  if (totalMass <= 0.0) {
    particleHierarchyNodes[outputIndex] =
      particleHierarchyEmptyNode(level);
    return;
  }

  let center = weightedPosition / totalMass;
  let velocity = weightedVelocity / totalMass;
  var angularMomentum = vec3<f32>(0.0);
  var inertiaA = vec4<f32>(0.0);
  var inertiaB = vec4<f32>(0.0);
  var extent = 0.0;
  // Coarse field frame is an observed orientational moment, not a new bonded
  // object. Near-zero coherence means NO meaningful parent polytope frame.
  let valenceActive = particleConfig.valenceControl.x > 0.5 &&
    particleConfig.crystalMaterial.x < 0.5;
  let valenceMode = u32(clamp(round(particleConfig.valenceControl.x), 1.0, 8.0));
  var quatSum = vec4<f32>(0.0);
  var quatReference = vec4<f32>(0.0, 0.0, 0.0, 1.0);
  var quatWeight = 0.0;
  var hasReference = false;

  if (level == 0u) {
    let childEnd = min(
      childStart + PARTICLE_HIERARCHY_FANOUT,
      particleConfig.control.x
    );
    for (var sortedSlot = childStart; sortedSlot < childEnd; sortedSlot++) {
      let particleIndex = particleNext[sortedSlot];
      if (
        particleIndex >= particleConfig.control.x ||
        particleStates[particleIndex].positionRadius.w <= 0.0
      ) {
        continue;
      }
      let r = particleStates[particleIndex].positionRadius.xyz - center;
      let dv = particleStates[particleIndex].velocityLife.xyz - velocity;
      let mass = 1.0;
      angularMomentum = angularMomentum + cross(r, dv * mass);
      if (valenceActive) {
        var q = particleCrystalFrame[particleIndex];
        if (dot(q,q) > 0.5) {
          q = normalize(q);
          if (!hasReference) { quatReference = q; hasReference = true; }
          q = particleAlignEquivalentFieldFrame(quatReference, q, valenceMode);
          quatSum += q * mass;
          quatWeight += mass;
        }
      }
      if (particleConfig.valenceControl.x > 0.5 &&
          particleConfig.crystalMaterial.x < 0.5) {
        let spin = particleValenceAngular[particleIndex];
        if (abs(spin.w - abs(particleStates[particleIndex].velocityLife.w)) < 0.01) {
          angularMomentum += spin.xyz;
        }
        // I_leaf * identity, via the parallel-axis theorem.
        let intrinsicI = max(particleConfig.valenceControl.z, 1e-8);
        inertiaA.x += intrinsicI;
        inertiaA.w += intrinsicI;
        inertiaB.y += intrinsicI;
      }
      particleHierarchyAccumulatePointInertia(
        r, mass, &inertiaA, &inertiaB
      );
      extent = max(
        extent,
        length(r) + max(particleStates[particleIndex].positionRadius.w, 0.0)
      );
    }
  } else {
    let childLevel = level - 1u;
    let childBase = particleHierarchyLevelBase(childLevel);
    let childLevelCount = particleHierarchyLevelCount(childLevel);
    let childEnd = min(
      childStart + PARTICLE_HIERARCHY_FANOUT,
      childLevelCount
    );
    for (var childLocal = childStart; childLocal < childEnd; childLocal++) {
      let child = particleHierarchyNodes[childBase + childLocal];
      let mass = child.positionMass.w;
      if (mass <= 0.0) { continue; }
      let r = child.positionMass.xyz - center;
      let dv = child.velocityExtent.xyz - velocity;
      if (valenceActive) {
        let coherence = clamp(child.angularVelocity.w, 0.0, 1.0);
        let contribution = coherence * mass;
        var q = particleHierarchyFrame[childBase + childLocal];
        if (contribution > 0.0 && dot(q,q) > 0.5) {
          q = normalize(q);
          if (!hasReference) { quatReference = q; hasReference = true; }
          q = particleAlignEquivalentFieldFrame(quatReference, q, valenceMode);
          quatSum += q * contribution;
          quatWeight += contribution;
        }
      }

      angularMomentum = angularMomentum +
        child.angularMomentum.xyz +
        cross(r, dv * mass);

      inertiaA = inertiaA + child.inertiaA;
      inertiaB = inertiaB + vec4<f32>(
        child.inertiaB.x,
        child.inertiaB.y,
        0.0,
        0.0
      );
      particleHierarchyAccumulatePointInertia(
        r, mass, &inertiaA, &inertiaB
      );
      extent = max(extent, length(r) + child.velocityExtent.w);
    }
  }

  let provisional = ParticleHierarchyNode(
    vec4<f32>(center, totalMass),
    vec4<f32>(velocity, extent),
    vec4<f32>(angularMomentum, 0.0),
    vec4<f32>(0.0),
    inertiaA,
    vec4<f32>(inertiaB.x, inertiaB.y, f32(childCount), f32(level))
  );
  let omega = particleHierarchyAngularVelocity(provisional);
  let rawCoherence = select(
    0.0, length(quatSum) / max(quatWeight, 1e-9), quatWeight > 0.0
  );
  // Best-match averaging on SO(3)/G has a non-zero random baseline that grows
  // with symmetry order. Store a normalized material-order parameter instead:
  // random ~= 0, symmetry-aligned ~= 1.
  let randomBaseline = select(
    select(0.937, 0.967, valenceMode >= 5u),
    0.900,
    valenceMode == 1u
  );
  let coherence = clamp(
    (rawCoherence - randomBaseline) / max(1.0 - randomBaseline, 1e-4),
    0.0, 1.0
  );
  let normalizedFrame = quatSum *
    inverseSqrt(max(dot(quatSum, quatSum), 1e-12));
  particleHierarchyFrame[outputIndex] =
    select(vec4<f32>(0.0, 0.0, 0.0, 1.0), normalizedFrame,
      quatWeight > 1e-8 && dot(quatSum,quatSum) > 1e-10);
  particleHierarchyNodes[outputIndex] = ParticleHierarchyNode(
    provisional.positionMass,
    provisional.velocityExtent,
    provisional.angularMomentum,
    vec4<f32>(omega, coherence),
    provisional.inertiaA,
    provisional.inertiaB
  );
}

fn particleHierarchyAngularVelocity(
  node: ParticleHierarchyNode
) -> vec3<f32> {
  var a = node.inertiaA.x;
  let b = node.inertiaA.y;
  let c = node.inertiaA.z;
  var d = node.inertiaA.w;
  let e = node.inertiaB.x;
  var f = node.inertiaB.y;

  var det =
    a * (d * f - e * e) -
    b * (b * f - c * e) +
    c * (b * e - c * d);

  // Preserve exact angular momentum for well-conditioned 3D clusters. Only
  // regularize nearly singular line/sheet clusters where inversion would
  // otherwise amplify floating-point noise.
  if (abs(det) <= 1e-10) {
    let trace = max(a + d + f, 0.0);
    let regularization = max(trace * 1e-6, 1e-9);
    a = a + regularization;
    d = d + regularization;
    f = f + regularization;
    det =
      a * (d * f - e * e) -
      b * (b * f - c * e) +
      c * (b * e - c * d);
  }
  if (abs(det) <= 1e-12) { return vec3<f32>(0.0); }

  let l = node.angularMomentum.xyz;
  return vec3<f32>(
    (d * f - e * e) * l.x +
      (c * e - b * f) * l.y +
      (b * e - c * d) * l.z,
    (c * e - b * f) * l.x +
      (a * f - c * c) * l.y +
      (b * c - a * e) * l.z,
    (b * e - c * d) * l.x +
      (b * c - a * e) * l.y +
      (a * d - b * b) * l.z
  ) / det;
}


@compute @workgroup_size(256)
fn particleHierarchyCollideMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let localNode = id.x;
  let level = min(particleHierarchyConfig.control.x, 3u);
  if (level != 0u || localNode >= particleHierarchyLevelCount(0u)) {
    return;
  }

  let nodeIndex = PARTICLE_HIERARCHY_L0_BASE + localNode;
  var node = particleHierarchyNodes[nodeIndex];
  if (node.positionMass.w <= 0.0) { return; }

  let dt = max(min(particleConfig.dynamics.x, 0.05), 1e-6);
  let center = node.positionMass.xyz;
  let extent = max(node.velocityExtent.w, 1e-6);
  var velocity = node.velocityExtent.xyz;

  // Mouse interaction acts on structural clusters, not individual leaves.
  // Position correction is converted into a one-step velocity correction so
  // the entire body receives the contact instead of crushing local particles.
  let capsuleResult =
    particleApplyCapsuleImpulse(center, velocity, extent);
  velocity = capsuleResult.velocity +
    (capsuleResult.position - center) / dt;

  // Volume contacts use the cluster bounding sphere. Different L0 clusters
  // contacting at different places produce different impulses; upper
  // reduction converts those into whole-body translation and angular momentum.
  let minBound = particleConfig.volumeMin.xyz + vec3<f32>(extent);
  let maxBound = particleConfig.volumeMax.xyz - vec3<f32>(extent);
  let bounce = clamp(particleConfig.volumeMax.w, 0.0, 1.0);
  let predicted = center + velocity * dt;

  for (var axis = 0u; axis < 3u; axis = axis + 1u) {
    if (predicted[axis] < minBound[axis]) {
      let penetration = minBound[axis] - predicted[axis];
      velocity[axis] =
        abs(velocity[axis]) * bounce + penetration / dt;
    } else if (predicted[axis] > maxBound[axis]) {
      let penetration = predicted[axis] - maxBound[axis];
      velocity[axis] =
        -abs(velocity[axis]) * bounce - penetration / dt;
    }
  }

  node.velocityExtent = vec4<f32>(velocity, extent);
  particleHierarchyNodes[nodeIndex] = node;
}


// Band-separated interacting coarse particles. A level-L node is a physical
// aggregate with center, mass, spin, inertia and local polytope orientation.
// The same angular valence potential used by leaves is evaluated at a scaled
// separation. The bands exclude shorter interactions already owned by finer
// levels; there is no extra rigid-body velocity or positional projection.
@compute @workgroup_size(256)
fn particleHierarchyPairMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let level = min(particleHierarchyConfig.control.x, 3u);
  let local = id.x;
  let count = particleHierarchyLevelCount(level);
  if (local >= count) { return; }
  let index = particleHierarchyLevelBase(level) + local;
  let sourceNode = particleHierarchyNodes[index];
  var force = vec3<f32>(0.0);
  var torque = vec3<f32>(0.0);
  if (sourceNode.positionMass.w > 0.0 && count > 1u) {
    let baseCutoff = max(particleConfig.valenceControl.y, 1e-6);
    let scaleStep = 3.17480210394; // cube root of 32 children
    let scale = pow(scaleStep, f32(level + 1u));
    let high = scale * baseCutoff;
    let low = select(baseCutoff, high / scaleStep, level > 0u);
    let mode = u32(clamp(round(particleConfig.valenceControl.x), 1.0, 8.0));
    let stiffness = particleConfig.valenceParams.w;
    let strength = max(particleConfig.crystalMaterial.w, 0.0);
    let coherenceSelf = clamp(sourceNode.angularVelocity.w, 0.0, 1.0);
    let frameSelf = particleHierarchyFrame[index];
    let begin = select(0u, local - 8u, local > 8u);
    let end = min(count, local + 9u);
    for (var neighbor = begin; neighbor < end; neighbor++) {
      if (neighbor == local) { continue; }
      let otherIndex = particleHierarchyLevelBase(level) + neighbor;
      let other = particleHierarchyNodes[otherIndex];
      if (other.positionMass.w <= 0.0) { continue; }
      let delta = other.positionMass.xyz - sourceNode.positionMass.xyz;
      let distance = length(delta);
      // A coarse particle may interact only outside the physical extent of
      // both aggregates; overlapping descendants are still owned by finer levels.
      let separationFloor = max(
        low,
        0.9 * (sourceNode.velocityExtent.w + other.velocityExtent.w)
      );
      if (distance <= separationFloor || distance >= high) { continue; }
      let coherenceOther = clamp(other.angularVelocity.w, 0.0, 1.0);
      // Do not alter the leaf crystal's energy landscape while it is forming.
      // Multilevel interactions emerge only after BOTH aggregates possess a
      // well-defined field orientation modulo the polytope symmetry group.
      let order = smoothstep(
        0.30, 0.75, min(coherenceSelf, coherenceOther)
      );
      let coupling = order * clamp(strength / 50.0, 0.0, 1.0);
      if (coupling <= 1e-5) { continue; }
      let scaleMass = sqrt(sourceNode.positionMass.w * other.positionMass.w);
      let pair = particleValencePairForFirst(
        delta / scale, frameSelf, particleHierarchyFrame[otherIndex],
        mode, baseCutoff, stiffness * scaleMass * coupling,
        0.0
      );
      // U(coarse) = scale * U(leaf, delta/scale): spatial derivative
      // remains pair.force; rotational derivative grows with scale.
      force += pair.force;
      torque += pair.torque * scale;
    }
  }
  particleHierarchyForce[index] = vec4<f32>(force, 0.0);
  particleHierarchyTorque[index] = vec4<f32>(torque, 0.0);
}

@compute @workgroup_size(256)
fn particleHierarchyApplyMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }

  let strength = max(particleConfig.crystalMaterial.w, 0.0);
  if (strength <= 1e-6) { return; }
  let valenceActive = particleConfig.valenceControl.x > 0.5 &&
    particleConfig.valenceParams.w > 1e-6 &&
    particleConfig.crystalMaterial.x < 0.5;
  if (valenceActive) {
    let link = particleHierarchyLinks[index];
    if ((link & PARTICLE_HIERARCHY_PARENT) == 0u) { return; }
    let l0 = link & PARTICLE_HIERARCHY_NODE_MASK;
    let position = particleStates[index].positionRadius.xyz;
    let velocity = particleStates[index].velocityLife.xyz;
    let oldSpin = particleValenceAngular[index];
    let generation = abs(particleStates[index].velocityLife.w);
    let dt = clamp(particleConfig.dynamics.x, 0.0, 0.05);
    let intrinsicI = max(particleConfig.valenceControl.z, 1e-8);
    var impulseV = vec3<f32>(0.0);
    var impulseSpin = vec3<f32>(0.0);
    // A multilevel particle carries forces and angular impulses. It does NOT
    // prescribe any child's velocity, position or fixed relative coordinates.
    // Every descendant receives a share of each parent's *incremental* force.
    for (var level = 0u; level < 4u; level++) {
      let localNode = l0 >> (level * 5u);
      if (localNode >= particleHierarchyLevelCount(level)) { continue; }
      let nodeIndex = particleHierarchyLevelBase(level) + localNode;
      let node = particleHierarchyNodes[nodeIndex];
      let mass = node.positionMass.w;
      if (mass <= 0.0) { continue; }
      let force = particleHierarchyForce[nodeIndex].xyz;
      let torque = particleHierarchyTorque[nodeIndex].xyz;
      // Solve J = I * delta(omega) with the SAME inertia tensor built from
      // leaf positions and intrinsic rotational moments in the upward pass.
      var impulseNode = node;
      impulseNode.angularMomentum = vec4<f32>(torque, 0.0);
      let angularAcceleration = particleHierarchyAngularVelocity(impulseNode);
      impulseV += dt * (force / mass +
        cross(angularAcceleration, position - node.positionMass.xyz));
      if (abs(oldSpin.w - generation) <= 0.01) {
        impulseSpin += dt * intrinsicI * angularAcceleration;
      }
    }
    particleStates[index].velocityLife =
      vec4<f32>(velocity + impulseV, particleStates[index].velocityLife.w);
    if (abs(oldSpin.w - generation) <= 0.01) {
      particleValenceAngular[index] =
        vec4<f32>(oldSpin.xyz + impulseSpin, generation);
    }
    return;
  }

  let link = particleHierarchyLinks[index];
  if (
    (link & PARTICLE_HIERARCHY_PARENT) == 0u ||
    (link & PARTICLE_HIERARCHY_STRUCTURAL) == 0u
  ) {
    return;
  }

  let l0 = link & PARTICLE_HIERARCHY_NODE_MASK;
  let position = particleStates[index].positionRadius.xyz;
  let velocity = particleStates[index].velocityLife.xyz;

  // The highest valid ancestor is the body's fastest information channel.
  // Lower hierarchy levels exist to aggregate local contacts and will later
  // support compliant substructure; rigid bulk motion uses the coarsest node.
  var targetVelocity = velocity;
  var foundTarget = false;
  for (var reverseLevel = 0u; reverseLevel < 4u; reverseLevel++) {
    let level = 3u - reverseLevel;
    let localNode = l0 >> (level * 5u);
    if (localNode >= particleHierarchyLevelCount(level)) { continue; }
    let node = particleHierarchyNodes[
      particleHierarchyLevelBase(level) + localNode
    ];
    if (node.positionMass.w <= 0.0) { continue; }
    targetVelocity =
      node.velocityExtent.xyz +
      cross(
        node.angularVelocity.xyz,
        position - node.positionMass.xyz
      );
    foundTarget = true;
    break;
  }

  if (foundTarget) {
    let dt = min(max(particleConfig.dynamics.x, 0.0), 0.05);
    let response = 1.0 - exp(-strength * dt * 6.0);
    let nextVelocity = mix(velocity, targetVelocity, response);
    particleStates[index].velocityLife = vec4<f32>(
      nextVelocity,
      particleStates[index].velocityLife.w
    );
  }
}

@compute @workgroup_size(256)
fn particleGraphDynamicsMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }

  let particle = particleStates[index];
  let selfPosition = particle.positionRadius.xyz;
  let selfVelocity = particle.velocityLife.xyz;
  let surfaceGuidanceState = particleGraphForce[index];
  let crystalMode = u32(round(max(particleConfig.crystalMaterial.x, 0.0)));
  let crystalBondStrength = max(particleConfig.crystalMaterial.y, 0.0);
  let crystalActive = crystalMode != 0u && crystalBondStrength > 1e-6;
  let crystalSublattice = particleCrystalSublattice(crystalMode, index);
  let requested = max(
    particleCrystalEffectiveNeighborCount(crystalMode),
    1u
  );
  let searchRadius = max(particleConfig.shapeTime.y, 1e-6);
  let searchRadius2 = searchRadius * searchRadius;
  let restLength = max(
    particleConfig.graphDynamics.w,
    max(particle.positionRadius.w * 2.0, 1e-6)
  );
  let crystalRestLength = particleCrystalRestLength(
    crystalMode,
    particle.positionRadius.w
  );

  var force = vec3<f32>(0.0);
  var found = 0u;
  var crystalForce = vec3<f32>(0.0);
  var crystalFound = 0u;
  var angularVelocitySum = vec3<f32>(0.0);
  var angularVelocityCount = 0u;
  var crystalFrame = vec4<f32>(0.0, 0.0, 0.0, 1.0);
  if (crystalActive) {
    crystalFrame = particleCrystalFrame[index];
    if (dot(crystalFrame, crystalFrame) < 0.5) {
      crystalFrame = vec4<f32>(0.0, 0.0, 0.0, 1.0);
    } else {
      crystalFrame = normalize(crystalFrame);
    }
  }
  let valenceMode = u32(clamp(round(particleConfig.valenceControl.x), 0.0, 8.0));
  let valenceActive = valenceMode > 0u &&
    particleConfig.valenceParams.w > 1e-6 && !crystalActive;
  var valenceForce = vec3<f32>(0.0);
  var valenceTorque = vec3<f32>(0.0);
  var valenceCompatibility = 0.0;
  var valenceGrainWeighted = 0.0;
  var valenceGrainWeight = 0.0;
  let selfQ = particleCrystalFrame[index];
  let base = index * PARTICLE_NEIGHBOR_SLOTS;
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    if (slot >= requested) { break; }
    let edgeOffset = base + slot;
    var edge = particleNeighbors[edgeOffset];
    if (edge == PARTICLE_EMPTY) { continue; }
    let neighbor = particleEdgeIndex(edge);
    if (
      neighbor == index ||
      neighbor >= particleConfig.control.x ||
      particleStates[neighbor].positionRadius.w <= 0.0
    ) {
      continue;
    }

    let other = particleStates[neighbor];
    let crystalBonded = crystalActive && particleEdgeIsCrystal(edge);
    let delta = other.positionRadius.xyz - selfPosition;
    let distance2 = dot(delta, delta);
    let crystalDynamicsRadius = max(
      searchRadius,
      crystalRestLength * 1.75
    );
    let edgeMaxDistance2 = select(
      searchRadius2,
      crystalDynamicsRadius * crystalDynamicsRadius,
      crystalBonded
    );
    if (
      distance2 <= 1e-12 ||
      distance2 > edgeMaxDistance2
    ) {
      continue;
    }

    let distance = sqrt(distance2);
    let direction = delta / distance;

    if (valenceActive &&
        distance < max(particleConfig.valenceControl.y, 1e-6) &&
        particleValenceReciprocal(index, neighbor)) {
      let orderSelf = clamp(
        particleBondOrder[index], vec2<f32>(0.0), vec2<f32>(1.0)
      );
      let orderOther = clamp(
        particleBondOrder[neighbor], vec2<f32>(0.0), vec2<f32>(1.0)
      );
      let bondCooperation = sqrt(max(orderSelf.x * orderOther.x, 0.0));
      let grainCooperation = sqrt(max(orderSelf.y * orderOther.y, 0.0));
      let grainInfluence = clamp(particleConfig.valenceGrain.w, 0.0, 1.0);
      let cooperativeOrder =
        bondCooperation *
        mix(1.0, grainCooperation, grainInfluence);
      let cooperativeMultiplier = 1.0 +
        max(particleConfig.valenceBondOrder.x, 0.0) *
        pow(
          cooperativeOrder,
          max(particleConfig.valenceBondOrder.y, 0.01)
        );

      // Either endpoint being established is enough to provide an epitaxial
      // frame for a newcomer. Two disordered particles do not torsion-lock.
      let torsionGate =
        orderSelf.x + orderOther.x - orderSelf.x * orderOther.x;

      let pair = particleValencePairForFirst(
        delta, selfQ, particleCrystalFrame[neighbor],
        valenceMode, particleConfig.valenceControl.y,
        particleConfig.valenceParams.w * cooperativeMultiplier,
        torsionGate);
      valenceForce += pair.force;
      valenceTorque += pair.torque;
      valenceCompatibility += pair.compatibility;
      valenceGrainWeighted +=
        pair.compatibility * pair.grainCompatibility;
      valenceGrainWeight += pair.compatibility;
    }
    let relativeVelocity = other.velocityLife.xyz - selfVelocity;

    if (crystalBonded) {
      let crystalSite = particleEdgeSite(edge);
      if (crystalSite < particleCrystalSiteCount(crystalMode)) {
        let targetLocal = particleCrystalTargetDirection(
          crystalMode,
          crystalSublattice,
          crystalSite
        );
        let targetWorld = particleCrystalQuatRotate(
          crystalFrame,
          targetLocal
        );
        let maturity = select(
          min(
            (f32(particleEdgeAge(edge)) + 1.0) /
              (f32(PARTICLE_EDGE_AGE_MAX) + 1.0),
            1.0
          ),
          1.0,
          particleEdgeIsLocked(edge)
        );
        let crystalError = delta - targetWorld * crystalRestLength;
        crystalForce = crystalForce +
          crystalError *
          (crystalBondStrength * maturity / max(crystalRestLength, 1e-6));
        crystalFound = crystalFound + 1u;

        // Only structural edges advect the material frame. Generic KNN edges
        // must not rotate the lattice merely because they happen to pass by.
        angularVelocitySum = angularVelocitySum +
          cross(delta, relativeVelocity) / max(distance2, 1e-12);
        angularVelocityCount = angularVelocityCount + 1u;
      }
    }

    let strain = clamp((distance - restLength) / restLength, -1.0, 2.0);
    let compression = max(-strain, 0.0);
    let tension = max(strain, 0.0);

    // Compression is deliberately stiffer than extension. This gives the
    // graph a material-like exclusion response without turning it into a
    // rigid spring lattice.
    let graphTension = select(
      particleConfig.graphDynamics.y * tension,
      0.0,
      crystalActive && !crystalBonded
    );
    force = force
      - direction *
        particleConfig.graphDynamics.x * compression * compression
      + direction * graphTension;

    // Damp only relative motion along the edge. Tangential circulation is
    // preserved, unlike ordinary boid alignment / isotropic viscosity.
    let relativeNormalVelocity = dot(
      other.velocityLife.xyz - selfVelocity,
      direction
    );
    force = force +
      direction *
      particleConfig.graphDynamics.z *
      relativeNormalVelocity;

    found = found + 1u;
  }

  if (found > 0u) {
    force = force / f32(found);
  }
  if (crystalFound > 0u) {
    force = force + crystalForce / f32(crystalFound);
  }

  if (valenceActive) {
    force += valenceForce;
    particleValenceTorque[index] = vec4<f32>(valenceTorque, 0.0);
    let currentOrder = clamp(
      particleBondOrder[index], vec2<f32>(0.0), vec2<f32>(1.0)
    );
    let observedBond = clamp(
      valenceCompatibility /
        max(particleValenceTargetCoordination(valenceMode), 1.0),
      0.0, 1.0
    );
    let observedGrain = select(
      0.0,
      clamp(valenceGrainWeighted / max(valenceGrainWeight, 1e-8), 0.0, 1.0),
      valenceGrainWeight > 1e-8
    );
    let observedOrder = vec2<f32>(observedBond, observedGrain);
    let growth = max(particleConfig.valenceBondOrder.z, 0.0);
    let decay = max(particleConfig.valenceBondOrder.w, 0.0);
    let rate = vec2<f32>(
      select(decay, growth, observedOrder.x > currentOrder.x),
      select(decay, growth, observedOrder.y > currentOrder.y)
    );
    let response = vec2<f32>(1.0) - exp(
      -rate * clamp(particleConfig.dynamics.x, 0.0, 0.05)
    );
    particleBondOrderScratch[index] =
      mix(currentOrder, observedOrder, response);
  }
  if (crystalActive) {
    var frameAngularVelocity = vec3<f32>(0.0);
    var updateCrystalFrame = false;
    let hierarchyActive = particleConfig.crystalMaterial.w > 1e-6;

    if (hierarchyActive) {
      // Bulk orientation belongs to the structural graph. The parent node's
      // angular velocity is derived from conserved cluster angular momentum,
      // so local bond noise cannot feed itself back into endless torque.
      let hierarchyLink = particleHierarchyLinks[index];
      if (
        (hierarchyLink & PARTICLE_HIERARCHY_PARENT) != 0u &&
        (hierarchyLink & PARTICLE_HIERARCHY_STRUCTURAL) != 0u
      ) {
        let parentLocal =
          hierarchyLink & PARTICLE_HIERARCHY_NODE_MASK;
        if (parentLocal < particleHierarchyLevelCount(0u)) {
          let parent = particleHierarchyNodes[
            PARTICLE_HIERARCHY_L0_BASE + parentLocal
          ];
          if (parent.positionMass.w > 0.0) {
            frameAngularVelocity = parent.angularVelocity.xyz;
            updateCrystalFrame = true;
          }
        }
      }
    } else if (angularVelocityCount > 0u) {
      // Legacy/local mode remains available when the hierarchy is disabled.
      frameAngularVelocity =
        angularVelocitySum * (1.5 / f32(angularVelocityCount));
      updateCrystalFrame = true;
    }

    if (updateCrystalFrame) {
      let dt = min(max(particleConfig.dynamics.x, 0.0), 0.05);
      crystalFrame = particleCrystalIntegrateFrame(
        crystalFrame,
        frameAngularVelocity,
        dt
      );
    }
  }
  if (crystalActive) {
    particleCrystalFrame[index] = crystalFrame;
  }

  force = force + particleSurfaceGraphEqualization(
    index,
    selfPosition,
    max(particle.positionRadius.w, 1e-6),
    surfaceGuidanceState
  );

  // Per-particle force clamping would violate pair action/reaction when
  // coordination differs. Keep the valence pair contribution unsaturated.
  let finalForce = select(particleClampMagnitude(force, 8.0), force, valenceActive);
  particleGraphForce[index] = vec4<f32>(finalForce, f32(found));
}

@compute @workgroup_size(256)
fn particleSimulateMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }

  var state = particleStates[index];
  var position = state.positionRadius.xyz;
  let radius = max(state.positionRadius.w, 1e-6);
  var velocity = state.velocityLife.xyz;
  var generation = state.velocityLife.w;
  let dt = min(max(particleConfig.dynamics.x, 0.0), 0.05);

  if (!particleVectorValid(position) || !particleVectorValid(velocity)) {
    generation = generation + 1.0;
    let seed = particleHash(
      index * 1664525u + u32(generation) * 1013904223u
    );
    let random = vec3<f32>(
      particleRandom01(seed + 17u),
      particleRandom01(seed + 43u),
      particleRandom01(seed + 71u)
    );
    let extent = max(
      particleConfig.volumeMax.xyz - particleConfig.volumeMin.xyz,
      vec3<f32>(1e-6)
    );
    let margin = extent * 0.08;
    position =
      particleConfig.volumeMin.xyz +
      margin +
      random * max(extent - margin * 2.0, vec3<f32>(1e-5));
    velocity = vec3<f32>(0.0);
    let intrinsicIdentity = particleAgentIdentity(position);
    particleIntrinsicIdentity[index] = intrinsicIdentity;
    particleAgentState[index] = vec4<f32>(intrinsicIdentity.rgb, 0.5);
  }

  let startPosition = position;
  let graphDynamicsEnabled =
    particleConfig.graphDynamics.x +
    particleConfig.graphDynamics.y +
    particleConfig.graphDynamics.z +
    max(particleConfig.flow.w, 0.0) +
    max(particleConfig.crystalMaterial.y, 0.0) +
    select(0.0, max(particleConfig.valenceParams.w, 0.0),
      particleConfig.valenceControl.x > 0.5 &&
      particleConfig.crystalMaterial.x < 0.5) > 1e-6;
  if (graphDynamicsEnabled) {
    velocity = velocity + particleGraphForce[index].xyz * dt;
  }

  velocity = velocity +
    particleSurfaceAttraction(index, position, radius) * dt;
  velocity = velocity + vec3<f32>(0.0, particleConfig.dynamics.y, 0.0) * dt;

  let fluidCoupling = max(particleConfig.renderParams.y, 0.0);
  if (fluidCoupling > 0.0 && particleFluidConfig.control.x != 0u) {
    let localFluid = particleFluidSample(position);
    let response = 1.0 - exp(-fluidCoupling * dt);
    velocity = mix(velocity, localFluid.xyz, response);
  }

  velocity = velocity * exp(-max(particleConfig.dynamics.z, 0.0) * dt);

  let hierarchyCollisionActive = particleConfig.crystalMaterial.w > 1e-6 &&
    particleConfig.crystalMaterial.x > 0.5;
  if (!hierarchyCollisionActive) {
    let capsuleResult =
      particleApplyCapsuleImpulse(position, velocity, radius);
    position = capsuleResult.position;
    velocity = capsuleResult.velocity;
  }

  // Keep pathological steering/collision states from driving every particle
  // into the same volume corner. The capsule speed expands this bound so an
  // intentional projectile impulse is never silently discarded.
  let volumeExtent = max(
    particleConfig.volumeMax.xyz - particleConfig.volumeMin.xyz,
    vec3<f32>(1e-6)
  );
  let normalSpeedLimit = max(length(volumeExtent) * 2.0, 0.25);
  let capsuleSpeedLimit =
    length(particleConfig.capsuleVelocityActive.xyz) *
    (1.0 + max(particleConfig.capsuleB.w, 0.0)) * 1.5;
  velocity = particleClampMagnitude(
    velocity,
    max(normalSpeedLimit, capsuleSpeedLimit)
  );

  let displacement = velocity * dt;
  let travelLength = length(displacement);
  let collisionMask = particleConfig.control.y;

  if (collisionMask != 0u && travelLength > 1e-8) {
    let initial = particleCollisionSample(position);
    if (initial.y > travelLength + radius) {
      position = position + displacement;
    } else {
      let direction = displacement / travelLength;
      var remaining = travelLength;
      var collided = false;

      for (var stepIndex = 0u; stepIndex < 12u; stepIndex = stepIndex + 1u) {
        if (remaining <= 1e-7 || collided) { break; }
        let sample = particleCollisionSample(position);
        let clearance = sample.x - radius;
        if (clearance <= 0.0) {
          let epsilon = max(radius * 0.35, 1e-5);
          let normal = particleCollisionNormal(position, epsilon);
          position = position + normal * (-clearance + max(radius * 0.001, 1e-6));
          let normalVelocity = dot(velocity, normal);
          if (normalVelocity < 0.0) {
            velocity = velocity -
              (1.0 + clamp(particleConfig.dynamics.w, 0.0, 1.0)) *
              normalVelocity * normal;
          }
          collided = true;
          break;
        }

        let conservative = max(
          min(sample.y, clearance) * 0.8,
          min(radius * 0.15, remaining)
        );
        let advance = min(max(conservative, 1e-6), remaining);
        position = position + direction * advance;
        remaining = remaining - advance;
      }
    }
  } else {
    position = position + displacement;
  }

  let minBound = particleConfig.volumeMin.xyz + vec3<f32>(radius);
  let maxBound = particleConfig.volumeMax.xyz - vec3<f32>(radius);
  if (!hierarchyCollisionActive) {
    let wallBounce = clamp(particleConfig.volumeMax.w, 0.0, 1.0);
    for (var axis = 0u; axis < 3u; axis = axis + 1u) {
      // Reflect positional overshoot as well as velocity. Hard-clamping a
      // multi-axis overshoot maps an entire particle cluster to the exact same
      // 111/000 corner, which can turn one pathological impulse into a stable
      // corner pile. Reflection preserves each particle's separation.
      for (var bounce = 0u; bounce < 4u; bounce = bounce + 1u) {
        if (position[axis] < minBound[axis]) {
          position[axis] =
            minBound[axis] + (minBound[axis] - position[axis]);
          velocity[axis] = abs(velocity[axis]) * wallBounce;
        } else if (position[axis] > maxBound[axis]) {
          position[axis] =
            maxBound[axis] - (position[axis] - maxBound[axis]);
          velocity[axis] = -abs(velocity[axis]) * wallBounce;
        } else {
          break;
        }
      }

      // Extremely large external impulses can cross the volume more than four
      // times in one frame. Keep the state finite and inside without choosing
      // either wall/corner as a collapse point.
      if (
        position[axis] < minBound[axis] ||
        position[axis] > maxBound[axis]
      ) {
        position[axis] =
          (minBound[axis] + maxBound[axis]) * 0.5;
        velocity[axis] = 0.0;
      }
    }
  }

  particleStates[index] = ParticleState(
    vec4<f32>(position, radius),
    vec4<f32>(velocity, generation)
  );
}

fn particleDepthCell(position: vec3<f32>) -> u32 {
  let viewDepth = dot(
    position - activeCamera.positionClearance.xyz,
    config.cameraForward.xyz
  );
  let nearPlane = max(config.nearPlane, 1e-6);
  let farPlane = max(config.farPlane, nearPlane + 1e-6);
  let unit = clamp(
    (viewDepth - nearPlane) / (farPlane - nearPlane),
    0.0,
    0.999999
  );
  return min(u32(floor(unit * 262144.0)), 262143u);
}

@compute @workgroup_size(256)
fn particleBuildDepthCellsMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  let cell = particleDepthCell(particleRenderPositions[index].xyz);
  atomicAdd(&particleCellHeads[cell], 1u);
}

@compute @workgroup_size(256)
fn particleScatterDepthCellsMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  let cell = particleDepthCell(particleRenderPositions[index].xyz);
  let slot = atomicAdd(&particleCellHeads[cell], 1u);
  particleNext[slot] = index;
}

@compute @workgroup_size(256)
fn particleIdentityOrderMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  particleNext[index] = index;
  particleSortedKeys[index] = particleLocalityIndex(
    particleStates[index].positionRadius.xyz
  );
}

@compute @workgroup_size(256)
fn particleBuildCellsMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }

  let cell = particleLocalityIndex(
    particleStates[index].positionRadius.xyz
  );
  atomicAdd(&particleCellHeads[cell], 1u);
}

// Count -> local scan -> group scan -> combine -> scatter creates contiguous
// ranges. No linked-list pointer chasing in either neighbor consumer.
var<workgroup> particleScan: array<u32, 256>;
@compute @workgroup_size(256)
fn particleScanCells(@builtin(global_invocation_id) id: vec3<u32>, @builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) group: vec3<u32>) {
  let count = atomicLoad(&particleCellHeads[id.x]);
  particleScan[lane] = count;
  workgroupBarrier();
  for (var offset = 1u; offset < 256u; offset *= 2u) {
    var previous = 0u;
    if (lane >= offset) { previous = particleScan[lane - offset]; }
    workgroupBarrier();
    particleScan[lane] += previous;
    workgroupBarrier();
  }
  particleCellOffsets[id.x] = particleScan[lane] - count;
  if (lane == 255u) { particleCellOffsets[262144u + group.x] = particleScan[lane]; }
}
var<workgroup> particleGroupScan: array<u32, 1024>;
@compute @workgroup_size(256)
fn particleScanGroups(@builtin(local_invocation_index) lane: u32) {
  var original: array<u32, 4>;
  for (var batch = 0u; batch < 4u; batch++) {
    let i = lane + batch * 256u;
    original[batch] = particleCellOffsets[262144u + i];
    particleGroupScan[i] = original[batch];
  }
  workgroupBarrier();
  for (var offset = 1u; offset < 1024u; offset *= 2u) {
    var previous: array<u32, 4>;
    for (var batch = 0u; batch < 4u; batch++) {
      let i = lane + batch * 256u;
      previous[batch] = 0u;
      if (i >= offset) { previous[batch] = particleGroupScan[i - offset]; }
    }
    workgroupBarrier();
    for (var batch = 0u; batch < 4u; batch++) {
      particleGroupScan[lane + batch * 256u] += previous[batch];
    }
    workgroupBarrier();
  }
  for (var batch = 0u; batch < 4u; batch++) {
    let i = lane + batch * 256u;
    particleCellOffsets[262144u + i] = particleGroupScan[i] - original[batch];
  }
}
@compute @workgroup_size(256)
fn particleCombineCells(@builtin(global_invocation_id) id: vec3<u32>) {
  let start = particleCellOffsets[id.x] + particleCellOffsets[262144u + id.x / 256u];
  particleCellOffsets[id.x] = start;
  atomicStore(&particleCellHeads[id.x], start);
}
@compute @workgroup_size(256)
fn particleScatterCells(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= particleConfig.control.x) { return; }
  let cell = particleLocalityIndex(particleStates[id.x].positionRadius.xyz);
  let slot = atomicAdd(&particleCellHeads[cell], 1u);
  particleNext[slot] = id.x;
  particleSortedKeys[slot] = cell;
}

const PARTICLE_NEIGHBOR_WINDOW: u32 = 192u;
const PARTICLE_NEIGHBOR_SHARED_WINDOW: u32 = 256u;
const PARTICLE_NEIGHBOR_OUTPUTS: u32 = 64u;
const PARTICLE_NEIGHBOR_HYSTERESIS2: f32 = 0.9025;
var<workgroup> particleNeighborSharedPosition: array<vec4<f32>, 256>;
var<workgroup> particleNeighborSharedIndex: array<u32, 256>;

// Port of the original Unity FOX locality idea:
//   spatially order particles -> inspect a small contiguous local window ->
//   retain exact Euclidean KNN. The locality key only proposes candidates; it
//   never determines membership in the neighbor graph. Moore mode treats that
//   sorted order as cyclic, preserving its closed-curve seam.
@compute @workgroup_size(64)
fn particleNeighborsMain(
  @builtin(local_invocation_index) lane: u32,
  @builtin(workgroup_id) group: vec3<u32>
) {
  let count = particleConfig.control.x;
  let groupBase = group.x * PARTICLE_NEIGHBOR_OUTPUTS;

  // Load one super-window for the workgroup, but center the actual candidate
  // slice independently for each particle. This removes 64-particle stepping.
  let halfWindow = PARTICLE_NEIGHBOR_WINDOW / 2u;
  let cyclicLocality =
    particleConfig.renderControl.w == 5u &&
    count > PARTICLE_NEIGHBOR_WINDOW;
  let maxSharedStart =
    count - min(count, PARTICLE_NEIGHBOR_SHARED_WINDOW);
  let desiredSharedStart =
    groupBase - min(groupBase, halfWindow);
  var sharedStart = min(desiredSharedStart, maxSharedStart);
  if (cyclicLocality) {
    sharedStart = (groupBase + count - (halfWindow % count)) % count;
  }

  for (
    var loadSlot = lane;
    loadSlot < PARTICLE_NEIGHBOR_SHARED_WINDOW;
    loadSlot = loadSlot + PARTICLE_NEIGHBOR_OUTPUTS
  ) {
    var sortedSlot = sharedStart + loadSlot;
    if (cyclicLocality) {
      sortedSlot = sortedSlot % count;
    }
    if (sortedSlot < count) {
      let candidate = particleNext[sortedSlot];
      particleNeighborSharedIndex[loadSlot] = candidate;
      particleNeighborSharedPosition[loadSlot] =
        particleStates[candidate].positionRadius;
    } else {
      particleNeighborSharedIndex[loadSlot] = PARTICLE_EMPTY;
      particleNeighborSharedPosition[loadSlot] = vec4<f32>(0.0);
    }
  }
  workgroupBarrier();

  let sortedSlot = groupBase + lane;
  if (sortedSlot >= count) { return; }

  let maxWindowStart = count - min(count, PARTICLE_NEIGHBOR_WINDOW);
  let desiredWindowStart =
    sortedSlot - min(sortedSlot, halfWindow);
  let windowStart = min(desiredWindowStart, maxWindowStart);
  var localWindowStart = windowStart - sharedStart;
  if (cyclicLocality) {
    // sharedStart is groupBase-halfWindow on the cyclic ring, so lane N's
    // centered 192-candidate slice begins at shared slot N.
    localWindowStart = lane;
  }

  let index = particleNext[sortedSlot];
  if (particleStates[index].positionRadius.w <= 0.0) {
    for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot++) {
      particleNeighbors[index * PARTICLE_NEIGHBOR_SLOTS + slot] = PARTICLE_EMPTY;
    }
    return;
  }

  let position = particleStates[index].positionRadius.xyz;
  let searchRadius = max(particleConfig.shapeTime.y, 0.0);
  let maxDistance2 = searchRadius * searchRadius;
  let crystalMode =
    u32(round(max(particleConfig.crystalMaterial.x, 0.0)));
  let crystalSiteCount = particleCrystalSiteCount(crystalMode);
  let requested = min(
    max(
      max(particleConfig.control.z, particleConfig.renderControl.x),
      crystalSiteCount
    ),
    PARTICLE_NEIGHBOR_SLOTS
  );

  let base = index * PARTICLE_NEIGHBOR_SLOTS;
  var bestDistance: array<f32, 24>;
  var bestIndex: array<u32, 24>;
  // 0 = fresh, 1 = generic/forming persistent seed, 2 = locked structural.
  var bestPersistent: array<u32, 24>;
  var crystalBestScore: array<f32, 8>;
  var crystalBestCandidate: array<u32, 8>;
  var crystalLockedMask = 0u;
  let crystalEdgesActive =
    crystalMode != 0u &&
    particleConfig.crystalMaterial.y > 1e-6;
  let crystalSublattice =
    particleCrystalSublattice(crystalMode, index);
  var crystalFrame = vec4<f32>(0.0, 0.0, 0.0, 1.0);
  if (crystalEdgesActive) {
    crystalFrame = particleCrystalFrame[index];
    if (dot(crystalFrame, crystalFrame) < 0.5) {
      crystalFrame = vec4<f32>(0.0, 0.0, 0.0, 1.0);
    } else {
      crystalFrame = normalize(crystalFrame);
    }
  }
  let crystalRestLength = particleCrystalRestLength(
    crystalMode,
    particleStates[index].positionRadius.w
  );
  let crystalSearchRadius = max(
    searchRadius,
    crystalRestLength * 1.75
  );
  let crystalMaxDistance2 =
    crystalSearchRadius * crystalSearchRadius;
  for (var site = 0u; site < 8u; site = site + 1u) {
    crystalBestScore[site] = -1e30;
    crystalBestCandidate[site] = PARTICLE_EMPTY;
  }

  // Seed the new search from the previous graph. A neighbor survives a
  // locality-frame change unless it is invalid, leaves the radius, or a
  // meaningfully closer candidate displaces it.
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    bestDistance[slot] = 1e30;
    bestIndex[slot] = PARTICLE_EMPTY;
    bestPersistent[slot] = 0u;

    if (slot < requested) {
      let previousEdge = particleNeighbors[base + slot];
      if (previousEdge != PARTICLE_EMPTY) {
        let crystalPersistent =
          crystalEdgesActive && particleEdgeIsCrystal(previousEdge);
        let locked =
          crystalPersistent && particleEdgeIsLocked(previousEdge);
        if (locked) {
          let lockedSite = particleEdgeSite(previousEdge);
          if (lockedSite < crystalSiteCount) {
            crystalLockedMask =
              crystalLockedMask | (1u << lockedSite);
          }
        }
        let genericPersistent =
          (particleConfig.renderControl.z &
            PARTICLE_NEIGHBOR_PERSISTENCE) != 0u;
        if (crystalPersistent || genericPersistent) {
          let previous = particleEdgeIndex(previousEdge);
          if (
            previous != index &&
            previous < particleConfig.control.x &&
            particleStates[previous].positionRadius.w > 0.0
          ) {
            let delta = particleStates[previous].positionRadius.xyz - position;
            let distance2 = dot(delta, delta);
            let previousMaxDistance2 = select(
              maxDistance2,
              crystalMaxDistance2,
              crystalPersistent
            );
            if (
              distance2 <= previousMaxDistance2 &&
              distance2 > 1e-12
            ) {
              let keepMetadata = crystalPersistent;
              bestDistance[slot] = distance2;
              bestIndex[slot] = select(
                previous,
                previousEdge,
                keepMetadata
              );
              bestPersistent[slot] = select(1u, 2u, locked);
            }
          }
        }
      }
    }
  }

  for (
    var candidateOffset = 0u;
    candidateOffset < PARTICLE_NEIGHBOR_WINDOW;
    candidateOffset = candidateOffset + 1u
  ) {
    let candidateSlot = localWindowStart + candidateOffset;
    if (candidateSlot >= PARTICLE_NEIGHBOR_SHARED_WINDOW) { break; }
    let candidate = particleNeighborSharedIndex[candidateSlot];
    let candidateState = particleNeighborSharedPosition[candidateSlot];
    if (
      candidate == PARTICLE_EMPTY ||
      candidate == index ||
      candidateState.w <= 0.0
    ) {
      continue;
    }

    // The complete candidate state is already staged in workgroup memory.
    // Reject geometrically impossible candidates before touching the 24-slot
    // top-K bookkeeping; this removes a redundant global state read and avoids
    // duplicate scans for out-of-radius candidates.
    let delta = candidateState.xyz - position;
    let distance2 = dot(delta, delta);
    if (
      distance2 > crystalMaxDistance2 ||
      distance2 <= 1e-12
    ) {
      continue;
    }

    // Crystal formation searches the whole already-staged 192-candidate
    // locality window, independently of whether the candidate survives KNN.
    // Six sign dots classify the direction, then one target dot refines it.
    let fullCrystalMask = select(
      0u,
      (1u << crystalSiteCount) - 1u,
      crystalSiteCount > 0u
    );
    if (
      crystalEdgesActive &&
      crystalLockedMask != fullCrystalMask &&
      particleCrystalCandidateCompatible(crystalMode, index, candidate)
    ) {
      let distance = sqrt(distance2);
      let direction = delta / distance;
      let localDirection =
        particleCrystalQuatInverseRotate(crystalFrame, direction);
      let directionCode = particleCrystalClassify(localDirection);
      let crystalSite = particleCrystalSiteFromCode(
        crystalMode,
        crystalSublattice,
        directionCode
      );
      if (
        crystalSite < crystalSiteCount &&
        (crystalLockedMask & (1u << crystalSite)) == 0u
      ) {
        let targetDirection = particleCrystalTargetDirection(
          crystalMode,
          crystalSublattice,
          crystalSite
        );
        let alignment = dot(localDirection, targetDirection);
        let radialError =
          abs(distance - crystalRestLength) / crystalRestLength;
        let score = alignment - radialError * 0.35;
        if (
          alignment > 0.55 &&
          score > crystalBestScore[crystalSite]
        ) {
          crystalBestScore[crystalSite] = score;
          crystalBestCandidate[crystalSite] = candidate;
        }
      }
    }

    // Keep the ordinary KNN graph on its configured radius. Only crystal
    // proposals are allowed to use the larger lattice-formation envelope.
    if (distance2 > maxDistance2) { continue; }

    var worstSlot = PARTICLE_EMPTY;
    var worstDistance = -1.0;
    for (
      var slot = 0u;
      slot < PARTICLE_NEIGHBOR_SLOTS;
      slot = slot + 1u
    ) {
      if (slot >= requested) { break; }
      if (bestPersistent[slot] == 2u) { continue; }
      if (worstSlot == PARTICLE_EMPTY || bestDistance[slot] > worstDistance) {
        worstDistance = bestDistance[slot];
        worstSlot = slot;
      }
    }
    // A fully structural neighborhood is intentionally closed to KNN churn.
    if (worstSlot == PARTICLE_EMPTY) { continue; }
    let replacementThreshold = select(
      worstDistance,
      worstDistance * PARTICLE_NEIGHBOR_HYSTERESIS2,
      bestPersistent[worstSlot] == 1u &&
      (particleConfig.renderControl.z & PARTICLE_NEIGHBOR_PERSISTENCE) != 0u
    );
    if (distance2 >= replacementThreshold) { continue; }

    // particleNext is a permutation, so current-window candidates do not
    // repeat. Duplication is only possible against persistent seeds; defer
    // this O(K) scan until the candidate can actually displace the worst slot.
    var duplicate = false;
    for (
      var existingSlot = 0u;
      existingSlot < PARTICLE_NEIGHBOR_SLOTS;
      existingSlot = existingSlot + 1u
    ) {
      if (existingSlot >= requested) { break; }
      if (
        bestIndex[existingSlot] != PARTICLE_EMPTY &&
        particleEdgeIndex(bestIndex[existingSlot]) == candidate
      ) {
        duplicate = true;
        break;
      }
    }
    if (duplicate) { continue; }

    bestDistance[worstSlot] = distance2;
    bestIndex[worstSlot] = candidate;
    bestPersistent[worstSlot] = 0u;
  }

  // Preserve the original FOX invariant: slot 0 is nearest and the last live
  // slot is farthest. Later graph refinement can then treat the edge list as
  // an ordered local approximation rather than an unordered top-K set.
  for (var i = 0u; i < PARTICLE_NEIGHBOR_SLOTS; i = i + 1u) {
    if (i >= requested) { break; }
    var minSlot = i;
    for (var j = i + 1u; j < PARTICLE_NEIGHBOR_SLOTS; j = j + 1u) {
      if (j >= requested) { break; }
      if (bestDistance[j] < bestDistance[minSlot]) {
        minSlot = j;
      }
    }
    if (minSlot != i) {
      let distanceSwap = bestDistance[i];
      bestDistance[i] = bestDistance[minSlot];
      bestDistance[minSlot] = distanceSwap;
      let indexSwap = bestIndex[i];
      bestIndex[i] = bestIndex[minSlot];
      bestIndex[minSlot] = indexSwap;
      let persistentSwap = bestPersistent[i];
      bestPersistent[i] = bestPersistent[minSlot];
      bestPersistent[minSlot] = persistentSwap;
    }
  }

  // Materialize the already-sorted persistent KNN list.
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    particleNeighbors[base + slot] = select(
      PARTICLE_EMPTY,
      bestIndex[slot],
      slot < requested && bestDistance[slot] < 1e29
    );
    particleNeighborScratch[base + slot] = PARTICLE_EMPTY;
  }

  // Scratch temporarily holds one best formation proposal per lattice site.
  // A separate pass accepts only reciprocal proposals, so structural forces
  // remain symmetric without atomics or pairwise neighbor comparisons.
  if (crystalEdgesActive) {
    for (var site = 0u; site < 8u; site = site + 1u) {
      if (
        site < crystalSiteCount &&
        crystalBestCandidate[site] != PARTICLE_EMPTY
      ) {
        particleNeighborScratch[base + site] =
          particleEdgePackCrystal(
            crystalBestCandidate[site],
            site,
            0u,
            false
          );
      }
    }
  }
}


@compute @workgroup_size(256)
fn particleCrystalBondMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }

  let mode = u32(round(max(particleConfig.crystalMaterial.x, 0.0)));
  if (mode == 0u || particleConfig.crystalMaterial.y <= 1e-6) {
    return;
  }

  let siteCount = particleCrystalSiteCount(mode);
  if (siteCount == 0u) { return; }
  let requested = particleCrystalEffectiveNeighborCount(mode);
  let sublattice = particleCrystalSublattice(mode, index);
  let restLength = particleCrystalRestLength(
    mode,
    particleStates[index].positionRadius.w
  );
  var crystalFrame = particleCrystalFrame[index];
  if (dot(crystalFrame, crystalFrame) < 0.5) {
    crystalFrame = vec4<f32>(0.0, 0.0, 0.0, 1.0);
  } else {
    crystalFrame = normalize(crystalFrame);
  }
  let base = index * PARTICLE_NEIGHBOR_SLOTS;
  var accepted: array<u32, 8>;
  for (var site = 0u; site < 8u; site = site + 1u) {
    accepted[site] = PARTICLE_EMPTY;
  }

  // Accept only mutual site proposals. Diamond uses complementary A/B
  // sublattices; simple cubic and BCC use explicit opposite site pairs.
  for (var site = 0u; site < 8u; site = site + 1u) {
    if (site >= siteCount) { break; }
    let proposal = particleNeighborScratch[base + site];
    if (proposal == PARTICLE_EMPTY) { continue; }
    let candidate = particleEdgeIndex(proposal);
    if (
      candidate == index ||
      candidate >= particleConfig.control.x ||
      particleStates[candidate].positionRadius.w <= 0.0
    ) {
      continue;
    }

    let reciprocalSite =
      particleCrystalReciprocalSite(mode, site);
    let reciprocal = particleNeighborScratch[
      candidate * PARTICLE_NEIGHBOR_SLOTS + reciprocalSite
    ];
    if (
      reciprocal != PARTICLE_EMPTY &&
      particleEdgeIndex(reciprocal) == index
    ) {
      accepted[site] = candidate;
    }
  }

  // Reciprocal proposals anneal for several graph rebuilds before becoming
  // locked structural edges. Until then they remain replaceable if a better
  // reciprocal partner appears.
  for (var site = 0u; site < 8u; site = site + 1u) {
    if (site >= siteCount) { break; }
    let candidate = accepted[site];
    if (candidate == PARTICLE_EMPTY) { continue; }

    var existingSlot = PARTICLE_EMPTY;
    var previousAge = 0u;
    var alreadyLocked = false;
    var insertionSlot = PARTICLE_EMPTY;

    for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
      if (slot >= requested) { break; }
      let edge = particleNeighbors[base + slot];
      if (edge == PARTICLE_EMPTY) {
        insertionSlot = slot;
        continue;
      }

      if (
        particleEdgeIsCrystal(edge) &&
        particleEdgeIndex(edge) == candidate &&
        particleEdgeSite(edge) == site
      ) {
        existingSlot = slot;
        previousAge = particleEdgeAge(edge);
        alreadyLocked = particleEdgeIsLocked(edge);
        break;
      }

      // Because the KNN list is nearest-first, the final eligible slot found
      // here is the least valuable generic/forming relationship.
      if (!particleEdgeIsLocked(edge)) {
        insertionSlot = slot;
      }
    }

    var targetSlot = existingSlot;
    if (targetSlot == PARTICLE_EMPTY) {
      targetSlot = insertionSlot;
      previousAge = 0u;
      alreadyLocked = false;
    }
    if (targetSlot == PARTICLE_EMPTY) { continue; }

    var age = previousAge;
    if (!alreadyLocked) {
      let delta =
        particleStates[candidate].positionRadius.xyz -
        particleStates[index].positionRadius.xyz;
      let distance2 = dot(delta, delta);
      if (distance2 > 1e-12) {
        let distance = sqrt(distance2);
        let direction = delta / distance;
        let localDirection =
          particleCrystalQuatInverseRotate(crystalFrame, direction);
        let targetDirection = particleCrystalTargetDirection(
          mode,
          sublattice,
          site
        );
        let alignment = dot(localDirection, targetDirection);
        let radialError = abs(distance - restLength) / restLength;
        let settled = alignment > 0.96 && radialError < 0.12;
        if (settled) {
          age = min(previousAge + 1u, PARTICLE_EDGE_AGE_MAX);
        } else if (previousAge > 0u) {
          age = previousAge - 1u;
        }
      }
    }
    let locked = alreadyLocked || age >= PARTICLE_EDGE_AGE_MAX;
    particleNeighbors[base + targetSlot] =
      particleEdgePackCrystal(candidate, site, age, locked);
  }

  // A forming edge must continue to win the reciprocal proposal. If it stops
  // doing so, release only its structural metadata; the particle can remain
  // as an ordinary KNN relationship.
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    if (slot >= requested) { break; }
    let edge = particleNeighbors[base + slot];
    if (
      edge == PARTICLE_EMPTY ||
      !particleEdgeIsCrystal(edge) ||
      particleEdgeIsLocked(edge)
    ) {
      continue;
    }
    let site = particleEdgeSite(edge);
    let candidate = particleEdgeIndex(edge);
    if (
      site >= siteCount ||
      accepted[site] != candidate
    ) {
      particleNeighbors[base + slot] = candidate;
    }
  }
}

// The old Unity implementation refined each particle's edge set with the
// edge sets of its nearest neighbors.  Use a scratch buffer here so WebGPU's
// result is deterministic rather than depending on cross-workgroup write
// timing. Like the Unity version, borrow the edge sets of the three nearest
// neighbors and retain only candidates that improve the Euclidean KNN list.
@compute @workgroup_size(256)
fn particleNeighborRelaxMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) { return; }

  let requested = min(
    max(particleConfig.control.z, particleConfig.renderControl.x),
    PARTICLE_NEIGHBOR_SLOTS
  );
  let base = index * PARTICLE_NEIGHBOR_SLOTS;
  let position = particleStates[index].positionRadius.xyz;
  let searchRadius = max(particleConfig.shapeTime.y, 0.0);
  let maxDistance2 = searchRadius * searchRadius;

  var bestDistance: array<f32, 24>;
  var bestIndex: array<u32, 24>;
  var bestPersistent: array<u32, 24>;
  let crystalEdgesActive =
    u32(round(max(particleConfig.crystalMaterial.x, 0.0))) != 0u &&
    particleConfig.crystalMaterial.y > 1e-6;
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    bestDistance[slot] = 1e30;
    bestIndex[slot] = PARTICLE_EMPTY;
    bestPersistent[slot] = 0u;
    if (slot < requested) {
      let candidateEdge = particleNeighbors[base + slot];
      if (candidateEdge != PARTICLE_EMPTY) {
        let candidate = particleEdgeIndex(candidateEdge);
        if (
          candidate != index &&
          candidate < particleConfig.control.x &&
          particleStates[candidate].positionRadius.w > 0.0
        ) {
          let delta = particleStates[candidate].positionRadius.xyz - position;
          let distance2 = dot(delta, delta);
          if (distance2 <= maxDistance2 && distance2 > 1e-12) {
            let structural =
              crystalEdgesActive && particleEdgeIsCrystal(candidateEdge);
            let keepMetadata = structural;
            bestDistance[slot] = distance2;
            bestIndex[slot] = select(
              candidate,
              candidateEdge,
              keepMetadata
            );
            // Forming crystal edges are reserved for this relaxation cycle;
            // the next formation pass remains authoritative about releasing
            // them if reciprocity or geometry stops holding.
            bestPersistent[slot] = select(1u, 2u, structural);
          }
        }
      }
    }
  }

  let seedCount = min(requested, 3u);
  for (
    var seedSlot = 0u;
    seedSlot < 3u;
    seedSlot = seedSlot + 1u
  ) {
    if (seedSlot >= seedCount) { break; }
    let seedEdge = particleNeighbors[base + seedSlot];
    if (seedEdge == PARTICLE_EMPTY) { continue; }
    let seed = particleEdgeIndex(seedEdge);
    if (
      seed == index ||
      seed >= particleConfig.control.x ||
      particleStates[seed].positionRadius.w <= 0.0
    ) {
      continue;
    }
    let seedBase = seed * PARTICLE_NEIGHBOR_SLOTS;

    for (
      var candidateSlot = 0u;
      candidateSlot < PARTICLE_NEIGHBOR_SLOTS;
      candidateSlot = candidateSlot + 1u
    ) {
      if (candidateSlot >= requested) { break; }
      let candidateEdge =
        particleNeighbors[seedBase + candidateSlot];
      if (candidateEdge == PARTICLE_EMPTY) { continue; }
      let candidate = particleEdgeIndex(candidateEdge);
      if (
        candidate == index ||
        candidate >= particleConfig.control.x ||
        particleStates[candidate].positionRadius.w <= 0.0
      ) {
        continue;
      }

      var duplicate = false;
      for (
        var existingSlot = 0u;
        existingSlot < PARTICLE_NEIGHBOR_SLOTS;
        existingSlot = existingSlot + 1u
      ) {
        if (
          bestIndex[existingSlot] != PARTICLE_EMPTY &&
          particleEdgeIndex(bestIndex[existingSlot]) == candidate
        ) {
          duplicate = true;
          break;
        }
      }
      if (duplicate) { continue; }

      let delta = particleStates[candidate].positionRadius.xyz - position;
      let distance2 = dot(delta, delta);
      if (distance2 > maxDistance2 || distance2 <= 1e-12) { continue; }

      var worstSlot = PARTICLE_EMPTY;
      var worstDistance = -1.0;
      for (
        var slot = 0u;
        slot < PARTICLE_NEIGHBOR_SLOTS;
        slot = slot + 1u
      ) {
        if (slot >= requested) { break; }
        if (bestPersistent[slot] == 2u) { continue; }
        if (
          worstSlot == PARTICLE_EMPTY ||
          bestDistance[slot] > worstDistance
        ) {
          worstDistance = bestDistance[slot];
          worstSlot = slot;
        }
      }
      if (worstSlot == PARTICLE_EMPTY) { continue; }
      let replacementThreshold = select(
        worstDistance,
        worstDistance * PARTICLE_NEIGHBOR_HYSTERESIS2,
        bestPersistent[worstSlot] == 1u &&
        (particleConfig.renderControl.z & PARTICLE_NEIGHBOR_PERSISTENCE) != 0u
      );
      if (distance2 < replacementThreshold) {
        bestDistance[worstSlot] = distance2;
        bestIndex[worstSlot] = candidate;
        bestPersistent[worstSlot] = 0u;
      }
    }
  }

  // Preserve the original FOX invariant: slot 0 is nearest and the last live
  // slot is farthest. Later graph refinement can then treat the edge list as
  // an ordered local approximation rather than an unordered top-K set.
  for (var i = 0u; i < PARTICLE_NEIGHBOR_SLOTS; i = i + 1u) {
    if (i >= requested) { break; }
    var minSlot = i;
    for (var j = i + 1u; j < PARTICLE_NEIGHBOR_SLOTS; j = j + 1u) {
      if (j >= requested) { break; }
      if (bestDistance[j] < bestDistance[minSlot]) {
        minSlot = j;
      }
    }
    if (minSlot != i) {
      let distanceSwap = bestDistance[i];
      bestDistance[i] = bestDistance[minSlot];
      bestDistance[minSlot] = distanceSwap;
      let indexSwap = bestIndex[i];
      bestIndex[i] = bestIndex[minSlot];
      bestIndex[minSlot] = indexSwap;
      let persistentSwap = bestPersistent[i];
      bestPersistent[i] = bestPersistent[minSlot];
      bestPersistent[minSlot] = persistentSwap;
    }
  }

  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    particleNeighborScratch[base + slot] = select(
      PARTICLE_EMPTY,
      bestIndex[slot],
      slot < requested && bestDistance[slot] < 1e29
    );
  }
}

@compute @workgroup_size(256)
fn particleNeighborCommitMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  if (particleStates[index].positionRadius.w <= 0.0) {
    for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot++) {
      particleNeighbors[index * PARTICLE_NEIGHBOR_SLOTS + slot] = PARTICLE_EMPTY;
    }
    return;
  }
  let base = index * PARTICLE_NEIGHBOR_SLOTS;
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    particleNeighbors[base + slot] = particleNeighborScratch[base + slot];
  }
}



// Particle emission / collection uses an allocated hidden pool; no GPU buffer
// grows or shrinks. A negative radius means hidden. All neighbors must reject it.
struct ParticleEmissionConfig {
  control: vec4<u32>,            // emit budget, collector method, emitter shape, collector shape
  settings: vec4<f32>,           // threshold, collection probability, frame seed, radius
  emitterOrigin: vec4<f32>,
  emitterX: vec4<f32>,           // oriented, scaled world axes
  emitterY: vec4<f32>,
  emitterZ: vec4<f32>,
  emitterVelocity: vec4<f32>,    // world space
  emitterNoiseX: vec4<f32>,      // oriented noise basis (signed magnitude)
  emitterNoiseY: vec4<f32>,
  emitterNoiseZ: vec4<f32>,
  collectorOrigin: vec4<f32>,
  collectorInvX: vec4<f32>,      // rows of world->collector local coordinates
  collectorInvY: vec4<f32>,
  collectorInvZ: vec4<f32>,
};
@group(0) @binding(67) var<uniform> particleEmissionConfig: ParticleEmissionConfig;
@group(0) @binding(68) var<storage, read_write> particleEmissionCounter: atomic<u32>;

fn particleInsideCollector(pos: vec3<f32>) -> bool {
  let d = pos - particleEmissionConfig.collectorOrigin.xyz;
  let p = vec3<f32>(
    dot(d, particleEmissionConfig.collectorInvX.xyz),
    dot(d, particleEmissionConfig.collectorInvY.xyz),
    dot(d, particleEmissionConfig.collectorInvZ.xyz));
  if (particleEmissionConfig.control.w == 0u) {
    return all(abs(p) <= vec3<f32>(1.0));
  }
  return dot(p, p) <= 1.0;
}

@compute @workgroup_size(256)
fn particleCollectMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x || particleEmissionConfig.control.y == 0u) { return; }
  var state = particleStates[index];
  if (state.positionRadius.w <= 0.0) { return; }
  if (!particleInsideCollector(state.positionRadius.xyz)) { return; }
  let method = particleEmissionConfig.control.y;
  if (method == 2u) {
    // Motion: collect particles moving more slowly than the shared threshold.
    if (length(state.velocityLife.xyz) >= particleEmissionConfig.settings.x) { return; }
  } else if (method == 3u) {
    // Density: the resolved adjacency count is a bounded local-density proxy.
    // Examine only this particle's neighbor slots. Each invocation owns its
    // own slots, so no cross-invocation read/write race is introduced here.
    var resolved = 0u;
    let firstNeighbor = index * PARTICLE_NEIGHBOR_SLOTS;
    for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
      if (particleNeighbors[firstNeighbor + slot] != PARTICLE_EMPTY) {
        resolved += 1u;
      }
    }
    // Collect from over-dense neighborhoods within the collector volume.
    if (f32(resolved) < particleEmissionConfig.settings.x) { return; }
  } else if (method == 1u) {
    let seed = particleHash(index ^ u32(particleEmissionConfig.settings.z));
    if (particleRandom01(seed) >= particleEmissionConfig.settings.y) { return; }
  } else { return; }
  state.positionRadius.w = -abs(state.positionRadius.w);
  particleStates[index] = state;
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot++) {
    particleNeighbors[index * PARTICLE_NEIGHBOR_SLOTS + slot] = PARTICLE_EMPTY;
  }
}

@compute @workgroup_size(256)
fn particleEmitMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x || particleEmissionConfig.control.x == 0u) { return; }
  let old = particleStates[index];
  if (old.positionRadius.w > 0.0) { return; }
  let selected = atomicAdd(&particleEmissionCounter, 1u);
  if (selected >= particleEmissionConfig.control.x) { return; }
  let seed = particleHash(index * 1664525u + u32(old.velocityLife.w + 1.0) * 1013904223u +
                          u32(particleEmissionConfig.settings.z));
  var random = vec3<f32>(
    particleRandom01(seed + 11u) * 2.0 - 1.0,
    particleRandom01(seed + 19u) * 2.0 - 1.0,
    particleRandom01(seed + 37u) * 2.0 - 1.0);
  if (particleEmissionConfig.control.z != 0u) {
    // Rejection sample the sphere, never normalize cube samples (which biases
    // density toward the surface).
    for (var attempt = 0u; attempt < 16u; attempt++) {
      if (dot(random,random) <= 1.0) { break; }
      random = vec3<f32>(
        particleRandom01(seed + 83u + attempt * 3u) * 2.0 - 1.0,
        particleRandom01(seed + 84u + attempt * 3u) * 2.0 - 1.0,
        particleRandom01(seed + 85u + attempt * 3u) * 2.0 - 1.0);
    }
    if (dot(random,random) > 1.0) { random *= inverseSqrt(dot(random,random)); }
  }
  let origin = particleEmissionConfig.emitterOrigin.xyz;
  let pos = origin
     + random.x * particleEmissionConfig.emitterX.xyz
     + random.y * particleEmissionConfig.emitterY.xyz
     + random.z * particleEmissionConfig.emitterZ.xyz;
  let noise = vec3<f32>(
    particleRandom01(seed + 41u) * 2.0 - 1.0,
    particleRandom01(seed + 43u) * 2.0 - 1.0,
    particleRandom01(seed + 47u) * 2.0 - 1.0);
  let velocity = particleEmissionConfig.emitterVelocity.xyz
    + noise.x * particleEmissionConfig.emitterNoiseX.xyz
    + noise.y * particleEmissionConfig.emitterNoiseY.xyz
    + noise.z * particleEmissionConfig.emitterNoiseZ.xyz;
  particleStates[index] = ParticleState(
    vec4<f32>(pos, particleEmissionConfig.settings.w),
    vec4<f32>(velocity, -(abs(old.velocityLife.w) + 1.0)));
  let identity = particleAgentIdentity(pos);
  particleIntrinsicIdentity[index] = identity;
  particleAgentState[index] = vec4<f32>(identity.rgb, 0.5);
  particleGraphForce[index] = vec4<f32>(0.0);
  particleTopologyState[index] = vec4<f32>(0.0, 1.0, 0.0, 0.0);
  var frame = vec4<f32>(0.0, 0.0, 0.0, 1.0);
  if (particleConfig.valenceControl.x > 0.5 &&
      particleConfig.crystalMaterial.x < 0.5) {
    let a = particleRandom01(seed + 67u);
    let b = particleRandom01(seed + 71u) * 6.28318530718;
    let c = particleRandom01(seed + 73u) * 6.28318530718;
    frame = vec4<f32>(
      sqrt(max(1.0-a,0.0))*sin(b),
      sqrt(max(1.0-a,0.0))*cos(b),
      sqrt(a)*sin(c), sqrt(a)*cos(c));
  }
  particleCrystalFrame[index] = frame;
  particleBondOrder[index] = vec2<f32>(0.0);
  particleBondOrderScratch[index] = vec2<f32>(0.0);
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot++) {
    particleNeighbors[index * PARTICLE_NEIGHBOR_SLOTS + slot] = PARTICLE_EMPTY;
  }
}

@compute @workgroup_size(256)
fn particleSeedEmissionNeighborsMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  var state = particleStates[index];
  // Negative generation is a transient marker between the emit and seed passes.
  if (state.velocityLife.w >= 0.0) { return; }
  let generation = -state.velocityLife.w;
  let seed = particleHash(index * 1664525u + u32(generation) * 1013904223u +
                          u32(particleEmissionConfig.settings.z));
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot++) {
    let candidate = particleHash(seed + slot * 9277u) % particleConfig.control.x;
    particleNeighbors[index * PARTICLE_NEIGHBOR_SLOTS + slot] =
      select(PARTICLE_EMPTY, candidate,
             candidate != index && particleStates[candidate].positionRadius.w > 0.0);
  }
  state.velocityLife.w = generation;
  particleStates[index].velocityLife.w = generation;
}
