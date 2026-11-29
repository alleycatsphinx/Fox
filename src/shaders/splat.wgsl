struct Splat {
  centerOpacity: vec4<f32>,
  scalePad: vec4<f32>,
  color: vec4<f32>,
  rotation: vec4<f32>,
};

struct SplatUniforms {
  resolutionFovOpacity: vec4<f32>,
  cameraPosition: vec4<f32>,
  cameraRight: vec4<f32>,
  cameraUp: vec4<f32>,
  cameraForward: vec4<f32>,
  translation: vec4<f32>,
  rotation: vec4<f32>,
  modelScale: vec4<f32>,
  boundsMin: vec4<f32>,
  boundsMax: vec4<f32>,
  outputResolutionVoxel: vec4<f32>,
};

@group(0) @binding(0) var<uniform> splatUniforms: SplatUniforms;
@group(0) @binding(1) var<storage, read> splats: array<Splat>;
@group(0) @binding(2) var<storage, read_write> splatVoxels: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read> splatOrder: array<u32>;
@group(0) @binding(4) var<storage, read_write> splatOpticalDepth: array<atomic<u32>>;
@group(0) @binding(5) var fieldDepthTexture: texture_2d<f32>;

struct ProjectedSplat {
  centerDepthVisible: vec4<f32>,
  basis: vec4<f32>,
  colorOpacity: vec4<f32>,
  depthModel: vec4<f32>,
};

@group(0) @binding(6) var<storage, read_write> projectedWrite: array<ProjectedSplat>;
@group(0) @binding(7) var<storage, read> projectedRead: array<ProjectedSplat>;

struct ActiveCamera {
  positionClearance: vec4<f32>,
};

@group(0) @binding(8) var<uniform> activeCamera: ActiveCamera;
@group(0) @binding(9) var<storage, read> splatShPacked: array<u32>;

const SH_C0: f32 = 0.28209479177387814;
const SH_C1: f32 = 0.4886025119029199;
const SH_C2_0: f32 = 1.0925484305920792;
const SH_C2_1: f32 = -1.0925484305920792;
const SH_C2_2: f32 = 0.31539156525252005;
const SH_C2_3: f32 = -1.0925484305920792;
const SH_C2_4: f32 = 0.5462742152960396;
const SH_C3_0: f32 = -0.5900435899266435;
const SH_C3_1: f32 = 2.890611442640554;
const SH_C3_2: f32 = -0.4570457994644658;
const SH_C3_3: f32 = 0.3731763325901154;
const SH_C3_4: f32 = -0.4570457994644658;
const SH_C3_5: f32 = 1.445305721320277;
const SH_C3_6: f32 = -0.5900435899266435;
const SH_PACKED_U32_PER_SPLAT: u32 = 23u;

fn shScalar(
  splatIndex: u32,
  coefficientIndex: u32,
  channel: u32
) -> f32 {
  let localHalf = coefficientIndex * 3u + channel;
  let wordIndex =
    splatIndex * SH_PACKED_U32_PER_SPLAT + localHalf / 2u;
  let pair = unpack2x16float(splatShPacked[wordIndex]);
  return select(pair.x, pair.y, (localHalf & 1u) != 0u);
}

fn shVector(splatIndex: u32, coefficientIndex: u32) -> vec3<f32> {
  return vec3<f32>(
    shScalar(splatIndex, coefficientIndex, 0u),
    shScalar(splatIndex, coefficientIndex, 1u),
    shScalar(splatIndex, coefficientIndex, 2u)
  );
}

fn sphericalHarmonicColor(
  splatIndex: u32,
  dc: vec3<f32>,
  direction: vec3<f32>,
  degree: u32
) -> vec3<f32> {
  let x = direction.x;
  let y = direction.y;
  let z = direction.z;
  let xx = x * x;
  let yy = y * y;
  let zz = z * z;
  var result = vec3<f32>(0.5) + SH_C0 * dc;

  if (degree >= 1u) {
    result +=
      (-SH_C1 * y) * shVector(splatIndex, 0u) +
      ( SH_C1 * z) * shVector(splatIndex, 1u) +
      (-SH_C1 * x) * shVector(splatIndex, 2u);
  }

  if (degree >= 2u) {
    result +=
      (SH_C2_0 * x * y) * shVector(splatIndex, 3u) +
      (SH_C2_1 * y * z) * shVector(splatIndex, 4u) +
      (SH_C2_2 * (2.0 * zz - xx - yy)) * shVector(splatIndex, 5u) +
      (SH_C2_3 * x * z) * shVector(splatIndex, 6u) +
      (SH_C2_4 * (xx - yy)) * shVector(splatIndex, 7u);
  }

  if (degree >= 3u) {
    result +=
      (SH_C3_0 * y * (3.0 * xx - yy)) * shVector(splatIndex, 8u) +
      (SH_C3_1 * x * y * z) * shVector(splatIndex, 9u) +
      (SH_C3_2 * y * (4.0 * zz - xx - yy)) * shVector(splatIndex, 10u) +
      (SH_C3_3 * z * (2.0 * zz - 3.0 * xx - 3.0 * yy)) *
        shVector(splatIndex, 11u) +
      (SH_C3_4 * x * (4.0 * zz - xx - yy)) * shVector(splatIndex, 12u) +
      (SH_C3_5 * z * (xx - yy)) * shVector(splatIndex, 13u) +
      (SH_C3_6 * x * (xx - 3.0 * yy)) * shVector(splatIndex, 14u);
  }

  return max(result, vec3<f32>(0.0));
}

