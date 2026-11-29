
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

struct ActiveCamera {
  positionClearance: vec4<f32>,
};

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

@group(0) @binding(0) var<uniform> config: Config;
@group(0) @binding(30) var<uniform> activeCamera: ActiveCamera;
@group(0) @binding(41) var<uniform> fluidConfig: FluidConfig;
@group(0) @binding(42) var<storage, read> fluidA: array<vec4<f32>>;
@group(0) @binding(43) var<storage, read> fluidB: array<vec4<f32>>;
@group(0) @binding(46) var<storage, read> fluidDivergence: array<f32>;
@group(0) @binding(47) var<storage, read> fluidAcousticUA: array<vec2<f32>>;
@group(0) @binding(48) var<storage, read> fluidAcousticUB: array<vec2<f32>>;
@group(0) @binding(49) var<storage, read> fluidAcousticVA: array<vec2<f32>>;
@group(0) @binding(50) var<storage, read> fluidAcousticVB: array<vec2<f32>>;
@group(0) @binding(51) var fieldDepth: texture_2d<f32>;

fn fluidDim() -> u32 { return max(fluidConfig.shape.x, 1u); }

fn fluidIndex(p: vec3<u32>) -> u32 {
  let n = fluidDim();
  return p.x + p.y * n + p.z * n * n;
}

fn fluidRenderSafeScalar(value: f32, limit: f32) -> f32 {
  if (!(value == value) || !(abs(value) < 1e10)) {
    return 0.0;
  }
  return clamp(value, -limit, limit);
}

