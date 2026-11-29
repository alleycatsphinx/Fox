struct VoxelBenchmarkConfig {
  resolution: vec2<u32>,
  _pad: vec2<u32>,
};

@group(0) @binding(17) var<uniform> voxelBenchmarkConfig: VoxelBenchmarkConfig;

@compute @workgroup_size(8, 8, 1)
fn voxelTraversalBenchmarkMain(
  @builtin(global_invocation_id) id: vec3<u32>,
  @builtin(local_invocation_index) localIndex: u32
) {
  if (localIndex == 0u) {
    atomicStore(&voxelWorkRays, 0u);
    atomicStore(&voxelWorkSteps, 0u);
    atomicStore(&voxelWorkHits, 0u);
    atomicStore(&voxelWorkMacroSkips, 0u);
  }
  workgroupBarrier();

  let inBounds =
    id.x < voxelBenchmarkConfig.resolution.x &&
    id.y < voxelBenchmarkConfig.resolution.y;

  if (inBounds) {
    let size = vec2<f32>(voxelBenchmarkConfig.resolution);
    let pixel = vec2<f32>(id.xy) + vec2<f32>(0.5);
    var uv = pixel / size * 2.0 - 1.0;
    uv.y = -uv.y;

    let direction = cameraRay(uv);
    let hit = traceVoxel(activeCameraPosition(), direction);

    atomicAdd(&voxelWorkRays, 1u);
    atomicAdd(&voxelWorkSteps, hit.steps);
    atomicAdd(&voxelWorkHits, hit.hit);
    atomicAdd(&voxelWorkMacroSkips, hit._pad);
  }

  workgroupBarrier();
  if (localIndex == 0u) {
    atomicAdd(
      &voxelTraversalStats[0],
      atomicLoad(&voxelWorkRays)
    );
    atomicAdd(
      &voxelTraversalStats[1],
      atomicLoad(&voxelWorkSteps)
    );
    atomicAdd(
      &voxelTraversalStats[2],
      atomicLoad(&voxelWorkHits)
    );
    atomicAdd(
      &voxelTraversalStats[3],
      atomicLoad(&voxelWorkMacroSkips)
    );
  }
}



// Independent out-of-sample validation probes, distinct from the eight
// quarter-page points used to decide which pages should be subdivided.
@group(0) @binding(16) var<storage, read_write>
  voxelErrorStats: array<atomic<u32>>;

@compute @workgroup_size(64, 1, 1)
fn voxelReconstructionErrorMain(
  @builtin(global_invocation_id) id: vec3<u32>
) {
  let index = id.x;
  let n = voxelConfig.shape.x;
  if (index >= n * n * n) { return; }
  let entry = atomicLoad(&voxelPages[index]);
  if (entry == 0u || entry == VOXEL_PAGE_OVERFLOW) { return; }

  let coord = vec3<i32>(
    i32(index % n),
    i32((index / n) % n),
    i32(index / (n * n))
  );
  let size = voxelConfig.originPageSize.w;
  let minCorner = voxelConfig.originPageSize.xyz + vec3<f32>(coord) * size;
  let spacing = size / f32(voxelConfig.shape.y - 1u);
  var sum = 0u;
  var maximum = 0u;
  var nearSum = 0u;
  var nearCount = 0u;

  for (var probe = 0u; probe < 4u; probe = probe + 1u) {
    let fraction = vec3<f32>(
      select(0.17, 0.83, (probe & 1u) != 0u),
      select(0.39, 0.69, (probe & 2u) != 0u),
      select(0.61, 0.31, (probe & 1u) != 0u)
    );
    let p = minCorner + fraction * size;
    let analytic = mapScene(p).distance;
    let encoded = voxelSampleWorld(p);
    let normalized = clamp(abs(analytic - encoded) / spacing, 0.0, 16.0);
    let quantized = u32(normalized * 4096.0);
    sum = sum + quantized;
    maximum = max(maximum, quantized);
    if (abs(analytic) <= spacing * 2.0) {
      nearSum = nearSum + quantized;
      nearCount = nearCount + 1u;
    }
  }

  atomicAdd(&voxelErrorStats[0], sum);
  atomicAdd(&voxelErrorStats[1], 4u);
  atomicMax(&voxelErrorStats[2], maximum);
  atomicAdd(&voxelErrorStats[3], nearSum);
  atomicAdd(&voxelErrorStats[4], nearCount);
}
