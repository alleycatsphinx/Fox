import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const mul=(a,k)=>a.map(v=>v*k);
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function solve(matrix,b) {
  const a=matrix.map((row,i)=>[...row,b[i]]);
  for(let k=0;k<3;k++){
    let pivot=k;
    for(let j=k+1;j<3;j++)if(Math.abs(a[j][k])>Math.abs(a[pivot][k]))pivot=j;
    [a[pivot],a[k]]=[a[k],a[pivot]];
    assert.ok(Math.abs(a[k][k])>1e-10);
    const inv=1/a[k][k];
    for(let c=k;c<=3;c++)a[k][c]*=inv;
    for(let j=0;j<3;j++)if(j!==k){
      const f=a[j][k];
      for(let c=k;c<=3;c++)a[j][c]-=f*a[k][c];
    }
  }
  return a.map(r=>r[3]);
}
const I=0.37;
const particles=Array.from({length:64},(_,k)=>{
  const t=k*.39;
  return {
    x:[Math.sin(t)*.09+k%4*.011,Math.cos(t*1.3)*.06,Math.sin(t*.67)*.12],
    v:[Math.cos(t)*.3,Math.sin(t*2)*.2,Math.cos(t*3)*.24],
    L:[Math.sin(t*4)*.045,Math.cos(t*2)*.062,Math.sin(t*5)*.03]
  };
});
const sum=(items,f)=>items.reduce((a,x)=>add(a,f(x)),[0,0,0]);
function moments(items){
  const n=items.length;
  const X=mul(sum(items,p=>p.x),1/n);
  const V=mul(sum(items,p=>p.v),1/n);
  const L=sum(items,p=>add(cross(sub(p.x,X),sub(p.v,V)),p.L));
  const inertia=[[n*I,0,0],[0,n*I,0],[0,0,n*I]];
  for(const p of items){
    const r=sub(p.x,X);
    const rr=dot(r,r);
    for(let i=0;i<3;i++)for(let j=0;j<3;j++){
      inertia[i][j]+=(i===j?rr:0)-r[i]*r[j];
    }
  }
  return {X,V,omega:solve(inertia,L),L};
}
function globalP(items){return sum(items,p=>p.v)}
function globalL(items){return sum(items,p=>add(cross(p.x,p.v),p.L))}
const near=(a,b,eps=3e-12)=>{
  for(let k=0;k<3;k++)assert.ok(Math.abs(a[k]-b[k])<eps, "Momentum component "+k+" differs: "+a[k]+" vs "+b[k]);
};
test("leaf owns quaternion integration while hierarchy contributes angular momentum only",()=>{
  const f=readFileSync(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
  const host=readFileSync(new URL("../src/particles.js",import.meta.url),"utf8");
  const spin=f.slice(f.indexOf("fn particleValenceSpinMain("),f.indexOf("const PARTICLE_CRYSTAL_SIMPLE_CUBIC_SITE"));
  assert.match(spin,/var omega = L \/ inertia/);
  assert.match(spin,/particleCrystalIntegrateFrame\(q, omega, dt\)/);
  assert.match(spin,/particleCrystalFrame\[index\]/);
  assert.doesNotMatch(f,/fn particleValenceOrientMain/);
  assert.doesNotMatch(host,/valenceOrientPipeline|Polytope Orient/);
  assert.match(f,/fn particleValencePairForFirst/);
  assert.match(f,/particleCrystalQuatInverseRotate\(qi, direction\)/);
  assert.match(f,/particleCrystalQuatInverseRotate\(qj, -direction\)/);
  assert.match(f,/angularMomentum \+= spin\.xyz/);
  assert.match(f,/particleHierarchyFrame\[outputIndex\]/);
  assert.match(f,/let angularAcceleration = particleHierarchyAngularVelocity\(impulseNode\)/);
  const section=host.slice(host.indexOf("for (let iteration = 0; iteration < physicsPasses; iteration++)"));
  const sequence=["graphDynamics.dispatchWorkgroups","spin.dispatchWorkgroups","simulate.dispatchWorkgroups","encodeStructuralHierarchy(encoder, workgroups);","encodeHierarchyBroadcast(encoder, workgroups, iteration);"];
  let offset=0;
  for(const token of sequence){
    const at=section.indexOf(token,offset);
    assert.ok(at>=0, "Missing/out-of-order "+token);
    offset=at+token.length;
  }
  assert.match(f,/particleConfig\.crystalMaterial\.x > 0\.5/);
});
test("newly emitted particles have independent initialized field frames",()=>{
  const shader=readFileSync(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
  const region=shader.slice(shader.indexOf("fn particleEmitMain("),shader.indexOf("fn particleSeedEmissionNeighborsMain("));
  assert.match(region,/particleConfig\.valenceControl\.x > 0\.5/);
  assert.match(region,/particleCrystalFrame\[index\] = frame/);
  assert.match(region,/particleRandom01\(seed \+ 67u\)/);
});

test("valence and multilevel bind-group entries match their WGSL auto-layouts",()=>{
  const source=readFileSync(new URL("../src/particles.js",import.meta.url),"utf8");
  const groups=[
    ["graphDynamicsBindGroup","bondOrderCommitBindGroup",[35,36,39,62,82,83,84,86,91,92]],
    ["bondOrderCommitBindGroup","valenceSpinBindGroup",[35,36,91,92]],
    ["valenceSpinBindGroup","valenceRescaleBindGroup",[35,36,82,86,87,91]],
    ["valenceRescaleBindGroup","hierarchyReduceBindGroups",[35,36,87,93]],
    ["hierarchyReduceBindGroups","hierarchyPairBindGroups",[35,36,38,82,83,84,85,87,88]],
    ["hierarchyPairBindGroups","hierarchyCollideBindGroup",[35,83,85,88,89,90]],
    ["hierarchyCollideBindGroup","hierarchyApplyBindGroup",[35,83,85]],
    ["hierarchyApplyBindGroup","topologyBindGroup",[35,36,83,84,87,89,90]],
  ];
  for(const [name,next,expected] of groups){
    const start=source.indexOf("const "+name+" =");
    const end=source.indexOf("const "+next+" =",start);
    assert.ok(start>=0 && end>start,name+" missing");
    const actual=[...source.slice(start,end).matchAll(/\{ binding: (\d+), resource:/g)].map(m=>Number(m[1])).sort((a,b)=>a-b);
    assert.deepEqual(actual,expected,name+" has a stale or missing WebGPU binding");
  }
});

test("free multilevel particles interact through reciprocal scaled potentials rather than position locks",()=>{
  const shader=readFileSync(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
  const host=readFileSync(new URL("../src/particles.js",import.meta.url),"utf8");
  const apply=shader.slice(shader.indexOf("fn particleHierarchyApplyMain("),shader.indexOf("fn particleGraphDynamicsMain("));
  const valence=apply.slice(apply.indexOf("if (valenceActive)"),apply.indexOf("  let link = particleHierarchyLinks[index];",apply.indexOf("  let link = particleHierarchyLinks[index];")+10));
  assert.match(shader,/fn particleHierarchyPairMain/);
  assert.match(shader,/particleValencePairForFirst\(\s*delta \/ scale/);
  assert.match(shader,/force \+= pair\.force/);
  assert.match(shader,/torque \+= pair\.torque \* scale/);
  assert.match(shader,/distance <= separationFloor \|\| distance >= high/);
  assert.match(valence,/force \/ mass/);
  assert.match(valence,/particleHierarchyTorque\[nodeIndex\]/);
  assert.match(valence,/impulseSpin \+= dt \* intrinsicI \* angularAcceleration/);
  assert.doesNotMatch(valence,/projectedV|targetVelocity|mix\(velocity/);
  assert.match(host,/hierarchyPairPipeline/);
  assert.match(host,/pairPass\.dispatchWorkgroups/);
});

test("coarse pair forces conserve global linear + spin/orbital angular momentum without welding leaves",()=>{
  const groupA=particles.slice(0,16);
  const groupB=particles.slice(16,32);
  const n=groupA.length;
  const center=ps=>mul(sum(ps,p=>p.x),1/ps.length);
  const XA=center(groupA),XB=center(groupB);
  const force=[.32,-.21,.17], torqueA=[.014,-.009,.025];
  const torqueB=sub(cross(sub(XB,XA),force),torqueA);
  const dt=.02;
  function receiveImpulse(ps,F,T) {
    const X=center(ps);
    const m=ps.length;
    const tensor=[[m*I,0,0],[0,m*I,0],[0,0,m*I]];
    for(const p of ps){
      const r=sub(p.x,X);
      const rr=dot(r,r);
      for(let a=0;a<3;a++)for(let b=0;b<3;b++){
        tensor[a][b]+=(a===b?rr:0)-r[a]*r[b];
      }
    }
    const domega=solve(tensor,T);
    return ps.map(p=>({
      x:[...p.x],
      v:add(p.v,mul(add(mul(F,1/m),cross(domega,sub(p.x,X))),dt)),
      L:add(p.L,mul(domega,I*dt))
    }));
  }
  const old=[...groupA,...groupB];
  const now=[
    ...receiveImpulse(groupA,force,torqueA),
    ...receiveImpulse(groupB,mul(force,-1),torqueB)
  ];
  near(globalP(now),globalP(old),1e-10);
  near(globalL(now),globalL(old),1e-10);
  for(let i=0;i<old.length;i++)near(now[i].x,old[i].x);
  // If torque is zero, *all internal velocity differences are unaltered*;
  // this is a force transfer, not a rigid target or a fixed lattice.
  const uniform=receiveImpulse(groupA,force,[0,0,0]);
  near(sub(uniform[0].v,uniform[1].v),sub(groupA[0].v,groupA[1].v));
});

test("symmetry-aware tetrahedral order rejects random frames and recognizes equivalent crystal frames",()=>{
  const T=[
    [0,0,0,1],[1,0,0,0],[0,1,0,0],[0,0,1,0],
    [-.5,-.5,-.5,.5],[-.5,-.5,.5,.5],[-.5,.5,-.5,.5],[-.5,.5,.5,.5],
    [.5,-.5,-.5,.5],[.5,-.5,.5,.5],[.5,.5,-.5,.5],[.5,.5,.5,.5]
  ];
  const qmul=(a,b)=>[
    a[3]*b[0]+b[3]*a[0]+a[1]*b[2]-a[2]*b[1],
    a[3]*b[1]+b[3]*a[1]+a[2]*b[0]-a[0]*b[2],
    a[3]*b[2]+b[3]*a[2]+a[0]*b[1]-a[1]*b[0],
    a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]
  ];
  const qnorm=q=>{const n=Math.hypot(...q);return q.map(x=>x/n)};
  const qdot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const align=(ref,q)=>{
    let best=null,score=-1;
    for(const g of T){
      let c=qnorm(qmul(q,g));
      let d=qdot(ref,c);
      if(d<0){c=c.map(x=>-x);d=-d}
      if(d>score){score=d;best=c}
    }
    return best;
  };
  const coherence=qs=>{
    const ref=qnorm(qs[0]),sum=[0,0,0,0];
    for(const q0 of qs){
      const q=align(ref,qnorm(q0));
      for(let k=0;k<4;k++)sum[k]+=q[k];
    }
    return Math.hypot(...sum)/qs.length;
  };
  const base=qnorm([.21,-.37,.11,.89]);
  const ordered=Array.from({length:32},(_,i)=>qmul(base,T[i%T.length]));
  assert.ok(coherence(ordered)>0.999999);

  let seed=0x13579bdf;
  const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32};
  const random=Array.from({length:32},()=>{
    const u1=rnd(),u2=rnd(),u3=rnd();
    return [
      Math.sqrt(1-u1)*Math.sin(2*Math.PI*u2),
      Math.sqrt(1-u1)*Math.cos(2*Math.PI*u2),
      Math.sqrt(u1)*Math.sin(2*Math.PI*u3),
      Math.sqrt(u1)*Math.cos(2*Math.PI*u3)
    ];
  });
  const normalized=Math.max(0,Math.min(1,(coherence(random)-.900)/.100));
  assert.ok(normalized<.30,"random tetra frames falsely look ordered: "+normalized);
  const shader=readFileSync(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
  assert.match(shader,/PARTICLE_TETRA_SYMMETRY/);
  assert.match(shader,/particleAlignEquivalentFieldFrame/);
  assert.match(shader,/randomBaseline/);
});