fn rotateEuler(p: vec3<f32>, r: vec3<f32>) -> vec3<f32> {
  let cx = cos(r.x); let sx = sin(r.x);
  let cy = cos(r.y); let sy = sin(r.y);
  let cz = cos(r.z); let sz = sin(r.z);
  let px = vec3<f32>(p.x, cx * p.y - sx * p.z, sx * p.y + cx * p.z);
  let py = vec3<f32>(cy * px.x + sy * px.z, px.y, -sy * px.x + cy * px.z);
  return vec3<f32>(cz * py.x - sz * py.y, sz * py.x + cz * py.y, py.z);
}

fn rotateQuaternion(p: vec3<f32>, q0: vec4<f32>) -> vec3<f32> {
  let q = normalize(q0);
  let t = 2.0 * cross(q.xyz, p);
  return p + q.w * t + cross(q.xyz, t);
}

fn rotateQuaternionInverse(p: vec3<f32>, q0: vec4<f32>) -> vec3<f32> {
  let q = normalize(q0);
  return rotateQuaternion(p, vec4<f32>(-q.xyz, q.w));
}

fn inverseRotateEuler(p: vec3<f32>, r: vec3<f32>) -> vec3<f32> {
  let cx = cos(r.x); let sx = sin(r.x);
  let cy = cos(r.y); let sy = sin(r.y);
  let cz = cos(r.z); let sz = sin(r.z);

  let pz = vec3<f32>(
    cz * p.x + sz * p.y,
    -sz * p.x + cz * p.y,
    p.z
  );
  let py = vec3<f32>(
    cy * pz.x - sy * pz.z,
    pz.y,
    sy * pz.x + cy * pz.z
  );
  return vec3<f32>(
    py.x,
    cx * py.y + sx * py.z,
    -sx * py.y + cx * py.z
  );
}

fn worldCenter(s: Splat) -> vec3<f32> {
  return rotateEuler(
    s.centerOpacity.xyz * splatUniforms.modelScale.xyz,
    splatUniforms.rotation.xyz
  ) + splatUniforms.translation.xyz;
}

fn worldAxis(s: Splat, axis: vec3<f32>) -> vec3<f32> {
  return rotateEuler(
    rotateQuaternion(axis, s.rotation) * splatUniforms.modelScale.xyz,
    splatUniforms.rotation.xyz
  );
}

fn worldToGaussianNormalized(s: Splat, world: vec3<f32>) -> vec3<f32> {
  let center = worldCenter(s);
  let modelLocal = inverseRotateEuler(
    world - center,
    splatUniforms.rotation.xyz
  ) / splatUniforms.modelScale.xyz;
  let gaussianLocal = rotateQuaternionInverse(modelLocal, s.rotation);
  return gaussianLocal / max(s.scalePad.xyz, vec3<f32>(1e-8));
}

fn worldVectorToGaussianNormalized(
  s: Splat,
  worldVector: vec3<f32>
) -> vec3<f32> {
  let modelLocal = inverseRotateEuler(
    worldVector,
    splatUniforms.rotation.xyz
  ) / splatUniforms.modelScale.xyz;
  let gaussianLocal = rotateQuaternionInverse(modelLocal, s.rotation);
  return gaussianLocal / max(s.scalePad.xyz, vec3<f32>(1e-8));
}

fn insideBounds(p: vec3<f32>) -> bool {
  return all(p >= splatUniforms.boundsMin.xyz) &&
         all(p <= splatUniforms.boundsMax.xyz);
}

fn overlapsBounds(center: vec3<f32>, radius: f32) -> bool {
  let r = vec3<f32>(radius);
  return all(center + r >= splatUniforms.boundsMin.xyz) &&
         all(center - r <= splatUniforms.boundsMax.xyz);
}

fn orderedFloatEncode(value: f32) -> u32 {
  let bits = bitcast<u32>(value);
  return select(~bits, bits ^ 0x80000000u, value >= 0.0);
}

struct VertexOut {
  @builtin(position) position: vec4<f32>,
  @location(0) local: vec2<f32>,
  @location(1) colorOpacity: vec4<f32>,
  @location(2) viewDepth: f32,
  @location(3) depthCoefficients: vec2<f32>,
  @location(4) @interpolate(flat) splatIndex: u32,
};

fn hiddenProjected() -> ProjectedSplat {
  return ProjectedSplat(
    vec4<f32>(0.0, 0.0, -1.0, 0.0),
    vec4<f32>(0.0),
    vec4<f32>(0.0),
    vec4<f32>(0.0)
  );
}

