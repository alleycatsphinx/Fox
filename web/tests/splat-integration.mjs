import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { deflateRawSync } from "node:zlib";
import { parseGaussianSplatBuffer, extractGaussianPlyFromZip } from "../src/splat.js";

const splatHost = await readFile(new URL("../src/splat.js", import.meta.url), "utf8");
const splatShader = await readFile(new URL("../src/shaders/splat.wgsl", import.meta.url), "utf8");
const fieldShader = await readFile(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");
const voxelHost = await readFile(new URL("../src/voxel.js", import.meta.url), "utf8");
const mainHost = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const sortWorker = await readFile(new URL("../src/splat-sort-worker.js", import.meta.url), "utf8");

assert.match(splatHost, /SPLAT_RECORD_BYTES = 32/);
assert.match(splatHost, /parseSplatBuffer/);
assert.match(splatHost, /loadUrl/);
assert.match(splatHost, /loadFile/);
assert.match(splatHost, /encodeRender/);
assert.match(splatHost, /encodeVoxelize/);
assert.match(splatHost, /VOXEL_DIM = GAUSSIAN_ENCODING_DIM/);
assert.match(splatHost, /parseGaussianSplatBuffer/);
assert.match(splatHost, /Sorted Alpha/);
assert.match(splatHost, /PROJECTED_RECORD_BYTES = 4 \* 16/);
assert.match(splatHost, /Project Once/);
assert.match(splatHost, /visibleCount/);
assert.match(splatHost, /createGaussianSplatSystem\(device, activeCameraBuffer\)/);
assert.match(splatHost, /binding: 8, resource: \{ buffer: activeCameraBuffer \}/);
assert.match(splatHost, /projectionDirty = true/);
assert.match(splatShader, /@binding\(8\) var<uniform> activeCamera/);
assert.match(splatShader, /center - activeCamera\.positionClearance\.xyz/);
assert.match(splatShader, /nearFadeDistance = max\(splatUniforms\.outputResolutionVoxel\.z/);
assert.match(splatShader, /let peakAlpha = sourcePeakAlpha \* nearFade/);
assert.match(splatShader, /sourcePeakAlpha \* 255\.0/);
assert.match(mainHost, /field\("near fade", "splatNearFadeDistance"/);
assert.match(mainHost, /nearFadeDistance: cpuInput\.splatNearFadeDistance/);
assert.match(splatHost, /projectionDirty/);
assert.match(splatHost, /accumulationPass\.draw\(4, visibleCount\)/);
assert.match(splatHost, /type: "geometry"/);
assert.match(splatHost, /could not fetch remote splat \(network\/CORS\)/);
assert.match(splatHost, /function lumaCaptureUuid/);
assert.match(splatHost, /function resolveLumaCaptureUrl/);
assert.match(
  splatHost,
  /webapp\.engineeringlumalabs\.com\/api\/v3\/captures\//
);
assert.match(splatHost, /byType\.get\("gs_point_cloud"\)/);
assert.match(splatHost, /byType\.get\("gs_point_cloud_meta"\)/);
assert.match(splatHost, /Quantized Gaussian PLY requires Luma/);
assert.match(splatHost, /const lumaQuantization/);
assert.match(splatHost, /const fetchUrl = luma\?\.url \?\? trimmed/);
assert.match(splatHost, /type: "recycle"/);
assert.match(
  splatHost,
  /label: "Splat \/ Projection Bind Group"[\s\S]*binding: 3, resource: \{ buffer: orderBuffer \}/
);
const renderBindGroupStart = splatHost.indexOf("const renderEntries = fieldDepthView");
const renderBindGroupEnd = splatHost.indexOf("clearBindGroup =", renderBindGroupStart);
assert.ok(renderBindGroupStart >= 0 && renderBindGroupEnd > renderBindGroupStart);
const renderBindGroupSection = splatHost.slice(renderBindGroupStart, renderBindGroupEnd);
assert.doesNotMatch(renderBindGroupSection, /binding: 3/);
assert.match(
  renderBindGroupSection,
  /binding: 8, resource: \{ buffer: activeCameraBuffer \}/
);
assert.match(splatHost, /projectPass\.dispatchWorkgroups\(Math\.ceil\(visibleCount \/ 64\)\)/);
assert.match(splatHost, /splat-sort-worker\.js/);
assert.match(splatShader, /orderedFloatEncode/);
assert.match(splatShader, /atomicCompareExchangeWeak\(&splatOpticalDepth\[index\], old, next\)/);
assert.match(splatShader, /fn opticalOccupancy/);
assert.match(splatShader, /fn voxelFinalizeMain/);
assert.match(splatShader, /fn voxelRedistanceAB/);
assert.match(fieldShader, /orderedFloatDecode/);


const plyHeader = [
  "ply",
  "format binary_little_endian 1.0",
  "element vertex 1",
  "property float x",
  "property float y",
  "property float z",
  "property float f_dc_0",
  "property float f_dc_1",
  "property float f_dc_2",
  "property float opacity",
  "property float scale_0",
  "property float scale_1",
  "property float scale_2",
  "property float rot_0",
  "property float rot_1",
  "property float rot_2",
  "property float rot_3",
  "end_header",
  "",
].join("\n");
const plyHeaderBytes = new TextEncoder().encode(plyHeader);
const plyRecord = new Float32Array([
  1, 2, 3,
  0, 0, 0,
  0,
  Math.log(2), Math.log(3), Math.log(4),
  1, 0, 0, 0,
]);
const plyBytes = new Uint8Array(plyHeaderBytes.byteLength + plyRecord.byteLength);
plyBytes.set(plyHeaderBytes, 0);
plyBytes.set(new Uint8Array(plyRecord.buffer), plyHeaderBytes.byteLength);
const parsedPly = parseGaussianSplatBuffer(plyBytes.buffer);
assert.equal(parsedPly.format, "ply");
assert.equal(parsedPly.count, 1);
assert.deepEqual(Array.from(parsedPly.data.slice(0, 3)), [1, 2, 3]);
assert.ok(Math.abs(parsedPly.data[3] - 0.5) < 1e-6);
assert.ok(Math.abs(parsedPly.data[4] - 2) < 1e-6);
assert.ok(Math.abs(parsedPly.data[5] - 3) < 1e-6);
assert.ok(Math.abs(parsedPly.data[6] - 4) < 1e-6);
assert.ok(Math.abs(parsedPly.data[8] - 0.5) < 1e-6);
assert.deepEqual(Array.from(parsedPly.data.slice(12, 16)), [0, 0, 0, 1]);
assert.deepEqual(parsedPly.boundsMin, [1, 2, 3]);
assert.deepEqual(parsedPly.boundsMax, [1, 2, 3]);
function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const entry of entries) {
    const nameBytes = new TextEncoder().encode(entry.name);
    const input = Buffer.from(entry.data);
    const method = entry.method ?? 0;
    const compressed = method === 8 ? deflateRawSync(input) : input;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(compressed.byteLength, 18);
    local.writeUInt32LE(input.byteLength, 22);
    local.writeUInt16LE(nameBytes.byteLength, 26);
    localParts.push(local, Buffer.from(nameBytes), compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(compressed.byteLength, 20);
    central.writeUInt32LE(input.byteLength, 24);
    central.writeUInt16LE(nameBytes.byteLength, 28);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, Buffer.from(nameBytes));
    localOffset += 30 + nameBytes.byteLength + compressed.byteLength;
  }

  const central = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(central.byteLength, 12);
  eocd.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localParts, central, eocd]);
}

