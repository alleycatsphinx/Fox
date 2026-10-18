// Splat XYZ capture: quantize the nearest meaningful world-space surface
// sample selected from the sorted Gaussian render, without resampling the
// original Gaussian volume on a 3D lattice.
struct XyzSettings {
  boundsMin: vec4<f32>,
  boundsMax: vec4<f32>,
  // x: grid dimension, y: coverage threshold, z: TSDF truncation in cells
  params: vec4<f32>,
  cameraPosition: vec4<f32>,
  cameraForward: vec4<f32>,
  cameraRight: vec4<f32>,
  cameraUp: vec4<f32>,
  // x: capture width, y: capture height, z: vertical FOV radians
  projection: vec4<f32>,
};
@group(0) @binding(0) var weightedPositions: texture_2d<f32>;
@group(0) @binding(1) var<uniform> settings: XyzSettings;
@group(0) @binding(2) var<storage, read_write> capturePages: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> counts: array<atomic<u32>>;

@compute @workgroup_size(8, 8)
fn xyzCaptureMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let dimensions = textureDimensions(weightedPositions);
  if (id.x >= dimensions.x || id.y >= dimensions.y) { return; }
  // The render target stores source-over composited premultiplied XYZ and
  // accumulated Gaussian coverage. xyz/a is the blended visible position.
  let weighted = textureLoad(weightedPositions, vec2<i32>(id.xy), 0);
  let coverage = weighted.a;
  if (!(coverage >= settings.params.y && coverage <= 1.0001)) { return; }
  let world = weighted.xyz / coverage;
  let extent = settings.boundsMax.xyz - settings.boundsMin.xyz;
  if (any(extent <= vec3<f32>(0.0))) { return; }
  let normalized = (world - settings.boundsMin.xyz) / extent;
  // Points on the maximum boundary belong to the last cell; outside do not.
  if (any(normalized < vec3<f32>(0.0)) || any(normalized > vec3<f32>(1.0))) {
    return;
  }
  let dimension = u32(settings.params.x);
  if (dimension == 0u) { return; }
  // Capture diagnostics only need a compact 16^3 support map. Persistent
  // high-resolution TSDF data lives in xyzSplatField and is never overwritten
  // by this surface-observation pass.
  let page = min(
    vec3<u32>(floor(normalized * 16.0)),
    vec3<u32>(15u)
  );
  let pageIndex = page.x + 16u * (page.y + 16u * page.z);
  atomicAdd(&counts[1], 1u);
  if (atomicOr(&capturePages[pageIndex], 1u) == 0u) {
    atomicAdd(&counts[0], 1u);
  }
}

// XYZ capture owns a distinct persistent signed-distance source, entirely
// independent of conventional Gaussian optical-depth reconstruction. A later
// GPU compose pass combines sources for the shared sparse-brick renderer.
@group(0) @binding(4) var<storage, read_write> xyzSplatField: array<atomic<u32>>;
const XYZ_DIM: u32 = 128u;
const XYZ_COUNT: u32 = XYZ_DIM * XYZ_DIM * XYZ_DIM;
const XYZ_DISPATCH_GROUPS_X: u32 = 256u;
const XYZ_DISPATCH_ROW_INVOCATIONS: u32 =
  XYZ_DISPATCH_GROUPS_X * 256u;

fn xyzLinearDispatchIndex(id: vec3<u32>) -> u32 {
  return id.x + id.y * XYZ_DISPATCH_ROW_INVOCATIONS;
}

const XYZ_PACKED_DISTANCE_RANGE: f32 = 0.125;
const XYZ_MAX_FUSION_WEIGHT: u32 = 256u;

fn xyzPackedWeight(bits: u32) -> u32 {
  return bits >> 16u;
}

fn xyzPackedDistance(bits: u32) -> f32 {
  let signedBits = bitcast<i32>((bits & 0xffffu) << 16u) >> 16;
  return
    f32(signedBits) /
    32767.0 *
    XYZ_PACKED_DISTANCE_RANGE;
}

fn xyzPackDistanceWeight(distance: f32, weight: u32) -> u32 {
  let normalized = clamp(
    distance / XYZ_PACKED_DISTANCE_RANGE,
    -1.0,
    1.0
  );
  let signedDistance = i32(round(normalized * 32767.0));
  let distanceBits = bitcast<u32>(signedDistance) & 0xffffu;
  return
    (min(weight, XYZ_MAX_FUSION_WEIGHT) << 16u) |
    distanceBits;
}

