import assert from "node:assert/strict";
import vm from "node:vm";
import { performance } from "node:perf_hooks";
import { readFile } from "node:fs/promises";

const source = await readFile(
  new URL("../src/splat-sort-worker.js", import.meta.url),
  "utf8"
);

const messages = [];
const self = {
  postMessage(message) {
    messages.push(message);
  },
  onmessage: null,
};

vm.runInNewContext(source, {
  self,
  performance,
  Float32Array,
  Uint16Array,
  Uint32Array,
  Math,
});

assert.equal(typeof self.onmessage, "function");

function geometryBuffer(points) {
  const data = new Float32Array(points.length * 5);
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    data.set([p[0], p[1], p[2], p[3] ?? 0.01, p[4] ?? 1], i * 5);
  }
  return data;
}

const geometry = geometryBuffer([
  [0, 0, 1],
  [0, 0, 2],
  [0, 0, 0.5],
]);
self.onmessage({
  data: {
    type: "geometry",
    generation: 7,
    geometry: geometry.buffer,
  },
});
assert.equal(messages.at(-1).type, "ready");
assert.equal(messages.at(-1).count, 3);

const baseSort = {
  type: "sort",
  generation: 7,
  sequence: 1,
  cameraPosition: [0, 0, 0],
  cameraForward: [0, 0, 1],
  cameraRight: [1, 0, 0],
  cameraUp: [0, 1, 0],
  fovY: Math.PI / 2,
  aspect: 1,
  frustumMargin: 1.2,
  opacity: 1,
  cullToEncoding: false,
  boundsMin: [-10, -10, -10],
  boundsMax: [10, 10, 10],
  translation: [0, 0, 0],
  scale: [1, 1, 1],
  trig: [1, 0, 1, 0, 1, 0],
  depthMin: -4,
  depthMax: 8,
  staticKey: "identity",
};
self.onmessage({ data: baseSort });
let message = messages.at(-1);
assert.equal(message.visibleCount, 3);
let sorted = new Uint32Array(message.order);
assert.deepEqual(Array.from(sorted), [1, 0, 2]);
assert.equal(message.staticRebuilt, true);

self.onmessage({
  data: {
    ...baseSort,
    sequence: 11,
    cameraPosition: [0.01, 0, 0],
  },
});
message = messages.at(-1);
assert.equal(message.staticRebuilt, false);
assert.equal(message.candidateCount, 3);

// Return the transferred order buffer, then verify the next sort can reuse it.
const recycledBuffer = message.order;
self.onmessage({
  data: {
    type: "recycle",
    generation: 7,
    order: recycledBuffer,
  },
});
self.onmessage({
  data: {
    ...baseSort,
    sequence: 12,
    cameraPosition: [0.02, 0, 0],
  },
});
message = messages.at(-1);
assert.equal(message.visibleCount, 3);
assert.equal(message.reusedOrderBuffer, true);
assert.deepEqual(Array.from(new Uint32Array(message.order, 0, 3)), [1, 0, 2]);

// A negative Z scale is a legitimate model-axis flip. Translation keeps all
// three in front of the camera so ordering can still be checked.
self.onmessage({
  data: {
    ...baseSort,
    sequence: 2,
    scale: [2, 0.5, -1],
    translation: [0, 0, 3],
    staticKey: "flip-z",
  },
});
message = messages.at(-1);
assert.equal(message.visibleCount, 3);
sorted = new Uint32Array(message.order);
assert.deepEqual(Array.from(sorted), [2, 0, 1]);

// Verify the worker's linearized transform matches rotateEuler.
// A +90-degree Y rotation maps source X to -world Z.
const rotatedGeometry = geometryBuffer([
  [-2, 0, 0],
  [0, 0, 0],
  [1, 0, 0],
]);
self.onmessage({
  data: {
    type: "geometry",
    generation: 8,
    geometry: rotatedGeometry.buffer,
  },
});
self.onmessage({
  data: {
    ...baseSort,
    generation: 8,
    sequence: 3,
    translation: [0, 0, 3],
    scale: [1, 1, 1],
    trig: [1, 0, 0, 1, 1, 0],
    staticKey: "rotate-y",
  },
});
message = messages.at(-1);
assert.equal(message.visibleCount, 3);
sorted = new Uint32Array(message.order);
assert.deepEqual(Array.from(sorted), [0, 1, 2]);

// Encoding-area culling and opacity culling happen before sorting/transfer.
const culledGeometry = geometryBuffer([
  [0, 0, 1, 0.01, 1],
  [2, 0, 1, 0.01, 1],
  [0, 0, 1, 0.01, 0.001],
]);
self.onmessage({
  data: {
    type: "geometry",
    generation: 9,
    geometry: culledGeometry.buffer,
  },
});
self.onmessage({
  data: {
    ...baseSort,
    generation: 9,
    sequence: 4,
    cullToEncoding: true,
    boundsMin: [-0.5, -0.5, -0.5],
    boundsMax: [0.5, 0.5, 1.5],
    staticKey: "encoding-cull",
  },
});
message = messages.at(-1);
assert.equal(message.visibleCount, 1);
sorted = new Uint32Array(message.order);
assert.deepEqual(Array.from(sorted), [0]);

console.log("Fox Gaussian visible-set depth-sort worker tests passed");
