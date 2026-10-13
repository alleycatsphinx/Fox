import assert from "node:assert/strict";
import { CONFIG, CONFIG_BYTES, createDefaultState, packConfig } from "../src/config.js";

assert.equal(CONFIG_BYTES, 784);
assert.equal(CONFIG.cameraPosition, 32);
assert.equal(CONFIG.fractalRotationScale, 96);
assert.equal(CONFIG.march, 128);
assert.equal(CONFIG.field, 224);
assert.equal(CONFIG.reserved, 240);
assert.equal(CONFIG.marchDifficulty, 256);
assert.equal(CONFIG.lightingExtra, 272);
assert.equal(CONFIG.fractalRotationVelocity, 288);
assert.equal(CONFIG.sceneTranslationScale, 304);
assert.equal(CONFIG.sceneRotation, 320);
assert.equal(CONFIG.ambientColor, 336);
assert.equal(CONFIG.hazeColor, 352);
assert.equal(CONFIG.diagnostic, 368);
assert.equal(CONFIG.fractalControl, 384);
assert.equal(CONFIG.sourceControl, 400);
assert.equal(CONFIG.fractalBRotationA, 416);
assert.equal(CONFIG.fractalBControl, 480);
assert.equal(CONFIG.asteroidRotationScale, 496);
assert.equal(CONFIG.asteroidControl, 560);
assert.equal(CONFIG.sceneRotationVelocity, 576);
assert.equal(CONFIG.materialFunctionControl, 592);
assert.equal(CONFIG.materialFunctionSphere, 608);
assert.equal(CONFIG.materialFunctionCube, 624);
assert.equal(CONFIG.materialFunctionBunny, 640);
assert.equal(CONFIG.materialFunctionFractal, 656);
assert.equal(CONFIG.materialFunctionFractalB, 672);
assert.equal(CONFIG.materialFunctionAsteroid, 688);
assert.equal(CONFIG.starControl, 704);
assert.equal(CONFIG.starRotationVelocity, 720);
assert.equal(CONFIG.voxelMaterial, 736);
assert.equal(CONFIG.voxelShading, 752);
assert.equal(CONFIG.voxelFieldColor, 768);
assert.deepEqual(createDefaultState().sceneTranslationScale, [0, 0, 0, 1]);
assert.deepEqual(createDefaultState().sceneRotation, [0, 0, 0, 0]);
assert.deepEqual(createDefaultState().sceneRotationVelocity, [0, 0, 0, 0]);
assert.deepEqual(createDefaultState().materialFunctionControl, [0, 0.5, 0, 0]);
assert.deepEqual(createDefaultState().starControl, [1, 1.6, 0, 0]);
assert.deepEqual(createDefaultState().starRotationVelocity, [0, 0, 0, 0]);
assert.deepEqual(createDefaultState().voxelMaterial, [0.76, 0.70, 0.42, 1.5]);
assert.deepEqual(createDefaultState().voxelShading, [0.6, 1.0, 0.0, 0.0]);
assert.deepEqual(createDefaultState().voxelFieldColor, [0.04, 0.012, 0.0, 0.0]);
assert.equal(createDefaultState().reserved[0], 0.002); // collision radius
assert.deepEqual(createDefaultState().marchDifficulty, [0.04, 0.012, 0.0, 1.0]);
assert.deepEqual(createDefaultState().lightingExtra, [0, 1, 0.75, 0.75]);
assert.deepEqual(createDefaultState().ambientColor, [1, 1, 1, 1]);
assert.deepEqual(createDefaultState().hazeColor, [0.028, 0.045, 0.075, 0.035]);
assert.deepEqual(createDefaultState().diagnostic, [1, 0, 1, 3]);
assert.deepEqual(createDefaultState().fractalRotationVelocity, [0, 0, 0, 0]);
assert.equal(createDefaultState().fractalIterations, 32);
assert.deepEqual(createDefaultState().sourceControl, [1, 1, 3, 0]);

const state = createDefaultState();
const packed = packConfig(state);
assert.equal(packed.byteLength, 784);

