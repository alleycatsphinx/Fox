
struct FluidConfig {
  control: vec4<u32>,
  shape: vec4<u32>,
  state: vec4<u32>,
  flags: vec4<u32>,
  volumeMinDt: vec4<f32>,
  volumeMaxCell: vec4<f32>,
  mouse: vec4<f32>,
  dynamics: vec4<f32>,
  injection: vec4<f32>,
  laminar: vec4<f32>,
  acoustic: vec4<f32>,
  coupling: vec4<f32>,
  acousticInput: vec4<f32>,
  collision: vec4<f32>,
  render: vec4<f32>,
  colorLow: vec4<f32>,
  colorDye: vec4<f32>,
  colorSpeed: vec4<f32>,
  colorAcousticU: vec4<f32>,
  colorAcousticV: vec4<f32>,
  colorPressureNegative: vec4<f32>,
  colorPressurePositive: vec4<f32>,
  colorVorticity: vec4<f32>,
  renderFeatureA: vec4<f32>,
  renderFeatureB: vec4<f32>,
};

@group(0) @binding(41) var<uniform> fluidConfig: FluidConfig;
@group(0) @binding(42) var<storage, read_write> fluidA: array<vec4<f32>>;
@group(0) @binding(43) var<storage, read_write> fluidB: array<vec4<f32>>;
@group(0) @binding(44) var<storage, read_write> fluidPressureA: array<f32>;
@group(0) @binding(45) var<storage, read_write> fluidPressureB: array<f32>;
@group(0) @binding(46) var<storage, read_write> fluidDivergence: array<f32>;
@group(0) @binding(47) var<storage, read_write> fluidAcousticUA: array<vec2<f32>>;
@group(0) @binding(48) var<storage, read_write> fluidAcousticUB: array<vec2<f32>>;
@group(0) @binding(49) var<storage, read_write> fluidAcousticVA: array<vec2<f32>>;
@group(0) @binding(50) var<storage, read_write> fluidAcousticVB: array<vec2<f32>>;
@group(0) @binding(52) var<storage, read_write> fluidStats: array<atomic<u32>>;

@group(0) @binding(56) var<storage, read_write> fluidObstacles: array<vec4<f32>>;
@group(0) @binding(57) var<storage, read_write> fluidCurls: array<vec4<f32>>;

fn fluidDim() -> u32 { return max(fluidConfig.shape.x, 1u); }

fn fluidIndex(p: vec3<u32>) -> u32 {
  let n = fluidDim();
  return p.x + p.y * n + p.z * n * n;
}

fn fluidInside(p: vec3<i32>) -> bool {
  let n = i32(fluidDim());
  return all(p >= vec3<i32>(0)) && all(p < vec3<i32>(n));
}

fn fluidWrap1(v: i32) -> u32 {
  let n = i32(fluidDim());
  return u32((v % n + n) % n);
}

fn fluidBoundaryCoord(p: vec3<i32>) -> vec3<u32> {
  if (fluidConfig.flags.y != 0u) {
    return vec3<u32>(fluidWrap1(p.x), fluidWrap1(p.y), fluidWrap1(p.z));
  }
  let hi = i32(fluidDim()) - 1;
  return vec3<u32>(clamp(p, vec3<i32>(0), vec3<i32>(hi)));
}

fn fluidScalarValid(value: f32) -> bool {
  return value == value && abs(value) < 1e10;
}

fn fluidSanitizeScalar(value: f32, limit: f32) -> f32 {
  if (!fluidScalarValid(value)) { return 0.0; }
  return clamp(value, -limit, limit);
}

// Backtraced advection must never cross more than a cell per simulation step.
// A component-wise +/-128 clamp was insufficient at small voxel resolutions.
fn fluidMaxStableSpeed() -> f32 {
  let stepDt =
    min(max(fluidConfig.volumeMinDt.w, 0.0), 0.05) *
    max(fluidConfig.dynamics.z, 0.0);
  if (stepDt <= 1e-6) { return 128.0; }
  let cellSize = max(fluidConfig.volumeMaxCell.w, 1e-6);
  return min(128.0, 0.75 * cellSize / stepDt);
}

fn fluidSanitizeState(value: vec4<f32>) -> vec4<f32> {
  if (
    !all(value == value) ||
    any(abs(value) >= vec4<f32>(1e10))
  ) {
    return vec4<f32>(0.0);
  }
  return vec4<f32>(
    clamp(value.xyz, vec3<f32>(-128.0), vec3<f32>(128.0)),
    clamp(value.w, 0.0, 64.0)
  );
}

// Bound magnitude only on writes: the eight trilinear advection reads must
// not perform a costly vector length/normalization for every sample.
fn fluidBoundState(value: vec4<f32>) -> vec4<f32> {
  let safe = fluidSanitizeState(value);
  let speed = length(safe.xyz);
  let speedLimit = fluidMaxStableSpeed();
  if (speed <= speedLimit) { return safe; }
  return vec4<f32>(
    safe.xyz * (speedLimit / max(speed, 1e-6)), safe.w
  );
}

