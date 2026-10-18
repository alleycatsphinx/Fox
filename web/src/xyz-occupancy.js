// Single-view camera capture. Rasterized XYZ is converted into an independent
// projective TSDF, then consumed by Fox's ordinary sparse signed-distance
// brick/refinement/rendering system.
export async function createXYZOccupancyEncoder(device, dimension = 128, splatVoxelBuffer = null, gaussianDimension = dimension) {
  const response = await fetch("./src/shaders/xyz-occupancy.wgsl?v=20261018-184");
  if (!response.ok) throw new Error("XYZ occupancy shader: HTTP " + response.status);
  const shaderSource = await response.text();
  const cellCount = dimension ** 3;
  const gaussianCellCount = gaussianDimension ** 3;
  const uniform = device.createBuffer({
    label: "XYZ Capture / Settings", size: 128,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const counters = device.createBuffer({
    label: "XYZ Capture / Counters", size: 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const capturePagesBuffer = device.createBuffer({
    label: "XYZ Capture / Per-Capture Page Support",
    size: 4096 * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const readback = device.createBuffer({
    label: "XYZ Capture / Counter Readback", size: 16,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  // Persistent XYZ geometry is independent from Gaussian optical voxels.
  // The composite buffer is only the shared input to the sparse-brick cache.
  const xyzSurfaceBuffer = splatVoxelBuffer ? device.createBuffer({
    label: "XYZ Capture / Independent Distance Source",
    size: (cellCount + 1 + 4096) * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  }) : null;
  const PAGE_WORDS = 1 + 4096;
  // Read source-enabled flags and every level-0 page bit from both sources.
  // This separates successful XYZ reconstruction from sparse brick allocation.
  const sourceAuditReadback = splatVoxelBuffer ? device.createBuffer({
    label: "XYZ Capture / Source Residency Audit",
    size: PAGE_WORDS * 8,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  }) : null;
  let sourceAuditPending = false;
  let sourceAuditBusy = false;
  const shader = device.createShaderModule({
    label: "XYZ Capture / Quantize World Position",
    code: shaderSource.replace("const XYZ_DIM: u32 = 128u;", "const XYZ_DIM: u32 = " + dimension + "u;"),
  });
  if (shader.getCompilationInfo) {
    const info = await shader.getCompilationInfo();
    const errors = info.messages.filter(entry => entry.type === "error");
    if (errors.length) {
      throw new Error("XYZ shader: " + errors.map(e => e.lineNum + ":" + e.message).join("; "));
    }
  }
  device.pushErrorScope("validation");
  const pipeline = device.createComputePipeline({
    label: "XYZ Capture / Occupancy", layout: "auto",
    compute: {module: shader, entryPoint: "xyzCaptureMain"},
  });
  const pipelineValidation = await device.popErrorScope();
  if (pipelineValidation) throw new Error(
    "XYZ occupancy compute pipeline: " + pipelineValidation.message
  );
  if (splatVoxelBuffer) device.pushErrorScope("validation");
  const clearSurfacePipeline = splatVoxelBuffer
    ? device.createComputePipeline({
        label: "XYZ Capture / Clear Independent Source", layout: "auto",
        compute: {module: shader, entryPoint: "xyzClearSurfaceMain"},
      })
    : null;
  const mergePipeline = splatVoxelBuffer
    ? device.createComputePipeline({
        label: "XYZ Capture / Merge Into Encoded Source", layout: "auto",
        compute: {module: shader, entryPoint: "xyzMergeMain"},
      })
    : null;
  const enablePipeline = splatVoxelBuffer
    ? device.createComputePipeline({
        label: "XYZ Capture / Enable Encoded Source", layout: "auto",
        compute: {module: shader, entryPoint: "xyzEnableMain"},
      })
    : null;
  if (splatVoxelBuffer) {
    const mergeError = await device.popErrorScope();
    if (mergeError) throw new Error("XYZ source pipeline: " + mergeError.message);
  }
  const surfaceEntry = {binding: 4, resource: {buffer: xyzSurfaceBuffer}};
  const clearSurfaceBindGroup = clearSurfacePipeline
    ? device.createBindGroup({
        label: "XYZ Capture / Clear Independent Source Bind Group",
        layout: clearSurfacePipeline.getBindGroupLayout(0),
        entries: [surfaceEntry],
      })
    : null;
  let mergeBindGroup = null;
  const enableBindGroup = enablePipeline
    ? device.createBindGroup({
        label: "XYZ Capture / Enable Bind Group",
        layout: enablePipeline.getBindGroupLayout(0),
        entries: [surfaceEntry],
      })
    : null;
  let bindGroup = null;
  let view = null;
  let captureRequested = false;
  let readbackPending = false;
  let readbackBusy = false;
  let completedCaptures = 0;
  let lastResult = null;
  let currentWidth = 0;
  let currentHeight = 0;
  let accumulateCapture = true;
  const zeroCounters = new Uint32Array(4);

  function setPositionView(next) {
    if (next === view) return;
    view = next;
    bindGroup = view ? device.createBindGroup({
      label: "XYZ Capture / Bind Group",
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        {binding: 0, resource: view},
        {binding: 1, resource: {buffer: uniform}},
        {binding: 2, resource: {buffer: capturePagesBuffer}},
        {binding: 3, resource: {buffer: counters}},
      ],
    }) : null;
    mergeBindGroup = view && mergePipeline ? device.createBindGroup({
      label: "XYZ Capture / TSDF Reconstruction Bind Group",
      layout: mergePipeline.getBindGroupLayout(0),
      entries: [
        {binding: 0, resource: view},
        {binding: 1, resource: {buffer: uniform}},
        surfaceEntry,
      ],
    }) : null;
  }
  function request() { captureRequested = true; }
  function encodeClearPersistentSource(encoder) {
    const clear = encoder.beginComputePass({
      label: "XYZ Capture / Clear Persistent TSDF"
    });
    clear.setPipeline(clearSurfacePipeline);
    clear.setBindGroup(0, clearSurfaceBindGroup);
    dispatchLinear(clear, cellCount + 4097);
    clear.end();
  }

  function clear() {
    if (readbackPending || readbackBusy) return false;
    captureRequested = false;
    completedCaptures = 0;
    lastResult = null;
    const encoder = device.createCommandEncoder({
      label: "XYZ Capture / Clear TSDF",
    });
    encoder.clearBuffer(capturePagesBuffer);
    encoder.clearBuffer(counters);
    encodeClearPersistentSource(encoder);
    device.queue.submit([encoder.finish()]);
    return true;
  }

  function encode(encoder, options) {
    if (!captureRequested || !bindGroup || readbackPending || readbackBusy) return false;
    const width = options.width | 0;
    const height = options.height | 0;
    if (width < 1 || height < 1) return false;
    currentWidth = width;
    currentHeight = height;
    // New captures are deliberately independent until the multi-view stage.
    const mins = options.boundsMin;
    const maxs = options.boundsMax;
    const threshold = Math.min(
      Math.max(Number(options.coverageThreshold) || 0.15, 0.001), 1
    );
    const truncationCells = Math.min(
      Math.max(Number(options.truncationCells) || 3, 1), 8
    );
    const cameraPosition = options.cameraPosition || [0, 0, -1];
    const cameraForward = options.cameraForward || [0, 0, 1];
    const cameraRight = options.cameraRight || [1, 0, 0];
    const cameraUp = options.cameraUp || [0, 1, 0];
    const fovY = Number(options.fovY) || Math.PI / 3;
    accumulateCapture = options.accumulate !== false;
    const params = new Float32Array([
      ...mins.slice(0, 3), 0,
      ...maxs.slice(0, 3), 0,
      dimension, threshold, truncationCells, accumulateCapture ? 1 : 0,
      ...cameraPosition.slice(0, 3), 0,
      ...cameraForward.slice(0, 3), 0,
      ...cameraRight.slice(0, 3), 0,
      ...cameraUp.slice(0, 3), 0,
      width, height, fovY, 0,
    ]);
    device.queue.writeBuffer(uniform, 0, params);
    encoder.clearBuffer(capturePagesBuffer);
    encoder.clearBuffer(counters);
    const pass = encoder.beginComputePass({label:"XYZ Capture / World XYZ to Occupancy"});
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
    pass.end();
    encoder.copyBufferToBuffer(counters, 0, readback, 0, 16);
    captureRequested = false;
    readbackPending = true;
    return true;
  }
  function dispatchLinear(pass, invocationCount) {
    const groups = Math.ceil(invocationCount / 256);
    const x = Math.min(groups, 256);
    const y = Math.ceil(groups / Math.max(x, 1));
    pass.dispatchWorkgroups(x, y);
  }

  function encodeMerge(encoder) {
    if (!mergePipeline || !mergeBindGroup || readbackPending || readbackBusy) {
      return false;
    }

    if (!accumulateCapture) {
      encodeClearPersistentSource(encoder);
    }

    const merge = encoder.beginComputePass({
      label: "XYZ Capture / Reconstruct Projective TSDF"
    });
    merge.setPipeline(mergePipeline);
    merge.setBindGroup(0, mergeBindGroup);
    dispatchLinear(merge, cellCount);
    merge.end();

    const enable = encoder.beginComputePass({
      label: "XYZ Capture / Enable Encoded Source"
    });
    enable.setPipeline(enablePipeline);
    enable.setBindGroup(0, enableBindGroup);
    enable.dispatchWorkgroups(1);
    enable.end();

    if (sourceAuditReadback && !sourceAuditPending && !sourceAuditBusy) {
      const xyzSourceOffset = cellCount * 4;
      const conventionalSourceOffset = gaussianCellCount * 4;
      const bytes = PAGE_WORDS * 4;
      encoder.copyBufferToBuffer(
        xyzSurfaceBuffer, xyzSourceOffset, sourceAuditReadback, 0, bytes
      );
      encoder.copyBufferToBuffer(
        splatVoxelBuffer, conventionalSourceOffset,
        sourceAuditReadback, bytes, bytes
      );
      sourceAuditPending = true;
    }
    return true;
  }
  async function pollSourceAudit() {
    if (!sourceAuditPending || sourceAuditBusy) return null;
    sourceAuditPending = false;
    sourceAuditBusy = true;
    try {
      await sourceAuditReadback.mapAsync(GPUMapMode.READ);
      const data = new Uint32Array(
        sourceAuditReadback.getMappedRange().slice(0)
      );
      sourceAuditReadback.unmap();
      let xyzPages = 0;
      let conventionalPages = 0;
      const minPage = [16, 16, 16];
      const maxPage = [-1, -1, -1];
      for (let i = 1; i < PAGE_WORDS; i++) {
        if (data[i] !== 0) {
          xyzPages++;
          const page = i - 1;
          const coord = [page % 16, Math.floor(page / 16) % 16,
            Math.floor(page / 256)];
          for (let axis = 0; axis < 3; axis++) {
            minPage[axis] = Math.min(minPage[axis], coord[axis]);
            maxPage[axis] = Math.max(maxPage[axis], coord[axis]);
          }
        }
        conventionalPages += data[PAGE_WORDS + i] !== 0 ? 1 : 0;
      }
      return {
        xyzEnabled: data[0] !== 0,
        xyzPages,
        xyzPageBounds: xyzPages > 0 ? {min: minPage, max: maxPage} : null,
        conventionalEnabled: data[PAGE_WORDS] !== 0,
        conventionalPages,
      };
    } finally {
      sourceAuditBusy = false;
    }
  }
  async function poll() {
    if (!readbackPending || readbackBusy) return null;
    readbackBusy = true;
    readbackPending = false;
    try {
      await readback.mapAsync(GPUMapMode.READ);
      const values = new Uint32Array(readback.getMappedRange().slice(0));
      readback.unmap();
      completedCaptures++;
      lastResult = {
        occupied: values[0], coveredPixels: values[1],
        accumulated: accumulateCapture,
        dimension, width: currentWidth, height: currentHeight,
        captureNumber: completedCaptures,
      };
      return lastResult;
    } finally {
      readbackBusy = false;
    }
  }
  return {
    request, clear, encode, poll, setPositionView, encodeMerge, pollSourceAudit,
    get occupancyBuffer() { return capturePagesBuffer; },
    get xyzSurfaceBuffer() { return xyzSurfaceBuffer; },
    get dimension() { return dimension; },
    get result() { return lastResult; },
    get pending() { return captureRequested || readbackPending || readbackBusy; },
    get hasPositionView() { return !!view; },
    get shader() { return shader; },
  };
}
