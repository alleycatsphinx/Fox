import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  VOXEL_GRID_SIZE,
  VOXEL_BRICK_SIZE,
  VOXEL_PAGE_COUNT,
  VOXEL_SAMPLES_PER_BRICK,
  VOXEL_MAX_BRICKS,
} from "../src/voxel.js";

assert.equal(VOXEL_GRID_SIZE, 16);
assert.equal(VOXEL_BRICK_SIZE, 8);
assert.equal(VOXEL_PAGE_COUNT, 4096);
assert.equal(VOXEL_SAMPLES_PER_BRICK, 512);
assert.equal(VOXEL_MAX_BRICKS, VOXEL_PAGE_COUNT);

const distancePoolBytes = VOXEL_MAX_BRICKS * VOXEL_SAMPLES_PER_BRICK * 4;
assert.equal(distancePoolBytes, 8 * 1024 * 1024);
assert.ok(distancePoolBytes < 128 * 1024 * 1024);

const shader = await readFile(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");
const voxelHost = await readFile(new URL("../src/voxel.js", import.meta.url), "utf8");
assert.match(voxelHost, /STATS_PAGE_TABLE_OFFSET/);
assert.match(voxelHost, /pageTableBuffer, 0, statsReadbackBuffer/);
assert.match(voxelHost, /get allocatedPages\(\)/);
assert.match(voxelHost, /GPUBufferUsage\.COPY_SRC/);
assert.match(shader, /@compute @workgroup_size\(256, 1, 1\)\s*\nfn voxelizeMain/);
assert.match(shader, /fn voxelFieldMain/);
assert.match(shader, /let lowerBound = fieldSample\.lowerBound/);
assert.match(shader, /atomicAdd\(&voxelBrickCount\[0\], 1u\)/);
assert.match(shader, /let intervals = max\(b - 1u, 1u\)/);
assert.match(shader, /cellStep < 24u/);
assert.match(shader, /\(0\.60 \+ voxelConfig\.tintSurfaceBand\.w\) \* cellSize/);

assert.match(shader, /fn voxelHierarchyMain/);

assert.match(shader, /fn traceVoxelMacroDDA/);

assert.match(shader, /voxelMacroOccupancy/);

assert.match(shader, /traversalMode == 1u/);

assert.match(shader, /voxelTraversalStats/);

assert.match(shader, /voxelWorkSteps/);

assert.match(voxelHost, /timestamp-query/);

assert.match(voxelHost, /createQuerySet/);

assert.match(voxelHost, /getTraversalPassDescriptor/);

assert.match(voxelHost, /encodeTraversalTimingResolve/);

assert.match(voxelHost, /BigUint64Array/);

assert.match(shader, /fn voxelDirectionalMain/);

assert.match(shader, /fn traceVoxelDirectional/);

assert.match(shader, /voxelDirectionalSkips/);

assert.match(shader, /traversalMode == 2u/);

assert.match(shader, /<< 20u/);

const benchmarkShader = await readFile(new URL("../src/shaders/benchmark.wgsl", import.meta.url), "utf8");
assert.match(benchmarkShader, /fn voxelTraversalBenchmarkMain/);
assert.doesNotMatch(shader, /fn voxelTraversalBenchmarkMain/);

assert.match(benchmarkShader, /voxelBenchmarkConfig/);

assert.match(voxelHost, /runTraversalBakeoff/);

assert.match(voxelHost, /BENCHMARK_REPEATS = 4/);

assert.match(voxelHost, /BENCHMARK_SAMPLES = 7/);

assert.match(voxelHost, /Interleave backends each round/);

// Guard the entire Fox boot path: a syntax error in main.js prevents
// dynamic controls and rendering from ever initializing.
const entrypointSyntax = spawnSync(
  process.execPath,
  ["--check", fileURLToPath(new URL("../src/main.js", import.meta.url))],
  { encoding: "utf8" }
);
assert.equal(
  entrypointSyntax.status,
  0,
  "Fox main.js fails to parse: " + entrypointSyntax.stderr
);

console.log("Fox voxel prototype layout tests passed");

const mainHost = await readFile(
  new URL("../src/main.js", import.meta.url),
  "utf8"
);

assert.match(shader, /fn sourceGridFieldMain/);
assert.match(shader, /fn conventionalVoxelSourceSample/);
assert.match(shader, /generate = splatPageSupported\(pageCoord\)/);
const conventionalStart = shader.indexOf("fn conventionalVoxelSourceSample");
const conventionalEnd = shader.indexOf(
  "@compute @workgroup_size(256)",
  conventionalStart
);
assert.ok(conventionalStart >= 0 && conventionalEnd > conventionalStart);
assert.doesNotMatch(
  shader.slice(conventionalStart, conventionalEnd),
  /mapScene\(p\)/
);
assert.match(voxelHost, /VOXEL_CONFIG_BYTES = 64/);
assert.match(mainHost, /cpuInput\.fieldVoxelizeEnabled/);
assert.match(mainHost, /cpuInput\.splatVoxelizeEnabled/);
assert.match(mainHost, /field\("mode", "encoderStreaming"/);
assert.match(mainHost, /actionField\("data", "clearEncoding", "\[clear\]"\)/);
assert.match(mainHost, /actionField\("data", "encodeEncoding", "\[encode\]"\)/);
assert.match(mainHost, /function requestEncodingBlit\(\)/);
assert.match(mainHost, /function clearEncoding\(\{ clearXYZ = true, refresh = true \} = \{\}\)/);
assert.match(voxelHost, /let hasEncoding = false/);
assert.match(voxelHost, /hasEncoding = true/);
assert.match(voxelHost, /hasEncoding = false/);
assert.match(voxelHost, /get hasEncoding\(\) \{ return hasEncoding; \}/);
assert.match(mainHost, /!cpuInput\.voxelPreviewEnabled/);
assert.match(mainHost, /!voxelSystem\.hasEncoding/);
assert.match(mainHost, /voxelSystem\.rebuildRequested/);
assert.match(mainHost, /fieldVoxelize: cpuInput\.fieldVoxelizeEnabled/);
assert.match(mainHost, /voxelize: cpuInput\.splatVoxelizeEnabled/);
assert.doesNotMatch(mainHost, /voxelEncodedThisFrame[\s\S]{0,500}cpuInput\.fieldVoxelizeEnabled = false/);
assert.match(mainHost, /cpuInput\.encoderStreaming && encodingSourceSelected\(\)/);
assert.match(mainHost, /syncVoxelSourceRevision\(\);\s*writeCurrentVoxelConfig\(\)/);
assert.match(mainHost, /function cameraFreeLookActive\(\)/);
assert.match(mainHost, /function cameraInteractionLocked\(\)/);
assert.match(mainHost, /document\.pointerLockElement === canvas/);
assert.match(mainHost, /document\.pointerLockElement !== canvas/);
assert.match(mainHost, /const locked = cameraInteractionLocked\(\)/);
assert.match(mainHost, /e\.code === "Space" && !editing/);
assert.match(voxelHost, /function clearEncoding\(\)/);
assert.match(voxelHost, /if \(allowRebuild\) rebuildRequested = true/);

assert.ok(mainHost.includes('subgroup("encode"'));
assert.doesNotMatch(mainHost, /name: "encode"/);

assert.match(shader, /struct VoxelSculptConfig/);
assert.match(shader, /@binding\(55\) var<uniform> voxelSculpt/);
assert.doesNotMatch(shader, /fn voxelApplySculpt/);
assert.match(shader, /fn voxelSculptWriteMain/);
assert.match(shader, /fn voxelSculptCombine\(current: f32, sphere: f32\) -> f32/);
assert.match(shader, /voxelDistances\[offset\] = voxelSculptCombine\(current, sphere\)/);
assert.match(shader, /fn voxelSculptRefinedMain/);
assert.match(shader, /fn voxelSculptDeepMain/);
assert.match(shader, /fn traceSculptVoxel/);
assert.match(shader, /fn sculptPickMain/);
assert.match(shader, /fn sculptCursorOverlay/);
assert.match(voxelHost, /VOXEL_SCULPT_BYTES = 32/);
assert.match(voxelHost, /entryPoint: "voxelSculptWriteMain"/);
assert.match(voxelHost, /function applySculptStroke/);
assert.match(voxelHost, /function writeSculptState/);
assert.match(mainHost, /subgroup\("sculpt"/);
assert.match(mainHost, /field\("enabled", "sculptEnabled"/);
assert.match(mainHost, /field\("mode", "sculptAdd"/);
assert.match(mainHost, /field\("radius", "sculptRadius"/);
assert.match(mainHost, /async function sculptPickAt\(clientX, clientY\)/);
assert.match(mainHost, /function stampSculpt/);
assert.match(mainHost, /!cameraInteractionLocked\(\)/);
assert.match(mainHost, /cameraInteractionLocked\(\)/);
assert.match(mainHost, /voxelSystem\.applySculptStroke\(\)/);
assert.doesNotMatch(mainHost, /sculptOperations/);
