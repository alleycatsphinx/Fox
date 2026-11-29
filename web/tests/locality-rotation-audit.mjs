import test from "node:test";
import assert from "node:assert/strict";
import { localityQuaternion } from "../src/particles.js";

function halton(index, base) {
  let factor = 1;
  let result = 0;
  let value = index;
  while (value > 0) {
    factor /= base;
    result += factor * (value % base);
    value = Math.floor(value / base);
  }
  return result;
}
function probeQuaternion(index) {
  const u1 = halton(index + 1, 2);
  const u2 = halton(index + 1, 3);
  const u3 = halton(index + 1, 5);
  const a = Math.sqrt(Math.max(1 - u1, 0));
  const b = Math.sqrt(Math.max(u1, 0));
  const t0 = Math.PI * 2 * u2;
  const t1 = Math.PI * 2 * u3;
  return [
    a * Math.sin(t0),
    a * Math.cos(t0),
    b * Math.sin(t1),
    b * Math.cos(t1),
  ];
}
function dot(a,b) {
  return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
}
function rotationAngle(a,b) {
  return 2 * Math.acos(Math.min(1, Math.max(0, Math.abs(dot(a,b)))));
}
function coverage(samples, probes) {
  let worst = 0;
  let total = 0;
  for (const probe of probes) {
    let best = Infinity;
    for (const sample of samples) {
      best = Math.min(best, rotationAngle(probe, sample));
    }
    worst = Math.max(worst, best);
    total += best;
  }
  return { worst, mean: total / probes.length };
}
function degrees(radians) { return radians * 180 / Math.PI; }

const sequence = Array.from({length:4096},(_,i)=>localityQuaternion(i));
const probes = Array.from({length:1024},(_,i)=>probeQuaternion(i));

test("locality quaternions remain normalized and finite",()=>{
  for(const q of sequence) {
    assert.ok(q.every(Number.isFinite));
    const norm=Math.hypot(...q);
    assert.ok(Math.abs(norm-1)<1e-12);
  }
});

test("SO3 quaternion moments converge toward uniform S3",()=>{
  const n=4096;
  const mean=[0,0,0,0];
  const second=[0,0,0,0];
  for(const q of sequence) {
    for(let k=0;k<4;k++) {
      mean[k]+=q[k]/n;
      second[k]+=q[k]*q[k]/n;
    }
  }
  for(let k=0;k<4;k++) {
    assert.ok(Math.abs(mean[k])<0.006);
    assert.ok(Math.abs(second[k]-0.25)<0.001);
  }
});

test("rotation axes are isotropic and rotation-angle marginal is correct",()=>{
  const axes=[];
  const angles=[];
  for(const original of sequence) {
    const q=original[3] < 0 ? original.map(x=>-x) : original;
    const w=Math.min(1,Math.max(-1,q[3]));
    const theta=2*Math.acos(w);
    const scale=Math.sqrt(Math.max(1-w*w,0));
    const axis=scale>1e-12
      ? [q[0]/scale,q[1]/scale,q[2]/scale]
      : [1,0,0];
    axes.push(axis);
    angles.push(theta);
  }
  const mean=[0,0,0];
  const second=[0,0,0];
  for(const axis of axes) {
    for(let k=0;k<3;k++) {
      mean[k]+=axis[k]/axes.length;
      second[k]+=axis[k]*axis[k]/axes.length;
    }
  }
  for(let k=0;k<3;k++) {
    assert.ok(Math.abs(mean[k])<0.003);
    assert.ok(Math.abs(second[k]-1/3)<0.001);
  }

  angles.sort((a,b)=>a-b);
  let ks=0;
  for(let i=0;i<angles.length;i++) {
    const empirical=(i+1)/angles.length;
    const expected=(angles[i]-Math.sin(angles[i]))/Math.PI;
    ks=Math.max(ks,Math.abs(empirical-expected));
  }
  assert.ok(ks<0.015);
  console.log("SO3 rotation-angle KS",ks.toFixed(5));
});