@compute @workgroup_size(64)
fn projectMain(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= arrayLength(&splatOrder)) { return; }

  let splatIndex = splatOrder[id.x];
  let s = splats[splatIndex];
  let center = worldCenter(s);
  let scale = max(s.scalePad.xyz, vec3<f32>(1e-6));
  let axW = worldAxis(s, vec3<f32>(scale.x, 0.0, 0.0));
  let ayW = worldAxis(s, vec3<f32>(0.0, scale.y, 0.0));
  let azW = worldAxis(s, vec3<f32>(0.0, 0.0, scale.z));

  // Render crop is intentionally stricter than voxel support culling.
  // Background capture shells often have Gaussian tails that overlap Fox's
  // encoding volume even though their centers are outside it. When enabled,
  // reject those splats by transformed center before projection.
  if (
    splatUniforms.modelScale.w > 0.5 &&
    !insideBounds(center)
  ) {
    projectedWrite[id.x] = hiddenProjected();
    return;
  }

  let rel = center - activeCamera.positionClearance.xyz;
  let viewCenter = vec3<f32>(
    dot(rel, splatUniforms.cameraRight.xyz),
    dot(rel, splatUniforms.cameraUp.xyz),
    dot(rel, splatUniforms.cameraForward.xyz)
  );
  if (viewCenter.z <= 1e-5) {
    projectedWrite[id.x] = hiddenProjected();
    return;
  }

  let focalY = 0.5 * splatUniforms.resolutionFovOpacity.y /
    max(tan(splatUniforms.resolutionFovOpacity.z * 0.5), 1e-6);
  let focalX = focalY;
  let invZ = 1.0 / viewCenter.z;
  let invZ2 = invZ * invZ;

  let j0 = vec3<f32>(
    focalX * invZ,
    0.0,
    -focalX * viewCenter.x * invZ2
  );
  let j1 = vec3<f32>(
    0.0,
    -focalY * invZ,
    focalY * viewCenter.y * invZ2
  );

  let axisCamX = vec3<f32>(
    dot(axW, splatUniforms.cameraRight.xyz),
    dot(axW, splatUniforms.cameraUp.xyz),
    dot(axW, splatUniforms.cameraForward.xyz)
  );
  let axisCamY = vec3<f32>(
    dot(ayW, splatUniforms.cameraRight.xyz),
    dot(ayW, splatUniforms.cameraUp.xyz),
    dot(ayW, splatUniforms.cameraForward.xyz)
  );
  let axisCamZ = vec3<f32>(
    dot(azW, splatUniforms.cameraRight.xyz),
    dot(azW, splatUniforms.cameraUp.xyz),
    dot(azW, splatUniforms.cameraForward.xyz)
  );

  let px = vec3<f32>(
    dot(j0, axisCamX),
    dot(j0, axisCamY),
    dot(j0, axisCamZ)
  );
  let py = vec3<f32>(
    dot(j1, axisCamX),
    dot(j1, axisCamY),
    dot(j1, axisCamZ)
  );

  let a = dot(px, px) + 0.25;
  let b = dot(px, py);
  let c = dot(py, py) + 0.25;
  let trace = a + c;
  let disc = sqrt(max((a - c) * (a - c) + 4.0 * b * b, 0.0));
  let l0 = max(0.5 * (trace + disc), 0.25);
  let l1 = max(0.5 * (trace - disc), 0.25);

  var e0 = normalize(vec2<f32>(b, l0 - a));
  if (abs(b) + abs(l0 - a) < 1e-5) {
    e0 = vec2<f32>(1.0, 0.0);
  }
  let e1 = vec2<f32>(-e0.y, e0.x);

  let basis0 = e0 * sqrt(l0);
  let basis1 = e1 * sqrt(l1);

  // First-order conditional mean of Gaussian view depth given projected
  // screen position. This uses the same linearized covariance as the ellipse,
  // so field/splat occlusion varies across the billboard instead of treating
  // the entire Gaussian as a flat plane at its center depth.
  let depthAxis = vec3<f32>(
    axisCamX.z,
    axisCamY.z,
    axisCamZ.z
  );
  let covDepthScreen = vec2<f32>(
    dot(depthAxis, px),
    dot(depthAxis, py)
  );
  let determinant = max(a * c - b * b, 1e-8);
  let screenDepthGradient = vec2<f32>(
    (covDepthScreen.x * c - covDepthScreen.y * b) / determinant,
    (-covDepthScreen.x * b + covDepthScreen.y * a) / determinant
  );
  let depthCoefficients = vec2<f32>(
    dot(screenDepthGradient, basis0),
    dot(screenDepthGradient, basis1)
  );

  let sourcePeakAlpha = clamp(
    s.centerOpacity.w * splatUniforms.resolutionFovOpacity.w,
    0.0,
    1.0
  );
  let nearFadeDistance = max(splatUniforms.outputResolutionVoxel.z, 0.0);
  let nearFade = select(
    1.0,
    smoothstep(0.0, nearFadeDistance, viewCenter.z),
    nearFadeDistance > 1e-6
  );
  let peakAlpha = sourcePeakAlpha * nearFade;
  if (peakAlpha < 1.0 / 255.0) {
    projectedWrite[id.x] = hiddenProjected();
    return;
  }
  let supportRadius = clamp(
    sqrt(max(2.0 * log(max(sourcePeakAlpha * 255.0, 1.000001)), 0.0)),
    0.25,
    3.0
  );
  let centerPixel = vec2<f32>(
    splatUniforms.resolutionFovOpacity.x * 0.5 +
      focalX * viewCenter.x * invZ,
    splatUniforms.resolutionFovOpacity.y * 0.5 -
      focalY * viewCenter.y * invZ
  );

  // Cheap screen rejection after the exact covariance projection.
  let extent = supportRadius * vec2<f32>(
    abs(basis0.x) + abs(basis1.x),
    abs(basis0.y) + abs(basis1.y)
  );
  let resolution = splatUniforms.resolutionFovOpacity.xy;
  if (
    centerPixel.x + extent.x < 0.0 ||
    centerPixel.y + extent.y < 0.0 ||
    centerPixel.x - extent.x >= resolution.x ||
    centerPixel.y - extent.y >= resolution.y
  ) {
    projectedWrite[id.x] = hiddenProjected();
    return;
  }

  let viewVectorSource =
    inverseRotateEuler(
      center - activeCamera.positionClearance.xyz,
      splatUniforms.rotation.xyz
    ) / splatUniforms.modelScale.xyz;
  let viewDirectionSource =
    viewVectorSource / max(length(viewVectorSource), 1e-8);
  let shDegree = u32(clamp(round(splatUniforms.cameraRight.w), 0.0, 3.0));
  let projectedColor = select(
    s.color.rgb,
    sphericalHarmonicColor(
      splatIndex,
      s.color.rgb,
      viewDirectionSource,
      shDegree
    ),
    s.color.w > 0.5
  );

  projectedWrite[id.x] = ProjectedSplat(
    vec4<f32>(centerPixel, viewCenter.z, supportRadius),
    vec4<f32>(basis0, basis1),
    vec4<f32>(projectedColor, peakAlpha),
    vec4<f32>(depthCoefficients, bitcast<f32>(splatIndex), 0.0)
  );
}

