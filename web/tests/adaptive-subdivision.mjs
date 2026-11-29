import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const shader = await readFile(
  new URL("../src/shaders/field.wgsl", import.meta.url), "utf8"
);
const benchmark = await readFile(
  new URL("../src/shaders/benchmark.wgsl", import.meta.url), "utf8"
);
const host = await readFile(
  new URL("../src/voxel.js", import.meta.url), "utf8"
);
const ui = await readFile(
  new URL("../src/main.js", import.meta.url), "utf8"
);
const selector = await readFile(
  new URL("../src/shaders/refine-select.wgsl", import.meta.url), "utf8"
);
const subgroupSelector = await readFile(
  new URL("../src/shaders/refine-select-subgroups.wgsl", import.meta.url),
  "utf8"
);

assert.ok(shader.includes("fn voxelClassifyRefinementMain"));
assert.ok(shader.includes("fn voxelBuildRefinementMain"));
assert.ok(shader.includes("fn voxelBuildRefinementTreeMain"));
assert.ok(shader.includes("fn voxelSampleFine"));
assert.ok(shader.includes("fn voxelRefinedChildEntry"));
assert.ok(shader.includes("voxelRefinedNodes: array<vec2<u32>>"));
assert.ok(shader.includes("countOneBits(lowerMask)"));
assert.ok(shader.includes("voxelRefinedWorklist"));

assert.ok(shader.includes("fn voxelClassifyGrandchildMain"));
assert.ok(shader.includes("fn voxelBuildGrandchildMain"));
assert.ok(shader.includes("fn voxelBuildGrandchildTreeMain"));
assert.ok(shader.includes("fn voxelClassifyDeepMain"));
assert.ok(shader.includes("fn voxelBuildDeepMain"));
assert.ok(shader.includes("fn voxelBuildDeepTreeMain"));
assert.ok(shader.includes("fn voxelSampleDeepLocal"));
assert.ok(shader.includes("fn voxelDeepNode"));
assert.ok(shader.includes("fn voxelDeepChildEntry"));
assert.ok(shader.includes("fn voxelDebugAdaptiveGrandchildWire"));
assert.ok(shader.includes("fn voxelDebugAdaptiveCellOccupied"));
assert.ok(shader.includes("fn voxelDebugAdaptiveBrickCellWire"));
assert.ok(shader.includes("fn voxelDebugAdaptiveCellWire"));
assert.match(shader, /showAdaptiveCells = \(debugFlags & 1024u\)/);
assert.match(shader, /debugFlags & 1420u/);
assert.ok(shader.includes("voxelGrandchildDistances"));
assert.ok(shader.includes("voxelGrandchildScores"));

const deepStart = shader.indexOf("fn voxelClassifyDeepMain");
const deepEnd = shader.indexOf("@compute", deepStart + 32);
assert.ok(deepStart >= 0 && deepEnd > deepStart);
const deepClassifier = shader.slice(deepStart, deepEnd);
assert.match(deepClassifier, /residualSpan/);
assert.match(deepClassifier, /discrepancy \/ \(discrepancy \+ 0\.20\)/);
assert.match(deepClassifier, /detailImportance \* detailImportance/);
assert.doesNotMatch(deepClassifier, /refinement\.x \* 4\.0/);