test("prefixes rapidly close the largest uncovered SO3 regions",()=>{
  const bounds = new Map([
    [64,60],
    [128,51],
    [256,40],
    [512,31],
    [1024,27],
    [2048,21],
    [4096,18],
  ]);
  let previous=Infinity;
  for(const [n,limitDegrees] of bounds) {
    const result=coverage(sequence.slice(0,n),probes);
    const worst=degrees(result.worst);
    assert.ok(worst <= limitDegrees, "prefix "+n+" hole "+worst.toFixed(2));
    assert.ok(result.worst <= previous + 1e-12);
    previous=result.worst;
    console.log(
      "SO3 prefix",n,
      "worst_deg",worst.toFixed(2),
      "mean_deg",degrees(result.mean).toFixed(2)
    );
  }
});

test("sliding windows do not leave large regions unvisited for long periods",()=>{
  const cases=[
    {window:32, step:16, maxHole:95},
    {window:64, step:32, maxHole:64},
    {window:128, step:64, maxHole:57},
    {window:256, step:128, maxHole:49},
  ];
  const windowProbes=probes.filter((_,i)=>i%2===0);
  for(const item of cases) {
    let worst=0;
    let worstStart=0;
    for(let start=0;start+item.window<=sequence.length;start+=item.step) {
      const result=coverage(
        sequence.slice(start,start+item.window),
        windowProbes
      );
      if(result.worst>worst) {
        worst=result.worst;
        worstStart=start;
      }
    }
    const hole=degrees(worst);
    assert.ok(
      hole <= item.maxHole,
      "window "+item.window+" hole "+hole.toFixed(2)+" at "+worstStart
    );
    console.log(
      "SO3 sliding",item.window,
      "max_hole_deg",hole.toFixed(2),
      "worst_start",worstStart
    );
  }
});

test("nearby sequence samples remain well separated in SO3",()=>{
  for(const n of [64,256,1024]) {
    let minNearest=Infinity;
    const nearest=[];
    for(let i=0;i<n;i++) {
      let best=Infinity;
      for(let j=0;j<n;j++) {
        if(i===j) continue;
        best=Math.min(best,rotationAngle(sequence[i],sequence[j]));
      }
      minNearest=Math.min(minNearest,best);
      nearest.push(best);
    }
    nearest.sort((a,b)=>a-b);
    const median=nearest[Math.floor(nearest.length/2)];
    const minLimit=n===64?15:n===256?15:8;
    const medianLimit=n===64?40:n===256?22:12;
    assert.ok(degrees(minNearest)>minLimit);
    assert.ok(degrees(median)>medianLimit);
    console.log(
      "SO3 spacing",n,
      "min_deg",degrees(minNearest).toFixed(2),
      "median_deg",degrees(median).toFixed(2)
    );
  }
});
test("long-horizon SO3 coverage remains healthy through 16384 frames",()=>{
  const longSequence=Array.from({length:16384},(_,i)=>localityQuaternion(i));
  const longProbes=probes.filter((_,i)=>i%2===0);

  for(const [n,limitDegrees] of [[8192,13],[16384,12]]) {
    const result=coverage(longSequence.slice(0,n),longProbes);
    const hole=degrees(result.worst);
    assert.ok(hole<limitDegrees,"long prefix "+n+" hole "+hole.toFixed(2));
    console.log(
      "SO3 long prefix",n,
      "worst_deg",hole.toFixed(2),
      "mean_deg",degrees(result.mean).toFixed(2)
    );
  }

  for(const [window,limitDegrees] of [[256,46],[512,35]]) {
    let worst=0;
    let worstStart=0;
    for(let start=0;start+window<=longSequence.length;start+=window) {
      const result=coverage(
        longSequence.slice(start,start+window),
        longProbes
      );
      if(result.worst>worst) {
        worst=result.worst;
        worstStart=start;
      }
    }
    const hole=degrees(worst);
    assert.ok(
      hole<limitDegrees,
      "long sliding "+window+" hole "+hole.toFixed(2)+" at "+worstStart
    );
    console.log(
      "SO3 long sliding",window,
      "max_hole_deg",hole.toFixed(2),
      "worst_start",worstStart
    );
  }
});
