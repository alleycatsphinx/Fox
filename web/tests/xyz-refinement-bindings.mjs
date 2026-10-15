import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const voxel=await readFile(new URL("../src/voxel.js",import.meta.url),"utf8");
const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");

assert.match(main,/const DEEP_REFINEMENT_STORAGE_BUFFERS = 10/);

const groups=[
  ["Voxel / Refine Classification","const refineCutoffBindGroup"],
  ["Voxel / Fine Child Materialization","const refineDispatchArgsBindGroup"],
  ["Voxel / Grandchild Classification","const grandchildCutoffBindGroup"],
  ["Voxel / Grandchild Materialization","const grandchildTreeBindGroup"],
  ["Voxel / Deep Classify","const deepBuildBindGroups"],
  ["Voxel / Deep Materialize","const deepTreeBindGroups"],
];
for(const [label,endMarker] of groups){
  const start=voxel.indexOf(label);
  const end=voxel.indexOf(endMarker,start);
  assert(start>=0&&end>start,label+" bind group exists");
  const block=voxel.slice(start,end);
  assert.match(block,/binding: 33, resource: \{ buffer: splatVoxelSourceBuffer \}/,
    label+" keeps conventional source");
  assert.match(block,/binding: 56, resource: \{ buffer: independentXYZBuffer \}/,
    label+" supplies independent XYZ source");
}
console.log("All adaptive source-sampling bind groups provide conventional and XYZ buffers");
