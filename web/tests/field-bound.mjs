import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const rotation = [32.5, 5.29, 14.13];
const scale = 1.54;
const translationScale = [1.08, 0.5, 1.52, 0.13];

function rmat(r) {
  const a = [
    Math.cos(r[0]) * Math.cos(r[1]),
    Math.sin(r[1]),
    Math.sin(r[0]) * Math.cos(r[1]),
  ];
  const c = Math.cos(r[2]);
  const s = Math.sin(r[2]);
  const as = a.map((x) => x * s);
  const ac = a.map((x) => x * x * (1 - c));
  const ad = [
    a[1] * a[2] * (1 - c),
    a[2] * a[0] * (1 - c),
    a[0] * a[1] * (1 - c),
  ];
  return [
    [c + ac[0], ad[2] - as[2], ad[1] + as[1]],
    [ad[2] + as[2], c + ac[1], ad[0] - as[0]],
    [ad[1] - as[1], ad[0] + as[0], c + ac[2]],
  ];
}

function mulRow(p, m) {
  return [
    p[0] * m[0][0] + p[1] * m[1][0] + p[2] * m[2][0],
    p[0] * m[0][1] + p[1] * m[1][1] + p[2] * m[2][1],
    p[0] * m[0][2] + p[1] * m[1][2] + p[2] * m[2][2],
  ];
}

function field(p0, threshold = 0, iterations = 32) {
  const m = rmat(rotation);
  const t = translationScale.slice(0, 3).map((x) => x * translationScale[3]);
  let p = [...p0];
  for (let i = 0; i < iterations; i++) {
    p = mulRow(p, m).map((x, axis) => Math.abs(x) * scale - t[axis]);
  }
  const norm = Math.pow(Math.abs(scale), -(iterations + 1));
  return Math.max(...p) * norm - norm * threshold;
}

function dot(a,b){ return a.reduce((s,x,i)=>s+x*b[i],0); }
function column(m,j){ return [m[0][j],m[1][j],m[2][j]]; }

const m=rmat(rotation);
for(let i=0;i<3;i++){
  for(let j=0;j<3;j++){
    const expected=i===j?1:0;
    assert.ok(Math.abs(dot(column(m,i),column(m,j))-expected)<1e-12,
      "rmat lost orthonormality");
  }
}

const lipschitz = 1 / Math.abs(scale);
assert.ok(Math.abs(lipschitz - 0.6493506493506493) < 1e-15);

// Deterministic pair sampling: |f(a)-f(b)| <= L |a-b|.
// This is not the proof; it is a regression tripwire for implementation changes.
let seed=0x12345678;
const rand=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/2**32; };
for(let i=0;i<10000;i++){
  const a=[rand()-0.5,rand()-0.5,rand()-0.5];
  const b=[rand()-0.5,rand()-0.5,rand()-0.5];
  const d=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const df=Math.abs(field(a)-field(b));
  assert.ok(df <= lipschitz*d + 1e-12,
    `sampled Lipschitz violation: ${df} > ${lipschitz*d}`);
}

console.log("Fox fractal conservative-bound tests passed; L <=", lipschitz);

const shaderSource = await readFile(
  new URL("../src/shaders/field.wgsl", import.meta.url),
  "utf8"
);
assert.match(shaderSource, /let rawRotationPhase/);
assert.match(shaderSource, /rawRotationPhase - tau \* round\(rawRotationPhase \/ tau\)/);

assert.match(shaderSource, /fn fractalBDistance/);
assert.match(shaderSource, /fn fractalBBranchWeights/);
assert.match(shaderSource, /let weights = exp\(direction \* sharpness\)/);
assert.match(shaderSource, /fn fractalBRotationQuaternion/);
assert.match(shaderSource, /fn fractalBAlignQuaternion/);
assert.match(shaderSource, /fn fractalBRotateByQuaternion/);
assert.match(shaderSource, /let blendedRotation = normalize\(/);
assert.doesNotMatch(shaderSource, /\(p \* ma\) \* branch\.x/);
assert.doesNotMatch(shaderSource, /region\.y >= region\.x/);
assert.doesNotMatch(shaderSource, /region\.z >= region\.x/);
assert.match(shaderSource, /fn bunnyDistance/);
assert.match(shaderSource, /fn asteroidDistance/);
assert.match(shaderSource, /switch config\.sourceControl\.z/);
assert.match(shaderSource, /fieldCube/);
