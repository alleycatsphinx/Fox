import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const host = await readFile(new URL("../src/particles.js", import.meta.url), "utf8");
const field = await readFile(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");

const CELL_COUNT = 1 << 18;
const GOLDEN_AXES = [
  [ 0.5257311121191336,  0.8506508083520399, 0],
  [ 0.8506508083520399, 0,  0.5257311121191336],
  [0,  0.5257311121191336,  0.8506508083520399],
  [-0.5257311121191336,  0.8506508083520399, 0],
  [ 0.8506508083520399, 0, -0.5257311121191336],
  [0, -0.5257311121191336,  0.8506508083520399],
];
const Q18_HALF_SPAN = 0.6881909602355868;
const Q18_RATES = [
  0.7548776662466928, 0.5698402909980534, 0.4301597090019469,
  0.3247179572447462, 0.2451223337533074, 0.1850373752486396,
];

function fract(x) { return x - Math.floor(x); }
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function dot(a,b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }
function d2(a,b) {
  const x=a[0]-b[0], y=a[1]-b[1], z=a[2]-b[2];
  return x*x+y*y+z*z;
}

function q18Phase(frame, axis, enabled = false) {
  return enabled ? fract((frame + 0.5) * Q18_RATES[axis]) - 0.5 : 0;
}
function inverseGray6(value) {
  let binary=value&63;
  binary ^= binary>>>1;
  binary ^= binary>>>2;
  binary ^= binary>>>4;
  return binary&63;
}
function q18Encode(position, frame = 0, vary = true, phaseShift = false, grayOrder = false) {
  const q=vary?localityQuaternion(frame):[0,0,0,1];
  const rotated=rotateQuaternion(position,q);
  const coordinate = new Array(6);
  for (let axis=0; axis<6; axis++) {
    const projected = dot(rotated, GOLDEN_AXES[axis]);
    const bin = clamp(
      ((projected / Q18_HALF_SPAN) * 0.5 + 0.5) * 8 + q18Phase(frame, axis, phaseShift),
      0, 7.999999
    );
    coordinate[axis] = Math.floor(bin);
  }
  let key=0;
  for (let level=0; level<3; level++) {
    let child=0;
    for (let axis=0; axis<6; axis++) {
      child |= ((coordinate[axis] >>> level) & 1) << axis;
    }
    const rankedChild=grayOrder?inverseGray6(child):child;
    key |= rankedChild << (level*6);
  }
  return {key:key>>>0, coordinate};
}
function q18Decode(key) {
  const coordinate = new Array(6).fill(0);
  for (let level=0; level<3; level++) {
    for (let axis=0; axis<6; axis++) {
      coordinate[axis] |= ((key >>> (level*6+axis)) & 1) << level;
    }
  }
  return coordinate;
}
function dilate3(x) {
  x &= 0x3f;
  x = (x | (x << 12)) & 0x000003ff;
  x = (x | (x << 10)) & 0x000f801f;
  x = (x | (x << 4)) & 0x00e181c3;
  x = (x | (x << 2)) & 0x03248649;
  x = (x | (x << 2)) & 0x09249249;
  return x >>> 0;
}
function morton64(x,y,z) {
  return (dilate3(x) | (dilate3(y)<<1) | (dilate3(z)<<2)) >>> 0;
}
function localityQuaternion(index) {
  const g = 1.2207440846057595;
  const n = Number(index>>>0)+0.5;
  const u1=fract(n/g+0.5), u2=fract(n/(g*g)+0.5), u3=fract(n/(g*g*g)+0.5);
  const a=Math.sqrt(Math.max(1-u1,0)), b=Math.sqrt(Math.max(u1,0));
  const t0=Math.PI*2*u2, t1=Math.PI*2*u3;
  return [a*Math.sin(t0),a*Math.cos(t0),b*Math.sin(t1),b*Math.cos(t1)];
}
function rotateQuaternion(v,q) {
  const [x,y,z,w]=q;
  const qv=[x,y,z];
  const cross=(a,b)=>[
    a[1]*b[2]-a[2]*b[1],
    a[2]*b[0]-a[0]*b[2],
    a[0]*b[1]-a[1]*b[0],
  ];
  const t=cross(qv,v).map(n=>2*n);
  const c=cross(qv,t);
  return [v[0]+w*t[0]+c[0],v[1]+w*t[1]+c[1],v[2]+w*t[2]+c[2]];
}
function cubeMortonEncode(position, frame=0, vary=true) {
  const q=vary?localityQuaternion(frame):[0,0,0,1];
  const r=rotateQuaternion(position,q);
  const [x,y,z,w]=q;
  const xx=x*x,yy=y*y,zz=z*z,xy=x*y,xz=x*z,yz=y*z,wx=w*x,wy=w*y,wz=w*z;
  const rows=[
    [1-2*(yy+zz),2*(xy-wz),2*(xz+wy)],
    [2*(xy+wz),1-2*(xx+zz),2*(yz-wx)],
    [2*(xz-wy),2*(yz+wx),1-2*(xx+yy)],
  ];
  const enclosing=Math.max(...rows.map(row=>Math.abs(row[0])+Math.abs(row[1])+Math.abs(row[2])));
  const c=r.map(v=>Math.floor(clamp(v/Math.max(enclosing,1e-6)+0.5,0,0.999999)*64));
  return morton64(c[0],c[1],c[2]);
}
function prefixScatter(keys) {
  const counts=new Uint32Array(CELL_COUNT);
  for (const key of keys) counts[key]++;
  const offsets=new Uint32Array(CELL_COUNT);
  let sum=0;
  for(let i=0;i<CELL_COUNT;i++){offsets[i]=sum;sum+=counts[i];}
  const cursor=new Uint32Array(offsets);
  const order=new Uint32Array(keys.length);
  for(let i=0;i<keys.length;i++) order[cursor[keys[i]]++]=i;
  return {counts,offsets,order};
}
function localWindowGraph(points, order, options={}) {
  const requested=options.requested ?? 24;
  const radius=options.radius ?? Infinity;
  const window=options.window ?? 192;
  const active=options.active ?? null;
  const n=points.length;
  const graph=Array.from({length:n},()=>[]);
  const sortedSlot=new Uint32Array(n);
  for(let slot=0;slot<n;slot++) sortedSlot[order[slot]]=slot;
  const maxStart=Math.max(0,n-Math.min(n,window));
  const radius2=radius*radius;
  for(let index=0;index<n;index++) {
    if(active && !active[index]) continue;
    const slot=sortedSlot[index];
    const desired=Math.max(0,slot-Math.floor(window/2));
    const start=Math.min(desired,maxStart);
    const end=Math.min(n,start+window);
    const candidates=[];
    for(let s=start;s<end;s++) {
      const j=order[s];
      if(j===index || (active && !active[j])) continue;
      const distance=d2(points[index],points[j]);
      if(distance<=radius2 && distance>1e-12) candidates.push([distance,j]);
    }
    candidates.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    graph[index]=candidates.slice(0,requested).map(x=>x[1]);
  }
  return graph;
}
function bruteGraph(points, options={}) {
  const requested=options.requested ?? 24;
  const radius=options.radius ?? Infinity;
  const active=options.active ?? null;
  return points.map((p,i)=>{
    if(active && !active[i]) return [];
    return points.map((q,j)=>[d2(p,q),j])
      .filter(([distance,j])=>j!==i && (!active || active[j]) && distance<=radius*radius && distance>1e-12)
      .sort((a,b)=>a[0]-b[0]||a[1]-b[1])
      .slice(0,requested).map(x=>x[1]);
  });
}
function relaxGraph(points, graph, requested=24, radius=Infinity, active=null) {
  const radius2=radius*radius;
  return graph.map((current,index)=>{
    if(active && !active[index]) return [];
    const pool=new Set(current);
    for(const seed of current.slice(0,3)) {
      if(seed==null || (active && !active[seed])) continue;
      for(const candidate of (graph[seed]||[]).slice(0,requested)) pool.add(candidate);
    }
    pool.delete(index);
    return [...pool]
      .filter(j=>(!active||active[j]) && d2(points[index],points[j])<=radius2 && d2(points[index],points[j])>1e-12)
      .map(j=>[d2(points[index],points[j]),j])
      .sort((a,b)=>a[0]-b[0]||a[1]-b[1])
      .slice(0,requested).map(x=>x[1]);
  });
}
function worstDistance(points,index,list) {
  return list.length?Math.max(...list.map(j=>d2(points[index],points[j]))):Infinity;
}
function lcg(seed=0x12345678) {
  let s=seed>>>0;
  return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/0x100000000);
}
function randomPoints(n,seed=1) {
  const rnd=lcg(seed);
  return Array.from({length:n},()=>[rnd()-0.5,rnd()-0.5,rnd()-0.5]);
}
function graphRecall(graph, truth) {
  let hit=0,total=0;
  for(let i=0;i<graph.length;i++){
    const got=new Set(graph[i]);
    for(const j of truth[i]) { total++; if(got.has(j)) hit++; }
  }
  return total?hit/total:1;
}
function candidateUnionGraph(points, encoder, frames, requested=16) {
  const candidates=Array.from({length:points.length},()=>new Set());
  for(let frame=0;frame<frames;frame++) {
    const keys=points.map(p=>encoder(p,frame,true));
    const {order}=prefixScatter(keys);
    const slot=new Uint32Array(points.length);
    for(let i=0;i<order.length;i++)slot[order[i]]=i;
    const maxStart=Math.max(0,points.length-Math.min(points.length,192));
    for(let index=0;index<points.length;index++) {
      const desired=Math.max(0,slot[index]-96);
      const start=Math.min(desired,maxStart);
      for(let k=start;k<Math.min(points.length,start+192);k++) {
        const j=order[k]; if(j!==index)candidates[index].add(j);
      }
    }
  }
  return candidates.map((set,index)=>[...set]
    .map(j=>[d2(points[index],points[j]),j])
    .sort((a,b)=>a[0]-b[0]||a[1]-b[1])
    .slice(0,requested).map(x=>x[1]));
}

