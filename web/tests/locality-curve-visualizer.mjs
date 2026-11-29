import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const field = await readFile(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");
const visualizer = await readFile(new URL("../src/locality-curve-visualizer.js", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const host = await readFile(new URL("../src/particles.js", import.meta.url), "utf8");

const A = [
  [ 0.5257311121191336,  0.8506508083520399, 0],
  [ 0.8506508083520399, 0,  0.5257311121191336],
  [0,  0.5257311121191336,  0.8506508083520399],
  [-0.5257311121191336,  0.8506508083520399, 0],
  [ 0.8506508083520399, 0, -0.5257311121191336],
  [0, -0.5257311121191336,  0.8506508083520399],
];

function morton(x,y,z) {
  let key=0;
  for(let bit=0;bit<6;bit++) {
    key |= ((x>>bit)&1) << (bit*3);
    key |= ((y>>bit)&1) << (bit*3+1);
    key |= ((z>>bit)&1) << (bit*3+2);
  }
  return key>>>0;
}
function decodeMorton(address) {
  let x=0,y=0,z=0;
  for(let bit=0;bit<6;bit++) {
    x |= ((address>>(bit*3))&1)<<bit;
    y |= ((address>>(bit*3+1))&1)<<bit;
    z |= ((address>>(bit*3+2))&1)<<bit;
  }
  return [x,y,z];
}
function decodeQ18(address) {
  const q=Array(6).fill(0);
  for(let axis=0;axis<6;axis++) {
    for(let level=0;level<3;level++) {
      q[axis] |= ((address>>(level*6+axis))&1)<<level;
    }
  }
  return q;
}
function q18ProjectedPosition(address) {
  const q=decodeQ18(address);
  const half=0.6881909602355868;
  const projected=q.map(v=>(((v+0.5)/8)-0.5)*2*half);
  const p=[0,0,0];
  for(let axis=0;axis<6;axis++) {
    for(let k=0;k<3;k++) p[k]+=0.5*A[axis][k]*projected[axis];
  }
  return p;
}

test("golden six-axis frame has the exact half-transpose inverse",()=>{
  const ata=Array.from({length:3},()=>Array(3).fill(0));
  for(let i=0;i<3;i++)for(let j=0;j<3;j++) {
    for(let axis=0;axis<6;axis++) ata[i][j]+=A[axis][i]*A[axis][j];
  }
  for(let i=0;i<3;i++)for(let j=0;j<3;j++) {
    const expected=i===j?2:0;
    assert.ok(Math.abs(ata[i][j]-expected)<1e-12);
  }
  assert.match(field,/A\^T A = 2I/);
  assert.match(field,/projected \* 0\.5/);
});

test("Morton debug decoder is an inverse throughout the 18-bit address space",()=>{
  for(let address=0;address<(1<<18);address++) {
    const [x,y,z]=decodeMorton(address);
    assert.equal(morton(x,y,z),address);
  }
  assert.match(field,/particleLocalityDebugMortonPosition/);
  assert.match(field,/encodingRotation/);
  assert.match(field,/inverseQv = -q\.xyz/);
});

test("Q18 debug projection covers a finite projected 6D volume",()=>{
  let max=0;
  for(let address=0;address<(1<<18);address+=37) {
    const p=q18ProjectedPosition(address);
    assert.ok(p.every(Number.isFinite));
    max=Math.max(max,Math.abs(p[0]),Math.abs(p[1]),Math.abs(p[2]));
  }
  assert.ok(max>0.4 && max<1.5);
  assert.match(field,/particleLocalityDebugQ18Position/);
  assert.match(field,/particleQ18Phase\(axis\)/);
  assert.match(field,/particleQ18Axis\(axis\)/);
});

test("locality visualizer renders two complete GPU curves with no CPU readback",()=>{
  assert.match(visualizer,/const ADDRESS_COUNT = 262144/);
  assert.match(visualizer,/topology: "line-strip"/);
  assert.equal((visualizer.match(/pass\.draw\(ADDRESS_COUNT\)/g)||[]).length,2);
  assert.equal((visualizer.match(/setViewport\(/g)||[]).length,2);
  assert.match(visualizer,/binding: 35/);
  assert.match(visualizer,/binding: 69/);
  assert.doesNotMatch(visualizer,/getContext\("2d"\)/);
  assert.doesNotMatch(visualizer,/mapAsync|copyBufferToBuffer|COPY_SRC/);
  assert.match(visualizer,/World FULL is the GPU centroid path/);
  assert.match(visualizer,/Same hue = same 18-bit key/);
  assert.match(visualizer,/No particle readback or CPU curve generation/);
});

test("visualizer is wired to the live solver locality frame",()=>{
  assert.match(main,/createLocalityCurveVisualizer/);
  assert.match(main,/name: "locality-curve-debug"/);
  assert.match(main,/selectedMode: particleSystem\.localityMode/);
  assert.match(visualizer,/6D Q18 \/ Hilbert/);
  assert.match(visualizer,/3D cube \/ Moore \(cyclic\)"/);
  assert.match(visualizer,/3D cube \/ Hilbert/);
  assert.match(visualizer,/const cubeFamily = selectedModeValue === 0 \|\| selectedModeValue === 3 \|\| selectedModeValue === 5/);
  assert.match(main,/varyFrame: particleSystem\.localityVaryFrame/);
  assert.match(main,/frame: particleSystem\.localityRotationIndex/);
  assert.match(host,/get configBuffer\(\) \{ return particleConfigBuffer; \}/);
  assert.match(host,/get localityMode\(\)/);
  assert.match(host,/get localityVaryFrame\(\)/);
  assert.match(host,/get localityRotationIndex\(\)/);
});

test("debug curve uses the same Q18 axis helper as the encoder",()=>{
  const axisCalls=(field.match(/particleQ18Axis\(axis\)/g)||[]).length;
  assert.equal(axisCalls,3);
  assert.match(field,/let projected = dot\(local, particleQ18Axis\(axis\)\)/);
});
test("world full curve is generated from a 64 cubed lattice spanning the configured cube",()=>{
  assert.match(field,/index & 63u/);
  assert.match(field,/\(index >> 6u\) & 63u/);
  assert.match(field,/\(index >> 12u\) & 63u/);
  assert.match(field,/\(vec3<f32>\(coord\) \+ vec3<f32>\(0\.5\)\) \/ 64\.0/);
  assert.match(field,/particleConfig\.volumeMin\.xyz/);
  assert.match(field,/particleConfig\.volumeMax\.xyz/);
  assert.match(field,/let key = particleLocalityIndex\(position\)/);
  assert.match(visualizer,/particleLocalityDebugInitRepresentatives/);
  assert.match(visualizer,/particleLocalityDebugBuildVolumeMain/);
  assert.match(visualizer,/particleLocalityDebugScanCells/);
  assert.match(visualizer,/particleLocalityDebugScanGroups/);
  assert.match(visualizer,/particleLocalityDebugCombineCells/);
  assert.match(visualizer,/particleLocalityDebugScatterVolumeMain/);
  assert.match(visualizer,/particleLocalityDebugFinalizeDraw/);
  assert.match(visualizer,/GPUBufferUsage\.INDIRECT/);
  assert.match(visualizer,/drawIndirect\(fullDrawIndirectBuffer, 0\)/);
  assert.match(field,/localityDebugCellStatsRead\[statsBase \+ 3u\]/);
  assert.match(field,/meanCoord = vec3<f32>/);
  assert.match(field,/f32\(sampleCount\)/);
  assert.match(field,/world = mix\(/);
});

test("real world curve uses exact sorted keys and breaks across address gaps",()=>{
  assert.match(field,/particleSortedKeys\[slot\] = cell/);
  assert.match(field,/particleDebugSortedKeys\[slot\]/);
  assert.match(field,/let maxAddressGap = max\(particleLocalityDebugConfig\.control\.z, 1u\)/);
  assert.match(field,/valid = valid && gap > 0u && gap <= maxAddressGap/);
  assert.match(visualizer,/curveKind === 0 \? ADDRESS_COUNT : 1/);
  assert.match(visualizer,/topology: "line-list"/);
  assert.doesNotMatch(visualizer,/mapAsync|copyBufferToBuffer/);
});