@compute @workgroup_size(256)
fn xyzMergeMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = xyzLinearDispatchIndex(id);
  if (index >= XYZ_COUNT) { return; }

  let dim = XYZ_DIM;
  let q = vec3<u32>(
    index % dim,
    (index / dim) % dim,
    index / (dim * dim)
  );
  let extent = settings.boundsMax.xyz - settings.boundsMin.xyz;
  let cell = extent / f32(dim - 1u);
  if (any(cell <= vec3<f32>(0.0))) { return; }

  // Project this lattice sample into the exact camera used for the XYZ
  // capture. The observed surface and the lattice point are compared along
  // camera depth, yielding a true projective TSDF instead of a synthetic
  // sphere/shell around occupied cells.
  let world = settings.boundsMin.xyz +
    vec3<f32>(q) / f32(dim - 1u) * extent;
  let relative = world - settings.cameraPosition.xyz;
  let voxelDepth = dot(relative, settings.cameraForward.xyz);
  if (voxelDepth <= 1e-5) { return; }

  let width = max(settings.projection.x, 1.0);
  let height = max(settings.projection.y, 1.0);
  let focal = 0.5 * height /
    max(tan(settings.projection.z * 0.5), 1e-6);
  let pixel = vec2<f32>(
    width * 0.5 +
      focal * dot(relative, settings.cameraRight.xyz) / voxelDepth,
    height * 0.5 -
      focal * dot(relative, settings.cameraUp.xyz) / voxelDepth
  );
  if (
    pixel.x < 0.0 || pixel.y < 0.0 ||
    pixel.x >= width || pixel.y >= height
  ) {
    return;
  }

  let captured = textureLoad(
    weightedPositions,
    vec2<i32>(floor(pixel)),
    0
  );
  let coverage = captured.a;
  if (!(coverage >= settings.params.y && coverage <= 1.0001)) {
    return;
  }
  let surfaceWorld = captured.xyz / coverage;
  let surfaceDepth = dot(
    surfaceWorld - settings.cameraPosition.xyz,
    settings.cameraForward.xyz
  );
  if (surfaceDepth <= 1e-5) { return; }

  // Positive is free space between camera and observed surface; negative is
  // the narrow band immediately behind it. Unknown space outside the
  // truncation band remains unsupported rather than becoming fictitious
  // interior geometry.
  let signedDistance = surfaceDepth - voxelDepth;
  let truncation =
    max(settings.params.z, 1.0) * length(cell);
  if (abs(signedDistance) > truncation) { return; }

  let candidate = clamp(
    signedDistance,
    -truncation,
    truncation
  );

  // Confidence is strongest near the measured zero surface, while still
  // retaining lower-weight free-space/behind-surface TSDF samples.
  let surfaceConfidence = clamp(
    1.0 - abs(candidate) / max(truncation, 1e-8),
    0.0,
    1.0
  );
  let candidateConfidence = clamp(
    coverage * (0.25 + 0.75 * surfaceConfidence),
    0.0,
    1.0
  );
  let candidateWeight = max(
    1u,
    u32(round(candidateConfidence * 15.0)) + 1u
  );

  var fused = candidate;
  var fusedWeight = candidateWeight;
  if (settings.params.w >= 0.5) {
    let previousBits = atomicLoad(&xyzSplatField[index]);
    let previousWeight = xyzPackedWeight(previousBits);
    if (previousWeight > 0u) {
      let previous = xyzPackedDistance(previousBits);
      let effectivePreviousWeight = min(
        previousWeight,
        XYZ_MAX_FUSION_WEIGHT
      );
      let totalWeight =
        effectivePreviousWeight + candidateWeight;
      fused =
        (previous * f32(effectivePreviousWeight) +
         candidate * f32(candidateWeight)) /
        max(f32(totalWeight), 1.0);
      fusedWeight = min(
        totalWeight,
        XYZ_MAX_FUSION_WEIGHT
      );
    }
  }

  atomicStore(
    &xyzSplatField[index],
    xyzPackDistanceWeight(fused, fusedWeight)
  );

  let tile = min(q * 16u / (dim - 1u), vec3<u32>(15u));
  let tileIndex = tile.x + 16u * (tile.y + 16u * tile.z);
  atomicStore(&xyzSplatField[XYZ_COUNT + 1u + tileIndex], 1u);
}

@compute @workgroup_size(256)
fn xyzClearSurfaceMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = xyzLinearDispatchIndex(id);
  if (index < XYZ_COUNT) {
    atomicStore(&xyzSplatField[index], 0u);
  } else if (index < XYZ_COUNT + 1u + 4096u) {
    atomicStore(&xyzSplatField[index], 0u);
  }
}

@compute @workgroup_size(1)
fn xyzEnableMain() {
  atomicStore(&xyzSplatField[XYZ_COUNT], 1u);
}
