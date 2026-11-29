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
  valenceParams: vec4<f32>,
  valenceControl: vec4<f32>,
  valenceBondOrder: vec4<f32>,
  valenceGrain: vec4<f32>,
  bondOrderVisualization: vec4<f32>, // minimum, maximum, palette+reverse, gain
  grainOrderVisualization: vec4<f32>, // minimum, maximum, palette+reverse, gain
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
@group(0) @binding(38) var<storage, read> particleDepthOrder: array<u32>;
@group(0) @binding(39) var<storage, read> particleNeighbors: array<u32>;
@group(0) @binding(43) var<storage, read> particleRenderPositions: array<vec4<f32>>;
@group(0) @binding(44) var<storage, read> particleShadowVisibility: array<f32>;
@group(0) @binding(53) var<storage, read> particleFluidState: array<vec4<f32>>;
@group(0) @binding(54) var<uniform> particleFluidConfig: ParticleFluidRenderConfig;
@group(0) @binding(60) var<storage, read> particleRenderColors: array<vec4<f32>>;
@group(0) @binding(61) var<storage, read_write> particleRenderColorsRW: array<vec4<f32>>;
@group(0) @binding(63) var<storage, read> particleAgentState: array<vec4<f32>>;
@group(0) @binding(65) var<storage, read> particleTopologyState: array<vec4<f32>>;
@group(0) @binding(66) var<storage, read> particleIntrinsicIdentity: array<vec4<f32>>;
@group(0) @binding(91) var<storage, read> particleBondOrder: array<vec2<f32>>;

struct ActiveCamera {
  positionClearance: vec4<f32>,
};

@group(0) @binding(30) var<uniform> activeCamera: ActiveCamera;
@group(0) @binding(40) var fieldDepthTexture: texture_2d<f32>;
@group(0) @binding(42) var splatCoverageTexture: texture_2d<f32>;
@group(0) @binding(45) var splatParticleSurfaceTexture: texture_2d<f32>;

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

const PARTICLE_NEIGHBOR_SLOTS: u32 = 24u;
const PARTICLE_EMPTY: u32 = 0xffffffffu;
const DIAGNOSTIC_POSITION: u32 = 2048u;
const DIAGNOSTIC_NORMAL: u32 = 4096u;
const DIAGNOSTIC_REVERSE: u32 = 16384u;
const EFFECT_HAZE: u32 = 4u;
const TAU: f32 = 6.283185307179586;

