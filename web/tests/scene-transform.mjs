import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CONFIG, CONFIG_BYTES, createDefaultState, packConfig } from "../src/config.js";

const shader = await readFile(
  new URL("../src/shaders/field.wgsl", import.meta.url),
  "utf8"
);
const voxelHost = await readFile(
  new URL("../src/voxel.js", import.meta.url),
  "utf8"
);
const mainHost = await readFile(
  new URL("../src/main.js", import.meta.url),
  "utf8"
);

// Changing the scene transform MUST NOT move/resize the voxel capture box.
assert.match(voxelHost, /const origin = \[-0\.5, -0\.5, -0\.5\]/);
assert.match(voxelHost, /const extent = 1\.0/);
assert.match(shader, /fn sceneLocalPosition\(p: vec3<f32>\)/);
assert.match(shader, /let localPosition = sceneLocalPosition\(p\)/);
assert.match(shader, /shiftedDistance \* worldScale/);
assert.match(shader, /shiftedStep \* worldScale/);
assert.match(shader, /shiftedLowerBound \* worldScale/);
assert.match(mainHost, /subgroup\("transform"/);
assert.match(mainHost, /function migrateV15ToV16/);
assert.match(mainHost, /\.\.\.state\.sceneTranslationScale/);
assert.match(mainHost, /\.\.\.state\.sceneRotation/);
assert.match(mainHost, /\.\.\.state\.sceneRotationVelocity/);
assert.match(mainHost, /field\("x", "sceneRotationVelocity", 0/);
assert.match(shader, /config\.sceneRotationVelocity\.xyz \* config\.time/);
assert.match(shader, /animatedSceneRotation/);
assert.match(shader, /let thresholdOffset = config\.field\.x \* thresholdScale/);
assert.match(shader, /thresholdScale = pow\(/);
assert.match(shader, /let shiftedDistance = localSample\.distance - thresholdOffset/);

function rotateXYZ(v, a) {
  const [sx, cx] = [Math.sin(a[0]), Math.cos(a[0])];
  const [sy, cy] = [Math.sin(a[1]), Math.cos(a[1])];
  const [sz, cz] = [Math.sin(a[2]), Math.cos(a[2])];
  const x = [v[0], v[1] * cx - v[2] * sx, v[1] * sx + v[2] * cx];
  const y = [x[0] * cy + x[2] * sy, x[1], -x[0] * sy + x[2] * cy];
  return [y[0] * cz - y[1] * sz, y[0] * sz + y[1] * cz, y[2]];
}

function inverseXYZ(v, a) {
  const [sx, cx] = [Math.sin(a[0]), Math.cos(a[0])];
  const [sy, cy] = [Math.sin(a[1]), Math.cos(a[1])];
  const [sz, cz] = [Math.sin(a[2]), Math.cos(a[2])];
  const z = [v[0] * cz + v[1] * sz, -v[0] * sz + v[1] * cz, v[2]];
  const y = [z[0] * cy - z[2] * sy, z[1], z[0] * sy + z[2] * cy];
  return [y[0], y[1] * cx + y[2] * sx, -y[1] * sx + y[2] * cx];
}

function close(a, b, eps = 1e-11) {
  assert.ok(Math.abs(a - b) < eps, `expected ${a} ~= ${b}`);
}

// Reference identities for the shader transform under translation, rotation,
// and positive uniform scaling, including the exact identity defaults.
const state = createDefaultState();
assert.deepEqual(state.sceneTranslationScale, [0, 0, 0, 1]);
assert.deepEqual(state.sceneRotation, [0, 0, 0, 0]);
assert.deepEqual(state.sceneRotationVelocity, [0, 0, 0, 0]);
const unchanged = [0.13, -0.38, 0.47];
inverseXYZ(unchanged, state.sceneRotation).forEach((n, i) => close(n, unchanged[i]));

state.sceneTranslationScale = [0.14, -0.28, 0.32, 8];
state.sceneRotation = [1.2, -0.7, 2.3, 0];
state.sceneRotationVelocity = [0.1, -0.2, 0.3, 0];
const packed = new Float32Array(packConfig(state));
assert.equal(CONFIG_BYTES, 784);
close(packed[(CONFIG.sceneTranslationScale >>> 2) + 3], 8);
close(packed[CONFIG.sceneRotation >>> 2], Math.fround(1.2), 1e-7);
close(packed[CONFIG.sceneRotationVelocity >>> 2], Math.fround(0.1), 1e-7);

let seed = 0x9e3779b9;
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32 * 2 - 1;
}

for (let i = 0; i < 256; i++) {
  const local = [rand(), rand(), rand()];
  const rotated = rotateXYZ(local, state.sceneRotation);
  const world = rotated.map(
    (value, axis) => state.sceneTranslationScale[axis] +
      value * state.sceneTranslationScale[3]
  );
  const deTransformed = world.map(
    (value, axis) => (value - state.sceneTranslationScale[axis]) /
      state.sceneTranslationScale[3]
  );
  const recovered = inverseXYZ(deTransformed, state.sceneRotation);
  recovered.forEach((value, axis) => close(value, local[axis]));
}

// Fractal field distances are not exact signed distances, but if the base
// distance has Lipschitz constant 1/|fractalScale|, uniform scene scale keeps
// the world-space bound unchanged: Lworld = (s * L * (1 / s)) = L.
const fractalScale = Math.abs(state.fractalRotationScale[3]);
const localDistance = -0.025;
const worldDistance = localDistance * state.sceneTranslationScale[3];
const lowerBoundWorld = Math.abs(localDistance) * fractalScale *
  state.sceneTranslationScale[3];
close(lowerBoundWorld, Math.abs(worldDistance) * fractalScale);

console.log("Fox scene transform and fixed voxel-window tests passed");
