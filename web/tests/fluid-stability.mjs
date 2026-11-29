import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const wgsl = readFileSync(new URL("../src/shaders/fluid-sim.wgsl", import.meta.url), "utf8");
const block = (start, end) => wgsl.slice(wgsl.indexOf(start), wgsl.indexOf(end));

test("fluid velocity bound is based on the cell-crossing CFL budget", () => {
  const safety = block("fn fluidMaxStableSpeed()", "fn fluidSanitizeAcoustic(");
  assert.match(safety, /0\.75 \* cellSize \/ stepDt/);
  assert.match(safety, /let stepDt =/);
  assert.match(safety, /max\(fluidConfig\.dynamics\.z, 0\.0\)/);
  assert.match(safety, /fn fluidBoundState/);
  assert.match(safety, /let speed = length\(safe\.xyz\)/);
  assert.match(safety, /safe\.xyz \* \(speedLimit \/ max\(speed, 1e-6\)\)/);
  assert.match(wgsl, /fn fluidStoreNext[\s\S]*?fluidBoundState\(value\)/);
  assert.match(wgsl, /fn fluidStoreLatest[\s\S]*?fluidBoundState\(value\)/);
  // A speed cap in each component is not sufficient: diagonal velocities
  // would move sqrt(3) times farther than axis-aligned ones.
  const cell=1/64, dt=1/60, cap=0.75*cell/dt;
  const v=[128,128,128], speed=Math.hypot(...v);
  const bounded=v.map(x=>x*Math.min(1,cap/speed));
  assert.ok(Math.hypot(...bounded)*dt/cell<=0.750000001);
  assert.ok(Math.abs(Math.hypot(...bounded)-cap)<1e-10);
});

test("mouse force is scaled by simulation dt, not the number of frames", () => {
  const injection=block("fn fluidInjectMain(", "fn fluidDivergenceMain(");
  assert.match(injection,/let impulseDt =/);
  assert.match(injection,/fluidConfig\.injection\.x \* weight \* impulseDt/);
  assert.match(injection,/fluidConfig\.dynamics\.z/);
  const rayForce=1.5, simulatedSeconds=1.0;
  for (const steps of [30,60,120,240]) {
    const dt=simulatedSeconds/steps;
    const sum=Array.from({length:steps}).reduce(v=>v+rayForce*dt,0);
    assert.ok(Math.abs(sum-rayForce)<1e-12);
  }
});

test("acoustic coupling bounds its impulse and retains dye transfer", () => {
  const acoustic=block("fn fluidCoupleAcoustic(", "fn fluidCoupleAcousticAMain(");
  assert.match(acoustic,/requestedImpulse =/);
  assert.match(acoustic,/0\.25 \* fluidMaxStableSpeed\(\)/);
  assert.match(acoustic,/impulseLength > impulseBudget/);
  assert.match(acoustic,/value\.xyz \+= impulse;/);
  assert.match(acoustic,/value\.w \+=/);
  for (const requested of [[100,10,0],[0,0,0],[-2,4,-10]]) {
    const limit=0.25*0.75*(1/64)/(1/60),length=Math.hypot(...requested);
    const scale=length>limit?limit/length:1;
    assert.ok(Math.hypot(...requested.map(v=>v*scale))<=limit+1e-12);
  }
});

test("pressure projection and acoustic wave CFL retain their existing passes", () => {
  for (const entry of ["fluidDivergenceMain","fluidPressureInitMain","fluidPressureABMain","fluidProjectAMain","fluidVorticityMain","fluidAcousticStepABMain","fluidCollisionMain"]) {
    assert.match(wgsl,new RegExp("fn "+entry+"\\("));
  }
  assert.match(wgsl,/0\.9 \/ sqrt\(3\.0 \* waveC2\)/);
});