@vertex
fn vertexMain(
  @builtin(vertex_index) vertexIndex: u32,
  @builtin(instance_index) instanceIndex: u32
) -> VertexOut {
  var out: VertexOut;
  let projected = projectedRead[instanceIndex];

  if (projected.centerDepthVisible.w <= 0.0) {
    out.position = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    out.local = vec2<f32>(0.0);
    out.colorOpacity = vec4<f32>(0.0);
    out.viewDepth = -1.0;
    out.depthCoefficients = vec2<f32>(0.0);
    out.splatIndex = 0u;
    return out;
  }

  var corners = array<vec2<f32>, 4>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(1.0, -1.0),
    vec2<f32>(-1.0, 1.0),
    vec2<f32>(1.0, 1.0)
  );
  let local = corners[vertexIndex] * projected.centerDepthVisible.w;
  let basis0 = projected.basis.xy;
  let basis1 = projected.basis.zw;
  let pixel =
    projected.centerDepthVisible.xy +
    basis0 * local.x +
    basis1 * local.y;

  let resolution = max(
    splatUniforms.resolutionFovOpacity.xy,
    vec2<f32>(1.0)
  );
  let ndc = vec2<f32>(
    pixel.x / resolution.x * 2.0 - 1.0,
    1.0 - pixel.y / resolution.y * 2.0
  );

  out.position = vec4<f32>(ndc, 0.0, 1.0);
  out.local = local;
  out.colorOpacity = projected.colorOpacity;
  out.viewDepth = projected.centerDepthVisible.z;
  out.depthCoefficients = projected.depthModel.xy;
  out.splatIndex = bitcast<u32>(projected.depthModel.z);
  return out;
}

fn fragmentWorldPosition(
  pixel: vec2<f32>,
  viewDepth: f32
) -> vec3<f32> {
  let resolution = max(
    splatUniforms.resolutionFovOpacity.xy,
    vec2<f32>(1.0)
  );
  let focalY =
    0.5 * resolution.y /
    max(tan(splatUniforms.resolutionFovOpacity.z * 0.5), 1e-6);
  let focalX = focalY;
  let viewX =
    (pixel.x - resolution.x * 0.5) *
    viewDepth / max(focalX, 1e-6);
  let viewY =
    (resolution.y * 0.5 - pixel.y) *
    viewDepth / max(focalY, 1e-6);

  return
    activeCamera.positionClearance.xyz +
    splatUniforms.cameraRight.xyz * viewX +
    splatUniforms.cameraUp.xyz * viewY +
    splatUniforms.cameraForward.xyz * viewDepth;
}

fn exactGaussianSurfaceDepth(in: VertexOut) -> f32 {
  let s = splats[in.splatIndex];
  let threshold = max(splatUniforms.boundsMax.w, 1.0 / 255.0);
  let peakAlpha = max(in.colorOpacity.a, 1e-8);
  if (peakAlpha < threshold) {
    return -1.0;
  }

  // Treat the capture threshold as a 3D Gaussian iso-density surface:
  // peak * exp(-0.5 * ||q||^2) = threshold.
  let isoRadiusSquared = max(
    -2.0 * log(max(threshold / peakAlpha, 1e-8)),
    0.0
  );

  let resolution = max(
    splatUniforms.resolutionFovOpacity.xy,
    vec2<f32>(1.0)
  );
  let focalY =
    0.5 * resolution.y /
    max(tan(splatUniforms.resolutionFovOpacity.z * 0.5), 1e-6);
  let focalX = focalY;
  let viewPerDepth = vec2<f32>(
    (in.position.x - resolution.x * 0.5) / max(focalX, 1e-6),
    (resolution.y * 0.5 - in.position.y) / max(focalY, 1e-6)
  );
  let worldPerDepth =
    splatUniforms.cameraRight.xyz * viewPerDepth.x +
    splatUniforms.cameraUp.xyz * viewPerDepth.y +
    splatUniforms.cameraForward.xyz;

  let q0 = worldToGaussianNormalized(
    s,
    activeCamera.positionClearance.xyz
  );
  let qd = worldVectorToGaussianNormalized(s, worldPerDepth);
  let qa = dot(qd, qd);
  let qb = 2.0 * dot(q0, qd);
  let qc = dot(q0, q0) - isoRadiusSquared;
  if (qa <= 1e-12) {
    return -1.0;
  }

  let discriminant = qb * qb - 4.0 * qa * qc;
  if (discriminant < 0.0) {
    return -1.0;
  }

  let root = sqrt(max(discriminant, 0.0));
  let inverseTwoA = 0.5 / qa;
  let nearDepth = (-qb - root) * inverseTwoA;
  let farDepth = (-qb + root) * inverseTwoA;
  let minimumDepth = 1e-5;
  if (nearDepth > minimumDepth) {
    return nearDepth;
  }
  if (farDepth > minimumDepth) {
    return farDepth;
  }
  return -1.0;
}

