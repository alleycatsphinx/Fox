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
assert.match(host, /binding: 42, resource: splatCoverageView/);
assert.match(host, /setSplatCoverageView\(view\)/);
assert.match(render, /@binding\(42\) var splatCoverageTexture/);
assert.match(render, /fn particleSplatTransmission/);
assert.match(render, /textureLoad\(splatCoverageTexture/);
assert.match(render, /out\.color = particleBaseColorForIndex\(endpointIndex\)/);
assert.match(render, /return vec4<f32>\(in\.color, alpha\)/);
assert.match(render, /particleSplatTransmission\(in\.position\.xy\)/);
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
assert.match(main, /subgroup\("rain"/);
assert.match(main, /field\("active", "particleRainEnabled"/);
assert.match(main, /field\("minimum height", "particleRainMinimumHeight"/);
assert.match(main, /field\("starting height", "particleRainStartingHeight"/);
assert.match(main, /rain: cpuInput\.particleRainEnabled/);
assert.match(main, /e\.code === "KeyR"/);
assert.match(main, /!e\.metaKey/);
assert.match(main, /!e\.ctrlKey/);
assert.match(main, /particleSystem\.requestReset\(\)/);
assert.match(main, /\["rain", "particleRainEnabled"\]/);
assert.match(host, /rain = false/);
assert.match(host, /rainMinimumHeight = -0\.5/);
assert.match(host, /rainStartingHeight = 0\.5/);
assert.match(host, /mouseInjection = false/);
assert.match(host, /renderEnabled \? 2 : 0/);
assert.match(host, /edgeEnabled \? 4 : 0/);
assert.match(field, /particleConfig\.control\.w & 1u/);
assert.match(field, /position\.y <= rainMinimumY/);
assert.match(field, /mix\(minBound\.x, maxBound\.x, randomX\)/);
assert.match(field, /rainStartingY/);
assert.match(field, /mix\(minBound\.z, maxBound\.z, randomZ\)/);
assert.match(field, /velocity = vec3<f32>\(0\.0\)/);
assert.match(field, /let startPosition = position/);
assert.match(field, /let sweptBottomCrossing/);
assert.match(field, /startPosition\.y \+ displacement\.y <= rainMinimumY/);
assert.match(field, /position\.y <= rainMinimumY \|\| sweptBottomCrossing/);
assert.match(main, /subgroup\("mouse injection"/);
assert.match(main, /field\("active", "particleMouseInjectionEnabled"/);
assert.match(main, /field\("radius", "particleMouseCapsuleRadius"/);
assert.match(main, /field\("restitution force", "particleMouseCapsuleRestitution"/);
assert.match(main, /field\("velocity", "particleMouseCapsuleVelocity"/);
assert.match(main, /subgroup\("flocking"/);
assert.match(main, /field\("separation", "particleBoidsSeparation"/);
assert.match(main, /field\("alignment", "particleBoidsAlignment"/);
assert.match(main, /field\("cohesion", "particleBoidsCohesion"/);
assert.doesNotMatch(main, /field\("flow", "particleFlow"/);
assert.doesNotMatch(main, /field\("render", "particleRenderEnabled"/);
assert.match(main, /sourceRender\.name = "systems"/);
assert.doesNotMatch(main, /spec\.key !== "particleRenderEnabled"/);
assert.match(host, /Particles \/ Boids Steering/);
assert.match(host, /particleFlockingMain/);
assert.match(host, /steeringBuffer/);
assert.match(host, /binding: 41, resource: \{ buffer: steeringBuffer \}/);
assert.match(field, /fn particleFlockingMain/);
assert.match(field, /separationForce/);
assert.match(field, /alignmentForce/);
assert.match(field, /cohesionForce/);
assert.match(field, /particleSteering\[index\]/);
assert.match(host, /PARTICLE_CONFIG_BYTES = 144/);
assert.match(host, /function rayBoxInterval/);
assert.match(host, /capsuleMouseWasDown/);
assert.match(host, /capsuleTravelRemaining/);
assert.match(host, /f32\.set\(\[\s*capsulePrevious\[0\]/);
assert.match(host, /capsuleActiveForFrame \? 8 : 0/);
assert.match(field, /capsuleA: vec4<f32>/);
assert.match(field, /capsuleB: vec4<f32>/);
assert.match(field, /capsuleVelocityActive: vec4<f32>/);
assert.match(field, /fn particleCapsuleSdf/);
assert.match(field, /fn particleApplyCapsuleImpulse/);
assert.match(field, /relativeVelocity = velocity - capsuleVelocity/);
assert.match(field, /1\.0 \+ restitution/);
assert.match(field, /particleClampMagnitude\(\s*velocity,/);
assert.doesNotMatch(field, /rate \* dt/);
assert.doesNotMatch(field, /randomPick/);
assert.match(main, /cpuInput\.particleMouseInjectionEnabled && cameraLocked/);
assert.match(main, /mouseDown: fluidPointer\.down/);
assert.match(main, /cameraPosition: state\.cameraPosition/);
assert.match(main, /cameraForward: state\.cameraForward/);
assert.match(main, /cpuInput\.fluidMouseInjectionEnabled && cameraLocked/);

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

assert.doesNotMatch(field, /\blet self\b/);
assert.doesNotMatch(field, /\bself\./);


assert.doesNotMatch(host, /PARTICLE_LOCALITY_SLICE_TARGET/);
assert.match(host, /function encodeCellGrid/);
assert.match(host, /function encodeNeighborGraph/);
assert.match(host, /Build Boids Locality/);
assert.match(host, /renderModeValue === 1/);
assert.match(field, /fn particleFlockingMain/);
assert.match(field, /particleCellHeads/);
assert.match(field, /particleNext\[candidate\]/);
assert.match(field, /examined >= 32u/);
assert.match(field, /found >= requested/);
assert.match(field, /fn particleNeighborsMain[\s\S]*let index = id\.x/);
const simBindStart = host.indexOf("Particles / Simulation Bind Group");
const simBindEnd = host.indexOf("Particles / Boids Steering Bind Group");
const simBindBlock = host.slice(simBindStart, simBindEnd);
assert.doesNotMatch(simBindBlock, /binding: 30/);
assert.doesNotMatch(simBindBlock, /binding: 39/);
assert.match(simBindBlock, /binding: 41/);
const boidsBindStart = host.indexOf("Particles / Boids Steering Bind Group");
const boidsBindEnd = host.indexOf("Particles / Locality Bind Group");
const boidsBindBlock = host.slice(boidsBindStart, boidsBindEnd);
assert.match(boidsBindBlock, /binding: 37/);
assert.match(boidsBindBlock, /binding: 38/);
assert.doesNotMatch(boidsBindBlock, /binding: 39/);

assert.match(field, /fn particleSafeDirection/);
assert.match(field, /fn particleClampMagnitude/);
assert.match(field, /separation = separation \+ particleSafeDirection\(delta\)/);
assert.match(field, /particleSafeDirection\(\s*alignment \* invCount - selfVelocity/);
assert.match(field, /particleSafeDirection\(\s*cohesionCenter \* invCount - selfPosition/);
assert.match(field, /particleClampMagnitude\(rawSteering, 4\.0\)/);
assert.match(field, /let wallMargin = max/);
assert.match(field, /var wallSteering = vec3<f32>\(0\.0\)/);
assert.match(field, /particleClampMagnitude\(wallSteering, 1\.0\) \* 4\.0 \* dt/);
assert.doesNotMatch(field, /delta \/ max\(distance2/);
assert.doesNotMatch(field, /var launch = particleSafeDirection/);
assert.match(render, /return 1\.0 - coverage \* 0\.7/);

assert.match(main, /particleSurfaceAttraction: 0/);
assert.match(main, /field\("surface attraction", "particleSurfaceAttraction"/);
assert.match(main, /surfaceAttraction: cpuInput\.particleSurfaceAttraction/);
assert.match(host, /surfaceAttraction = 0/);
assert.match(host, /Math\.max\(surfaceAttraction, 0\)/);
assert.match(field, /fn particleSurfaceGradient/);
assert.match(field, /fn particleSurfaceAttraction/);
assert.match(field, /gradient \/ \(4\.0 \* e\)/);
assert.match(field, /abs\(distance\) \* 0\.25/);
assert.match(field, /particleConfig\.shapeTime\.y \* 0\.5/);
assert.match(field, /-distance \* gradient \/ \(gradient2 \+ regularization\)/);
assert.match(field, /particleClampMagnitude\(\s*attraction,\s*strength/);
assert.match(field, /particleSurfaceAttraction\(position, radius\) \* dt/);

assert.match(render, /fn particleHiddenClip\(\)/);
assert.match(render, /return vec4<f32>\(0\.0, 0\.0, -1\.0, 1\.0\)/);
assert.doesNotMatch(render, /vec4<f32>\(2\.0, 2\.0, 1\.0, 1\.0\)/);
assert.match(render, /if \(depth <= max\(config\.nearPlane, 1e-5\)\) \{\s*return particleHiddenClip\(\)/);

assert.doesNotMatch(field, /fn particleSurfaceGradient[\s\S]*return normalize\(/);
assert.match(main, /const edgeOpacity = particles\.fields\.find/);
assert.match(main, /spec\.key === "particleEdgeOpacity"/);

assert.match(main, /particleEdgeOpacity: 0\.22/);
assert.match(main, /field\("edge opacity", "particleEdgeOpacity"/);
assert.match(main, /particleWallRestitution: 1\.0/);
assert.match(main, /field\("wall restitution", "particleWallRestitution"/);
assert.match(main, /e\.code === "KeyR"[\s\S]*particleSystem\.requestReset\(\)/);
assert.match(main, /function scheduleParticleStartupReset\(\)/);
assert.match(main, /window\.setTimeout\(\(\) => \{\s*particleSystem\.requestReset\(\);\s*\}, 1000\)/);
assert.match(host, /edgeOpacity = 0\.22/);
assert.match(host, /wallRestitution = 1/);
assert.match(host, /Math\.min\(Math\.max\(wallRestitution, 0\), 1\)/);
assert.match(host, /Math\.min\(Math\.max\(edgeOpacity, 0\), 1\)/);
assert.match(field, /fn particleVectorValid/);
assert.match(field, /all\(value == value\)/);
assert.match(field, /!particleVectorValid\(position\) \|\| !particleVectorValid\(velocity\)/);
assert.match(field, /clamp\(particleConfig\.volumeMax\.w, 0\.0, 1\.0\)/);
assert.match(field, /particleConfig\.control\.w & 8u/);
assert.doesNotMatch(field, /capsuleVelocityActive\.w <= 0\.5/);
assert.match(render, /fn particleRenderSafeDirection/);
assert.doesNotMatch(render, /let worldNormal = normalize\(/);
assert.match(render, /out\.alpha = clamp\(particleConfig\.capsuleVelocityActive\.w, 0\.0, 1\.0\)/);

assert.match(main, /particleInitializationMode: 0/);
assert.match(main, /field\("initialization", "particleInitializationMode"/);
assert.match(main, /\{ value: 0, label: "random" \}/);
assert.match(main, /\{ value: 1, label: "sphere" \}/);
assert.match(host, /let initializationModeValue = 0/);
assert.match(host, /initializationModeValue << 4/);
assert.match(field, /let initializationMode = \(particleConfig\.control\.w >> 4u\) & 1u/);
assert.match(field, /let goldenAngle = 2\.39996322972865332/);
assert.match(field, /let sample = f32\(index\) \+ 0\.5/);
assert.match(field, /let inward = particleSafeDirection\(center - position\)/);
assert.match(field, /velocity = inward \* initialSpeed/);
