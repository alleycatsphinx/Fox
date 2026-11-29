enable subgroups;
requires subgroup_id;

// Optional Fox fast path for the local Sum.compute-equivalent scan.
// Cross-workgroup scan and final allocation remain identical to the portable
// path, so this is an optimization rather than a different algorithm.

@group(0) @binding(0) var<storage, read> scores: array<u32>;
@group(0) @binding(2) var<storage, read> selectionMeta: array<u32>;
@group(0) @binding(3) var<storage, read_write> localPrefix: array<vec2<u32>>;
@group(0) @binding(4) var<storage, read_write> groupSums: array<vec2<u32>>;

var<workgroup> subgroupTotals: array<vec2<u32>, 64>;
var<workgroup> subgroupOffsets: array<vec2<u32>, 64>;

@compute @workgroup_size(256, 1, 1)
fn refineScanLocalSubgroupMain(
  @builtin(global_invocation_id) globalId: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32,
  @builtin(workgroup_id) workgroupId: vec3<u32>,
  @builtin(subgroup_invocation_id) subgroupLane: u32,
  @builtin(subgroup_id) subgroupId: u32,
  @builtin(num_subgroups) subgroupCount: u32
) {
  let score = scores[globalId.x];
  let cutoff = selectionMeta[0];
  let higher = select(0u, 1u, score > cutoff && score != 0u);
  let equal = select(0u, 1u, score == cutoff && cutoff != 0u);

  let prefix = vec2<u32>(
    subgroupExclusiveAdd(higher),
    subgroupExclusiveAdd(equal)
  );
  let total = vec2<u32>(
    subgroupAdd(higher),
    subgroupAdd(equal)
  );

  if (subgroupLane == 0u) {
    subgroupTotals[subgroupId] = total;
  }
  workgroupBarrier();

  if (localIndex == 0u) {
    var running = vec2<u32>(0u);
    for (var i = 0u; i < subgroupCount; i = i + 1u) {
      subgroupOffsets[i] = running;
      running = running + subgroupTotals[i];
    }
    groupSums[workgroupId.x] = running;
  }
  workgroupBarrier();

  localPrefix[globalId.x] = subgroupOffsets[subgroupId] + prefix;
}