fn fluidRenderSafeState(value: vec4<f32>) -> vec4<f32> {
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

fn fluidRenderSafeAcoustic(value: vec2<f32>) -> vec2<f32> {
  if (
    !all(value == value) ||
    any(abs(value) >= vec2<f32>(1e10))
  ) {
    return vec2<f32>(0.0);
  }
  return clamp(value, vec2<f32>(-32.0), vec2<f32>(32.0));
}

fn fluidCoord(world: vec3<f32>) -> vec3<u32> {
  let extent = max(
    fluidConfig.volumeMaxCell.xyz - fluidConfig.volumeMinDt.xyz,
    vec3<f32>(1e-6)
  );
  let unit = clamp(
    (world - fluidConfig.volumeMinDt.xyz) / extent,
    vec3<f32>(0.0), vec3<f32>(0.999999)
  );
  return vec3<u32>(floor(unit * f32(fluidDim())));
}

fn fluidValue(index: u32) -> vec4<f32> {
  if (fluidConfig.state.z != 0u) {
    return fluidRenderSafeState(fluidA[index]);
  }
  return fluidRenderSafeState(fluidB[index]);
}

fn fluidAcousticU(index: u32) -> vec2<f32> {
  if (fluidConfig.state.w != 0u) {
    return fluidRenderSafeAcoustic(fluidAcousticUA[index]);
  }
  return fluidRenderSafeAcoustic(fluidAcousticUB[index]);
}

fn fluidAcousticV(index: u32) -> vec2<f32> {
  if (fluidConfig.state.w != 0u) {
    return fluidRenderSafeAcoustic(fluidAcousticVA[index]);
  }
  return fluidRenderSafeAcoustic(fluidAcousticVB[index]);
}

// Render curl must use the same boundary conditions as fluid-sim.wgsl.
// Clamping in the visual pass during periodic simulation creates fake edge curl.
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

fn fluidCurlMagnitude(q: vec3<i32>) -> f32 {
  let vxm = fluidValue(fluidIndex(fluidBoundaryCoord(q + vec3<i32>(-1,0,0)))).xyz;
  let vxp = fluidValue(fluidIndex(fluidBoundaryCoord(q + vec3<i32>( 1,0,0)))).xyz;
  let vym = fluidValue(fluidIndex(fluidBoundaryCoord(q + vec3<i32>(0,-1,0)))).xyz;
  let vyp = fluidValue(fluidIndex(fluidBoundaryCoord(q + vec3<i32>(0, 1,0)))).xyz;
  let vzm = fluidValue(fluidIndex(fluidBoundaryCoord(q + vec3<i32>(0,0,-1)))).xyz;
  let vzp = fluidValue(fluidIndex(fluidBoundaryCoord(q + vec3<i32>(0,0, 1)))).xyz;
  let curl = 0.5 * vec3<f32>(
    (vyp.z-vym.z) - (vzp.y-vzm.y),
    (vzp.x-vzm.x) - (vxp.z-vxm.z),
    (vxp.y-vxm.y) - (vyp.x-vym.x)
  );
  return length(curl);
}

fn fluidRay(directionUv: vec2<f32>) -> vec3<f32> {
  let aspect = f32(config.resolution.x) / max(f32(config.resolution.y), 1.0);
  let tanHalf = tan(config.fovY * 0.5);
  return normalize(
    config.cameraForward.xyz +
    config.cameraRight.xyz * (directionUv.x * aspect * tanHalf) +
    config.cameraUp.xyz * (directionUv.y * tanHalf)
  );
}

fn fluidRayBox(origin: vec3<f32>, direction: vec3<f32>) -> vec2<f32> {
  let signDirection = select(vec3<f32>(-1.0), vec3<f32>(1.0), direction >= vec3<f32>(0.0));
  let inv = signDirection / max(abs(direction), vec3<f32>(1e-8));
  let a = (fluidConfig.volumeMinDt.xyz - origin) * inv;
  let b = (fluidConfig.volumeMaxCell.xyz - origin) * inv;
  let nearAxis = min(a,b);
  let farAxis = max(a,b);
  return vec2<f32>(
    max(max(nearAxis.x, nearAxis.y), nearAxis.z),
    min(min(farAxis.x, farAxis.y), farAxis.z)
  );
}

fn pressureAlpha(value: f32) -> f32 {
  return clamp(
    select(
      fluidConfig.colorPressureNegative.a,
      fluidConfig.colorPressurePositive.a,
      value >= 0.0
    ),
    0.0,
    1.0
  );
}

fn pressureColor(value: f32) -> vec3<f32> {
  let amount =
    clamp(abs(value), 0.0, 1.0) * pressureAlpha(value);
  let signedColor = select(
    fluidConfig.colorPressureNegative.rgb,
    fluidConfig.colorPressurePositive.rgb,
    value >= 0.0
  );
  return mix(fluidConfig.colorLow.rgb, signedColor, amount);
}

struct FluidVisual {
  color: vec3<f32>,
  density: f32,
};

fn fluidTestVisual(world: vec3<f32>, segment: f32) -> FluidVisual {
  let extent = max(
    fluidConfig.volumeMaxCell.xyz - fluidConfig.volumeMinDt.xyz,
    vec3<f32>(1e-6)
  );
  let unit =
    (world - fluidConfig.volumeMinDt.xyz) / extent - vec3<f32>(0.5);

  // Two fixed analytic lobes make depth/shape errors easy to see while keeping
  // total optical depth intentionally modest. This path reads no simulation
  // state at all.
  let a = unit - vec3<f32>(-0.12, 0.02, 0.0);
  let b = unit - vec3<f32>(0.14, -0.04, 0.06);
  let densityA = exp(-dot(a * vec3<f32>(1.0, 1.35, 1.0), a * vec3<f32>(1.0, 1.35, 1.0)) * 42.0);
  let densityB = exp(-dot(b * vec3<f32>(1.25, 1.0, 1.0), b * vec3<f32>(1.25, 1.0, 1.0)) * 52.0);
  let scalar = max(densityA, densityB);
  let blendWeight = densityB / max(densityA + densityB, 1e-6);
  let color = mix(
    fluidConfig.colorDye.rgb,
    fluidConfig.colorAcousticU.rgb,
    blendWeight
  );

  let opticalDepth = 12.0 * scalar * max(segment, 1e-6);
  let componentAlpha = mix(
    clamp(fluidConfig.colorDye.a, 0.0, 1.0),
    clamp(fluidConfig.colorAcousticU.a, 0.0, 1.0),
    blendWeight
  );
  let alpha =
    (1.0 - exp(-opticalDepth)) *
    clamp(fluidConfig.colorLow.a, 0.0, 1.0) *
    componentAlpha;
  return FluidVisual(color, clamp(alpha, 0.0, 0.80));
}

fn fluidFeatureEnabled(bit: u32) -> bool {
  return (fluidConfig.control.w & bit) != 0u;
}

fn fluidBump3y(x: vec3<f32>, yoffset: vec3<f32>) -> vec3<f32> {
  let y = vec3<f32>(1.0) - x * x - yoffset;
  return clamp(y, vec3<f32>(0.0), vec3<f32>(1.0));
}

fn fluidSpectralZucconi6(x0: f32) -> vec3<f32> {
  let x = clamp(x0, 0.0, 1.0);
  let c1 = vec3<f32>(3.54585104, 2.93225262, 2.41593945);
  let x1 = vec3<f32>(0.69549072, 0.49228336, 0.27699880);
  let y1 = vec3<f32>(0.02312639, 0.15225084, 0.52607955);
  let c2 = vec3<f32>(3.90307140, 3.21182957, 3.96587128);
  let x2 = vec3<f32>(0.11748627, 0.86755042, 0.66077860);
  let y2 = vec3<f32>(0.84897130, 0.88445281, 0.73949448);
  return fluidBump3y(c1 * (x - x1), y1)
    + fluidBump3y(c2 * (x - x2), y2);
}

fn fluidVorticityGradient(value0: f32) -> vec3<f32> {
  let signedGain = fluidConfig.renderFeatureB.w;
  var value = value0;
  if (signedGain < 0.0) {
    value = 1.0 - value;
  }
  value = clamp(value * abs(signedGain), 0.0, 1.0);
  value = mix(
    fluidConfig.colorVorticity.x,
    fluidConfig.colorVorticity.y,
    value
  );
  return fluidSpectralZucconi6(clamp(value, 0.0, 1.0));
}

fn fluidVisual(coord: vec3<u32>, segment: f32) -> FluidVisual {
  let index = fluidIndex(coord);
  let value = fluidValue(index);
  let velocity = value.xyz;
  let dye = max(value.w, 0.0);
  let speed = length(velocity);
  let u = fluidAcousticU(index);
  let v = fluidAcousticV(index);
  let acousticEnergy = dot(u, u) + dot(v, v);
  let pressure = u.x;

  var colorSum = vec3<f32>(0.0);
  var weightSum = 0.0;

  if (fluidFeatureEnabled(1u)) {
    let weight = max(dye * max(fluidConfig.render.x, 0.0), 0.0);
    colorSum += fluidConfig.colorDye.rgb * weight;
    weightSum += weight;
  }

  if (fluidFeatureEnabled(2u)) {
    let opacity = clamp(fluidConfig.renderFeatureA.x, 0.0, 1.0);
    let gain = max(fluidConfig.renderFeatureA.y, 0.0);
    let weight = clamp(abs(pressure) * gain, 0.0, 1.0) * opacity;
    let pressureColorValue = select(
      fluidConfig.colorPressureNegative.rgb,
      fluidConfig.colorPressurePositive.rgb,
      pressure >= 0.0
    );
    colorSum += pressureColorValue * weight;
    weightSum += weight;
  }

  if (fluidFeatureEnabled(4u)) {
    let opacity = clamp(fluidConfig.renderFeatureA.z, 0.0, 1.0);
    let gain = max(fluidConfig.renderFeatureA.w, 0.0);
    let amplitude = sqrt(max(acousticEnergy, 0.0));
    let weight = clamp(amplitude * gain, 0.0, 1.0) * opacity;
    let uWeight = abs(u.x);
    let vWeight = abs(u.y) + 0.5 * length(v);
    let total = max(uWeight + vWeight, 1e-6);
    let uvColor =
      (fluidConfig.colorAcousticU.rgb * uWeight
      + fluidConfig.colorAcousticV.rgb * vWeight) / total;
    colorSum += uvColor * weight;
    weightSum += weight;
  }

  if (fluidFeatureEnabled(8u)) {
    let opacity = clamp(fluidConfig.renderFeatureB.x, 0.0, 1.0);
    let signedGain = fluidConfig.renderFeatureB.y;
    let gain = abs(signedGain);
    var amount = clamp(speed * gain, 0.0, 1.0);
    if (signedGain < 0.0) {
      amount = 1.0 - amount;
    }
    var directionColor = fluidConfig.colorSpeed.rgb;
    if (speed > 1e-8) {
      directionColor = normalize(abs(velocity));
    }
    let velocityColor = clamp(
      mix(fluidConfig.colorSpeed.rgb, directionColor, amount),
      vec3<f32>(0.0),
      vec3<f32>(1.0)
    );
    let weight = amount * opacity;
    colorSum += velocityColor * weight;
    weightSum += weight;
  }

  if (fluidFeatureEnabled(16u)) {
    let opacity = clamp(fluidConfig.renderFeatureB.z, 0.0, 1.0);
    let vort = fluidCurlMagnitude(vec3<i32>(coord));
    let amount = clamp(
      vort * abs(fluidConfig.renderFeatureB.w),
      0.0,
      1.0
    );
    let weight = amount * opacity;
    colorSum += fluidVorticityGradient(vort) * weight;
    weightSum += weight;
  }

  let color = select(
    fluidConfig.colorLow.rgb,
    colorSum / max(weightSum, 1e-6),
    weightSum > 1e-6
  );

  let opticalDepth =
    weightSum
    * max(segment, 1e-6)
    * clamp(fluidConfig.colorLow.a, 0.0, 1.0);
  let alpha = 1.0 - exp(-opticalDepth);
  return FluidVisual(color, clamp(alpha, 0.0, 0.98));
}

struct VertexOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn fluidVertex(@builtin(vertex_index) index: u32) -> VertexOut {
  let positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -3.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>( 3.0,  1.0)
  );
  var out: VertexOut;
  out.position = vec4<f32>(positions[index], 0.0, 1.0);
  out.uv = positions[index];
  return out;
}

