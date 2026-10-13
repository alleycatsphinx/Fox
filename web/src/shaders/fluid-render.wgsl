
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

fn fluidBoundaryCoord(p: vec3<i32>) -> vec3<u32> {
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

fn fluidVisual(coord: vec3<u32>, segment: f32) -> FluidVisual {
  let index = fluidIndex(coord);
  let value = fluidValue(index);
  let velocity = value.xyz;
  let dye = max(value.w, 0.0);
  let speed = length(velocity);
  let u = fluidAcousticU(index);
  let v = fluidAcousticV(index);
  let acousticEnergy = dot(u,u) + dot(v,v);
  let pressure = u.x;
  let divergence =
    fluidRenderSafeScalar(fluidDivergence[index], 128.0);
  let mode = fluidConfig.control.w;
  let densityGain = max(fluidConfig.render.x, 0.0);
  let acousticGain = max(fluidConfig.render.y, 0.0);

  var color = fluidConfig.colorLow.rgb;
  var scalar = 0.0;
  var opacityScale = 1.0;

  if (mode == 1u) {
    scalar = dye;
    opacityScale = clamp(fluidConfig.colorDye.a, 0.0, 1.0);
    color = mix(
      fluidConfig.colorLow.rgb,
      fluidConfig.colorDye.rgb,
      clamp(dye * opacityScale, 0.0, 1.0)
    );
  } else if (mode == 2u) {
    scalar = acousticEnergy * acousticGain;
    let uWeight =
      abs(u.x) * clamp(fluidConfig.colorAcousticU.a, 0.0, 1.0);
    let vWeight =
      (abs(u.y) + 0.5 * length(v)) *
      clamp(fluidConfig.colorAcousticV.a, 0.0, 1.0);
    let weight = max(uWeight + vWeight, 1e-6);
    color = (
      fluidConfig.colorAcousticU.rgb * uWeight +
      fluidConfig.colorAcousticV.rgb * vWeight
    ) / weight;
    opacityScale = clamp(weight, 0.0, 1.0);
  } else if (mode == 3u) {
    scalar = abs(pressure) * acousticGain;
    opacityScale = pressureAlpha(pressure);
    color = pressureColor(pressure);
  } else if (mode == 4u) {
    scalar = speed;
    opacityScale = clamp(fluidConfig.colorSpeed.a, 0.0, 1.0);
    var direction = vec3<f32>(0.5);
    if (speed > 1e-6) {
      direction = normalize(velocity) * 0.5 + vec3<f32>(0.5);
    }
    color = direction * fluidConfig.colorSpeed.rgb;
  } else if (mode == 5u) {
    let vort = fluidCurlMagnitude(vec3<i32>(coord));
    scalar = vort;
    opacityScale = clamp(fluidConfig.colorVorticity.a, 0.0, 1.0);
    color = mix(
      fluidConfig.colorLow.rgb,
      fluidConfig.colorVorticity.rgb,
      clamp(vort * opacityScale, 0.0, 1.0)
    );
  } else if (mode == 6u) {
    scalar = abs(divergence);
    opacityScale = pressureAlpha(divergence);
    color = pressureColor(divergence);
  } else {
    let dyeMix = clamp(dye, 0.0, 1.0);
    let acousticAmplitude = sqrt(max(acousticEnergy, 0.0));
    let acousticMix = clamp(acousticAmplitude * acousticGain, 0.0, 1.0);
    let pressureMix = clamp(abs(pressure) * 0.65, 0.0, 1.0);

    let uWeight =
      abs(u.x) * clamp(fluidConfig.colorAcousticU.a, 0.0, 1.0);
    let vWeight =
      (abs(u.y) + 0.5 * length(v)) *
      clamp(fluidConfig.colorAcousticV.a, 0.0, 1.0);
    let waveWeight = max(uWeight + vWeight, 1e-6);
    let waveColor = (
      fluidConfig.colorAcousticU.rgb * uWeight +
      fluidConfig.colorAcousticV.rgb * vWeight
    ) / waveWeight;

    var combinedColor = mix(
      fluidConfig.colorLow.rgb,
      fluidConfig.colorDye.rgb,
      dyeMix * clamp(fluidConfig.colorDye.a, 0.0, 1.0)
    );
    combinedColor = mix(
      combinedColor,
      waveColor,
      acousticMix * 0.65 * clamp(waveWeight, 0.0, 1.0)
    );
    // Pressure is a global projection field, not fluid density. Let it tint
    // visible fluid, but never allow low-amplitude pressure across the whole
    // box to create opacity and black out the frame.
    color = mix(
      combinedColor,
      pressureColor(pressure),
      pressureMix * 0.25 * pressureAlpha(pressure)
    );

    let acousticOpacity = max(
      acousticEnergy * 0.25 * acousticGain *
      max(
        clamp(fluidConfig.colorAcousticU.a, 0.0, 1.0),
        clamp(fluidConfig.colorAcousticV.a, 0.0, 1.0)
      ) - 1e-5,
      0.0
    );
    scalar = max(
      dye * clamp(fluidConfig.colorDye.a, 0.0, 1.0),
      acousticOpacity
    );
  }

  // Integrate opacity in world distance. Multiplying by grid resolution made
  // the same physical volume 64x denser at the default 64^3 resolution and
  // quickly turned low-amplitude acoustic state into a nearly opaque blanket.
  let opticalDepth =
    densityGain *
    max(scalar, 0.0) *
    max(segment, 1e-6) *
    clamp(fluidConfig.colorLow.a, 0.0, 1.0) *
    opacityScale;
  let alpha = 1.0 - exp(-opticalDepth);
  return FluidVisual(color, clamp(alpha,0.0,0.98));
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