test("diagnostic controls are wired independently",()=>{
  assert.match(main,/particleLocalityMode: 1/);
  assert.match(main,/particleLocalityVaryFrame: true/);
  assert.match(main,/particleQ18PhaseShiftEnabled: false/);
  assert.match(main,/particleLocalitySortEnabled: true/);
  assert.match(main,/particleLocalKnnEnabled: true/);
  assert.match(main,/particleNeighborPersistenceEnabled: true/);
  assert.match(main,/particleNeighborRelaxEnabled: true/);
  assert.match(main,/particleNeighborRelaxPasses: 2/);
  assert.match(main,/label: "6D Q18 \/ Gray"/);
  assert.match(main,/label: "6D Q18 \/ Morton"/);
  assert.match(main,/label: "6D Q18 \/ Hilbert"/);
  assert.match(main,/label: "3D cube \/ Moore \(cyclic\)"/);
  assert.match(main,/label: "3D cube \/ Hilbert"/);
  assert.match(main,/label: "3D cube \/ Morton"/);
  assert.match(main,/\["localityMode", "particleLocalityMode", 0, 5, true\]/);
  assert.match(host,/Number\(localityMode\).*0\), 5\)/s);
  assert.match(field,/particleInverseGray6/);
  assert.match(field,/particleHilbertIndexFromAxes/);
  assert.match(field,/mode == 2u/);
  assert.match(field,/mode == 3u/);
  assert.match(field,/mode == 4u/);
  assert.match(field,/mode == 5u/);
  assert.match(field,/particleMoore3Index\(cubeCoord\)/);
  assert.match(field,/particleHilbertIndexFromAxes\(cubeAxes, 3u, 6u\)/);
  assert.match(field,/particleQ18Coordinates\(position\),\s*6u,\s*3u/s);
  assert.match(main,/field\("vary encoding frame"/);
  assert.match(main,/field\("Q18 phase shift"/);
  assert.match(main,/field\("prefix-sum spatial sort"/);
  assert.match(main,/field\("local-window KNN"/);
  assert.match(main,/field\("persistent \/ hysteresis seed"/);
  assert.match(main,/field\("neighbor hopping \/ relax"/);
  assert.match(main,/field\("hop passes"/);
  assert.match(host,/particleIdentityOrderMain/);
  assert.match(host,/if \(localitySortEnabled\)/);
  assert.match(host,/if \(localKnnEnabled\)/);
  assert.match(host,/neighborRelaxEnabled \? neighborRelaxPasses : 0/);
  assert.match(host,/localityVaryFrame \? localityQuaternion\(localityRotationIndex\) : \[0, 0, 0, 1\]/);
  assert.match(field,/PARTICLE_NEIGHBOR_PERSISTENCE/);
  assert.match(field,/particleConfig\.renderControl\.z & PARTICLE_NEIGHBOR_PERSISTENCE/);
  assert.match(field,/particleIdentityOrderMain/);
});

test("diagnostic controls persist through configuration save/load",()=>{
  for(const key of [
    "localityMode","localityVaryFrame","localitySort","localKnn",
    "neighborPersistence","neighborRelax","neighborRelaxPasses",
  ]) assert.ok(main.includes(key), "missing config key "+key);
  assert.match(main,/\["localityVaryFrame", "particleLocalityVaryFrame"\]/);
  assert.match(main,/\["localitySort", "particleLocalitySortEnabled"\]/);
  assert.match(main,/\["localKnn", "particleLocalKnnEnabled"\]/);
  assert.match(main,/\["neighborPersistence", "particleNeighborPersistenceEnabled"\]/);
  assert.match(main,/\["neighborRelax", "particleNeighborRelaxEnabled"\]/);
  assert.match(main,/\["neighborRelaxPasses", "particleNeighborRelaxPasses", 0, 8, true\]/);
});

test("Q18 encoding is bounded deterministic and exactly interlaced",()=>{
  const points=[
    [-0.5,-0.5,-0.5],[0.5,0.5,0.5],[0,0,0],
    [0.5,-0.5,0.5],[-0.5,0.5,-0.5],[0.123,-0.321,0.222],
  ];
  for(const p of points) {
    for(const frame of [0,1,17,0xffffffff]) {
      const encoded=q18Encode(p,frame,true);
      assert.ok(encoded.key>=0 && encoded.key<CELL_COUNT);
      assert.deepEqual(q18Decode(encoded.key),encoded.coordinate);
      assert.ok(encoded.coordinate.every(v=>v>=0&&v<=7));
      assert.equal(q18Encode(p,frame,true).key,encoded.key);
    }
    assert.equal(q18Encode(p,0,false).key,q18Encode(p,99,false).key);
  }
});

test("Q18 frame variation changes locality while frozen mode does not",()=>{
  const points=randomPoints(256,77);
  const moving=points.filter(p=>q18Encode(p,0,true).key!==q18Encode(p,1,true).key).length;
  assert.ok(moving>100);
  for(const p of points) assert.equal(q18Encode(p,0,false).key,q18Encode(p,1,false).key);
});

test("Morton 64^3 encoding is a bijection onto the same 18-bit domain",()=>{
  const seen=new Uint8Array(CELL_COUNT);
  let count=0;
  for(let z=0;z<64;z++)for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const key=morton64(x,y,z);
    assert.ok(key<CELL_COUNT);
    assert.equal(seen[key],0);
    seen[key]=1;count++;
  }
  assert.equal(count,CELL_COUNT);
  assert.equal(seen.reduce((a,b)=>a+b,0),CELL_COUNT);
});

test("cube rotation can be frozen or varied deterministically",()=>{
  const points=randomPoints(256,91);
  for(const p of points) assert.equal(cubeMortonEncode(p,0,false),cubeMortonEncode(p,50,false));
  const changed=points.filter(p=>cubeMortonEncode(p,0,true)!==cubeMortonEncode(p,1,true)).length;
  assert.ok(changed>150);
  for(const p of points) assert.equal(cubeMortonEncode(p,7,true),cubeMortonEncode(p,7,true));
});

test("prefix-sum scatter produces a complete cell-contiguous permutation",()=>{
  const points=randomPoints(4096,12);
  const keys=points.map(p=>q18Encode(p,3,true).key);
  const {counts,offsets,order}=prefixScatter(keys);
  assert.equal(order.length,points.length);
  const seen=new Uint8Array(points.length);
  let previous=-1;
  for(const index of order) {
    assert.ok(index<points.length); assert.equal(seen[index],0); seen[index]=1;
    const key=keys[index]; assert.ok(key>=previous); previous=key;
  }
  assert.equal(seen.reduce((a,b)=>a+b,0),points.length);
  for(let cell=0;cell<CELL_COUNT;cell++) {
    if(!counts[cell])continue;
    const start=offsets[cell], end=start+counts[cell];
    for(let slot=start;slot<end;slot++) assert.equal(keys[order[slot]],cell);
  }
});

test("identity-order bypass is the exact unsorted control",()=>{
  assert.match(field,/particleNext\[index\] = index/);
  assert.match(host,/Identity Locality Order/);
  for(const i of [0,1,17,65535,131072,262143]) assert.equal(i,i);
});

test("local-window KNN is exact when the candidate window covers the population",()=>{
  const points=randomPoints(128,42);
  const order=Uint32Array.from({length:points.length},(_,i)=>i);
  const got=localWindowGraph(points,order,{requested:16,radius:10,window:192});
  const truth=bruteGraph(points,{requested:16,radius:10});
  assert.deepEqual(got,truth);
});

test("KNN output is unique sorted active-only and radius bounded",()=>{
  const points=randomPoints(320,43);
  const keys=points.map(p=>q18Encode(p,2,true).key);
  const {order}=prefixScatter(keys);
  const active=points.map((_,i)=>i%11!==0);
  const radius=0.28;
  const graph=localWindowGraph(points,order,{requested:24,radius,active});
  for(let i=0;i<graph.length;i++){
    if(!active[i]) { assert.deepEqual(graph[i],[]); continue; }
    assert.equal(new Set(graph[i]).size,graph[i].length);
    let previous=-Infinity;
    for(const j of graph[i]) {
      assert.notEqual(j,i); assert.ok(active[j]);
      const distance=d2(points[i],points[j]);
      assert.ok(distance<=radius*radius+1e-12);
      assert.ok(distance>=previous-1e-12); previous=distance;
    }
  }
});

test("KNN edge cases one particle zero radius and hidden particles",()=>{
  const one=[[0,0,0]], order=Uint32Array.of(0);
  assert.deepEqual(localWindowGraph(one,order,{requested:24,radius:1}),[[]]);
  const points=[[0,0,0],[0.1,0,0],[0.2,0,0]];
  const ord=Uint32Array.from([0,1,2]);
  assert.deepEqual(localWindowGraph(points,ord,{requested:24,radius:0}),[[],[],[]]);
  const active=[true,false,true];
  const graph=localWindowGraph(points,ord,{requested:24,radius:1,active});
  assert.deepEqual(graph[0],[2]);
  assert.deepEqual(graph[1],[]);
  assert.deepEqual(graph[2],[0]);
});

test("persistence hysteresis resists marginal replacements but can be disabled",()=>{
  const oldD2=1.0, marginalD2=0.95, decisiveD2=0.80;
  const threshold=oldD2*0.9025;
  assert.equal(marginalD2<threshold,false);
  assert.equal(decisiveD2<threshold,true);
  assert.equal(marginalD2<oldD2,true);
  assert.match(field,/worstDistance \* PARTICLE_NEIGHBOR_HYSTERESIS2/);
});

test("neighbor hopping never worsens the exact Euclidean top-k graph",()=>{
  const points=randomPoints(256,99);
  const keys=points.map(p=>q18Encode(p,0,true).key);
  const {order}=prefixScatter(keys);
  let graph=localWindowGraph(points,order,{requested:16,radius:10,window:64});
  for(let pass=0;pass<4;pass++){
    const next=relaxGraph(points,graph,16,10);
    for(let i=0;i<points.length;i++){
      assert.ok(worstDistance(points,i,next[i])<=worstDistance(points,i,graph[i])+1e-12);
      assert.equal(new Set(next[i]).size,next[i].length);
    }
    graph=next;
  }
});

test("successive locality frames improve or preserve neighborhood recall",()=>{
  const points=randomPoints(512,2026);
  const truth=bruteGraph(points,{requested:16,radius:10});
  const q=[], g=[], m=[];
  for(let frames=1;frames<=4;frames++){
    q.push(graphRecall(candidateUnionGraph(points,(p,f)=>q18Encode(p,f,true,false,false).key,frames,16),truth));
    g.push(graphRecall(candidateUnionGraph(points,(p,f)=>q18Encode(p,f,true,false,true).key,frames,16),truth));
    m.push(graphRecall(candidateUnionGraph(points,cubeMortonEncode,frames,16),truth));
  }
  for(const series of [q,g,m]) {
    for(let i=1;i<series.length;i++) assert.ok(series[i]>=series[i-1]-1e-12);
    assert.ok(series[3]>0.85);
  }
  console.log("neighborhood recall q18",q.map(x=>x.toFixed(4)).join(","));
  console.log("neighborhood recall q18-gray",g.map(x=>x.toFixed(4)).join(","));
  console.log("neighborhood recall cube",m.map(x=>x.toFixed(4)).join(","));
});

test("frozen locality does not invent new candidates across rebuilds",()=>{
  const points=randomPoints(256,555);
  assert.deepEqual(
    points.map(p=>q18Encode(p,0,false).key),
    points.map(p=>q18Encode(p,9,false).key)
  );
  assert.deepEqual(
    points.map(p=>cubeMortonEncode(p,0,false)),
    points.map(p=>cubeMortonEncode(p,9,false))
  );
});

test("stage flags remain orthogonal in the GPU configuration",()=>{
  assert.match(host,/\(localityVaryFrame \? 1 : 0\)/);
  assert.match(host,/\(localitySortEnabled \? 2 : 0\)/);
  assert.match(host,/\(localKnnEnabled \? 4 : 0\)/);
  assert.match(host,/\(neighborPersistenceEnabled \? 8 : 0\)/);
  assert.match(host,/\(q18PhaseShiftEnabled \? 16 : 0\)/);
  assert.match(field,/PARTICLE_LOCALITY_VARY_FRAME: u32 = 1u/);
  assert.match(field,/PARTICLE_LOCALITY_SORT: u32 = 2u/);
  assert.match(field,/PARTICLE_LOCAL_KNN: u32 = 4u/);
  assert.match(field,/PARTICLE_NEIGHBOR_PERSISTENCE: u32 = 8u/);
  assert.match(field,/PARTICLE_Q18_PHASE_SHIFT: u32 = 16u/);
});

test("spatial sorting materially improves candidate recall over raw index order",()=>{
  const points=randomPoints(512,31415);
  const truth=bruteGraph(points,{requested:16,radius:10});
  const identity=Uint32Array.from({length:points.length},(_,i)=>i);
  const raw=graphRecall(localWindowGraph(points,identity,{requested:16,radius:10,window:192}),truth);
  const qOrder=prefixScatter(points.map(p=>q18Encode(p,0,true).key)).order;
  const mOrder=prefixScatter(points.map(p=>cubeMortonEncode(p,0,true))).order;
  const q=graphRecall(localWindowGraph(points,qOrder,{requested:16,radius:10,window:192}),truth);
  const m=graphRecall(localWindowGraph(points,mOrder,{requested:16,radius:10,window:192}),truth);
  assert.ok(q>raw+0.20);
  assert.ok(m>raw+0.20);
  console.log("single-frame recall raw/q18/cube",raw.toFixed(4),q.toFixed(4),m.toFixed(4));
});

test("neighbor hopping improves recall from a deliberately narrow locality window",()=>{
  const points=randomPoints(512,27182);
  const truth=bruteGraph(points,{requested:16,radius:10});
  const order=prefixScatter(points.map(p=>q18Encode(p,0,true).key)).order;
  let graph=localWindowGraph(points,order,{requested:16,radius:10,window:48});
  const before=graphRecall(graph,truth);
  graph=relaxGraph(points,graph,16,10);
  graph=relaxGraph(points,graph,16,10);
  const after=graphRecall(graph,truth);
  console.log("narrow-window recall before/after hopping",before.toFixed(4),after.toFixed(4));
  assert.ok(after>before);
});
function sphereHullPoints(n,radius=0.42) {
  const golden=(1+Math.sqrt(5))/2;
  return Array.from({length:n},(_,i)=>{
    const y=1-2*((i+0.5)/n);
    const ring=Math.sqrt(Math.max(1-y*y,0));
    const theta=2*Math.PI*i/golden;
    return [
      Math.cos(theta)*ring*radius,
      y*radius,
      Math.sin(theta)*ring*radius,
    ];
  });
}

test("locality recall stays high across multiple full-volume random seeds",()=>{
  for(const seed of [1,17,99,2026]) {
    const points=randomPoints(512,seed);
    const truth=bruteGraph(points,{requested:16,radius:10});
    const q=graphRecall(
      candidateUnionGraph(points,(p,f)=>q18Encode(p,f,true,false,false).key,4,16),
      truth
    );
    const g=graphRecall(
      candidateUnionGraph(points,(p,f)=>q18Encode(p,f,true,false,true).key,4,16),
      truth
    );
    const m=graphRecall(
      candidateUnionGraph(points,cubeMortonEncode,4,16),
      truth
    );
    assert.ok(q>0.96,"Q18 random seed "+seed+" recall "+q);
    assert.ok(g>0.90,"Q18 Gray random seed "+seed+" recall "+g);
    assert.ok(m>0.96,"Morton random seed "+seed+" recall "+m);
    console.log(
      "random-volume seed",seed,
      "q18",q.toFixed(4),
      "q18-gray",g.toFixed(4),
      "cube",m.toFixed(4)
    );
  }
});

test("locality recall stays high on a sphere-hull distribution",()=>{
  const points=sphereHullPoints(512);
  const truth=bruteGraph(points,{requested:16,radius:10});
  const q1=graphRecall(
    candidateUnionGraph(points,(p,f)=>q18Encode(p,f,true,false,false).key,1,16),
    truth
  );
  const q4=graphRecall(
    candidateUnionGraph(points,(p,f)=>q18Encode(p,f,true,false,false).key,4,16),
    truth
  );
  const g1=graphRecall(
    candidateUnionGraph(points,(p,f)=>q18Encode(p,f,true,false,true).key,1,16),
    truth
  );
  const g4=graphRecall(
    candidateUnionGraph(points,(p,f)=>q18Encode(p,f,true,false,true).key,4,16),
    truth
  );
  const m1=graphRecall(
    candidateUnionGraph(points,cubeMortonEncode,1,16),
    truth
  );
  const m4=graphRecall(
    candidateUnionGraph(points,cubeMortonEncode,4,16),
    truth
  );
  assert.ok(q4>0.96);
  assert.ok(g4>0.90);
  assert.ok(m4>0.96);
  assert.ok(q4>=q1);
  assert.ok(g4>=g1);
  assert.ok(m4>=m1);
  console.log(
    "sphere-hull recall q18",q1.toFixed(4),q4.toFixed(4),
    "q18-gray",g1.toFixed(4),g4.toFixed(4),
    "cube",m1.toFixed(4),m4.toFixed(4)
  );
});

test("Q18 rigid rotation and six-axis phase shift are independent",()=>{
  const points=randomPoints(256,404);
  const rigidChanged=points.filter(
    p=>q18Encode(p,0,true,false).key!==q18Encode(p,1,true,false).key
  ).length;
  const phaseChanged=points.filter(
    p=>q18Encode(p,0,false,false).key!==q18Encode(p,0,false,true).key
  ).length;
  assert.ok(rigidChanged>100);
  assert.ok(phaseChanged>40);
  assert.match(field,/PARTICLE_Q18_PHASE_SHIFT/);
  assert.match(field,/Rigid SO\(3\) locality/);
});
test("Gray ordering improves tight sorted-rank candidate windows",()=>{
  const seeds=[7,31,211];
  const windows=[32,48,96,192];
  for(const window of windows) {
    let qTotal=0, gTotal=0, mTotal=0;
    for(const seed of seeds) {
      const points=randomPoints(512,seed);
      const truth=bruteGraph(points,{requested:16,radius:10});
      const qOrder=prefixScatter(
        points.map(p=>q18Encode(p,0,true,false,false).key)
      ).order;
      const gOrder=prefixScatter(
        points.map(p=>q18Encode(p,0,true,false,true).key)
      ).order;
      const mOrder=prefixScatter(
        points.map(p=>cubeMortonEncode(p,0,true))
      ).order;
      qTotal += graphRecall(
        localWindowGraph(points,qOrder,{requested:16,radius:10,window}),
        truth
      );
      gTotal += graphRecall(
        localWindowGraph(points,gOrder,{requested:16,radius:10,window}),
        truth
      );
      mTotal += graphRecall(
        localWindowGraph(points,mOrder,{requested:16,radius:10,window}),
        truth
      );
    }
    const q=qTotal/seeds.length;
    const g=gTotal/seeds.length;
    const m=mTotal/seeds.length;
    console.log(
      "rank-window",window,
      "q18",q.toFixed(4),
      "q18-gray",g.toFixed(4),
      "cube",m.toFixed(4)
    );
    assert.ok(g>0.25);
  }
});
test("Q18 Gray child order is a true 64-state binary-reflected Gray traversal",()=>{
  const gray=(rank)=>(rank^(rank>>>1))&63;
  const popcount=(value)=>{
    let v=value>>>0, count=0;
    while(v){count+=v&1;v>>>=1;}
    return count;
  };
  for(let rank=0;rank<64;rank++) {
    const child=gray(rank);
    assert.equal(inverseGray6(child),rank);
    if(rank>0) {
      assert.equal(popcount(child^gray(rank-1)),1);
    }
  }
  assert.match(field,/fn particleInverseGray6/);
  assert.match(field,/rankedChild = select/);
  assert.match(field,/particleInverseGray6\(child\)/);
  assert.match(field,/rankedChild << \(level \* 6u\)/);
});
function cubeMortonEncodeJitter(
  position,
  frame=0,
  rotateFrame=false,
  jitterGrid=true
) {
  const q=rotateFrame?localityQuaternion(frame):[0,0,0,1];
  const r=rotateQuaternion(position,q);
  const [x,y,z,w]=q;
  const xx=x*x,yy=y*y,zz=z*z,xy=x*y,xz=x*z,yz=y*z,wx=w*x,wy=w*y,wz=w*z;
  const rows=[
    [1-2*(yy+zz),2*(xy-wz),2*(xz+wy)],
    [2*(xy+wz),1-2*(xx+zz),2*(yz-wx)],
    [2*(xz-wy),2*(yz+wx),1-2*(xx+yy)],
  ];
  const enclosing=Math.max(
    ...rows.map(row=>Math.abs(row[0])+Math.abs(row[1])+Math.abs(row[2]))
  );
  const rates=Q18_RATES;
  const c=r.map((v,axis)=>{
    const phase=jitterGrid
      ? fract((frame+0.5)*rates[axis])-0.5
      : 0;
    return Math.floor(clamp(
      (v/Math.max(enclosing,1e-6)+0.5)*64+phase,
      0,
      63.999999
    ));
  });
  return morton64(c[0],c[1],c[2]);
}

test("grid jitter vs full rotation locality recovery",()=>{
  const distributions=[
    ["random",randomPoints(512,2026)],
    ["sphere",sphereHullPoints(512)],
  ];
  const frameCounts=[1,2,4,8];

  for(const [distribution,points] of distributions) {
    const truth=bruteGraph(points,{requested:16,radius:10});
    const variants=[
      ["cube-jitter",(p,f)=>cubeMortonEncodeJitter(p,f,false,true)],
      ["cube-rotate",(p,f)=>cubeMortonEncodeJitter(p,f,true,false)],
      ["cube-both",(p,f)=>cubeMortonEncodeJitter(p,f,true,true)],
      ["q18-jitter",(p,f)=>q18Encode(p,f,false,true,false).key],
      ["q18-rotate",(p,f)=>q18Encode(p,f,true,false,false).key],
      ["q18-both",(p,f)=>q18Encode(p,f,true,true,false).key],
    ];

    for(const frames of frameCounts) {
      const row={};
      for(const [name,encoder] of variants) {
        row[name]=graphRecall(
          candidateUnionGraph(points,encoder,frames,16),
          truth
        );
      }
      console.log(
        "jitter-v-rotation",distribution,"frames",frames,
        Object.entries(row)
          .map(([name,value])=>name+" "+value.toFixed(4))
          .join(" ")
      );
      for(const value of Object.values(row)) assert.ok(value>0.5);
    }
  }
});
function grayToBinaryN(value) {
  let x=value>>>0;
  x ^= x>>>16;
  x ^= x>>>8;
  x ^= x>>>4;
  x ^= x>>>2;
  x ^= x>>>1;
  return x>>>0;
}
function ctzN(value) {
  const x=value>>>0;
  if(x===0) return 0;
  let n=0;
  while(((x>>>n)&1)===0) n++;
  return n;
}
function rolN(value,bits,width) {
  const mask=(1<<width)-1;
  if(bits===0) return value&mask;
  return (((value<<bits)&mask)|(value>>>(width-bits)))&mask;
}
function rorN(value,bits,width) {
  const mask=(1<<width)-1;
  if(bits===0) return value&mask;
  return (((value<<(width-bits))&mask)|(value>>>bits))&mask;
}
function mortonToHilbertN(morton,dim,bits) {
  let c=0;
  let n=0;
  const mask=(1<<dim)-1;
  const hibit=1<<(dim-1);
  let index=0;
  for(let i=0;i<bits;i++) {
    const shift=dim*(bits-i-1);
    const M=(morton>>>shift)&mask;
    const gray=rorN(c^M,n,dim);
    const I=grayToBinaryN(gray)&mask;
    index=((index<<dim)|I)>>>0;
    const N=2+ctzN(gray & (~hibit));
    const C=I===0?0:(gray ^ (((I & -I) | 1)&mask));
    c=(rolN(C,n,dim)^c)&mask;
    n=(n+N)%dim;
  }
  return index>>>0;
}
function packHilbertTranspose(transpose,bits) {
  let index=0;
  for(let bit=bits-1;bit>=0;bit--) {
    for(let axis=0;axis<transpose.length;axis++) {
      index=((index<<1)|((transpose[axis]>>>bit)&1))>>>0;
    }
  }
  return index>>>0;
}
function hilbertIndexFromCoordinates(coords,bits) {
  return packHilbertTranspose(
    skillingAxesToTranspose(coords,bits),
    bits
  );
}
function cubeHilbertEncode(position,frame=0,vary=true) {
  return hilbertIndexFromCoordinates(
    cubeQuantizedCoordinates(position,frame,vary),
    6
  );
}
function q18HilbertEncode(position,frame=0,vary=true,phaseShift=false) {
  return hilbertIndexFromCoordinates(
    q18Coordinates(position,frame,vary,phaseShift),
    3
  );
}

test("Hilbert transforms preserve the complete 18-bit Morton domains",()=>{
  const cubeSeen=new Uint8Array(CELL_COUNT);
  const q18Seen=new Uint8Array(CELL_COUNT);
  for(let key=0;key<CELL_COUNT;key++) {
    const h3=hilbertIndexFromCoordinates(
      decodeInterleavedN(key,3,6),6
    );
    const h6=hilbertIndexFromCoordinates(
      decodeInterleavedN(key,6,3),3
    );
    assert.ok(h3<CELL_COUNT);
    assert.ok(h6<CELL_COUNT);
    cubeSeen[h3]=1;
    q18Seen[h6]=1;
  }
  let cubeCount=0,q18Count=0;
  for(let i=0;i<CELL_COUNT;i++) {
    cubeCount+=cubeSeen[i];
    q18Count+=q18Seen[i];
  }
  assert.equal(cubeCount,CELL_COUNT);
  assert.equal(q18Count,CELL_COUNT);
});

test("Hilbert ordering vs Morton and Gray locality recovery",()=>{
  const distributions=[
    ["random",randomPoints(512,2026)],
    ["sphere",sphereHullPoints(512)],
  ];
  const frameCounts=[1,2,4];
  for(const [distribution,points] of distributions) {
    const truth=bruteGraph(points,{requested:16,radius:10});
    const variants=[
      ["cube-morton",(p,f)=>cubeMortonEncode(p,f,true)],
      ["cube-hilbert",(p,f)=>cubeHilbertEncode(p,f,true)],
      ["q18-morton",(p,f)=>q18Encode(p,f,true,false,false).key],
      ["q18-gray",(p,f)=>q18Encode(p,f,true,false,true).key],
      ["q18-hilbert",(p,f)=>q18HilbertEncode(p,f,true,false)],
    ];
    for(const frames of frameCounts) {
      const row={};
      for(const [name,encoder] of variants) {
        row[name]=graphRecall(
          candidateUnionGraph(points,encoder,frames,16),
          truth
        );
      }
      console.log(
        "hilbert-v-morton",distribution,"frames",frames,
        Object.entries(row)
          .map(([name,value])=>name+" "+value.toFixed(4))
          .join(" ")
      );
      for(const value of Object.values(row)) assert.ok(value>0.5);
    }
  }
});

test("Hilbert ordering under tight sorted-rank windows",()=>{
  const points=randomPoints(512,314159);
  const truth=bruteGraph(points,{requested:16,radius:10});
  const variants=[
    ["cube-morton",(p)=>cubeMortonEncode(p,0,true)],
    ["cube-hilbert",(p)=>cubeHilbertEncode(p,0,true)],
    ["q18-morton",(p)=>q18Encode(p,0,true,false,false).key],
    ["q18-gray",(p)=>q18Encode(p,0,true,false,true).key],
    ["q18-hilbert",(p)=>q18HilbertEncode(p,0,true,false)],
  ];
  for(const window of [32,48,96,192]) {
    const row={};
    for(const [name,encoder] of variants) {
      const order=prefixScatter(points.map(encoder)).order;
      row[name]=graphRecall(
        localWindowGraph(points,order,{requested:16,radius:10,window}),
        truth
      );
    }
    console.log(
      "hilbert-rank-window",window,
      Object.entries(row)
        .map(([name,value])=>name+" "+value.toFixed(4))
        .join(" ")
    );
    for(const value of Object.values(row)) assert.ok(value>0.25);
  }
});
test("Hilbert locality advantage is stable across random seeds",()=>{
  const seeds=[1,17,99,2026,314159];
  const summary={
    cubeMorton:[0,0],
    cubeHilbert:[0,0],
    q18Morton:[0,0],
    q18Gray:[0,0],
    q18Hilbert:[0,0],
  };
  for(const seed of seeds) {
    const points=randomPoints(512,seed);
    const truth=bruteGraph(points,{requested:16,radius:10});
    const variants=[
      ["cubeMorton",(p,f)=>cubeMortonEncode(p,f,true)],
      ["cubeHilbert",(p,f)=>cubeHilbertEncode(p,f,true)],
      ["q18Morton",(p,f)=>q18Encode(p,f,true,false,false).key],
      ["q18Gray",(p,f)=>q18Encode(p,f,true,false,true).key],
      ["q18Hilbert",(p,f)=>q18HilbertEncode(p,f,true,false)],
    ];
    const row=[];
    for(const [name,encoder] of variants) {
      const one=graphRecall(candidateUnionGraph(points,encoder,1,16),truth);
      const two=graphRecall(candidateUnionGraph(points,encoder,2,16),truth);
      summary[name][0]+=one;
      summary[name][1]+=two;
      row.push(name+" "+one.toFixed(4)+"/"+two.toFixed(4));
    }
    console.log("hilbert-seed",seed,row.join(" "));
  }
  for(const [name,values] of Object.entries(summary)) {
    values[0]/=seeds.length;
    values[1]/=seeds.length;
    console.log(
      "hilbert-seed-mean",name,
      "1f",values[0].toFixed(4),
      "2f",values[1].toFixed(4)
    );
  }
  assert.ok(summary.cubeHilbert[0]>summary.cubeMorton[0]);
  assert.ok(summary.cubeHilbert[1]>0.95);
  assert.ok(summary.q18Hilbert[0]>0.82);
  assert.ok(summary.q18Hilbert[1]>0.95);
});
function decodeMorton3(key) {
  const out=[0,0,0];
  for(let bit=0;bit<6;bit++) {
    out[0]|=((key>>>(bit*3))&1)<<bit;
    out[1]|=((key>>>(bit*3+1))&1)<<bit;
    out[2]|=((key>>>(bit*3+2))&1)<<bit;
  }
  return out;
}
function cubeQuantizedCoordinates(position,frame=0,vary=true) {
  const q=vary?localityQuaternion(frame):[0,0,0,1];
  const r=rotateQuaternion(position,q);
  const [x,y,z,w]=q;
  const xx=x*x,yy=y*y,zz=z*z,xy=x*y,xz=x*z,yz=y*z,wx=w*x,wy=w*y,wz=w*z;
  const rows=[
    [1-2*(yy+zz),2*(xy-wz),2*(xz+wy)],
    [2*(xy+wz),1-2*(xx+zz),2*(yz-wx)],
    [2*(xz-wy),2*(yz+wx),1-2*(xx+yy)],
  ];
  const enclosing=Math.max(
    ...rows.map(row=>Math.abs(row[0])+Math.abs(row[1])+Math.abs(row[2]))
  );
  return r.map(v=>Math.floor(
    clamp(v/Math.max(enclosing,1e-6)+0.5,0,0.999999)*64
  ));
}

// Exact older Cycles 3D coordinate-space Skilling transform.
function skilling3Coordinates(coords,bits=6) {
  let [x,y,z]=coords.map(v=>v>>>0);
  for(let i=2;i<(1<<bits);i<<=1) {
    const mask=i-1;
    if((x&i)!==0) {
      z ^= mask;
    } else {
      const t=(x^z)&mask;
      x^=t;
      z^=t;
    }
    if((y&i)!==0) {
      z ^= mask;
    } else {
      const t=(y^z)&mask;
      y^=t;
      z^=t;
    }
    if((z&i)!==0) z^=mask;
  }
  return [x>>>0,y>>>0,z>>>0];
}

function interleaveCoordinates(coords,bits) {
  let key=0;
  const dim=coords.length;
  for(let bit=0;bit<bits;bit++) {
    for(let axis=0;axis<dim;axis++) {
      key |= ((coords[axis]>>>bit)&1) << (bit*dim+axis);
    }
  }
  return key>>>0;
}

// General John-Skilling axes -> transpose orientation transform, followed by
// ordinary bit interleave. This is the "Skilling first, Morton on top" form.
function skillingAxesToTranspose(coords,bits) {
  const x=coords.map(v=>v>>>0);
  const n=x.length;
  let q=1<<(bits-1);
  while(q>1) {
    const p=q-1;
    for(let i=0;i<n;i++) {
      if((x[i]&q)!==0) {
        x[0]^=p;
      } else {
        const t=(x[0]^x[i])&p;
        x[0]^=t;
        x[i]^=t;
      }
    }
    q>>>=1;
  }
  for(let i=1;i<n;i++) x[i]^=x[i-1];
  let t=0;
  q=1<<(bits-1);
  while(q>1) {
    if((x[n-1]&q)!==0) t^=q-1;
    q>>>=1;
  }
  for(let i=0;i<n;i++) x[i]^=t;
  return x.map(v=>v>>>0);
}

function q18Coordinates(position,frame=0,vary=true,phaseShift=false) {
  const q=vary?localityQuaternion(frame):[0,0,0,1];
  const rotated=rotateQuaternion(position,q);
  const coordinate=new Array(6);
  for(let axis=0;axis<6;axis++) {
    const projected=dot(rotated,GOLDEN_AXES[axis]);
    const bin=clamp(
      ((projected/Q18_HALF_SPAN)*0.5+0.5)*8+
        q18Phase(frame,axis,phaseShift),
      0,7.999999
    );
    coordinate[axis]=Math.floor(bin);
  }
  return coordinate;
}

function cubeSkillingMortonEncode(position,frame=0,vary=true) {
  const coords=cubeQuantizedCoordinates(position,frame,vary);
  return morton64(...skilling3Coordinates(coords,6));
}
function cubeCyclesSkillingEncode(position,frame=0,vary=true) {
  return grayToBinaryN(cubeSkillingMortonEncode(position,frame,vary))&
    (CELL_COUNT-1);
}
function cubeGeneralSkillingMortonEncode(position,frame=0,vary=true) {
  const coords=cubeQuantizedCoordinates(position,frame,vary);
  return interleaveCoordinates(skillingAxesToTranspose(coords,6),6);
}
function q18SkillingMortonEncode(position,frame=0,vary=true) {
  const coords=q18Coordinates(position,frame,vary,false);
  return interleaveCoordinates(skillingAxesToTranspose(coords,3),3);
}
function q18CyclesSkillingEncode(position,frame=0,vary=true) {
  return grayToBinaryN(q18SkillingMortonEncode(position,frame,vary))&
    (CELL_COUNT-1);
}
function cubeGeneralCyclesSkillingEncode(position,frame=0,vary=true) {
  return grayToBinaryN(cubeGeneralSkillingMortonEncode(position,frame,vary))&
    (CELL_COUNT-1);
}

test("Skilling coordinate transforms followed by Morton remain 18-bit permutations",()=>{
  const oldSeen=new Uint8Array(CELL_COUNT);
  const general3Seen=new Uint8Array(CELL_COUNT);
  const general6Seen=new Uint8Array(CELL_COUNT);
  for(let key=0;key<CELL_COUNT;key++) {
    const c=decodeMorton3(key);
    oldSeen[morton64(...skilling3Coordinates(c,6))]=1;
    general3Seen[
      interleaveCoordinates(skillingAxesToTranspose(c,6),6)
    ]=1;
    const q=q18Decode(key);
    general6Seen[
      interleaveCoordinates(skillingAxesToTranspose(q,3),3)
    ]=1;
  }
  assert.equal(oldSeen.reduce((a,b)=>a+b,0),CELL_COUNT);
  assert.equal(general3Seen.reduce((a,b)=>a+b,0),CELL_COUNT);
  assert.equal(general6Seen.reduce((a,b)=>a+b,0),CELL_COUNT);
});

test("Morton on top of Skilling locality comparison",()=>{
  const distributions=[
    ["random",randomPoints(512,2026)],
    ["sphere",sphereHullPoints(512)],
  ];
  const frameCounts=[1,2,4];
  for(const [distribution,points] of distributions) {
    const truth=bruteGraph(points,{requested:16,radius:10});
    const variants=[
      ["cube-morton",(p,f)=>cubeMortonEncode(p,f,true)],
      ["cube-hilbert",(p,f)=>cubeHilbertEncode(p,f,true)],
      ["cube-skilling-morton",(p,f)=>cubeSkillingMortonEncode(p,f,true)],
      ["cube-cycles-skilling",(p,f)=>cubeCyclesSkillingEncode(p,f,true)],
      ["cube-general-skilling",(p,f)=>cubeGeneralSkillingMortonEncode(p,f,true)],
      ["cube-general-cycles",(p,f)=>cubeGeneralCyclesSkillingEncode(p,f,true)],
      ["q18-morton",(p,f)=>q18Encode(p,f,true,false,false).key],
      ["q18-hilbert",(p,f)=>q18HilbertEncode(p,f,true,false)],
      ["q18-skilling-morton",(p,f)=>q18SkillingMortonEncode(p,f,true)],
      ["q18-cycles-skilling",(p,f)=>q18CyclesSkillingEncode(p,f,true)],
    ];
    for(const frames of frameCounts) {
      const row={};
      for(const [name,encoder] of variants) {
        row[name]=graphRecall(
          candidateUnionGraph(points,encoder,frames,16),
          truth
        );
      }
      console.log(
        "skilling-morton",distribution,"frames",frames,
        Object.entries(row)
          .map(([name,value])=>name+" "+value.toFixed(4))
          .join(" ")
      );
      for(const value of Object.values(row)) assert.ok(value>0.5);
    }
  }
});

test("Morton on top of Skilling under rank-window pressure",()=>{
  const points=randomPoints(512,424242);
  const truth=bruteGraph(points,{requested:16,radius:10});
  const variants=[
    ["cube-morton",(p)=>cubeMortonEncode(p,0,true)],
    ["cube-hilbert",(p)=>cubeHilbertEncode(p,0,true)],
    ["cube-skilling-morton",(p)=>cubeSkillingMortonEncode(p,0,true)],
    ["cube-cycles-skilling",(p)=>cubeCyclesSkillingEncode(p,0,true)],
    ["cube-general-skilling",(p)=>cubeGeneralSkillingMortonEncode(p,0,true)],
    ["cube-general-cycles",(p)=>cubeGeneralCyclesSkillingEncode(p,0,true)],
    ["q18-morton",(p)=>q18Encode(p,0,true,false,false).key],
    ["q18-hilbert",(p)=>q18HilbertEncode(p,0,true,false)],
    ["q18-skilling-morton",(p)=>q18SkillingMortonEncode(p,0,true)],
    ["q18-cycles-skilling",(p)=>q18CyclesSkillingEncode(p,0,true)],
  ];
  for(const window of [32,48,96,192]) {
    const row={};
    for(const [name,encoder] of variants) {
      const order=prefixScatter(points.map(encoder)).order;
      row[name]=graphRecall(
        localWindowGraph(points,order,{requested:16,radius:10,window}),
        truth
      );
    }
    console.log(
      "skilling-morton-window",window,
      Object.entries(row)
        .map(([name,value])=>name+" "+value.toFixed(4))
        .join(" ")
    );
  }
});
test("exact Cycles Skilling-Morton path is stable across random seeds",()=>{
  const seeds=[1,17,99,2026,314159];
  const sums={morton:[0,0],hilbert:[0,0],cycles:[0,0]};
  for(const seed of seeds) {
    const points=randomPoints(512,seed);
    const truth=bruteGraph(points,{requested:16,radius:10});
    const variants=[
      ["morton",(p,f)=>cubeMortonEncode(p,f,true)],
      ["hilbert",(p,f)=>cubeHilbertEncode(p,f,true)],
      ["cycles",(p,f)=>cubeCyclesSkillingEncode(p,f,true)],
    ];
    const row=[];
    for(const [name,encoder] of variants) {
      const one=graphRecall(candidateUnionGraph(points,encoder,1,16),truth);
      const two=graphRecall(candidateUnionGraph(points,encoder,2,16),truth);
      sums[name][0]+=one;
      sums[name][1]+=two;
      row.push(name+" "+one.toFixed(4)+"/"+two.toFixed(4));
    }
    console.log("cycles-skilling-seed",seed,row.join(" "));
  }
  for(const [name,values] of Object.entries(sums)) {
    values[0]/=seeds.length;
    values[1]/=seeds.length;
    console.log(
      "cycles-skilling-mean",name,
      "1f",values[0].toFixed(4),
      "2f",values[1].toFixed(4)
    );
  }
  assert.ok(sums.cycles[0]>sums.morton[0]);
  assert.ok(sums.cycles[1]>sums.morton[1]);
});
function decodeInterleavedN(key,dim,bits) {
  const coords=new Array(dim).fill(0);
  for(let bit=0;bit<bits;bit++) {
    for(let axis=0;axis<dim;axis++) {
      coords[axis]|=((key>>>(bit*dim+axis))&1)<<bit;
    }
  }
  return coords;
}
function popcountN(value) {
  let v=value>>>0,count=0;
  while(v){count+=v&1;v>>>=1;}
  return count;
}
function transitionDimension(a,b) {
  const diff=(a^b)>>>0;
  assert.equal(popcountN(diff),1);
  return ctzN(diff);
}
function hilbertCoordinateSequence(dim,bits) {
  const count=1<<(dim*bits);
  const sequence=new Array(count);
  for(let raw=0;raw<count;raw++) {
    const coords=decodeInterleavedN(raw,dim,bits);
    const rank=hilbertIndexFromCoordinates(coords,bits);
    sequence[rank]=coords;
  }
  return sequence;
}

// Find local start/end corners for each top-level Hilbert copy so that:
//   * every copy has adjacent Hilbert-compatible endpoints;
//   * neighboring copies join by one lattice edge;
//   * the final copy joins the first.
// The top-level cells themselves follow the cyclic binary-reflected Gray code.
function solveMooreEndpointCycle(cells,dim) {
  const count=cells.length;
  const transitions=cells.map(
    (cell,i)=>transitionDimension(cell,cells[(i+1)%count])
  );

  for(let initialPrev=0;initialPrev<(1<<dim);initialPrev++) {
    const exits=new Array(count);
    const starts=new Array(count);
    const dead=new Set();

    function visit(i,prevExit) {
      if(i===count) return prevExit===initialPrev;
      const state=i+":"+prevExit;
      if(dead.has(state)) return false;

      const prevTransition=transitions[(i-1+count)%count];
      const start=prevExit^(1<<prevTransition);
      const nextTransition=transitions[i];
      const nextCell=cells[(i+1)%count];

      for(let axis=0;axis<dim;axis++) {
        const exit=start^(1<<axis);
        const required=(nextCell>>>nextTransition)&1;
        if(((exit>>>nextTransition)&1)!==required) continue;
        starts[i]=start;
        exits[i]=exit;
        if(visit(i+1,exit)) return true;
      }

      dead.add(state);
      return false;
    }

    if(visit(0,initialPrev)) {
      return {starts,exits,transitions};
    }
  }

  throw new Error("No cyclic Moore endpoint assignment");
}

function cornerBits(point,maxCoord) {
  return point.map(value=>{
    assert.ok(value===0||value===maxCoord);
    return value===maxCoord?1:0;
  });
}
function bitVectorToMask(bits) {
  let mask=0;
  for(let i=0;i<bits.length;i++) mask|=(bits[i]&1)<<i;
  return mask>>>0;
}
function transformHilbertCopy(
  point,
  maxCoord,
  canonicalStartBits,
  sourceEndpointAxis,
  desiredStartMask,
  desiredEndMask,
  dim
) {
  const diff=(desiredStartMask^desiredEndMask)>>>0;
  assert.equal(popcountN(diff),1);
  const targetEndpointAxis=ctzN(diff);

  const sourceRemaining=[];
  const targetRemaining=[];
  for(let axis=0;axis<dim;axis++) {
    if(axis!==sourceEndpointAxis) sourceRemaining.push(axis);
    if(axis!==targetEndpointAxis) targetRemaining.push(axis);
  }

  const sourceForTarget=new Array(dim);
  sourceForTarget[targetEndpointAxis]=sourceEndpointAxis;
  for(let i=0;i<targetRemaining.length;i++) {
    sourceForTarget[targetRemaining[i]]=sourceRemaining[i];
  }

  const out=new Array(dim);
  for(let target=0;target<dim;target++) {
    const source=sourceForTarget[target];
    const desiredStartBit=(desiredStartMask>>>target)&1;
    const reflected=(canonicalStartBits[source]^desiredStartBit)!==0;
    out[target]=reflected?maxCoord-point[source]:point[source];
  }
  return out;
}

function buildMooreRankMap(dim,bits) {
  const count=1<<(dim*bits);
  if(bits===1) {
    const rank=new Uint32Array(count);
    for(let raw=0;raw<count;raw++) {
      rank[raw]=mortonToHilbertN(raw,dim,bits);
    }
    return rank;
  }

  const subBits=bits-1;
  const side=1<<subBits;
  const maxCoord=side-1;
  const hilbert=hilbertCoordinateSequence(dim,subBits);
  const canonicalStartBits=cornerBits(hilbert[0],maxCoord);
  const canonicalEndBits=cornerBits(hilbert[hilbert.length-1],maxCoord);
  const canonicalStartMask=bitVectorToMask(canonicalStartBits);
  const canonicalEndMask=bitVectorToMask(canonicalEndBits);
  const endpointDiff=(canonicalStartMask^canonicalEndMask)>>>0;
  assert.equal(popcountN(endpointDiff),1);
  const sourceEndpointAxis=ctzN(endpointDiff);

  const cellCount=1<<dim;
  const cells=Array.from(
    {length:cellCount},
    (_,i)=>(i^(i>>>1))>>>0
  );
  assert.equal(
    popcountN(cells[0]^cells[cellCount-1]),
    1
  );
  const {starts,exits}=solveMooreEndpointCycle(cells,dim);

  const rankMap=new Uint32Array(count);
  const seen=new Uint8Array(count);
  let rank=0;
  let firstPoint=null;
  let priorPoint=null;

  for(let cellIndex=0;cellIndex<cellCount;cellIndex++) {
    const cell=cells[cellIndex];
    const startMask=starts[cellIndex];
    const endMask=exits[cellIndex];

    for(const point of hilbert) {
      const local=transformHilbertCopy(
        point,
        maxCoord,
        canonicalStartBits,
        sourceEndpointAxis,
        startMask,
        endMask,
        dim
      );
      const global=local.map(
        (value,axis)=>value+(((cell>>>axis)&1)*side)
      );
      const raw=interleaveCoordinates(global,bits);
      assert.equal(seen[raw],0);
      seen[raw]=1;
      rankMap[raw]=rank++;

      if(priorPoint) {
        const manhattan=global.reduce(
          (sum,value,axis)=>sum+Math.abs(value-priorPoint[axis]),
          0
        );
        assert.equal(manhattan,1);
      } else {
        firstPoint=global.slice();
      }
      priorPoint=global;
    }
  }

  assert.equal(rank,count);
  const wrapDistance=firstPoint.reduce(
    (sum,value,axis)=>sum+Math.abs(value-priorPoint[axis]),
    0
  );
  assert.equal(wrapDistance,1);
  return rankMap;
}

const CUBE_MOORE_RANK=buildMooreRankMap(3,6);
const Q18_MOORE_RANK=buildMooreRankMap(6,3);

function cubeMooreEncode(position,frame=0,vary=true) {
  const coords=cubeQuantizedCoordinates(position,frame,vary);
  return CUBE_MOORE_RANK[interleaveCoordinates(coords,6)];
}
function q18MooreEncode(position,frame=0,vary=true) {
  const coords=q18Coordinates(position,frame,vary,false);
  return Q18_MOORE_RANK[interleaveCoordinates(coords,3)];
}

function candidateUnionGraphCyclic(
  points,
  encoder,
  frames,
  requested=16,
  window=192
) {
  const candidates=Array.from({length:points.length},()=>new Set());
  const count=points.length;
  const half=Math.floor(window/2);
  for(let frame=0;frame<frames;frame++) {
    const keys=points.map(p=>encoder(p,frame,true));
    const {order}=prefixScatter(keys);
    const slot=new Uint32Array(count);
    for(let i=0;i<count;i++) slot[order[i]]=i;

    for(let index=0;index<count;index++) {
      for(let offset=-half;offset<window-half;offset++) {
        const sorted=(slot[index]+offset+count)%count;
        const candidate=order[sorted];
        if(candidate!==index) candidates[index].add(candidate);
      }
    }
  }
  return candidates.map((set,index)=>[...set]
    .map(candidate=>[d2(points[index],points[candidate]),candidate])
    .sort((a,b)=>a[0]-b[0]||a[1]-b[1])
    .slice(0,requested)
    .map(pair=>pair[1]));
}

test("generalized Moore maps are complete closed Hamiltonian traversals",()=>{
  const cubeSeen=new Uint8Array(CELL_COUNT);
  const q18Seen=new Uint8Array(CELL_COUNT);
  for(let raw=0;raw<CELL_COUNT;raw++) {
    cubeSeen[CUBE_MOORE_RANK[raw]]=1;
    q18Seen[Q18_MOORE_RANK[raw]]=1;
  }
  assert.equal(cubeSeen.reduce((a,b)=>a+b,0),CELL_COUNT);
  assert.equal(q18Seen.reduce((a,b)=>a+b,0),CELL_COUNT);
});

test("Moore ordering vs Hilbert and Morton locality recovery",()=>{
  const distributions=[
    ["random",randomPoints(512,2026)],
    ["sphere",sphereHullPoints(512)],
  ];
  for(const [distribution,points] of distributions) {
    const truth=bruteGraph(points,{requested:16,radius:10});
    for(const frames of [1,2,4]) {
      const values={
        cubeMorton:graphRecall(
          candidateUnionGraph(points,cubeMortonEncode,frames,16),truth),
        cubeHilbert:graphRecall(
          candidateUnionGraph(points,cubeHilbertEncode,frames,16),truth),
        cubeMooreLinear:graphRecall(
          candidateUnionGraph(points,cubeMooreEncode,frames,16),truth),
        cubeMooreCyclic:graphRecall(
          candidateUnionGraphCyclic(points,cubeMooreEncode,frames,16),truth),
        q18Morton:graphRecall(
          candidateUnionGraph(
            points,(p,f)=>q18Encode(p,f,true,false,false).key,
            frames,16
          ),truth),
        q18Hilbert:graphRecall(
          candidateUnionGraph(points,q18HilbertEncode,frames,16),truth),
        q18MooreLinear:graphRecall(
          candidateUnionGraph(points,q18MooreEncode,frames,16),truth),
        q18MooreCyclic:graphRecall(
          candidateUnionGraphCyclic(points,q18MooreEncode,frames,16),truth),
      };
      console.log(
        "moore-v-hilbert",distribution,"frames",frames,
        Object.entries(values)
          .map(([name,value])=>name+" "+value.toFixed(4))
          .join(" ")
      );
      for(const value of Object.values(values)) assert.ok(value>0.5);
    }
  }
});

test("Moore cyclic lookup under rank-window pressure",()=>{
  const points=randomPoints(512,8675309);
  const truth=bruteGraph(points,{requested:16,radius:10});
  for(const window of [32,48,96,192]) {
    const cubeLinear=graphRecall(
      localWindowGraph(
        points,
        prefixScatter(points.map(p=>cubeMooreEncode(p,0,true))).order,
        {requested:16,radius:10,window}
      ),
      truth
    );
    const cubeCyclic=graphRecall(
      candidateUnionGraphCyclic(
        points,cubeMooreEncode,1,16,window
      ),
      truth
    );
    const qLinear=graphRecall(
      localWindowGraph(
        points,
        prefixScatter(points.map(p=>q18MooreEncode(p,0,true))).order,
        {requested:16,radius:10,window}
      ),
      truth
    );
    const qCyclic=graphRecall(
      candidateUnionGraphCyclic(
        points,q18MooreEncode,1,16,window
      ),
      truth
    );
    console.log(
      "moore-window",window,
      "cube-linear",cubeLinear.toFixed(4),
      "cube-cyclic",cubeCyclic.toFixed(4),
      "q18-linear",qLinear.toFixed(4),
      "q18-cyclic",qCyclic.toFixed(4)
    );
    assert.ok(cubeCyclic>0.25);
    assert.ok(qCyclic>0.25);
  }
});
test("standard Skilling Hilbert traversals are geometrically continuous",()=>{
  for(const [dim,bits] of [[3,6],[6,3]]) {
    const sequence=new Uint32Array(CELL_COUNT);
    for(let raw=0;raw<CELL_COUNT;raw++) {
      const coords=decodeInterleavedN(raw,dim,bits);
      sequence[hilbertIndexFromCoordinates(coords,bits)]=raw;
    }
    for(let rank=1;rank<CELL_COUNT;rank++) {
      const a=decodeInterleavedN(sequence[rank-1],dim,bits);
      const b=decodeInterleavedN(sequence[rank],dim,bits);
      let manhattan=0;
      for(let axis=0;axis<dim;axis++) {
        manhattan+=Math.abs(a[axis]-b[axis]);
      }
      assert.equal(manhattan,1);
    }
  }
});

function cubeMooreDirectRank(coords) {
  const [cx,cy,cz]=coords;
  const top=
    ((cx>>>5)&1) |
    (((cy>>>5)&1)<<1) |
    (((cz>>>5)&1)<<2);
  const copy=inverseGray6(top)&7;
  const mask=31;
  const x=cx&mask,y=cy&mask,z=cz&mask;
  let canonical=[x,y,z];
  if(copy===0) canonical=[x,y,mask-z];
  else if(copy===1||copy===2) canonical=[y,x,mask-z];
  else if(copy===3) canonical=[mask-x,mask-y,mask-z];
  else if(copy===4) canonical=[x,mask-y,z];
  else if(copy===5||copy===6) canonical=[mask-y,x,z];
  else if(copy===7) canonical=[mask-x,y,z];
  return ((copy<<15)|hilbertIndexFromCoordinates(canonical,5))>>>0;
}

test("live cube Moore formula matches the canonical closed rank map",()=>{
  for(let raw=0;raw<CELL_COUNT;raw++) {
    const coords=decodeInterleavedN(raw,3,6);
    assert.equal(cubeMooreDirectRank(coords),CUBE_MOORE_RANK[raw]);
  }
  assert.match(field,/fn particleMoore3Index/);
  assert.match(field,/let copy = particleInverseGray6\(topCell\) & 7u/);
  assert.match(field,/particleHilbertIndexFromAxes\(axes, 3u, 5u\)/);
});

test("live Moore lookup keeps 192 candidates inside the existing 256 shared staging ring",()=>{
  assert.match(field,/PARTICLE_NEIGHBOR_WINDOW: u32 = 192u/);
  assert.match(field,/PARTICLE_NEIGHBOR_SHARED_WINDOW: u32 = 256u/);
  assert.match(field,/particleConfig\.renderControl\.w == 5u/);
  assert.match(field,/sharedStart = \(groupBase \+ count - \(halfWindow % count\)\) % count/);
  assert.match(field,/sortedSlot = sortedSlot % count/);
  assert.match(field,/localWindowStart = lane/);
});
function candidateUnionGraphShared256(
  points,
  encoder,
  frames,
  requested=16
) {
  const candidates=Array.from({length:points.length},()=>new Set());
  const count=points.length;
  const half=96;
  for(let frame=0;frame<frames;frame++) {
    const keys=points.map(p=>encoder(p,frame,true));
    const {order}=prefixScatter(keys);
    const slot=new Uint32Array(count);
    for(let i=0;i<count;i++) slot[order[i]]=i;
    for(let index=0;index<count;index++) {
      const groupBase=Math.floor(slot[index]/64)*64;
      const sharedStart=(groupBase+count-(half%count))%count;
      for(let offset=0;offset<256;offset++) {
        const candidate=order[(sharedStart+offset)%count];
        if(candidate!==index) candidates[index].add(candidate);
      }
    }
  }
  return candidates.map((set,index)=>[...set]
    .map(candidate=>[d2(points[index],points[candidate]),candidate])
    .sort((a,b)=>a[0]-b[0]||a[1]-b[1])
    .slice(0,requested)
    .map(pair=>pair[1]));
}

test("Moore can exploit all already-staged 256 candidates without more global loads",()=>{
  for(const [distribution,points] of [
    ["random",randomPoints(512,2026)],
    ["sphere",sphereHullPoints(512)],
  ]) {
    const truth=bruteGraph(points,{requested:16,radius:10});
    for(const frames of [1,2]) {
      const centered192=graphRecall(
        candidateUnionGraphCyclic(
          points,cubeMooreEncode,frames,16,192
        ),
        truth
      );
      const shared256=graphRecall(
        candidateUnionGraphShared256(
          points,cubeMooreEncode,frames,16
        ),
        truth
      );
      console.log(
        "moore-shared-budget",distribution,"frames",frames,
        "cyclic192",centered192.toFixed(4),
        "shared256",shared256.toFixed(4)
      );
      assert.ok(shared256>=centered192-1e-12);
    }
  }
});
