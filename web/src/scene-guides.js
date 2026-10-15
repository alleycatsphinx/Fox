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
  const buffer = device.createBuffer({
    label: "Scene Guides / Settings",
    size: 80,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  let bindGroup = null;
  function setDepthView(view) {
    bindGroup = device.createBindGroup({
      label: "Scene Guides / Bind Group",
      layout,
      entries: [
        {binding: 0, resource: {buffer: configBuffer}},
        {binding: 1, resource: {buffer: activeCameraBuffer}},
        {binding: 2, resource: {buffer}},
        {binding: 3, resource: view},
      ],
    });
  }
  function update(options, boundsMin, boundsMax) {
    if (!options.sceneCubeEnabled && !options.sceneGridEnabled) return;
    const data = new Float32Array(20);
    data.set([...options.sceneCubeColor.slice(0,3), 0.85], 0);
    data.set([...options.sceneGridColor.slice(0,3), 1], 4);
    data.set([options.sceneGridResolution, options.sceneGridFade, 0, 0], 8);
    data.set([...boundsMin.slice(0,3), 0], 12);
    data.set([...boundsMax.slice(0,3), 0], 16);
    device.queue.writeBuffer(buffer, 0, data);
  }
  function encode(encoder, targetView, options) {
    if ((!options.sceneCubeEnabled && !options.sceneGridEnabled) || !bindGroup || !targetView) return;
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
    pass.end();
  }
  return {setDepthView, update, encode, module};
}
