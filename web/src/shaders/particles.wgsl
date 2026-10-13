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

struct ParticleFluidRenderConfig {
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
};

@group(0) @binding(0) var<uniform> config: Config;
@group(0) @binding(35) var<uniform> particleConfig: ParticleConfig;
@group(0) @binding(36) var<storage, read> particleStates: array<ParticleState>;
@group(0) @binding(39) var<storage, read> particleNeighbors: array<u32>;
@group(0) @binding(43) var<storage, read> particleRenderPositions: array<vec4<f32>>;
@group(0) @binding(44) var<storage, read> particleShadowVisibility: array<f32>;
@group(0) @binding(53) var<storage, read> particleFluidState: array<vec4<f32>>;
@group(0) @binding(54) var<uniform> particleFluidConfig: ParticleFluidRenderConfig;

struct ActiveCamera {
  positionClearance: vec4<f32>,
};

@group(0) @binding(30) var<uniform> activeCamera: ActiveCamera;
@group(0) @binding(40) var fieldDepthTexture: texture_2d<f32>;
@group(0) @binding(42) var splatCoverageTexture: texture_2d<f32>;

fn particleFluidVisualFetch(
  coord: vec3<u32>,
  dim: u32
) -> vec4<f32> {
  let index = coord.x + coord.y * dim + coord.z * dim * dim;
  let value = particleFluidState[index];
  if (!all(value == value) || any(abs(value) > vec4<f32>(1e6))) {
    return vec4<f32>(0.0);
  }
  return value;
}

fn particleFluidVisualSample(position: vec3<f32>) -> vec4<f32> {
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

  let c000 = particleFluidVisualFetch(base, dim);
  let c100 = particleFluidVisualFetch(vec3<u32>(hi.x, base.y, base.z), dim);
  let c010 = particleFluidVisualFetch(vec3<u32>(base.x, hi.y, base.z), dim);
  let c110 = particleFluidVisualFetch(vec3<u32>(hi.x, hi.y, base.z), dim);
  let c001 = particleFluidVisualFetch(vec3<u32>(base.x, base.y, hi.z), dim);
  let c101 = particleFluidVisualFetch(vec3<u32>(hi.x, base.y, hi.z), dim);
  let c011 = particleFluidVisualFetch(vec3<u32>(base.x, hi.y, hi.z), dim);
  let c111 = particleFluidVisualFetch(hi, dim);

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

const PARTICLE_NEIGHBOR_SLOTS: u32 = 8u;
const PARTICLE_EMPTY: u32 = 0xffffffffu;
const DIAGNOSTIC_REVERSE: u32 = 16384u;
const EFFECT_HAZE: u32 = 4u;
const TAU: f32 = 6.283185307179586;

fn particleRenderMode() -> u32 {
  return (particleConfig.control.w >> 8u) & 3u;
}

fn particleEffectEnabled(flag: u32) -> bool {
  let mask = u32(max(config.cameraPosition.w, 0.0) + 0.5);
  return (mask & flag) != 0u;
}

fn particleRenderSafeDirection(value: vec3<f32>) -> vec3<f32> {
  let magnitude2 = dot(value, value);
  if (
    !all(value == value) ||
    !all(abs(value) < vec3<f32>(1e10)) ||
    !(magnitude2 > 1e-12) ||
    !(magnitude2 < 1e20)
  ) {
    return vec3<f32>(0.0, 1.0, 0.0);
  }
  return value / sqrt(magnitude2);
}

fn particleDiagnosticReverse() -> bool {
  let effects = u32(config.cameraPosition.w + 0.5);
  return (effects & DIAGNOSTIC_REVERSE) != 0u;
}

fn particleBump3y(x: vec3<f32>, yoffset: vec3<f32>) -> vec3<f32> {
  let y = vec3<f32>(1.0) - x * x - yoffset;
  return clamp(y, vec3<f32>(0.0), vec3<f32>(1.0));
}

fn particleSpectralZucconi6(x0: f32) -> vec3<f32> {
  let x = clamp(x0, 0.0, 1.0);
  let c1 = vec3<f32>(3.54585104, 2.93225262, 2.41593945);
  let x1 = vec3<f32>(0.69549072, 0.49228336, 0.27699880);
  let y1 = vec3<f32>(0.02312639, 0.15225084, 0.52607955);
  let c2 = vec3<f32>(3.90307140, 3.21182957, 3.96587128);
  let x2 = vec3<f32>(0.11748627, 0.86755042, 0.66077860);
  let y2 = vec3<f32>(0.84897130, 0.88445281, 0.73949448);
  return particleBump3y(c1 * (x - x1), y1)
    + particleBump3y(c2 * (x - x2), y2);
}

fn particleDiagnosticGradient(value0: f32) -> vec3<f32> {
  var value = value0;
  if (particleDiagnosticReverse()) {
    value = 1.0 - value;
  }
  value = clamp(
    value * max(config.diagnosticSettings.x, 0.0),
    0.0,
    1.0
  );
  value = mix(config.diagnosticSettings.y, config.diagnosticSettings.z, value);
  return particleSpectralZucconi6(clamp(value, 0.0, 1.0));
}

fn particleDensity(index: u32) -> f32 {
  let count = max(min(particleConfig.control.z, PARTICLE_NEIGHBOR_SLOTS), 1u);
  var occupied = 0u;
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    if (slot >= count) { break; }
    let neighbor = particleNeighbors[index * PARTICLE_NEIGHBOR_SLOTS + slot];
    if (neighbor != PARTICLE_EMPTY && neighbor < particleConfig.control.x) {
      occupied = occupied + 1u;
    }
  }
  return f32(occupied) / f32(count);
}

