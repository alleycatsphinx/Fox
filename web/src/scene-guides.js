import { emissionFrame } from "./particles.js";
// GPU-native scene guides. Runs after field, before splats, particles and fluids.
const GUIDE_WGSL = `
struct CameraConfig {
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
};
struct ActiveCamera { positionClearance: vec4<f32> };
struct GuideData {
  cubeTint: vec4<f32>,
  gridTint: vec4<f32>,
  gridParams: vec4<f32>,
  boundsMin: vec4<f32>,
  boundsMax: vec4<f32>,
  volumeOriginMode: vec4<f32>,
  volumeAxisX: vec4<f32>,
  volumeAxisY: vec4<f32>,
  volumeAxisZ: vec4<f32>,
  volumeTint: vec4<f32>,
};
@group(0) @binding(0) var<uniform> config: CameraConfig;
@group(0) @binding(1) var<uniform> activeCamera: ActiveCamera;
@group(0) @binding(2) var<uniform> guides: GuideData;
@group(0) @binding(3) var opaqueDepth: texture_2d<f32>;

struct GridVertex {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
};
@vertex
fn gridVertex(@builtin(vertex_index) id: u32) -> GridVertex {
  let positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -3.0),
    vec2<f32>(-1.0, 1.0),
    vec2<f32>(3.0, 1.0)
  );
  var out: GridVertex;
  out.position = vec4<f32>(positions[id], 0.0, 1.0);
  out.uv = positions[id];
  return out;
}
fn nearestDepth(position: vec4<f32>) -> f32 {
  let dimensions = textureDimensions(opaqueDepth);
  let coord = clamp(vec2<i32>(position.xy), vec2<i32>(0), vec2<i32>(dimensions) - vec2<i32>(1));
  return textureLoad(opaqueDepth, coord, 0).x;
}
@fragment
fn gridFragment(in: GridVertex) -> @location(0) vec4<f32> {
  let halfFov = tan(config.fovY * 0.5);
  let aspect = f32(config.resolution.x) / max(f32(config.resolution.y), 1.0);
  let direction = normalize(config.cameraForward.xyz
    + config.cameraRight.xyz * (in.uv.x * aspect * halfFov)
    + config.cameraUp.xyz * (in.uv.y * halfFov));
  let origin = activeCamera.positionClearance.xyz;
  let denominator = select(-1e-7, 1e-7, direction.y >= 0.0);
  let t = (-0.5 - origin.y) / select(direction.y, denominator, abs(direction.y) < 1e-7);
  let world = origin + direction * t;

  // Evaluate derivatives before any non-uniform flow control.
  let coords = world.xz * max(guides.gridParams.x, 1.0);
  let pixelFootprint = max(fwidth(coords), vec2<f32>(1e-4));
  let cell = abs(coords - round(coords));
  let axisLines = vec2<f32>(1.0) - smoothstep(vec2<f32>(0.0), pixelFootprint * 0.85, cell);
  let width = max(axisLines.x, axisLines.y);

  let radius = length(world.xz);
  let tFade = clamp((radius - 0.7071067811865476) / max(guides.gridParams.y, 0.001), 0.0, 1.0);
  let fade = 1.0 - tFade * tFade * (3.0 - 2.0 * tFade);
  let viewDepth = dot(world - origin, config.cameraForward.xyz);
  if (t <= 0.0 || viewDepth <= 0.0 || viewDepth > nearestDepth(in.position) + 0.0005) { discard; }
  let alpha = 0.72 * width * fade * guides.gridTint.a;
  if (alpha < 0.003) { discard; }
  return vec4<f32>(guides.gridTint.rgb, alpha);
}
struct LineVertex {
  @builtin(position) position: vec4<f32>,
  @location(0) viewDepth: f32,
};
const EDGES = array<vec2<u32>,12>(
  vec2<u32>(0u,1u),vec2<u32>(2u,3u),vec2<u32>(4u,5u),vec2<u32>(6u,7u),
  vec2<u32>(0u,2u),vec2<u32>(1u,3u),vec2<u32>(4u,6u),vec2<u32>(5u,7u),
  vec2<u32>(0u,4u),vec2<u32>(1u,5u),vec2<u32>(2u,6u),vec2<u32>(3u,7u)
);
@vertex
fn boundsVertex(@builtin(vertex_index) vertexIndex: u32) -> LineVertex {
  let edge = EDGES[vertexIndex / 2u];
  let corner = select(edge.x, edge.y, (vertexIndex & 1u) == 1u);
  let selector = vec3<f32>(f32(corner & 1u), f32((corner >> 1u) & 1u), f32((corner >> 2u) & 1u));
  let world = mix(guides.boundsMin.xyz, guides.boundsMax.xyz, selector);
  let relative = world - activeCamera.positionClearance.xyz;
  let z = dot(relative, config.cameraForward.xyz);
  let halfFov = tan(config.fovY * 0.5);
  let aspect = f32(config.resolution.x) / max(f32(config.resolution.y), 1.0);
  var out: LineVertex;
  // Homogeneous clipping correctly clips edges intersecting the camera plane.
  out.position = vec4<f32>(
    dot(relative, config.cameraRight.xyz) / (halfFov * aspect),
    dot(relative, config.cameraUp.xyz) / halfFov,
    z * 0.5, z
  );
  out.viewDepth = z;
  return out;
}
// The same oriented/scaled basis is used by the particle GPU emitter and
// collector. Shape 0 is a box; 1 and 2 are ellipsoid/camera volumes.
@vertex
fn particleVolumeVertex(@builtin(vertex_index) vertexIndex: u32) -> LineVertex {
  var local = vec3<f32>(0.0);
  if (guides.volumeOriginMode.w < 0.5) {
    let edge = EDGES[vertexIndex / 2u];
    let corner = select(edge.x, edge.y, (vertexIndex & 1u) == 1u);
    local = vec3<f32>(
      f32(corner & 1u) * 2.0 - 1.0,
      f32((corner >> 1u) & 1u) * 2.0 - 1.0,
      f32((corner >> 2u) & 1u) * 2.0 - 1.0);
  } else {
    let circle = vertexIndex / 64u;
    let segment = (vertexIndex % 64u) / 2u;
    let end = vertexIndex & 1u;
    let angle = (f32(segment + end) / 32.0) * 6.283185307179586;
    let c = cos(angle);
    let sn = sin(angle);
    if (circle == 0u) {
      local = vec3<f32>(c, sn, 0.0);
    } else if (circle == 1u) {
      local = vec3<f32>(0.0, c, sn);
    } else {
      local = vec3<f32>(sn, 0.0, c);
    }
  }
  let world = guides.volumeOriginMode.xyz +
    guides.volumeAxisX.xyz * local.x +
    guides.volumeAxisY.xyz * local.y +
    guides.volumeAxisZ.xyz * local.z;
  let relative = world - activeCamera.positionClearance.xyz;
  let z = dot(relative, config.cameraForward.xyz);
  let halfFov = tan(config.fovY * 0.5);
  let aspect = f32(config.resolution.x) / max(f32(config.resolution.y), 1.0);
  var out: LineVertex;
  out.position = vec4<f32>(
    dot(relative, config.cameraRight.xyz) / (halfFov * aspect),
    dot(relative, config.cameraUp.xyz) / halfFov,
    z * 0.5, z
  );
  out.viewDepth = z;
  return out;
}
@fragment
fn particleVolumeFragment(in: LineVertex) -> @location(0) vec4<f32> {
  if (in.viewDepth <= max(config.nearPlane, 0.00001) ||
      in.viewDepth > nearestDepth(in.position) + 0.0005) { discard; }
  return guides.volumeTint;
}
@fragment
fn boundsFragment(in: LineVertex) -> @location(0) vec4<f32> {
  if (in.viewDepth <= max(config.nearPlane, 0.00001) ||
      in.viewDepth > nearestDepth(in.position) + 0.0005) { discard; }
  return guides.cubeTint;
}
`;

