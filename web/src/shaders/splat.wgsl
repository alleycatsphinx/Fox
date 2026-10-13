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

  projectedWrite[id.x] = ProjectedSplat(
    vec4<f32>(centerPixel, viewCenter.z, supportRadius),
    vec4<f32>(basis0, basis1),
    vec4<f32>(s.color.rgb, peakAlpha),
    vec4<f32>(depthCoefficients, 0.0, 0.0)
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
  return out;
}

@fragment
fn fragmentMain(in: VertexOut) -> @location(0) vec4<f32> {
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
  return vec4<f32>(in.colorOpacity.rgb, alpha);
}

const VOXEL_DIM: u32 = 128u;
const VOXEL_COUNT: u32 = VOXEL_DIM * VOXEL_DIM * VOXEL_DIM;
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
fn voxelClearMain(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= VOXEL_COUNT) { return; }
  atomicStore(&splatVoxels[id.x], orderedFloatEncode(1e6));
  atomicStore(&splatOpticalDepth[id.x], 0u);
}

@compute @workgroup_size(64)
fn voxelizeMain(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= arrayLength(&splats)) { return; }

  let s = splats[id.x];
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
  let qMin = vec3<i32>(minF);
  let qMax = vec3<i32>(maxF);

  for (var z = qMin.z; z <= qMax.z; z = z + 1) {
    for (var y = qMin.y; y <= qMax.y; y = y + 1) {
      for (var x = qMin.x; x <= qMax.x; x = x + 1) {
        let q = vec3<i32>(x, y, z);
        let world = splatUniforms.boundsMin.xyz +
          vec3<f32>(q) / f32(VOXEL_DIM - 1u) * volumeSize;

        let normalized = worldToGaussianNormalized(s, world);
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
        atomicAdd(&splatOpticalDepth[index], fixed);
      }
    }
  }
}


@compute @workgroup_size(256)
fn voxelFinalizeMain(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= VOXEL_COUNT) { return; }

  let plane = VOXEL_DIM * VOXEL_DIM;
  let z = id.x / plane;
  let rem = id.x - z * plane;
  let y = rem / VOXEL_DIM;
  let x = rem - y * VOXEL_DIM;
  let q = vec3<u32>(x, y, z);

  let xm = vec3<u32>(u32(max(i32(x) - 1, 0)), y, z);
  let xp = vec3<u32>(min(x + 1u, VOXEL_DIM - 1u), y, z);
  let ym = vec3<u32>(x, u32(max(i32(y) - 1, 0)), z);
  let yp = vec3<u32>(x, min(y + 1u, VOXEL_DIM - 1u), z);
  let zm = vec3<u32>(x, y, u32(max(i32(z) - 1, 0)));
  let zp = vec3<u32>(x, y, min(z + 1u, VOXEL_DIM - 1u));

  let center = opticalOccupancy(q);
  let oxm = opticalOccupancy(xm);
  let oxp = opticalOccupancy(xp);
  let oym = opticalOccupancy(ym);
  let oyp = opticalOccupancy(yp);
  let ozm = opticalOccupancy(zm);
  let ozp = opticalOccupancy(zp);

  if (
    center <= 1e-8 &&
    max(max(max(oxm, oxp), max(oym, oyp)), max(ozm, ozp)) <= 1e-8
  ) {
    atomicStore(&splatVoxels[id.x], orderedFloatEncode(1e6));
    return;
  }

  let volumeSize = max(
    splatUniforms.boundsMax.xyz - splatUniforms.boundsMin.xyz,
    vec3<f32>(1e-8)
  );
  let cell = volumeSize / f32(VOXEL_DIM - 1u);

  let dxCount = max(f32(i32(xp.x) - i32(xm.x)), 1.0);
  let dyCount = max(f32(i32(yp.y) - i32(ym.y)), 1.0);
  let dzCount = max(f32(i32(zp.z) - i32(zm.z)), 1.0);
  let gradient = vec3<f32>(
    (oxp - oxm) / (dxCount * cell.x),
    (oyp - oym) / (dyCount * cell.y),
    (ozp - ozm) / (dzCount * cell.z)
  );

  let isoAlpha = clamp(splatUniforms.outputResolutionVoxel.w, 0.01, 0.95);
  let implicit = isoAlpha - center;
  let maxCell = max(max(cell.x, cell.y), cell.z);

  // First-order signed-distance reconstruction F/|grad F| near the density
  // contour. Deep flat regions use a conservative fallback slope and clamp so
  // the field stays numerically useful for Fox's hierarchical sampling.
  let fallbackSlope = max(isoAlpha / max(4.0 * maxCell, 1e-8), 1e-6);
  let distance = clamp(
    implicit / max(length(gradient), fallbackSlope),
    -8.0 * maxCell,
    8.0 * maxCell
  );
  atomicStore(&splatVoxels[id.x], orderedFloatEncode(distance));
}