fn worldPositionDiagnosticColor(world: vec3<f32>) -> vec3<f32> {
  return clamp(
    world + vec3<f32>(0.5),
    vec3<f32>(0.0),
    vec3<f32>(1.0)
  );
}

fn visibleSplatColor(in: VertexOut) -> vec4<f32> {
  let fragmentViewDepth =
    in.viewDepth + dot(in.depthCoefficients, in.local);
  if (fragmentViewDepth <= 0.0) { discard; }

  let occlusionViewDepth = max(
    fragmentViewDepth - max(splatUniforms.rotation.w, 0.0),
    1e-5
  );

  if (splatUniforms.translation.w > 0.5) {
    let splatSize = max(
      splatUniforms.resolutionFovOpacity.xy,
      vec2<f32>(1.0)
    );
    let uv = clamp(
      in.position.xy / splatSize,
      vec2<f32>(0.0),
      vec2<f32>(0.999999)
    );
    let depthDims = textureDimensions(fieldDepthTexture);
    let depthCoord = clamp(
      vec2<i32>(uv * vec2<f32>(depthDims)),
      vec2<i32>(0),
      vec2<i32>(depthDims) - vec2<i32>(1)
    );
    let fieldViewDepth = textureLoad(fieldDepthTexture, depthCoord, 0).x;
    let depthTolerance = max(occlusionViewDepth * 0.0015, 2e-4);
    if (occlusionViewDepth > fieldViewDepth + depthTolerance) { discard; }
  }

  let r2 = dot(in.local, in.local);
  if (r2 > 9.0) { discard; }
  let alpha = in.colorOpacity.a * exp(-0.5 * r2);
  if (alpha < 1.0 / 255.0) { discard; }

  var world = vec3<f32>(0.0);
  if (splatUniforms.cameraPosition.w > 0.5) {
    world = fragmentWorldPosition(in.position.xy, fragmentViewDepth);
  }
  let color = select(
    in.colorOpacity.rgb,
    worldPositionDiagnosticColor(world),
    splatUniforms.cameraPosition.w > 0.5
  );
  return vec4<f32>(color, alpha);
}

// Hidden TSDF capture deliberately does not call visibleSplatColor(): that
// function references fieldDepthTexture for scene occlusion, which would make
// binding 5 part of this entry point's WebGPU layout even though capture must
// be independent of visible scene rendering.
fn compositedSplatPosition(in: VertexOut) -> vec4<f32> {
  let fragmentViewDepth =
    in.viewDepth + dot(in.depthCoefficients, in.local);
  if (fragmentViewDepth <= 0.0) { discard; }

  let r2 = dot(in.local, in.local);
  if (r2 > 9.0) { discard; }
  let alpha = in.colorOpacity.a * exp(-0.5 * r2);
  if (alpha < 1.0 / 255.0) { discard; }

  let world = fragmentWorldPosition(in.position.xy, fragmentViewDepth);
  // Source-over compositing of this premultiplied world position in the same
  // sorted draw order as visible splats yields the blended perceived surface.
  return vec4<f32>(world * alpha, alpha);
}

@fragment
fn fragmentMain(in: VertexOut) -> @location(0) vec4<f32> {
  if (
    splatUniforms.boundsMin.w > 0.5 &&
    in.position.x >= splatUniforms.resolutionFovOpacity.x * 0.5
  ) {
    discard;
  }
  return visibleSplatColor(in);
}

@fragment
fn xyzFragmentMain(in: VertexOut) -> @location(0) vec4<f32> {
  return compositedSplatPosition(in);
}

fn visibleCompositedSplatPosition(in: VertexOut) -> vec4<f32> {
  let fragmentViewDepth =
    in.viewDepth + dot(in.depthCoefficients, in.local);
  if (fragmentViewDepth <= 0.0) { discard; }

  if (splatUniforms.translation.w > 0.5) {
    let splatSize = max(
      splatUniforms.resolutionFovOpacity.xy,
      vec2<f32>(1.0)
    );
    let uv = clamp(
      in.position.xy / splatSize,
      vec2<f32>(0.0),
      vec2<f32>(0.999999)
    );
    let depthDims = textureDimensions(fieldDepthTexture);
    let depthCoord = clamp(
      vec2<i32>(uv * vec2<f32>(depthDims)),
      vec2<i32>(0),
      vec2<i32>(depthDims) - vec2<i32>(1)
    );
    let fieldViewDepth = textureLoad(fieldDepthTexture, depthCoord, 0).x;
    let depthTolerance = max(fragmentViewDepth * 0.0015, 2e-4);
    if (fragmentViewDepth > fieldViewDepth + depthTolerance) { discard; }
  }

  let r2 = dot(in.local, in.local);
  if (r2 > 9.0) { discard; }
  let alpha = in.colorOpacity.a * exp(-0.5 * r2);
  if (alpha < 1.0 / 255.0) { discard; }

  let world = fragmentWorldPosition(in.position.xy, fragmentViewDepth);
  return vec4<f32>(world * alpha, alpha);
}