fn fluidSanitizeAcoustic(value: vec2<f32>) -> vec2<f32> {
  if (
    !all(value == value) ||
    any(abs(value) >= vec2<f32>(1e10))
  ) {
    return vec2<f32>(0.0);
  }
  return clamp(value, vec2<f32>(-32.0), vec2<f32>(32.0));
}

fn fluidCurrent(index: u32) -> vec4<f32> {
  if (fluidConfig.state.x != 0u) {
    return fluidSanitizeState(fluidA[index]);
  }
  return fluidSanitizeState(fluidB[index]);
}

fn fluidLatest(index: u32) -> vec4<f32> {
  if (fluidConfig.state.z != 0u) {
    return fluidSanitizeState(fluidA[index]);
  }
  return fluidSanitizeState(fluidB[index]);
}

fn fluidStoreNext(index: u32, value: vec4<f32>) {
  let safeValue = fluidBoundState(value);
  if (fluidConfig.state.z != 0u) { fluidA[index] = safeValue; }
  else { fluidB[index] = safeValue; }
}

fn fluidStoreLatest(index: u32, value: vec4<f32>) {
  let safeValue = fluidBoundState(value);
  if (fluidConfig.state.z != 0u) { fluidA[index] = safeValue; }
  else { fluidB[index] = safeValue; }
}

fn fluidCurrentBoundary(p: vec3<i32>) -> vec4<f32> {
  return fluidCurrent(fluidIndex(fluidBoundaryCoord(p)));
}

fn fluidLatestBoundary(p: vec3<i32>) -> vec4<f32> {
  return fluidLatest(fluidIndex(fluidBoundaryCoord(p)));
}

fn fluidSampleCurrentGrid(gridPosition: vec3<f32>) -> vec4<f32> {
  let p = gridPosition - vec3<f32>(0.5);
  let i0 = vec3<i32>(floor(p));
  let f = fract(p);
  let i1 = i0 + vec3<i32>(1);

  let c000 = fluidCurrentBoundary(i0);
  let c100 = fluidCurrentBoundary(vec3<i32>(i1.x, i0.y, i0.z));
  let c010 = fluidCurrentBoundary(vec3<i32>(i0.x, i1.y, i0.z));
  let c110 = fluidCurrentBoundary(vec3<i32>(i1.x, i1.y, i0.z));
  let c001 = fluidCurrentBoundary(vec3<i32>(i0.x, i0.y, i1.z));
  let c101 = fluidCurrentBoundary(vec3<i32>(i1.x, i0.y, i1.z));
  let c011 = fluidCurrentBoundary(vec3<i32>(i0.x, i1.y, i1.z));
  let c111 = fluidCurrentBoundary(i1);

  let c00 = mix(c000, c100, f.x);
  let c10 = mix(c010, c110, f.x);
  let c01 = mix(c001, c101, f.x);
  let c11 = mix(c011, c111, f.x);
  return mix(mix(c00, c10, f.y), mix(c01, c11, f.y), f.z);
}

fn fluidWorldPosition(p: vec3<u32>) -> vec3<f32> {
  let unit = (vec3<f32>(p) + vec3<f32>(0.5)) / f32(fluidDim());
  return mix(fluidConfig.volumeMinDt.xyz, fluidConfig.volumeMaxCell.xyz, unit);
}

fn fluidGridPosition(world: vec3<f32>) -> vec3<f32> {
  let extent = max(
    fluidConfig.volumeMaxCell.xyz - fluidConfig.volumeMinDt.xyz,
    vec3<f32>(1e-6)
  );
  return (world - fluidConfig.volumeMinDt.xyz) / extent * f32(fluidDim());
}

fn fluidPressureBoundary(p: vec3<i32>, fromA: bool) -> f32 {
  let index = fluidIndex(fluidBoundaryCoord(p));
  if (fromA) {
    return fluidSanitizeScalar(fluidPressureA[index], 128.0);
  }
  return fluidSanitizeScalar(fluidPressureB[index], 128.0);
}

fn fluidAcousticU(index: u32, fromA: bool) -> vec2<f32> {
  if (fromA) {
    return fluidSanitizeAcoustic(fluidAcousticUA[index]);
  }
  return fluidSanitizeAcoustic(fluidAcousticUB[index]);
}

fn fluidAcousticV(index: u32, fromA: bool) -> vec2<f32> {
  if (fromA) {
    return fluidSanitizeAcoustic(fluidAcousticVA[index]);
  }
  return fluidSanitizeAcoustic(fluidAcousticVB[index]);
}

fn fluidAcousticUBoundary(p: vec3<i32>, fromA: bool) -> vec2<f32> {
  return fluidAcousticU(fluidIndex(fluidBoundaryCoord(p)), fromA);
}

