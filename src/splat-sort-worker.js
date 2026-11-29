let geometry = null;
let sourceCount = 0;
let generation = 0;
let staticKey = "";
let candidateWorld = null;
let candidateSource = null;
let candidateBins = null;
let visibleScratch = null;
let candidateCount = 0;

const BIN_COUNT = 65536;
const counts = new Uint32Array(BIN_COUNT);
const offsets = new Uint32Array(BIN_COUNT);
let recycledOrderBuffer = null;

function modelMatrix(message) {
  const sxModel = message.scale[0];
  const syModel = message.scale[1];
  const szModel = message.scale[2];

  const cx = message.trig[0], sx = message.trig[1];
  const cy = message.trig[2], sy = message.trig[3];
  const cz = message.trig[4], sz = message.trig[5];

  // Rz * Ry * Rx, with componentwise model scale applied before rotation.
  const r00 = cz * cy;
  const r10 = sz * cy;
  const r20 = -sy;

  const r01 = cz * sy * sx - sz * cx;
  const r11 = sz * sy * sx + cz * cx;
  const r21 = cy * sx;

  const r02 = cz * sy * cx + sz * sx;
  const r12 = sz * sy * cx - cz * sx;
  const r22 = cy * cx;

  return [
    r00 * sxModel, r01 * syModel, r02 * szModel,
    r10 * sxModel, r11 * syModel, r12 * szModel,
    r20 * sxModel, r21 * syModel, r22 * szModel,
  ];
}

function linearCoefficients(matrix, direction, translation, origin) {
  const dx = direction[0], dy = direction[1], dz = direction[2];
  return [
    matrix[0] * dx + matrix[3] * dy + matrix[6] * dz,
    matrix[1] * dx + matrix[4] * dy + matrix[7] * dz,
    matrix[2] * dx + matrix[5] * dy + matrix[8] * dz,
    (translation[0] - origin[0]) * dx +
      (translation[1] - origin[1]) * dy +
      (translation[2] - origin[2]) * dz,
  ];
}

function evalLinear(coeff, x, y, z) {
  return x * coeff[0] + y * coeff[1] + z * coeff[2] + coeff[3];
}

function rebuildStaticCandidates(message) {
  const matrix = modelMatrix(message);
  const maxModelScale = Math.max(
    Math.abs(message.scale[0]),
    Math.abs(message.scale[1]),
    Math.abs(message.scale[2])
  );
  const opacityScale = Math.max(message.opacity ?? 1, 0);
  const alphaCutoff = 1 / 255;
  const cullToEncoding = !!message.cullToEncoding;
  const boundsMin = message.boundsMin;
  const boundsMax = message.boundsMax;
  const tx = message.translation[0];
  const ty = message.translation[1];
  const tz = message.translation[2];

  if (!candidateWorld || candidateWorld.length !== sourceCount * 4) {
    candidateWorld = new Float32Array(sourceCount * 4);
    candidateSource = new Uint32Array(sourceCount);
    candidateBins = new Uint16Array(sourceCount);
    visibleScratch = new Uint32Array(sourceCount);
  }

  candidateCount = 0;
  let source = 0;
  for (let i = 0; i < sourceCount; i++, source += 5) {
    const peakAlpha = geometry[source + 4] * opacityScale;
    if (peakAlpha < alphaCutoff) continue;

    const x = geometry[source + 0];
    const y = geometry[source + 1];
    const z = geometry[source + 2];
    const wx = matrix[0] * x + matrix[1] * y + matrix[2] * z + tx;
    const wy = matrix[3] * x + matrix[4] * y + matrix[5] * z + ty;
    const wz = matrix[6] * x + matrix[7] * y + matrix[8] * z + tz;

    if (
      cullToEncoding &&
      (
        wx < boundsMin[0] || wx > boundsMax[0] ||
        wy < boundsMin[1] || wy > boundsMax[1] ||
        wz < boundsMin[2] || wz > boundsMax[2]
      )
    ) {
      continue;
    }

    const target = candidateCount * 4;
    candidateWorld[target + 0] = wx;
    candidateWorld[target + 1] = wy;
    candidateWorld[target + 2] = wz;
    candidateWorld[target + 3] =
      geometry[source + 3] * maxModelScale * 3.0;
    candidateSource[candidateCount] = i;
    candidateCount++;
  }
}

