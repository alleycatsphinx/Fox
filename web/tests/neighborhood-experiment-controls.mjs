import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
const host=await readFile(new URL("../src/particles.js",import.meta.url),"utf8");
const field=await readFile(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
const visual=await readFile(new URL("../src/locality-curve-visualizer.js",import.meta.url),"utf8");

test("physics and neighborhood rebuild are independently controllable",()=>{
  assert.match(main,/particlePhysicsIntegrationEnabled: true/);
  assert.match(main,/particleNeighborhoodRebuildEnabled: true/);
  assert.match(main,/field\("physics integration"/);
  assert.match(main,/field\("neighborhood rebuild"/);
  assert.match(host,/if \(physicsIntegrationEnabled\)/);
  assert.match(host,/else if \(neighborhoodRebuildEnabled\)/);
  assert.match(host,/neighborhoodRebuildEnabled &&\n        \(graphDynamicsActive/);
  assert.match(host,/spatialDirty &&\n      neighborhoodRebuildEnabled/);
});

test("moving physics can keep a locked graph and frozen physics can advance sorting",()=>{
  assert.match(host,/Research mode: advance locality\/sort\/KNN while particle state is/);
  assert.match(host,/bit-for-bit frozen/);
  assert.match(host,/physicsIntegrationEnabled/);
  assert.match(host,/neighborhoodRebuildEnabled/);
});

test("neighborhood benchmark action disables SDF and collision contamination",()=>{
  assert.match(main,/prepareNeighborhoodBenchmark/);
  assert.match(main,/cpuInput\.fieldRenderEnabled = false/);
  assert.match(main,/cpuInput\.fieldVoxelizeEnabled = false/);
  assert.match(main,/cpuInput\.collisionDistanceFieldEnabled = false/);
  assert.match(main,/cpuInput\.particleImplicitCollision = false/);
  assert.match(main,/cpuInput\.particleVoxelCollision = false/);
  assert.match(main,/cpuInput\.particleSurfaceAttraction = 0/);
  assert.match(main,/Disable SDF \+ collisions/);
});

test("random initialization fills the full volume and sphere is hull-only",()=>{
  assert.match(field,/fill the complete configured/);
  assert.match(field,/position = particleConfig\.volumeMin\.xyz \+ random \* extent/);
  const reset=field.slice(field.indexOf("fn particleResetMain"),field.indexOf("@compute @workgroup_size(256)",field.indexOf("fn particleResetMain")+32));
  assert.doesNotMatch(reset,/let margin = extent \* 0\.08/);
  assert.match(field,/sphericalFibonacciHighp/);
  assert.match(field,/position = center \+ direction \* shellRadius/);
  assert.match(main,/random \(full volume\)/);
  assert.match(main,/sphere \(hull\)/);
});

test("new scheduler controls persist through configuration save and load",()=>{
  assert.match(main,/physicsIntegration: cpuInput\.particlePhysicsIntegrationEnabled/);
  assert.match(main,/neighborhoodRebuild: cpuInput\.particleNeighborhoodRebuildEnabled/);
  assert.match(main,/\["physicsIntegration", "particlePhysicsIntegrationEnabled"\]/);
  assert.match(main,/\["neighborhoodRebuild", "particleNeighborhoodRebuildEnabled"\]/);
});

test("full and real locality curves are independent address-faithful world overlays",()=>{
  assert.match(visual,/FULL WORLD/);
  assert.match(visual,/REAL WORLD/);
  assert.match(visual,/let showFullWorld = true/);
  assert.match(visual,/let showRealWorld = false/);
  assert.match(visual,/particleStateBuffer/);
  assert.match(visual,/particleOrderBuffer/);
  assert.match(visual,/particleKeyBuffer/);
  assert.match(visual,/primitive: \{ topology: "line-list" \}/);
  assert.match(visual,/encodeFullVolumeSort\(encoder\)/);
  assert.match(visual,/worldPass\.drawIndirect\(fullDrawIndirectBuffer, 0\)/);
  assert.match(visual,/worldPass\.draw\(\(Math\.floor\(Number\(state\.count\)\) - 1\) \* 2\)/);
  assert.match(field,/particleLocalityDebugInitRepresentatives/);
  assert.match(field,/particleLocalityDebugBuildVolumeMain/);
  assert.match(field,/atomicAdd\(&localityDebugCellHeads\[base\], coord\.x\)/);
  assert.match(field,/atomicAdd\(&localityDebugCellHeads\[base \+ 3u\], 1u\)/);
  assert.match(field,/particleLocalityDebugFinalizeDraw/);
  assert.match(field,/mix\(\s*particleConfig\.volumeMin\.xyz,\s*particleConfig\.volumeMax\.xyz,\s*unit\s*\)/s);
  assert.match(field,/particleDebugSortedKeys\[slot\]/);
  assert.match(field,/gap > 0u && gap <= maxAddressGap/);
  assert.match(field,/localityDebugVolumeOrderRead\[slot\]/);
  assert.match(field,/localityDebugCellStatsRead\[statsBase \+ 3u\]/);
  assert.doesNotMatch(visual,/mapAsync|copyBufferToBuffer/);
});