const f32 = new Float32Array(packed);
const u32 = new Uint32Array(packed);
assert.equal(u32[CONFIG.maxSteps >>> 2], 192);
assert.ok(Math.abs(f32[CONFIG.fractalRotationScale >>> 2] - 32.5) < 1e-6);
assert.ok(Math.abs(f32[(CONFIG.fractalTranslationScale >>> 2) + 3] - 0.13) < 1e-6);
assert.equal(f32[(CONFIG.sceneTranslationScale >>> 2) + 3], 1);
assert.equal(f32[CONFIG.sceneRotation >>> 2], 0);
assert.equal(f32[CONFIG.sceneRotationVelocity >>> 2], 0);
assert.equal(f32[CONFIG.materialFunctionControl >>> 2], 0);
assert.ok(Math.abs(f32[(CONFIG.materialFunctionControl >>> 2) + 1] - 0.5) < 1e-6);
assert.equal(f32[CONFIG.starControl >>> 2], 1);
assert.ok(Math.abs(f32[(CONFIG.starControl >>> 2) + 1] - 1.6) < 1e-6);
assert.equal(f32[CONFIG.starRotationVelocity >>> 2], 0);
assert.ok(Math.abs(f32[CONFIG.voxelMaterial >>> 2] - 0.76) < 1e-6);
assert.ok(Math.abs(f32[(CONFIG.voxelMaterial >>> 2) + 3] - 1.5) < 1e-6);
assert.ok(Math.abs(f32[CONFIG.voxelShading >>> 2] - 0.6) < 1e-6);
assert.equal(f32[(CONFIG.voxelShading >>> 2) + 1], 1);
assert.ok(Math.abs(f32[CONFIG.voxelFieldColor >>> 2] - 0.04) < 1e-6);
assert.equal(u32[CONFIG.fractalControl >>> 2], 32);
assert.equal(u32[CONFIG.sourceControl >>> 2], 1);
assert.equal(u32[(CONFIG.sourceControl >>> 2) + 1], 1);
assert.equal(u32[(CONFIG.sourceControl >>> 2) + 2], 3);
assert.equal(u32[CONFIG.fractalBControl >>> 2], 32);
assert.equal(u32[CONFIG.asteroidControl >>> 2], 16);

function rmat(r) {
  const a = [
    Math.cos(r[0]) * Math.cos(r[1]),
    Math.sin(r[1]),
    Math.sin(r[0]) * Math.cos(r[1]),
  ];
  const c = Math.cos(r[2]);
  const s = Math.sin(r[2]);
  const as = a.map((x) => x * s);
  const ac = a.map((x) => x * x * (1 - c));
  const ad = [
    a[1] * a[2] * (1 - c),
    a[2] * a[0] * (1 - c),
    a[0] * a[1] * (1 - c),
  ];

  return [
    [c + ac[0],     ad[2] + as[2], ad[1] - as[1]],
    [ad[2] - as[2], c + ac[1],     ad[0] + as[0]],
    [ad[1] + as[1], ad[0] - as[0], c + ac[2]],
  ];
}

function mulRowVectorMatrix(p, m) {
  return [
    p[0] * m[0][0] + p[1] * m[1][0] + p[2] * m[2][0],
    p[0] * m[0][1] + p[1] * m[1][1] + p[2] * m[2][1],
    p[0] * m[0][2] + p[1] * m[1][2] + p[2] * m[2][2],
  ];
}

// CPU reference is a literal transcription of the original HLSL:
// p = abs(mul(p, rmat(rotation))) * scale - translation.
function fractalDistance(point) {
  const rs = state.fractalRotationScale;
  const ts = state.fractalTranslationScale;
  const m = rmat(rs);
  const translation = [ts[0] * ts[3], ts[1] * ts[3], ts[2] * ts[3]];
  let p = [...point];

  for (let i = 0; i < state.fractalIterations; i++) {
    p = mulRowVectorMatrix(p, m).map(
      (x, axis) => Math.abs(x) * rs[3] - translation[axis]
    );
  }

  const norm = Math.pow(Math.abs(rs[3]), -(state.fractalIterations + 1));
  return Math.max(p[0], p[1], p[2]) * norm - norm * state.field[0];
}

const golden = [
  [[0, 0, 0], 7.794257045745149e-7],
  [[0.1, 0.2, 0.3], 0.024315642170466664],
  [[-0.2255096, 0.18180086, -0.49087796], 0.10010656576805041],
  [[1, -0.5, 0.25], 0.3231889896986382],
];

for (const [point, expected] of golden) {
  const actual = fractalDistance(point);
  const tolerance = Math.max(1e-10, Math.abs(expected) * 1e-12);
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    "fractal mismatch at " + JSON.stringify(point) + ": " + actual + " != " + expected
  );
}

// Signed-field regression: this interior sample must remain negative. Restoring
// the legacy outer abs(max(...)) would make it positive.
assert.ok(
  fractalDistance([0.07647461168844816, -0.011407407169689354, 0.36407342464077375]) < 0
);

const maxIterationState = createDefaultState();
maxIterationState.fractalIterations = 64;
const maxIterationPacked = new Uint32Array(packConfig(maxIterationState));
assert.equal(maxIterationPacked[CONFIG.fractalControl >>> 2], 64);

console.log("Fox field reference tests passed");
