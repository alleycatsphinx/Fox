import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";

const shader = readFileSync(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");
const trace = shader.slice(shader.indexOf("fn traceRay("), shader.indexOf("const VOXEL_PAGE_OVERFLOW:"));

test("primary SDF ray tracing treats negative signed distances as occupied", () => {
  assert.match(trace, /if \(sample\.distance <= epsilon &&/);
  assert.doesNotMatch(trace, /if \(abs\(sample\.distance\) <= epsilon/);
  assert.match(shader, /let shiftedDistance = localSample\.distance - threshold/);
});

test("overshoot from positive into negative is refined at the entry boundary", () => {
  assert.match(trace, /var previousT = t/);
  assert.match(trace, /var previousDistance = 1e6/);
  assert.match(trace, /i > 0u && previousDistance > epsilon && sample\.distance < 0\.0/);
  assert.match(trace, /let d = mapScene\(origin \+ direction \* mid\)\.distance/);
  assert.match(trace, /hitT = hi/);
  assert.match(trace, /hitSample = mapScene\(origin \+ direction \* hitT\)/);
});

test("solid occupancy is different from a symmetric zero-surface-only hit test", () => {
  const epsilon = 1e-4;
  const sphere = (r) => r - 0.5;
  const occupiedHit = (d) => d <= epsilon;
  const oldSkinHit = (d) => Math.abs(d) <= epsilon;
  assert.equal(occupiedHit(sphere(0)), true, "solid center is occupied");
  assert.equal(oldSkinHit(sphere(0)), false, "old test falsely skips solid center");
  assert.equal(occupiedHit(sphere(0.5)), true, "surface is occupied");
  assert.equal(occupiedHit(sphere(1)), false, "outside is empty");
});

test("source-grid, navigation and normals still consume signed mapScene", () => {
  assert.match(shader, /let analytic = mapScene\(p\)/);
  assert.match(shader, /mapScene\(position\)\.distance/);
  assert.match(shader, /ex\.xyy \* mapScene\(p \+ ex\.xyy\)\.distance/);
  assert.match(trace, /config\.voxelFieldColor\.w < 0\.5 \|\| sdfInsideRenderVolume\(p\)/);
});
