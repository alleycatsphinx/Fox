const BITMAP_CONFIG_BYTES = 112;
const BITMAP_MAX_LABELS = 4096;
const BITMAP_TEXT_COLUMNS = 16;
const BITMAP_TEXT_ROWS = 25;
const BITMAP_WORDS_PER_LABEL = 100;

const blend = {
  color: {
    srcFactor: "src-alpha",
    dstFactor: "one-minus-src-alpha",
    operation: "add",
  },
  alpha: {
    srcFactor: "one",
    dstFactor: "one-minus-src-alpha",
    operation: "add",
  },
};

export function createBitmapDiagnostics(
  device,
  shaderModule,
  {
    particleStateBuffer,
    particleNeighborBuffer,
    maxParticleCount,
  },
  canvasFormat = "rgba8unorm"
) {
  const settingsBuffer = device.createBuffer({
    label: "Bitmap Diagnostics / Settings",
    size: BITMAP_CONFIG_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const visibleParticleBuffer = device.createBuffer({
    label: "Bitmap Diagnostics / Visible Particle IDs",
    size: BITMAP_MAX_LABELS * 4,
    usage: GPUBufferUsage.STORAGE,
  });
  const labelTextBuffer = device.createBuffer({
    label: "Bitmap Diagnostics / Packed Label Text",
    size: BITMAP_MAX_LABELS * BITMAP_WORDS_PER_LABEL * 4,
    usage: GPUBufferUsage.STORAGE,
  });
  const visibleCountBuffer = device.createBuffer({
    label: "Bitmap Diagnostics / Visible Count",
    size: 4,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_SRC |
      GPUBufferUsage.COPY_DST,
  });
  const drawArgsBuffer = device.createBuffer({
    label: "Bitmap Diagnostics / Draw Arguments",
    size: 16,
    usage: GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(
    drawArgsBuffer,
    0,
    new Uint32Array([4, 0, 0, 0])
  );

  const collectPipeline = device.createComputePipeline({
    label: "Bitmap Diagnostics / Collect + Format Nearby Particles",
    layout: "auto",
    compute: {
      module: shaderModule,
      entryPoint: "bitmapCollectVisibleMain",
    },
  });
  const neighborhoodPipeline = device.createRenderPipeline({
    label: "Bitmap Diagnostics / Particle Neighborhood",
    layout: "auto",
    vertex: {
      module: shaderModule,
      entryPoint: "bitmapNeighborhoodVertex",
    },
    fragment: {
      module: shaderModule,
      entryPoint: "bitmapNeighborhoodFragment",
      targets: [{ format: canvasFormat, blend }],
    },
    primitive: { topology: "triangle-strip" },
  });
  const fontmapPipeline = device.createRenderPipeline({
    label: "Bitmap Diagnostics / Fontmap",
    layout: "auto",
    vertex: {
      module: shaderModule,
      entryPoint: "bitmapFontmapVertex",
    },
    fragment: {
      module: shaderModule,
      entryPoint: "bitmapFontmapFragment",
      targets: [{ format: canvasFormat, blend }],
    },
    primitive: { topology: "triangle-strip" },
  });

  const collectBindGroup = device.createBindGroup({
    label: "Bitmap Diagnostics / Collect + Format Bind Group",
    layout: collectPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: settingsBuffer } },
      { binding: 1, resource: { buffer: particleStateBuffer } },
      { binding: 2, resource: { buffer: particleNeighborBuffer } },
      { binding: 3, resource: { buffer: visibleParticleBuffer } },
      { binding: 5, resource: { buffer: visibleCountBuffer } },
      { binding: 6, resource: { buffer: labelTextBuffer } },
    ],
  });
  const neighborhoodBindGroup = device.createBindGroup({
    label: "Bitmap Diagnostics / Neighborhood Bind Group",
    layout: neighborhoodPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: settingsBuffer } },
      { binding: 1, resource: { buffer: particleStateBuffer } },
      { binding: 4, resource: { buffer: visibleParticleBuffer } },
      { binding: 7, resource: { buffer: labelTextBuffer } },
    ],
  });

  let fontmapEnabled = false;
  let neighborhoodEnabled = false;
  let particleCount = 0;

  function updateFrame({
    fontmap = false,
    particleNeighborhood = false,
    drawDistance = 0.01,
    width = 1,
    height = 1,
    fovY = Math.PI / 3,
    cameraPosition = [0, 0, 0],
    cameraForward = [0, 0, 1],
    cameraRight = [1, 0, 0],
    cameraUp = [0, 1, 0],
    count = 0,
  } = {}) {
    fontmapEnabled = !!fontmap;
    neighborhoodEnabled = !!particleNeighborhood;
    particleCount = Math.min(
      Math.max(Math.floor(Number(count) || 0), 0),
      maxParticleCount
    );

    const data = new ArrayBuffer(BITMAP_CONFIG_BYTES);
    const u32 = new Uint32Array(data);
    const f32 = new Float32Array(data);
    u32[0] = fontmapEnabled ? 1 : 0;
    u32[1] = neighborhoodEnabled ? 1 : 0;
    u32[2] = particleCount;
    u32[3] = BITMAP_MAX_LABELS;

    const safeWidth = Math.max(Number(width) || 1, 1);
    const safeHeight = Math.max(Number(height) || 1, 1);
    f32.set(
      [
        safeWidth,
        safeHeight,
        Math.max(Number(fovY) || Math.PI / 3, 1e-4),
        safeWidth / safeHeight,
      ],
      4
    );
    f32.set(
      [
        Number(cameraPosition?.[0]) || 0,
        Number(cameraPosition?.[1]) || 0,
        Number(cameraPosition?.[2]) || 0,
        1,
      ],
      8
    );
    f32.set(
      [
        Number(cameraForward?.[0]) || 0,
        Number(cameraForward?.[1]) || 0,
        Number(cameraForward?.[2]) || 1,
        0,
      ],
      12
    );
    f32.set(
      [
        Number(cameraRight?.[0]) || 1,
        Number(cameraRight?.[1]) || 0,
        Number(cameraRight?.[2]) || 0,
        0,
      ],
      16
    );
    f32.set(
      [
        Number(cameraUp?.[0]) || 0,
        Number(cameraUp?.[1]) || 1,
        Number(cameraUp?.[2]) || 0,
        0,
      ],
      20
    );
    f32.set(
      [
        Math.max(Number(drawDistance) || 0, 0),
        0.8,
        0.94,
        0.18,
      ],
      24
    );
    device.queue.writeBuffer(settingsBuffer, 0, data);
  }

  function encode(encoder, targetView) {
    if (
      (!fontmapEnabled && !neighborhoodEnabled) ||
      !targetView
    ) {
      return false;
    }

    if (neighborhoodEnabled && particleCount > 0) {
      encoder.clearBuffer(visibleCountBuffer);
      const collect = encoder.beginComputePass({
        label: "Bitmap Diagnostics / Collect + Format Nearby Particles",
      });
      collect.setPipeline(collectPipeline);
      collect.setBindGroup(0, collectBindGroup);
      collect.dispatchWorkgroups(Math.ceil(particleCount / 64));
      collect.end();
      encoder.copyBufferToBuffer(
        visibleCountBuffer,
        0,
        drawArgsBuffer,
        4,
        4
      );
    }

    const pass = encoder.beginRenderPass({
      label: "Bitmap Diagnostics / Render",
      colorAttachments: [{
        view: targetView,
        loadOp: "load",
        storeOp: "store",
      }],
    });

    if (fontmapEnabled) {
      pass.setPipeline(fontmapPipeline);
      pass.draw(4, 1);
    }
    if (neighborhoodEnabled && particleCount > 0) {
      pass.setPipeline(neighborhoodPipeline);
      pass.setBindGroup(0, neighborhoodBindGroup);
      pass.drawIndirect(drawArgsBuffer, 0);
    }
    pass.end();
    return true;
  }

  return {
    updateFrame,
    encode,
  };
}