fn particleDirectionValue(velocity: vec3<f32>) -> f32 {
  if (length(velocity) <= 1e-8) { return 0.5; }
  return fract(atan2(velocity.z, velocity.x) / TAU + 1.0);
}

fn particleMetricForIndex(index: u32) -> f32 {
  let mode = particleRenderMode();
  if (mode == 1u) {
    return particleDensity(index);
  }
  if (mode == 2u) {
    return length(particleStates[index].velocityLife.xyz);
  }
  if (mode == 3u) {
    return particleDirectionValue(particleStates[index].velocityLife.xyz);
  }
  return 0.0;
}

fn particleRenderPosition(index: u32) -> vec3<f32> {
  return particleRenderPositions[index].xyz;
}

fn particleBaseColorForIndex(index: u32) -> vec3<f32> {
  if (particleRenderMode() == 0u) {
    return vec3<f32>(1.0);
  }
  return particleDiagnosticGradient(particleMetricForIndex(index));
}

fn particleHiddenClip() -> vec4<f32> {
  // WebGPU clip depth is 0..w. A negative z guarantees clipping without
  // collapsing rejected primitives onto a visible screen-space corner.
  return vec4<f32>(0.0, 0.0, -1.0, 1.0);
}

fn particleSplatTransmission(pixel: vec2<f32>) -> f32 {
  let outputSize = max(vec2<f32>(config.resolution), vec2<f32>(1.0));
  let uv = clamp(
    pixel / outputSize,
    vec2<f32>(0.0),
    vec2<f32>(0.999999)
  );
  let dims = textureDimensions(splatCoverageTexture);
  let coord = clamp(
    vec2<i32>(uv * vec2<f32>(dims)),
    vec2<i32>(0),
    vec2<i32>(dims) - vec2<i32>(1)
  );
  let coverage = clamp(textureLoad(splatCoverageTexture, coord, 0).a, 0.0, 1.0);
  // Coverage alone has no splat depth, so it must never hard-occlude a
  // particle. Keep this as a soft blend until the splat renderer exposes a
  // true per-pixel depth surface.
  return 1.0 - coverage * 0.7;
}

