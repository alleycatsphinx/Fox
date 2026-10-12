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

struct ParticleConfig {
  control: vec4<u32>,
  dynamics: vec4<f32>,
  shapeTime: vec4<f32>,
  volumeMin: vec4<f32>,
  volumeMax: vec4<f32>,
  flow: vec4<f32>,
};

struct ParticleState {
  positionRadius: vec4<f32>,
  velocityLife: vec4<f32>,
};

@group(0) @binding(35) var<uniform> particleConfig: ParticleConfig;
@group(0) @binding(36) var<storage, read_write> particleStates: array<ParticleState>;
@group(0) @binding(37) var<storage, read_write> particleCellHeads: array<atomic<u32>>;
@group(0) @binding(38) var<storage, read_write> particleNext: array<u32>;
@group(0) @binding(39) var<storage, read_write> particleNeighbors: array<u32>;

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
  let threshold = config.field.x;
  let rotationMatrix = rmat(rotation);
  let iterations = clamp(config.fractalControl.x, 1u, 64u);

  var p = p0;
  for (var i = 0u; i < iterations; i = i + 1u) {
    // Original Fox HLSL uses mul(position, rotation_matrix).
    p = abs(p * rotationMatrix) * scale - translation;
  }

  let norm = pow(abs(scale), -(f32(iterations) + 1.0));
  return max(max(p.x, p.y), p.z) * norm - norm * threshold;
}

fn fieldFractal(p: vec3<f32>) -> FieldSample {
  let d = fractalDistance(p);
  let scale = abs(config.fractalRotationScale.w);

  // For N folds with |scale|^-(N+1) normalization:
  // Lipschitz(field) <= 1/|scale|, therefore |field|*|scale| is a
  // conservative lower bound to the zero set. Rendering step remains tunable.
  let lowerBound = abs(d) * scale;
  return sampleMake(d, abs(d) * config.march.z, lowerBound, 1u);
}

fn fieldSphere(p: vec3<f32>, radius: f32, material: u32) -> FieldSample {
  let d = length(p) - radius;
  return sampleMake(d, abs(d), abs(d), material);
}

fn mapScene(p: vec3<f32>) -> FieldSample {
  // The scene/world transform is separate from all fractal coefficients.
  // World p = translation + uniformScale * rotateXYZ(local p).
  let worldScale = max(config.sceneTranslationScale.w, 0.001);
  let localPosition = sceneInverseRotate(
    (p - config.sceneTranslationScale.xyz) / worldScale,
    config.sceneRotation.xyz
  );
  let localSample = fieldFractal(localPosition);

  // Uniform scaling preserves zero sets and transforms all world-space
  // distance estimates, render steps, and conservative bounds equally.
  return FieldSample(
    localSample.distance * worldScale,
    localSample.step * worldScale,
    localSample.lowerBound * worldScale,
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


fn voxelSampleWorld(position: vec3<f32>) -> f32 {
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
    let fallbackDistance = voxelFallbackFaceDistance(
      deepLocal,
      subCoord,
      subId,
      node.x,
      childSize
    );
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
  let childMask = voxelRefinedChildMask(pageCoord);
  let faceDistance = voxelFallbackFaceDistance(
    childLocal,
    child,
    childId,
    childMask,
    halfSize
  );
  let transition =
    halfSize / f32(max(voxelConfig.shape.y - 1u, 1u));
  let fineWeight = smoothstep(
    0.0, transition, faceDistance
  );
  return mix(coarseValue, resolvedFine, fineWeight);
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

    if (entry != 0u && entry != VOXEL_PAGE_OVERFLOW) {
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

      if (entry != 0u && entry != VOXEL_PAGE_OVERFLOW) {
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

      if (entry != 0u && entry != VOXEL_PAGE_OVERFLOW) {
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
      origin, direction, cellMin, cell