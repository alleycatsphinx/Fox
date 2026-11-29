export const NAVIGATION_STATE_BYTES = 48;
const NAVIGATION_REQUEST_BYTES = 32;
const TELEMETRY_INTERVAL_MS = 250;

export function createNavigationSystem(device, fieldModule, configBuffer, initialPosition) {
  const requestBuffer = device.createBuffer({
    label: "Navigation / Intent",
    size: NAVIGATION_REQUEST_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  const stateBuffer = device.createBuffer({
    label: "Navigation / State",
    size: NAVIGATION_STATE_BYTES,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.UNIFORM |
      GPUBufferUsage.COPY_SRC |
      GPUBufferUsage.COPY_DST,
  });

  const readbackBuffer = device.createBuffer({
    label: "Navigation / Telemetry",
    size: NAVIGATION_STATE_BYTES,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });

  let pipeline = null;
  let bindGroup = null;

  function setVoxelResources(voxelResources) {
    pipeline = device.createComputePipeline({
      label: "Navigation / Resolve",
      layout: "auto",
      compute: { module: fieldModule, entryPoint: "navigationMain" },
    });
    bindGroup = device.createBindGroup({
      label: "Navigation / Bind Group",
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: configBuffer } },
        { binding: 4, resource: { buffer: requestBuffer } },
        { binding: 5, resource: { buffer: stateBuffer } },
        { binding: 6, resource: { buffer: voxelResources.voxelConfigBuffer } },
        { binding: 7, resource: { buffer: voxelResources.pageTableBuffer } },
        { binding: 9, resource: { buffer: voxelResources.brickDistanceBuffer } },
        { binding: 15, resource: { buffer: voxelResources.refinedDistanceBuffer } },
        { binding: 20, resource: { buffer: voxelResources.refinedNodeBuffer } },
        { binding: 25, resource: { buffer: voxelResources.grandchildDistanceBuffer } },
      ],
    });
  }

  let telemetryPending = false;
  let telemetryBusy = false;
  let lastTelemetryCopy = -Infinity;
  let stateGeneration = 0;
  let telemetryGeneration = 0;

  function setPosition(position) {
    stateGeneration++;
    const state = new Float32Array(12);
    state[0] = position[0];
    state[1] = position[1];
    state[2] = position[2];
    state[3] = 1e30;
    device.queue.writeBuffer(stateBuffer, 0, state);
  }

  function writeIntent({
    movement = [0, 0, 0],
    collisionDistanceField = false,
    collisionVoxels = false,
    travelTarget = null,
    travelAlpha = 0,
  } = {}) {
    const request = new Float32Array(8);
    request[0] = movement[0];
    request[1] = movement[1];
    request[2] = movement[2];
    request[3] =
      (collisionDistanceField ? 1 : 0) |
      (collisionVoxels ? 2 : 0);
    if (travelTarget) {
      request[4] = travelTarget[0];
      request[5] = travelTarget[1];
      request[6] = travelTarget[2];
      request[7] = Math.min(Math.max(travelAlpha, 0), 1);
    }
    device.queue.writeBuffer(requestBuffer, 0, request);
  }

  function encode(encoder) {
    if (!pipeline || !bindGroup) return;
    const pass = encoder.beginComputePass({ label: "navigation" });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(1, 1, 1);
    pass.end();
  }

  function encodeTelemetry(encoder, now) {
    if (telemetryPending || telemetryBusy) return false;
    if (now - lastTelemetryCopy < TELEMETRY_INTERVAL_MS) return false;
    encoder.copyBufferToBuffer(
      stateBuffer, 0,
      readbackBuffer, 0,
      NAVIGATION_STATE_BYTES
    );
    lastTelemetryCopy = now;
    telemetryGeneration = stateGeneration;
    telemetryPending = true;
    return true;
  }

  async function pollTelemetry(onTelemetry) {
    if (!telemetryPending || telemetryBusy) return;
    telemetryBusy = true;
    telemetryPending = false;
    try {
      await readbackBuffer.mapAsync(GPUMapMode.READ);
      const values = new Float32Array(readbackBuffer.getMappedRange().slice(0));
      readbackBuffer.unmap();
      if (telemetryGeneration === stateGeneration) {
        onTelemetry?.({
          position: [values[0], values[1], values[2]],
          clearance: values[3],
          normal: [values[4], values[5], values[6]],
          collision: values[7] > 0.5,
          remaining: [values[8], values[9], values[10]],
        });
      }
    } catch (error) {
      console.warn("Navigation telemetry readback failed", error);
    } finally {
      telemetryBusy = false;
    }
  }

  setPosition(initialPosition);
  writeIntent();

  return {
    stateBuffer,
    setVoxelResources,
    writeIntent,
    setPosition,
    encode,
    encodeTelemetry,
    pollTelemetry,
  };
}
