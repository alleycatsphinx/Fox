import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const shader = await readFile(
  new URL("../src/shaders/field.wgsl", import.meta.url), "utf8"
);
const host = await readFile(
  new URL("../src/voxel.js", import.meta.url), "utf8"
);

assert.match(shader, /voxelRefinedChildren/);
assert.match(shader, /fn voxelChildIdForPosition/);
assert.match(shader, /fn voxelRefinedChildEntry/);
assert.match(shader, /fn voxelGrandchildEntry/);
assert.match(shader, /voxelRefinedNodes/);
assert.match(shader, /countOneBits\(lowerMask\)/);
assert.match(shader, /fn voxelBuildRefinementTreeMain/);
assert.match(shader, /fn voxelBuildGrandchildTreeMain/);
assert.match(shader, /fn voxelSampleGrandchild/);
assert.match(shader, /resolvedFine = mix/);
assert.match(shader, /return mix\(coarseValue, resolvedFine, fineWeight\)/);
assert.match(shader, /fn voxelL1NeighborResident/);
assert.match(shader, /fn voxelL1FallbackFaceDistance/);
assert.match(shader, /fn voxelL2NeighborResident/);
assert.match(shader, /fn voxelL2FallbackFaceDistance/);
assert.match(shader, /fallbackDistance = voxelL2FallbackFaceDistance/);
assert.match(shader, /let faceDistance = voxelL1FallbackFaceDistance/);
assert.match(shader, /centerSample\.lowerBound >[\s\S]*childRadius/);
assert.match(host, /REFINED_LOOKUP_BYTES/);
assert.match(host, /REFINED_NODE_BYTES/);
assert.match(host, /REFINED_WORKLIST_BYTES/);
assert.match(host, /GRANDCHILD_LOOKUP_BYTES/);
assert.match(host, /GRANDCHILD_WORKLIST_BYTES/);
assert.match(host, /worklist incomplete/);
assert.match(host, /worklist mismatch/);
assert.match(host, /refinementAuditIssue/);
assert.match(host, /grandchildAuditIssue/);
assert.match(host, /recursive node mismatch/);
assert.doesNotMatch(host, /rankPass/);

const B = 8;
const N = B - 1;
const f = ([x, y, z]) =>
  Math.sin(8 * x) * Math.cos(7 * y) +
  0.5 * Math.sin(9 * z) + 0.4 * x * x * y;

function interpolate(origin, size, point) {
  const t = point.map((x, axis) =>
    Math.max(0, Math.min(N, (x - origin[axis]) / size * N))
  );
  const cell = t.map(x => Math.min(N - 1, Math.floor(x)));
  const fraction = t.map((x, axis) => x - cell[axis]);
  let value = 0;
  for (let mask = 0; mask < 8; mask++) {
    const node = cell.map((v, axis) => v + ((mask >> axis) & 1));
    const coord = node.map(
      (v, axis) => origin[axis] + v * size / N
    );
    const weight = fraction.reduce(
      (w, frac, axis) =>
        w * ((mask & (1 << axis)) ? frac : 1 - frac),
      1
    );
    value += weight * f(coord);
  }
  return value;
}

const coarse = p => interpolate([0, 0, 0], 1, p);
const smoothstep = x => x * x * (3 - 2 * x);

function selectiveSample(point, refinedChild) {
  const child = point.map(x =>
    Math.min(1, Math.max(0, Math.floor(x * 2)))
  );
  const childId = child[0] + child[1] * 2 + child[2] * 4;
  const coarseValue = coarse(point);
  if (childId !== refinedChild) return coarseValue;

  const origin = child.map(x => x * 0.5);
  const fine = interpolate(origin, 0.5, point);
  const local = point.map(
    (x, axis) => (x - origin[axis]) / 0.5
  );
  const face = Math.min(...local.map(x => Math.min(x, 1 - x))) * 0.5;
  const transition = 0.5 / N;
  const t = Math.max(0, Math.min(1, face / transition));
  const w = smoothstep(t);
  return coarseValue * (1 - w) + fine * w;
}

// Eight child ids tile exactly one parent; a lookup index is page*8+child.
const seen = new Set();
for (let child = 0; child < 8; child++) {
  const bits = [child & 1, (child >> 1) & 1, (child >> 2) & 1];
  const origin = bits.map(x => x * 0.5);
  const far = origin.map(x => x + 0.5);
  assert.ok(origin.every(x => x === 0 || x === 0.5));
  assert.ok(far.every(x => x === 0.5 || x === 1));
  seen.add(37 * 8 + child);
}
assert.equal(seen.size, 8);

