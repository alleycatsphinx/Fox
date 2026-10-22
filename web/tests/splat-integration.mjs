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
const indexHtml = await readFile(new URL("../index.html", import.meta.url), "utf8");

assert.match(splatHost, /SPLAT_RECORD_BYTES = 32/);
assert.match(splatHost, /parseSplatBuffer/);
assert.match(splatHost, /loadUrl/);
assert.match(splatHost, /loadFile/);
assert.match(splatHost, /\{ onLoadProgress = null \} = \{\}/);
assert.match(splatHost, /async function readLoadStream\([\s\S]*generation,[\s\S]*signal = null/);
assert.match(splatHost, /activeLoadAbortController\.abort\(superseded\)/);
assert.match(splatHost, /activeLoadReader\.cancel\(\"Superseded Gaussian load\"\)\.catch\(\(\) => \{\}\)/);
assert.match(splatHost, /if \(!loadIsCurrent\(generation\)\) return/);
assert.match(splatHost, /fetch\(fetchUrl, \{ mode: "cors", signal \}\)/);
assert.match(splatHost, /error\?\.name !== "AbortError"/);
assert.match(mainHost, /function splatLoadError\(error, sourceKind\) \{\s*if \(isIntentionalAbortError\(error\)\) return;/);
assert.match(splatHost, /response\.headers\.get\("content-length"\)/);
assert.match(splatHost, /file\.stream\(\)/);
assert.match(splatHost, /phase: "download"/);
assert.match(splatHost, /phase: "read"/);
assert.match(splatHost, /phase: "extract"/);
assert.match(splatHost, /phase: "parse"/);
assert.match(splatHost, /phase: "complete"/);
assert.match(splatHost, /phase: "error"/);
assert.match(splatHost, /encodeRender/);
assert.match(splatHost, /encodeParticleSurface/);
assert.match(splatHost, /particleSurfacePipeline/);
assert.match(splatHost, /label: "Splat \/ Visible Particle Surface"/);
assert.match(splatHost, /format: "rgba16float"/);
assert.match(splatHost, /get particleSurfaceView\(\)/);
assert.match(splatShader, /fn visibleCompositedSplatPosition/);
assert.match(splatShader, /fn particleSurfaceFragmentMain/);
assert.match(
  splatShader,
  /fragmentViewDepth > fieldViewDepth \+ depthTolerance/
);
assert.match(splatHost, /encodeVoxelize/);
assert.match(splatHost, /VOXEL_DIM = GAUSSIAN_ENCODING_DIM/);
assert.match(splatHost, /parseGaussianSplatBuffer/);
assert.match(splatHost, /Sorted Alpha/);
assert.match(splatHost, /PROJECTED_RECORD_BYTES = 4 \* 16/);
assert.match(splatHost, /Project Once/);
assert.match(splatHost, /visibleCount/);
assert.match(splatHost, /createGaussianSplatSystem\([\s\S]*activeCameraBuffer,[\s\S]*onLoadProgress/);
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
assert.match(splatHost, /const resolved = fullPly \?\? directPly/);
assert.match(splatHost, /SH_PACKED_U32_PER_SPLAT = 23/);
assert.match(splatHost, /binding: 9, resource: \{ buffer: shBuffer \}/);
assert.match(splatHost, /Splat \/ Sorted Render Target[\s\S]*format: "rgba16float"/);
assert.match(splatHost, /Splat \/ Composite[\s\S]*format: "rgba8unorm"/);
assert.match(splatShader, /@binding\(9\) var<storage, read> splatShPacked/);
assert.match(splatShader, /unpack2x16float/);
assert.match(splatShader, /fn sphericalHarmonicColor/);
assert.match(splatShader, /SH_C3_6/);
assert.match(splatHost, /Quantized Gaussian PLY requires Luma/);
assert.match(splatHost, /const lumaQuantization/);
assert.match(splatHost, /let fetchUrl = luma\?\.url \?\? trimmed/);
assert.match(splatHost, /fallbackUrl:/);
assert.match(splatHost, /fetchUrl = luma\.fallbackUrl/);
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
assert.ok(Math.abs(parsedPly.data[8]) < 1e-6);
assert.equal(parsedPly.data[11], 1);
assert.deepEqual(Array.from(parsedPly.data.slice(12, 16)), [0, 0, 0, 1]);
assert.deepEqual(parsedPly.boundsMin, [1, 2, 3]);
assert.deepEqual(parsedPly.boundsMax, [1, 2, 3]);

const shProperties = Array.from({ length: 45 }, (_, index) =>
  `property float f_rest_${index}`
);
const shHeader = [
  "ply",
  "format binary_little_endian 1.0",
  "element vertex 1",
  "property float x",
  "property float y",
  "property float z",
  "property float f_dc_0",
  "property float f_dc_1",
  "property float f_dc_2",
  ...shProperties,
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
const shRest = new Float32Array(45);
shRest[0] = 1;
shRest[15] = 2;
shRest[30] = 3;
const shRecord = new Float32Array([
  0, 0, 0,
  0.1, 0.2, 0.3,
  ...shRest,
  0,
  0, 0, 0,
  1, 0, 0, 0,
]);
const shHeaderBytes = new TextEncoder().encode(shHeader);
const shBytes = new Uint8Array(shHeaderBytes.byteLength + shRecord.byteLength);
shBytes.set(shHeaderBytes, 0);
shBytes.set(new Uint8Array(shRecord.buffer), shHeaderBytes.byteLength);
const parsedSh = parseGaussianSplatBuffer(shBytes.buffer);
assert.equal(parsedSh.shDegree, 3);
assert.equal(parsedSh.shData.length, 23);
const halfToFloat = (bits) => {
  const sign = (bits & 0x8000) ? -1 : 1;
  const exponent = (bits >>> 10) & 0x1f;
  const fraction = bits & 0x3ff;
  if (exponent === 0) return sign * Math.pow(2, -14) * (fraction / 1024);
  if (exponent === 0x1f) return fraction ? NaN : sign * Infinity;
  return sign * Math.pow(2, exponent - 15) * (1 + fraction / 1024);
};
assert.equal(halfToFloat(parsedSh.shData[0] & 0xffff), 1);
assert.equal(halfToFloat(parsedSh.shData[0] >>> 16), 2);
assert.equal(halfToFloat(parsedSh.shData[1] & 0xffff), 3);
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
assert.ok(Math.abs(parsedLuma.data[8]) < 1e-6);
assert.equal(parsedLuma.data[11], 1);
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
assert.match(sortWorker, /BIN_COUNT = 65536/);
assert.match(mainHost, /splatSortHz: 120/);
assert.match(splatHost, /sortHz = 120/);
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

assert.match(
  fieldShader,
  /@group\(0\) @binding\(33\) var<storage, read_write> splatVoxelSource: array<atomic<u32>>/
);
assert.match(fieldShader, /fn sourceGridFieldMain/);
assert.match(fieldShader, /let analytic = mapScene\(p\)/);
assert.match(fieldShader, /let sourceBand = 8\.0 \* sqrt\(3\.0\) \* cell/);
assert.match(fieldShader, /atomicStore\(\s*&splatVoxelSource\[index\]/);
assert.match(fieldShader, /fn splatPageSupported/);
assert.match(fieldShader, /fn conventionalVoxelSourceSample/);
assert.match(fieldShader, /if \(!splatVoxelEnabled\(\)\)/);
assert.match(fieldShader, /let source = splatVoxelSample\(p\)/);
assert.doesNotMatch(
  fieldShader.slice(
    fieldShader.indexOf("fn conventionalVoxelSourceSample"),
    fieldShader.indexOf("fn pixelFootprint")
  ),
  /return mapScene\(p\)/
);
assert.match(fieldShader, /fn voxelSourceSample/);
assert.match(fieldShader, /let xyz = xyzStandaloneSample\(p\)/);
assert.match(fieldShader, /return opUnion\(conventional, xyz\)/);
assert.match(fieldShader, /fn adaptiveVoxelSourceSample/);
assert.match(fieldShader, /adaptiveVoxelSourceSample\(childCenter\)/);
assert.match(fieldShader, /adaptiveVoxelSourceSample\(grandchildCenter\)/);
assert.match(voxelHost, /sourceDimension/);
assert.match(voxelHost, /sourceCellCount = sourceDimension \*\* 3/);
assert.match(voxelHost, /entryPoint: "sourceGridFieldMain"/);
assert.match(voxelHost, /function encodeFieldSourceGrid/);
assert.match(mainHost, /name: "source-grid-conventional-clear"/);
assert.match(mainHost, /name: "source-grid-field"/);
assert.match(voxelHost, /splatVoxelSourceBuffer/);
assert.match(voxelHost, /binding: 33/);
assert.match(voxelHost, /createRenderBindGroup\(outputView, depthView\)/);
assert.match(voxelHost, /binding: 34/);
assert.match(voxelHost, /get volumeMin\(\)/);
assert.match(voxelHost, /get volumeMax\(\)/);

const gaussianSourceIndex = mainHost.indexOf('name: "source-grid-conventional-clear"');
const analyticSourceIndex = mainHost.indexOf('name: "source-grid-field"');
const voxelizeIndex = mainHost.indexOf('name: "voxelize"');
const fieldIndex = mainHost.indexOf('name: "field"');
const splatRenderIndex = mainHost.indexOf('name: "splat-render"');
assert.ok(
  gaussianSourceIndex >= 0 &&
  gaussianSourceIndex < analyticSourceIndex &&
  analyticSourceIndex < voxelizeIndex
);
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
assert.match(
  mainHost,
  /name: "source-grid-conventional-clear"[\s\S]*encodingRequested &&[\s\S]*splatSystem\.voxelDirty/
);
assert.match(
  mainHost,
  /name: "source-grid-field"[\s\S]*cpuInput\.fieldVoxelizeEnabled/
);
assert.doesNotMatch(mainHost,/xyzRestorePending/);
assert.doesNotMatch(mainHost,/splatVoxelStagePending/);
assert.match(mainHost, /let splatVoxelizedThisFrame = false/);
assert.match(splatHost, /setVoxelizeEnabled\(_enabled, invalidate = true\)/);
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
const interactiveLoadStart = mainHost.indexOf("function completeInteractiveSplatLoad(");
const interactiveLoadEnd = mainHost.indexOf("function splatLoadError(", interactiveLoadStart);
const interactiveLoad = mainHost.slice(interactiveLoadStart, interactiveLoadEnd);
assert.match(interactiveLoad, /applySplatSourceNormalization\("normalized"\)/);
assert.doesNotMatch(interactiveLoad, /initializeSplatTransform\(\)/);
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
assert.match(mainHost, /splatSystem\.setVoxelizeEnabled\(false, false\)/);
assert.doesNotMatch(mainHost, /setVoxelizeEnabled\(true, false\)/);
assert.match(mainHost, /requestDefaultTsdfCapture\("Gaussian TSDF encode"\)/);
assert.match(mainHost, /scheduleDefaultTsdfCapture\("TSDF on scene load"\)/);
const legacyVoxelEncode = splatHost.slice(
  splatHost.indexOf("function encodeVoxelize(encoder)"),
  splatHost.indexOf("return {", splatHost.indexOf("function encodeVoxelize(encoder)"))
);
assert.match(legacyVoxelEncode, /Gaussian geometry is TSDF-only/);
assert.doesNotMatch(legacyVoxelEncode, /Accumulate Optical Depth|Reconstruct Signed Distance|Re-distance/);
assert.match(splatHost, /setVoxelizeEnabled\(_enabled, invalidate = true\)/);
assert.match(splatHost, /voxelSourceEnabled = false/);
assert.match(splatHost, /let loadGeneration = 0/);
assert.match(splatHost, /const generation = \+\+loadGeneration/);
assert.match(
  splatHost,
  /if \(generation !== loadGeneration\) return count/
);
assert.match(
  splatHost,
  /sourceUrl = trimmed;[\s\S]*const loadedCount = await loadArrayBuffer\(/
);


// Scene/preset Gaussian encoding no longer waits for the legacy optical
// voxel blit. It schedules a TSDF capture instead.
assert.match(mainHost, /scheduleDefaultTsdfCapture\("TSDF on scene load"\)/);
assert.doesNotMatch(
  mainHost,
  /await settleSplatBeforeVoxelBlit\(\);[\s\S]*preparing voxel blit/
);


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

// Depth-sort lifecycle resilience: stale results recycle scratch storage and
// worker failures cannot leave the host permanently busy.
assert.match(
  splatHost,
  /message\.generation !== sortGeneration[\s\S]*type: "recycle"[\s\S]*\[message\.order\]/
);
assert.match(splatHost, /function recoverSortWorker\(error\)/);
assert.match(splatHost, /sortWorker\.onerror = recoverSortWorker/);
assert.match(splatHost, /sortWorker\.onmessageerror = recoverSortWorker/);
const recycleStart = sortWorker.indexOf('if (message.type === "recycle")');
const recycleEnd = sortWorker.indexOf('if (message.type === "geometry")', recycleStart);
const recycleBlock = sortWorker.slice(recycleStart, recycleEnd);
assert.doesNotMatch(recycleBlock, /message\.generation === generation/);
assert.match(recycleBlock, /safe to reuse[\s\S]*across source generations/);

assert.match(
  splatHost,
  /function recoverSortWorker\(error\) \{[\s\S]*preventDefault[\s\S]*sortBusy = false/
);

assert.match(
  splatHost,
  /const superseded = supersededLoadError\(\)[\s\S]*activeLoadAbortController\.abort\(superseded\)/
);
assert.match(
  splatHost,
  /activeLoadReader\.cancel\(\"Superseded Gaussian load\"\)\.catch\(\(\) => \{\}\)/
);
assert.match(
  mainHost,
  /function isIntentionalAbortError\(error, message = ""\)/
);
assert.match(
  mainHost,
  /signal is aborted without reason/
);
assert.match(
  mainHost,
  /if \(isIntentionalAbortError\(event\.error, event\.message\)\)/
);
assert.match(
  mainHost,
  /function splatLoadError\(error, sourceKind\) \{\s*if \(isIntentionalAbortError\(error\)\) return;/
);
assert.match(
  mainHost,
  /\.catch\(\(error\) => \{\s*if \(isIntentionalAbortError\(error\)\) return;/
);

assert.match(
  mainHost,
  /window\.addEventListener\("unhandledrejection"[\s\S]*isIntentionalAbortError\(event\.reason\)[\s\S]*event\.preventDefault\(\)/
);

// Deferred Gaussian loading and split Gaussian diagnostic.
assert.match(mainHost, /field\("download on load", "splatDownloadOnLoad"/);
assert.match(mainHost, /field\("split gaussian", "splatSplitCompare"/);
assert.match(mainHost, /async function ensureConfiguredSplatLoaded\(reason = "scene"\)/);
assert.match(mainHost, /cpuInput\.splatDownloadOnLoad \|\| splatRequiredByScene/);
assert.match(mainHost, /downloadOnLoad: cpuInput\.splatDownloadOnLoad/);
assert.match(mainHost, /splitCompare: cpuInput\.splatSplitCompare/);
assert.match(mainHost, /return \(cpuInput\.voxelSplitCompare \|\| cpuInput\.splatSplitCompare\) \? 2 : 1/);
assert.match(mainHost, /cpuInput\.fieldRenderEnabled \? 1 : 0/);
assert.match(mainHost, /const xyzOnly = cpuInput\.splatSplitCompare \|\|/);
assert.match(splatHost, /splitCompare = false/);
assert.match(splatHost, /boundsMin\[2\], splitCompare \? 1 : 0/);
assert.match(
  splatShader,
  /splatUniforms\.boundsMin\.w > 0\.5[\s\S]*in\.position\.x >= splatUniforms\.resolutionFovOpacity\.x \* 0\.5/
);
assert.match(indexHtml, /const intentionalAbort = \(error, message = ""\)/);
assert.match(indexHtml, /Superseded Gaussian load/);
assert.match(indexHtml, /unhandledrejection[\s\S]*intentionalAbort\(reason\)[\s\S]*event\.preventDefault\(\)/);