@fragment
fn particleSurfaceFragmentMain(in: VertexOut) -> @location(0) vec4<f32> {
  return visibleCompositedSplatPosition(in);
}

const VOXEL_DIM: u32 = 128u;
const VOXEL_COUNT: u32 = VOXEL_DIM * VOXEL_DIM * VOXEL_DIM;
fn voxelLinear(id: vec3<u32>) -> u32 { return id.x + id.y * 256u * 256u; }
fn supportIndex(q: vec3<u32>) -> u32 {
  let tile = min(q * 16u / (VOXEL_DIM - 1u), vec3<u32>(15u));
  return VOXEL_COUNT + 1u + tile.x + tile.y * 16u + tile.z * 256u;
}
fn voxelSupported(q: vec3<u32>) -> bool { return atomicLoad(&splatVoxels[supportIndex(q)]) != 0u; }
const OPTICAL_FIXED_SCALE: f32 = 4096.0;

fn voxelIndex(coord: vec3<u32>) -> u32 {
  return coord.x +
    coord.y * VOXEL_DIM +
    coord.z * VOXEL_DIM * VOXEL_DIM;
}

fn opticalOccupancy(coord: vec3<u32>) -> f32 {
  let fixed = atomicLoad(&splatOpticalDepth[voxelIndex(coord)]);
  let opticalDepth = f32(fixed) / OPTICAL_FIXED_SCALE;
  return 1.0 - exp(-opticalDepth);
}

@compute @workgroup_size(256)
fn voxelClearMain(@builtin(global_invocation_id) gid: vec3<u32>) {
  let id = vec3<u32>(voxelLinear(gid), 0u, 0u);
  if (id.x < 3u) { atomicStore(&splatOpticalDepth[VOXEL_COUNT + id.x], select(1u, 0u, id.x == 0u)); }
  if (id.x < 4096u) { atomicStore(&splatVoxels[VOXEL_COUNT + 1u + id.x], 0u); }
  if (id.x >= VOXEL_COUNT) { return; }
  atomicStore(&splatVoxels[id.x], orderedFloatEncode(1e6));
  atomicStore(&splatOpticalDepth[id.x], 0u);
}