self.onmessage = (event) => {
  const message = event.data;

  if (message.type === "recycle") {
    if (
      message.order &&
      typeof message.order.byteLength === "number"
    ) {
      // Order buffers are untyped scratch storage; they are safe to reuse
      // across source generations.
      recycledOrderBuffer = message.order;
    }
    return;
  }

  if (message.type === "geometry") {
    geometry = new Float32Array(message.geometry);
    sourceCount = geometry.length / 5;
    generation = message.generation;
    staticKey = "";
    candidateCount = 0;
    self.postMessage({
      type: "ready",
      generation,
      count: sourceCount,
    });
    return;
  }

  if (
    message.type !== "sort" ||
    !geometry ||
    message.generation !== generation
  ) {
    return;
  }

  const started = performance.now();
  const needsStaticRebuild = message.staticKey !== staticKey;
  let staticMilliseconds = 0;
  if (needsStaticRebuild) {
    const staticStarted = performance.now();
    rebuildStaticCandidates(message);
    staticKey = message.staticKey;
    staticMilliseconds = performance.now() - staticStarted;
  }

  const tanY =
    Math.tan(message.fovY * 0.5) * Math.max(message.frustumMargin ?? 1.2, 1);
  const tanX = tanY * Math.max(message.aspect ?? 1, 1e-6);

  const visibleCandidates = visibleScratch;
  const bins = candidateBins;
  counts.fill(0);

  const minDepth = message.depthMin;
  const depthSpan = Math.max(message.depthMax - minDepth, 1e-7);
  const binScale = (BIN_COUNT - 1) / depthSpan;

  const cameraX = message.cameraPosition[0];
  const cameraY = message.cameraPosition[1];
  const cameraZ = message.cameraPosition[2];
  const rightX = message.cameraRight[0];
  const rightY = message.cameraRight[1];
  const rightZ = message.cameraRight[2];
  const upX = message.cameraUp[0];
  const upY = message.cameraUp[1];
  const upZ = message.cameraUp[2];
  const forwardX = message.cameraForward[0];
  const forwardY = message.cameraForward[1];
  const forwardZ = message.cameraForward[2];

  let visibleCount = 0;
  let source = 0;
  for (let i = 0; i < candidateCount; i++, source += 4) {
    const dx = candidateWorld[source + 0] - cameraX;
    const dy = candidateWorld[source + 1] - cameraY;
    const dz = candidateWorld[source + 2] - cameraZ;
    const radius = candidateWorld[source + 3];

    const depth = dx * forwardX + dy * forwardY + dz * forwardZ;
    const depthGuard = Math.max(message.depthGuard ?? 0, 0);
    if (depth <= -depthGuard) continue;

    const viewX = dx * rightX + dy * rightY + dz * rightZ;
    const viewY = dx * upX + dy * upY + dz * upZ;
    const xLimit = depth * tanX + radius;
    const yLimit = depth * tanY + radius;
    if (
      viewX < -xLimit || viewX > xLimit ||
      viewY < -yLimit || viewY > yLimit
    ) {
      continue;
    }

    let bin = Math.floor((depth - minDepth) * binScale);
    if (bin < 0) bin = 0;
    else if (bin >= BIN_COUNT) bin = BIN_COUNT - 1;

    bins[i] = bin;
    visibleCandidates[visibleCount++] = i;
    counts[bin]++;
  }

  let prefix = 0;
  for (let bin = BIN_COUNT - 1; bin >= 0; bin--) {
    offsets[bin] = prefix;
    prefix += counts[bin];
  }

  let order;
  let reusedOrderBuffer = false;
  const requiredBytes = visibleCount * 4;
  if (
    recycledOrderBuffer &&
    recycledOrderBuffer.byteLength >= requiredBytes
  ) {
    order = new Uint32Array(recycledOrderBuffer, 0, visibleCount);
    recycledOrderBuffer = null;
    reusedOrderBuffer = true;
  } else {
    order = new Uint32Array(visibleCount);
  }
  for (let j = 0; j < visibleCount; j++) {
    const candidate = visibleCandidates[j];
    const bin = bins[candidate];
    order[offsets[bin]++] = candidateSource[candidate];
  }

  self.postMessage(
    {
      type: "order",
      generation,
      sequence: message.sequence,
      milliseconds: performance.now() - started,
      visibleCount,
      candidateCount,
      sourceCount,
      staticRebuilt: needsStaticRebuild,
      staticMilliseconds,
      reusedOrderBuffer,
      order: order.buffer,
    },
    [order.buffer]
  );
};