export function createGpuSceneGuides(device, configBuffer, activeCameraBuffer) {
  const module = device.createShaderModule({ label: "Fox / Scene Guides", code: GUIDE_WGSL });
  const shaderStages = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const layout = device.createBindGroupLayout({
    label: "Scene Guides / Bind Layout",
    entries: [
      { binding: 0, visibility: shaderStages, buffer: {type: "uniform"} },
      { binding: 1, visibility: shaderStages, buffer: {type: "uniform"} },
      { binding: 2, visibility: shaderStages, buffer: {type: "uniform"} },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: {sampleType: "unfilterable-float"} },
    ],
  });
  const pipelineLayout = device.createPipelineLayout({bindGroupLayouts: [layout]});
  const blend = {
    color: {srcFactor:"src-alpha", dstFactor:"one-minus-src-alpha", operation:"add"},
    alpha: {srcFactor:"one", dstFactor:"one-minus-src-alpha", operation:"add"},
  };
  const target = [{ format: "rgba8unorm", blend }];
  const gridPipeline = device.createRenderPipeline({
    label: "Scene Guides / Grid",
    layout: pipelineLayout,
    vertex: {module, entryPoint: "gridVertex"},
    fragment: {module, entryPoint: "gridFragment", targets: target},
    primitive: {topology: "triangle-list"},
  });
  const cubePipeline = device.createRenderPipeline({
    label: "Scene Guides / Bounds",
    layout: pipelineLayout,
    vertex: {module, entryPoint: "boundsVertex"},
    fragment: {module, entryPoint: "boundsFragment", targets: target},
    primitive: {topology: "line-list"},
  });
  const volumePipeline = device.createRenderPipeline({
    label: "Scene Guides / Particle Volume Bounds",
    layout: pipelineLayout,
    vertex: {module, entryPoint: "particleVolumeVertex"},
    fragment: {module, entryPoint: "particleVolumeFragment", targets: target},
    primitive: {topology: "line-list"},
  });
  const guideUsage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
  const buffer = device.createBuffer({ label: "Scene Guides / Settings", size: 160, usage: guideUsage });
  const emitterBuffer = device.createBuffer({ label: "Scene Guides / Emitter", size: 160, usage: guideUsage });
  const collectorBuffer = device.createBuffer({ label: "Scene Guides / Collector", size: 160, usage: guideUsage });
  let bindGroup = null;
  let emitterBindGroup = null;
  let collectorBindGroup = null;
  const makeBindGroup = (view, settings, label) => device.createBindGroup({
    label, layout, entries: [
      {binding:0, resource:{buffer:configBuffer}},
      {binding:1, resource:{buffer:activeCameraBuffer}},
      {binding:2, resource:{buffer:settings}},
      {binding:3, resource:view},
    ],
  });
  function setDepthView(view) {
    bindGroup = makeBindGroup(view, buffer, "Scene Guides / Bind Group");
    emitterBindGroup = makeBindGroup(view, emitterBuffer, "Scene Guides / Emitter Bind Group");
    collectorBindGroup = makeBindGroup(view, collectorBuffer, "Scene Guides / Collector Bind Group");
  }
  let emitterVertexCount = 0;
  let collectorVertexCount = 0;
  function update(options, boundsMin, boundsMax, cameraPosition = [0,0,0], mouseRay = [0,0,-1]) {
    emitterVertexCount = options.particleEmitterShowBounds ? (options.particleEmitterShape === 0 ? 24 : 192) : 0;
    collectorVertexCount = options.particleCollectorShowBounds ? (options.particleCollectorShape === 0 ? 24 : 192) : 0;
    if (!options.sceneCubeEnabled && !options.sceneGridEnabled &&
        !emitterVertexCount && !collectorVertexCount) return;
    const base = new Float32Array(40);
    base.set([...options.sceneCubeColor.slice(0,3), 0.85], 0);
    base.set([...options.sceneGridColor.slice(0,3), 1], 4);
    base.set([options.sceneGridResolution, options.sceneGridFade, 0, 0], 8);
    base.set([...boundsMin.slice(0,3), 0], 12);
    base.set([...boundsMax.slice(0,3), 0], 16);
    device.queue.writeBuffer(buffer, 0, base);
    function uploadVolume(targetBuffer, shape, transform, mouse, color) {
      const frame = emissionFrame(shape, transform, cameraPosition, mouseRay, mouse);
      const data = new Float32Array(base);
      data.set([...frame.origin, shape], 20);
      for (let i = 0; i < 3; i++) data.set([...frame.scaled[i], 0], 24 + i * 4);
      data.set(color, 36);
      device.queue.writeBuffer(targetBuffer, 0, data);
    }
    if (emitterVertexCount) {
      uploadVolume(emitterBuffer, options.particleEmitterShape, {
        position: options.particleEmitterPosition,
        rotation: options.particleEmitterRotation,
        scale: options.particleEmitterScale,
      }, {
        position: options.particleEmitterMousePosition,
        rotation: options.particleEmitterMouseRotation,
        scale: options.particleEmitterMouseScale,
      }, [0.18, 0.95, 0.95, 0.85]);
    }
    if (collectorVertexCount) {
      uploadVolume(collectorBuffer, options.particleCollectorShape, {
        position: options.particleCollectorPosition,
        rotation: options.particleCollectorRotation,
        scale: options.particleCollectorScale,
      }, null, [1.0, 0.55, 0.2, 0.85]);
    }
  }
  function encode(encoder, targetView, options) {
    if ((!options.sceneCubeEnabled && !options.sceneGridEnabled &&
        !emitterVertexCount && !collectorVertexCount) || !bindGroup || !targetView) return;
    const pass = encoder.beginRenderPass({
      label: "Scene Guides / Depth Composite",
      colorAttachments: [{view:targetView, loadOp:"load", storeOp:"store"}],
    });
    pass.setBindGroup(0, bindGroup);
    if (options.sceneGridEnabled) {
      pass.setPipeline(gridPipeline);
      pass.draw(3);
    }
    if (options.sceneCubeEnabled) {
      pass.setPipeline(cubePipeline);
      pass.draw(24);
    }
    if (emitterVertexCount && emitterBindGroup) {
      pass.setPipeline(volumePipeline);
      pass.setBindGroup(0, emitterBindGroup);
      pass.draw(emitterVertexCount);
    }
    if (collectorVertexCount && collectorBindGroup) {
      pass.setPipeline(volumePipeline);
      pass.setBindGroup(0, collectorBindGroup);
      pass.draw(collectorVertexCount);
    }
    pass.end();
  }
  return {setDepthView, update, encode, module};
}
