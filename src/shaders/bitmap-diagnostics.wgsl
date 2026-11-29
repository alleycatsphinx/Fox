struct BitmapConfig {
  control: vec4<u32>,
  viewport: vec4<f32>,
  cameraPosition: vec4<f32>,
  cameraForward: vec4<f32>,
  cameraRight: vec4<f32>,
  cameraUp: vec4<f32>,
  params: vec4<f32>,
};

struct ParticleState {
  positionRadius: vec4<f32>,
  velocityLife: vec4<f32>,
};

@group(0) @binding(0) var<uniform> bitmapConfig: BitmapConfig;
@group(0) @binding(1) var<storage, read> particleStates: array<ParticleState>;
@group(0) @binding(2) var<storage, read> particleNeighbors: array<u32>;
@group(0) @binding(3) var<storage, read_write> visibleParticleIdsRW: array<u32>;
@group(0) @binding(4) var<storage, read> visibleParticleIds: array<u32>;
@group(0) @binding(5) var<storage, read_write> visibleParticleCount: atomic<u32>;
@group(0) @binding(6) var<storage, read_write> labelTextWordsRW: array<u32>;
@group(0) @binding(7) var<storage, read> labelTextWords: array<u32>;

const BITMAP_NEIGHBOR_SLOTS: u32 = 24u;
const BITMAP_EMPTY: u32 = 0xffffffffu;
const BITMAP_MAX_LABELS: u32 = 4096u;
const BITMAP_TEXT_COLUMNS: u32 = 16u;
const BITMAP_TEXT_ROWS: u32 = 25u;
const BITMAP_WORDS_PER_ROW: u32 = 4u;
const BITMAP_WORDS_PER_LABEL: u32 = 100u;
const BITMAP_CELL_WIDTH: u32 = 6u;
const BITMAP_CELL_HEIGHT: u32 = 8u;
const BITMAP_LABEL_WIDTH: f32 = 96.0;
const BITMAP_LABEL_HEIGHT: f32 = 200.0;
const ASCII_SPACE: u32 = 32u;
const ASCII_DASH: u32 = 45u;
const ASCII_DOT: u32 = 46u;
const ASCII_ZERO: u32 = 48u;

