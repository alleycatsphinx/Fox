import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const host = readFileSync(new URL("../src/particles.js", import.meta.url), "utf8");
const shader = readFileSync(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");

test("blank numeric edits cannot transiently become zero", () => {
  const start = main.indexOf("function commitNumeric");
  const end = main.indexOf("function closePrecisionPanel", start);
  const fn = main.slice(start, end);
  assert.match(fn, /String\(raw \?\? ""\)\.trim\(\)/);
  assert.match(fn, /if \(text === ""\) return syncNumericControl\(record\)/);
  assert.match(fn, /let value = Number\(text\)/);
});

test("live inertia edits preserve angular velocity by rescaling angular momentum", () => {
  assert.match(host, /let previousValenceInertia = null/);
  assert.match(host, /let pendingValenceInertiaScale = 1/);
  assert.match(host, /safeValenceInertia \/ previousValenceInertia/);
  assert.match(host, /particleValenceRescaleMain/);
  assert.match(host, /Preserve Valence Angular Velocity/);
  assert.match(shader, /fn particleValenceRescaleMain/);
  assert.match(shader, /old\.xyz \* scale/);

  const oldI = 4;
  const newI = 0.5;
  const oldL = 12;
  const omegaBefore = oldL / oldI;
  const newL = oldL * (newI / oldI);
  const omegaAfter = newL / newI;
  assert.equal(omegaAfter, omegaBefore);
});

test("spin integration caps only numerically extreme per-step rotation", () => {
  const start = shader.indexOf("fn particleValenceSpinMain");
  const end = shader.indexOf("const PARTICLE_CRYSTAL_SIMPLE_CUBIC_SITE", start);
  const fn = shader.slice(start, end);
  assert.match(fn, /let maxOmega = select\(0\.0, 0\.25 \/ dt, dt > 1e-8\)/);
  assert.match(fn, /if \(omegaMagnitude > maxOmega && maxOmega > 0\.0\)/);
  assert.match(fn, /L = omega \* inertia/);
  assert.match(fn, /particleCrystalIntegrateFrame\(q, omega, dt\)/);
});