fn projectParticle(position: vec3<f32>) -> vec4<f32> {
  let delta = position - activeCamera.positionClearance.xyz;
  let depth = dot(delta, config.cameraForward.xyz);
  if (depth <= max(config.nearPlane, 1e-5)) {
    return particleHiddenClip();
  }

  let viewX = dot(delta, config.cameraRight.xyz);
  let viewY = dot(delta, config.cameraUp.xyz);
  let tanY = max(tan(config.fovY * 0.5), 1e-6);
  let aspect = max(
    f32(config.resolution.x) / max(f32(config.resolution.y), 1.0),
    1e-6
  );
  return vec4<f32>(
    viewX / (depth * tanY * aspect),
    viewY / (depth * tanY),
    0.5,
    1.0
  );
}

struct PointOut {
  @builtin(position) position: vec4<f32>,
  @location(0) local: vec2<f32>,
  @location(1) speed: f32,
  @location(2) viewDepth: f32,
  @location(3) worldRadius: f32,
  @location(4) centerWorld: vec3<f32>,
  @location(5) metric: f32,
  @location(6) shadow: f32,
  @location(7) fluidVisual: vec4<f32>,
};

@vertex
fn particlePointVertex(
  @builtin(vertex_index) vertexIndex: u32,
  @builtin(instance_index) instanceIndex: u32
) -> PointOut {
  var corners = array<vec2<f32>, 4>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(1.0, -1.0),
    vec2<f32>(-1.0, 1.0),
    vec2<f32>(1.0, 1.0)
  );

  if ((particleConfig.control.w & 2u) == 0u) {
    var hidden: PointOut;
    hidden.position = particleHiddenClip();
    hidden.local = vec2<f32>(0.0);
    hidden.speed = 0.0;
    hidden.viewDepth = 0.0;
    hidden.worldRadius = 0.0;
    hidden.centerWorld = vec3<f32>(0.0);
    hidden.metric = 0.0;
    hidden.shadow = 1.0;
    hidden.fluidVisual = vec4<f32>(0.0);
    return hidden;
  }

  let state = particleStates[instanceIndex];
  let centerWorld = particleRenderPosition(instanceIndex);
  let centerDepth = dot(
    centerWorld - activeCamera.positionClearance.xyz,
    config.cameraForward.xyz
  );
  let worldRadius = max(state.positionRadius.w, 1e-7);
  var clip = projectParticle(centerWorld);
  let corner = corners[vertexIndex];

  if (centerDepth > max(config.nearPlane, 1e-5)) {
    let tanY = max(tan(config.fovY * 0.5), 1e-6);
    let aspect = max(
      f32(config.resolution.x) / max(f32(config.resolution.y), 1.0),
      1e-6
    );
    let radiusY = worldRadius / (centerDepth * tanY);
    let radiusX = radiusY / aspect;
    let expandedXY = clip.xy + corner * vec2<f32>(radiusX, radiusY);
    clip = vec4<f32>(expandedXY, clip.zw);
  }

  var out: PointOut;
  out.position = clip;
  out.local = corner;
  out.speed = length(state.velocityLife.xyz);
  out.viewDepth = centerDepth;
  out.worldRadius = worldRadius;
  out.centerWorld = centerWorld;
  out.metric = particleMetricForIndex(instanceIndex);
  out.shadow = 1.0;
  if ((particleConfig.control.w & 32u) != 0u) {
    out.shadow = particleShadowVisibility[instanceIndex];
  }

  let localFluid = particleFluidVisualSample(centerWorld);
  let fluidSpeed = length(localFluid.xyz);
  let speedMix = clamp(fluidSpeed * 0.5, 0.0, 1.0);
  let fluidColorAlpha = mix(
    clamp(particleFluidConfig.colorDye.a, 0.0, 1.0),
    clamp(particleFluidConfig.colorSpeed.a, 0.0, 1.0),
    speedMix
  );
  let fluidMix = clamp(
    (localFluid.w * 0.25 + fluidSpeed * 0.20) *
    max(particleConfig.renderParams.z, 0.0) *
    fluidColorAlpha,
    0.0,
    1.0
  );
  let flowColor = mix(
    particleFluidConfig.colorDye.rgb,
    particleFluidConfig.colorSpeed.rgb,
    speedMix
  );
  out.fluidVisual = vec4<f32>(flowColor, fluidMix);
  return out;
}