fn particleRenderMode() -> u32 {
  // Five render modes require three bits. The old 2-bit mask wrapped
  // density mode 4 back to 0 (base color / white).
  return (particleConfig.control.w >> 8u) & 7u;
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

fn particleDiagnosticReverse() -> bool {
  let effects = u32(config.cameraPosition.w + 0.5);
  return (effects & DIAGNOSTIC_REVERSE) != 0u;
}

fn particleDiagnosticGradient(value0: f32) -> vec3<f32> {
  var value = value0;
  if (particleDiagnosticReverse()) {
    value = 1.0 - value;
  }
  value = clamp(
    value * max(config.diagnosticSettings.x, 0.0),
    0.0, 1.0
  );
  value = mix(config.diagnosticSettings.y, config.diagnosticSettings.z, value);
  return particleSpectralZucconi6(clamp(value, 0.0, 1.0));
}

fn particleGradient(value0: f32, params: vec4<f32>) -> vec3<f32> {
  var value = value0;
  let signedGain = params.x;
  if (signedGain < 0.0) {
    value = 1.0 - value;
  }
  value = clamp(value * abs(signedGain), 0.0, 1.0);
  value = mix(params.z, params.w, value);
  return particleSpectralZucconi6(clamp(value, 0.0, 1.0));
}

fn particleOrderPalette(value0: f32, params: vec4<f32>) -> vec3<f32> {
  let minimum = min(params.x, params.y);
  let maximum = max(params.x, params.y);
  let span = max(maximum - minimum, 1e-6);
  let paletteEncoded = max(params.z, 0.0);
  let palette = u32(clamp(floor(paletteEncoded + 1e-4), 0.0, 4.0));
  let reverse = fract(paletteEncoded) > 0.25;
  let gain = max(params.w, 0.0);
  var value = clamp((value0 * gain - minimum) / span, 0.0, 1.0);
  if (reverse) {
    value = 1.0 - value;
  }
  if (palette == 1u) {
    return vec3<f32>(value);
  }
  if (palette == 2u) {
    return clamp(
      vec3<f32>(
        value * 3.0,
        value * 3.0 - 1.0,
        value * 3.0 - 2.0
      ),
      vec3<f32>(0.0),
      vec3<f32>(1.0)
    );
  }
  if (palette == 3u) {
    return mix(
      vec3<f32>(0.04, 0.08, 0.35),
      vec3<f32>(0.15, 1.0, 0.82),
      value
    );
  }
  if (palette == 4u) {
    if (value < 0.5) {
      return mix(
        vec3<f32>(0.08, 0.20, 0.95),
        vec3<f32>(1.0),
        value * 2.0
      );
    }
    return mix(
      vec3<f32>(1.0),
      vec3<f32>(0.95, 0.12, 0.08),
      value * 2.0 - 1.0
    );
  }
  return particleSpectralZucconi6(value);
}

fn particleDensity(index: u32) -> f32 {
  let count = max(
    min(particleConfig.control.z, PARTICLE_NEIGHBOR_SLOTS),
    1u
  );
  let selfPosition = particleStates[index].positionRadius.xyz;
  let radius = max(particleConfig.shapeTime.y, 1e-6);
  var density = 0.0;
  for (
    var slot = 0u;
    slot < PARTICLE_NEIGHBOR_SLOTS;
    slot = slot + 1u
  ) {
    if (slot >= count) { break; }
    let neighbor =
      particleNeighbors[
        index * PARTICLE_NEIGHBOR_SLOTS + slot
      ];
    if (
      neighbor != PARTICLE_EMPTY &&
      neighbor < particleConfig.control.x &&
      particleStates[neighbor].positionRadius.w > 0.0
    ) {
      let distance = length(
        particleStates[neighbor].positionRadius.xyz - selfPosition
      );
      let proximity = clamp(1.0 - distance / radius, 0.0, 1.0);
      density = density + proximity * proximity * (3.0 - 2.0 * proximity);
    }
  }
  return clamp(density / f32(count), 0.0, 1.0);
}

fn particleNeighborhoodDelta(index: u32) -> f32 {
  let selfVelocity = particleStates[index].velocityLife.xyz;
  let count = max(min(particleConfig.control.z, PARTICLE_NEIGHBOR_SLOTS), 1u);
  var average = vec3<f32>(0.0);
  var neighbors = 0u;
  for (var slot = 0u; slot < PARTICLE_NEIGHBOR_SLOTS; slot = slot + 1u) {
    if (slot >= count) { break; }
    let neighbor = particleNeighbors[index * PARTICLE_NEIGHBOR_SLOTS + slot];
    if (neighbor != PARTICLE_EMPTY && neighbor < particleConfig.control.x &&
      particleStates[neighbor].positionRadius.w > 0.0) {
      average += particleStates[neighbor].velocityLife.xyz;
      neighbors = neighbors + 1u;
    }
  }
  if (neighbors == 0u) { return 0.0; }
  average = average / f32(neighbors);
  return length(selfVelocity - average);
}

fn particleAgentDelta(index: u32) -> f32 {
  let delta =
    particleAgentState[index].rgb -
    particleIntrinsicIdentity[index].rgb;
  return clamp(length(delta) * 0.57735026919, 0.0, 1.0);
}

fn particleMetricForIndex(index: u32) -> f32 {
  let mode = particleRenderMode();
  if (mode == 1u) {
    return length(particleStates[index].velocityLife.xyz);
  }
  if (mode == 3u) {
    return particleNeighborhoodDelta(index);
  }
  if (mode == 4u) {
    return particleDensity(index);
  }
  if (mode == 6u) {
    return particleAgentDelta(index);
  }
  if (mode == 7u) {
    return clamp(particleBondOrder[index].x, 0.0, 1.0);
  }
  if (mode == 8u) {
    return clamp(particleBondOrder[index].y, 0.0, 1.0);
  }
  return 0.0;
}

fn particleBaseColorForIndex(index: u32) -> vec3<f32> {
  let mode = particleRenderMode();
  let baseColor = particleConfig.renderColor.rgb;
  if (mode == 0u) {
    return baseColor;
  }
  if (mode == 5u) {
    return clamp(
      particleAgentState[index].rgb,
      vec3<f32>(0.0),
      vec3<f32>(1.0)
    );
  }
  if (mode == 7u) {
    return particleOrderPalette(
      particleMetricForIndex(index),
      particleConfig.bondOrderVisualization
    );
  }
  if (mode == 8u) {
    return particleOrderPalette(
      particleMetricForIndex(index),
      particleConfig.grainOrderVisualization
    );
  }
  if (mode == 1u || mode == 3u || mode == 4u || mode == 6u) {
    var params = particleConfig.renderVelocity;
    if (mode == 3u || mode == 6u) {
      params = particleConfig.renderDelta;
    } else if (mode == 4u || mode == 7u || mode == 8u) {
      params = particleConfig.renderDensity;
    }
    var metric = particleMetricForIndex(index);
    if (mode == 4u) {
      metric = pow(
        clamp(metric, 0.0, 1.0),
        max(particleConfig.renderExtra.x, 0.05)
      );
    }
    return particleGradient(metric, params);
  }
  let velocity = particleStates[index].velocityLife.xyz;
  let speed = length(velocity);
  var directionColor = baseColor;
  if (speed > 1e-8) {
    directionColor = normalize(abs(velocity));
  }
  let amount = clamp(
    speed * max(particleConfig.renderDirection.x, 0.0),
    0.0, 1.0
  );
  return clamp(
    mix(baseColor, directionColor, amount),
    vec3<f32>(0.0), vec3<f32>(1.0)
  );
}

fn particleSmoothedColorForIndex(index: u32) -> vec3<f32> {
  return clamp(
    particleRenderColors[index].rgb,
    vec3<f32>(0.0),
    vec3<f32>(1.0)
  );
}

fn particleGraphSurfaceNormal(index: u32) -> vec3<f32> {
  let topology = particleTopologyState[index];
  if (topology.w <= 1e-6 || dot(topology.xyz, topology.xyz) <= 1e-12) {
    return vec3<f32>(0.0, 1.0, 0.0);
  }
  return particleRenderSafeDirection(topology.xyz);
}

@compute @workgroup_size(256)
fn particleColorResetMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }
  let generation = particleStates[index].velocityLife.w;
  particleRenderColorsRW[index] =
    vec4<f32>(particleBaseColorForIndex(index), generation);
}