fn fluidAcousticVBoundary(p: vec3<i32>, fromA: bool) -> vec2<f32> {
  return fluidAcousticV(fluidIndex(fluidBoundaryCoord(p)), fromA);
}

fn fluidAcousticUSampleGrid(gridPosition: vec3<f32>, fromA: bool) -> vec2<f32> {
  let p = gridPosition - vec3<f32>(0.5);
  let i0 = vec3<i32>(floor(p));
  let f = fract(p);
  let i1 = i0 + vec3<i32>(1);
  let c000 = fluidAcousticUBoundary(i0, fromA);
  let c100 = fluidAcousticUBoundary(vec3<i32>(i1.x, i0.y, i0.z), fromA);
  let c010 = fluidAcousticUBoundary(vec3<i32>(i0.x, i1.y, i0.z), fromA);
  let c110 = fluidAcousticUBoundary(vec3<i32>(i1.x, i1.y, i0.z), fromA);
  let c001 = fluidAcousticUBoundary(vec3<i32>(i0.x, i0.y, i1.z), fromA);
  let c101 = fluidAcousticUBoundary(vec3<i32>(i1.x, i0.y, i1.z), fromA);
  let c011 = fluidAcousticUBoundary(vec3<i32>(i0.x, i1.y, i1.z), fromA);
  let c111 = fluidAcousticUBoundary(i1, fromA);
  return mix(
    mix(mix(c000, c100, f.x), mix(c010, c110, f.x), f.y),
    mix(mix(c001, c101, f.x), mix(c011, c111, f.x), f.y),
    f.z
  );
}

fn fluidAcousticVSampleGrid(gridPosition: vec3<f32>, fromA: bool) -> vec2<f32> {
  let p = gridPosition - vec3<f32>(0.5);
  let i0 = vec3<i32>(floor(p));
  let f = fract(p);
  let i1 = i0 + vec3<i32>(1);
  let c000 = fluidAcousticVBoundary(i0, fromA);
  let c100 = fluidAcousticVBoundary(vec3<i32>(i1.x, i0.y, i0.z), fromA);
  let c010 = fluidAcousticVBoundary(vec3<i32>(i0.x, i1.y, i0.z), fromA);
  let c110 = fluidAcousticVBoundary(vec3<i32>(i1.x, i1.y, i0.z), fromA);
  let c001 = fluidAcousticVBoundary(vec3<i32>(i0.x, i0.y, i1.z), fromA);
  let c101 = fluidAcousticVBoundary(vec3<i32>(i1.x, i0.y, i1.z), fromA);
  let c011 = fluidAcousticVBoundary(vec3<i32>(i0.x, i1.y, i1.z), fromA);
  let c111 = fluidAcousticVBoundary(i1, fromA);
  return mix(
    mix(mix(c000, c100, f.x), mix(c010, c110, f.x), f.y),
    mix(mix(c001, c101, f.x), mix(c011, c111, f.x), f.y),
    f.z
  );
}

fn fluidStoreAcoustic(index: u32, u: vec2<f32>, v: vec2<f32>, toA: bool) {
  let safeU = fluidSanitizeAcoustic(u);
  let safeV = fluidSanitizeAcoustic(v);
  if (toA) {
    fluidAcousticUA[index] = safeU;
    fluidAcousticVA[index] = safeV;
  } else {
    fluidAcousticUB[index] = safeU;
    fluidAcousticVB[index] = safeV;
  }
}

fn fluidAddAcousticCurrent(index: u32, du: vec2<f32>, dv: vec2<f32>) {
  let safeDu = fluidSanitizeAcoustic(du);
  let safeDv = fluidSanitizeAcoustic(dv);
  if (fluidConfig.state.y != 0u) {
    fluidAcousticUA[index] = fluidSanitizeAcoustic(
      fluidSanitizeAcoustic(fluidAcousticUA[index]) + safeDu
    );
    fluidAcousticVA[index] = fluidSanitizeAcoustic(
      fluidSanitizeAcoustic(fluidAcousticVA[index]) + safeDv
    );
  } else {
    fluidAcousticUB[index] = fluidSanitizeAcoustic(
      fluidSanitizeAcoustic(fluidAcousticUB[index]) + safeDu
    );
    fluidAcousticVB[index] = fluidSanitizeAcoustic(
      fluidSanitizeAcoustic(fluidAcousticVB[index]) + safeDv
    );
  }
}

fn fluidCollisionDistance(world: vec3<f32>) -> f32 {
  let mask = fluidConfig.control.z;
  var distance = 1e6;
  if ((mask & 1u) != 0u) {
    distance = min(distance, mapScene(world).distance);
  }
  if ((mask & 2u) != 0u) {
    distance = min(distance, voxelSampleWorld(world));
  }
  return distance;
}