@compute @workgroup_size(64)
fn voxelizeMain(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_index) lane: u32) {
  let splatIndex = group.x + group.y * 65535u;
  if (splatIndex >= arrayLength(&splats)) { return; }
  let s = splats[splatIndex];
  let sourceAlpha = clamp(s.centerOpacity.w, 0.0, 1.0);
  if (sourceAlpha <= 1e-5) { return; }

  // Do not reject a Gaussian merely because its individual peak opacity is
  // below the final iso threshold: many faint Gaussians may overlap and cross
  // that threshold collectively. Instead choose a support radius from a small
  // per-splat contribution cutoff.
  let contributionCutoff = 0.0015;
  let supportRadius = clamp(
    sqrt(max(
      2.0 * log(max(sourceAlpha / contributionCutoff, 1.000001)),
      0.0
    )),
    1.0,
    3.75
  );

  let center = worldCenter(s);
  let scale = max(s.scalePad.xyz, vec3<f32>(1e-8));
  let axW = worldAxis(s, vec3<f32>(scale.x, 0.0, 0.0));
  let ayW = worldAxis(s, vec3<f32>(0.0, scale.y, 0.0));
  let azW = worldAxis(s, vec3<f32>(0.0, 0.0, scale.z));

  // Exact transformed covariance diagonal gives the world-space AABB extent
  // even under nonuniform model scale (where the transformed axes are no
  // longer orthogonal).
  let sigmaExtent = vec3<f32>(
    sqrt(axW.x * axW.x + ayW.x * ayW.x + azW.x * azW.x),
    sqrt(axW.y * axW.y + ayW.y * ayW.y + azW.y * azW.y),
    sqrt(axW.z * axW.z + ayW.z * ayW.z + azW.z * azW.z)
  );
  let halfExtent = sigmaExtent * supportRadius;
  if (
    any(center + halfExtent < splatUniforms.boundsMin.xyz) ||
    any(center - halfExtent > splatUniforms.boundsMax.xyz)
  ) {
    return;
  }

  let volumeSize = max(
    splatUniforms.boundsMax.xyz - splatUniforms.boundsMin.xyz,
    vec3<f32>(1e-8)
  );
  let gridScale = vec3<f32>(f32(VOXEL_DIM - 1u)) / volumeSize;
  let minF = clamp(
    floor((center - halfExtent - splatUniforms.boundsMin.xyz) * gridScale),
    vec3<f32>(0.0),
    vec3<f32>(f32(VOXEL_DIM - 1u))
  );
  let maxF = clamp(
    ceil((center + halfExtent - splatUniforms.boundsMin.xyz) * gridScale),
    vec3<f32>(0.0),
    vec3<f32>(f32(VOXEL_DIM - 1u))
  );
  // Region support includes the entire truncated Gaussian and the distance band.
  let padding = volumeSize / f32(VOXEL_DIM - 1u) * 9.0;
  let tileMin = vec3<u32>(clamp(floor((center - halfExtent - padding - splatUniforms.boundsMin.xyz) / volumeSize * 16.0), vec3<f32>(0), vec3<f32>(15)));
  let tileMax = vec3<u32>(clamp(floor((center + halfExtent + padding - splatUniforms.boundsMin.xyz) / volumeSize * 16.0), vec3<f32>(0), vec3<f32>(15)));
  let tiles = tileMax - tileMin + vec3<u32>(1u);
  for (var i = lane; i < tiles.x * tiles.y * tiles.z; i += 64u) {
    let tile = tileMin + vec3<u32>(i % tiles.x, (i / tiles.x) % tiles.y, i / (tiles.x * tiles.y));
    let tileId = tile.x + tile.y * 16u + tile.z * 256u;
    let previous = atomicExchange(&splatVoxels[VOXEL_COUNT + 1u + tileId], 1u);
    if (previous == 0u) {
      let slot = atomicAdd(&splatOpticalDepth[VOXEL_COUNT], 1u);
      atomicStore(&splatOpticalDepth[VOXEL_COUNT + 3u + slot], tileId);
    }
  }
  let qMin = vec3<i32>(minF);
  let qMax = vec3<i32>(maxF);

  let determinant = dot(axW, cross(ayW, azW));
  let inverseX = cross(ayW, azW) / determinant;
  let inverseY = cross(azW, axW) / determinant;
  let inverseZ = cross(axW, ayW) / determinant;
  let shape = vec3<u32>(qMax - qMin + vec3<i32>(1));
  for (var linear = lane; linear < shape.x * shape.y * shape.z; linear += 64u) {
        let q = qMin + vec3<i32>(i32(linear % shape.x), i32((linear / shape.x) % shape.y), i32(linear / (shape.x * shape.y)));
        let world = splatUniforms.boundsMin.xyz +
          vec3<f32>(q) / f32(VOXEL_DIM - 1u) * volumeSize;

        let delta = world - center;
        var normalized = vec3<f32>(dot(inverseX, delta), dot(inverseY, delta), dot(inverseZ, delta));
        if (abs(determinant) < 1e-30) { normalized = worldToGaussianNormalized(s, world); }
        let normalizedRadius = length(normalized);
        if (normalizedRadius > supportRadius) { continue; }

        let contribution = clamp(
          sourceAlpha * exp(-0.5 * normalizedRadius * normalizedRadius),
          0.0,
          0.999
        );
        if (contribution < 1e-5) { continue; }

        // Optical depth adds linearly for overlapping translucent Gaussians:
        // alpha_union = 1 - exp(-sum(-log(1-alpha_i))).
        let opticalDepth = -log(max(1.0 - contribution, 1e-6));
        let fixed = u32(min(
          opticalDepth * OPTICAL_FIXED_SCALE + 0.5,
          1048575.0
        ));
        if (fixed == 0u) { continue; }

        let index = voxelIndex(vec3<u32>(q));
        var old = atomicLoad(&splatOpticalDepth[index]);
        loop {
          let next = min(old, 0xffffffffu - fixed) + fixed;
          let result = atomicCompareExchangeWeak(&splatOpticalDepth[index], old, next);
          if (result.exchanged) { break; }
          old = result.old_value;
        }
  }
}


