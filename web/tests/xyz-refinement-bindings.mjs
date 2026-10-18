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

const configFreeGroups=[
  ["Voxel / Refine Classification","const refineCutoffBindGroup"],
  ["Voxel / Fine Child Materialization","const refineDispatchArgsBindGroup"],
  ["Voxel / Grandchild Classification","const grandchildCutoffBindGroup"],
  ["Voxel / Grandchild Materialization","const grandchildTreeBindGroup"],
  ["Voxel / Deep Materialize","const deepTreeBindGroups"],
];
for(const [label,endMarker] of configFreeGroups){
  const start=voxel.indexOf(label);
  const end=voxel.indexOf(endMarker,start);
  const block=voxel.slice(start,end);
  assert.doesNotMatch(
    block,
    /binding: 0, resource: \{ buffer: configBuffer \}/,
    label+" must match its auto layout: prepared source grids remove Config binding 0"
  );
}
const deepClassifyStart=voxel.indexOf("Voxel / Deep Classify");
const deepClassifyEnd=voxel.indexOf("const deepBuildBindGroups",deepClassifyStart);
assert.match(
  voxel.slice(deepClassifyStart,deepClassifyEnd),
  /binding: 0, resource: \{ buffer: configBuffer \}/,
  "deep classification still uses cameraPosition from Config"
);


function bindingList(label,endMarker){
  const start=voxel.indexOf(label);
  const end=voxel.indexOf(endMarker,start);
  assert(start>=0&&end>start,label+" binding block exists");
  return [...voxel.slice(start,end).matchAll(/binding: (\d+), resource:/g)]
    .map(match=>Number(match[1]));
}
const expectedBindingSets=[
  ["Voxel / Refine Classification","const refineCutoffBindGroup",
    [5,6,7,9,14,18,19,33,56]],
  ["Voxel / Fine Child Materialization","const refineDispatchArgsBindGroup",
    [6,13,15,21,33,56]],
  ["Voxel / Grandchild Classification","const grandchildCutoffBindGroup",
    [5,6,15,21,24,26,27,33,56]],
  ["Voxel / Grandchild Materialization","const grandchildTreeBindGroup",
    [6,21,23,25,29,33,56]],
  ["Voxel / Deep Classify","const deepBuildBindGroups",
    [0,6,15,21,24,25,26,27,31,32,33,56]],
  ["Voxel / Deep Materialize","const deepTreeBindGroups",
    [6,21,23,25,29,31,32,33,56]],
];
for(const [label,endMarker,expected] of expectedBindingSets){
  assert.deepEqual(bindingList(label,endMarker),expected,label+" exact auto-layout bindings");
}

console.log("All adaptive source-sampling bind groups provide conventional and XYZ buffers");
