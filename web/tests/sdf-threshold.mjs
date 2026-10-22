import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {CONFIG, createDefaultState, packConfig, getSdfThreshold} from "../src/config.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const shader = readFileSync(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");

test("render-volume cull belongs to the final rendering / distance field group", () => {
  assert.match(main, /distanceFieldRender\.name = "distance field"/);
  assert.match(main, /distanceFieldRender\.fields\.unshift\(field\(\s*"cull outside render volume", "fieldCullOutsideRenderVolume"/);
  assert.match(main, /sourceRender\.fields\.push\(/);
  assert.match(main, /field\("field", "fieldRenderEnabled"/);
  assert.equal((main.match(/"cull outside render volume"/g) ?? []).length, 1);
});

test("threshold is an editable implicit function coefficient, not a render-only effect", () => {
  const implicit = main.slice(main.indexOf('subgroup("implicit function", ['), main.indexOf('subgroup("coefficients", [', main.indexOf('subgroup("implicit function", [')));
  assert.match(implicit, /field\("threshold", "fractalBRotationB", 3/);
  assert.match(main, /threshold: state\.fractalBRotationB\[3\]/);
  assert.match(main, /threshold: state\.fractalBRotationB\[3\],[\s\S]*fractalB:/);
  assert.match(main, /state\.fractalBRotationB\[3\] = getSdfThreshold\(implicitFunction\)/);
  assert.doesNotMatch(main, /Number\.isFinite\(fieldState\.threshold\)/);
});

test("legacy configurations always load at zero, regardless of retired threshold aliases", () => {
  for (const legacyMap of [0, 1, 2, 3, 4, 5]) {
    const oldConfig = {
      version: 45,
      gpu: {
        implicitFunction: {map: legacyMap, fractalB: {rotationB: [33.2, 4.84, 14.43, -0.5]}},
        field: {threshold: 0.7},
      },
    };
    assert.equal(getSdfThreshold(oldConfig.gpu.implicitFunction), 0);
  }
  assert.equal(getSdfThreshold({threshold: 0.25}), 0.25);
  assert.equal(getSdfThreshold({threshold: -0.4}), -0.4);
  assert.equal(getSdfThreshold({threshold: null}), 0);
  assert.equal(getSdfThreshold({threshold: "0.5"}), 0);
  assert.equal(getSdfThreshold(undefined), 0);
});

test("threshold is stored in the shared GPU config, defaults to zero, and preserves other parameters", () => {
  const defaults = createDefaultState();
  assert.equal(defaults.fractalBRotationB[3], 0);
  const target = createDefaultState();
  target.fractalBRotationB[3] = 0.18;
  const data = new Float32Array(packConfig(target));
  assert.ok(Math.abs(data[CONFIG.fractalBRotationB / 4 + 3] - 0.18) < 1e-6);
  assert.ok(Math.abs(data[CONFIG.fractalBRotationB / 4] - defaults.fractalBRotationB[0]) < 1e-5);
});

test("all six base functions use the same post-evaluation signed iso-offset", () => {
  const scene = shader.slice(shader.indexOf("fn mapScene("), shader.indexOf("const SPLAT_VOXEL_DIM:"));
  for (const name of ["fieldSphere", "fieldCube", "fieldBunny", "fieldFractal", "fieldFractalB", "fieldAsteroid"]) {
    assert.ok(scene.includes(name + "("), "mapScene selects " + name);
  }
  assert.match(scene, /let threshold = config\.fractalBRotationB\.w/);
  assert.match(scene, /shiftedDistance = localSample\.distance - threshold/);
  assert.match(scene, /shiftedDistance \* worldScale/);
  assert.match(scene, /shiftedStep \* worldScale/);
  assert.match(scene, /shiftedLowerBound \* worldScale/);
  assert.match(scene, /let exactSdf = config\.sourceControl\.z <= 1u/);
  assert.match(scene, /localSample\.step,[\s\S]*threshold == 0\.0/);
  assert.match(scene, /localSample\.lowerBound, threshold == 0\.0/);
  assert.match(scene, /abs\(shiftedDistance\),[\s\S]*exactSdf/);
  assert.doesNotMatch(scene, /localSample\.distance \* worldScale/);
});

test("subtraction moves the sphere zero crossing in both directions, with scale applied afterward", () => {
  const sphere = (r) => r - 0.5;
  const shifted = (r, threshold, worldScale = 1) => (sphere(r) - threshold) * worldScale;
  assert.equal(shifted(0.5, 0), 0);
  assert.ok(Math.abs(shifted(0.7, 0.2)) < 1e-12, "positive threshold expands");
  assert.ok(Math.abs(shifted(0.3, -0.2)) < 1e-12, "negative threshold contracts");
  assert.ok(Math.abs(shifted(0.7, 0.2, 4)) < 1e-12, "outer scale does not move local threshold");
  assert.ok(shifted(0.5, 0.1) < 0, "positive threshold preserves signed interior");
});

test("rendering, collision, and voxel encoding sample the same shifted mapScene", () => {
  assert.match(shader, /let analytic = mapScene\(p\)/);
  assert.match(shader, /fn navigationCollisionDistance\(/);
  assert.match(shader, /mapScene\(position\)\.distance/);
  assert.match(shader, /let sample = mapScene\(p\)/);
});