const FONT_BITMAPS = array<vec2<u32>, 96>(
  vec2<u32>(0x00000000u, 0x00000000u), vec2<u32>(0x08421004u, 0x00000001u), vec2<u32>(0x94A00000u, 0x00000002u), vec2<u32>(0xBEA57D40u, 0x00000002u),
  vec2<u32>(0x3C5751E4u, 0x00000001u), vec2<u32>(0xD6413580u, 0x00000004u), vec2<u32>(0x92515536u, 0x00000001u), vec2<u32>(0x08200000u, 0x00000001u),
  vec2<u32>(0x08210888u, 0x00000002u), vec2<u32>(0x88842082u, 0x00000000u), vec2<u32>(0x2AEFBAA0u, 0x00000000u), vec2<u32>(0x084F9080u, 0x00000000u),
  vec2<u32>(0x00003082u, 0x00000000u), vec2<u32>(0x000F8000u, 0x00000000u), vec2<u32>(0x0000018Cu, 0x00000000u), vec2<u32>(0x10410400u, 0x00000004u),
  vec2<u32>(0xA39ACE2Eu, 0x00000003u), vec2<u32>(0x0C42108Eu, 0x00000001u), vec2<u32>(0xA304105Fu, 0x00000003u), vec2<u32>(0xE107420Fu, 0x00000003u),
  vec2<u32>(0x18A4FD08u, 0x00000002u), vec2<u32>(0xC217C20Fu, 0x00000007u), vec2<u32>(0x8217C62Eu, 0x00000003u), vec2<u32>(0xE0820842u, 0x00000007u),
  vec2<u32>(0xA317462Eu, 0x00000003u), vec2<u32>(0xA31F420Eu, 0x00000003u), vec2<u32>(0x18C03180u, 0x00000000u), vec2<u32>(0x18C03082u, 0x00000000u),
  vec2<u32>(0x08208888u, 0x00000002u), vec2<u32>(0x01F07C00u, 0x00000000u), vec2<u32>(0x88882082u, 0x00000000u), vec2<u32>(0xA3041004u, 0x00000003u),
  vec2<u32>(0xA3DAF43Eu, 0x00000003u), vec2<u32>(0xA31FC631u, 0x00000003u), vec2<u32>(0xE317C62Fu, 0x00000003u), vec2<u32>(0x8210843Eu, 0x00000007u),
  vec2<u32>(0xE318C62Fu, 0x00000003u), vec2<u32>(0xC217843Fu, 0x00000007u), vec2<u32>(0xC2178421u, 0x00000007u), vec2<u32>(0x821EC63Eu, 0x00000007u),
  vec2<u32>(0x631FC631u, 0x00000004u), vec2<u32>(0x8842108Eu, 0x00000003u), vec2<u32>(0x10842126u, 0x00000007u), vec2<u32>(0x52519531u, 0x00000004u),
  vec2<u32>(0x4210843Fu, 0x00000000u), vec2<u32>(0x775AC631u, 0x00000004u), vec2<u32>(0x675CC631u, 0x00000004u), vec2<u32>(0xA318C62Eu, 0x00000003u),
  vec2<u32>(0xE3178421u, 0x00000003u), vec2<u32>(0xA318D536u, 0x00000003u), vec2<u32>(0xE3179531u, 0x00000003u), vec2<u32>(0x8217420Fu, 0x00000007u),
  vec2<u32>(0xC8421084u, 0x00000007u), vec2<u32>(0x6318C62Eu, 0x00000004u), vec2<u32>(0x6318C544u, 0x00000004u), vec2<u32>(0x631AD6AAu, 0x00000004u),
  vec2<u32>(0x62A22A31u, 0x00000004u), vec2<u32>(0x62A21084u, 0x00000004u), vec2<u32>(0xE082083Fu, 0x00000007u), vec2<u32>(0x8421084Eu, 0x00000003u),
  vec2<u32>(0x44444000u, 0x00000000u), vec2<u32>(0x9084210Eu, 0x00000003u), vec2<u32>(0x15100000u, 0x00000001u), vec2<u32>(0x0000001Fu, 0x00000000u),
  vec2<u32>(0x88800000u, 0x00000000u), vec2<u32>(0x00E87A3Eu, 0x00000000u), vec2<u32>(0x42D9C62Fu, 0x00000000u), vec2<u32>(0x01E0843Eu, 0x00000000u),
  vec2<u32>(0x216CC63Eu, 0x00000004u), vec2<u32>(0x00E8FC2Eu, 0x00000000u), vec2<u32>(0x24238842u, 0x00000003u), vec2<u32>(0x3D18FA0Eu, 0x00000000u),
  vec2<u32>(0x42D9C631u, 0x00000000u), vec2<u32>(0x0062108Eu, 0x00000001u), vec2<u32>(0x00C42126u, 0x00000002u), vec2<u32>(0x42928CA9u, 0x00000000u),
  vec2<u32>(0x8842108Eu, 0x00000001u), vec2<u32>(0x00BAD6B5u, 0x00000000u), vec2<u32>(0x00D9C631u, 0x00000000u), vec2<u32>(0x00E8C62Eu, 0x00000000u),
  vec2<u32>(0x00F8BC21u, 0x00000000u), vec2<u32>(0x016CFA10u, 0x00000000u), vec2<u32>(0x00D98421u, 0x00000000u), vec2<u32>(0x01E0BA0Fu, 0x00000000u),
  vec2<u32>(0x84710A4Cu, 0x00000000u), vec2<u32>(0x0118C736u, 0x00000000u), vec2<u32>(0x0118C544u, 0x00000000u), vec2<u32>(0x0118D6AAu, 0x00000000u),
  vec2<u32>(0x01151151u, 0x00000000u), vec2<u32>(0x0118FA0Eu, 0x00000000u), vec2<u32>(0x01F4105Fu, 0x00000000u), vec2<u32>(0x08411088u, 0x00000002u),
  vec2<u32>(0x08421084u, 0x00000001u), vec2<u32>(0x88441082u, 0x00000000u), vec2<u32>(0x01268000u, 0x00000000u), vec2<u32>(0xE358D63Fu, 0x00000007u),
);

fn bitmapGlyphForAscii(code: u32) -> vec2<u32> {
  if (code >= 32u && code <= 126u) {
    return FONT_BITMAPS[code - 32u];
  }
  return FONT_BITMAPS[95u];
}

fn bitmapPixel(glyph: vec2<u32>, x: u32, y: u32) -> bool {
  if (x >= 5u || y >= 7u) {
    return false;
  }
  let bitIndex = x + (6u - y) * 5u;
  if (bitIndex < 32u) {
    return ((glyph.x >> bitIndex) & 1u) != 0u;
  }
  return ((glyph.y >> (bitIndex - 32u)) & 1u) != 0u;
}