fn fluidAcousticSolid(coord: vec3<u32>) -> bool {
  if (fluidConfig.control.z == 0u) { return false; }
  let world = fluidWorldPosition(coord);
  let thickness =
    max(fluidConfig.collision.z, 0.0) *
    fluidConfig.volumeMaxCell.w;
  return fluidObstacles[fluidIndex(coord)].w <= thickness;
}

fn fluidAcousticUReflective(
  p: vec3<i32>,
  current: vec2<f32>,
  fromA: bool
) -> vec2<f32> {
  let coord = fluidBoundaryCoord(p);
  if (fluidAcousticSolid(coord)) {
    return current;
  }
  return fluidAcousticU(fluidIndex(coord), fromA);
}

fn fluidCollisionNormal(world: vec3<f32>) -> vec3<f32> {
  let e = max(fluidConfig.volumeMaxCell.w * 0.5, 1e-6);
  let ex = vec3<f32>(e, 0.0, 0.0);
  let ey = vec3<f32>(0.0, e, 0.0);
  let ez = vec3<f32>(0.0, 0.0, e);
  let g = vec3<f32>(
    fluidCollisionDistance(world + ex) - fluidCollisionDistance(world - ex),
    fluidCollisionDistance(world + ey) - fluidCollisionDistance(world - ey),
    fluidCollisionDistance(world + ez) - fluidCollisionDistance(world - ez)
  );
  let m = length(g);
  return select(vec3<f32>(0.0, 1.0, 0.0), g / max(m, 1e-8), m > 1e-8);
}

fn fluidCurlAt(p: vec3<i32>) -> vec3<f32> {
  let vxm = fluidLatestBoundary(p + vec3<i32>(-1,0,0)).xyz;
  let vxp = fluidLatestBoundary(p + vec3<i32>( 1,0,0)).xyz;
  let vym = fluidLatestBoundary(p + vec3<i32>(0,-1,0)).xyz;
  let vyp = fluidLatestBoundary(p + vec3<i32>(0, 1,0)).xyz;
  let vzm = fluidLatestBoundary(p + vec3<i32>(0,0,-1)).xyz;
  let vzp = fluidLatestBoundary(p + vec3<i32>(0,0, 1)).xyz;
  return 0.5 * vec3<f32>(
    (vyp.z - vym.z) - (vzp.y - vzm.y),
    (vzp.x - vzm.x) - (vxp.z - vxm.z),
    (vxp.y - vxm.y) - (vyp.x - vym.x)
  );
}

// Geometry is sampled once when invalidated, including adaptive child bricks.
@compute @workgroup_size(4,4,4)
fn fluidObstacleMain(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id >= vec3<u32>(fluidDim()))) { return; }
  let world = fluidWorldPosition(id);
  let d = fluidCollisionDistance(world);
  // Normals are only useful in the collision shell.
  var normal = vec3<f32>(0.0, 1.0, 0.0);
  if (d <= max(fluidConfig.collision.z, 0.0) * fluidConfig.volumeMaxCell.w) {
    normal = fluidCollisionNormal(world);
  }
  fluidObstacles[fluidIndex(id)] = vec4<f32>(normal, d);
}

@compute @workgroup_size(4,4,4)
fn fluidCurlMain(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id >= vec3<u32>(fluidDim()))) { return; }
  let curl = fluidCurlAt(vec3<i32>(id));
  fluidCurls[fluidIndex(id)] = vec4<f32>(curl, length(curl));
}

fn fluidCurlMagnitude(p: vec3<i32>) -> f32 {
  return fluidCurls[fluidIndex(fluidBoundaryCoord(p))].w;
}

@compute @workgroup_size(4,4,4)
fn fluidResetStateMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = fluidDim();
  if (any(id >= vec3<u32>(n))) { return; }
  let index = fluidIndex(id);
  fluidA[index] = vec4<f32>(0.0);
  fluidB[index] = vec4<f32>(0.0);
  fluidPressureA[index] = 0.0;
  fluidPressureB[index] = 0.0;
  fluidDivergence[index] = 0.0;
}

@compute @workgroup_size(4,4,4)
fn fluidResetAcousticMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = fluidDim();
  if (any(id >= vec3<u32>(n))) { return; }
  let index = fluidIndex(id);
  fluidAcousticUA[index] = vec2<f32>(0.0);
  fluidAcousticUB[index] = vec2<f32>(0.0);
  fluidAcousticVA[index] = vec2<f32>(0.0);
  fluidAcousticVB[index] = vec2<f32>(0.0);
}