const storedZip = makeZip([
  { name: "mesh.ply", data: new Uint8Array([1, 2, 3]), method: 0 },
  {
    name: "capture/gaussian_splatting_point_cloud.ply",
    data: plyBytes,
    method: 0,
  },
]);
const storedExtracted = await extractGaussianPlyFromZip(
  storedZip.buffer.slice(
    storedZip.byteOffset,
    storedZip.byteOffset + storedZip.byteLength
  )
);
assert.equal(
  storedExtracted.name,
  "capture/gaussian_splatting_point_cloud.ply"
);
assert.equal(parseGaussianSplatBuffer(storedExtracted.buffer).count, 1);

const deflatedZip = makeZip([
  { name: "point_cloud.ply", data: plyBytes, method: 8 },
]);
const deflatedExtracted = await extractGaussianPlyFromZip(
  deflatedZip.buffer.slice(
    deflatedZip.byteOffset,
    deflatedZip.byteOffset + deflatedZip.byteLength
  )
);
assert.equal(deflatedExtracted.name, "point_cloud.ply");
assert.equal(parseGaussianSplatBuffer(deflatedExtracted.buffer).count, 1);

const lumaHeader = [
  "ply",
  "format binary_little_endian 1.0",
  "element vertex 1",
  "property ushort x",
  "property ushort y",
  "property ushort z",
  "property ushort f_dc_0",
  "property ushort f_dc_1",
  "property ushort f_dc_2",
  "property uchar opacity",
  "property ushort scale_0",
  "property ushort scale_1",
  "property ushort scale_2",
  "property uchar rot_0",
  "property uchar rot_1",
  "property uchar rot_2",
  "property uchar rot_3",
  "end_header",
  "",
].join("\n");
const lumaHeaderBytes = new TextEncoder().encode(lumaHeader);
const lumaRecord = new ArrayBuffer(23);
const lumaView = new DataView(lumaRecord);
let lo = 0;
for (const code of [32768, 32768, 32768, 0, 0, 0]) {
  lumaView.setUint16(lo, code, true);
  lo += 2;
}
lumaView.setUint8(lo++, 0);
for (const code of [0, 0, 0]) {
  lumaView.setUint16(lo, code, true);
  lo += 2;
}
lumaView.setUint8(lo++, 255);
lumaView.setUint8(lo++, 0);
lumaView.setUint8(lo++, 0);
lumaView.setUint8(lo++, 0);