// The iso-surface is computed in optical-depth space, avoiding occupancy
// saturation. Edge roots provide subvoxel seeds; re-distancing restores a
// useful narrow band instead of extending F/|grad F| into flat regions.
fn opticalField(q: vec3<u32>) -> f32 {
  let iso = -log(1.0 - clamp(splatUniforms.outputResolutionVoxel.w, 0.01, 0.95));
  return iso - f32(atomicLoad(&splatOpticalDepth[voxelIndex(q)])) / OPTICAL_FIXED_SCALE;
}
fn voxelCoord(index: u32) -> vec3<u32> {
  return vec3<u32>(index % VOXEL_DIM, (index / VOXEL_DIM) % VOXEL_DIM, index / (VOXEL_DIM * VOXEL_DIM));
}
fn boundedVoxel(q: vec3<i32>) -> vec3<u32> {
  return vec3<u32>(clamp(q, vec3<i32>(0), vec3<i32>(i32(VOXEL_DIM) - 1)));
}
fn sourceCell() -> vec3<f32> {
  return max(splatUniforms.boundsMax.xyz - splatUniforms.boundsMin.xyz, vec3<f32>(1e-8)) / f32(VOXEL_DIM - 1u);
}
fn finalizeDistance(index: u32) {
  let id = vec3<u32>(index, 0u, 0u);
  if (id.x >= VOXEL_COUNT) { return; }
  let q = vec3<i32>(voxelCoord(id.x));
  if (!voxelSupported(vec3<u32>(q))) { return; }
  let center = opticalField(vec3<u32>(q));
  let cell = sourceCell();
  var inverseSquared = 0.0;
  for (var axis = 0u; axis < 3u; axis++) {
    var offset = vec3<i32>(0);
    offset[axis] = 1;
    let lo = opticalField(boundedVoxel(q - offset));
    let hi = opticalField(boundedVoxel(q + offset));
    var crossing = 1e6;
    if ((lo < 0.0) != (center < 0.0)) {
      crossing = min(crossing, cell[axis] * abs(center / (center - lo)));
    }
    if ((hi < 0.0) != (center < 0.0)) {
      crossing = min(crossing, cell[axis] * abs(center / (center - hi)));
    }
    if (crossing < 1e5) { inverseSquared += 1.0 / max(crossing * crossing, 1e-20); }
  }
  let band = 8.0 * max(max(cell.x, cell.y), cell.z);
  var magnitude = band;
  if (inverseSquared > 0.0) { magnitude = min(band, inverseSqrt(inverseSquared)); }
  if (center == 0.0) { magnitude = 0.0; }
  let distance = select(magnitude, -magnitude, center < 0.0);
  atomicStore(&splatVoxels[id.x], orderedFloatEncode(distance));
}
fn decodeDistance(bits: u32) -> f32 {
  return bitcast<f32>(select(~bits, bits ^ 0x80000000u, (bits & 0x80000000u) != 0u));
}
fn redistanceRead(q: vec3<i32>, fromA: bool) -> f32 {
  let coord = boundedVoxel(q);
  if (!voxelSupported(coord)) { let h = sourceCell(); return 8.0 * max(max(h.x, h.y), h.z); }
  let index = voxelIndex(coord);
  if (fromA) { return decodeDistance(atomicLoad(&splatVoxels[index])); }
  return decodeDistance(atomicLoad(&splatOpticalDepth[index]));
}
fn redistance(index: u32, fromA: bool) {
  if (index >= VOXEL_COUNT) { return; }
  let q = vec3<i32>(voxelCoord(index));
  if (!voxelSupported(vec3<u32>(q))) { return; }
  let center = redistanceRead(q, fromA);
  let cell = sourceCell();
  var values: array<f32, 3>;
  var widths: array<f32, 3>;
  for (var axis = 0u; axis < 3u; axis++) {
    var offset = vec3<i32>(0); offset[axis] = 1;
    let lo = redistanceRead(q - offset, fromA);
    let hi = redistanceRead(q + offset, fromA);
    // Never propagate across the signed boundary; seeds exist on both sides.
    values[axis] = min(select(1e6, abs(lo), (lo < 0.0) == (center < 0.0)), select(1e6, abs(hi), (hi < 0.0) == (center < 0.0)));
    widths[axis] = cell[axis];
  }
  for (var i = 0u; i < 2u; i++) {
    for (var j = i + 1u; j < 3u; j++) {
      if (values[j] < values[i]) {
        let v = values[i]; values[i] = values[j]; values[j] = v;
        let h = widths[i]; widths[i] = widths[j]; widths[j] = h;
      }
    }
  }
  var a = 0.0; var b = 0.0; var c = -1.0;
  var candidate = 1e6;
  for (var axis = 0u; axis < 3u; axis++) {
    let invH2 = 1.0 / (widths[axis] * widths[axis]);
    a += invH2; b += values[axis] * invH2; c += values[axis] * values[axis] * invH2;
    candidate = (b + sqrt(max(b*b - a*c, 0.0))) / a;
    if (axis == 2u) { break; }
    if (candidate <= values[axis + 1u]) { break; }
  }
  let distance = select(1.0, -1.0, center < 0.0) * min(abs(center), candidate);
  if (fromA) { atomicStore(&splatOpticalDepth[index], orderedFloatEncode(distance)); }
  else { atomicStore(&splatVoxels[index], orderedFloatEncode(distance)); }
}
// Compact support-tile worklist. Source sample positions use N-1 intervals;
// assign disjoint integer ranges to tiles, including the last endpoint.
fn tileRange(slot: u32) -> vec3<u32> {
  let tile = atomicLoad(&splatOpticalDepth[VOXEL_COUNT + 3u + slot]);
  return vec3<u32>(tile % 16u, (tile / 16u) % 16u, tile / 256u);
}
fn runTile(slot: u32, lane: u32, mode: u32) {
  let tile = tileRange(slot);
  let lo = (tile * (VOXEL_DIM - 1u) + 15u) / 16u;
  let hi = min(((tile + vec3<u32>(1u)) * (VOXEL_DIM - 1u) + 15u) / 16u, vec3<u32>(VOXEL_DIM - 1u)) + select(vec3<u32>(0u), vec3<u32>(1u), tile == vec3<u32>(15u));
  let shape = hi - lo;
  for (var i = lane; i < shape.x * shape.y * shape.z; i += 256u) {
    let q = lo + vec3<u32>(i % shape.x, (i / shape.x) % shape.y, i / (shape.x * shape.y));
    let index = voxelIndex(q);
    if (mode == 0u) { finalizeDistance(index); }
    else { redistance(index, mode == 1u); }
  }
}
@compute @workgroup_size(256)
fn voxelFinalizeMain(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_index) lane: u32) { runTile(group.x, lane, 0u); }
@compute @workgroup_size(256)
fn voxelRedistanceAB(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_index) lane: u32) { runTile(group.x, lane, 1u); }
@compute @workgroup_size(256)
fn voxelRedistanceBA(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_index) lane: u32) { runTile(group.x, lane, 2u); }
