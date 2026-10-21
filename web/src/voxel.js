export const VOXEL_GRID_SIZE = 16;
export const VOXEL_BRICK_SIZE = 8;
export const VOXEL_PAGE_COUNT = VOXEL_GRID_SIZE ** 3;
export const VOXEL_SAMPLES_PER_BRICK = VOXEL_BRICK_SIZE ** 3;
export const VOXEL_MAX_BRICKS = VOXEL_PAGE_COUNT;

const VOXEL_CONFIG_BYTES = 64;
const VOXEL_SCULPT_BYTES = 32;
const VOXEL_CHILD_COUNT = VOXEL_PAGE_COUNT * 8;
const VOXEL_MAX_REFINED_CHILDREN = VOXEL_CHILD_COUNT;
const VOXEL_MAX_REFINEMENT_DEPTH = 5;
const VOXEL_DEEP_LEVEL_COUNT = VOXEL_MAX_REFINEMENT_DEPTH - 1;
const VOXEL_DEEP_LEVEL_CAPACITY = 8192;
const VOXEL_DEEP_SLOT_COUNT =
  VOXEL_DEEP_LEVEL_COUNT * VOXEL_DEEP_LEVEL_CAPACITY;
// L2 must consider descendants of every possible L1 slot. The selected
// deep-brick pool remains budgeted separately by VOXEL_DEEP_LEVEL_CAPACITY.
const VOXEL_GRANDCHILD_CANDIDATE_COUNT =
  VOXEL_MAX_REFINED_CHILDREN * 8;
const VOXEL_MAX_REFINED_GRANDCHILDREN = VOXEL_DEEP_LEVEL_CAPACITY;
const REFINED_LOOKUP_BYTES = VOXEL_CHILD_COUNT * 4;
const REFINED_NODE_COUNT =
  VOXEL_PAGE_COUNT + VOXEL_MAX_REFINED_CHILDREN + VOXEL_DEEP_SLOT_COUNT;
const REFINED_NODE_BYTES = REFINED_NODE_COUNT * 8;
const BRICK_DISTANCE_BYTES =
  VOXEL_MAX_BRICKS * VOXEL_SAMPLES_PER_BRICK * 4;
const REFINED_WORKLIST_BYTES = VOXEL_MAX_REFINED_CHILDREN * 4;
const REFINED_BYTES =
  VOXEL_MAX_REFINED_CHILDREN * VOXEL_SAMPLES_PER_BRICK * 4;
const GRANDCHILD_BYTES =
  VOXEL_DEEP_SLOT_COUNT * VOXEL_SAMPLES_PER_BRICK * 4;
const DEEP_DESCRIPTOR_BYTES = VOXEL_DEEP_SLOT_COUNT * 16;
const DEEP_BUILD_CONFIG_BYTES = 16;
const GRANDCHILD_LOOKUP_BYTES = VOXEL_GRANDCHILD_CANDIDATE_COUNT * 4;
const GRANDCHILD_WORKLIST_BYTES = VOXEL_DEEP_LEVEL_CAPACITY * 4;
const REFINE_SCORE_BYTES = VOXEL_CHILD_COUNT * 4;
const GRANDCHILD_SCORE_BYTES = VOXEL_GRANDCHILD_CANDIDATE_COUNT * 4;
const REFINE_HISTOGRAM_BINS = 256;
const REFINE_HISTOGRAM_BYTES = REFINE_HISTOGRAM_BINS * 4;
const REFINE_SELECTION_META_BYTES = 16;
const REFINE_SCAN_WORKGROUP_SIZE = 256;
const REFINE_SCAN_GROUP_COUNT =
  Math.ceil(VOXEL_CHILD_COUNT / REFINE_SCAN_WORKGROUP_SIZE);
const GRANDCHILD_SCAN_GROUP_COUNT =
  Math.ceil(VOXEL_GRANDCHILD_CANDIDATE_COUNT / REFINE_SCAN_WORKGROUP_SIZE);
const REFINE_PREFIX_BYTES = VOXEL_CHILD_COUNT * 8;
const GRANDCHILD_PREFIX_BYTES = VOXEL_GRANDCHILD_CANDIDATE_COUNT * 8;
const REFINE_GROUP_SCAN_BYTES =
  Math.max(REFINE_SCAN_GROUP_COUNT, GRANDCHILD_SCAN_GROUP_COUNT) * 8;
const REFINE_SELECTION_CONFIG_BYTES = 16;
const REFINE_INDIRECT_ARGS_BYTES = 24;
const PAGE_TABLE_BYTES = VOXEL_PAGE_COUNT * 4;
const BRICK_COUNTER_BYTES = 16;
const STATS_REFINED_LOOKUP_OFFSET = BRICK_COUNTER_BYTES;
const STATS_REFINED_NODE_OFFSET =
  STATS_REFINED_LOOKUP_OFFSET + REFINED_LOOKUP_BYTES;
const STATS_REFINED_WORKLIST_OFFSET =
  STATS_REFINED_NODE_OFFSET + REFINED_NODE_BYTES;
const STATS_REFINE_META_OFFSET =
  STATS_REFINED_WORKLIST_OFFSET + REFINED_WORKLIST_BYTES;
const STATS_GRANDCHILD_LOOKUP_OFFSET =
  STATS_REFINE_META_OFFSET + REFINE_SELECTION_META_BYTES;
const STATS_GRANDCHILD_WORKLIST_OFFSET =
  STATS_GRANDCHILD_LOOKUP_OFFSET + GRANDCHILD_LOOKUP_BYTES;
const STATS_GRANDCHILD_META_OFFSET =
  STATS_GRANDCHILD_WORKLIST_OFFSET + GRANDCHILD_WORKLIST_BYTES;
const STATS_PAGE_TABLE_OFFSET =
  STATS_GRANDCHILD_META_OFFSET + REFINE_SELECTION_META_BYTES;
const STATS_XYZ_PAGE_OFFSET = STATS_PAGE_TABLE_OFFSET + PAGE_TABLE_BYTES;
const STATS_XYZ_DISPATCH_OFFSET = STATS_XYZ_PAGE_OFFSET + PAGE_TABLE_BYTES;
const STATS_READBACK_BYTES = STATS_XYZ_DISPATCH_OFFSET + 16;
const VOXEL_MACRO_DIM = 4;
const VOXEL_MACRO_COUNT = VOXEL_MACRO_DIM ** 3;
const VOXEL_MACRO_BYTES = VOXEL_MACRO_COUNT * 4;
const VOXEL_DIRECTIONAL_BYTES = VOXEL_MACRO_COUNT * 4;
const TRAVERSAL_STATS_BYTES = 16;
const TRAVERSAL_STATS_INTERVAL_MS = 250;
const TRAVERSAL_TIMING_INTERVAL_MS = 250;
const TRAVERSAL_TIMING_BYTES = 16;
const BENCHMARK_WIDTH = 1024;
const BENCHMARK_HEIGHT = 576;
const BENCHMARK_REPEATS = 4;
const BENCHMARK_SAMPLES = 7;
const BENCHMARK_CONFIG_BYTES = 16;
const BENCHMARK_QUERY_COUNT = BENCHMARK_REPEATS * 2;
const BENCHMARK_TIMING_BYTES = BENCHMARK_QUERY_COUNT * 8;