@compute @workgroup_size(4,4,4)
fn fluidAdvectMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = fluidDim();
  if (any(id >= vec3<u32>(n)) || fluidConfig.control.x == 0u) { return; }
  let index = fluidIndex(id);
  let dt = min(max(fluidConfig.volumeMinDt.w, 0.0), 0.05)
    * max(fluidConfig.dynamics.z, 0.0);
  let extent = max(
    fluidConfig.volumeMaxCell.xyz - fluidConfig.volumeMinDt.xyz,
    vec3<f32>(1e-6)
  );
  let here = fluidCurrent(index);
  let grid = vec3<f32>(id) + vec3<f32>(0.5);
  let prev = grid - here.xyz * dt * (f32(n) / extent);
  var advected = fluidSampleCurrentGrid(prev);
  advected = vec4<f32>(advected.xyz * clamp(fluidConfig.dynamics.x, 0.0, 1.0), advected.w);
  advected.w = max(advected.w, 0.0) * clamp(fluidConfig.dynamics.y, 0.0, 1.0);

  if (fluidConfig.flags.z != 0u) {
    var dir = fluidConfig.laminar.xyz;
    if (length(dir) > 1e-8) { dir = normalize(dir); }
    else { dir = vec3<f32>(0.0, 0.0, 1.0); }
    advected = vec4<f32>(
      advected.xyz + dir * fluidConfig.injection.w * dt,
      advected.w
    );
    advected.w += max(fluidConfig.laminar.w, 0.0) * dt;
  }

  fluidStoreNext(index, advected);
}

fn fluidRayBox(origin: vec3<f32>, direction: vec3<f32>) -> vec2<f32> {
  let boxMin = fluidConfig.volumeMinDt.xyz;
  let boxMax = fluidConfig.volumeMaxCell.xyz;
  let signDirection = select(vec3<f32>(-1.0), vec3<f32>(1.0), direction >= vec3<f32>(0.0));
  let inv = signDirection / max(abs(direction), vec3<f32>(1e-8));
  let a = (boxMin - origin) * inv;
  let b = (boxMax - origin) * inv;
  let nearAxis = min(a,b);
  let farAxis = max(a,b);
  return vec2<f32>(
    max(max(nearAxis.x, nearAxis.y), nearAxis.z),
    min(min(farAxis.x, farAxis.y), farAxis.z)
  );
}

@compute @workgroup_size(4,4,4)
fn fluidInjectMain(@builtin(global_invocation_id) id: vec3<u32>) {
  if (
    any(id >= vec3<u32>(fluidDim())) ||
    fluidConfig.control.x == 0u ||
    fluidConfig.flags.x == 0u
  ) {
    return;
  }

  let ro = activeCameraPosition();
  let rd = cameraRay(fluidConfig.mouse.xy);
  let interval = fluidRayBox(ro, rd);
  let start = max(interval.x, 0.0);
  if (interval.y < start) { return; }

  let radiusCells = clamp(fluidConfig.injection.z, 0.25, 4.0);
  let cell = max(fluidConfig.volumeMaxCell.w, 1e-6);
  let world = fluidWorldPosition(id);
  let along = clamp(dot(world - ro, rd), start, interval.y);
  let closest = ro + rd * along;
  let distanceCells = length(world - closest) / cell;
  if (distanceCells > radiusCells) { return; }

  // Apply one continuous ray impulse per voxel (dt-scaled). The old ray
  // sampling loop could add the same force 4-12 times to one voxel depending
  // on radius/alignment, causing intermittent velocity/pressure explosions.
  let weight = exp(
    -(distanceCells * distanceCells) /
    max(radiusCells * radiusCells, 1e-5)
  );

  // Injection is acceleration (per simulated second), not an impulse of
  // full strength every fixed step. Keep dye deposited by each mouse sample.
  let impulseDt =
    min(max(fluidConfig.volumeMinDt.w, 0.0), 0.05) *
    max(fluidConfig.dynamics.z, 0.0);
  let index = fluidIndex(id);
  var value = fluidLatest(index);
  value = fluidSanitizeState(vec4<f32>(
    value.xyz + rd * fluidConfig.injection.x * weight * impulseDt,
    value.w + fluidConfig.injection.y * weight
  ));
  fluidStoreLatest(index, value);

  let phase = normalize(
    vec2<f32>(rd.x + rd.z, rd.y) +
    vec2<f32>(1e-6, 0.0)
  );
  fluidAddAcousticCurrent(
    index,
    fluidConfig.acousticInput.x *
      weight *
      vec2<f32>(-phase.y, phase.x),
    fluidConfig.acousticInput.y * weight * phase
  );
}


@compute @workgroup_size(4,4,4)
fn fluidDivergenceMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = fluidDim();
  if (any(id >= vec3<u32>(n)) || fluidConfig.control.x == 0u) { return; }
  let q = vec3<i32>(id);
  let vxp = fluidLatestBoundary(q + vec3<i32>( 1,0,0)).xyz;
  let vxm = fluidLatestBoundary(q + vec3<i32>(-1,0,0)).xyz;
  let vyp = fluidLatestBoundary(q + vec3<i32>(0, 1,0)).xyz;
  let vym = fluidLatestBoundary(q + vec3<i32>(0,-1,0)).xyz;
  let vzp = fluidLatestBoundary(q + vec3<i32>(0,0, 1)).xyz;
  let vzm = fluidLatestBoundary(q + vec3<i32>(0,0,-1)).xyz;
  fluidDivergence[fluidIndex(id)] = fluidSanitizeScalar(
    0.5 * (vxp.x - vxm.x + vyp.y - vym.y + vzp.z - vzm.z),
    128.0
  );
}

