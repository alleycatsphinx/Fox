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

@group(0) @binding(0) var<uniform> config: Config;
@group(0) @binding(35) var<uniform> particleConfig: ParticleConfig;
@group(0) @binding(36) var<storage, read> particleStates: array<ParticleState>;
@group(0) @binding(39) var<storage, read> particleNeighbors: array<u32>;

struct ActiveCamera {
  positionClearance: vec4<f32>,
};

@group(0) @binding(30) var<uniform> activeCamera: ActiveCamera;
@group(0) @binding(40) var fieldDepthTexture: texture_2d<f32>;

const PARTICLE_NEIGHBOR_SLOTS: u32 = 8u;
const PARTICLE_EMPTY: u32 = 0xffffffffu;
const DIAGNOSTIC_REVERSE: u32 = 16384u;
const TAU: f32 = 6.283185307179586;

fn particleRenderMode() -> u32 {
  return (particleConfig.control.w >> 8u) & 3u;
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

fn projectParticle(position: vec3<f32>) -> vec4<f32> {
  let delta = position - activeCamera.positionClearance.xyz;
  let depth = dot(delta, config.cameraForward.xyz);
  if (depth <= max(config.nearPlane, 1e-5)) {
    return vec4<f32>(2.0, 2.0, 1.0, 1.0);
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
    hidden.position = vec4<f32>(2.0, 2.0, 1.0, 1.0);
    hidden.local = vec2<f32>(0.0);
    hidden.speed = 0.0;
    hidden.viewDepth = 0.0;
    hidden.worldRadius = 0.0;
    hidden.centerWorld = vec3<f32>(0.0);
    hidden.metric = 0.0;
    return hidden;
  }

  let state = particleStates[instanceIndex];
  let centerDepth = dot(
    state.positionRadius.xyz - activeCamera.positionClearance.xyz,
    config.cameraForward.xyz
  );
  let worldRadius = max(state.positionRadius.w, 1e-7);
  var clip = projectParticle(state.positionRadius.xyz);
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
  out.centerWorld = state.positionRadius.xyz;
  let mode = particleRenderMode();
  if (mode == 1u) {
    out.metric = particleDensity(instanceIndex);
  } else if (mode == 2u) {
    out.metric = length(state.velocityLife.xyz);
  } else if (mode == 3u) {
    out.metric = particleDirectionValue(state.velocityLife.xyz);
  } else {
    out.metric = 0.0;
  }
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

@fragment
fn particlePointFragment(in: PointOut) -> @location(0) vec4<f32> {
  let r2 = dot(in.local, in.local);
  if (r2 > 1.0 || in.viewDepth <= 0.0) { discard; }

  let sphereZ = sqrt(max(1.0 - r2, 0.0));
  let frontDepth = in.viewDepth - sphereZ * in.worldRadius;
  if (particleOccluded(in.position.xy, frontDepth)) { discard; }

  let worldNormal = normalize(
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
  let lightDirection = toLight / max(length(toLight), 1e-6);
  let diffuse = max(dot(worldNormal, lightDirection), 0.0);
  let rim = pow(max(1.0 - sphereZ, 0.0), 2.0);
  let mode = particleRenderMode();
  var baseColor = vec3<f32>(1.0);
  if (mode != 0u) {
    baseColor = particleDiagnosticGradient(in.metric);
  }
  let color = baseColor * (0.28 + 0.72 * diffuse + 0.18 * rim);
  let alpha = smoothstep(1.0, 0.82, r2) * 0.95;
  return vec4<f32>(color, alpha);
}

struct EdgeOut {
  @builtin(position) position: vec4<f32>,
  @location(0) alpha: f32,
  @location(1) viewDepth: f32,
};

@vertex
fn particleEdgeVertex(
  @builtin(vertex_index) vertexIndex: u32,
  @builtin(instance_index) instanceIndex: u32
) -> EdgeOut {
  if ((particleConfig.control.w & 4u) == 0u) {
    var hidden: EdgeOut;
    hidden.position = vec4<f32>(2.0, 2.0, 1.0, 1.0);
    hidden.alpha = 0.0;
    hidden.viewDepth = 0.0;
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
    out.position = vec4<f32>(2.0, 2.0, 1.0, 1.0);
    out.alpha = 0.0;
    out.viewDepth = 0.0;
    return out;
  }

  let particlePoint = particleStates[particleIndex].positionRadius.xyz;
  let neighborPoint = particleStates[neighbor].positionRadius.xyz;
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
    out.position = vec4<f32>(2.0, 2.0, 1.0, 1.0);
    out.alpha = 0.0;
    out.viewDepth = 0.0;
    return out;
  }

  let useParticle = vertexIndex == 0u;
  let point = select(neighborPoint, particlePoint, useParticle);
  out.position = projectParticle(point);
  out.alpha = 0.22;
  out.viewDepth = select(neighborDepth, particleDepth, useParticle);
  return out;
}

@fragment
fn particleEdgeFragment(in: EdgeOut) -> @location(0) vec4<f32> {
  if (in.alpha <= 0.0 || particleOccluded(in.position.xy, in.viewDepth)) {
    discard;
  }
  let alpha = in.alpha;
  return vec4<f32>(vec3<f32>(1.0), alpha);
}