fn bitmapProject(position: vec3<f32>) -> vec3<f32> {
  let delta = position - bitmapConfig.cameraPosition.xyz;
  let depth = dot(delta, bitmapConfig.cameraForward.xyz);
  if (depth <= 1e-5) {
    return vec3<f32>(2.0, 2.0, depth);
  }
  let tanY = max(tan(bitmapConfig.viewport.z * 0.5), 1e-6);
  let viewX = dot(delta, bitmapConfig.cameraRight.xyz);
  let viewY = dot(delta, bitmapConfig.cameraUp.xyz);
  return vec3<f32>(
    viewX / (depth * tanY * max(bitmapConfig.viewport.w, 1e-6)),
    viewY / (depth * tanY),
    depth
  );
}

fn bitmapPow10(power: u32) -> u32 {
  switch power {
    case 0u: { return 1u; }
    case 1u: { return 10u; }
    case 2u: { return 100u; }
    case 3u: { return 1000u; }
    case 4u: { return 10000u; }
    default: { return 100000u; }
  }
}

fn bitmapDigitAt(value: u32, column: u32) -> u32 {
  let clamped = min(value, 999999u);
  let power = 5u - min(column, 5u);
  return ASCII_ZERO + (clamped / bitmapPow10(power)) % 10u;
}

fn bitmapDistanceCharacter(scaled: u32, column: u32) -> u32 {
  let clamped = min(scaled, 99999u);
  let integer = min(clamped / 10000u, 9u);
  let fraction = clamped % 10000u;
  switch column {
    case 0u: { return ASCII_ZERO + integer; }
    case 1u: { return ASCII_DOT; }
    case 2u: { return ASCII_ZERO + (fraction / 1000u) % 10u; }
    case 3u: { return ASCII_ZERO + (fraction / 100u) % 10u; }
    case 4u: { return ASCII_ZERO + (fraction / 10u) % 10u; }
    default: { return ASCII_ZERO + fraction % 10u; }
  }
}

fn bitmapPack4(a: u32, b: u32, c: u32, d: u32) -> u32 {
  return
    (a & 0xffu) |
    ((b & 0xffu) << 8u) |
    ((c & 0xffu) << 16u) |
    ((d & 0xffu) << 24u);
}

fn bitmapWriteRow(
  labelIndex: u32,
  row: u32,
  w0: u32,
  w1: u32,
  w2: u32,
  w3: u32
) {
  let base =
    labelIndex * BITMAP_WORDS_PER_LABEL +
    row * BITMAP_WORDS_PER_ROW;
  labelTextWordsRW[base + 0u] = w0;
  labelTextWordsRW[base + 1u] = w1;
  labelTextWordsRW[base + 2u] = w2;
  labelTextWordsRW[base + 3u] = w3;
}

fn bitmapWriteHeader(labelIndex: u32, particleIndex: u32) {
  bitmapWriteRow(
    labelIndex,
    0u,
    bitmapPack4(
      80u,
      ASCII_SPACE,
      bitmapDigitAt(particleIndex, 0u),
      bitmapDigitAt(particleIndex, 1u)
    ),
    bitmapPack4(
      bitmapDigitAt(particleIndex, 2u),
      bitmapDigitAt(particleIndex, 3u),
      bitmapDigitAt(particleIndex, 4u),
      bitmapDigitAt(particleIndex, 5u)
    ),
    bitmapPack4(ASCII_SPACE, ASCII_SPACE, ASCII_SPACE, ASCII_SPACE),
    bitmapPack4(ASCII_SPACE, ASCII_SPACE, ASCII_SPACE, ASCII_SPACE)
  );
}