fn particleOccluded(pixel: vec2<f32>, viewDepth: f32) -> bool {
  let dims = textureDimensions(fieldDepthTexture);
  let coord = clamp(
    vec2<i32>(pixel),
    vec2<i32>(0),
    vec2<i32>(dims) - vec2<i32>(1)
  );
  let sceneDepth = textureLoad(fieldDepthTexture, coord, 0).x;
  let tolerance = max(viewDepth * 0.0015, 2e-4);
  return viewDepth > sceneDepth + tolerance;
}

struct ParticleFragmentOut {
  @location(0) color: vec4<f32>,
  @builtin(frag_depth) depth: f32,
};

fn particleDepth01(viewDepth: f32) -> f32 {
  let nearPlane = max(config.nearPlane, 1e-6);
  let farPlane = max(config.farPlane, nearPlane + 1e-6);
  return clamp((viewDepth - nearPlane) / (farPlane - nearPlane), 0.0, 1.0);
}

@fragment
fn particlePointFragment(in: PointOut) -> ParticleFragmentOut {
  let r2 = dot(in.local, in.local);
  if (r2 > 1.0 || in.viewDepth <= 0.0) { discard; }

  let sphereZ = sqrt(max(1.0 - r2, 0.0));
  let frontDepth = in.viewDepth - sphereZ * in.worldRadius;
  if (particleOccluded(in.position.xy, frontDepth)) { discard; }

  let worldNormal = particleRenderSafeDirection(
    config.cameraRight.xyz * in.local.x +
    config.cameraUp.xyz * in.local.y -
    config.cameraForward.xyz * sphereZ
  );
  let surfacePosition =
    in.centerWorld +
    config.cameraRight.xyz * (in.local.x * in.worldRadius) +
    config.cameraUp.xyz * (in.local.y * in.worldRadius) -
    config.cameraForward.xyz * (sphereZ * in.worldRadius);
  let toLight = config.light.xyz - surfacePosition;
  let lightDirection = particleRenderSafeDirection(toLight);
  let diffuse = max(dot(worldNormal, lightDirection), 0.0);
  let rim = pow(max(1.0 - sphereZ, 0.0), 2.0);
  let mode = particleRenderMode();
  var baseColor = vec3<f32>(1.0);
  if (mode != 0u) {
    baseColor = particleDiagnosticGradient(in.metric);
  }
  baseColor = mix(
    baseColor,
    in.fluidVisual.rgb,
    clamp(in.fluidVisual.a, 0.0, 0.85)
  );

  let shadow = clamp(in.shadow, 0.0, 1.0);
  var color = baseColor * (
    0.28 +
    (0.72 * diffuse + 0.18 * rim) * shadow
  );

  if (particleEffectEnabled(EFFECT_HAZE)) {
    let viewDistance = length(
      surfacePosition - activeCamera.positionClearance.xyz
    );
    let haze =
      1.0 - exp(
        -viewDistance * max(config.atmosphere.y, 0.0)
      );
    let particleHaze = clamp(particleConfig.renderParams.x, 0.0, 1.0);
    color = mix(
      color,
      config.hazeColor.rgb,
      clamp(haze * particleHaze, 0.0, 0.94)
    );
  }

  let transmission = particleSplatTransmission(in.position.xy);
  let alpha = smoothstep(1.0, 0.82, r2) * 0.95 * transmission;
  if (alpha <= 1.0 / 255.0) { discard; }

  var out: ParticleFragmentOut;
  out.color = vec4<f32>(color, alpha);
  out.depth = particleDepth01(frontDepth);
  return out;
}

struct EdgeOut {
  @builtin(position) position: vec4<f32>,
  @location(0) alpha: f32,
  @location(1) viewDepth: f32,
  @location(2) color: vec3<f32>,
};