@compute @workgroup_size(4,4,4)
fn fluidPressureInitMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = fluidDim();
  if (any(id >= vec3<u32>(n))) { return; }
  let index = fluidIndex(id);
  fluidPressureA[index] = 0.0;
  fluidPressureB[index] = 0.0;
}

fn fluidPressureStep(id: vec3<u32>, fromA: bool) {
  let n = fluidDim();
  if (any(id >= vec3<u32>(n)) || fluidConfig.control.x == 0u) { return; }
  let q = vec3<i32>(id);
  let p = (
    fluidPressureBoundary(q + vec3<i32>(-1,0,0), fromA) +
    fluidPressureBoundary(q + vec3<i32>( 1,0,0), fromA) +
    fluidPressureBoundary(q + vec3<i32>(0,-1,0), fromA) +
    fluidPressureBoundary(q + vec3<i32>(0, 1,0), fromA) +
    fluidPressureBoundary(q + vec3<i32>(0,0,-1), fromA) +
    fluidPressureBoundary(q + vec3<i32>(0,0, 1), fromA) -
    fluidDivergence[fluidIndex(id)]
  ) / 6.0;
  let safePressure = fluidSanitizeScalar(p, 128.0);
  if (fromA) { fluidPressureB[fluidIndex(id)] = safePressure; }
  else { fluidPressureA[fluidIndex(id)] = safePressure; }
}

@compute @workgroup_size(4,4,4)
fn fluidPressureABMain(@builtin(global_invocation_id) id: vec3<u32>) {
  fluidPressureStep(id, true);
}

@compute @workgroup_size(4,4,4)
fn fluidPressureBAMain(@builtin(global_invocation_id) id: vec3<u32>) {
  fluidPressureStep(id, false);
}

fn fluidProject(id: vec3<u32>, pressureA: bool) {
  let n = fluidDim();
  if (any(id >= vec3<u32>(n)) || fluidConfig.control.x == 0u) { return; }
  let q = vec3<i32>(id);
  let grad = 0.5 * vec3<f32>(
    fluidPressureBoundary(q + vec3<i32>(1,0,0), pressureA) -
      fluidPressureBoundary(q + vec3<i32>(-1,0,0), pressureA),
    fluidPressureBoundary(q + vec3<i32>(0,1,0), pressureA) -
      fluidPressureBoundary(q + vec3<i32>(0,-1,0), pressureA),
    fluidPressureBoundary(q + vec3<i32>(0,0,1), pressureA) -
      fluidPressureBoundary(q + vec3<i32>(0,0,-1), pressureA)
  );
  let index = fluidIndex(id);
  var value = fluidLatest(index);
  value = vec4<f32>(value.xyz - grad, value.w);
  fluidStoreLatest(index, value);
}

@compute @workgroup_size(4,4,4)
fn fluidProjectAMain(@builtin(global_invocation_id) id: vec3<u32>) {
  fluidProject(id, true);
}

@compute @workgroup_size(4,4,4)
fn fluidProjectBMain(@builtin(global_invocation_id) id: vec3<u32>) {
  fluidProject(id, false);
}

@compute @workgroup_size(4,4,4)
fn fluidVorticityMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = fluidDim();
  if (any(id >= vec3<u32>(n)) || fluidConfig.control.x == 0u) { return; }
  let gain = max(fluidConfig.dynamics.w, 0.0);
  if (gain <= 0.0) { return; }
  let q = vec3<i32>(id);
  let wxm = fluidCurlMagnitude(q + vec3<i32>(-1,0,0));
  let wxp = fluidCurlMagnitude(q + vec3<i32>( 1,0,0));
  let wym = fluidCurlMagnitude(q + vec3<i32>(0,-1,0));
  let wyp = fluidCurlMagnitude(q + vec3<i32>(0, 1,0));
  let wzm = fluidCurlMagnitude(q + vec3<i32>(0,0,-1));
  let wzp = fluidCurlMagnitude(q + vec3<i32>(0,0, 1));
  let grad = 0.5 * vec3<f32>(wxp-wxm, wyp-wym, wzp-wzm);
  let gm = length(grad);
  if (gm <= 1e-8) { return; }
  let omega = fluidCurls[fluidIndex(id)].xyz;
  let force = gain * cross(grad / gm, omega);
  let index = fluidIndex(id);
  var value = fluidLatest(index);
  value = vec4<f32>(value.xyz + force * fluidConfig.volumeMinDt.w, value.w);
  fluidStoreLatest(index, value);
}