const lumaBytes = new Uint8Array(
  lumaHeaderBytes.byteLength + lumaRecord.byteLength
);
lumaBytes.set(lumaHeaderBytes, 0);
lumaBytes.set(new Uint8Array(lumaRecord), lumaHeaderBytes.byteLength);

assert.throws(
  () => parseGaussianSplatBuffer(lumaBytes.buffer),
  /Quantized Gaussian PLY requires Luma/
);

const lumaMeta = {
  gaussians: {
    bounds: {
      xyz_min: [0, 10, 20],
      xyz_max: [2, 12, 22],
      f_dc_min: [0, 0, 0],
      f_dc_max: [0, 0, 0],
      opacity_min: [0],
      opacity_max: [0],
      scale_min: [Math.log(2), Math.log(3), Math.log(4)],
      scale_max: [Math.log(2), Math.log(3), Math.log(4)],
      rotation_min: [0, 0, 0, 0],
      rotation_max: [1, 1, 1, 1],
    },
  },
};
const parsedLuma = parseGaussianSplatBuffer(
  lumaBytes.buffer,
  { lumaMeta }
);
assert.equal(parsedLuma.count, 1);
assert.ok(Math.abs(parsedLuma.data[0] - (32768 / 65535 * 2)) < 1e-5);
assert.ok(Math.abs(parsedLuma.data[1] - (10 + 32768 / 65535 * 2)) < 1e-5);
assert.ok(Math.abs(parsedLuma.data[2] - (20 + 32768 / 65535 * 2)) < 1e-5);
assert.ok(Math.abs(parsedLuma.data[3] - 0.5) < 1e-6);
assert.ok(Math.abs(parsedLuma.data[4] - 2) < 1e-6);
assert.ok(Math.abs(parsedLuma.data[5] - 3) < 1e-6);
assert.ok(Math.abs(parsedLuma.data[6] - 4) < 1e-6);
assert.ok(Math.abs(parsedLuma.data[8] - 0.5) < 1e-6);
assert.deepEqual(Array.from(parsedLuma.data.slice(12, 16)), [0, 0, 0, 1]);