fn bitmapWriteNeighborRow(
  labelIndex: u32,
  particleIndex: u32,
  slot: u32
) {
  let neighbor =
    particleNeighbors[particleIndex * BITMAP_NEIGHBOR_SLOTS + slot];
  let valid =
    neighbor != BITMAP_EMPTY &&
    neighbor < bitmapConfig.control.z &&
    particleStates[neighbor].positionRadius.w > 0.0;

  let d0 = select(ASCII_DASH, bitmapDigitAt(neighbor, 0u), valid);
  let d1 = select(ASCII_DASH, bitmapDigitAt(neighbor, 1u), valid);
  let d2 = select(ASCII_DASH, bitmapDigitAt(neighbor, 2u), valid);
  let d3 = select(ASCII_DASH, bitmapDigitAt(neighbor, 3u), valid);
  let d4 = select(ASCII_DASH, bitmapDigitAt(neighbor, 4u), valid);
  let d5 = select(ASCII_DASH, bitmapDigitAt(neighbor, 5u), valid);

  var distanceScaled = 0u;
  if (valid) {
    let distance = length(
      particleStates[neighbor].positionRadius.xyz -
      particleStates[particleIndex].positionRadius.xyz
    );
    distanceScaled = u32(
      round(clamp(distance, 0.0, 9.9999) * 10000.0)
    );
  }

  let m0 = select(ASCII_DASH, bitmapDistanceCharacter(distanceScaled, 0u), valid);
  let m1 = select(ASCII_DASH, bitmapDistanceCharacter(distanceScaled, 1u), valid);
  let m2 = select(ASCII_DASH, bitmapDistanceCharacter(distanceScaled, 2u), valid);
  let m3 = select(ASCII_DASH, bitmapDistanceCharacter(distanceScaled, 3u), valid);
  let m4 = select(ASCII_DASH, bitmapDistanceCharacter(distanceScaled, 4u), valid);
  let m5 = select(ASCII_DASH, bitmapDistanceCharacter(distanceScaled, 5u), valid);

  bitmapWriteRow(
    labelIndex,
    slot + 1u,
    bitmapPack4(
      ASCII_ZERO + (slot / 10u) % 10u,
      ASCII_ZERO + slot % 10u,
      ASCII_SPACE,
      d0
    ),
    bitmapPack4(d1, d2, d3, d4),
    bitmapPack4(d5, ASCII_SPACE, m0, m1),
    bitmapPack4(m2, m3, m4, m5)
  );
}

fn bitmapReserveLabel() -> u32 {
  loop {
    let current = atomicLoad(&visibleParticleCount);
    if (
      current >= BITMAP_MAX_LABELS ||
      current >= bitmapConfig.control.w
    ) {
      return BITMAP_MAX_LABELS;
    }
    let reserved = atomicCompareExchangeWeak(
      &visibleParticleCount,
      current,
      current + 1u
    );
    if (reserved.exchanged) {
      return current;
    }
  }
}

@compute @workgroup_size(64)
fn bitmapCollectVisibleMain(@builtin(global_invocation_id) gid: vec3<u32>) {
  let particleIndex = gid.x;
  if (
    particleIndex >= bitmapConfig.control.z ||
    bitmapConfig.control.y == 0u
  ) {
    return;
  }

  let state = particleStates[particleIndex];
  if (state.positionRadius.w <= 0.0) {
    return;
  }

  let delta = state.positionRadius.xyz - bitmapConfig.cameraPosition.xyz;
  let drawDistance = max(bitmapConfig.params.x, 0.0);
  if (dot(delta, delta) > drawDistance * drawDistance) {
    return;
  }

  let projected = bitmapProject(state.positionRadius.xyz);
  if (
    projected.z <= 1e-5 ||
    abs(projected.x) > 1.15 ||
    abs(projected.y) > 1.15
  ) {
    return;
  }

  let labelIndex = bitmapReserveLabel();
  if (labelIndex >= BITMAP_MAX_LABELS) {
    return;
  }

  visibleParticleIdsRW[labelIndex] = particleIndex;
  bitmapWriteHeader(labelIndex, particleIndex);
  for (var slot = 0u; slot < BITMAP_NEIGHBOR_SLOTS; slot += 1u) {
    bitmapWriteNeighborRow(labelIndex, particleIndex, slot);
  }
}

struct BitmapQuadOut {
  @builtin(position) position: vec4<f32>,
  @location(0) local: vec2<f32>,
  @location(1) @interpolate(flat) labelIndex: u32,
};