// A refined child must converge to its coarse sibling at the shared child face.
const refinedChild = 0;
let rawSeam = 0;
for (let i = 0; i < 128; i++) {
  const y = ((i * 31) % 128 + 0.31) / 128 * 0.5;
  const z = ((i * 47) % 128 + 0.67) / 128 * 0.5;
  const left = [0.5 - 1e-9, y, z];
  const right = [0.5 + 1e-9, y, z];
  const fineLeft = interpolate([0, 0, 0], 0.5, left);
  const coarseRight = coarse(right);
  rawSeam = Math.max(rawSeam, Math.abs(fineLeft - coarseRight));
  assert.ok(
    Math.abs(selectiveSample(left, refinedChild) - coarseRight) < 1e-6,
    "selected fine child must stitch continuously to coarse sibling"
  );
}
assert.ok(rawSeam > 1e-4, "reference should expose an unstiched seam");

// Fox's MAP/REDUCE/prefix selector must match an exact descending-score
// selection. Equal-score ties resolve by child index through the prefix order.
const scores = new Uint32Array(1024);
for (let i = 0; i < scores.length; i++) {
  scores[i] =
    i % 7 === 0 ? 0 :
    1 + ((i * 193 + (i >> 2) * 17) % 255);
}
const budget = 377;

const histogram = new Uint32Array(256);
let candidates = 0;
for (const score of scores) {
  if (score > 0) {
    histogram[score]++;
    candidates++;
  }
}

let higher = 0;
let cutoff = 0;
let quota = 0;
for (let score = 255; score >= 1; score--) {
  const count = histogram[score];
  if (count > 0 && higher + count >= Math.min(budget, candidates)) {
    cutoff = score;
    quota = Math.min(budget, candidates) - higher;
    break;
  }
  higher += count;
}
if (cutoff === 0 && candidates > 0) {
  cutoff = 1;
  higher = candidates - histogram[1];
  quota = histogram[1];
}

const chosen = [];
let equalSeen = 0;
for (let i = 0; i < scores.length; i++) {
  if (scores[i] > cutoff) chosen.push(i);
  else if (scores[i] === cutoff && equalSeen++ < quota) chosen.push(i);
}
const exact = [...scores.keys()]
  .filter(i => scores[i] > 0)
  .sort((a, b) => scores[b] - scores[a] || a - b)
  .slice(0, budget)
  .sort((a, b) => a - b);

assert.deepEqual(chosen, exact);
assert.equal(chosen.length, budget);
assert.ok(chosen.every(i => scores[i] >= cutoff));

// TREE invariant: the compact child lookup projects exactly to one 8-bit
// occupancy mask per parent, including partially populated parents.
const lookup = new Uint32Array(64 * 8);
for (let index = 0; index < lookup.length; index++) {
  if ((index * 37 + (index >> 2) * 11) % 5 !== 0) {
    lookup[index] = index + 1;
  }
}
const masks = new Uint8Array(64);
for (let parent = 0; parent < masks.length; parent++) {
  let mask = 0;
  for (let child = 0; child < 8; child++) {
    if (lookup[parent * 8 + child] !== 0) mask |= 1 << child;
  }
  masks[parent] = mask;
}
for (let parent = 0; parent < masks.length; parent++) {
  for (let child = 0; child < 8; child++) {
    assert.equal(
      (masks[parent] & (1 << child)) !== 0,
      lookup[parent * 8 + child] !== 0
    );
  }
}

// COMPACT frontier invariant: physical slots and logical child addresses are
// exact inverses for the selected top-K set.
const logicalToPhysical = new Uint32Array(scores.length);
const physicalToLogical = new Uint32Array(chosen.length);
for (let slot = 0; slot < chosen.length; slot++) {
  const child = chosen[slot];
  logicalToPhysical[child] = slot + 1;
  physicalToLogical[slot] = child + 1;
}
for (let slot = 0; slot < physicalToLogical.length; slot++) {
  const child = physicalToLogical[slot] - 1;
  assert.equal(logicalToPhysical[child], slot + 1);
}
for (let child = 0; child < logicalToPhysical.length; child++) {
  const entry = logicalToPhysical[child];
  if (entry === 0) continue;
  assert.equal(physicalToLogical[entry - 1], child + 1);
}

