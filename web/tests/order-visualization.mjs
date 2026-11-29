import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const host = readFileSync(new URL("../src/particles.js", import.meta.url), "utf8");
const render = readFileSync(new URL("../src/shaders/particles.wgsl", import.meta.url), "utf8");
const field = readFileSync(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");

test("bond and grain order have independent palette and range controls", () => {
  for (const key of [
    "particleBondOrderPalette",
    "particleBondOrderMinimum",
    "particleBondOrderMaximum",
    "particleBondOrderGain",
    "particleBondOrderReverse",
    "particleGrainOrderPalette",
    "particleGrainOrderMinimum",
    "particleGrainOrderMaximum",
    "particleGrainOrderGain",
    "particleGrainOrderReverse",
  ]) {
    assert.match(main, new RegExp(key));
  }
  assert.match(main, /subgroup\("bond order"/);
  assert.match(main, /subgroup\("grain order"/);
  for (const name of ["spectral", "grayscale", "heat", "cool", "blue \/ red"]) {
    assert.match(main, new RegExp(name.replace("/", "\/")));
  }
});

test("order visualization controls are render-only GPU uniforms", () => {
  assert.match(host, /const PARTICLE_CONFIG_BYTES = 496/);
  assert.match(field, /bondOrderVisualization: vec4<f32>/);
  assert.match(field, /grainOrderVisualization: vec4<f32>/);
  assert.match(render, /bondOrderVisualization: vec4<f32>/);
  assert.match(render, /grainOrderVisualization: vec4<f32>/);
  assert.match(host, /bondOrderMinimum[\s\S]*bondOrderMaximum[\s\S]*bondOrderPalette[\s\S]*bondOrderGain/);
  assert.match(host, /grainOrderMinimum[\s\S]*grainOrderMaximum[\s\S]*grainOrderPalette[\s\S]*grainOrderGain/);
  assert.match(render, /fn particleOrderPalette/);
  assert.match(render, /mode == 7u[\s\S]*particleConfig\.bondOrderVisualization/);
  assert.match(render, /mode == 8u[\s\S]*particleConfig\.grainOrderVisualization/);
});

test("order palette remapping is independent of bond/grain physics", () => {
  const orderFunction = render.slice(
    render.indexOf("fn particleOrderPalette"),
    render.indexOf("fn particleDensity")
  );
  assert.match(orderFunction, /min\(params\.x, params\.y\)/);
  assert.match(orderFunction, /max\(params\.x, params\.y\)/);
  assert.match(orderFunction, /let gain = max\(params\.w, 0\.0\)/);
  assert.match(orderFunction, /value0 \* gain - minimum/);
  assert.match(orderFunction, /fract\(paletteEncoded\) > 0\.25/);
  assert.doesNotMatch(orderFunction, /valenceBondOrder|valenceGrain|particleValence/);
});