fn fluidAcousticAdvect(id: vec3<u32>, fromA: bool) {
  let n = fluidDim();
  if (any(id >= vec3<u32>(n)) || fluidConfig.control.x == 0u) { return; }
  let index = fluidIndex(id);
  let worldExtent = max(
    fluidConfig.volumeMaxCell.xyz - fluidConfig.volumeMinDt.xyz,
    vec3<f32>(1e-6)
  );
  let velocity = fluidLatest(index).xyz;
  let dt = min(max(fluidConfig.volumeMinDt.w, 0.0), 0.05)
    * max(fluidConfig.dynamics.z, 0.0);
  let grid = vec3<f32>(id) + vec3<f32>(0.5);
  let prev = grid - velocity * dt * (f32(n) / worldExtent);
  let currentU = fluidAcousticU(index, fromA);
  let currentV = fluidAcousticV(index, fromA);
  let advU = fluidAcousticUSampleGrid(prev, fromA);
  let advV = fluidAcousticVSampleGrid(prev, fromA);
  let blend = clamp(fluidConfig.coupling.x, 0.0, 1.0);
  let nextU = mix(currentU, advU, blend);
  let nextV = mix(currentV, advV, blend) * clamp(fluidConfig.coupling.y, 0.0, 1.0);
  fluidStoreAcoustic(index, nextU, nextV, !fromA);
}

@compute @workgroup_size(4,4,4)
fn fluidAcousticAdvectABMain(@builtin(global_invocation_id) id: vec3<u32>) {
  fluidAcousticAdvect(id, true);
}

@compute @workgroup_size(4,4,4)
fn fluidAcousticAdvectBAMain(@builtin(global_invocation_id) id: vec3<u32>) {
  fluidAcousticAdvect(id, false);
}

fn fluidAcousticStep(id: vec3<u32>, fromA: bool) {
  let n = fluidDim();
  if (any(id >= vec3<u32>(n)) || fluidConfig.control.x == 0u) { return; }
  let index = fluidIndex(id);
  let q = vec3<i32>(id);
  let u = fluidAcousticU(index, fromA);
  let v = fluidAcousticV(index, fromA);
  if (fluidAcousticSolid(id)) {
    fluidStoreAcoustic(
      index,
      vec2<f32>(0.0),
      vec2<f32>(0.0),
      !fromA
    );
    return;
  }
  let lap =
    fluidAcousticUReflective(q + vec3<i32>(-1,0,0), u, fromA) +
    fluidAcousticUReflective(q + vec3<i32>( 1,0,0), u, fromA) +
    fluidAcousticUReflective(q + vec3<i32>(0,-1,0), u, fromA) +
    fluidAcousticUReflective(q + vec3<i32>(0, 1,0), u, fromA) +
    fluidAcousticUReflective(q + vec3<i32>(0,0,-1), u, fromA) +
    fluidAcousticUReflective(q + vec3<i32>(0,0, 1), u, fromA) -
    6.0 * u;
  let waveC2 = max(fluidConfig.acoustic.y, 0.0);
  let requestedDt = max(fluidConfig.acoustic.x, 0.0);
  // Explicit 3-D wave integration requires c*dt <= 1/sqrt(3).
  // Stay inside that CFL boundary even when UI values request an unstable
  // dt / wave-speed combination.
  let cflDt = select(
    requestedDt,
    0.9 / sqrt(3.0 * waveC2),
    waveC2 > 1e-8
  );
  let dt = min(requestedDt, cflDt);
  let nonlinear =
    fluidConfig.acoustic.w *
    (1.0 - dot(u,u)) *
    u;
  let nextV = v + dt * (waveC2 * lap + nonlinear);
  let nextU = u + dt * (nextV - fluidConfig.acoustic.z * u);
  fluidStoreAcoustic(index, nextU, nextV, !fromA);
}

@compute @workgroup_size(4,4,4)
fn fluidAcousticStepABMain(@builtin(global_invocation_id) id: vec3<u32>) {
  fluidAcousticStep(id, true);
}

@compute @workgroup_size(4,4,4)
fn fluidAcousticStepBAMain(@builtin(global_invocation_id) id: vec3<u32>) {
  fluidAcousticStep(id, false);
}

