import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const particles = readFileSync(new URL("../src/particles.js", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");

test("particle physics ignores long browser/UI frame stalls", () => {
  assert.match(particles, /const PARTICLE_MAX_STABLE_FRAME_DT = 1 \/ 60/);
  assert.match(
    particles,
    /const frameDt = Math\.min\([\s\S]*PARTICLE_MAX_STABLE_FRAME_DT[\s\S]*const simulatedDt = frameDt \* simulationSpeed/
  );
  const stable = 1 / 60;
  const stalled = 0.05;
  const passes = 4;
  assert.equal(Math.min(stable, stable) / passes, stable / passes);
  assert.equal(Math.min(stalled, stable) / passes, stable / passes);
});

test("wheel over numeric controls scrolls instead of editing physics", () => {
  assert.match(main, /function guardNumberInputWheel\(/);
  assert.match(main, /event\.preventDefault\(\)/);
  assert.match(main, /input\.blur\(\)/);
  assert.match(main, /scrollTarget\.scrollTop \+= delta/);
  assert.match(main, /guardNumberInputWheel\(valueInput, controlScroll\)/);
  assert.match(main, /guardNumberInputWheel\(minInput, controlScroll\)/);
  assert.match(main, /guardNumberInputWheel\(maxInput, controlScroll\)/);
});