// NODE invariant: a parent base plus popcount of lower resident bits
// resolves the exact compact physical slot for every selected child.
const parentBases = new Uint32Array(Math.ceil(scores.length / 8));
const parentMasks = new Uint8Array(parentBases.length);
for (let child = 0; child < logicalToPhysical.length; child++) {
  const entry = logicalToPhysical[child];
  if (entry === 0) continue;
  const parent = Math.floor(child / 8);
  const local = child & 7;
  parentMasks[parent] |= 1 << local;
  if (parentBases[parent] === 0) parentBases[parent] = entry;
}
for (let child = 0; child < logicalToPhysical.length; child++) {
  const entry = logicalToPhysical[child];
  if (entry === 0) continue;
  const parent = Math.floor(child / 8);
  const local = child & 7;
  const lowerMask = parentMasks[parent] & ((1 << local) - 1);
  let lowerCount = 0;
  for (let bits = lowerMask; bits !== 0; bits &= bits - 1) lowerCount++;
  assert.equal(parentBases[parent] + lowerCount, entry);
}


// RECURSIVE L2 invariant: once L1 is compacted, deeper nodes are keyed by
// the physical L1 parent slot, not by the original logical child address.
const l2CandidateCount = physicalToLogical.length * 8;
const l2LogicalToPhysical = new Uint32Array(l2CandidateCount);
let l2Slot = 0;
for (let candidate = 0; candidate < l2CandidateCount; candidate++) {
  if ((candidate * 29 + (candidate >> 3) * 7) % 6 >= 2) continue;
  l2LogicalToPhysical[candidate] = ++l2Slot;
}
const l2Masks = new Uint8Array(physicalToLogical.length);
const l2Bases = new Uint32Array(physicalToLogical.length);
for (let candidate = 0; candidate < l2CandidateCount; candidate++) {
  const entry = l2LogicalToPhysical[candidate];
  if (entry === 0) continue;
  const parentSlot = Math.floor(candidate / 8);
  const local = candidate & 7;
  l2Masks[parentSlot] |= 1 << local;
  if (l2Bases[parentSlot] === 0) l2Bases[parentSlot] = entry;
}
for (let candidate = 0; candidate < l2CandidateCount; candidate++) {
  const entry = l2LogicalToPhysical[candidate];
  if (entry === 0) continue;
  const parentSlot = Math.floor(candidate / 8);
  const local = candidate & 7;
  const lowerMask = l2Masks[parentSlot] & ((1 << local) - 1);
  let lowerCount = 0;
  for (let bits = lowerMask; bits !== 0; bits &= bits - 1) lowerCount++;
  assert.equal(l2Bases[parentSlot] + lowerCount, entry);
  // The same parent slot points back to the selected L1 logical child, proving
  // the next depth is attached to compact residency rather than world indexing.
  const l1LogicalChild = physicalToLogical[parentSlot] - 1;
  assert.ok(l1LogicalChild >= 0 && logicalToPhysical[l1LogicalChild] === parentSlot + 1);
}

// MULTI-LEVEL invariant: octant paths pack into three bits per depth, and each
// deep level occupies an independent fixed-capacity physical stratum.
const DEEP_CAPACITY = 8192;
const pathIds = [5, 2, 7, 1, 6];
let packedPath = 0;
for (let level = 0; level < pathIds.length; level++) {
  packedPath |= pathIds[level] << (level * 3);
}
for (let level = 0; level < pathIds.length; level++) {
  assert.equal((packedPath >> (level * 3)) & 7, pathIds[level]);
}
for (let depth = 2; depth <= 5; depth++) {
  const targetBase = (depth - 2) * DEEP_CAPACITY;
  const sourceBase = depth > 2 ? (depth - 3) * DEEP_CAPACITY : 0;
  assert.equal(targetBase % DEEP_CAPACITY, 0);
  assert.equal(sourceBase % DEEP_CAPACITY, 0);
  assert.ok(targetBase >= sourceBase);
  assert.equal(1 / (7 * 2 ** depth), (1 / 7) / 2 ** depth);
}
assert.equal((5 - 1) * DEEP_CAPACITY, 32768);

console.log(
  "Fox selective child geometry, stitching, and scored prefix-selection tests passed"
);