@fragment
fn fluidFragment(in: VertexOut) -> @location(0) vec4<f32> {
  if (fluidConfig.control.y == 0u) { discard; }

  let uv = in.uv;
  let direction = fluidRay(uv);
  let origin = activeCamera.positionClearance.xyz;
  let interval = fluidRayBox(origin, direction);
  if (interval.y < max(interval.x, 0.0)) { discard; }

  let pixel = vec2<i32>(vec2<f32>(config.resolution) * (vec2<f32>(uv.x, -uv.y) * 0.5 + vec2<f32>(0.5)));
  let safePixel = clamp(pixel, vec2<i32>(0), vec2<i32>(config.resolution) - vec2<i32>(1));
  let opaqueDepth = textureLoad(fieldDepth, safePixel, 0).x;
  let rayForward = max(dot(direction, config.cameraForward.xyz), 1e-6);
  let opaqueT = opaqueDepth / rayForward;

  let start = max(interval.x, 0.0);
  // Diagnostic test rendering must prove the volume renderer itself works,
  // independently of field-depth composition.
  var stop = min(interval.y, opaqueT);
  if ((fluidConfig.flags.w & 2u) == 0u || (fluidConfig.flags.w & 1u) != 0u) {
    stop = interval.y;
  }
  if (stop <= start) { discard; }

  let stepLength = max(fluidConfig.volumeMaxCell.w, 1e-6);
  var acc = vec4<f32>(0.0);
  var t = start;

  for (var i = 0u; i < 160u; i = i + 1u) {
    if (t > stop || acc.a >= 0.985) { break; }
    let segment = min(stepLength, stop - t);
    let world = origin + direction * (t + segment * 0.5);
    var visual: FluidVisual;
    if ((fluidConfig.flags.w & 1u) != 0u) {
      visual = fluidTestVisual(world, segment);
    } else {
      visual = fluidVisual(fluidCoord(world), segment);
    }
    let contribution = (1.0 - acc.a) * visual.density;
    acc = vec4<f32>(acc.rgb + contribution * visual.color, acc.a);
    acc.a += contribution;
    t += stepLength;
  }

  if (acc.a <= 1e-5) { discard; }
  return acc;
}
