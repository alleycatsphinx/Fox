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
const gaussianRenderIndex = main.indexOf('name: "splat-render"');
const gaussianSurfaceIndex = main.indexOf('name: "splat-particle-surface"');
const particleRenderIndex = main.indexOf('name: "particles-render"');
assert.ok(gaussianRenderIndex >= 0);
assert.ok(gaussianSurfaceIndex > gaussianRenderIndex);
assert.ok(particleRenderIndex > gaussianSurfaceIndex);
assert.match(main, /splatSystem\.encodeParticleSurface/);
assert.match(main, /particleSystem\.setSplatSurfaceView/);

assert.match(main, /particleCount: 262144/);
assert.match(main, /actionField\("state", "resetParticles", "Reset"\)/);
assert.match(main, /migrateV30ToV31/);

assert.match(host, /PARTICLE_MAX_COUNT = 262144/);
assert.match(host, /PARTICLE_CELL_DIM = 64/);
assert.match(host, /PARTICLE_NEIGHBOR_SLOTS = 24/);
assert.match(host, /PARTICLE_NEIGHBOR_RELAXATIONS = 2/);
assert.match(host, /activeCameraBuffer/);
assert.match(host, /binding: 30, resource: \{ buffer: activeCameraBuffer \}/);
assert.match(host, /binding: 40, resource: fieldDepthView/);
assert.match(host, /binding: 42, resource: splatCoverageView/);
assert.match(host, /binding: 45, resource: splatSurfaceView/);
assert.match(host, /setSplatCoverageView\(view\)/);
assert.match(host, /setSplatSurfaceView\(view\)/);
assert.match(render, /@binding\(42\) var splatCoverageTexture/);
assert.match(render, /@binding\(45\) var splatParticleSurfaceTexture/);
assert.match(render, /fn particleSplatTransmission/);
assert.match(render, /textureLoad\(splatCoverageTexture/);
assert.match(render, /out\.color = particleSmoothedColorForIndex\(endpointIndex\)/);
assert.match(render, /return vec4<f32>\(color, alpha\)/);
assert.match(
  render,
  /particleSplatTransmission\(in\.position\.xy, frontDepth\)/
);
assert.match(
  render,
  /particleSplatTransmission\(in\.position\.xy, in\.viewDepth\)/
);
assert.match(render, /surfaceWorld = surface\.rgb \/ max\(surface\.a, 1e-6\)/);
assert.match(render, /particleViewDepth <= surfaceViewDepth \+ tolerance/);
assert.match(host, /setFieldDepthView\(view\)/);
assert.match(host, /encoder\.clearBuffer\(cellHeadBuffer\)/);
assert.match(host, /particleResetMain/);
assert.match(host, /particleSimulateMain/);
assert.match(host, /particleBuildCellsMain/);
assert.match(host, /particleNeighborsMain/);
assert.match(host, /pass\.draw\(2, count \* renderNeighborCount\)/);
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
assert.match(field, /atomicAdd\(&particleCellHeads\[cell\], 1u\)/);
assert.match(field, /Morton\/Z curve/);
assert.match(field, /PARTICLE_NEIGHBOR_WINDOW: u32 = 192u/);
assert.match(field, /PARTICLE_NEIGHBOR_SHARED_WINDOW: u32 = 256u/);
assert.match(field, /PARTICLE_NEIGHBOR_HYSTERESIS2: f32 = 0\.9025/);
assert.match(field, /Seed the new search from the previous graph/);
assert.match(field, /bestPersistent\[slot\] = 1u/);
assert.match(field, /worstDistance \* PARTICLE_NEIGHBOR_HYSTERESIS2/);
assert.match(field, /particleNeighborSharedPosition/);
assert.match(field, /let seedCount = min\(requested, 3u\)/);
assert.match(field, /bestDistance\[slot\] < 1e29/);
assert.match(field, /particleNeighborRelaxMain/);
assert.match(field, /particleGraphDynamicsMain/);
assert.match(field, /particleConfig\.graphDynamics\.x \* compression \* compression/);
assert.match(field, /relativeNormalVelocity/);
assert.match(field, /particleGraphForce\[index\]/);
assert.match(host, /Graph Material Dynamics/);
assert.match(host, /binding: 62, resource: \{ buffer: graphForceBuffer \}/);
assert.match(main, /graph material/);
assert.match(main, /particleGraphCompression/);
assert.match(main, /particleGraphNormalDamping/);
assert.match(field, /particleNeighborCommitMain/);
assert.doesNotMatch(field, /traversed >= 32u/);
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
assert.match(field, /mix\(rainMinXZ\.x, rainMaxXZ\.x, randomX\)/);
assert.match(field, /rainStartingY/);
assert.match(field, /mix\(rainMinXZ\.y, rainMaxXZ\.y, randomZ\)/);
assert.match(field, /velocity = vec3<f32>\(0\.0\)/);
assert.match(field, /let rainInsetXZ = rainSpanXZ \* 0\.04/);
assert.match(field, /let generationChanged = abs\(previous\.w - state\.velocityLife\.w\) > 0\.5/);
assert.match(field, /if \(generationChanged\) \{[\s\S]*let neighborBase = index \* PARTICLE_NEIGHBOR_SLOTS/);
assert.match(field, /particleNeighbors\[neighborBase \+ neighborSlot\] = PARTICLE_EMPTY/);
const smoothBindStart = host.indexOf("Particles / Render Position Smooth Bind Group");
const smoothBindEnd = host.indexOf("Particles / SDF Shadow Bind Group");
const smoothBindBlock = host.slice(smoothBindStart, smoothBindEnd);
assert.match(smoothBindBlock, /binding: 39/);
assert.match(field, /let startPosition = position/);
assert.match(field, /let sweptBottomCrossing/);
assert.match(field, /startPosition\.y \+ displacement\.y <= rainMinimumY/);
assert.match(field, /position\.y <= rainMinimumY \|\| sweptBottomCrossing/);
assert.match(main, /subgroup\("mouse injection"/);
assert.match(main, /field\("active", "particleMouseInjectionEnabled"/);
assert.match(main, /field\("radius", "particleMouseCapsuleRadius"/);
assert.match(main, /field\("restitution force", "particleMouseCapsuleRestitution"/);
assert.match(main, /field\("velocity", "particleMouseCapsuleVelocity"/);
assert.match(host, /PARTICLE_CONFIG_BYTES = 384/);
assert.match(host, /function rayBoxInterval/);
assert.match(host, /capsuleMouseWasDown/);
assert.match(host, /capsuleLength/);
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
assert.match(main, /mouseInjection: cpuInput\.particleMouseInjectionEnabled/);
assert.match(main, /const particleInjectionDirection = \(\(\) =>/);
assert.match(main, /showParticleInjectionPulse\(event\)/);
assert.match(main, /mouseDown: fluidPointer\.down/);
assert.match(main, /cameraPosition: state\.cameraPosition/);
assert.match(main, /cameraForward: particleInjectionDirection/);
assert.match(main, /mouseInjection: cpuInput\.fluidMouseInjectionEnabled/);
assert.match(main, /const pointerLocked = document\.pointerLockElement === canvas/);
assert.match(main, /mouseX: pointerLocked \? 0 : fluidPointer\.x/);
assert.match(main, /mouseY: pointerLocked \? 0 : fluidPointer\.y/);
assert.doesNotMatch(main, /\bcameraLocked\b/);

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
assert.match(main, /\{ value: 0, label: "color" \}/);
assert.match(main, /\{ value: 1, label: "velocity" \}/);
assert.match(main, /\{ value: 2, label: "direction" \}/);
assert.match(main, /\{ value: 3, label: "delta" \}/);
assert.match(render, /fn particleGradient/);
assert.match(render, /particleNeighborhoodDelta/);
assert.match(render, /normalize\(abs\(velocity\)\)/);
assert.match(render, /renderColor/);
assert.match(render, /renderVelocity/);
assert.match(render, /renderDirection/);
assert.match(render, /renderDelta/);
assert.match(host, /renderModeValue << 8/);
assert.match(host, /agentCommunicationActive \|\| lightingActive \|\| topologyActive/);
assert.match(host, /binding: 39, resource: \{ buffer: neighborBuffer \}/);
assert.match(render, /particleEdgeVertex/);
assert.match(render, /particleEdgeFragment/);
assert.match(render, /mix\(1\.0, 0\.45, smoothstep\(0\.05, 0\.18, apparentRadius\)\)/);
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


assert.match(main, /\{ value: 4, label: "density" \}/);
assert.match(main, /\{ value: 5, label: "agent" \}/);
assert.match(main, /subgroup\("communication"/);
assert.match(main, /particleAgentRate/);
const resetBindStart = host.indexOf("Particles / Reset Bind Group");
const resetBindEnd = host.indexOf("let fluidStateA", resetBindStart);
const resetBindBlock = host.slice(resetBindStart, resetBindEnd);
assert.match(resetBindBlock, /binding: 35/);
assert.match(resetBindBlock, /binding: 36/);
assert.match(resetBindBlock, /binding: 39/);
assert.match(resetBindBlock, /binding: 63/);
assert.doesNotMatch(resetBindBlock, /binding: 44/);

assert.match(host, /Particles \/ Agent Communication/);
assert.match(host, /binding: 63, resource: \{ buffer: agentStateBuffer \}/);
assert.match(host, /binding: 64, resource: \{ buffer: agentScratchBuffer \}/);
assert.match(host, /binding: 65, resource: \{ buffer: topologyBuffer \}/);
assert.match(host, /Particles \/ Topology/);
assert.match(host, /Particles \/ Light Transport/);
assert.match(field, /particleTopologyMain/);
assert.match(field, /particleLightTransportMain/);
assert.match(render, /particleTopologyState/);
assert.match(main, /particleSimulationSpeed/);
assert.match(main, /particlePhysicsPasses/);
assert.match(main, /particleCommunicationPasses/);
assert.match(main, /particleLightingPasses/);
assert.match(host, /simulatedDt \/ physicsPasses/);
assert.match(field, /particleAgentCommunicateMain/);
assert.match(host, /rateDrivenCommunicationPasses/);
assert.match(host, /Math\.ceil\(Math\.max\(Number\(agentRate\) \|\| 0, 0\) \/ 4\)/);
assert.match(host, /const communicationDt = Math\.min\(frameDt, 0\.05\)/);
assert.match(host, /communicationDecayDt/);
assert.match(field, /let currentDelta = current\.rgb - intrinsic/);
assert.match(field, /particleIntrinsicIdentity\[neighbor\]\.rgb/);
assert.match(field, /let messageWeight = max\(dot\(neighborDelta, neighborDelta\), 1e-6\)/);
assert.match(field, /communicationRate \* dt \* 4\.0/);
assert.match(field, /let effectiveSelfWeight = selfWeight \* selfPresence/);
assert.match(field, /clamp\(intrinsic \+ nextDelta/);
assert.doesNotMatch(field, /nextRgb = nextRgb \* exp\(-lossRate \* dt\)/);
assert.match(field, /particleAgentCommitMain/);
assert.match(field, /particleAgentIdentity/);
assert.match(render, /mode == 5u/);
assert.match(render, /particleAgentState\[index\]\.rgb/);
assert.match(render, /fwidth\(r2\)/);
assert.match(render, /let edgeAA = clamp/);
assert.match(main, /subgroup\("density"/);
assert.match(main, /particleDensityOpacity/);
assert.match(main, /particleDensityGain/);
assert.match(main, /particleDensityMinimum/);
assert.match(main, /particleDensityMaximum/);
assert.match(main, /particleDensityReverse/);
assert.match(host, /const PARTICLE_CONFIG_BYTES = 384/);
assert.match(host, /renderModeValue = Math\.min\(Math\.max\(Math\.floor\(renderMode\), 0\), 6\)/);
assert.match(host, /renderModeValue === 3 \|\| renderModeValue === 4/);
assert.match(render, /renderDensity: vec4<f32>/);
assert.match(render, /fn particleDensity\(index: u32\)/);
assert.match(render, /let proximity = clamp\(1\.0 - distance \/ radius, 0\.0, 1\.0\)/);
assert.match(render, /mode == 4u/);
assert.match(render, /particleConfig\.renderDensity/);


assert.match(
  render,
  /return \(particleConfig\.control\.w >> 8u\) & 7u/
);
assert.doesNotMatch(
  render,
  /particleConfig\.control\.w >> 8u\) & 3u/
);

console.log("Fox GPU particle/spatial integration tests passed");

assert.doesNotMatch(field, /\blet self\b/);
assert.doesNotMatch(field, /\bself\./);


assert.doesNotMatch(host, /PARTICLE_LOCALITY_SLICE_TARGET/);
assert.match(host, /function encodeCellGrid/);
assert.match(host, /function encodeNeighborGraph/);
assert.doesNotMatch(host, /Build Boids Locality/);
assert.match(host, /renderModeValue === 3/);
assert.doesNotMatch(field, /fn particleFlockingMain/);
assert.doesNotMatch(field, /particleSteering/);
assert.match(field, /particleCellHeads/);
assert.match(field, /fn particleNeighborsMain[\s\S]*let index = id\.x/);
const simBindStart = host.indexOf("const createSimulationBindGroup");
const simBindEnd = host.indexOf("const graphDynamicsBindGroup");
const simBindBlock = host.slice(simBindStart, simBindEnd);
assert.ok(simBindStart >= 0 && simBindEnd > simBindStart);
assert.doesNotMatch(simBindBlock, /binding: 30/);
assert.doesNotMatch(simBindBlock, /binding: 39/);
assert.doesNotMatch(simBindBlock, /binding: 41/);
assert.match(simBindBlock, /binding: 53/);
assert.match(simBindBlock, /binding: 54/);
assert.match(simBindBlock, /binding: 63/);

assert.match(field, /fn particleSafeDirection/);
assert.match(field, /fn particleClampMagnitude/);
assert.doesNotMatch(field, /delta \/ max\(distance2/);
assert.doesNotMatch(field, /var launch = particleSafeDirection/);
assert.match(render, /return 1\.0 - coverage \* 0\.7/);

assert.doesNotMatch(main, /particleBoids/);
assert.doesNotMatch(host, /Boids Steering/);
assert.doesNotMatch(field, /particleBoidCellOffset/);

assert.match(main, /particleEdgeMaxLength/);
assert.match(host, /edgeMaxLength = 0\.25/);
assert.match(host, /Build Camera Depth Order/);
assert.match(host, /Scatter Camera Depth Order/);
assert.match(field, /fn particleBuildDepthCellsMain/);
assert.match(field, /fn particleScatterDepthCellsMain/);
assert.match(render, /particleDepthOrder/);
assert.match(render, /particleConfig\.control\.x - 1u - sortedOrdinal/);

assert.match(render, /let edgeLength = length\(neighborPoint - particlePoint\)/);
assert.match(render, /let maxEdgeLength = max\(particleConfig\.flow\.x, 0\.0\)/);

assert.match(main, /subgroup\("volumetric lighting"/);
assert.match(main, /particleLightIntensity/);
assert.match(host, /PARTICLE_CONFIG_BYTES = 384/);
assert.match(field, /lightTransport: vec4<f32>/);
assert.match(render, /lightTransport: vec4<f32>/);
assert.match(field, /let anisotropy = length\(inwardBias\)/);
assert.match(field, /let directIrradiance =/);
assert.match(field, /transmission \* sdfVisibility/);
assert.match(field, /averageLight/);
assert.match(field, /particleConfig\.lightMaterial\.y/);
assert.match(field, /responseRate = mix\(120\.0, 0\.35, smoothing \* smoothing\)/);
assert.match(field, /config\.field\.w/);
assert.match(render, /in\.irradiance/);
assert.match(render, /fn particlePbrLighting/);
assert.match(render, /particleFresnelSchlick/);
assert.match(render, /particleConfig\.lightMaterial\.x/);
assert.match(render, /particleConfig\.lightMaterial\.z/);
assert.match(render, /scattered =/);
assert.match(render, /ambient = baseColor \* ambientLevel/);
assert.match(render, /in\.normal/);
assert.match(render, /in\.worldPosition/);

assert.match(render, /DIAGNOSTIC_POSITION: u32 = 2048u/);
assert.match(render, /DIAGNOSTIC_NORMAL: u32 = 4096u/);
assert.match(render, /particleGraphSurfaceNormal/);
assert.match(render, /surfacePosition \+ vec3<f32>\(0\.5\)/);
assert.match(render, /in\.graphNormal \* 0\.5/);

const agentBindStart = host.indexOf("Particles / Agent Communication Bind Group");
const agentBindEnd = host.indexOf("Particles / Agent Communication Commit Bind Group");
const agentBindBlock = host.slice(agentBindStart, agentBindEnd);
assert.match(agentBindBlock, /binding: 0/);
assert.match(agentBindBlock, /binding: 35/);
assert.match(agentBindBlock, /binding: 36/);
assert.match(agentBindBlock, /binding: 39/);
assert.match(agentBindBlock, /binding: 44/);
assert.match(agentBindBlock, /binding: 63/);
assert.match(agentBindBlock, /binding: 64/);

const pointBindStart = host.indexOf("const createPointBindGroup");
const pointBindEnd = host.indexOf("pointBindGroupA =", pointBindStart);
const pointBindBlock = host.slice(pointBindStart, pointBindEnd);
assert.match(pointBindBlock, /binding: 63/);
const edgeBindStart = host.indexOf("Particles / Edge Render Bind Group");
const edgeBindEnd = host.indexOf("let count =", edgeBindStart);
const edgeBindBlock = host.slice(edgeBindStart, edgeBindEnd);
assert.match(edgeBindBlock, /binding: 44/);
assert.match(edgeBindBlock, /binding: 63/);

assert.match(main, /particleSurfaceAttraction: 0/);
assert.match(main, /field\("surface attraction", "particleSurfaceAttraction"/);
assert.match(main, /surfaceAttraction: cpuInput\.particleSurfaceAttraction/);
assert.match(host, /surfaceAttraction = 0/);
assert.match(host, /let surfaceAttractionNeighborGraphActive = false/);
assert.match(
  host,
  /surfaceAttractionNeighborGraphActive =\s*Math\.abs\(Number\(surfaceAttraction\) \|\| 0\) > 1e-6/
);
assert.match(
  host,
  /graphDynamicsActive \|\| surfaceAttractionNeighborGraphActive/
);
assert.match(
  host,
  /if \(graphDynamicsActive \|\| surfaceAttractionNeighborGraphActive\) \{[\s\S]*Particles \/ Graph Material Dynamics/
);
assert.match(host, /Math\.max\(surfaceAttraction, 0\)/);
assert.match(field, /fn particleSurfaceAttraction/);
assert.match(main, /particleFluidInfluence: 1/);
assert.match(main, /particleFluidVisual: 1/);
assert.match(main, /field\("fluid coupling", "particleFluidInfluence"/);
assert.match(main, /field\("fluid tint", "particleFluidVisual"/);
assert.match(host, /setFluidResources/);
assert.match(host, /fluidUseA = true/);
assert.match(field, /fn particleFluidSample/);
assert.match(field, /particleFluidState/);
assert.match(field, /velocity = mix\(velocity, localFluid\.xyz, response\)/);
assert.match(render, /fn particleFluidVisualSample/);
assert.match(render, /particleFluidConfig\.colorDye\.rgb/);
assert.match(render, /particleFluidConfig\.colorSpeed\.rgb/);
assert.match(field, /fn particleSurfaceGraphEqualization/);
assert.match(field, /for \(var probe = 0u; probe < 8u; probe = probe \+ 1u\)/);
assert.match(field, /minExtent \* 0\.35/);
assert.match(field, /particleConfig\.shapeTime\.y \* 8\.0/);
assert.match(field, /for \(var shell = 1u; shell <= 4u; shell = shell \+ 1u\)/);
assert.match(field, /bestCrossingDistance = crossingRadius/);
assert.match(field, /previousDistance \* candidateDistance <= 0\.0/);
assert.match(field, /guidanceState\.w >= 0\.0/);
assert.match(field, /surfaceGuidanceState = particleGraphForce\[index\]/);
assert.match(field, /delta - axis \* dot\(delta, axis\)/);
assert.match(field, /targetSpacing \* 1\.5/);
assert.match(field, /particleSurfaceGraphEqualization\(/);
assert.match(field, /particleGraphForce\[index\] = vec4<f32>\(\s*guidance,\s*-\(targetDistance \+ 1e-6\)/);
assert.match(field, /force \* strength \* proximity \* 0\.75/);
assert.match(field, /particleSurfaceAttraction\(index, position, radius\) \* dt/);

assert.match(render, /fn particleHiddenClip\(\)/);
assert.match(render, /return vec4<f32>\(0\.0, 0\.0, -1\.0, 1\.0\)/);
assert.doesNotMatch(render, /vec4<f32>\(2\.0, 2\.0, 1\.0, 1\.0\)/);
assert.match(render, /if \(depth <= max\(config\.nearPlane, 1e-5\)\) \{\s*return particleHiddenClip\(\)/);

assert.doesNotMatch(field, /fn particleSurfaceGradient/);
assert.doesNotMatch(field, /fallbackDirection/);
assert.match(field, /bestCandidateDirection/);
assert.match(field, /targetDistance = bestCrossingDistance/);
assert.match(field, /-\(targetDistance \+ 1e-6\)/);

assert.match(main, /const edgeOpacity = particleRender\.fields\.find/);
assert.match(main, /spec\.key === "particleEdgeOpacity"/);

assert.match(main, /particleSplatsEnabled: true/);
assert.match(main, /field\("splats", "particleSplatsEnabled"/);
assert.match(main, /renderSplats: cpuInput\.particleSplatsEnabled/);
assert.match(host, /renderSplats = true/);
assert.match(host, /renderEnabled = !!render && !!renderSplats/);
assert.match(host, /edgeEnabled = !!render && !!renderEdges/);
assert.match(main, /particleEdgeOpacity: 0\.22/);
assert.match(main, /field\("edge opacity", "particleEdgeOpacity"/);
assert.match(main, /particleVisualSmoothing: 0/);
assert.match(main, /particleHaze: 1/);
assert.match(main, /particleLightingEnabled: false/);
assert.match(main, /particleRoughness: 0\.55/);
assert.match(main, /particleRefractiveIndex: 1\.45/);
assert.match(main, /particleAmbientLight: 0\.08/);
assert.match(main, /particleLightSmoothing: 0\.35/);
assert.match(main, /particleDensityPower: 1/);
assert.match(main, /field\("power", "particleDensityPower"/);
assert.match(render, /pow\(\s*clamp\(metric, 0\.0, 1\.0\),\s*max\(particleConfig\.renderExtra\.x/);
assert.match(main, /field\("haze", "particleHaze"/);
assert.match(main, /haze: cpuInput\.particleHaze/);
assert.match(host, /haze = 1/);
assert.match(field, /renderParams: vec4<f32>/);
assert.match(render, /renderParams: vec4<f32>/);
assert.match(render, /particleConfig\.renderParams\.x/);
assert.match(field, /targetVisibility/);
assert.match(field, /penumbraWidth/);
assert.match(field, /sampleVisibility = smoothstep/);
assert.match(field, /response = 1\.0 - exp\(-dt \* 12\.0\)/);
assert.match(field, /mix\(\s*previous,\s*targetVisibility,\s*response\s*\)/);
assert.match(main, /particleShadowsEnabled: false/);
assert.match(main, /field\("receive shadows", "particleShadowsEnabled"/);
assert.match(main, /receiveShadows: cpuInput\.particleShadowsEnabled/);
assert.match(host, /receiveShadows = false/);
assert.match(host, /receiveShadows \? 32 : 0/);
assert.match(field, /fn particleShadowMain/);
assert.match(field, /for \(var step = 0u; step < 8u/);
assert.match(field, /let origin =/);
assert.match(field, /center \+ direction \* \(radius \+ originEpsilon\)/);
assert.match(field, /let clearance = mapScene\(samplePosition\)\.distance/);
assert.doesNotMatch(field, /mapScene\(samplePosition\)\.distance - radius/);
assert.match(render, /particleShadowVisibility/);
assert.match(render, /@builtin\(frag_depth\) depth: f32/);
assert.match(render, /particleDepth01\(frontDepth\)/);
assert.match(render, /out\.position\.z = particleDepth01\(out\.viewDepth\)/);
assert.match(render, /apparentRadius/);
assert.match(render, /proximityFade/);
assert.match(render, /config\.hazeColor\.rgb/);
assert.match(render, /max\(config\.atmosphere\.y, 0\.0\)/);
assert.match(main, /field\(\"motion smoothing\", \"particleVisualSmoothing\"/);
assert.match(main, /visualSmoothing: cpuInput\.particleVisualSmoothing/);
assert.match(main, /color smoothing/);
assert.match(main, /colorSmoothing: cpuInput\.particleColorSmoothing/);
assert.match(host, /colorSmoothing = 0/);
assert.match(render, /particleColorResetMain/);
assert.match(render, /particleColorSmoothMain/);
assert.match(render, /particleConfig\.renderParams\.w/);
assert.match(render, /particleRenderColorsRW/);
assert.match(host, /visualSmoothing = 0/);
assert.match(render, /fn particleRenderPosition/);
assert.match(render, /binding\(43\) var<storage, read> particleRenderPositions/);
assert.match(field, /particleRenderSmoothMain/);
assert.match(host, /renderSmoothPipeline/);
assert.match(host, /renderResetPipeline/);
assert.match(host, /binding: 43, resource: \{ buffer: renderPositionBuffer \}/);
assert.doesNotMatch(host, /binding: 55/);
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
assert.match(render, /clamp\(particleConfig\.capsuleVelocityActive\.w, 0\.0, 1\.0\)/);
assert.match(render, /\* proximityFade/);
assert.match(
  render,
  /let alpha = in\.alpha \* particleModeOpacity\(\) \* transmission/
);
assert.match(render, /particleOccluded\(in\.position\.xy, frontDepth\)/);
assert.match(render, /particleOccluded\(in\.position\.xy, in\.viewDepth\)/);
assert.match(field, /Reflect positional overshoot as well as velocity/);
assert.match(field, /for \(var bounce = 0u; bounce < 4u; bounce = bounce \+ 1u\)/);
assert.match(
  field,
  /maxBound\[axis\] - \(position\[axis\] - maxBound\[axis\]\)/
);
assert.match(
  field,
  /minBound\[axis\] \+ \(minBound\[axis\] - position\[axis\]\)/
);
assert.doesNotMatch(
  field,
  /position\[axis\] = maxBound\[axis\];[\s\S]*position\[axis\] = minBound\[axis\]/
);

assert.match(main, /particleInitializationMode: 0/);
assert.match(main, /particleInitializationSettleFrames: 8/);
assert.match(main, /field\(\"neighborhood settle frames\", \"particleInitializationSettleFrames\"/);
assert.match(host, /initializationSettle = 8/);
assert.match(host, /initializationSettleRemaining = initializationSettleFrames/);
assert.match(host, /if \(initializationSettleRemaining > 0\)/);
assert.match(host, /encodeNeighborGraph\(encoder, workgroups\);/);
assert.match(host, /initializationSettleRemaining--/);
assert.match(host, /Particles \/ Initialization Topology/);
assert.match(main, /particleInitializationLightingWarmupFrames: 8/);
assert.match(main, /field\(\"lighting warmup frames\", \"particleInitializationLightingWarmupFrames\"/);
assert.match(main, /particleCommunicationEnabled: true/);
assert.match(main, /field\(\"active\", \"particleCommunicationEnabled\"/);
assert.match(host, /initializationLightingWarmup = 8/);
assert.match(host, /initializationLightingWarmupRemaining = initializationLightingWarmupFrames/);
assert.match(host, /if \(initializationLightingWarmupRemaining > 0\)/);
assert.match(host, /Particles \/ Initialization Light Transport/);
assert.match(host, /Particles \/ Initialization Light Commit/);
assert.match(host, /!!agentCommunication &&/);
assert.match(main, /particleAgentInjectionColor: \[1, 0, 0\]/);
assert.match(main, /field\(\"color\", \"particleAgentInjectionColor\"/);
assert.doesNotMatch(main, /particleAgentInjectionGradient|rainbow gradient/);
assert.match(host, /agentInjectionColor = \[1, 0, 0\]/);
assert.match(field, /agentInjectionColor: vec4<f32>/);
assert.match(field, /particleConfig\.agentInjectionColor\.rgb/);
assert.match(field, /particleAgentState\[index\] = vec4<f32>\(intrinsicIdentity\.rgb, 0\.5\)/);
assert.match(render, /if \(mode == 0u\) \{\s*return baseColor;/);
assert.doesNotMatch(render, /particleIntrinsicIdentity\[index\]\.rgb \* baseColor/);


assert.match(main, /field\("initialization", "particleInitializationMode"/);
assert.match(main, /\{ value: 0, label: "random" \}/);
assert.match(main, /\{ value: 1, label: "sphere" \}/);
assert.match(host, /if \(capsuleTrigger\) \{/);
assert.match(host, /capsuleLength = Math\.min/);
assert.match(host, /capsuleLength = 0/);
assert.match(host, /let initializationModeValue = 0/);
assert.match(host, /initializationModeValue << 4/);
assert.match(field, /let initializationMode = \(particleConfig\.control\.w >> 4u\) & 1u/);
assert.match(field, /fn sphericalFibonacciHighp\(i: u32, count: u32\)/);
assert.match(field, /i \* 2654435769u/);
assert.match(field, /n \* 0xffffffffu/);
assert.match(field, /particleConfig\.control\.x \+ 1u/);
assert.match(field, /\)\.yzx/);
assert.doesNotMatch(field, /let goldenAngle = 2\.39996322972865332/);
assert.match(field, /let outward = particleSafeDirection\(position - center\)/);
assert.match(field, /velocity = outward \* initialSpeed/);