@vertex
fn bitmapNeighborhoodVertex(
  @builtin(vertex_index) vertexIndex: u32,
  @builtin(instance_index) instanceIndex: u32
) -> BitmapQuadOut {
  let corners = array<vec2<f32>, 4>(
    vec2<f32>(0.0, 0.0),
    vec2<f32>(1.0, 0.0),
    vec2<f32>(0.0, 1.0),
    vec2<f32>(1.0, 1.0)
  );
  let particleIndex = visibleParticleIds[instanceIndex];
  let projected = bitmapProject(
    particleStates[particleIndex].positionRadius.xyz
  );
  let corner = corners[vertexIndex];
  let scale = max(bitmapConfig.params.y, 0.25);
  let viewport = max(
    bitmapConfig.viewport.xy,
    vec2<f32>(1.0)
  );
  let labelSize = vec2<f32>(
    BITMAP_LABEL_WIDTH * scale,
    BITMAP_LABEL_HEIGHT * scale
  );
  let xOffset = 5.0 * scale + corner.x * labelSize.x;
  let yOffset = labelSize.y * 0.5 - corner.y * labelSize.y;

  var out: BitmapQuadOut;
  out.position = vec4<f32>(
    projected.xy + vec2<f32>(
      xOffset * 2.0 / viewport.x,
      yOffset * 2.0 / viewport.y
    ),
    0.0,
    1.0
  );
  out.local = corner;
  out.labelIndex = instanceIndex;
  return out;
}

fn bitmapPackedCharacter(
  labelIndex: u32,
  row: u32,
  column: u32
) -> u32 {
  let wordIndex =
    labelIndex * BITMAP_WORDS_PER_LABEL +
    row * BITMAP_WORDS_PER_ROW +
    column / 4u;
  let packed = labelTextWords[wordIndex];
  return (packed >> ((column & 3u) * 8u)) & 0xffu;
}

@fragment
fn bitmapNeighborhoodFragment(
  input: BitmapQuadOut
) -> @location(0) vec4<f32> {
  let pixel = vec2<u32>(
    min(
      u32(input.local.x * BITMAP_LABEL_WIDTH),
      u32(BITMAP_LABEL_WIDTH) - 1u
    ),
    min(
      u32(input.local.y * BITMAP_LABEL_HEIGHT),
      u32(BITMAP_LABEL_HEIGHT) - 1u
    )
  );
  let column = pixel.x / BITMAP_CELL_WIDTH;
  let row = pixel.y / BITMAP_CELL_HEIGHT;
  if (
    column >= BITMAP_TEXT_COLUMNS ||
    row >= BITMAP_TEXT_ROWS
  ) {
    discard;
  }

  let localX = pixel.x % BITMAP_CELL_WIDTH;
  let localY = pixel.y % BITMAP_CELL_HEIGHT;
  let ascii = bitmapPackedCharacter(
    input.labelIndex,
    row,
    column
  );
  let lit = bitmapPixel(
    bitmapGlyphForAscii(ascii),
    localX,
    localY
  );
  if (lit) {
    return vec4<f32>(
      bitmapConfig.params.zzz,
      clamp(bitmapConfig.params.z, 0.0, 1.0)
    );
  }
  return vec4<f32>(
    0.0,
    0.0,
    0.0,
    clamp(bitmapConfig.params.w, 0.0, 1.0)
  );
}

struct FontmapOut {
  @builtin(position) position: vec4<f32>,
  @location(0) local: vec2<f32>,
};

@vertex
fn bitmapFontmapVertex(
  @builtin(vertex_index) vertexIndex: u32
) -> FontmapOut {
  let corners = array<vec2<f32>, 4>(
    vec2<f32>(0.0, 0.0),
    vec2<f32>(1.0, 0.0),
    vec2<f32>(0.0, 1.0),
    vec2<f32>(1.0, 1.0)
  );
  let corner = corners[vertexIndex];
  var out: FontmapOut;
  out.position = vec4<f32>(
    vec2<f32>(-0.75, 0.75) +
    vec2<f32>(
      corner.x * 1.5,
      -corner.y * 1.5
    ),
    0.0,
    1.0
  );
  out.local = corner;
  return out;
}

@fragment
fn bitmapFontmapFragment(
  input: FontmapOut
) -> @location(0) vec4<f32> {
  let grid = vec2<u32>(12u, 8u);
  let scaled =
    input.local *
    vec2<f32>(f32(grid.x), f32(grid.y));
  let cell = min(
    vec2<u32>(scaled),
    grid - vec2<u32>(1u)
  );
  let glyphIndex = cell.y * grid.x + cell.x;
  if (glyphIndex >= 96u) {
    discard;
  }

  let within = fract(scaled);
  let x = min(u32(within.x * 6.0), 5u);
  let y = min(u32(within.y * 8.0), 7u);
  let lit = bitmapPixel(
    FONT_BITMAPS[glyphIndex],
    x,
    y
  );
  if (lit) {
    return vec4<f32>(1.0, 1.0, 1.0, 0.96);
  }
  return vec4<f32>(0.0, 0.0, 0.0, 0.52);
}
