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

const VOXEL_L1_SLOT_CAPACITY: u32 = 8192u;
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
@group(0) @binding(33) var<storage, read> splatVoxelSource: array<u32>;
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
@group(0) @binding(41) var<storage, read_write> particleSteering: array<vec4<f32>>;
@group(0) @binding(43) var<storage, read_write> particleRenderPositions: array<vec4<f32>>;
@group(0) @binding(44) var<storage, read_write> particleShadowVisibility: array<f32>;
@group(0) @binding(53) var<storage, read> particleFluidState: array<vec4<f32>>;
@group(0) @binding(54) var<uniform> particleFluidConfig: ParticleFluidConfig;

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
const PARTICLE_NEIGHBOR_SLOTS: u32 = 8u;
const PARTICLE_EMPTY: u32 = 0xffffffffu;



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
const EFFECT_ALBEDO: u32 = 32u;
const EFFECT_DIFFUSE: u32 = 64u;
const EFFECT_CURVATURE: u32 = 128u;
const EFFECT_SKY: u32 = 256u;
const EFFECT_LIGHT_FLARE: u32 = 512u;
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
  var thresholdScale = 1.0;
  switch config.sourceControl.z {
    case 0u: {
      localSample = fieldSphere(localPosition, 0.5, 5u);
    }
    case 1u: {
      localSample = fieldCube(localPosition, 0.5, 6u);
    }
    case 2u: {
      localSample = fieldBunny(localPosition);
    }
    case 3u: {
      localSample = fieldFractal(localPosition);
      let iterations = clamp(config.fractalControl.x, 1u, 64u);
      thresholdScale = pow(
        max(abs(config.fractalRotationScale.w), 1e-6),
        -(f32(iterations) + 1.0)
      );
    }
    case 4u: {
      localSample = fieldFractalB(localPosition);
      let iterations = clamp(config.fractalBControl.x, 1u, 64u);
      thresholdScale = pow(
        max(abs(config.fractalBRotationA.w), 1e-6),
        -(f32(iterations) + 1.0)
      );
    }
    case 5u: {
      localSample = fieldAsteroid(localPosition);
    }
    default: {
      localSample = fieldFractal(localPosition);
      let iterations = clamp(config.fractalControl.x, 1u, 64u);
      thresholdScale = pow(
        max(abs(config.fractalRotationScale.w), 1e-6),
        -(f32(iterations) + 1.0)
      );
    }
  }

  // One shared threshold control drives every map. Fractals retain the
  // coefficient-space meaning of their former per-map threshold, while exact
  // and neural/terrain fields use direct local distance units. mapScene is
  // shared by rendering, encoding, collision, normals, and picking.
  let thresholdOffset = config.field.x * thresholdScale;
  let shiftedDistance = localSample.distance - thresholdOffset;
  let shiftedStep = min(
    localSample.step,
    abs(shiftedDistance) * max(config.march.z, 0.001)
  );
  let shiftedLowerBound = max(
    localSample.lowerBound - abs(thresholdOffset),
    0.0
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

fn splatVoxelEnabled() -> bool {
  return splatVoxelSource[SPLAT_VOXEL_COUNT] != 0u;
}

fn splatVoxelIndex(coord: vec3<u32>) -> u32 {
  return coord.x +
    coord.y * SPLAT_VOXEL_DIM +
    coord.z * SPLAT_VOXEL_DIM * SPLAT_VOXEL_DIM;
}

fn orderedFloatDecode(key: u32) -> f32 {
  let bits = select(~key, key ^ 0x80000000u, (key & 0x80000000u) != 0u);
  return bitcast<f32>(bits);
}

fn splatVoxelRead(coord: vec3<u32>) -> f32 {
  return orderedFloatDecode(splatVoxelSource[splatVoxelIndex(coord)]);
}

struct SplatVoxelSample {
  distance: f32,
  support: f32,
};

fn splatVoxelSample(p: vec3<f32>) -> SplatVoxelSample {
  if (any(p < vec3<f32>(-0.5)) || any(p > vec3<f32>(0.5))) {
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

  // 1e6 is the Gaussian reconstruction sentinel for "no splat support".
  // Interpolate only supported corners and carry support separately so the
  // sentinel itself cannot distort the Gaussian distance near its boundary.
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
    if (values[corner] < 5e5) {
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

fn splatVoxelDistance(p: vec3<f32>) -> f32 {
  return splatVoxelSample(p).distance;
}

fn voxelSourceSample(p: vec3<f32>) -> FieldSample {
  let fieldEnabled = config.sourceControl.y != 0u;
  let gaussianEnabled = splatVoxelEnabled();

  if (!fieldEnabled && !gaussianEnabled) {
    return sampleMake(1e6, 1e6, 1e6, 0u);
  }

  if (fieldEnabled && !gaussianEnabled) {
    return mapScene(p);
  }

  let gaussian = splatVoxelSample(p);
  let splatDistance = gaussian.distance;
  let splatSample = sampleMake(
    splatDistance,
    splatDistance,
    0.0,
    2u
  );

  if (!fieldEnabled) {
    if (gaussian.support > 1e-6) {
      return splatSample;
    }
    return sampleMake(1e6, 1e6, 1e6, 0u);
  }

  let fieldSample = mapScene(p);
  if (gaussian.support <= 1e-6) {
    return fieldSample;
  }

  // Compose only after the two sources have been evaluated independently.
  // The Gaussian reconstruction is a narrow-band SDF. A remote analytic field
  // must not win merely because its signed value is numerically smaller, but a
  // genuinely nearby analytic zero surface still needs to survive in the same
  // encoded volume. Use both the analytic implicit value and its conservative
  // lower bound to estimate proximity to its own surface, then permit a real
  // hard union only when that surface is locally competitive with the Gaussian
  // surface (plus one encoded-cell margin for discrete sampling).
  let fieldSurfaceProximity = max(
    abs(fieldSample.distance),
    fieldSample.lowerBound
  );
  let gaussianSurfaceProximity = abs(splatDistance);
  let localMargin =
    voxelConfig.originPageSize.w /
    f32(max(voxelConfig.shape.y - 1u, 1u));

  if (
    fieldSurfaceProximity <=
      gaussianSurfaceProximity + localMargin
  ) {
    return opUnion(fieldSample, splatSample);
  }
  return splatSample;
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

fn traceRay(origin: vec3<f32>, direction: vec3<f32>) -> TraceHit {
  var t = 0.0;
  var lastDistance = 0.0;
  var stepsTaken = 0u;

  for (var i = 0u; i < config.maxSteps; i = i + 1u) {
    if (t >= config.farPlane) {
      break;
    }

    let p = origin + direction * t;
    let sample = mapScene(p);
    lastDistance = sample.distance;
    stepsTaken = i + 1u;

    // Intersection precision follows projected pixel footprint with distance.
    let epsilon = hitEpsilon(t);
    if (abs(sample.distance) <= epsilon) {
      return TraceHit(1u, stepsTaken, sample.material, 0u, t, sample.distance, p);
    }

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