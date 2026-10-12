import assert from "node:assert/strict";

function rotateEuler(p, r) {
  const [cx, sx] = [Math.cos(r[0]), Math.sin(r[0])];
  const [cy, sy] = [Math.cos(r[1]), Math.sin(r[1])];
  const [cz, sz] = [Math.cos(r[2]), Math.sin(r[2])];
  const px = [p[0], cx * p[1] - sx * p[2], sx * p[1] + cx * p[2]];
  const py = [cy * px[0] + sy * px[2], px[1], -sy * px[0] + cy * px[2]];
  return [cz * py[0] - sz * py[1], sz * py[0] + cz * py[1], py[2]];
}

function inverseRotateEuler(p, r) {
  const [cx, sx] = [Math.cos(r[0]), Math.sin(r[0])];
  const [cy, sy] = [Math.cos(r[1]), Math.sin(r[1])];
  const [cz, sz] = [Math.cos(r[2]), Math.sin(r[2])];
  const pz = [cz * p[0] + sz * p[1], -sz * p[0] + cz * p[1], p[2]];
  const py = [cy * pz[0] - sy * pz[2], pz[1], sy * pz[0] + cy * pz[2]];
  return [py[0], cx * py[1] + sx * py[2], -sx * py[1] + cx * py[2]];
}

function normalizeQ(q) {
  const n = Math.hypot(...q);
  return q.map((v) => v / n);
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function rotateQ(p, q0) {
  const q = normalizeQ(q0);
  const t0 = cross(q.slice(0, 3), p).map((v) => 2 * v);
  const t1 = cross(q.slice(0, 3), t0);
  return p.map((v, i) => v + q[3] * t0[i] + t1[i]);
}

function inverseRotateQ(p, q0) {
  const q = normalizeQ(q0);
  return rotateQ(p, [-q[0], -q[1], -q[2], q[3]]);
}

const translation = [0.17, -0.31, 0.09];
const modelRotation = [0.63, -1.11, 0.37];
const modelScale = [2.2, -0.47, 1.61];
const center = [0.22, -0.14, 0.33];
const gaussianScale = [0.031, 0.087, 0.142];
const gaussianRotation = normalizeQ([0.23, -0.41, 0.17, 0.86]);

function toWorld(normalized) {
  const gaussianLocal = rotateQ(
    normalized.map((v, i) => v * gaussianScale[i]),
    gaussianRotation
  );
  const source = center.map((v, i) => v + gaussianLocal[i]);
  const scaled = source.map((v, i) => v * modelScale[i]);
  const rotated = rotateEuler(scaled, modelRotation);
  return rotated.map((v, i) => v + translation[i]);
}

function worldCenter() {
  const scaled = center.map((v, i) => v * modelScale[i]);
  const rotated = rotateEuler(scaled, modelRotation);
  return rotated.map((v, i) => v + translation[i]);
}

function fromWorld(world) {
  const c = worldCenter();
  const deltaWorld = world.map((v, i) => v - c[i]);
  const modelRotatedBack = inverseRotateEuler(deltaWorld, modelRotation);
  const gaussianLocal = modelRotatedBack.map((v, i) => v / modelScale[i]);
  const scaledNormalized = inverseRotateQ(gaussianLocal, gaussianRotation);
  return scaledNormalized.map((v, i) => v / gaussianScale[i]);
}

let seed = 0x12345678;
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32 * 6 - 3;
}

for (let i = 0; i < 1000; i++) {
  const source = [rand(), rand(), rand()];
  const roundTrip = fromWorld(toWorld(source));
  for (let axis = 0; axis < 3; axis++) {
    assert.ok(
      Math.abs(roundTrip[axis] - source[axis]) < 1e-10,
      "full splat transform round-trip mismatch"
    );
  }
}

console.log("Fox Gaussian full-transform round-trip tests passed");