export async function createVoxelSystem(
  device,
  fieldModule,
  configBuffer,
  navigationStateBuffer,
  fieldWGSL,
  selector = {}
) {
  const deepRefinementSupported =
    selector.deepRefinementSupported ?? true;
  const splatVoxelSourceBuffer = selector.splatVoxelSourceBuffer;
  if (!splatVoxelSourceBuffer) {
    throw new Error("Voxel system requires unified source-grid buffer");
  }
  const sourceDimension = selector.sourceDimension || selector.xyzDimension || 256;
  const sourceCellCount = sourceDimension ** 3;
  // XYZ captures have independent source-page ownership. Create an empty
  // read-only-compatible fallback if XYZ initialization was unavailable.
  const xyzDimension = selector.xyzDimension || 128;
  const xyzCellCount = xyzDimension ** 3;
  const independentXYZBuffer = selector.xyzSurfaceBuffer || device.createBuffer({
    label: "Voxel / Empty Independent XYZ Pages",
    size: (xyzCellCount + 1 + 4096) * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
  });
  const voxelConfigBuffer = device.createBuffer({
    label: "Voxel / Config",
    size: VOXEL_CONFIG_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  const sculptConfigBuffer = device.createBuffer({
    label: "Voxel / Sculpt Configuration",
    size: VOXEL_SCULPT_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const sculptData = new ArrayBuffer(VOXEL_SCULPT_BYTES);
  device.queue.writeBuffer(sculptConfigBuffer, 0, sculptData);

  const pageTableBuffer = device.createBuffer({
    label: "Voxel / Virtual Pages",
    size: PAGE_TABLE_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });

  const brickCounterBuffer = device.createBuffer({
    label: "Voxel / Brick Counter",
    size: BRICK_COUNTER_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });

  const brickDistanceBuffer = device.createBuffer({
    label: "Voxel / Distance Bricks",
    size: BRICK_DISTANCE_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
  });

  const macroOccupancyBuffer = device.createBuffer({
    label: "Voxel / Macro Occupancy 4^3",
    size: VOXEL_MACRO_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });

  const refinedChildBuffer = device.createBuffer({
    label: "Voxel / Refined Child Lookup",
    size: REFINED_LOOKUP_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const refinedNodeBuffer = device.createBuffer({
    label: "Voxel / Recursive Refinement Nodes",
    size: REFINED_NODE_BYTES,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_DST |
      GPUBufferUsage.COPY_SRC,
  });
  const refinedWorklistBuffer = device.createBuffer({
    label: "Voxel / Refined Child Worklist",
    size: REFINED_WORKLIST_BYTES,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_DST |
      GPUBufferUsage.COPY_SRC,
  });
  const refinedCounterBuffer = device.createBuffer({
    label: "Voxel / Refinement Candidate Counter", size: 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const refineScoreBuffer = device.createBuffer({
    label: "Voxel / Refinement Priority Scores",
    size: REFINE_SCORE_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const refineHistogramBuffer = device.createBuffer({
    label: "Voxel / Refinement Score Histogram",
    size: REFINE_HISTOGRAM_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const refineSelectionMetaBuffer = device.createBuffer({
    label: "Voxel / Refinement Selection Meta",
    size: REFINE_SELECTION_META_BYTES,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_DST |
      GPUBufferUsage.COPY_SRC,
  });
  const refineLocalPrefixBuffer = device.createBuffer({
    label: "Voxel / Refinement Local Prefix",
    size: REFINE_PREFIX_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });
  const refineGroupSumsBuffer = device.createBuffer({
    label: "Voxel / Refinement Group Sums",
    size: REFINE_GROUP_SCAN_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });
  const refineGroupPrefixBuffer = device.createBuffer({
    label: "Voxel / Refinement Group Prefix",
    size: REFINE_GROUP_SCAN_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });
  const refineSelectionConfigBuffer = device.createBuffer({
    label: "Voxel / Refinement Selection Config",
    size: REFINE_SELECTION_CONFIG_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const refineDispatchArgsBuffer = device.createBuffer({
    label: "Voxel / Refinement Indirect Args",
    size: REFINE_INDIRECT_ARGS_BYTES,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.INDIRECT |
      GPUBufferUsage.COPY_DST,
  });
  const refinedDistanceBuffer = device.createBuffer({
    label: "Voxel / Adaptive Brick Pool L1", size: REFINED_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
  });
  const grandchildDistanceBuffer = device.createBuffer({
    label: "Voxel / Adaptive Deep Brick Pool L2-L5",
    size: GRANDCHILD_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
  });
  const deepDescriptorBuffer = device.createBuffer({
    label: "Voxel / Adaptive Deep Brick Descriptors",
    size: DEEP_DESCRIPTOR_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const deepBuildConfigBuffers = Array.from(
    { length: VOXEL_DEEP_LEVEL_COUNT },
    (_, levelIndex) => {
      const buffer = device.createBuffer({
        label: `Voxel / Deep Build Config L${levelIndex + 2}`,
        size: DEEP_BUILD_CONFIG_BYTES,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      const depth = levelIndex + 2;
      const sourceBase = levelIndex === 0
        ? 0
        : (levelIndex - 1) * VOXEL_DEEP_LEVEL_CAPACITY;
      const targetBase = levelIndex * VOXEL_DEEP_LEVEL_CAPACITY;
      device.queue.writeBuffer(
        buffer, 0,
        new Uint32Array([depth, sourceBase, targetBase, 0])
      );
      return buffer;
    }
  );

  const grandchildLookupBuffer = device.createBuffer({
    label: "Voxel / Grandchild Lookup",
    size: GRANDCHILD_LOOKUP_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const grandchildWorklistBuffer = device.createBuffer({
    label: "Voxel / Grandchild Worklist",
    size: GRANDCHILD_WORKLIST_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const grandchildCounterBuffer = device.createBuffer({
    label: "Voxel / Grandchild Candidate Counter", size: 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const grandchildScoreBuffer = device.createBuffer({
    label: "Voxel / Grandchild Priority Scores",
    size: GRANDCHILD_SCORE_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const grandchildHistogramBuffer = device.createBuffer({
    label: "Voxel / Grandchild Score Histogram",
    size: REFINE_HISTOGRAM_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const grandchildSelectionMetaBuffer = device.createBuffer({
    label: "Voxel / Grandchild Selection Meta",
    size: REFINE_SELECTION_META_BYTES,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_DST |
      GPUBufferUsage.COPY_SRC,
  });
  const grandchildLocalPrefixBuffer = device.createBuffer({
    label: "Voxel / Grandchild Local Prefix",
    size: GRANDCHILD_PREFIX_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });
  const grandchildGroupSumsBuffer = device.createBuffer({
    label: "Voxel / Grandchild Group Sums",
    size: REFINE_GROUP_SCAN_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });
  const grandchildGroupPrefixBuffer = device.createBuffer({
    label: "Voxel / Grandchild Group Prefix",
    size: REFINE_GROUP_SCAN_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });
  const grandchildSelectionConfigBuffer = device.createBuffer({
    label: "Voxel / Grandchild Selection Config",
    size: REFINE_SELECTION_CONFIG_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  const grandchildDispatchArgsBuffer = device.createBuffer({
    label: "Voxel / Grandchild Indirect Args",
    size: REFINE_INDIRECT_ARGS_BYTES,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.INDIRECT |
      GPUBufferUsage.COPY_DST,
  });

  const directionalSkipBuffer = device.createBuffer({
    label: "Voxel / Six-Direction Macro Skips",
    size: VOXEL_DIRECTIONAL_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });

  const traversalStatsBuffer = device.createBuffer({
    label: "Voxel / Traversal Stats",
    size: TRAVERSAL_STATS_BYTES,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_SRC |
      GPUBufferUsage.COPY_DST,
  });

  const traversalStatsReadbackBuffer = device.createBuffer({
    label: "Voxel / Traversal Stats Readback",
    size: TRAVERSAL_STATS_BYTES,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });

  const timestampQuerySupported =
    device.features.has("timestamp-query");
  const traversalTimingQuerySet = timestampQuerySupported
    ? device.createQuerySet({
        label: "Voxel / Traversal Timing",
        type: "timestamp",
        count: 2,
      })
    : null;
  const traversalTimingResolveBuffer = timestampQuerySupported
    ? device.createBuffer({
        label: "Voxel / Traversal Timing Resolve",
        size: TRAVERSAL_TIMING_BYTES,
        usage:
          GPUBufferUsage.QUERY_RESOLVE |
          GPUBufferUsage.COPY_SRC,
      })
    : null;
  const traversalTimingReadbackBuffer = timestampQuerySupported
    ? device.createBuffer({
        label: "Voxel / Traversal Timing Readback",
        size: TRAVERSAL_TIMING_BYTES,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      })
    : null;

  const statsReadbackBuffer = device.createBuffer({
    label: "Voxel / Stats + Recursive Refinement Audit Readback",
    size: STATS_READBACK_BYTES,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });

  const benchmarkConfig = new Uint32Array(4);
  let benchmarkConfigBuffer = null;
  let benchmarkStatsReadbackBuffer = null;
  let benchmarkTimingQuerySet = null;
  let benchmarkTimingResolveBuffer = null;
  let benchmarkTimingReadbackBuffer = null;

  // WebGPU forbids inserting a bind-group layout obtained from an
  // auto-layout pipeline into a new pipeline layout. Both materializers
  // intentionally use one explicit resource contract so their bindings
  // remain compatible, even if WGSL optimization removes unused branches.
  const materializeBindGroupLayout = device.createBindGroupLayout({
    label: "Voxel / Shared Materialization Resource Layout",
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } },
      { binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } },
      { binding: 7, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 8, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 9, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 33, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 56, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } },
    ],
  });
  const materializePipelineLayout = device.createPipelineLayout({
    label: "Voxel / Shared Materialization Pipeline Layout",
    bindGroupLayouts: [materializeBindGroupLayout],
  });
  const sourceGridFieldPipeline = device.createComputePipeline({
    label: "Source Grid / Rasterize Analytic Field",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "sourceGridFieldMain" },
  });
  const voxelizePipeline = device.createComputePipeline({
    label: "Voxel / Materialize",
    layout: materializePipelineLayout,
    compute: { module: fieldModule, entryPoint: "voxelizeMain" },
  });
  const xyzVoxelizePipeline = device.createComputePipeline({
    label: "Voxel / Materialize Independent XYZ",
    layout: materializePipelineLayout,
    compute: { module: fieldModule, entryPoint: "xyzVoxelizeMain" },
  });
  const sculptWritePipeline = device.createComputePipeline({
    label: "Voxel / Sculpt Write",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "voxelSculptWriteMain" },
  });
  const sculptRefinedPipeline = device.createComputePipeline({
    label: "Voxel / Sculpt Adaptive L1",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "voxelSculptRefinedMain" },
  });
  const sculptDeepPipeline = device.createComputePipeline({
    label: "Voxel / Sculpt Adaptive L2-L5",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "voxelSculptDeepMain" },
  });

  const hierarchyPipeline = device.createComputePipeline({
    label: "Voxel / Build Macro Occupancy",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "voxelHierarchyMain" },
  });

  const directionalPipeline = device.createComputePipeline({
    label: "Voxel / Build Six-Direction Skips",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "voxelDirectionalMain" },
  });

  const refineClassifyPipeline = device.createComputePipeline({
    label: "Voxel / Classify Error", layout: "auto",
    compute: { module: fieldModule, entryPoint: "voxelClassifyRefinementMain" },
  });
  const refineBuildPipeline = device.createComputePipeline({
    label: "Voxel / Adaptive Children", layout: "auto",
    compute: { module: fieldModule, entryPoint: "voxelBuildRefinementMain" },
  });
  const refineTreePipeline = device.createComputePipeline({
    label: "Voxel / Adaptive Parent Tree", layout: "auto",
    compute: {
      module: fieldModule,
      entryPoint: "voxelBuildRefinementTreeMain",
    },
  });

  const grandchildClassifyPipeline = device.createComputePipeline({
    label: "Voxel / Classify Grandchild Error", layout: "auto",
    compute: { module: fieldModule, entryPoint: "voxelClassifyGrandchildMain" },
  });
  const grandchildBuildPipeline = device.createComputePipeline({
    label: "Voxel / Adaptive Grandchildren", layout: "auto",
    compute: { module: fieldModule, entryPoint: "voxelBuildGrandchildMain" },
  });
  const grandchildTreePipeline = device.createComputePipeline({
    label: "Voxel / Adaptive Grandchild Tree", layout: "auto",
    compute: { module: fieldModule, entryPoint: "voxelBuildGrandchildTreeMain" },
  });
  const deepClassifyPipeline = deepRefinementSupported
    ? device.createComputePipeline({
        label: "Voxel / Classify Deep Frontier", layout: "auto",
        compute: { module: fieldModule, entryPoint: "voxelClassifyDeepMain" },
      })
    : null;
  const deepBuildPipeline = deepRefinementSupported
    ? device.createComputePipeline({
        label: "Voxel / Materialize Deep Frontier", layout: "auto",
        compute: { module: fieldModule, entryPoint: "voxelBuildDeepMain" },
      })
    : null;
  const deepTreePipeline = deepRefinementSupported
    ? device.createComputePipeline({
        label: "Voxel / Build Deep Frontier Tree", layout: "auto",
        compute: { module: fieldModule, entryPoint: "voxelBuildDeepTreeMain" },
      })
    : null;

  const refineCutoffPipeline = device.createComputePipeline({
    label: "Voxel / Select Cutoff",
    layout: "auto",
    compute: {
      module: selector.refineSelectModule,
      entryPoint: "refineCutoffMain",
    },
  });
  const refineScanLocalPortablePipeline = device.createComputePipeline({
    label: "Voxel / Prefix Threads (portable)",
    layout: "auto",
    compute: {
      module: selector.refineSelectModule,
      entryPoint: "refineScanLocalMain",
    },
  });
  const refineScanGroupsPipeline = device.createComputePipeline({
    label: "Voxel / Prefix Groups",
    layout: "auto",
    compute: {
      module: selector.refineSelectModule,
      entryPoint: "refineScanGroupsMain",
    },
  });
  const refineAllocatePipeline = device.createComputePipeline({
    label: "Voxel / Prefix Combine + Allocate",
    layout: "auto",
    compute: {
      module: selector.refineSelectModule,
      entryPoint: "refineAllocateMain",
    },
  });
  const refineDispatchArgsPipeline = device.createComputePipeline({
    label: "Voxel / Compact Frontier Indirect Args",
    layout: "auto",
    compute: {
      module: selector.refineSelectModule,
      entryPoint: "refineDispatchArgsMain",
    },
  });


  let refineScanLocalSubgroupPipeline = null;
  if (selector.subgroupFastPath && selector.refineSelectSubgroupModule) {
    try {
      const descriptor = {
        label: "Voxel / Prefix Threads (subgroups)",
        layout: "auto",
        compute: {
          module: selector.refineSelectSubgroupModule,
          entryPoint: "refineScanLocalSubgroupMain",
        },
      };
      refineScanLocalSubgroupPipeline =
        device.createComputePipelineAsync
          ? await device.createComputePipelineAsync(descriptor)
          : device.createComputePipeline(descriptor);
    } catch (error) {
      console.warn(
        "Voxel subgroup refinement scan disabled; using portable scan",
        error
      );
    }
  }
  const refinementSelectionBackend =
    refineScanLocalSubgroupPipeline ? "subgroup" : "portable";

  const renderPipeline = device.createComputePipeline({
    label: "Voxel / Trace",
    layout: "auto",
    compute: { module: fieldModule, entryPoint: "voxelFieldMain" },
  });

  let benchmarkPipeline = null;
  let benchmarkBindGroup = null;
  let errorPipeline = null;
  let errorBindGroup = null;
  let errorStatsBuffer = null;
  let errorReadbackBuffer = null;
  let benchmarkResidencyReadback = null;

  const sourceGridFieldBindGroup = device.createBindGroup({
    label: "Source Grid / Analytic Field Bind Group",
    layout: sourceGridFieldPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: configBuffer } },
      { binding: 33, resource: { buffer: splatVoxelSourceBuffer } },
    ],
  });

  const materializeEntries = [
    { binding: 0, resource: { buffer: configBuffer } },
    { binding: 6, resource: { buffer: voxelConfigBuffer } },
    { binding: 7, resource: { buffer: pageTableBuffer } },
    { binding: 8, resource: { buffer: brickCounterBuffer } },
    { binding: 9, resource: { buffer: brickDistanceBuffer } },
    { binding: 33, resource: { buffer: splatVoxelSourceBuffer } },
    { binding: 56, resource: { buffer: independentXYZBuffer } },
  ];
  const voxelizeBindGroup = device.createBindGroup({
    label: "Voxel / Materialize Bind Group",
    layout: materializeBindGroupLayout,
    entries: materializeEntries,
  });
  const xyzVoxelizeBindGroup = device.createBindGroup({
    label: "Voxel / Independent XYZ Materialize Bind Group",
    layout: materializeBindGroupLayout,
    entries: materializeEntries,
  });

  const sculptWriteBindGroup = device.createBindGroup({
    label: "Voxel / Sculpt Write Bind Group",
    layout: sculptWritePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 6, resource: { buffer: voxelConfigBuffer } },
      { binding: 7, resource: { buffer: pageTableBuffer } },
      { binding: 8, resource: { buffer: brickCounterBuffer } },
      { binding: 9, resource: { buffer: brickDistanceBuffer } },
      { binding: 55, resource: { buffer: sculptConfigBuffer } },
    ],
  });
  const sculptRefinedBindGroup = device.createBindGroup({
    label: "Voxel / Sculpt Adaptive L1 Bind Group",
    layout: sculptRefinedPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 6, resource: { buffer: voxelConfigBuffer } },
      { binding: 15, resource: { buffer: refinedDistanceBuffer } },
      { binding: 21, resource: { buffer: refinedWorklistBuffer } },
      { binding: 55, resource: { buffer: sculptConfigBuffer } },
    ],
  });
  const sculptDeepBindGroup = device.createBindGroup({
    label: "Voxel / Sculpt Adaptive L2-L5 Bind Group",
    layout: sculptDeepPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 6, resource: { buffer: voxelConfigBuffer } },
      { binding: 25, resource: { buffer: grandchildDistanceBuffer } },
      { binding: 31, resource: { buffer: deepDescriptorBuffer } },
      { binding: 55, resource: { buffer: sculptConfigBuffer } },
    ],
  });

  const hierarchyBindGroup = device.createBindGroup({
    label: "Voxel / Macro Occupancy Bind Group",
    layout: hierarchyPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 6, resource: { buffer: voxelConfigBuffer } },
      { binding: 7, resource: { buffer: pageTableBuffer } },
      { binding: 11, resource: { buffer: macroOccupancyBuffer } },
    ],
  });

  const refineClassifyBindGroup = device.createBindGroup({
    label: "Voxel / Refine Classification", 
    layout: refineClassifyPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 5, resource: { buffer: navigationStateBuffer } },
      { binding: 6, resource: { buffer: voxelConfigBuffer } },
      { binding: 7, resource: { buffer: pageTableBuffer } },
      { binding: 9, resource: { buffer: brickDistanceBuffer } },
      { binding: 14, resource: { buffer: refinedCounterBuffer } },
      { binding: 18, resource: { buffer: refineScoreBuffer } },
      { binding: 19, resource: { buffer: refineHistogramBuffer } },
      { binding: 33, resource: { buffer: splatVoxelSourceBuffer } },
      { binding: 56, resource: { buffer: independentXYZBuffer } },
    ],
  });
  const refineCutoffBindGroup = device.createBindGroup({
    label: "Voxel / Select Cutoff Bind Group",
    layout: refineCutoffPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 1, resource: { buffer: refineHistogramBuffer } },
      { binding: 2, resource: { buffer: refineSelectionMetaBuffer } },
      { binding: 7, resource: { buffer: refineSelectionConfigBuffer } },
    ],
  });
  const refineScanLocalPortableBindGroup = device.createBindGroup({
    label: "Voxel / Prefix Threads Portable Bind Group",
    layout: refineScanLocalPortablePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: refineScoreBuffer } },
      { binding: 2, resource: { buffer: refineSelectionMetaBuffer } },
      { binding: 3, resource: { buffer: refineLocalPrefixBuffer } },
      { binding: 4, resource: { buffer: refineGroupSumsBuffer } },
      { binding: 7, resource: { buffer: refineSelectionConfigBuffer } },
    ],
  });
  const refineScanLocalSubgroupBindGroup =
    refineScanLocalSubgroupPipeline
      ? device.createBindGroup({
          label: "Voxel / Prefix Threads Subgroup Bind Group",
          layout: refineScanLocalSubgroupPipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: refineScoreBuffer } },
            { binding: 2, resource: { buffer: refineSelectionMetaBuffer } },
            { binding: 3, resource: { buffer: refineLocalPrefixBuffer } },
            { binding: 4, resource: { buffer: refineGroupSumsBuffer } },
          ],
        })
      : null;
  const refineScanGroupsBindGroup = device.createBindGroup({
    label: "Voxel / Prefix Groups Bind Group",
    layout: refineScanGroupsPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 4, resource: { buffer: refineGroupSumsBuffer } },
      { binding: 5, resource: { buffer: refineGroupPrefixBuffer } },
      { binding: 7, resource: { buffer: refineSelectionConfigBuffer } },
    ],
  });
  const refineAllocateBindGroup = device.createBindGroup({
    label: "Voxel / Prefix Combine Allocate Bind Group",
    layout: refineAllocatePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: refineScoreBuffer } },
      { binding: 2, resource: { buffer: refineSelectionMetaBuffer } },
      { binding: 3, resource: { buffer: refineLocalPrefixBuffer } },
      { binding: 5, resource: { buffer: refineGroupPrefixBuffer } },
      { binding: 6, resource: { buffer: refinedChildBuffer } },
      { binding: 7, resource: { buffer: refineSelectionConfigBuffer } },
      { binding: 8, resource: { buffer: refinedWorklistBuffer } },
    ],
  });

  const refineBuildBindGroup = device.createBindGroup({
    label: "Voxel / Fine Child Materialization",
    layout: refineBuildPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 6, resource: { buffer: voxelConfigBuffer } },
      { binding: 13, resource: { buffer: refinedChildBuffer } },
      { binding: 15, resource: { buffer: refinedDistanceBuffer } },
      { binding: 21, resource: { buffer: refinedWorklistBuffer } },
      { binding: 33, resource: { buffer: splatVoxelSourceBuffer } },
      { binding: 56, resource: { buffer: independentXYZBuffer } },
    ],
  });

  const refineDispatchArgsBindGroup = device.createBindGroup({
    label: "Voxel / Refinement Indirect Frontier",
    layout: refineDispatchArgsPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 2, resource: { buffer: refineSelectionMetaBuffer } },
      { binding: 7, resource: { buffer: refineSelectionConfigBuffer } },
      { binding: 9, resource: { buffer: refineDispatchArgsBuffer } },
    ],
  });
  const refineTreeBindGroup = device.createBindGroup({
    label: "Voxel / Adaptive Parent Tree",
    layout: refineTreePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 6, resource: { buffer: voxelConfigBuffer } },
      { binding: 13, resource: { buffer: refinedChildBuffer } },
      { binding: 20, resource: { buffer: refinedNodeBuffer } },
    ],
  });

  const grandchildClassifyBindGroup = device.createBindGroup({
    label: "Voxel / Grandchild Classification",
    layout: grandchildClassifyPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 5, resource: { buffer: navigationStateBuffer } },
      { binding: 6, resource: { buffer: voxelConfigBuffer } },
      { binding: 15, resource: { buffer: refinedDistanceBuffer } },
      { binding: 21, resource: { buffer: refinedWorklistBuffer } },
      { binding: 24, resource: { buffer: grandchildCounterBuffer } },
      { binding: 26, resource: { buffer: grandchildScoreBuffer } },
      { binding: 27, resource: { buffer: grandchildHistogramBuffer } },
      { binding: 33, resource: { buffer: splatVoxelSourceBuffer } },
      { binding: 56, resource: { buffer: independentXYZBuffer } },
    ],
  });
  const grandchildCutoffBindGroup = device.createBindGroup({
    label: "Voxel / Grandchild Select Cutoff",
    layout: refineCutoffPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 1, resource: { buffer: grandchildHistogramBuffer } },
      { binding: 2, resource: { buffer: grandchildSelectionMetaBuffer } },
      { binding: 7, resource: { buffer: grandchildSelectionConfigBuffer } },
    ],
  });
  const grandchildScanLocalPortableBindGroup = device.createBindGroup({
    label: "Voxel / Grandchild Prefix Threads Portable",
    layout: refineScanLocalPortablePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: grandchildScoreBuffer } },
      { binding: 2, resource: { buffer: grandchildSelectionMetaBuffer } },
      { binding: 3, resource: { buffer: grandchildLocalPrefixBuffer } },
      { binding: 4, resource: { buffer: grandchildGroupSumsBuffer } },
      { binding: 7, resource: { buffer: grandchildSelectionConfigBuffer } },
    ],
  });
  const grandchildScanLocalSubgroupBindGroup =
    refineScanLocalSubgroupPipeline
      ? device.createBindGroup({
          label: "Voxel / Grandchild Prefix Threads Subgroup",
          layout: refineScanLocalSubgroupPipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: grandchildScoreBuffer } },
            { binding: 2, resource: { buffer: grandchildSelectionMetaBuffer } },
            { binding: 3, resource: { buffer: grandchildLocalPrefixBuffer } },
            { binding: 4, resource: { buffer: grandchildGroupSumsBuffer } },
          ],
        })
      : null;
  const grandchildScanGroupsBindGroup = device.createBindGroup({
    label: "Voxel / Grandchild Prefix Groups",
    layout: refineScanGroupsPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 4, resource: { buffer: grandchildGroupSumsBuffer } },
      { binding: 5, resource: { buffer: grandchildGroupPrefixBuffer } },
      { binding: 7, resource: { buffer: grandchildSelectionConfigBuffer } },
    ],
  });
  const grandchildAllocateBindGroup = device.createBindGroup({
    label: "Voxel / Grandchild Prefix Combine Allocate",
    layout: refineAllocatePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: grandchildScoreBuffer } },
      { binding: 2, resource: { buffer: grandchildSelectionMetaBuffer } },
      { binding: 3, resource: { buffer: grandchildLocalPrefixBuffer } },
      { binding: 5, resource: { buffer: grandchildGroupPrefixBuffer } },
      { binding: 6, resource: { buffer: grandchildLookupBuffer } },
      { binding: 7, resource: { buffer: grandchildSelectionConfigBuffer } },
      { binding: 8, resource: { buffer: grandchildWorklistBuffer } },
    ],
  });

  const grandchildDispatchArgsBindGroup = device.createBindGroup({
    label: "Voxel / Grandchild Indirect Frontier",
    layout: refineDispatchArgsPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 2, resource: { buffer: grandchildSelectionMetaBuffer } },
      { binding: 7, resource: { buffer: grandchildSelectionConfigBuffer } },
      { binding: 9, resource: { buffer: grandchildDispatchArgsBuffer } },
    ],
  });
  const grandchildBuildBindGroup = device.createBindGroup({
    label: "Voxel / Grandchild Materialization",
    layout: grandchildBuildPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 6, resource: { buffer: voxelConfigBuffer } },
      { binding: 21, resource: { buffer: refinedWorklistBuffer } },
      { binding: 23, resource: { buffer: grandchildLookupBuffer } },
      { binding: 25, resource: { buffer: grandchildDistanceBuffer } },
      { binding: 29, resource: { buffer: grandchildWorklistBuffer } },
      { binding: 33, resource: { buffer: splatVoxelSourceBuffer } },
      { binding: 56, resource: { buffer: independentXYZBuffer } },
    ],
  });
  const grandchildTreeBindGroup = device.createBindGroup({
    label: "Voxel / Grandchild Tree",
    layout: grandchildTreePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 6, resource: { buffer: voxelConfigBuffer } },
      { binding: 20, resource: { buffer: refinedNodeBuffer } },
      { binding: 21, resource: { buffer: refinedWorklistBuffer } },
      { binding: 23, resource: { buffer: grandchildLookupBuffer } },
    ],
  });


  const deepClassifyBindGroups = deepRefinementSupported
    ? deepBuildConfigBuffers.map(
    (deepBuildConfigBuffer, levelIndex) => device.createBindGroup({
      label: `Voxel / Deep Classify L${levelIndex + 2}`,
      layout: deepClassifyPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: configBuffer } },
        { binding: 6, resource: { buffer: voxelConfigBuffer } },
        { binding: 15, resource: { buffer: refinedDistanceBuffer } },
        { binding: 21, resource: { buffer: refinedWorklistBuffer } },
        { binding: 24, resource: { buffer: grandchildCounterBuffer } },
        { binding: 25, resource: { buffer: grandchildDistanceBuffer } },
        { binding: 26, resource: { buffer: grandchildScoreBuffer } },
        { binding: 27, resource: { buffer: grandchildHistogramBuffer } },
        { binding: 31, resource: { buffer: deepDescriptorBuffer } },
        { binding: 32, resource: { buffer: deepBuildConfigBuffer } },
        { binding: 33, resource: { buffer: splatVoxelSourceBuffer } },
        { binding: 56, resource: { buffer: independentXYZBuffer } },
      ],
    })
  )
    : [];
  const deepBuildBindGroups = deepRefinementSupported
    ? deepBuildConfigBuffers.map(
    (deepBuildConfigBuffer, levelIndex) => device.createBindGroup({
      label: `Voxel / Deep Materialize L${levelIndex + 2}`,
      layout: deepBuildPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 6, resource: { buffer: voxelConfigBuffer } },
        { binding: 21, resource: { buffer: refinedWorklistBuffer } },
        { binding: 23, resource: { buffer: grandchildLookupBuffer } },
        { binding: 25, resource: { buffer: grandchildDistanceBuffer } },
        { binding: 29, resource: { buffer: grandchildWorklistBuffer } },
        { binding: 31, resource: { buffer: deepDescriptorBuffer } },
        { binding: 32, resource: { buffer: deepBuildConfigBuffer } },
        { binding: 33, resource: { buffer: splatVoxelSourceBuffer } },
        { binding: 56, resource: { buffer: independentXYZBuffer } },
      ],
    })
  )
    : [];
  const deepTreeBindGroups = deepRefinementSupported
    ? deepBuildConfigBuffers.map(
    (deepBuildConfigBuffer, levelIndex) => device.createBindGroup({
      label: `Voxel / Deep Tree L${levelIndex + 2}`,
      layout: deepTreePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 6, resource: { buffer: voxelConfigBuffer } },
        { binding: 20, resource: { buffer: refinedNodeBuffer } },
        { binding: 21, resource: { buffer: refinedWorklistBuffer } },
        { binding: 23, resource: { buffer: grandchildLookupBuffer } },
        { binding: 31, resource: { buffer: deepDescriptorBuffer } },
        { binding: 32, resource: { buffer: deepBuildConfigBuffer } },
      ],
    })
  )
    : [];

  const directionalBindGroup = device.createBindGroup({
    label: "Voxel / Six-Direction Skip Bind Group",
    layout: directionalPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 11, resource: { buffer: macroOccupancyBuffer } },
      { binding: 12, resource: { buffer: directionalSkipBuffer } },
    ],
  });


  let renderBindGroup = null;
  let rebuildRequested = true;
  let hasEncoding = false;
  let xyzOnlyRequested = false;
  let lastBuildSource = "not encoded";
  let sourceRevision = "";
  let statsPending = false;
  let statsBusy = false;
  let statsGeneration = 0;
  let statsSnapshotGeneration = -1;
  let statsSnapshotNeeded = false;
  let statsCurrent = false;
  let brickCount = 0;
  let allocatedPages = 0;
  let xyzMaskPages = 0;
  let allocatedOutsideXYZ = 0;
  let unallocatedXYZ = 0;
  let xyzKernelVisited = 0;
  let xyzKernelAccepted = 0;
  let xyzKernelRejected = 0;
  let traversalStatsPending = false;
  let traversalStatsBusy = false;
  let traversalStatsLastCopy = -Infinity;
  let traversalStats = {
    rays: 0,
    steps: 0,
    hits: 0,
    macroSkips: 0,
  };
  let traversalTimingArmed = false;
  let traversalTimingPending = false;
  let traversalTimingBusy = false;
  let traversalTimingLastRequest = -Infinity;
  let traversalTimingSamples = [];
  let traversalGpuMs = Number.NaN;
  let lastTraversalMode = 0;
  let refinementKey = "";
  let refinementEnabled = false;
  let refinementBudget = 0;
  let grandchildBudget = 0;
  let refinementDepth = 2;
  let refinedChildren = 0;
  let refinedParents = 0;
  let refinedCandidates = 0;
  let classifiedChildren = 0;
  let refinedGrandchildren = 0;
  let grandchildParents = 0;
  let grandchildCandidates = 0;
  let refinementAuditIssue = "";
  let grandchildAuditIssue = "";
  let refinementCutoffScore = 0;
  let refinementHigherCount = 0;
  let refinementCutoffQuota = 0;
  let grandchildCutoffScore = 0;
  let grandchildHigherCount = 0;
  let grandchildCutoffQuota = 0;

  // Phase-1 volume: a one-unit cube centered at the origin. Residency and
  // camera-relative cascades come later; this keeps the first experiment exact.
  const origin = [-0.5, -0.5, -0.5];
  const extent = 1.0;

  function writeConfig(
    renderMode = 0,
    wireframes = false,
    cellWireframes = false,
    cellSurfaceBand = 0,
    tint = [1, 1, 1],
    traversalMode = 0,
    refineEnabled = false,
    refineThreshold = 0.15,
    refineBudget = VOXEL_MAX_REFINED_CHILDREN,
    refineGrandchildBudget = 0,
    parentWireframes = false,
    childWireframes = false,
    adaptiveCellWireframes = false,
    adaptiveWireframeXray = true,
    refineDepth = 2,
    minimumSurfaceDepth = 0,
    encodeField = true,
    encodeSplat = false,
    allowRebuild = true,
    xyzOnly = false
  ) {
    if (traversalMode !== lastTraversalMode) {
      lastTraversalMode = traversalMode;
      traversalTimingSamples = [];
      traversalGpuMs = Number.NaN;
    }

    const budget = Math.min(
      Math.max(Math.floor(refineBudget), 0), VOXEL_MAX_REFINED_CHILDREN
    );
    const deepBudget = Math.min(
      Math.max(Math.floor(refineGrandchildBudget), 0),
      VOXEL_MAX_REFINED_GRANDCHILDREN
    );
    const maxSupportedRefinementDepth =
      deepRefinementSupported ? VOXEL_MAX_REFINEMENT_DEPTH : 1;
    const minSurfaceDepth = Math.min(
      Math.max(Math.floor(minimumSurfaceDepth), 0),
      maxSupportedRefinementDepth
    );
    const depth = Math.min(
      Math.max(Math.floor(refineDepth), minSurfaceDepth, 1),
      maxSupportedRefinementDepth
    );
    const threshold = Math.max(refineThreshold, 0);
    const effectiveRefinementEnabled = !!refineEnabled || minSurfaceDepth > 0;
    const nextKey =
      [
        effectiveRefinementEnabled,
        threshold,
        budget,
        deepBudget,
        depth,
        minSurfaceDepth,
      ].join("|");
    if (nextKey !== refinementKey) {
      refinementKey = nextKey;
      if (allowRebuild) rebuildRequested = true;
    }
    refinementEnabled = effectiveRefinementEnabled;
    refinementBudget = budget;
    refinementDepth = refinementEnabled ? depth : 1;
    grandchildBudget =
      refinementEnabled && refinementDepth > 1 ? deepBudget : 0;

    xyzOnlyRequested = !!xyzOnly;
    const data = new ArrayBuffer(VOXEL_CONFIG_BYTES);
    const f32 = new Float32Array(data);
    const u32 = new Uint32Array(data);
    const pageSize = extent / VOXEL_GRID_SIZE;

    f32[0] = origin[0];
    f32[1] = origin[1];
    f32[2] = origin[2];
    f32[3] = pageSize;

    u32[4] = VOXEL_GRID_SIZE;
    u32[5] = VOXEL_BRICK_SIZE;
    u32[6] = VOXEL_MAX_BRICKS;
    u32[7] =
      (renderMode & 3) |
      (wireframes ? 4 : 0) |
      (cellWireframes ? 8 : 0) |
      ((traversalMode & 3) << 4) |
      (effectiveRefinementEnabled ? 64 : 0) |
      (parentWireframes ? 128 : 0) |
      (childWireframes ? 256 : 0) |
      (adaptiveWireframeXray ? 512 : 0) |
      (adaptiveCellWireframes ? 1024 : 0) |
      (xyzOnly ? 65536 : 0) |
      ((minSurfaceDepth & 7) << 17);
    f32[8] = tint[0] ?? 1;
    f32[9] = tint[1] ?? 1;
    f32[10] = tint[2] ?? 1;
    f32[11] = Math.max(cellSurfaceBand, 0);
    f32[12] = threshold;
    f32[13] = budget;
    f32[14] = grandchildBudget;
    f32[15] = refinementDepth;

    const selectionConfig = new Uint32Array(4);
    selectionConfig[0] = budget;
    selectionConfig[1] = VOXEL_CHILD_COUNT;
    selectionConfig[2] = REFINE_SCAN_GROUP_COUNT;
    device.queue.writeBuffer(
      refineSelectionConfigBuffer, 0, selectionConfig
    );

    const grandchildSelectionConfig = new Uint32Array(4);
    grandchildSelectionConfig[0] = grandchildBudget;
    grandchildSelectionConfig[1] = VOXEL_GRANDCHILD_CANDIDATE_COUNT;
    grandchildSelectionConfig[2] = GRANDCHILD_SCAN_GROUP_COUNT;
    device.queue.writeBuffer(
      grandchildSelectionConfigBuffer, 0, grandchildSelectionConfig
    );
    device.queue.writeBuffer(voxelConfigBuffer, 0, data);
  }

  function createRenderBindGroup(outputView, depthView) {
    renderBindGroup = device.createBindGroup({
      label: "Voxel / Trace Bind Group",
      layout: renderPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: configBuffer } },
        { binding: 1, resource: outputView },
        { binding: 6, resource: { buffer: voxelConfigBuffer } },
        { binding: 7, resource: { buffer: pageTableBuffer } },
        { binding: 9, resource: { buffer: brickDistanceBuffer } },
        { binding: 10, resource: { buffer: traversalStatsBuffer } },
        { binding: 11, resource: { buffer: macroOccupancyBuffer } },
        { binding: 12, resource: { buffer: directionalSkipBuffer } },
        { binding: 15, resource: { buffer: refinedDistanceBuffer } },
        { binding: 20, resource: { buffer: refinedNodeBuffer } },
        { binding: 25, resource: { buffer: grandchildDistanceBuffer } },
        { binding: 30, resource: { buffer: navigationStateBuffer } },
        { binding: 34, resource: depthView },
        { binding: 55, resource: { buffer: sculptConfigBuffer } },
      ],
    });
  }

  function setSourceRevision(next, allowRebuild = true) {
    if (next === sourceRevision) return;
    sourceRevision = next;
    if (allowRebuild) rebuildRequested = true;
  }

  function requestRebuild() {
    rebuildRequested = true;
  }

  function encodeRefinementSelection(encoder, options) {
    encoder.copyBufferToBuffer(
      options.counterBuffer, 0,
      options.metaBuffer, 12, 4
    );

    const cutoffPass = encoder.beginComputePass({
      label: "voxel " + options.label + " reduce score cutoff",
    });
    cutoffPass.setPipeline(refineCutoffPipeline);
    cutoffPass.setBindGroup(0, options.cutoffBindGroup);
    cutoffPass.dispatchWorkgroups(1);
    cutoffPass.end();

    const threadsPass = encoder.beginComputePass({
      label:
        "voxel " + options.label + " prefix threads " +
        refinementSelectionBackend,
    });
    if (refineScanLocalSubgroupPipeline) {
      threadsPass.setPipeline(refineScanLocalSubgroupPipeline);
      threadsPass.setBindGroup(0, options.scanLocalSubgroupBindGroup);
    } else {
      threadsPass.setPipeline(refineScanLocalPortablePipeline);
      threadsPass.setBindGroup(0, options.scanLocalPortableBindGroup);
    }
    threadsPass.dispatchWorkgroups(options.groupCount);
    threadsPass.end();

    const groupsPass = encoder.beginComputePass({
      label: "voxel " + options.label + " prefix groups",
    });
    groupsPass.setPipeline(refineScanGroupsPipeline);
    groupsPass.setBindGroup(0, options.scanGroupsBindGroup);
    groupsPass.dispatchWorkgroups(1);
    groupsPass.end();

    const allocatePass = encoder.beginComputePass({
      label: "voxel " + options.label + " prefix combine allocate",
    });
    allocatePass.setPipeline(refineAllocatePipeline);
    allocatePass.setBindGroup(0, options.allocateBindGroup);
    allocatePass.dispatchWorkgroups(options.groupCount);
    allocatePass.end();

    const frontierPass = encoder.beginComputePass({
      label: "voxel " + options.label + " compact frontier args",
    });
    frontierPass.setPipeline(refineDispatchArgsPipeline);
    frontierPass.setBindGroup(0, options.dispatchArgsBindGroup);
    frontierPass.dispatchWorkgroups(1);
    frontierPass.end();
  }

  function encodeFieldSourceGrid(encoder) {
    const groups = Math.ceil(sourceCellCount / 256);
    const x = Math.min(groups, 256);
    const y = Math.ceil(groups / Math.max(x, 1));
    const pass = encoder.beginComputePass({
      label: "source grid analytic field",
    });
    pass.setPipeline(sourceGridFieldPipeline);
    pass.setBindGroup(0, sourceGridFieldBindGroup);
    pass.dispatchWorkgroups(x, y);
    pass.end();
    return true;
  }

  function encodeRebuild(encoder) {
    if (!rebuildRequested) return false;

    encoder.clearBuffer(pageTableBuffer);
    encoder.clearBuffer(brickCounterBuffer);
    encoder.clearBuffer(macroOccupancyBuffer);
    encoder.clearBuffer(directionalSkipBuffer);
    encoder.clearBuffer(refinedChildBuffer);
    encoder.clearBuffer(refinedNodeBuffer);
    encoder.clearBuffer(refinedWorklistBuffer);
    encoder.clearBuffer(refinedCounterBuffer);
    encoder.clearBuffer(refineScoreBuffer);
    encoder.clearBuffer(refineHistogramBuffer);
    encoder.clearBuffer(refineSelectionMetaBuffer);
    encoder.clearBuffer(refineDispatchArgsBuffer);
    encoder.clearBuffer(grandchildDispatchArgsBuffer);
    encoder.clearBuffer(grandchildLookupBuffer);
    encoder.clearBuffer(grandchildWorklistBuffer);
    encoder.clearBuffer(grandchildCounterBuffer);
    encoder.clearBuffer(grandchildScoreBuffer);
    encoder.clearBuffer(grandchildHistogramBuffer);
    encoder.clearBuffer(grandchildSelectionMetaBuffer);
    encoder.clearBuffer(deepDescriptorBuffer);
    const pass = encoder.beginComputePass({
      label: xyzOnlyRequested ? "voxelize independent XYZ" : "voxelize conventional",
    });
    pass.setPipeline(xyzOnlyRequested ? xyzVoxelizePipeline : voxelizePipeline);
    lastBuildSource = xyzOnlyRequested
      ? "independent XYZ only" : "XYZ + conventional sources";
    pass.setBindGroup(
      0, xyzOnlyRequested ? xyzVoxelizeBindGroup : voxelizeBindGroup
    );
    pass.dispatchWorkgroups(
      VOXEL_GRID_SIZE,
      VOXEL_GRID_SIZE,
      VOXEL_GRID_SIZE
    );
    pass.end();

    const hierarchyPass = encoder.beginComputePass({
      label: "voxel macro occupancy",
    });
    hierarchyPass.setPipeline(hierarchyPipeline);
    hierarchyPass.setBindGroup(0, hierarchyBindGroup);
    hierarchyPass.dispatchWorkgroups(1, 1, 1);
    hierarchyPass.end();

    const directionalPass = encoder.beginComputePass({
      label: "voxel six-direction skips",
    });
    directionalPass.setPipeline(directionalPipeline);
    directionalPass.setBindGroup(0, directionalBindGroup);
    directionalPass.dispatchWorkgroups(1, 1, 1);
    directionalPass.end();

    if (refinementEnabled && refinementBudget > 0) {
      const classifyPass = encoder.beginComputePass({
        label: "voxel map refinement scores",
      });
      classifyPass.setPipeline(refineClassifyPipeline);
      classifyPass.setBindGroup(0, refineClassifyBindGroup);
      classifyPass.dispatchWorkgroups(Math.ceil(VOXEL_CHILD_COUNT / 64));
      classifyPass.end();

      encodeRefinementSelection(encoder, {
        label: "refinement",
        counterBuffer: refinedCounterBuffer,
        metaBuffer: refineSelectionMetaBuffer,
        cutoffBindGroup: refineCutoffBindGroup,
        scanLocalSubgroupBindGroup: refineScanLocalSubgroupBindGroup,
        scanLocalPortableBindGroup: refineScanLocalPortableBindGroup,
        scanGroupsBindGroup: refineScanGroupsBindGroup,
        allocateBindGroup: refineAllocateBindGroup,
        dispatchArgsBindGroup: refineDispatchArgsBindGroup,
        groupCount: REFINE_SCAN_GROUP_COUNT,
      });
      const treePass = encoder.beginComputePass({
        label: "voxel tree parent child masks",
      });
      treePass.setPipeline(refineTreePipeline);
      treePass.setBindGroup(0, refineTreeBindGroup);
      treePass.dispatchWorkgroups(Math.ceil(VOXEL_PAGE_COUNT / 64));
      treePass.end();

      const childPass = encoder.beginComputePass({
        label: "voxel tree materialize selected children",
      });
      childPass.setPipeline(refineBuildPipeline);
      childPass.setBindGroup(0, refineBuildBindGroup);
      childPass.dispatchWorkgroupsIndirect(refineDispatchArgsBuffer, 0);
      childPass.end();

      if (grandchildBudget > 0 && refinementDepth > 1) {
        for (let depth = 2; depth <= refinementDepth; depth++) {
          const levelIndex = depth - 2;
          if (depth > 2) {
            // Selection scratch is reused at every depth. Keep the previous
            // indirect frontier args long enough to launch this classifier.
            encoder.clearBuffer(grandchildLookupBuffer);
            encoder.clearBuffer(grandchildWorklistBuffer);
            encoder.clearBuffer(grandchildCounterBuffer);
            encoder.clearBuffer(grandchildScoreBuffer);
            encoder.clearBuffer(grandchildHistogramBuffer);
            encoder.clearBuffer(grandchildSelectionMetaBuffer);
          }

          const sourceDispatchArgs =
            depth === 2
              ? refineDispatchArgsBuffer
              : grandchildDispatchArgsBuffer;
          const deepClassifyPass = encoder.beginComputePass({
            label: "voxel map adaptive L" + depth + " scores",
          });
          deepClassifyPass.setPipeline(deepClassifyPipeline);
          deepClassifyPass.setBindGroup(
            0, deepClassifyBindGroups[levelIndex]
          );
          deepClassifyPass.dispatchWorkgroupsIndirect(
            sourceDispatchArgs, 12
          );
          deepClassifyPass.end();

          encodeRefinementSelection(encoder, {
            label: "adaptive L" + depth,
            counterBuffer: grandchildCounterBuffer,
            metaBuffer: grandchildSelectionMetaBuffer,
            cutoffBindGroup: grandchildCutoffBindGroup,
            scanLocalSubgroupBindGroup: grandchildScanLocalSubgroupBindGroup,
            scanLocalPortableBindGroup: grandchildScanLocalPortableBindGroup,
            scanGroupsBindGroup: grandchildScanGroupsBindGroup,
            allocateBindGroup: grandchildAllocateBindGroup,
            dispatchArgsBindGroup: grandchildDispatchArgsBindGroup,
            groupCount: GRANDCHILD_SCAN_GROUP_COUNT,
          });

          const deepTreePass = encoder.beginComputePass({
            label: "voxel tree adaptive L" + depth + " masks",
          });
          deepTreePass.setPipeline(deepTreePipeline);
          deepTreePass.setBindGroup(
            0, deepTreeBindGroups[levelIndex]
          );
          const treeParentCapacity =
            depth === 2
              ? VOXEL_MAX_REFINED_CHILDREN
              : VOXEL_DEEP_LEVEL_CAPACITY;
          deepTreePass.dispatchWorkgroups(
            Math.ceil(treeParentCapacity / 64)
          );
          deepTreePass.end();

          const deepBuildPass = encoder.beginComputePass({
            label: "voxel materialize adaptive L" + depth,
          });
          deepBuildPass.setPipeline(deepBuildPipeline);
          deepBuildPass.setBindGroup(
            0, deepBuildBindGroups[levelIndex]
          );
          deepBuildPass.dispatchWorkgroupsIndirect(
            grandchildDispatchArgsBuffer, 0
          );
          deepBuildPass.end();
        }
      }
    }

    // A benchmark can rebuild several times while normal rendering (and
    // pollStats) is paused. Never lose the latest residency readback merely
    // because an older snapshot is still pending or mapped.
    statsGeneration++;
    statsSnapshotNeeded = true;
    statsCurrent = false;
    hasEncoding = true;
    rebuildRequested = false;
    return true;
  }

  function encodeStatsSnapshot(encoder) {
    if (!statsSnapshotNeeded || statsBusy || statsPending) {
      return false;
    }
    // Audit the *actual* page table alongside the brick counter.
    encoder.copyBufferToBuffer(
      pageTableBuffer, 0, statsReadbackBuffer,
      STATS_PAGE_TABLE_OFFSET, PAGE_TABLE_BYTES
    );
    encoder.copyBufferToBuffer(
      independentXYZBuffer, (xyzCellCount + 1) * 4, statsReadbackBuffer,
      STATS_XYZ_PAGE_OFFSET, PAGE_TABLE_BYTES
    );
    encoder.copyBufferToBuffer(
      brickCounterBuffer, 0, statsReadbackBuffer,
      STATS_XYZ_DISPATCH_OFFSET, 16
    );
    encoder.copyBufferToBuffer(
      brickCounterBuffer, 0,
      statsReadbackBuffer, 0,
      BRICK_COUNTER_BYTES
    );
    encoder.copyBufferToBuffer(
      refinedCounterBuffer, 0,
      statsReadbackBuffer, 4, 4
    );
    encoder.copyBufferToBuffer(
      grandchildCounterBuffer, 0,
      statsReadbackBuffer, 8, 4
    );
    encoder.copyBufferToBuffer(
      refinedChildBuffer, 0,
      statsReadbackBuffer, STATS_REFINED_LOOKUP_OFFSET,
      REFINED_LOOKUP_BYTES
    );
    encoder.copyBufferToBuffer(
      refinedNodeBuffer, 0,
      statsReadbackBuffer, STATS_REFINED_NODE_OFFSET,
      REFINED_NODE_BYTES
    );
    encoder.copyBufferToBuffer(
      refinedWorklistBuffer, 0,
      statsReadbackBuffer, STATS_REFINED_WORKLIST_OFFSET,
      REFINED_WORKLIST_BYTES
    );
    encoder.copyBufferToBuffer(
      refineSelectionMetaBuffer, 0,
      statsReadbackBuffer, STATS_REFINE_META_OFFSET,
      REFINE_SELECTION_META_BYTES
    );
    encoder.copyBufferToBuffer(
      grandchildLookupBuffer, 0,
      statsReadbackBuffer, STATS_GRANDCHILD_LOOKUP_OFFSET,
      GRANDCHILD_LOOKUP_BYTES
    );
    encoder.copyBufferToBuffer(
      grandchildWorklistBuffer, 0,
      statsReadbackBuffer, STATS_GRANDCHILD_WORKLIST_OFFSET,
      GRANDCHILD_WORKLIST_BYTES
    );
    encoder.copyBufferToBuffer(
      grandchildSelectionMetaBuffer, 0,
      statsReadbackBuffer, STATS_GRANDCHILD_META_OFFSET,
      REFINE_SELECTION_META_BYTES
    );
    statsSnapshotGeneration = statsGeneration;
    statsPending = true;
    statsSnapshotNeeded = false;
    return true;
  }

  function getTraversalPassDescriptor(now, label = "voxel trace") {
    if (
      !timestampQuerySupported ||
      traversalTimingArmed ||
      traversalTimingPending ||
      traversalTimingBusy ||
      now - traversalTimingLastRequest < TRAVERSAL_TIMING_INTERVAL_MS
    ) {
      return { label };
    }

    traversalTimingArmed = true;
    traversalTimingLastRequest = now;
    return {
      label,
      timestampWrites: {
        querySet: traversalTimingQuerySet,
        beginningOfPassWriteIndex: 0,
        endOfPassWriteIndex: 1,
      },
    };
  }

  function encodeTraversalTimingResolve(encoder) {
    if (!timestampQuerySupported || !traversalTimingArmed) {
      return false;
    }

    encoder.resolveQuerySet(
      traversalTimingQuerySet,
      0,
      2,
      traversalTimingResolveBuffer,
      0
    );
    encoder.copyBufferToBuffer(
      traversalTimingResolveBuffer,
      0,
      traversalTimingReadbackBuffer,
      0,
      TRAVERSAL_TIMING_BYTES
    );
    traversalTimingArmed = false;
    traversalTimingPending = true;
    return true;
  }

  async function pollTraversalTiming() {
    if (
      !timestampQuerySupported ||
      !traversalTimingPending ||
      traversalTimingBusy
    ) {
      return;
    }

    traversalTimingBusy = true;
    traversalTimingPending = false;
    try {
      await traversalTimingReadbackBuffer.mapAsync(GPUMapMode.READ);
      const values = new BigUint64Array(
        traversalTimingReadbackBuffer.getMappedRange().slice(0)
      );
      traversalTimingReadbackBuffer.unmap();

      if (values[1] >= values[0]) {
        const ms = Number(values[1] - values[0]) / 1e6;
        if (Number.isFinite(ms) && ms >= 0) {
          traversalTimingSamples.push(ms);
          if (traversalTimingSamples.length > 15) {
            traversalTimingSamples.shift();
          }
          const sorted = [...traversalTimingSamples].sort(
            (a, b) => a - b
          );
          traversalGpuMs =
            sorted[Math.floor(sorted.length / 2)];
        }
      }
    } catch (error) {
      console.warn("Voxel traversal timing readback failed", error);
    } finally {
      traversalTimingBusy = false;
    }
  }

  function encodeTraversalStatsReset(encoder) {
    encoder.clearBuffer(traversalStatsBuffer);
  }

  function encodeTraversalStatsReadback(encoder, now) {
    if (traversalStatsPending || traversalStatsBusy) return false;
    if (now - traversalStatsLastCopy < TRAVERSAL_STATS_INTERVAL_MS) {
      return false;
    }
    encoder.copyBufferToBuffer(
      traversalStatsBuffer, 0,
      traversalStatsReadbackBuffer, 0,
      TRAVERSAL_STATS_BYTES
    );
    traversalStatsLastCopy = now;
    traversalStatsPending = true;
    return true;
  }

  async function pollTraversalStats() {
    if (!traversalStatsPending || traversalStatsBusy) return;
    traversalStatsBusy = true;
    traversalStatsPending = false;
    try {
      await traversalStatsReadbackBuffer.mapAsync(GPUMapMode.READ);
      const values = new Uint32Array(
        traversalStatsReadbackBuffer.getMappedRange().slice(0)
      );
      traversalStatsReadbackBuffer.unmap();
      traversalStats = {
        rays: values[0],
        steps: values[1],
        hits: values[2],
        macroSkips: values[3],
      };
    } catch (error) {
      console.warn("Voxel traversal stats readback failed", error);
    } finally {
      traversalStatsBusy = false;
    }
  }

  async function ensureBenchmarkResources() {
    if (benchmarkPipeline && benchmarkBindGroup) {
      return;
    }

    const response = await fetch("./src/shaders/benchmark.wgsl");
    if (!response.ok) {
      throw new Error("benchmark.wgsl: HTTP " + response.status);
    }
    const benchmarkExtension = await response.text();
    const benchmarkModule = device.createShaderModule({
      label: "Voxel / Benchmark WGSL",
      code: fieldWGSL + "\n" + benchmarkExtension,
    });
    const info = await benchmarkModule.getCompilationInfo();
    const errors = info.messages.filter((message) => message.type === "error");
    if (errors.length) {
      throw new Error(
        errors.map((message) =>
          "Benchmark WGSL:" + message.lineNum + ":" + message.linePos +
          " " + message.message
        ).join("\n")
      );
    }

    const descriptor = {
      label: "Voxel / Traversal Benchmark",
      layout: "auto",
      compute: {
        module: benchmarkModule,
        entryPoint: "voxelTraversalBenchmarkMain",
      },
    };

    benchmarkPipeline = device.createComputePipelineAsync
      ? await device.createComputePipelineAsync(descriptor)
      : device.createComputePipeline(descriptor);

    const errorDescriptor = {
      label: "Voxel / Independent Error Probe",
      layout: "auto",
      compute: {
        module: benchmarkModule, entryPoint: "voxelReconstructionErrorMain",
      },
    };
    errorPipeline = device.createComputePipelineAsync
      ? await device.createComputePipelineAsync(errorDescriptor)
      : device.createComputePipeline(errorDescriptor);
    errorStatsBuffer = device.createBuffer({
      label: "Voxel / Error Accumulators", size: 32,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC |
        GPUBufferUsage.COPY_DST,
    });
    errorReadbackBuffer = device.createBuffer({
      label: "Voxel / Error Readback", size: 32,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    benchmarkResidencyReadback = device.createBuffer({
      label: "Voxel / Benchmark Residency Readback", size: 12,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    errorBindGroup = device.createBindGroup({
      label: "Voxel / Error Probe Bind Group",
      layout: errorPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: configBuffer } },
        { binding: 6, resource: { buffer: voxelConfigBuffer } },
        { binding: 7, resource: { buffer: pageTableBuffer } },
        { binding: 9, resource: { buffer: brickDistanceBuffer } },
        { binding: 15, resource: { buffer: refinedDistanceBuffer } },
        { binding: 20, resource: { buffer: refinedNodeBuffer } },
        { binding: 25, resource: { buffer: grandchildDistanceBuffer } },
        { binding: 16, resource: { buffer: errorStatsBuffer } },
      ],
    });

    benchmarkConfigBuffer = device.createBuffer({
      label: "Voxel / Traversal Benchmark Config",
      size: BENCHMARK_CONFIG_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    benchmarkStatsReadbackBuffer = device.createBuffer({
      label: "Voxel / Traversal Benchmark Stats Readback",
      size: TRAVERSAL_STATS_BYTES,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    if (timestampQuerySupported) {
      benchmarkTimingQuerySet = device.createQuerySet({
        label: "Voxel / Traversal Benchmark Timing",
        type: "timestamp",
        count: BENCHMARK_QUERY_COUNT,
      });
      benchmarkTimingResolveBuffer = device.createBuffer({
        label: "Voxel / Traversal Benchmark Timing Resolve",
        size: BENCHMARK_TIMING_BYTES,
        usage:
          GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      });
      benchmarkTimingReadbackBuffer = device.createBuffer({
        label: "Voxel / Traversal Benchmark Timing Readback",
        size: BENCHMARK_TIMING_BYTES,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
    }

    benchmarkBindGroup = device.createBindGroup({
      label: "Voxel / Traversal Benchmark Bind Group",
      layout: benchmarkPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: configBuffer } },
        { binding: 6, resource: { buffer: voxelConfigBuffer } },
        { binding: 7, resource: { buffer: pageTableBuffer } },
        { binding: 9, resource: { buffer: brickDistanceBuffer } },
        { binding: 10, resource: { buffer: traversalStatsBuffer } },
        { binding: 11, resource: { buffer: macroOccupancyBuffer } },
        { binding: 12, resource: { buffer: directionalSkipBuffer } },
        { binding: 15, resource: { buffer: refinedDistanceBuffer } },
        { binding: 20, resource: { buffer: refinedNodeBuffer } },
        { binding: 25, resource: { buffer: grandchildDistanceBuffer } },
        { binding: 30, resource: { buffer: navigationStateBuffer } },
        { binding: 17, resource: { buffer: benchmarkConfigBuffer } },
      ],
    });
  }

  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    if (!sorted.length) return Number.NaN;
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) * 0.5;
  };

  async function runTraversalBenchmarkBatch(
    traversalMode,
    width,
    height,
    repeats,
    collectTiming = true,
    refinement = { enabled: false, threshold: 0.15, budget: 8192, grandchildBudget: 0 }
  ) {
    writeConfig(
      1, false, false, 0, [1, 1, 1], traversalMode,
      refinement.enabled, refinement.threshold, refinement.budget,
      refinement.grandchildBudget ?? 0
    );
    benchmarkConfig[0] = width;
    benchmarkConfig[1] = height;
    device.queue.writeBuffer(benchmarkConfigBuffer, 0, benchmarkConfig);

    const encoder = device.createCommandEncoder({
      label: "voxel traversal benchmark batch",
    });
    encoder.clearBuffer(traversalStatsBuffer);

    const useGpuTiming =
      timestampQuerySupported &&
      collectTiming &&
      repeats <= BENCHMARK_REPEATS;

    for (let repeat = 0; repeat < repeats; repeat++) {
      const descriptor = {
        label: "voxel traversal benchmark",
      };
      if (useGpuTiming) {
        descriptor.timestampWrites = {
          querySet: benchmarkTimingQuerySet,
          beginningOfPassWriteIndex: repeat * 2,
          endOfPassWriteIndex: repeat * 2 + 1,
        };
      }

      const pass = encoder.beginComputePass(descriptor);
      pass.setPipeline(benchmarkPipeline);
      pass.setBindGroup(0, benchmarkBindGroup);
      pass.dispatchWorkgroups(
        Math.ceil(width / 8),
        Math.ceil(height / 8),
        1
      );
      pass.end();
    }

    if (useGpuTiming) {
      encoder.resolveQuerySet(
        benchmarkTimingQuerySet,
        0,
        repeats * 2,
        benchmarkTimingResolveBuffer,
        0
      );
      encoder.copyBufferToBuffer(
        benchmarkTimingResolveBuffer,
        0,
        benchmarkTimingReadbackBuffer,
        0,
        repeats * 16
      );
    }

    encoder.copyBufferToBuffer(
      traversalStatsBuffer,
      0,
      benchmarkStatsReadbackBuffer,
      0,
      TRAVERSAL_STATS_BYTES
    );

    const commandBuffer = encoder.finish();
    const wallStart = performance.now();
    device.queue.submit([commandBuffer]);
    await device.queue.onSubmittedWorkDone();
    const wallMs = (performance.now() - wallStart) / repeats;

    await benchmarkStatsReadbackBuffer.mapAsync(GPUMapMode.READ);
    const stats = new Uint32Array(
      benchmarkStatsReadbackBuffer.getMappedRange().slice(0)
    );
    benchmarkStatsReadbackBuffer.unmap();

    let ms = wallMs;
    let timingSource = "queue wall";

    if (useGpuTiming) {
      await benchmarkTimingReadbackBuffer.mapAsync(GPUMapMode.READ);
      const timestamps = new BigUint64Array(
        benchmarkTimingReadbackBuffer.getMappedRange().slice(
          0,
          repeats * 16
        )
      );
      benchmarkTimingReadbackBuffer.unmap();

      let totalNs = 0;
      let valid = 0;
      for (let repeat = 0; repeat < repeats; repeat++) {
        const begin = timestamps[repeat * 2];
        const end = timestamps[repeat * 2 + 1];
        if (end >= begin) {
          totalNs += Number(end - begin);
          valid++;
        }
      }
      if (valid > 0) {
        ms = totalNs / valid / 1e6;
        timingSource = "GPU timestamp";
      }
    }

    const rays = Math.max(stats[0], 1);
    return {
      ms,
      timingSource,
      stepsPerRay: stats[1] / rays,
      hitRate: stats[2] / rays,
      skipsPerRay: stats[3] / rays,
    };
  }

  async function runTraversalBakeoff(options = {}) {
    await ensureBenchmarkResources();
    await device.queue.onSubmittedWorkDone();

    const width = options.width ?? BENCHMARK_WIDTH;
    const height = options.height ?? BENCHMARK_HEIGHT;
    const repeats = Math.min(
      options.repeats ?? BENCHMARK_REPEATS,
      BENCHMARK_REPEATS
    );
    const samples = options.samples ?? BENCHMARK_SAMPLES;
    const refinement = options.refinement ?? {
      enabled: false, threshold: 0.15, budget: 8192, grandchildBudget: 0,
    };
    const modes = [
      { mode: 0, label: "MultiDDA" },
      { mode: 1, label: "Macro 4x4x4" },
      { mode: 2, label: "Six-direction" },
    ];

    writeConfig(
      1, false, false, 0, [1, 1, 1], 0,
      refinement.enabled, refinement.threshold, refinement.budget,
      refinement.grandchildBudget ?? 0
    );
    if (rebuildRequested) {
      const rebuildEncoder = device.createCommandEncoder({
        label: "voxel benchmark rebuild",
      });
      encodeRebuild(rebuildEncoder);
      device.queue.submit([rebuildEncoder.finish()]);
      await device.queue.onSubmittedWorkDone();
    }

    // Warm all backends once before measurement.
    for (const entry of modes) {
      await runTraversalBenchmarkBatch(
        entry.mode,
        width,
        height,
        repeats,
        false,
        refinement
      );
    }

    const sampleSets = new Map(
      modes.map((entry) => [entry.mode, []])
    );

    // Interleave backends each round to reduce thermal/order bias.
    for (let sample = 0; sample < samples; sample++) {
      for (const entry of modes) {
        const result = await runTraversalBenchmarkBatch(
          entry.mode,
          width,
          height,
          repeats,
          true,
          refinement
        );
        sampleSets.get(entry.mode).push(result);
      }
    }

    const results = modes.map((entry) => {
      const rows = sampleSets.get(entry.mode);
      const timings = rows.map((row) => row.ms);
      const ms = median(timings);
      const deviations = timings.map((value) => Math.abs(value - ms));
      return {
        mode: entry.mode,
        label: entry.label,
        ms,
        madMs: median(deviations),
        stepsPerRay: median(rows.map((row) => row.stepsPerRay)),
        hitRate: median(rows.map((row) => row.hitRate)),
        skipsPerRay: median(rows.map((row) => row.skipsPerRay)),
        samples: timings,
      };
    });

    const baselineMs = results[0].ms;
    for (const result of results) {
      result.speedVsBaseline = baselineMs / result.ms;
    }

    const ranked = [...results].sort((a, b) => a.ms - b.ms);
    const best = ranked[0];
    const second = ranked[1];
    const tieTolerance = Math.max(
      best.ms * 0.03,
      best.madMs + second.madMs
    );

    return {
      width,
      height,
      repeats,
      samples,
      timingSource: timestampQuerySupported
        ? "GPU timestamp"
        : "queue wall",
      results,
      ranked,
      practicalTie:
        Math.abs(second.ms - best.ms) <= tieTolerance,
      tieToleranceMs: tieTolerance,
    };
  }

  async function sampleReconstructionError() {
    const encoder = device.createCommandEncoder({
      label: "voxel out-of-sample error",
    });
    encoder.clearBuffer(errorStatsBuffer);
    const pass = encoder.beginComputePass({ label: "voxel error probe" });
    pass.setPipeline(errorPipeline);
    pass.setBindGroup(0, errorBindGroup);
    pass.dispatchWorkgroups(Math.ceil(VOXEL_PAGE_COUNT / 64));
    pass.end();
    encoder.copyBufferToBuffer(
      errorStatsBuffer, 0, errorReadbackBuffer, 0, 32
    );
    device.queue.submit([encoder.finish()]);
    await errorReadbackBuffer.mapAsync(GPUMapMode.READ);
    const samples = new Uint32Array(
      errorReadbackBuffer.getMappedRange().slice(0)
    );
    errorReadbackBuffer.unmap();
    const count = samples[1];
    return {
      count,
      meanAbsCell: count ? samples[0] / count / 4096 : 0,
      maxAbsCell: samples[2] / 4096,
      nearSurfaceCount: samples[4],
      nearSurfaceMeanAbsCell: samples[4]
        ? samples[3] / samples[4] / 4096 : Number.NaN,
    };
  }

  async function sampleResidency() {
    const encoder = device.createCommandEncoder({
      label: "voxel benchmark residency",
    });
    encoder.copyBufferToBuffer(
      brickCounterBuffer, 0, benchmarkResidencyReadback, 0, 4
    );
    encoder.copyBufferToBuffer(
      refinedCounterBuffer, 0, benchmarkResidencyReadback, 4, 4
    );
    encoder.copyBufferToBuffer(
      grandchildCounterBuffer, 0, benchmarkResidencyReadback, 8, 4
    );
    device.queue.submit([encoder.finish()]);
    await benchmarkResidencyReadback.mapAsync(GPUMapMode.READ);
    const values = new Uint32Array(
      benchmarkResidencyReadback.getMappedRange().slice(0)
    );
    benchmarkResidencyReadback.unmap();
    return {
      bricks: Math.min(values[0], VOXEL_MAX_BRICKS),
      candidates: values[1],
      grandchildCandidates: values[2],
    };
  }

  async function runSubdivisionScaling(options = {}) {
    await ensureBenchmarkResources();
    await device.queue.onSubmittedWorkDone();
    const width = options.width ?? BENCHMARK_WIDTH;
    const height = options.height ?? BENCHMARK_HEIGHT;
    const threshold = options.threshold ?? 0.15;
    const traversalMode = options.traversalMode ?? 0;
    const warmRepeats = Math.max(1, options.warmRepeats ?? 2);
    const timingRepeats = Math.max(1, options.timingRepeats ?? 4);
    const timingSamples = Math.max(1, options.timingSamples ?? 5);
    const measureTraversal = options.measureTraversal ?? true;
    const setups = options.setups ?? [
      { label: "Coarse 8^3", enabled: false, budget: 0, grandchildBudget: 0 },
      { label: "Selective L1 2048", enabled: true, budget: 2048, grandchildBudget: 0 },
      { label: "Selective L1 8192", enabled: true, budget: 8192, grandchildBudget: 0 },
      { label: "Selective L1 8192 + L2 128", enabled: true, budget: 8192, grandchildBudget: 128 },
      { label: "Selective L1 8192 + L2 256", enabled: true, budget: 8192, grandchildBudget: 256 },
      { label: "Selective L1 8192 + L2 512", enabled: true, budget: 8192, grandchildBudget: 512 },
      { label: "Selective L1 8192 + L2 2048", enabled: true, budget: 8192, grandchildBudget: 2048 },
    ];
    const results = [];

    for (const setup of setups) {
      const refinement = {
        enabled: setup.enabled,
        threshold,
        budget: setup.budget,
        grandchildBudget: setup.grandchildBudget,
      };
      writeConfig(
        1, false, false, 0, [1, 1, 1], traversalMode,
        setup.enabled, threshold, setup.budget, setup.grandchildBudget
      );
      const rebuildStart = performance.now();
      const rebuildEncoder = device.createCommandEncoder({
        label: "voxel scaling rebuild",
      });
      encodeRebuild(rebuildEncoder);
      device.queue.submit([rebuildEncoder.finish()]);
      await device.queue.onSubmittedWorkDone();
      const rebuildWallMs = performance.now() - rebuildStart;
      const residency = await sampleResidency();
      const error = await sampleReconstructionError();
      const timings = [];
      let work = {
        timingSource: "not measured",
        stepsPerRay: Number.NaN,
        hitRate: Number.NaN,
      };
      if (measureTraversal) {
        // Warm without timing then take GPU-timestamp samples.
        await runTraversalBenchmarkBatch(
          traversalMode, width, height, warmRepeats, false, refinement
        );
        for (let i = 0; i < timingSamples; i++) {
          work = await runTraversalBenchmarkBatch(
            traversalMode, width, height, timingRepeats, true, refinement
          );
          timings.push(work.ms);
        }
      }
      const selectedChildren = setup.enabled
        ? Math.min(residency.candidates, setup.budget) : 0;
      const selectedGrandchildren = setup.enabled
        ? Math.min(residency.grandchildCandidates, setup.grandchildBudget) : 0;
      const coarseBytes =
        residency.bricks * VOXEL_SAMPLES_PER_BRICK * 4;
      const childBytes =
        selectedChildren * VOXEL_SAMPLES_PER_BRICK * 4;
      const grandchildBytes =
        selectedGrandchildren * VOXEL_SAMPLES_PER_BRICK * 4;
      results.push({
        ...setup, ...error,
        ms: measureTraversal ? median(timings) : Number.NaN,
        rebuildWallMs,
        timingSource: work.timingSource,
        stepsPerRay: work.stepsPerRay,
        hitRate: work.hitRate,
        fineBricks: selectedChildren,
        candidates: residency.candidates,
        grandchildBricks: selectedGrandchildren,
        grandchildCandidates: residency.grandchildCandidates,
        bricks: residency.bricks,
        memoryMiB:
          (coarseBytes + childBytes + grandchildBytes) / (1024 * 1024),
      });
    }
    return {
      width, height, threshold,
      results,
      timingSource: results[0].timingSource,
      selectionBackend: refinementSelectionBackend,
    };
  }

  async function pollStats() {
    if (!statsPending || statsBusy) return;
    statsBusy = true;
    statsPending = false;
    const capturedGeneration = statsSnapshotGeneration;
    try {
      await statsReadbackBuffer.mapAsync(GPUMapMode.READ);
      const copy = statsReadbackBuffer.getMappedRange();
      const values = new Uint32Array(copy.slice(0));
      statsReadbackBuffer.unmap();

      if (capturedGeneration === statsGeneration) {
        brickCount = Math.min(values[0], VOXEL_MAX_BRICKS);
        allocatedPages = 0;
        xyzMaskPages = 0;
        allocatedOutsideXYZ = 0;
        unallocatedXYZ = 0;
        const dispatchStart = STATS_XYZ_DISPATCH_OFFSET / 4;
        xyzKernelVisited = values[dispatchStart + 1];
        xyzKernelAccepted = values[dispatchStart + 2];
        xyzKernelRejected = values[dispatchStart + 3];
        const pageStart = STATS_PAGE_TABLE_OFFSET / 4;
        const xyzStart = STATS_XYZ_PAGE_OFFSET / 4;
        for (let i = 0; i < VOXEL_PAGE_COUNT; i++) {
          const allocated = values[pageStart + i] !== 0;
          const supported = values[xyzStart + i] !== 0;
          if (allocated) allocatedPages++;
          if (supported) xyzMaskPages++;
          if (allocated && !supported) allocatedOutsideXYZ++;
          if (!allocated && supported) unallocatedXYZ++;
        }
        refinedCandidates = values[1];
        grandchildCandidates = values[2];

        const childStart = STATS_REFINED_LOOKUP_OFFSET / 4;
        const nodeStart = STATS_REFINED_NODE_OFFSET / 4;
        const worklistStart = STATS_REFINED_WORKLIST_OFFSET / 4;

        const l1Slots = new Uint8Array(VOXEL_MAX_REFINED_CHILDREN);
        const l1Masks = new Uint8Array(VOXEL_PAGE_COUNT);
        const l1Bases = new Uint32Array(VOXEL_PAGE_COUNT);
        let l1Selected = 0;
        let l1InvalidSlots = 0;
        let l1WorklistMismatches = 0;

        for (let child = 0; child < VOXEL_CHILD_COUNT; child++) {
          const entry = values[childStart + child];
          if (entry === 0) continue;
          l1Selected++;
          const parent = Math.floor(child / 8);
          l1Masks[parent] |= 1 << (child & 7);
          if (l1Bases[parent] === 0) l1Bases[parent] = entry;
          if (
            entry > refinementBudget ||
            entry > VOXEL_MAX_REFINED_CHILDREN ||
            l1Slots[entry - 1] !== 0
          ) {
            l1InvalidSlots++;
          } else {
            l1Slots[entry - 1] = 1;
            if (values[worklistStart + entry - 1] !== child + 1) {
              l1WorklistMismatches++;
            }
          }
        }

        let l1ParentCount = 0;
        let l1NodeMismatches = 0;
        for (let parent = 0; parent < VOXEL_PAGE_COUNT; parent++) {
          const nodeOffset = nodeStart + parent * 2;
          const mask = values[nodeOffset] & 0xff;
          const baseEntry = values[nodeOffset + 1];
          if (mask !== 0) l1ParentCount++;
          if (mask !== l1Masks[parent] || baseEntry !== l1Bases[parent]) {
            l1NodeMismatches++;
          }
          if (mask === 0 || baseEntry === 0) continue;

          let lowerCount = 0;
          const childBase = parent * 8;
          for (let child = 0; child < 8; child++) {
            const bit = 1 << child;
            if ((mask & bit) === 0) continue;
            if (
              values[childStart + childBase + child] !==
              baseEntry + lowerCount
            ) {
              l1NodeMismatches++;
            }
            lowerCount++;
          }
        }

        let l1WorklistEntries = 0;
        for (let slot = 0; slot < refinementBudget; slot++) {
          const encodedChild = values[worklistStart + slot];
          if (encodedChild === 0) continue;
          l1WorklistEntries++;
          const child = encodedChild - 1;
          if (
            child >= VOXEL_CHILD_COUNT ||
            values[childStart + child] !== slot + 1
          ) {
            l1WorklistMismatches++;
          }
        }

        refinedChildren = l1Selected;
        refinedParents = l1ParentCount;
        classifiedChildren = refinedCandidates;
        const expectedL1 = refinementEnabled
          ? Math.min(refinedCandidates, refinementBudget)
          : 0;
        const l1Faults = [];
        if (l1Selected !== expectedL1) l1Faults.push("selection incomplete");
        if (l1InvalidSlots > 0) l1Faults.push("invalid or duplicate slots");
        if (l1NodeMismatches > 0) l1Faults.push("recursive node mismatch");
        if (l1WorklistEntries !== l1Selected) l1Faults.push("worklist incomplete");
        if (l1WorklistMismatches > 0) l1Faults.push("worklist mismatch");

        const metaStart = STATS_REFINE_META_OFFSET / 4;
        refinementCutoffScore = values[metaStart];
        refinementHigherCount = values[metaStart + 1];
        refinementCutoffQuota = values[metaStart + 2];
        if (values[metaStart + 3] !== refinedCandidates) {
          l1Faults.push("selector candidate count mismatch");
        }
        refinementAuditIssue = l1Faults.join(", ");

        const gcLookupStart = STATS_GRANDCHILD_LOOKUP_OFFSET / 4;
        const gcWorklistStart = STATS_GRANDCHILD_WORKLIST_OFFSET / 4;
        const gcSlots = new Uint8Array(VOXEL_MAX_REFINED_GRANDCHILDREN);
        const gcMasks = new Uint8Array(VOXEL_MAX_REFINED_CHILDREN);
        const gcBases = new Uint32Array(VOXEL_MAX_REFINED_CHILDREN);
        let gcSelected = 0;
        let gcInvalidSlots = 0;
        let gcWorklistMismatches = 0;

        const auditedDepth = Math.max(
          2, Math.min(refinementDepth, VOXEL_MAX_REFINEMENT_DEPTH)
        );
        const auditedTargetBase =
          (auditedDepth - 2) * VOXEL_DEEP_LEVEL_CAPACITY;
        const auditedSourceBase =
          auditedDepth > 2
            ? (auditedDepth - 3) * VOXEL_DEEP_LEVEL_CAPACITY
            : 0;

        for (
          let candidate = 0;
          candidate < VOXEL_GRANDCHILD_CANDIDATE_COUNT;
          candidate++
        ) {
          const entry = values[gcLookupStart + candidate];
          if (entry === 0) continue;
          gcSelected++;
          const parentSlot = Math.floor(candidate / 8);
          gcMasks[parentSlot] |= 1 << (candidate & 7);
          if (gcBases[parentSlot] === 0) {
            gcBases[parentSlot] = auditedTargetBase + entry;
          }
          if (
            entry > grandchildBudget ||
            entry > VOXEL_MAX_REFINED_GRANDCHILDREN ||
            gcSlots[entry - 1] !== 0
          ) {
            gcInvalidSlots++;
          } else {
            gcSlots[entry - 1] = 1;
            if (values[gcWorklistStart + entry - 1] !== candidate + 1) {
              gcWorklistMismatches++;
            }
          }
        }

        let gcParentCount = 0;
        let gcNodeMismatches = 0;
        const auditedParentCapacity =
          auditedDepth === 2
            ? VOXEL_MAX_REFINED_CHILDREN
            : VOXEL_DEEP_LEVEL_CAPACITY;
        for (
          let parentSlot = 0;
          parentSlot < auditedParentCapacity;
          parentSlot++
        ) {
          const nodeIndex =
            auditedDepth === 2
              ? VOXEL_PAGE_COUNT + parentSlot
              : VOXEL_PAGE_COUNT +
                VOXEL_MAX_REFINED_CHILDREN +
                auditedSourceBase +
                parentSlot;
          const nodeOffset = nodeStart + nodeIndex * 2;
          const mask = values[nodeOffset] & 0xff;
          const baseEntry = values[nodeOffset + 1];
          if (mask !== 0) gcParentCount++;
          if (
            mask !== gcMasks[parentSlot] ||
            baseEntry !== gcBases[parentSlot]
          ) {
            gcNodeMismatches++;
          }
          if (mask === 0 || baseEntry === 0) continue;

          let lowerCount = 0;
          const lookupBase = parentSlot * 8;
          for (let child = 0; child < 8; child++) {
            const bit = 1 << child;
            if ((mask & bit) === 0) continue;
            if (
              auditedTargetBase +
                values[gcLookupStart + lookupBase + child] !==
              baseEntry + lowerCount
            ) {
              gcNodeMismatches++;
            }
            lowerCount++;
          }
        }

        let gcWorklistEntries = 0;
        for (let slot = 0; slot < grandchildBudget; slot++) {
          const encodedCandidate = values[gcWorklistStart + slot];
          if (encodedCandidate === 0) continue;
          gcWorklistEntries++;
          const candidate = encodedCandidate - 1;
          if (
            candidate >= VOXEL_GRANDCHILD_CANDIDATE_COUNT ||
            values[gcLookupStart + candidate] !== slot + 1
          ) {
            gcWorklistMismatches++;
          }
        }

        refinedGrandchildren = gcSelected;
        grandchildParents = gcParentCount;
        const expectedL2 =
          refinementEnabled && grandchildBudget > 0
            ? Math.min(grandchildCandidates, grandchildBudget)
            : 0;
        const gcFaults = [];
        if (gcSelected !== expectedL2) gcFaults.push("selection incomplete");
        if (gcInvalidSlots > 0) gcFaults.push("invalid or duplicate slots");
        if (gcNodeMismatches > 0) gcFaults.push("recursive node mismatch");
        if (gcWorklistEntries !== gcSelected) gcFaults.push("worklist incomplete");
        if (gcWorklistMismatches > 0) gcFaults.push("worklist mismatch");

        const gcMetaStart = STATS_GRANDCHILD_META_OFFSET / 4;
        grandchildCutoffScore = values[gcMetaStart];
        grandchildHigherCount = values[gcMetaStart + 1];
        grandchildCutoffQuota = values[gcMetaStart + 2];
        if (values[gcMetaStart + 3] !== grandchildCandidates) {
          gcFaults.push("selector candidate count mismatch");
        }
        grandchildAuditIssue = gcFaults.join(", ");
        statsCurrent = true;
      } else {
        statsSnapshotNeeded = true;
      }
    } catch (error) {
      console.warn("Voxel stats readback failed", error);
      statsSnapshotNeeded = true;
    } finally {
      statsBusy = false;
    }
  }

  function clearEncoding() {
    const encoder = device.createCommandEncoder({
      label: "Voxel Clear Encoding",
    });
    for (const buffer of [
      pageTableBuffer,
      brickCounterBuffer,
      macroOccupancyBuffer,
      directionalSkipBuffer,
      refinedChildBuffer,
      refinedNodeBuffer,
      refinedWorklistBuffer,
      refinedCounterBuffer,
      refineScoreBuffer,
      refineHistogramBuffer,
      refineSelectionMetaBuffer,
      refineDispatchArgsBuffer,
      grandchildDispatchArgsBuffer,
      grandchildLookupBuffer,
      grandchildWorklistBuffer,
      grandchildCounterBuffer,
      grandchildScoreBuffer,
      grandchildHistogramBuffer,
      grandchildSelectionMetaBuffer,
      deepDescriptorBuffer,
      traversalStatsBuffer,
    ]) {
      encoder.clearBuffer(buffer);
    }
    device.queue.submit([encoder.finish()]);

    rebuildRequested = false;
    hasEncoding = false;
    sourceRevision = "";
    statsGeneration++;
    statsSnapshotNeeded = false;
    statsCurrent = true;
    brickCount = 0;
    allocatedPages = 0;
    xyzMaskPages = 0;
    allocatedOutsideXYZ = 0;
    unallocatedXYZ = 0;
    xyzKernelVisited = 0;
    xyzKernelAccepted = 0;
    xyzKernelRejected = 0;
    refinedChildren = 0;
    refinedParents = 0;
    refinedCandidates = 0;
    classifiedChildren = 0;
    refinedGrandchildren = 0;
    grandchildParents = 0;
    grandchildCandidates = 0;
    refinementAuditIssue = "";
    grandchildAuditIssue = "";
    refinementCutoffScore = 0;
    refinementHigherCount = 0;
    refinementCutoffQuota = 0;
    grandchildCutoffScore = 0;
    grandchildHigherCount = 0;
    grandchildCutoffQuota = 0;
  }

  function writeSculptState(
    cursor = null,
    cursorActive = false,
    add = true
  ) {
    const buffer = new ArrayBuffer(VOXEL_SCULPT_BYTES);
    const u32 = new Uint32Array(buffer);
    const f32 = new Float32Array(buffer);
    u32[0] = cursor ? 1 : 0;
    u32[1] = cursorActive && cursor ? 1 : 0;
    u32[2] = add ? 1 : 0;
    if (cursor) {
      f32[4] = Number(cursor[0]) || 0;
      f32[5] = Number(cursor[1]) || 0;
      f32[6] = Number(cursor[2]) || 0;
      f32[7] = Math.max(Number(cursor[3]) || 0, 0);
    }
    device.queue.writeBuffer(sculptConfigBuffer, 0, buffer);
  }

  function applySculptStroke() {
    const encoder = device.createCommandEncoder({
      label: "Voxel Sculpt Stroke",
    });

    const pass = encoder.beginComputePass({
      label: "voxel sculpt write",
    });
    pass.setPipeline(sculptWritePipeline);
    pass.setBindGroup(0, sculptWriteBindGroup);
    pass.dispatchWorkgroups(
      VOXEL_GRID_SIZE,
      VOXEL_GRID_SIZE,
      VOXEL_GRID_SIZE
    );
    pass.end();

    // Apply the same CSG stroke to every resident adaptive sample. Topology
    // stays intact, so sculpting no longer collapses a high-resolution field
    // back to the coarse base bricks.
    if (refinementEnabled) {
      const finePass = encoder.beginComputePass({
        label: "voxel sculpt adaptive L1",
      });
      finePass.setPipeline(sculptRefinedPipeline);
      finePass.setBindGroup(0, sculptRefinedBindGroup);
      finePass.dispatchWorkgroupsIndirect(refineDispatchArgsBuffer, 0);
      finePass.end();

      if (refinementDepth > 1 && grandchildBudget > 0) {
        const deepPass = encoder.beginComputePass({
          label: "voxel sculpt adaptive L2-L5",
        });
        deepPass.setPipeline(sculptDeepPipeline);
        deepPass.setBindGroup(0, sculptDeepBindGroup);
        deepPass.dispatchWorkgroups(VOXEL_DEEP_SLOT_COUNT);
        deepPass.end();
      }
    }

    encoder.clearBuffer(macroOccupancyBuffer);
    encoder.clearBuffer(directionalSkipBuffer);

    const hierarchyPass = encoder.beginComputePass({
      label: "voxel sculpt macro occupancy",
    });
    hierarchyPass.setPipeline(hierarchyPipeline);
    hierarchyPass.setBindGroup(0, hierarchyBindGroup);
    hierarchyPass.dispatchWorkgroups(1, 1, 1);
    hierarchyPass.end();

    const directionalPass = encoder.beginComputePass({
      label: "voxel sculpt directional skips",
    });
    directionalPass.setPipeline(directionalPipeline);
    directionalPass.setBindGroup(0, directionalBindGroup);
    directionalPass.dispatchWorkgroups(1, 1, 1);
    directionalPass.end();

    device.queue.submit([encoder.finish()]);

    statsGeneration++;
    statsSnapshotNeeded = true;
    statsCurrent = false;
  }


  writeConfig(0);

  return {
    renderPipeline,
    get renderBindGroup() { return renderBindGroup; },
    get rebuildRequested() { return rebuildRequested; },
    get hasEncoding() { return hasEncoding; },
    get statsSnapshotNeeded() { return statsSnapshotNeeded; },
    get statsCurrent() { return statsCurrent; },
    get brickCount() { return brickCount; },
    get allocatedPages() { return allocatedPages; },
    get xyzMaskPages() { return xyzMaskPages; },
    get allocatedOutsideXYZ() { return allocatedOutsideXYZ; },
    get unallocatedXYZ() { return unallocatedXYZ; },
    get xyzKernelVisited() { return xyzKernelVisited; },
    get xyzKernelAccepted() { return xyzKernelAccepted; },
    get xyzKernelRejected() { return xyzKernelRejected; },
    get lastBuildSource() { return lastBuildSource; },
    get refinedChildren() { return refinedChildren; },
    get refinedParents() { return refinedParents; },
    get refinedCandidates() { return refinedCandidates; },
    get classifiedChildren() { return classifiedChildren; },
    get refinementAuditIssue() { return refinementAuditIssue; },
    get refinementSelectionBackend() {
      return refinementSelectionBackend;
    },
    get refinementCutoffScore() { return refinementCutoffScore; },
    get refinementHigherCount() { return refinementHigherCount; },
    get refinementCutoffQuota() { return refinementCutoffQuota; },
    get refinedGrandchildren() { return refinedGrandchildren; },
    get grandchildParents() { return grandchildParents; },
    get grandchildCandidates() { return grandchildCandidates; },
    get grandchildAuditIssue() { return grandchildAuditIssue; },
    get grandchildCutoffScore() { return grandchildCutoffScore; },
    get grandchildHigherCount() { return grandchildHigherCount; },
    get grandchildCutoffQuota() { return grandchildCutoffQuota; },
    get refinementBytes() {
      return refinedChildren * VOXEL_SAMPLES_PER_BRICK * 4;
    },
    get grandchildBytes() {
      return refinedGrandchildren * VOXEL_SAMPLES_PER_BRICK * 4;
    },
    get traversalStats() { return traversalStats; },
    get timestampQuerySupported() { return timestampQuerySupported; },
    get traversalGpuMs() { return traversalGpuMs; },
    get pageCount() { return VOXEL_PAGE_COUNT; },
    get maxBricks() { return VOXEL_MAX_BRICKS; },
    get volumeMin() { return [...origin]; },
    get volumeMax() { return origin.map((value) => value + extent); },
    get volumeExtent() { return extent; },
    get particleCollisionResources() {
      return {
        voxelConfigBuffer,
        pageTableBuffer,
        brickDistanceBuffer,
        refinedDistanceBuffer,
        refinedNodeBuffer,
        grandchildDistanceBuffer,
        sculptConfigBuffer,
      };
    },
    createRenderBindGroup,
    writeSculptState,
    applySculptStroke,
    writeConfig,
    setSourceRevision,
    requestRebuild,
    clearEncoding,
    encodeFieldSourceGrid,
    encodeRebuild,
    encodeStatsSnapshot,
    getTraversalPassDescriptor,
    encodeTraversalTimingResolve,
    pollTraversalTiming,
    encodeTraversalStatsReset,
    encodeTraversalStatsReadback,
    pollTraversalStats,
    runTraversalBakeoff,
    runSubdivisionScaling,
    pollStats,
  };
}
