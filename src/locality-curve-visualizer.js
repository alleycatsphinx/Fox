export function createLocalityCurveVisualizer(
  device,
  fieldModule,
  particleConfigBuffer,
  cameraConfigBuffer,
  activeCameraBuffer,
  particleStateBuffer,
  particleOrderBuffer,
  particleKeyBuffer
) {
  const ADDRESS_COUNT = 262144;
  const format = navigator.gpu.getPreferredCanvasFormat();

  const style = document.createElement("style");
  style.textContent = [
    "#fox-locality-open{position:fixed;top:52px;right:124px;z-index:25;padding:6px 10px;background:#101923dc;color:#dceaf2;border:1px solid #9ab4cb77;border-radius:4px;font:12px ui-monospace,monospace;cursor:pointer}",
    "#fox-locality-full,#fox-locality-real{position:fixed;top:52px;z-index:25;padding:6px 10px;background:#101923dc;color:#dceaf2;border:1px solid #9ab4cb77;border-radius:4px;font:12px ui-monospace,monospace;cursor:pointer}",
    "#fox-locality-full{right:255px}",
    "#fox-locality-real{right:350px}",
    "#fox-locality{position:fixed;left:12px;top:87px;z-index:46;width:min(980px,calc(100vw - 24px));box-sizing:border-box;padding:12px;background:#10131cf2;color:#dfe8f1;border:1px solid #8eabc877;border-radius:6px;box-shadow:0 14px 40px #0009;font:12px ui-monospace,monospace}",
    "#fox-locality[hidden]{display:none}",
    "#fox-locality .head{display:flex;align-items:center;gap:8px;margin-bottom:7px}",
    "#fox-locality h3{margin:0;flex:1;letter-spacing:.08em;font-size:13px}",
    "#fox-locality button{padding:5px 8px;border:1px solid #63758eaa;border-radius:3px;background:#202b3b;color:#e9f2fd;font:inherit;cursor:pointer}",
    "#fox-locality .labels{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:4px 0 5px}",
    "#fox-locality .labels span{text-align:center;padding:3px 0;border-bottom:1px solid #4e6078;color:#aebdd0}",
    "#fox-locality .labels span.active{color:#fff;border-color:#d7e8ff}",
    "#fox-locality canvas{display:block;width:100%;height:min(52vh,470px);border:1px solid #52647c;background:#060910}",
    "#fox-locality .status{margin-top:7px;color:#b2c2d6;font-size:11px;white-space:pre-wrap}",
    "#fox-locality .note{margin-top:5px;color:#8fa2b8;font-size:10px}"
  ].join("\n");
  document.head.append(style);

  const open = document.createElement("button");
  open.id = "fox-locality-open";
  open.textContent = "LOCALITY CURVE";
  document.body.append(open);

  const quickFullButton = document.createElement("button");
  quickFullButton.id = "fox-locality-full";
  document.body.append(quickFullButton);
  const quickRealButton = document.createElement("button");
  quickRealButton.id = "fox-locality-real";
  document.body.append(quickRealButton);

  const panel = document.createElement("section");
  panel.id = "fox-locality";
  panel.hidden = true;
  document.body.append(panel);

  const head = document.createElement("div");
  head.className = "head";
  panel.append(head);
  const title = document.createElement("h3");
  title.textContent = "GPU LOCALITY ENCODER / FULL 18-BIT CURVE";
  head.append(title);
  const fullWorldButton = document.createElement("button");
  const realWorldButton = document.createElement("button");
  const close = document.createElement("button");
  close.textContent = "x";
  head.append(fullWorldButton, realWorldButton, close);

  const labels = document.createElement("div");
  labels.className = "labels";
  const cubeLabel = document.createElement("span");
  cubeLabel.textContent = "3D CUBE / MORTON";
  const q18Label = document.createElement("span");
  q18Label.textContent = "6D Q18 / GOLDEN PROJECTION";
  labels.append(cubeLabel, q18Label);
  panel.append(labels);

  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 460;
  panel.append(canvas);
  const context = canvas.getContext("webgpu");
  context.configure({ device, format, alphaMode: "opaque" });

  const status = document.createElement("div");
  status.className = "status";
  panel.append(status);
  const note = document.createElement("div");
  note.className = "note";
  note.textContent =
    "Reference panes show the raw 262,144-address Morton and projected-Q18 strips. World FULL is the GPU centroid path through occupied encoder addresses across the 64^3 cube; REAL connects live particles only across adjacent sorted addresses. Same hue = same 18-bit key. No particle readback or CPU curve generation.";
  panel.append(note);

  const pipeline = device.createRenderPipeline({
    label: "FOX / Locality Curve Debug",
    layout: "auto",
    vertex: { module: fieldModule, entryPoint: "particleLocalityDebugVertex" },
    fragment: {
      module: fieldModule,
      entryPoint: "particleLocalityDebugFragment",
      targets: [{
        format,
        blend: {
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
        },
      }],
    },
    primitive: { topology: "line-strip" },
  });

  function makeMode(mode) {
    const buffer = device.createBuffer({
      label: mode === 0
        ? "FOX / Locality Debug Morton"
        : "FOX / Locality Debug Q18",
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(buffer, 0, new Uint32Array([mode, 0, 0, 0]));
    const bindGroup = device.createBindGroup({
      label: mode === 0
        ? "FOX / Locality Debug Morton Bind Group"
        : "FOX / Locality Debug Q18 Bind Group",
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 35, resource: { buffer: particleConfigBuffer } },
        { binding: 69, resource: { buffer } },
      ],
    });
    return { buffer, bindGroup };
  }

  const cube = makeMode(0);
  const q18 = makeMode(1);

  const fullCellHeadBuffer = device.createBuffer({
    label: "FOX / Locality Full Volume Cell Stats",
    size: ADDRESS_COUNT * 4 * 4,
    usage: GPUBufferUsage.STORAGE,
  });
  const fullCellOffsetBuffer = device.createBuffer({
    label: "FOX / Locality Full Volume Cell Offsets",
    size: (ADDRESS_COUNT + 1024) * 4,
    usage: GPUBufferUsage.STORAGE,
  });
  const fullOrderBuffer = device.createBuffer({
    label: "FOX / Locality Full Volume Order",
    size: ADDRESS_COUNT * 4,
    usage: GPUBufferUsage.STORAGE,
  });

  const fullDrawIndirectBuffer = device.createBuffer({
    label: "FOX / Locality Full Curve Indirect Draw",
    size: 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT,
  });

  function debugCompute(entryPoint, bindings, label, workgroups) {
    const pipeline = device.createComputePipeline({
      label,
      layout: "auto",
      compute: { module: fieldModule, entryPoint },
    });
    const resources = new Map([
      [35, particleConfigBuffer],
      [73, fullCellHeadBuffer],
      [74, fullCellOffsetBuffer],
      [75, fullOrderBuffer],
      [80, fullDrawIndirectBuffer],
    ]);
    const bindGroup = device.createBindGroup({
      label: label + " Bind Group",
      layout: pipeline.getBindGroupLayout(0),
      entries: bindings.map((binding) => ({
        binding,
        resource: { buffer: resources.get(binding) },
      })),
    });
    return { pipeline, bindGroup, label, workgroups };
  }

  const fullSortStages = [
    debugCompute(
      "particleLocalityDebugInitRepresentatives",
      [73, 74],
      "FOX / Locality Full Representatives Init",
      ADDRESS_COUNT / 256
    ),
    debugCompute(
      "particleLocalityDebugBuildVolumeMain",
      [35, 73],
      "FOX / Locality Full Volume Encode",
      ADDRESS_COUNT / 256
    ),
    debugCompute(
      "particleLocalityDebugScanCells",
      [73, 74],
      "FOX / Locality Occupancy Scan Cells",
      ADDRESS_COUNT / 256
    ),
    debugCompute(
      "particleLocalityDebugScanGroups",
      [74],
      "FOX / Locality Occupancy Scan Groups",
      1
    ),
    debugCompute(
      "particleLocalityDebugCombineCells",
      [74],
      "FOX / Locality Occupancy Combine",
      ADDRESS_COUNT / 256
    ),
    debugCompute(
      "particleLocalityDebugScatterVolumeMain",
      [73, 74, 75],
      "FOX / Locality Occupied Address Compact",
      ADDRESS_COUNT / 256
    ),
    debugCompute(
      "particleLocalityDebugFinalizeDraw",
      [73, 74, 80],
      "FOX / Locality Full Draw Finalize",
      1
    ),
  ];

  function encodeFullVolumeSort(encoder) {
    for (const stage of fullSortStages) {
      const pass = encoder.beginComputePass({ label: stage.label });
      pass.setPipeline(stage.pipeline);
      pass.setBindGroup(0, stage.bindGroup);
      pass.dispatchWorkgroups(stage.workgroups);
      pass.end();
    }
  }

  const worldPipeline = device.createRenderPipeline({
    label: "FOX / Locality Curve World Overlay",
    layout: "auto",
    vertex: { module: fieldModule, entryPoint: "particleLocalityWorldVertex" },
    fragment: {
      module: fieldModule,
      entryPoint: "particleLocalityWorldFragment",
      targets: [{
        format: "rgba8unorm",
        blend: {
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
        },
      }],
    },
    primitive: { topology: "line-list" },
  });

  function makeWorldMode(mode, curveKind) {
    const buffer = device.createBuffer({
      label: "FOX / Locality World Debug Control",
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(
      buffer,
      0,
      new Uint32Array([mode, curveKind, curveKind === 0 ? ADDRESS_COUNT : 1, 0])
    );
    const bindGroup = device.createBindGroup({
      label: "FOX / Locality World Debug Bind Group",
      layout: worldPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: cameraConfigBuffer } },
        { binding: 30, resource: { buffer: activeCameraBuffer } },
        { binding: 35, resource: { buffer: particleConfigBuffer } },
        { binding: 70, resource: { buffer: particleStateBuffer } },
        { binding: 71, resource: { buffer: particleOrderBuffer } },
        { binding: 77, resource: { buffer: particleKeyBuffer } },
        { binding: 79, resource: { buffer: fullOrderBuffer } },
        { binding: 81, resource: { buffer: fullCellHeadBuffer } },
        { binding: 69, resource: { buffer } },
      ],
    });
    return { buffer, bindGroup };
  }

  const worldFull = [makeWorldMode(0, 0), makeWorldMode(1, 0)];
  const worldReal = [makeWorldMode(0, 1), makeWorldMode(1, 1)];
  let showFullWorld = false; // startup off; explicit toggle remains available
  let showRealWorld = false;

  function refreshWorldButtons() {
    fullWorldButton.textContent = "FULL WORLD [" + (showFullWorld ? "on" : "off") + "]";
    realWorldButton.textContent = "REAL WORLD [" + (showRealWorld ? "on" : "off") + "]";
    quickFullButton.textContent = "FULL [" + (showFullWorld ? "on" : "off") + "]";
    quickRealButton.textContent = "REAL [" + (showRealWorld ? "on" : "off") + "]";
  }
  const toggleFullWorld = () => {
    showFullWorld = !showFullWorld;
    refreshWorldButtons();
  };
  const toggleRealWorld = () => {
    showRealWorld = !showRealWorld;
    refreshWorldButtons();
  };
  fullWorldButton.onclick = toggleFullWorld;
  quickFullButton.onclick = toggleFullWorld;
  realWorldButton.onclick = toggleRealWorld;
  quickRealButton.onclick = toggleRealWorld;
  refreshWorldButtons();

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(2, Math.floor(canvas.clientWidth * dpr));
    const height = Math.max(2, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  open.onclick = () => { panel.hidden = false; };
  close.onclick = () => { panel.hidden = true; };

  function encode(encoder, targetView, state = {}) {
    const selectedModeValue = Math.round(Number(state.selectedMode) || 0);
    const cubeFamily = selectedModeValue === 0 || selectedModeValue === 3 || selectedModeValue === 5;
    const selectedMode = cubeFamily ? 0 : 1;
    const selectedModeLabel = selectedModeValue === 5
      ? "3D cube / Moore (cyclic)"
      : selectedModeValue === 4
        ? "6D Q18 / Hilbert"
      : selectedModeValue === 3
        ? "3D cube / Hilbert"
        : selectedModeValue === 2
          ? "6D Q18 / Gray"
          : selectedModeValue === 1
            ? "6D Q18 / Morton"
            : "3D cube / Morton";

    if (targetView && (showFullWorld || showRealWorld)) {
      if (showFullWorld) {
        encodeFullVolumeSort(encoder);
      }
      const worldPass = encoder.beginRenderPass({
        label: "FOX / Locality Curve World Overlay",
        colorAttachments: [{
          view: targetView,
          loadOp: "load",
          storeOp: "store",
        }],
      });
      worldPass.setPipeline(worldPipeline);
      if (showFullWorld) {
        worldPass.setBindGroup(0, worldFull[selectedMode].bindGroup);
        worldPass.drawIndirect(fullDrawIndirectBuffer, 0);
      }
      if (showRealWorld && Number(state.count) > 1) {
        worldPass.setBindGroup(0, worldReal[selectedMode].bindGroup);
        worldPass.draw((Math.floor(Number(state.count)) - 1) * 2);
      }
      worldPass.end();
    }

    if (panel.hidden) return showFullWorld || showRealWorld;
    resize();

    const width = canvas.width;
    const height = canvas.height;
    const half = Math.floor(width / 2);

    cubeLabel.classList.toggle("active", cubeFamily);
    q18Label.classList.toggle("active", !cubeFamily);
    status.textContent =
      "live solver: " + selectedModeLabel +
      " / encoding frame: " + (state.varyFrame ? "VARYING" : "FROZEN") +
      " / frame " + (Number(state.frame) >>> 0) +
      " / world full " + (showFullWorld ? "ON" : "OFF") +
      " / world real " + (showRealWorld ? "ON" : "OFF") +
      (state.varyFrame
        ? (cubeFamily
          ? " / cube uses live inverse quaternion"
          : " / Q18 uses live inverse quaternion")
        : " / canonical unrotated frame") +
      " / Q18 phase " + (state.q18PhaseShift ? "ON" : "OFF");

    const pass = encoder.beginRenderPass({
      label: "FOX / Locality Curve Debug",
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: { r: 0.018, g: 0.025, b: 0.04, a: 1 },
        loadOp: "clear",
        storeOp: "store",
      }],
    });
    pass.setPipeline(pipeline);
    pass.setViewport(0, 0, half, height, 0, 1);
    pass.setBindGroup(0, cube.bindGroup);
    pass.draw(ADDRESS_COUNT);
    pass.setViewport(half, 0, width - half, height, 0, 1);
    pass.setBindGroup(0, q18.bindGroup);
    pass.draw(ADDRESS_COUNT);
    pass.end();
    return true;
  }

  return {
    encode,
    get visible() {
      return !panel.hidden || showFullWorld || showRealWorld;
    },
    get showFullWorld() { return showFullWorld; },
    get showRealWorld() { return showRealWorld; },
  };
}