assert.match(splatShader, /fn worldCenter/);
assert.match(splatShader, /fn worldAxis/);
assert.match(splatShader, /fn overlapsBounds/);
assert.match(splatShader, /fn insideBounds/);
assert.match(splatShader, /fn voxelizeMain/);
assert.match(splatShader, /modelScale/);
assert.match(splatShader, /rotation: vec4<f32>/);
assert.match(splatShader, /splatOrder/);
assert.match(splatShader, /struct ProjectedSplat/);
assert.match(splatShader, /depthModel: vec4<f32>/);
assert.match(splatShader, /@location\(3\) depthCoefficients: vec2<f32>/);
assert.match(splatShader, /let covDepthScreen = vec2<f32>/);
assert.match(splatShader, /let screenDepthGradient = vec2<f32>/);
assert.match(splatShader, /let depthCoefficients = vec2<f32>/);
assert.match(splatShader, /let fragmentViewDepth =/);
assert.match(splatShader, /dot\(in\.depthCoefficients, in\.local\)/);
assert.match(splatShader, /fragmentViewDepth > fieldViewDepth/);
assert.match(splatShader, /fn projectMain/);
assert.match(splatShader, /projectedWrite/);
assert.match(splatShader, /projectedRead/);
const vertexStart = splatShader.indexOf("@vertex");
const fragmentStart = splatShader.indexOf("@fragment", vertexStart);
assert.ok(vertexStart >= 0 && fragmentStart > vertexStart);
const vertexSection = splatShader.slice(vertexStart, fragmentStart);
assert.doesNotMatch(vertexSection, /worldAxis\(/);
assert.doesNotMatch(vertexSection, /rotateQuaternion\(/);
assert.match(vertexSection, /projectedRead\[instanceIndex\]/);
assert.doesNotMatch(vertexSection, /splatOrder\[instanceIndex\]/);
assert.match(splatShader, /worldToGaussianNormalized/);
assert.match(mainHost, /const SPLAT_DEFAULT_SCALE = 0\.1/);
assert.match(mainHost, /let splatSourceNormalization = 1/);
assert.match(mainHost, /function splatFitNormalization\(\)/);
assert.match(mainHost, /Math\.min\(\.\.\.targetExtent\) \* 0\.90 \/ Math\.max\(\.\.\.sourceExtent\)/);
assert.match(mainHost, /return fittedWorldScale \/ SPLAT_DEFAULT_SCALE/);
assert.match(mainHost, /function applySplatSourceNormalization\(/);
assert.match(mainHost, /scaleSpace: \"normalized\"/);
assert.match(mainHost, /function migrateV39ToV40\(/);
assert.match(mainHost, /\? \"absolute-vector\"/);
assert.match(mainHost, /: \"legacy-absolute-scalar\"/);
assert.match(mainHost, /applySplatSourceNormalization\(splatScaleSpace\)/);
assert.match(mainHost, /splatSourceNormalization,[\s\S]*cpuInput\.splatSourceUrl/);
assert.match(splatShader, /outputResolutionVoxel/);
assert.match(splatShader, /const VOXEL_DIM: u32 = 128u/);
assert.match(fieldShader, /const SPLAT_VOXEL_DIM: u32 = 128u/);
assert.match(sortWorker, /BIN_COUNT = 16384/);
assert.match(sortWorker, /for \(let bin = BIN_COUNT - 1; bin >= 0; bin--\)/);
assert.match(sortWorker, /type === "geometry"/);
assert.match(sortWorker, /candidateWorld/);
assert.match(sortWorker, /candidateSource/);
assert.match(sortWorker, /visibleScratch/);
assert.match(sortWorker, /staticRebuilt/);
assert.match(sortWorker, /message\.type === "recycle"/);
assert.match(sortWorker, /recycledOrderBuffer/);
assert.match(sortWorker, /visibleCount/);
assert.match(sortWorker, /peakAlpha < alphaCutoff/);
assert.match(sortWorker, /cullToEncoding/);
assert.match(sortWorker, /order\[offsets\[bin\]\+\+\] = candidateSource\[candidate\]/);
const projectStart = splatShader.indexOf("fn projectMain");
const projectEnd = splatShader.indexOf("@vertex", projectStart);
assert.ok(projectStart >= 0 && projectEnd > projectStart);
const projectSection = splatShader.slice(projectStart, projectEnd);
assert.doesNotMatch(projectSection, /overlapsBounds\(/);
assert.match(projectSection, /!insideBounds\(center\)/);
assert.match(splatShader, /@group\(0\) @binding\(5\) var fieldDepthTexture/);
assert.match(splatShader, /fieldViewDepth/);
const splatFragmentStart = splatShader.indexOf("fn fragmentMain");
const splatFragmentEnd = splatShader.indexOf("const VOXEL_DIM", splatFragmentStart);
assert.ok(splatFragmentStart >= 0 && splatFragmentEnd > splatFragmentStart);
const splatFragmentSection = splatShader.slice(splatFragmentStart, splatFragmentEnd);
assert.doesNotMatch(splatFragmentSection, /insideBounds\(world\)/);
assert.doesNotMatch(splatFragmentSection, /cameraRight/);
assert.doesNotMatch(splatFragmentSection, /cameraUp/);
assert.doesNotMatch(splatFragmentSection, /length\(rayVector\)/);
assert.match(fieldShader, /hit\.distance \* rayForward/);
assert.match(splatShader, /splatUniforms\.translation\.w > 0\.5/);
assert.match(splatShader, /splatUniforms\.modelScale\.w > 0\.5/);
assert.match(splatShader, /!insideBounds\(center\)/);
assert.match(splatShader, /contributionCutoff = 0\.0015/);
assert.match(splatShader, /let supportRadius = clamp/);
assert.match(fieldShader, /@group\(0\) @binding\(34\) var fieldDepthTexture/);
assert.match(fieldShader, /textureStore\(\s*fieldDepthTexture/);
assert.match(fieldShader, /var analyticHit = TraceHit/);
assert.match(fieldShader, /hit = analyticHit;/);
assert.match(fieldShader, /Shared compositor depth must match the actually visible field/);
assert.match(fieldShader, /hit\.distance \* rayForward/);
assert.match(fieldShader, /hit\.hit != 0u/);

assert.match(fieldShader, /@group\(0\) @binding\(33\) var<storage, read> splatVoxelSource/);
assert.match(fieldShader, /fn splatVoxelDistance/);
assert.match(fieldShader, /sourceControl: vec4<u32>/);
assert.match(fieldShader, /let fieldEnabled = config\.sourceControl\.y != 0u/);
assert.match(fieldShader, /let gaussianEnabled = splatVoxelEnabled\(\)/);
assert.match(fieldShader, /splatVoxelEnabled\(\)/);
assert.match(fieldShader, /!fieldEnabled && !gaussianEnabled/);
assert.match(fieldShader, /if \(!fieldEnabled\) \{/);
assert.match(fieldShader, /config\.sourceControl\.x != 0u/);
assert.match(fieldShader, /fn conventionalVoxelSourceSample/);
assert.match(fieldShader, /fn voxelSourceSample/);
assert.match(fieldShader, /let xyz = xyzStandaloneSample\(p\)/);
assert.match(fieldShader, /return opUnion\(conventional, xyz\)/);
assert.match(fieldShader, /fn adaptiveVoxelSourceSample/);
assert.match(fieldShader, /return sampleMake\(1e6, 1e6, 1e6, 0u\)/);
assert.match(fieldShader, /if \(fieldEnabled && !gaussianEnabled\) \{\s*return mapScene\(p\);/);
assert.doesNotMatch(fieldShader, /return opUnion\(mapScene\(p\), splatSample\)/);
assert.match(fieldShader, /struct SplatVoxelSample/);
assert.match(fieldShader, /support: f32/);
assert.match(fieldShader, /values\[corner\] < 5e5/);
assert.match(fieldShader, /weightedDistance \/ support/);
assert.match(fieldShader, /let fieldSample = mapScene\(p\)/);
assert.match(fieldShader, /let fieldSurfaceProximity = max/);
assert.match(fieldShader, /fieldSample\.lowerBound/);
assert.match(fieldShader, /let gaussianSurfaceProximity = abs\(splatDistance\)/);
assert.match(fieldShader, /let localMargin =/);
assert.match(fieldShader, /fieldSurfaceProximity <=/);
assert.match(fieldShader, /gaussianSurfaceProximity \+ localMargin/);
assert.match(fieldShader, /return opUnion\(fieldSample, splatSample\)/);
const dualSourceStart = fieldShader.indexOf("let fieldSample = mapScene(p);");
const dualSourceEnd = fieldShader.indexOf("fn pixelFootprint", dualSourceStart);
assert.ok(dualSourceStart >= 0 && dualSourceEnd > dualSourceStart);
const dualSourceBlock = fieldShader.slice(dualSourceStart, dualSourceEnd);
assert.doesNotMatch(
  dualSourceBlock,
  /if \(gaussian\.support > 1e-6\) \{\s*return splatSample;/
);
assert.match(fieldShader, /adaptiveVoxelSourceSample\(childCenter\)/);
assert.match(fieldShader, /adaptiveVoxelSourceSample\(grandchildCenter\)/);

assert.match(voxelHost, /splatVoxelSourceBuffer/);
assert.match(voxelHost, /binding: 33/);
assert.match(voxelHost, /createRenderBindGroup\(outputView, depthView\)/);
assert.match(voxelHost, /binding: 34/);
assert.match(voxelHost, /get volumeMin\(\)/);
assert.match(voxelHost, /get volumeMax\(\)/);

const splatVoxelizeIndex = mainHost.indexOf('name: "splat-voxelize"');
const voxelizeIndex = mainHost.indexOf('name: "voxelize"');
const fieldIndex = mainHost.indexOf('name: "field"');
const splatRenderIndex = mainHost.indexOf('name: "splat-render"');
assert.ok(splatVoxelizeIndex >= 0 && splatVoxelizeIndex < voxelizeIndex);
assert.ok(voxelizeIndex < fieldIndex);
assert.ok(fieldIndex < splatRenderIndex);

assert.match(mainHost, /boundsMin: voxelSystem\.volumeMin/);
assert.match(mainHost, /boundsMax: voxelSystem\.volumeMax/);
assert.match(mainHost, /splatTranslation/);
assert.match(mainHost, /splatRotation/);
assert.match(mainHost, /splatScale/);
assert.match(mainHost, /splatRenderScale/);
assert.match(mainHost, /splatDepthOcclusionEnabled/);
assert.match(mainHost, /splatCullToEncodingEnabled/);
assert.match(mainHost, /actionField\("remote source", "loadSplatUrl", "Load URL"\)/);
assert.match(mainHost, /actionField\("local source", "loadSplatFile", "Load File\.\.\."\)/);
assert.match(mainHost, /function loadSplatUrlFromControls/);
assert.match(mainHost, /function loadLocalSplatFile/);
assert.match(mainHost, /splatFilePicker\.click\(\)/);
assert.match(mainHost, /fieldRenderEnabled/);
assert.match(mainHost, /fieldVoxelizeEnabled/);
assert.match(mainHost, /spec\.key === "fieldVoxelizeEnabled"/);
assert.match(mainHost, /spec\.key === "splatVoxelizeEnabled"/);
assert.match(mainHost, /splatSystem\.voxelDirty &&[\s\S]*splatSystem\.voxelSourceEnabled[\s\S]*!splatVoxelStagePending/);
assert.doesNotMatch(mainHost,/xyzRestorePending/);
assert.match(mainHost, /let splatVoxelizedThisFrame = false/);
assert.match(mainHost, /let splatVoxelStagePending = false/);
assert.match(mainHost, /splatVoxelStagePending = true/);
assert.match(mainHost, /!splatVoxelizedThisFrame/);
assert.match(mainHost, /splatVoxelStagePending = false/);
assert.match(splatHost, /setVoxelizeEnabled\(enabled, invalidate = true\)/);
assert.match(splatHost, /if \(invalidate\) voxelDirty = true/);

assert.match(mainHost, /voxelSystem\.requestRebuild\(\)/);
assert.match(mainHost, /name: "source data"/);
assert.match(mainHost, /subgroup\("implicit function"/);
assert.match(mainHost, /subgroup\("gaussian splat"/);
assert.ok(mainHost.includes('subgroup("render"'));
assert.ok(mainHost.includes('subgroup("encode"'));
assert.doesNotMatch(mainHost, /name: "encode"/);
assert.match(mainHost, /migrateV27ToV28/);
assert.match(mainHost, /splatVoxelIsoAlpha/);
assert.match(mainHost, /migrateV26ToV27/);
assert.match(mainHost, /function initializeSplatTransform\(\)/);
assert.match(mainHost, /cpuInput\.splatScale = SPLAT_DEFAULT_SCALE/);
assert.match(mainHost, /function splatModelScale\(\)/);
assert.match(mainHost, /splatFlipY/);
assert.match(mainHost, /field\("scale", "splatScale", null/);
assert.match(mainHost, /field\("flip y axis", "splatFlipY", null/);
assert.match(mainHost, /scale: splatModelScale\(\)/);
assert.match(mainHost, /Field Depth/);
assert.match(mainHost, /setFieldDepthView/);
assert.match(mainHost, /splatSystem\.sortMilliseconds/);
assert.match(mainHost, /field\("sort hz", "splatSortHz"/);
assert.match(mainHost, /sortHz: cpuInput\.splatSortHz/);
assert.match(mainHost, /migrateV29ToV30/);
assert.match(splatHost, /function depthRangeForTransformedBounds\(/);
assert.match(splatHost, /sourceBoundsMin,[\s\S]*sourceBoundsMax,[\s\S]*translation,[\s\S]*rotation,[\s\S]*scale/);
assert.match(splatHost, /const rotated = rotateEulerPoint\(scaled, rotation\)/);
assert.match(splatHost, /const world = rotated\.map\(\(value, axis\) => value \+ translation\[axis\]\)/);
assert.match(splatHost, /positionStep = volumeSpan \* 0\.25/);
assert.match(splatHost, /frustumMargin: 2\.25/);
assert.match(splatHost, /depthGuard: volumeSpan \* 0\.35/);
assert.match(sortWorker, /depth <= -depthGuard/);
assert.match(splatHost, /minSortInterval = 1000 \/ Math\.min\(Math\.max\(sortHz \?\? 30, 1\), 120\)/);
assert.match(mainHost, /readOnly: true, text: true/);
assert.match(mainHost, /endsWith\("\.ply"\)/);
assert.match(mainHost, /voxelSystem\.requestRebuild\(\)/);

console.log("Fox Gaussian splat render/voxel integration tests passed");

assert.match(splatHost, /get coverageView\(\) \{ return accumulationView; \}/);
assert.ok(mainHost.includes("particleSystem.setSplatCoverageView("));
assert.match(mainHost, /cpuInput\.splatEnabled && splatSystem\.count > 0/);
assert.match(mainHost, /splatSystem\.coverageView/);


assert.match(mainHost, /let splatConfigLoadGeneration = 0/);
assert.match(mainHost, /const splatApplyGeneration = \+\+splatConfigLoadGeneration/);
assert.match(mainHost, /const deferSplatBlitUntilLoad =/);
assert.match(
  mainHost,
  /blitOnLoadRequested &&[\s\S]*requestedSplatVoxelize &&[\s\S]*splatNeedsLoad/
);
assert.match(
  mainHost,
  /if \(deferSplatBlitUntilLoad\) \{[\s\S]*cpuInput\.splatVoxelizeEnabled = false/
);
assert.match(
  mainHost,
  /splatApplyGeneration !== splatConfigLoadGeneration/
);
assert.match(mainHost, /splatSystem\.sourceUrl !== requestedSplatUrl/);
assert.match(
  mainHost,
  /if \(deferSplatBlitUntilLoad\) \{[\s\S]*cpuInput\.splatVoxelizeEnabled = true;[\s\S]*splatSystem\.setVoxelizeEnabled\(true\);[\s\S]*splatSystem\.requestVoxelize\(\);[\s\S]*voxelSystem\.requestRebuild\(\)/
);
assert.match(splatHost, /let loadGeneration = 0/);
assert.match(splatHost, /const generation = \+\+loadGeneration/);
assert.match(
  splatHost,
  /if \(generation !== loadGeneration\) return count/
);
assert.match(
  splatHost,
  /sourceUrl = trimmed;[\s\S]*return loadArrayBuffer\(/
);


assert.match(mainHost, /async function settleSplatBeforeVoxelBlit\(\)/);
assert.match(mainHost, /await device\.queue\.onSubmittedWorkDone\(\)/);
assert.match(
  mainHost,
  /requestAnimationFrame\(\(\) => requestAnimationFrame\(resolve\)\)/
);
assert.match(mainHost, /\.then\(async \(count\) =>/);
assert.match(
  mainHost,
  /await settleSplatBeforeVoxelBlit\(\);[\s\S]*splatApplyGeneration !== splatConfigLoadGeneration/
);
assert.match(mainHost, /splats \/ preparing voxel blit/);


assert.match(mainHost, /diagnosticPosition: cpuInput\.diagnosticPositionEnabled/);
assert.match(splatHost, /diagnosticPosition = false/);
assert.match(splatHost, /diagnosticPosition \? 1 : 0/);
assert.match(splatShader, /fn fragmentWorldPosition/);
assert.match(splatShader, /activeCamera\.positionClearance\.xyz/);
assert.match(
  splatShader,
  /world \+ vec3<f32>\(0\.5\)/
);
assert.match(
  splatShader,
  /splatUniforms\.cameraPosition\.w > 0\.5/
);
assert.match(
  splatShader,
  /fragmentWorldPosition\([\s\S]*in\.position\.xy,[\s\S]*fragmentViewDepth/
);
assert.match(
  fieldShader,
  /hit\.position \+ vec3<f32>\(0\.5\)/
);
assert.doesNotMatch(fieldShader, /return fract\(hit\.position\)/);
