import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const host = await readFile(new URL("../src/particles.js", import.meta.url), "utf8");
const field = await readFile(
  new URL("../src/shaders/field.wgsl", import.meta.url),
  "utf8"
);
const render = await readFile(
  new URL("../src/shaders/particles.wgsl", import.meta.url),
  "utf8"
);
const voxel = await readFile(new URL("../src/voxel.js", import.meta.url), "utf8");

assert.match(main, /createParticleSystem/);
assert.match(main, /name: "particles-sim"/);
assert.match(main, /name: "particles-render"/);
assert.match(main, /particleSystem\.updateFrame/);
assert.match(main, /particleSystem\.encodeSimulation/);
assert.match(main, /particleSystem\.encodeRender/);
assert.match(main, /particleCount: 262144/);
assert.match(main, /actionField\("state", "resetParticles", "Reset"\)/);
assert.match(main, /migrateV30ToV31/);

assert.match(host, /PARTICLE_MAX_COUNT = 262144/);
assert.match(host, /PARTICLE_CELL_DIM = 64/);
assert.match(host, /PARTICLE_NEIGHBOR_SLOTS = 8/);
assert.match(host, /activeCameraBuffer/);
assert.match(host, /binding: 30, resource: \{ buffer: activeCameraBuffer \}/);
assert.match(host, /binding: 40, resource: fieldDepthView/);
assert.match(host, /setFieldDepthView\(view\)/);
assert.match(host, /encoder\.clearBuffer\(cellHeadBuffer\)/);
assert.match(host, /particleResetMain/);
assert.match(host, /particleSimulateMain/);
assert.match(host, /particleBuildCellsMain/);
assert.match(host, /particleNeighborsMain/);
assert.match(host, /pass\.draw\(2, count \* neighborCount\)/);
assert.match(host, /pass\.draw\(4, count\)/);

assert.match(field, /struct ParticleConfig/);
assert.match(field, /struct ParticleState/);
assert.match(field, /@binding\(35\).*particleConfig/);
assert.match(field, /@binding\(36\).*particleStates/);
assert.match(field, /@binding\(37\).*particleCellHeads/);
assert.match(field, /@binding\(38\).*particleNext/);
assert.match(field, /@binding\(39\).*particleNeighbors/);
assert.match(field, /fn particleCollisionSample/);
assert.match(field, /mapScene\(position\)/);
assert.match(field, /voxelSampleWorld\(position\)/);
assert.match(field, /initial\.y > travelLength \+ radius/);
assert.match(field, /for \(var stepIndex = 0u; stepIndex < 12u/);
assert.match(field, /atomicExchange\(&particleCellHeads\[cell\], index \+ 1u\)/);
assert.match(field, /traversed >= 32u/);
assert.match(main, /field\("rain", "particleRainEnabled"/);
assert.match(main, /rain: cpuInput\.particleRainEnabled/);
assert.match(main, /e\.code === "KeyR"/);
assert.match(main, /!e\.metaKey/);
assert.match(main, /!e\.ctrlKey/);
assert.match(main, /particleSystem\.requestReset\(\)/);
assert.match(main, /\["rain", "particleRainEnabled"\]/);
assert.match(host, /rain = false/);
assert.match(host, /renderEnabled \? 2 : 0/);
assert.match(host, /edgeEnabled \? 4 : 0/);
assert.match(field, /particleConfig\.control\.w & 1u/);
assert.match(field, /position\.y <= minBound\.y/);
assert.match(field, /mix\(minBound\.x, maxBound\.x, randomX\)/);
assert.match(field, /maxBound\.y/);
assert.match(field, /mix\(minBound\.z, maxBound\.z, randomZ\)/);
assert.match(field, /velocity = vec3<f32>\(0\.0\)/);
assert.match(field, /let startPosition = position/);
assert.match(field, /let sweptBottomCrossing/);
assert.match(field, /startPosition\.y \+ displacement\.y <= minBound\.y/);
assert.match(field, /position\.y <= minBound\.y \|\| sweptBottomCrossing/);

const fieldConfig = field.slice(
  field.indexOf("struct Config {"),
  field.indexOf("};", field.indexOf("struct Config {")) + 2
);
const particleConfig = render.slice(
  render.indexOf("struct Config {"),
  render.indexOf("};", render.indexOf("struct Config {")) + 2
);
assert.equal(particleConfig, fieldConfig);
assert.match(render, /light: vec4<f32>/);
assert.match(render, /particlePointVertex/);
assert.match(render, /particleConfig\.control\.w & 2u/);
assert.match(render, /particleConfig\.control\.w & 4u/);
assert.doesNotMatch(main, /field\("render points", "particleRenderEnabled"/);
assert.match(render, /worldRadius = max\(state\.positionRadius\.w, 1e-7\)/);
assert.match(render, /worldRadius \/ \(centerDepth \* tanY\)/);
assert.match(render, /sphereZ = sqrt/);
assert.match(render, /centerWorld: vec3<f32>/);
assert.match(render, /config\.cameraRight\.xyz \* in\.local\.x/);
assert.match(render, /config\.cameraUp\.xyz \* in\.local\.y/);
assert.match(render, /config\.light\.xyz - surfacePosition/);
assert.match(render, /dot\(worldNormal, lightDirection\)/);
assert.match(render, /frontDepth = in\.viewDepth - sphereZ \* in\.worldRadius/);
assert.doesNotMatch(main, /field\("scale", "particlePointSize"/);
assert.match(main, /renderMode: cpuInput\.particleRenderMode/);
assert.match(render, /@binding\(30\) var<uniform> activeCamera/);
assert.match(render, /@binding\(40\) var fieldDepthTexture/);
assert.match(render, /activeCamera\.positionClearance\.xyz/);
assert.match(render, /fn particleOccluded/);
assert.match(render, /textureLoad\(fieldDepthTexture/);
assert.match(render, /particlePointFragment/);
assert.match(main, /field\("mode", "particleRenderMode"/);
assert.match(main, /\{ value: 0, label: "white" \}/);
assert.match(main, /\{ value: 1, label: "density" \}/);
assert.match(main, /\{ value: 2, label: "velocity" \}/);
assert.match(main, /\{ value: 3, label: "direction" \}/);
assert.match(render, /particleDiagnosticGradient/);
assert.match(render, /particleDensity/);
assert.match(render, /particleDirectionValue/);
assert.match(render, /var baseColor = vec3<f32>\(1\.0\)/);
assert.match(host, /renderModeValue << 8/);
assert.match(host, /edgeEnabled \|\| renderModeValue === 1/);
assert.match(host, /binding: 39, resource: \{ buffer: neighborBuffer \}/);
assert.match(render, /particleEdgeVertex/);
assert.match(render, /particleEdgeFragment/);
assert.match(render, /neighbor <= particleIndex/);
assert.match(render, /particleDepth <= nearLimit \|\| neighborDepth <= nearLimit/);
assert.match(render, /Cull both vertices whenever either endpoint is behind the near plane/);

assert.match(voxel, /get particleCollisionResources\(\)/);
assert.match(voxel, /voxelConfigBuffer/);
assert.match(voxel, /pageTableBuffer/);
assert.match(voxel, /brickDistanceBuffer/);
assert.match(voxel, /refinedDistanceBuffer/);
assert.match(voxel, /refinedNodeBuffer/);
assert.match(voxel, /grandchildDistanceBuffer/);

console.log("Fox GPU particle/spatial integration tests passed");
