import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const main = fs.readFileSync(
  new URL("../src/main.js", import.meta.url),
  "utf8"
);
const moduleSource = fs.readFileSync(
  new URL("../src/bitmap-diagnostics.js", import.meta.url),
  "utf8"
);
const shader = fs.readFileSync(
  new URL("../src/shaders/bitmap-diagnostics.wgsl", import.meta.url),
  "utf8"
);

test("bitmap diagnostics remain explicit opt-in controls", () => {
  assert.match(main, /subgroup\("bitmaps"/);
  assert.match(
    main,
    /field\("fontmap", "bitmapFontmapEnabled"/
  );
  assert.match(
    main,
    /field\("particle neighborhood", "bitmapParticleNeighborhoodEnabled"/
  );
  assert.match(
    main,
    /field\("draw distance", "bitmapDrawDistance"/
  );
  assert.match(main, /bitmapFontmapEnabled:\s*false/);
  assert.match(
    main,
    /bitmapParticleNeighborhoodEnabled:\s*false/
  );
});

test("5x7 font is direct-indexed printable ASCII", () => {
  assert.match(
    shader,
    /const FONT_BITMAPS = array<vec2<u32>, 96>/
  );
  assert.match(
    shader,
    /return FONT_BITMAPS\[code - 32u\]/
  );
  assert.doesNotMatch(shader, /switch code/);
  assert.match(shader, /x >= 5u \|\| y >= 7u/);
  assert.match(
    shader,
    /let bitIndex = x \+ \(6u - y\) \* 5u/
  );
  assert.match(
    shader,
    /let grid = vec2<u32>\(12u, 8u\)/
  );
});

test("neighborhood text is formatted once in compute", () => {
  assert.match(
    moduleSource,
    /Packed Label Text/
  );
  assert.match(
    moduleSource,
    /BITMAP_WORDS_PER_LABEL = 100/
  );
  assert.match(
    moduleSource,
    /binding: 6, resource: \{ buffer: labelTextBuffer \}/
  );
  assert.match(
    moduleSource,
    /binding: 7, resource: \{ buffer: labelTextBuffer \}/
  );
  assert.match(
    shader,
    /fn bitmapWriteNeighborRow\(/
  );
  assert.match(
    shader,
    /bitmapWriteHeader\(labelIndex, particleIndex\)/
  );
  assert.match(
    shader,
    /for \(var slot = 0u; slot < BITMAP_NEIGHBOR_SLOTS; slot \+= 1u\)/
  );
  assert.match(
    shader,
    /labelTextWordsRW\[base \+ 0u\] = w0/
  );
});

test("fragment path only decodes packed characters and glyph bits", () => {
  const fragment = shader.slice(
    shader.indexOf("@fragment\nfn bitmapNeighborhoodFragment"),
    shader.indexOf("struct FontmapOut")
  );
  assert.match(
    fragment,
    /bitmapPackedCharacter\(/
  );
  assert.match(
    fragment,
    /bitmapGlyphForAscii\(ascii\)/
  );
  assert.doesNotMatch(fragment, /length\(/);
  assert.doesNotMatch(fragment, /round\(/);
  assert.doesNotMatch(fragment, /bitmapDigitAt/);
  assert.doesNotMatch(fragment, /bitmapDistanceCharacter/);
});

test("compute formatter preserves particle id plus 24 memory-order neighbors", () => {
  assert.match(
    shader,
    /const BITMAP_NEIGHBOR_SLOTS: u32 = 24u/
  );
  assert.match(
    shader,
    /const BITMAP_TEXT_ROWS: u32 = 25u/
  );
  assert.match(
    shader,
    /particleNeighbors\[particleIndex \* BITMAP_NEIGHBOR_SLOTS \+ slot\]/
  );
  assert.match(
    shader,
    /round\(clamp\(distance, 0\.0, 9\.9999\) \* 10000\.0\)/
  );
});

test("label compaction is bounded without CPU readback", () => {
  assert.match(
    moduleSource,
    /const BITMAP_MAX_LABELS = 4096/
  );
  assert.match(
    shader,
    /atomicCompareExchangeWeak\(/
  );
  assert.match(
    moduleSource,
    /drawIndirect\(drawArgsBuffer, 0\)/
  );
  assert.doesNotMatch(
    moduleSource,
    /mapAsync|getMappedRange/
  );
});

test("fontmap still covers the centered 75 percent screen region", () => {
  assert.match(
    shader,
    /vec2<f32>\(-0\.75, 0\.75\)/
  );
  assert.match(
    shader,
    /corner\.x \* 1\.5/
  );
  assert.match(
    shader,
    /-corner\.y \* 1\.5/
  );
});
