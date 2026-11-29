// Fox refinement selection.
// Descended from Unity Sum.compute: local prefix -> group prefix -> combine.
// Candidate scores are bucketed first, so the scan only resolves the cutoff
// bucket rather than performing a general O(N log N) sort.

struct SelectionConfig {
  budget: u32,
  childCount: u32,
  groupCount: u32,
  _reserved: u32,
};

@group(0) @binding(0) var<storage, read> scores: array<u32>;
@group(0) @binding(1) var<storage, read> histogram: array<u32>;
@group(0) @binding(2) var<storage, read_write> selectionMeta: array<u32>;
@group(0) @binding(3) var<storage, read_write> localPrefix: array<vec2<u32>>;
@group(0) @binding(4) var<storage, read_write> groupSums: array<vec2<u32>>;
@group(0) @binding(5) var<storage, read_write> groupPrefix: array<vec2<u32>>;
@group(0) @binding(6) var<storage, read_write> childLookup: array<u32>;
@group(0) @binding(7) var<uniform> selection: SelectionConfig;
@group(0) @binding(8) var<storage, read_write> selectedChildren: array<u32>;
@group(0) @binding(9) var<storage, read_write> dispatchArgs: array<u32>;

var<workgroup> scanData: array<vec2<u32>, 256>;

fn scanExclusive256(localIndex: u32, value: vec2<u32>) -> vec2<u32> {
  scanData[localIndex] = value;
  workgroupBarrier();

  var stride = 2u;
  loop {
    if (stride > 256u) { break; }
    let index = (localIndex + 1u) * stride - 1u;
    if (index < 256u) {
      scanData[index] =
        scanData[index] + scanData[index - stride / 2u];
    }
    workgroupBarrier();
    stride = stride << 1u;
  }

  if (localIndex == 255u) {
    scanData[255] = vec2<u32>(0u);
  }
  workgroupBarrier();

  var down = 128u;
  loop {
    let index = (localIndex + 1u) * down * 2u - 1u;
    if (index < 256u) {
      let left = scanData[index - down];
      let parent = scanData[index];
      scanData[index - down] = parent;
      scanData[index] = parent + left;
    }
    workgroupBarrier();
    if (down == 1u) { break; }
    down = down >> 1u;
  }

  return scanData[localIndex];
}

@compute @workgroup_size(1, 1, 1)
fn refineCutoffMain() {
  let candidateCount = selectionMeta[3];
  let budget = min(selection.budget, candidateCount);

  if (budget == 0u || candidateCount == 0u) {
    selectionMeta[0] = 0u; // cutoff
    selectionMeta[1] = 0u; // strictly higher count
    selectionMeta[2] = 0u; // cutoff quota
    return;
  }

  var higher = 0u;
  var cutoff = 0u;
  var quota = 0u;
  var score = 255u;
  loop {
    let count = histogram[score];
    if (count > 0u && higher + count >= budget) {
      cutoff = score;
      quota = budget - higher;
      break;
    }
    higher = higher + count;
    if (score == 1u) { break; }
    score = score - 1u;
  }

  // Budget larger than candidate count: keep every scored child.
  if (cutoff == 0u) {
    cutoff = 1u;
    higher = candidateCount - histogram[1];
    quota = histogram[1];
  }

  selectionMeta[0] = cutoff;
  selectionMeta[1] = higher;
  selectionMeta[2] = quota;
}

@compute @workgroup_size(256, 1, 1)
fn refineScanLocalMain(
  @builtin(global_invocation_id) globalId: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32,
  @builtin(workgroup_id) workgroupId: vec3<u32>
) {
  let index = globalId.x;
  let score = select(0u, scores[index], index < selection.childCount);
  let cutoff = selectionMeta[0];
  let flags = vec2<u32>(
    select(0u, 1u, score > cutoff && score != 0u),
    select(0u, 1u, score == cutoff && cutoff != 0u)
  );

  let prefix = scanExclusive256(localIndex, flags);
  if (index < selection.childCount) {
    localPrefix[index] = prefix;
  }

  if (localIndex == 255u) {
    groupSums[workgroupId.x] = prefix + flags;
  }
}

// Group count can exceed one workgroup once L2 considers every L1 parent.
// This is at most ~1K entries, so a single serial storage scan is cheaper and
// much simpler than a second hierarchical prefix level.
@compute @workgroup_size(1, 1, 1)
fn refineScanGroupsMain() {
  var running = vec2<u32>(0u);
  for (var i = 0u; i < selection.groupCount; i = i + 1u) {
    groupPrefix[i] = running;
    running = running + groupSums[i];
  }
}

@compute @workgroup_size(256, 1, 1)
fn refineAllocateMain(
  @builtin(global_invocation_id) globalId: vec3<u32>,
  @builtin(workgroup_id) workgroupId: vec3<u32>
) {
  let index = globalId.x;
  if (index >= selection.childCount) { return; }

  let score = scores[index];
  let cutoff = selectionMeta[0];
  if (score == 0u || cutoff == 0u || score < cutoff) {
    childLookup[index] = 0u;
    return;
  }

  let base = groupPrefix[workgroupId.x] + localPrefix[index];
  var rank = selection.budget;

  if (score > cutoff) {
    // Score determines membership; physical slots stay in logical child order
    // so each parent's selected children form one contiguous run.
    rank = base.x + min(base.y, selectionMeta[2]);
  } else if (score == cutoff && base.y < selectionMeta[2]) {
    rank = base.x + base.y;
  }

  if (rank < selection.budget) {
    childLookup[index] = rank + 1u;
    selectedChildren[rank] = index + 1u;
  } else {
    childLookup[index] = 0u;
  }
}

// Compact selection directly becomes the next GPU frontier.
// [0..2] dispatch one workgroup per selected physical brick for materialization.
// [3..5] dispatch 64-thread classification over its eight logical children.
@compute @workgroup_size(1, 1, 1)
fn refineDispatchArgsMain() {
  let selected = min(selection.budget, selectionMeta[3]);
  dispatchArgs[0] = selected;
  dispatchArgs[1] = 1u;
  dispatchArgs[2] = 1u;

  let nextCandidates = selected * 8u;
  dispatchArgs[3] = (nextCandidates + 63u) / 64u;
  dispatchArgs[4] = 1u;
  dispatchArgs[5] = 1u;
}