// At threshold zero, ranking must still distinguish tiny residual noise from
// strongly varying under-resolved detail instead of saturating both to 1.
const deepDetailRank = (discrepancy, residualSpan) => {
  const error = discrepancy / (discrepancy + 0.20);
  const variation = residualSpan / (residualSpan + 0.35);
  const detail = error * 0.65 + variation * 0.35;
  return detail * detail;
};
assert.ok(deepDetailRank(0.01, 0.01) < deepDetailRank(0.10, 0.08));
assert.ok(deepDetailRank(0.10, 0.08) < deepDetailRank(0.60, 0.70));
assert.ok(shader.includes("voxelGrandchildHistogram"));
assert.ok(shader.includes("voxelGrandchildWorklist"));
assert.ok(shader.includes("resolvedFine = mix("));
assert.ok(shader.includes("return mix(coarseValue, resolvedFine, fineWeight);"));
assert.match(shader, /VOXEL_MAX_REFINEMENT_DEPTH: u32 = 5u/);
assert.match(shader, /VOXEL_L1_SLOT_CAPACITY: u32 = 32768u/);
assert.match(shader, /for \(\s*var depth = 2u;/);
assert.match(shader, /spacing = spacing \* 0\.5/);
assert.match(shader, /voxelConfig\.refinement\.w/);

assert.match(shader, /centerSample\.lowerBound/);
assert.match(shader, /surfaceRelevance \* errorImportance \* projectedImportance/);
assert.doesNotMatch(shader, /fn voxelRankRefinementMain/);

assert.ok(host.includes("const VOXEL_CHILD_COUNT = VOXEL_PAGE_COUNT * 8"));
assert.ok(host.includes("const VOXEL_MAX_REFINED_CHILDREN = VOXEL_CHILD_COUNT"));
assert.match(host,/VOXEL_GRANDCHILD_CANDIDATE_COUNT =\s*VOXEL_MAX_REFINED_CHILDREN \* 8/);
assert.match(host,/Math\.max\(REFINE_SCAN_GROUP_COUNT, GRANDCHILD_SCAN_GROUP_COUNT\) \* 8/);
assert.ok(host.includes("const VOXEL_MAX_REFINEMENT_DEPTH = 5"));
assert.ok(host.includes("const VOXEL_DEEP_LEVEL_COUNT"));
assert.ok(host.includes("const VOXEL_DEEP_LEVEL_CAPACITY = 8192"));
assert.ok(host.includes("const VOXEL_DEEP_SLOT_COUNT"));
assert.ok(host.includes("const DEEP_DESCRIPTOR_BYTES"));
assert.ok(host.includes("deepDescriptorBuffer"));
assert.ok(host.includes("deepBuildConfigBuffers"));
assert.ok(host.includes("deepClassifyPipeline"));
assert.ok(host.includes("deepBuildPipeline"));
assert.ok(host.includes("deepTreePipeline"));
assert.ok(host.includes("deepClassifyBindGroups"));
assert.ok(host.includes("deepBuildBindGroups"));
assert.ok(host.includes("deepTreeBindGroups"));
assert.ok(host.includes("for (let depth = 2; depth <= refinementDepth; depth++)"));
assert.match(host,/depth === 2\s*\? VOXEL_MAX_REFINED_CHILDREN\s*: VOXEL_DEEP_LEVEL_CAPACITY/);
assert.match(shader,/let parentCapacity = select\(\s*VOXEL_DEEP_LEVEL_CAPACITY,\s*VOXEL_L1_SLOT_CAPACITY,\s*parentDepth == 1u/);
assert.ok(host.includes("childPass.dispatchWorkgroupsIndirect(refineDispatchArgsBuffer, 0)"));
assert.ok(host.includes("deepClassifyPass.dispatchWorkgroupsIndirect("));
assert.ok(host.includes("deepBuildPass.dispatchWorkgroupsIndirect("));
assert.ok(host.includes("dispatchArgsBindGroup: refineDispatchArgsBindGroup"));
assert.ok(host.includes("dispatchArgsBindGroup: grandchildDispatchArgsBindGroup"));
assert.ok(host.includes("STATS_GRANDCHILD_META_OFFSET"));
assert.ok(host.includes("grandchildAuditIssue"));
assert.ok(host.includes("grandchildCandidates: values[2]"));
assert.ok(host.includes("grandchildBytes"));
assert.doesNotMatch(host, /refineRankPipeline/);

assert.ok(selector.includes("selectedChildren[rank] = index + 1u"));
assert.ok(selector.includes("rank = base.x + min(base.y, selectionMeta[2]);"));
assert.ok(selector.includes("rank = base.x + base.y;"));
assert.match(selector, /fn scanExclusive256/);
assert.match(selector, /fn refineCutoffMain/);
assert.match(selector, /fn refineScanLocalMain/);
assert.match(selector, /@compute @workgroup_size\(1, 1, 1\)\s*fn refineScanGroupsMain/);
assert.match(selector, /for \(var i = 0u; i < selection\.groupCount; i = i \+ 1u\)/);
assert.match(selector, /fn refineAllocateMain/);
assert.match(selector, /fn refineDispatchArgsMain/);
assert.match(selector, /dispatchArgs\[3\] = \(nextCandidates \+ 63u\) \/ 64u/);

assert.match(subgroupSelector, /enable subgroups;/);
assert.match(subgroupSelector, /requires subgroup_id;/);
assert.match(subgroupSelector, /subgroupExclusiveAdd/);
assert.match(subgroupSelector, /subgroupAdd/);

const renderStart = host.indexOf("function createRenderBindGroup");
const renderEnd = host.indexOf("function setSourceRevision", renderStart);
assert.ok(renderStart >= 0 && renderEnd > renderStart);
const renderGroup = host.slice(renderStart, renderEnd);
assert.doesNotMatch(renderGroup, /binding: 13/);
assert.match(renderGroup, /binding: 20/);
assert.match(renderGroup, /binding: 25/);

assert.match(ui, /CONFIG_SCHEMA_VERSION = (4[5-9]|[5-9][0-9])/);
assert.ok(ui.includes("function migrateV20ToV21"));
assert.ok(ui.includes("function migrateV21ToV22"));
assert.ok(ui.includes("function migrateV22ToV23"));
assert.ok(ui.includes("function migrateV23ToV24"));
assert.ok(ui.includes("function migrateV24ToV25"));
assert.ok(ui.includes("function migrateV25ToV26"));
assert.ok(ui.includes("function migrateV26ToV27"));
assert.ok(ui.includes("function migrateV27ToV28"));
assert.ok(ui.includes("function migrateV28ToV29"));
assert.ok(ui.includes("function migrateV29ToV30"));
assert.ok(ui.includes("function migrateV30ToV31"));
assert.ok(ui.includes("function migrateV31ToV32"));
assert.ok(ui.includes("function migrateV32ToV33"));
assert.ok(ui.includes("function migrateV33ToV34"));
assert.ok(ui.includes("refinementDepth: document.cpu?.voxel?.refinementDepth ?? 2"));
assert.ok(ui.includes("deep brick budget (per level)"));
assert.ok(ui.includes("max adaptive depth"));
assert.ok(ui.includes("voxelRefinementDepth: 2"));
assert.ok(ui.includes("refinementDepth: cpuInput.voxelRefinementDepth"));
assert.ok(host.includes("refinementDepth = refinementEnabled ? depth : 1"));
assert.ok(host.includes("f32[15] = refinementDepth"));
assert.ok(host.includes("encoder.clearBuffer(refineDispatchArgsBuffer)"));
assert.ok(host.includes("encoder.clearBuffer(grandchildDispatchArgsBuffer)"));

assert.match(shader, /voxelConfig\.refinement\.z > 0\.5/);
assert.match(ui, /adapter\.features\.has\("subgroups"\)/);
assert.match(ui, /wgslLanguageFeatures\?\.has\("subgroup_id"\)/);
assert.match(benchmark, /fn voxelReconstructionErrorMain/);

// Reference: one 8^3 brick per selected half-page child improves local
// trilinear reconstruction without requiring its seven siblings.
const B = 8;
const N = B - 1;
const field = (x, y, z) =>
  Math.sin(6 * x) * Math.cos(4 * y) +
  0.5 * Math.sin(5 * z) + x * x * y;

function interp(origin, size, p) {
  const t = p.map((v, i) =>
    Math.max(0, Math.min(N, (v - origin[i]) / size * N))
  );
  const base = t.map(v => Math.min(N - 1, Math.floor(v)));
  const f = t.map((v, i) => v - base[i]);
  let out = 0;
  for (let mask = 0; mask < 8; mask++) {
    const c = [mask & 1, (mask >> 1) & 1, (mask >> 2) & 1];
    const weight = c.reduce(
      (w, cv, i) => w * (cv ? f[i] : 1 - f[i]), 1
    );
    const xyz = c.map(
      (cv, i) => origin[i] + (base[i] + cv) * size / N
    );
    out += weight * field(...xyz);
  }
  return out;
}
const coarse = p => interp([0, 0, 0], 1, p);
function fineChild(childId, p) {
  const bits = [childId & 1, (childId >> 1) & 1, (childId >> 2) & 1];
  return interp(bits.map(x => x * 0.5), 0.5, p);
}

let coarseAbs = 0;
let fineAbs = 0;
const childId = 5;
const bits = [1, 0, 1];
for (let i = 0; i < 512; i++) {
  const p = [
    0.5 + (((i * 73) % 512 + 0.21) / 513) * 0.5,
    (((i * 271) % 512 + 0.37) / 513) * 0.5,
    0.5 + (((i * 433) % 512 + 0.59) / 513) * 0.5,
  ];
  const exact = field(...p);
  coarseAbs += Math.abs(exact - coarse(p));
  fineAbs += Math.abs(exact - fineChild(childId, p));
}
assert.deepEqual(bits, [1, 0, 1]);
assert.ok(
  fineAbs < coarseAbs * 0.65,
  "a single selected child brick should improve its own region"
);


// A selected quarter-page grandchild should improve reconstruction again
// without requiring all eight grandchildren of the L1 brick.
const grandchildId = 2;
const grandchildBits = [
  grandchildId & 1,
  (grandchildId >> 1) & 1,
  (grandchildId >> 2) & 1,
];
const childOrigin = bits.map(x => x * 0.5);
const grandchildOrigin = childOrigin.map(
  (x, axis) => x + grandchildBits[axis] * 0.25
);
let l1Abs = 0;
let l2Abs = 0;
for (let i = 0; i < 512; i++) {
  const p = [
    grandchildOrigin[0] + (((i * 73) % 512 + 0.21) / 513) * 0.25,
    grandchildOrigin[1] + (((i * 271) % 512 + 0.37) / 513) * 0.25,
    grandchildOrigin[2] + (((i * 433) % 512 + 0.59) / 513) * 0.25,
  ];
  const exact = field(...p);
  l1Abs += Math.abs(exact - fineChild(childId, p));
  l2Abs += Math.abs(exact - interp(grandchildOrigin, 0.25, p));
}
assert.ok(
  l2Abs < l1Abs * 0.4,
  "a selected grandchild brick should improve its own quarter region"
);

for (const name of ["main.js", "voxel.js"]) {
  const check = spawnSync(
    process.execPath,
    ["--check", fileURLToPath(new URL("../src/" + name, import.meta.url))],
    { encoding: "utf8" }
  );
  assert.equal(check.status, 0, check.stderr);
}
console.log("Fox selective child-brick subdivision tests passed");