@compute @workgroup_size(256)
fn particleColorSmoothMain(@builtin(global_invocation_id) id: vec3<u32>) {
  let index = id.x;
  if (index >= particleConfig.control.x) { return; }

  let generation = particleStates[index].velocityLife.w;
  let current = particleBaseColorForIndex(index);
  let previous = particleRenderColorsRW[index];
  let coefficient = clamp(particleConfig.renderParams.w, 0.0, 0.985);
  let generationChanged = abs(previous.w - generation) > 0.5;
  let smoothed = select(
    mix(current, previous.rgb, coefficient),
    current,
    generationChanged
  );
  particleRenderColorsRW[index] = vec4<f32>(smoothed, generation);
}

fn particleModeOpacity() -> f32 {
  let mode = particleRenderMode();
  if (mode == 0u) {
    return clamp(particleConfig.renderColor.a, 0.0, 1.0);
  }
  if (mode == 1u) {
    return clamp(particleConfig.renderVelocity.y, 0.0, 1.0);
  }
  if (mode == 2u) {
    return clamp(particleConfig.renderDirection.y, 0.0, 1.0);
  }
  if (mode == 3u) {
    return clamp(particleConfig.renderDelta.y, 0.0, 1.0);
  }
  if (mode == 4u) {
    return clamp(particleConfig.renderDensity.y, 0.0, 1.0);
  }
  if (mode == 6u) {
    return clamp(particleConfig.renderDelta.y, 0.0, 1.0);
  }
  return clamp(particleConfig.renderColor.a, 0.0, 1.0);
}