fn fluidCoupleAcoustic(id: vec3<u32>, fromA: bool) {
  let n = fluidDim();
  if (any(id >= vec3<u32>(n)) || fluidConfig.control.x == 0u) { return; }
  let q = vec3<i32>(id);
  let index = fluidIndex(id);
  let u = fluidAcousticU(index, fromA);
  let v = fluidAcousticV(index, fromA);
  if (fluidAcousticSolid(id)) { return; }
  let grad = 0.5 * vec3<f32>(
    fluidAcousticUReflective(
      q + vec3<i32>(1,0,0), u, fromA
    ).x -
      fluidAcousticUReflective(
        q + vec3<i32>(-1,0,0), u, fromA
      ).x,
    fluidAcousticUReflective(
      q + vec3<i32>(0,1,0), u, fromA
    ).x -
      fluidAcousticUReflective(
        q + vec3<i32>(0,-1,0), u, fromA
      ).x,
    fluidAcousticUReflective(
      q + vec3<i32>(0,0,1), u, fromA
    ).x -
      fluidAcousticUReflective(
        q + vec3<i32>(0,0,-1), u, fromA
      ).x
  );
  let energy = dot(u,u) + dot(v,v);
  let fluidDt =
    min(max(fluidConfig.volumeMinDt.w, 0.0), 0.05) *
    max(fluidConfig.dynamics.z, 0.0);
  var value = fluidLatest(index);
  // Sharp acoustic gradients may generate enormous requested impulses near
  // solid boundaries. Limit the increment, not just the final velocity.
  let requestedImpulse =
    -fluidConfig.coupling.z * grad * fluidDt;
  let impulseLength = length(requestedImpulse);
  let impulseBudget = 0.25 * fluidMaxStableSpeed();
  let impulse = select(
    requestedImpulse,
    requestedImpulse * (impulseBudget / max(impulseLength, 1e-6)),
    impulseLength > impulseBudget
  );
  value.xyz += impulse;
  value.w +=
    max(fluidConfig.coupling.w, 0.0) *
    energy *
    fluidDt;
  fluidStoreLatest(index, value);
}

@compute @workgroup_size(4,4,4)
fn fluidCoupleAcousticAMain(@builtin(global_invocation_id) id: vec3<u32>) {
  fluidCoupleAcoustic(id, true);
}

@compute @workgroup_size(4,4,4)
fn fluidCoupleAcousticBMain(@builtin(global_invocation_id) id: vec3<u32>) {
  fluidCoupleAcoustic(id, false);
}

@compute @workgroup_size(4,4,4)
fn fluidCollisionMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = fluidDim();
  if (
    any(id >= vec3<u32>(n)) ||
    fluidConfig.control.x == 0u ||
    fluidConfig.control.z == 0u
  ) {
    return;
  }

  let index = fluidIndex(id);
  var value = fluidLatest(index);
  let velocity2 = dot(value.xyz, value.xyz);
  if (!(velocity2 > 1e-12) || !(velocity2 < 1e8)) {
    return;
  }

  let world = fluidWorldPosition(id);
  let distance = fluidObstacles[index].w;
  let thickness =
    max(fluidConfig.collision.z, 0.0) * fluidConfig.volumeMaxCell.w;
  if (distance > thickness) { return; }

  let normal = fluidObstacles[index].xyz;
  let inward = dot(value.xyz, normal);
  if (inward < 0.0) {
    value = vec4<f32>(
      value.xyz -
        normal * inward *
        (1.0 + clamp(fluidConfig.collision.x, 0.0, 1.0)),
      value.w
    );
  }
  value = vec4<f32>(value.xyz * (1.0 - clamp(fluidConfig.collision.y, 0.0, 1.0)), value.w);
  fluidStoreLatest(index, value);
}


var<workgroup> fluidStatsLocal: array<vec3<u32>, 256>;
@compute @workgroup_size(256)
fn fluidStatsMain(@builtin(global_invocation_id) id: vec3<u32>, @builtin(local_invocation_index) lane: u32) {
  let index = id.x;
  let n = fluidDim();
  let count = n * n * n;
  var result = vec3<u32>(0u);
  if (index < count) {
  let value = fluidLatest(index);
  let dye = clamp(max(value.w, 0.0), 0.0, 64.0);
  let speed = clamp(length(value.xyz), 0.0, 128.0);
  let acousticFromA = fluidConfig.state.w != 0u;
  let u = fluidAcousticU(index, acousticFromA);
  let v = fluidAcousticV(index, acousticFromA);
  let acoustic = clamp(sqrt(max(dot(u,u) + dot(v,v), 0.0)), 0.0, 64.0);

  result = vec3<u32>(u32(dye * 100000.0), u32(speed * 100000.0), u32(acoustic * 100000.0));
  }
  fluidStatsLocal[lane] = result;
  workgroupBarrier();
  for (var stride = 128u; stride > 0u; stride = stride / 2u) {
    if (lane < stride) { fluidStatsLocal[lane] = max(fluidStatsLocal[lane], fluidStatsLocal[lane + stride]); }
    workgroupBarrier();
  }
  if (lane == 0u) {
    atomicMax(&fluidStats[0], fluidStatsLocal[0].x);
    atomicMax(&fluidStats[1], fluidStatsLocal[0].y);
    atomicMax(&fluidStats[2], fluidStatsLocal[0].z);
  }
}
