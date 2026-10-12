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

@group(0) @binding(0) var splatColor: texture_2d<f32>;
@group(0) @binding(1) var<uniform> splatUniforms: SplatUniforms;
@group(0) @binding(2) var splatSampler: sampler;

struct CompositeVertexOut {
  @builtin(position) position: vec4<f32>,
};

@vertex
fn vertexMain(@builtin(vertex_index) vertexIndex: u32) -> CompositeVertexOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0)
  );
  var out: CompositeVertexOut;
  out.position = vec4<f32>(positions[vertexIndex], 0.0, 1.0);
  return out;
}

@fragment
fn fragmentMain(
  @builtin(position) position: vec4<f32>
) -> @location(0) vec4<f32> {
  let outputSize = max(
    splatUniforms.outputResolutionVoxel.xy,
    vec2<f32>(1.0)
  );
  let uv = clamp(
    position.xy / outputSize,
    vec2<f32>(0.0),
    vec2<f32>(1.0)
  );
  let color = textureSample(splatColor, splatSampler, uv);
  if (color.a <= 1.0 / 255.0) {
    discard;
  }
  return color;
}