fn particleRenderPosition(index: u32) -> vec3<f32> {
  return particleRenderPositions[index].xyz;
}

fn particleHiddenClip() -> vec4<f32> {
  // WebGPU clip depth is 0..w. A negative z guarantees clipping without
  // collapsing rejected primitives onto a visible screen-space corner.
  return vec4<f32>(0.0, 0.0, -1.0, 1.0);
}

fn particleSplatTransmission(
  pixel: vec2<f32>,
  particleViewDepth: f32
) -> f32 {
  let outputSize = max(vec2<f32>(config.resolution), vec2<f32>(1.0));
  let uv = clamp(
    pixel / outputSize,
    vec2<f32>(0.0),
    vec2<f32>(0.999999)
  );

  let coverageDims = textureDimensions(splatCoverageTexture);
  let coverageCoord = clamp(
    vec2<i32>(uv * vec2<f32>(coverageDims)),
    vec2<i32>(0),
    vec2<i32>(coverageDims) - vec2<i32>(1)
  );
  let coverage = clamp(
    textureLoad(splatCoverageTexture, coverageCoord, 0).a,
    0.0,
    1.0
  );
  if (coverage <= 1.0 / 255.0) {
    return 1.0;
  }

  let surfaceDims = textureDimensions(splatParticleSurfaceTexture);
  let surfaceCoord = clamp(
    vec2<i32>(uv * vec2<f32>(surfaceDims)),
    vec2<i32>(0),
    vec2<i32>(surfaceDims) - vec2<i32>(1)
  );
  let surface = textureLoad(
    splatParticleSurfaceTexture,
    surfaceCoord,
    0
  );

  // The Gaussian surface stores premultiplied, source-over composited world
  // position in the same back-to-front order as visible Gaussian color.
  // Divide by alpha to recover the perceived surface position, then only
  // attenuate particles that are actually behind that surface.
  if (surface.a > 1.0 / 255.0) {
    let surfaceWorld = surface.rgb / max(surface.a, 1e-6);
    let surfaceViewDepth = dot(
      surfaceWorld - activeCamera.positionClearance.xyz,
      config.cameraForward.xyz
    );
    let tolerance = max(
      max(abs(particleViewDepth), abs(surfaceViewDepth)) * 0.0015,
      2e-4
    );
    if (
      surfaceViewDepth > 0.0 &&
      particleViewDepth <= surfaceViewDepth + tolerance
    ) {
      return 1.0;
    }
  }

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
  @location(8) renderColor: vec3<f32>,
  @location(9) graphNormal: vec3<f32>,
  @location(10) irradiance: f32,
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

  if ((particleConfig.control.w & 2u) == 0u || particleStates[instanceIndex].positionRadius.w <= 0.0) {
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
    hidden.renderColor = vec3<f32>(1.0);
    hidden.graphNormal = vec3<f32>(0.0, 1.0, 0.0);
    hidden.irradiance = 0.0;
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
  out.renderColor = particleSmoothedColorForIndex(instanceIndex);
  out.graphNormal = vec3<f32>(0.0, 1.0, 0.0);
  if (particleEffectEnabled(DIAGNOSTIC_NORMAL)) {
    out.graphNormal = particleGraphSurfaceNormal(instanceIndex);
  }
  out.irradiance = clamp(particleAgentState[instanceIndex].w, 0.0, 1.0);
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

fn particleFresnelSchlick(cosTheta: f32) -> f32 {
  let ior = max(particleConfig.lightMaterial.y, 1.0);
  let f0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
  return f0 + (1.0 - f0) * pow(1.0 - clamp(cosTheta, 0.0, 1.0), 5.0);
}

fn particlePbrLighting(
  baseColor: vec3<f32>,
  normal0: vec3<f32>,
  worldPosition: vec3<f32>,
  irradiance: f32,
  shadow: f32
) -> vec3<f32> {
  let normal = particleRenderSafeDirection(normal0);
  let lightDirection = particleRenderSafeDirection(
    config.light.xyz - worldPosition
  );
  let viewDirection = particleRenderSafeDirection(
    activeCamera.positionClearance.xyz - worldPosition
  );
  let halfVector = particleRenderSafeDirection(lightDirection + viewDirection);

  let NoL = max(dot(normal, lightDirection), 0.0);
  let NoV = max(dot(normal, viewDirection), 1e-4);
  let NoH = max(dot(normal, halfVector), 0.0);
  let VoH = max(dot(viewDirection, halfVector), 0.0);

  let perceptualRoughness = clamp(
    particleConfig.lightMaterial.x,
    0.045,
    1.0
  );
  let alpha = perceptualRoughness * perceptualRoughness;
  let alpha2 = alpha * alpha;
  let denom = max(
    NoH * NoH * (alpha2 - 1.0) + 1.0,
    1e-4
  );
  let D = alpha2 / (3.14159265 * denom * denom);

  let k = pow(perceptualRoughness + 1.0, 2.0) * 0.125;
  let Gv = NoV / max(NoV * (1.0 - k) + k, 1e-4);
  let Gl = NoL / max(NoL * (1.0 - k) + k, 1e-4);
  let F = particleFresnelSchlick(VoH);
  let specular =
    D * Gv * Gl * F /
    max(4.0 * NoV * max(NoL, 1e-4), 1e-4);

  let ambientLevel = clamp(particleConfig.lightMaterial.z, 0.0, 1.0);
  let lightScale =
    max(particleConfig.lightTransport.x, 0.0) *
    max(config.light.w, 0.0);
  let visibility = clamp(shadow, 0.0, 1.0);

  // Direct illumination has both reflected (specular) and transmitted
  // surface energy. Both are visibility-gated so "receive shadows" affects
  // the diffuse body of the particle material as well as the PBR highlight.
  let reflected =
    config.paletteA.rgb *
    specular *
    NoL *
    visibility *
    lightScale;
  let directDiffuse =
    baseColor *
    config.paletteA.rgb *
    ((1.0 - F) / 3.14159265) *
    NoL *
    visibility *
    lightScale;
  let scattered =
    baseColor *
    config.paletteA.rgb *
    clamp(irradiance, 0.0, 1.0) *
    lightScale;
  let ambient = baseColor * ambientLevel;
  return ambient + directDiffuse + reflected + scattered;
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
  var baseColor = in.renderColor;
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
  if ((particleConfig.control.w & 64u) != 0u) {
    color = particlePbrLighting(
      baseColor,
      worldNormal,
      surfacePosition,
      in.irradiance,
      shadow
    );
  }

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

  if (particleEffectEnabled(DIAGNOSTIC_POSITION)) {
    color = clamp(
      surfacePosition + vec3<f32>(0.5),
      vec3<f32>(0.0),
      vec3<f32>(1.0)
    );
  } else if (particleEffectEnabled(DIAGNOSTIC_NORMAL)) {
    color = in.graphNormal * 0.5 + vec3<f32>(0.5);
  }

  let transmission = particleSplatTransmission(in.position.xy, frontDepth);
  // Keep only a roughly one-pixel antialiasing fringe at the silhouette.
  // The old fixed 0.82..1.0 radial-squared fade covered nearly ten percent
  // of the radius and produced visible temporal shimmer under heavy overlap.
  let edgeAA = clamp(fwidth(r2) * 1.25, 0.001, 0.06);
  let coverage = 1.0 - smoothstep(1.0 - edgeAA, 1.0, r2);
  let alpha = coverage * particleModeOpacity() * transmission;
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
  @location(3) worldPosition: vec3<f32>,
  @location(4) normal: vec3<f32>,
  @location(5) irradiance: f32,
  @location(6) shadow: f32,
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
    hidden.worldPosition = vec3<f32>(0.0);
    hidden.normal = vec3<f32>(0.0, 1.0, 0.0);
    hidden.irradiance = 0.0;
    hidden.shadow = 1.0;
    return hidden;
  }

  let neighborCount = max(
    min(particleConfig.renderControl.x, PARTICLE_NEIGHBOR_SLOTS),
    1u
  );
  let sortedOrdinal = instanceIndex / neighborCount;
  if (sortedOrdinal >= particleConfig.control.x) {
    var hidden: EdgeOut;
    hidden.position = particleHiddenClip();
    hidden.alpha = 0.0;
    hidden.viewDepth = 0.0;
    hidden.color = vec3<f32>(1.0);
    hidden.worldPosition = vec3<f32>(0.0);
    hidden.normal = vec3<f32>(0.0, 1.0, 0.0);
    hidden.irradiance = 0.0;
    hidden.shadow = 1.0;
    return hidden;
  }
  let particleIndex = particleDepthOrder[
    particleConfig.control.x - 1u - sortedOrdinal
  ];
  let slot = instanceIndex % neighborCount;
  let neighbor =
    particleNeighbors[particleIndex * PARTICLE_NEIGHBOR_SLOTS + slot];

  var out: EdgeOut;
  if (
    particleIndex >= particleConfig.control.x ||
    neighbor == PARTICLE_EMPTY ||
    neighbor >= particleConfig.control.x ||
    neighbor <= particleIndex ||
    particleStates[particleIndex].positionRadius.w <= 0.0 ||
    particleStates[neighbor].positionRadius.w <= 0.0
  ) {
    out.position = particleHiddenClip();
    out.alpha = 0.0;
    out.viewDepth = 0.0;
    out.color = vec3<f32>(1.0);
    return out;
  }

  let particlePoint = particleRenderPosition(particleIndex);
  let neighborPoint = particleRenderPosition(neighbor);
  let edgeLength = length(neighborPoint - particlePoint);
  let maxEdgeLength = max(particleConfig.flow.x, 0.0);
  if (edgeLength > maxEdgeLength) {
    out.position = particleHiddenClip();
    out.alpha = 0.0;
    out.viewDepth = 0.0;
    out.color = vec3<f32>(1.0);
    return out;
  }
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
    mix(1.0, 0.45, smoothstep(0.05, 0.18, apparentRadius));
  out.alpha =
    clamp(particleConfig.capsuleVelocityActive.w, 0.0, 1.0)
    * proximityFade;

  out.color = particleSmoothedColorForIndex(endpointIndex);
  out.worldPosition = point;
  out.normal = particleGraphSurfaceNormal(endpointIndex);
  out.irradiance = clamp(particleAgentState[endpointIndex].w, 0.0, 1.0);
  out.shadow = 1.0;
  if ((particleConfig.control.w & 32u) != 0u) {
    out.shadow = clamp(particleShadowVisibility[endpointIndex], 0.0, 1.0);
  }
  if (particleEffectEnabled(DIAGNOSTIC_POSITION)) {
    out.color = clamp(
      point + vec3<f32>(0.5),
      vec3<f32>(0.0),
      vec3<f32>(1.0)
    );
  } else if (particleEffectEnabled(DIAGNOSTIC_NORMAL)) {
    out.color = out.normal * 0.5 + vec3<f32>(0.5);
  }
  return out;
}

@fragment
fn particleEdgeFragment(in: EdgeOut) -> @location(0) vec4<f32> {
  if (in.alpha <= 0.0 || particleOccluded(in.position.xy, in.viewDepth)) {
    discard;
  }
  var color = in.color;
  let diagnosticColor =
    particleEffectEnabled(DIAGNOSTIC_POSITION) ||
    particleEffectEnabled(DIAGNOSTIC_NORMAL);
  if ((particleConfig.control.w & 64u) != 0u && !diagnosticColor) {
    color = particlePbrLighting(
      color,
      in.normal,
      in.worldPosition,
      in.irradiance,
      in.shadow
    );
  }
  if (particleEffectEnabled(EFFECT_HAZE) && !diagnosticColor) {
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
  let transmission = particleSplatTransmission(in.position.xy, in.viewDepth);
  let alpha = in.alpha * particleModeOpacity() * transmission;
  if (alpha <= 1.0 / 255.0) { discard; }
  return vec4<f32>(color, alpha);
}
