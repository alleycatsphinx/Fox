import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { emissionFrame } from "../src/particles.js";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const host = await readFile(new URL("../src/particles.js", import.meta.url), "utf8");
const field = await readFile(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");
const render = await readFile(new URL("../src/shaders/particles.wgsl", import.meta.url), "utf8");

assert.match(main, /CONFIG_SCHEMA_VERSION = (4[5-9]|[5-9][0-9])/);
assert.doesNotMatch(main, /subgroup\("rain"/);
assert.match(main, /subgroup\("emission"/);
assert.match(main, /particleEmitterMouseRotation/);
assert.match(main, /particleCollectorThreshold/);
assert.match(main, /normalizeFoxImport\(JSON.parse\(await file.text\(\)\), migrateConfig\)/);
assert.match(host, /particleEmitMain/);
const emitGroup = host.split("const emitBindGroup = device.createBindGroup({")[1].split("const seedEmissionBindGroup")[0];
const emitBindings = Array.from(emitGroup.matchAll(/binding: (\d+)/g), match => Number(match[1]));
assert.deepEqual(emitBindings, [35, 36, 39, 62, 63, 65, 66, 67, 82, 91, 92, 68], "Emit Bind Group must match WGSL reflected 12-entry crystal-enabled layout");
assert.match(host, /particleCollectMain/);
assert.match(host, /emissionAccumulator/);
assert.match(field, /fn particleInsideCollector/);
assert.match(field, /if \(!particleInsideCollector\(state.positionRadius.xyz\)\)/);
assert.match(field, /length\(state.velocityLife.xyz\) >= particleEmissionConfig.settings.x/);
assert.match(field, /state.positionRadius.w = -abs/);
assert.match(field, /particleStates\[candidate\].positionRadius.w > 0.0/);
assert.match(render, /particleStates\[instanceIndex\].positionRadius.w <= 0.0/);
assert.match(field, /particleStates\[index\].positionRadius.w <= 0.0/);
assert.match(field, /atomicAdd\(&particleEmissionCounter, 1u\)/);
assert.match(field, /particleIntrinsicIdentity\[index\] = identity/);

const frame = emissionFrame(
  2, { position: [0,0,-2], rotation: [0,0,0], scale: [1,1,1] },
  [1,2,3], [0,0,-1],
);
for (let i=0;i<3;i++) assert.ok(Math.abs(frame.origin[i] - [1,2,1][i]) < 1e-9);
assert.ok(Math.abs(frame.axes[2][2] - 1) < 1e-9);
const aim = emissionFrame(
  2, { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] },
  [0,0,0], [1,0,0],
);
assert.ok(Math.abs(aim.axes[2][0] + 1) < 1e-9, "local -Z must aim along the mouse ray");

const migrateStart=main.indexOf("function migrateV44ToV45(");
const migrateEnd=main.indexOf("function migrateConfig(document)",migrateStart);
assert.ok(migrateStart>=0 && migrateEnd>migrateStart);
const migrate=runInNewContext(
  main.slice(migrateStart,migrateEnd)+"; migrateV44ToV45", {});
const original = {
  version:44, savedAt:"2026-10-19T19:32:09.658Z",
  gpu: {camera:{position:[1,2,3,0]}},
  cpu:{particles: {
    rain:true, rainMinimumHeight:-2.05, rainStartingHeight:0.15,
    count:262144, gravity:-2.67, graphTension:13.97,
    mouseInjection:true, agentInjection:false,
  }},
  ui:{dropdowns:{
    "simulation/particles/collision":false,
    "simulation/particles/mouse injection":true,
    "simulation/particles/agent injection":false,
    "simulation/particles/rain":false,
  }},
};
const migrated=migrate(original);
assert.equal(migrated.version,45);
assert.equal(migrated.cpu.particles.count,262144);
assert.equal(migrated.cpu.particles.gravity,-2.67);
assert.equal(migrated.cpu.particles.graphTension,13.97);
assert.equal(migrated.cpu.particles.emission.emit,true);
assert.equal(migrated.cpu.particles.emission.collect,false);
assert.equal("rain" in migrated.cpu.particles,false);
assert.equal(migrated.ui.dropdowns["simulation/particles/dynamics/collision"],false);
assert.equal(migrated.ui.dropdowns["simulation/particles/dynamics/collision/mouse"],true);
assert.equal(migrated.ui.dropdowns["simulation/particles/dynamics/communication/mouse"],false);
assert.equal(original.version,44,"migration must not mutate original");
console.log("Particle emission + config migration checks passed");