@vertex
fn particleEdgeVertex(
  @builtin(vertex_index) vertexIndex: u32,
  @builtin(instance_index) instanceIndex: u32
) -> EdgeOut {
  if ((particleConfig.control.w & 4u) == 0u) {
    var hidden: EdgeOut;
    hidden.position = particleHiddenClip();
    hidden.alpha = 0.0;
    hidden.viewDepth = 0.0;
    hidden.color = vec3<f32>(1.0);
    return hidden;
  }

  let neighborCount = max(min(particleConfig.control.z, 8u), 1u);
  let particleIndex = instanceIndex / neighborCount;
  let slot = instanceIndex % neighborCount;
  let neighbor =
    particleNeighbors[particleIndex * PARTICLE_NEIGHBOR_SLOTS + slot];

  var out: EdgeOut;
  if (
    particleIndex >= particleConfig.control.x ||
    neighbor == PARTICLE_EMPTY ||
    neighbor >= particleConfig.control.x ||
    neighbor <= particleIndex
  ) {
    out.position = particleHiddenClip();
    out.alpha = 0.0;
    out.viewDepth = 0.0;
    out.color = vec3<f32>(1.0);
    return out;
  }

  let particlePoint = particleRenderPosition(particleIndex);
  let neighborPoint = particleRenderPosition(neighbor);
  let particleDepth = dot(
    particlePoint - activeCamera.positionClearance.xyz,
    config.cameraForward.xyz
  );
  let neighborDepth = dot(
    neighborPoint - activeCamera.positionClearance.xyz,
    config.cameraForward.xyz
  );
  let nearLimit = max(config.nearPlane, 1e-5);

  // A line primitive cannot safely use the point-projection sentinel for just
  // one endpoint: that produces a giant diagonal to the sentinel corner.
  // Cull both vertices whenever either endpoint is behind the near plane.
  if (particleDepth <= nearLimit || neighborDepth <= nearLimit) {
    out.position = particleHiddenClip();
    out.alpha = 0.0;
    out.viewDepth = 0.0;
    out.color = vec3<f32>(1.0);
    return out;
  }

  let useParticle = vertexIndex == 0u;
  let endpointIndex = select(neighbor, particleIndex, useParticle);
  let point = select(neighborPoint, particlePoint, useParticle);
  out.viewDepth = select(neighborDepth, particleDepth, useParticle);
  out.position = projectParticle(point);
  out.position.z = particleDepth01(out.viewDepth);

  // Fade edges as their endpoint particles become large on screen.
  // This keeps near particles visually dominant and avoids translucent
  // lines appearing to cut through large foreground spheres.
  let endpointRadius =
    max(particleStates[endpointIndex].positionRadius.w, 1e-7);
  let tanY = max(tan(config.fovY * 0.5), 1e-6);
  let apparentRadius =
    endpointRadius / max(out.viewDepth * tanY, 1e-7);
  let proximityFade =
    1.0 - smoothstep(0.015, 0.075, apparentRadius);
  out.alpha =
    clamp(particleConfig.capsuleVelocityActive.w, 0.0, 1.0)
    * proximityFade;

  out.color = particleBaseColorForIndex(endpointIndex);
  return out;
}

@fragment
fn particleEdgeFragment(in: EdgeOut) -> @location(0) vec4<f32> {
  if (in.alpha <= 0.0 || particleOccluded(in.position.xy, in.viewDepth)) {
    discard;
  }
  var color = in.color;
  if (particleEffectEnabled(EFFECT_HAZE)) {
    let haze =
      1.0 - exp(
        -in.viewDepth * max(config.atmosphere.y, 0.0)
      );
    let particleHaze = clamp(particleConfig.renderParams.x, 0.0, 1.0);
    color = mix(
      color,
      config.hazeColor.rgb,
      clamp(haze * particleHaze, 0.0, 0.94)
    );
  }
  let transmission = particleSplatTransmission(in.position.xy);
  let alpha = in.alpha * transmission;
  if (alpha <= 1.0 / 255.0) { discard; }
  return vec4<f32>(color, alpha);
}
