import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const K = 0.30901699437, Q = 0.80901699437, A = Math.sqrt(3) / 2;
const dot = (a,b) => a.reduce((s,x,i)=>s+x*b[i],0);
const add = (a,b) => a.map((x,i)=>x+b[i]);
const sub = (a,b) => a.map((x,i)=>x-b[i]);
const mul = (a,t) => a.map(x=>x*t);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len = a => Math.hypot(...a);
const norm = a => mul(a,1/len(a));
const sign = a => a.map(x=>x>=0?1:-1);
const qprod = (a,b) => [...add(add(mul(b.slice(0,3),a[3]),mul(a.slice(0,3),b[3])),cross(a.slice(0,3),b.slice(0,3))), a[3]*b[3]-dot(a.slice(0,3),b.slice(0,3))];
const axisQuat = (axis,angle) => [...mul(norm(axis),Math.sin(angle/2)),Math.cos(angle/2)];
const rotate = (q,v) => {
  const t=mul(cross(q.slice(0,3),v),2);
  return add(add(v,mul(t,q[3])),cross(q.slice(0,3),t));
};
const invRotate = (q,v) => rotate([...mul(q.slice(0,3),-1),q[3]],v);
const dirs={
  1:[[-1,1,1],[1,-1,1],[1,1,-1],[-1,-1,-1]].map(v=>mul(v,1/Math.sqrt(3))),
  2:[[1,0,0],[0,1,0],[0,0,1]],
  3:[[0,A,A],[A,0,A],[A,A,0]],
  5:[[0,K,Q],[.5,.5,.5],[Q,0,K],[K,Q,0]],
  6:[[.5,0,Q],[Q,.5,0],[0,Q,.5]],
  7:[[1,0,0],[0,1,0],[0,0,1],[Q,K,.5],[K,.5,Q],[.5,Q,K]],
  8:[[1,0,0],[0,1,0],[0,0,1],[Q,K,.5],[K,.5,Q],[.5,Q,K]],
};
function support(p,mode) {
  const sg=sign(p),abs=p.map(Math.abs);
  if(mode===4) return {t:dot(abs,[.5,.5,.5])+2,g:mul(sg,.5)};
  const v=mode===1?p:abs;
  let candidates=dirs[mode].map(n=>({t:dot(v,n),g:n}));
  let best=candidates.reduce((a,b)=>a.t>b.t?a:b);
  if(mode===8){
    const other=[[.5,0,Q],[Q,.5,0],[0,Q,.5]].map(n=>({t:dot(v,n)-.125,g:n}));
    const second=other.reduce((a,b)=>a.t>b.t?a:b);
    best=second.t>best.t-.125 ? second : {...best,t:best.t-.25};
  }
  return {t:best.t,g:mode===1?best.g:best.g.map((x,i)=>x*sg[i])};
}
const i=.85,w=2,r0=.003,cutoff=.015,strength=300,sigma=Math.max(r0*.35,1e-5);
function sample(p,mode){
  const s=len(p),sup=support(p,mode),unit=mul(p,1/Math.max(s,1e-9));
  const side=sup.t-s>=0?1:-1;
  return {
    f:w*((1-i)*s+i*Math.abs(sup.t-s))-r0,
    grad:mul(add(mul(unit,1-i),mul(sub(sup.g,unit),i*side)),w)
  };
}
function energy(d,qi,qj,mode){
  const radius=len(d);if(radius>=cutoff||radius<=1e-9)return 0;
  const a=sample(invRotate(qi,d),mode),b=sample(invRotate(qj,mul(d,-1)),mode);
  const E=Math.exp(-.5*(a.f/sigma)**2),F=Math.exp(-.5*(b.f/sigma)**2);
  return -.5*strength*sigma*sigma*(E+F)*(1-(radius/cutoff)**2)**2;
}
function pair(d,qi,qj,mode){
  const radius=len(d);
  const a=sample(invRotate(qi,d),mode),b=sample(invRotate(qj,mul(d,-1)),mode);
  const t=radius/cutoff,window=1-t*t,envelope=window*window;
  const eA=Math.exp(-.5*(a.f/sigma)**2),eB=Math.exp(-.5*(b.f/sigma)**2);
  const base=-.5*strength*sigma*sigma*(eA+eB);
  const GA=mul(rotate(qi,a.grad),.5*strength*envelope*eA*a.f);
  const GB=mul(rotate(qj,b.grad),.5*strength*envelope*eB*b.f);
  const force=add(sub(GA,GB),mul(d,base*(-4*t*window/cutoff)/radius));
  return {force,torqueA:cross(d,GA),torqueB:cross(mul(d,-1),GB)};
}
const approx=(a,b,tol=1e-3)=>assert.ok(Math.abs(a-b)<tol,"Expected "+a+" ≈ "+b);

test("all eight user polytope modes provide finite support gradients",()=>{
  for(let m=1;m<=8;m++){
    const p=[.48,-.91,1.37];
    const a=sample(p,m);
    assert.ok(Number.isFinite(a.f));
    for(let k=0;k<3;k++){
      const h=1e-5,d=[0,0,0];d[k]=h;
      const fd=(sample(add(p,d),m).f-sample(sub(p,d),m).f)/(2*h);
      approx(fd,a.grad[k],3e-4);
    }
  }
});

test("pair force is negative position gradient and torques balance orbital angular momentum",()=>{
  const d=[.0053,-.0021,.0041];
  const qi=axisQuat([1,.7,.2],.58),qj=axisQuat([.3,-.2,1],-.47);
  for(const mode of [1,2,3,5,6,7,8]) {
    const a=pair(d,qi,qj,mode);
    const reverse=pair(mul(d,-1),qj,qi,mode);
    for(let k=0;k<3;k++){
      approx(a.force[k]+reverse.force[k],0,1e-7);
      const t=[0,0,0];t[k]=1e-6;
      const fd=(energy(add(d,t),qi,qj,mode)-energy(sub(d,t),qi,qj,mode))/(2e-6);
      approx(a.force[k],fd,3e-5);
      const axis=[0,0,0];axis[k]=1;
      const qPlus=qprod(axisQuat(axis,1e-5),qi),qMinus=qprod(axisQuat(axis,-1e-5),qi);
      const derivative=(energy(d,qPlus,qj,mode)-energy(d,qMinus,qj,mode))/2e-5;
      approx(a.torqueA[k],-derivative,3e-5);
    }
    const totalTorque=add(add(cross(mul(d,-1),a.force),a.torqueA),a.torqueB);
    for(let k=0;k<3;k++) approx(totalTorque[k],0,1e-7);
  }
});

test("rotating both particle frames and their separation rotates forces and torques covariantly",()=>{
  const d=[.0053,-.0021,.0041];
  const qi=axisQuat([1,.7,.2],.58),qj=axisQuat([.3,-.2,1],-.47);
  const globalFrame=axisQuat([.5,1,.2],1.1);
  for(const mode of [1,2,3,5,6,7,8]){
    const before=pair(d,qi,qj,mode);
    const after=pair(rotate(globalFrame,d),qprod(globalFrame,qi),qprod(globalFrame,qj),mode);
    approx(energy(d,qi,qj,mode),energy(rotate(globalFrame,d),qprod(globalFrame,qi),qprod(globalFrame,qj),mode),1e-7);
    for(let k=0;k<3;k++){
      approx(after.force[k],rotate(globalFrame,before.force)[k],1e-6);
      approx(after.torqueA[k],rotate(globalFrame,before.torqueA)[k],1e-6);
    }
  }
});


test("Crystal preset torque rotates tetrahedral field frames and lowers pair energy",()=>{
  const ci=1,cw=2.195,cr=.01,cc=.02,ck=2000,cinertia=1,cdamp=10;
  const csigma=cr*.35;
  const csample=p=>{
    const s=len(p),sup=support(p,1),unit=mul(p,1/Math.max(s,1e-12));
    const side=sup.t-s>=0?1:-1;
    return {
      f:cw*((1-ci)*s+ci*Math.abs(sup.t-s))-cr,
      grad:mul(add(mul(unit,1-ci),mul(sub(sup.g,unit),ci*side)),cw)
    };
  };
  const cenergy=(d,qa,qb)=>{
    const radius=len(d); if(radius<=1e-9||radius>=cc)return 0;
    const a=csample(invRotate(qa,d)),b=csample(invRotate(qb,mul(d,-1)));
    const A=Math.exp(-.5*(a.f/csigma)**2),B=Math.exp(-.5*(b.f/csigma)**2);
    const window=1-(radius/cc)**2;
    return -.5*ck*csigma*csigma*(A+B)*window*window;
  };
  const cpair=(d,qa,qb)=>{
    const radius=len(d),a=csample(invRotate(qa,d)),b=csample(invRotate(qb,mul(d,-1)));
    const t=radius/cc,window=1-t*t,envelope=window*window;
    const A=Math.exp(-.5*(a.f/csigma)**2),B=Math.exp(-.5*(b.f/csigma)**2);
    const GA=mul(rotate(qa,a.grad),.5*ck*envelope*A*a.f);
    const GB=mul(rotate(qb,b.grad),.5*ck*envelope*B*b.f);
    return {ta:cross(d,GA),tb:cross(mul(d,-1),GB)};
  };
  const qnormalize=q=>mul(q,1/Math.hypot(...q));
  const integrate=(q,L,tau,dt)=>{
    L=mul(add(L,mul(tau,dt)),Math.exp(-cdamp*dt));
    const omega=mul(L,1/cinertia),v=q.slice(0,3),qw=q[3];
    const qdot=[...add(mul(omega,qw),cross(omega,v)),-dot(omega,v)].map(x=>x*.5);
    return [qnormalize(add(q,mul(qdot,dt))),L];
  };
  const qdistance=(a,b)=>2*Math.acos(Math.min(1,Math.abs(dot(qnormalize(a),qnormalize(b)))));
  const d=[-.00968238664274442,-.003629272387486924,-.0037228708746467713];
  const q0=qnormalize([-.6060543408634274,.02484405393269697,.791591208306767,.07392068611842413]);
  const r0q=qnormalize([-.5505146117399691,-.48043837826111047,-.1757194265009392,-.6597236619258142]);
  let qa=[...q0],qb=[...r0q],La=[0,0,0],Lb=[0,0,0];
  const e0=cenergy(d,qa,qb),dt=.001;
  for(let step=0;step<4000;step++){
    const t=cpair(d,qa,qb);
    [qa,La]=integrate(qa,La,t.ta,dt);
    [qb,Lb]=integrate(qb,Lb,t.tb,dt);
  }
  const e1=cenergy(d,qa,qb);
  assert.ok(qdistance(q0,qa)>.005,"Crystal field A failed to rotate");
  assert.ok(qdistance(r0q,qb)>.005,"Crystal field B failed to rotate");
  assert.ok(e1<e0-1e-4,"Crystal torque failed to lower pair energy: "+e0+" -> "+e1);
});

test("hierarchy symmetry tables preserve every polytope support field",()=>{
  const shader=readFileSync(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
  const parseGroup=(name,count)=>{
    const start=shader.indexOf("const "+name+":");
    assert.ok(start>=0,name+" missing");
    const marker="array<vec4<f32>, "+count+">(";
    const bodyStart=shader.indexOf(marker,start);
    assert.ok(bodyStart>=0,name+" marker");
    const from=bodyStart+marker.length;
    const to=shader.indexOf(");",from);
    assert.ok(to>from,name+" terminator");
    const qs=[...shader.slice(from,to).matchAll(/vec4<f32>\(([^)]*)\)/g)].map(m=>
      m[1].split(",").map(x=>Number(x.trim()))
    );
    assert.equal(qs.length,count,name+" count");
    return qs;
  };
  const groups=[
    [parseGroup("PARTICLE_TETRA_SYMMETRY",12),[1]],
    [parseGroup("PARTICLE_OCTA_SYMMETRY",24),[2,3,4]],
    [parseGroup("PARTICLE_ICOSA_SYMMETRY",60),[5,6,7,8]],
  ];
  const points=[
    [.231,-.417,.893],[-.771,.152,.333],[.519,.644,-.281],
    [-.301,-.802,.497],[.917,-.104,-.389]
  ];
  for(const [group,modes] of groups){
    for(const mode of modes){
      for(const q of group){
        for(const p of points){
          approx(support(p,mode).t,support(rotate(q,p),mode).t,8e-8);
        }
      }
    }
  }
});

test("cooperative tetrahedral bond order requires neighborhood support and uses previous-state symmetric reinforcement",()=>{
  const target=4;
  const observed=compatibilities=>Math.min(1,compatibilities.reduce((a,b)=>a+b,0)/target);
  assert.equal(observed([1]),0.25);
  assert.equal(observed([1,1]),0.5);
  assert.equal(observed([1,1,1,1]),1);

  const strengthen=(qa,qb,strength=4,exponent=3)=>
    1+strength*Math.pow(Math.sqrt(Math.max(qa*qb,0)),exponent);
  assert.equal(strengthen(0,1),1);
  assert.ok(strengthen(.5,.5)>1);
  assert.equal(strengthen(.8,.2),strengthen(.2,.8));

  const current=.2, observedNow=.8, dt=.01, grow=12, decay=2;
  const rate=observedNow>current?grow:decay;
  const next=current+(observedNow-current)*(1-Math.exp(-rate*dt));
  assert.ok(next>current && next<observedNow);

  const shader=readFileSync(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
  const host=readFileSync(new URL("../src/particles.js",import.meta.url),"utf8");
  assert.match(shader,/particleBondOrderScratch\[index\]\s*=\s*mix\(currentOrder, observedOrder, response\)/);
  assert.match(shader,/sqrt\(max\(orderSelf\.x \* orderOther\.x, 0\.0\)\)/);
  assert.match(shader,/particleValenceTargetCoordination/);
  const loop=host.slice(host.indexOf("for (let iteration = 0; iteration < physicsPasses; iteration++)"));
  const forceAt=loop.indexOf("graphDynamics.dispatchWorkgroups");
  const commitAt=loop.indexOf("bondCommit.dispatchWorkgroups");
  const spinAt=loop.indexOf("spin.dispatchWorkgroups");
  assert.ok(forceAt>=0 && commitAt>forceAt && spinAt>commitAt);
});

test("bond and grain order reset on fresh/emitted particles and expose render modes 7/8",()=>{
  const shader=readFileSync(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
  const render=readFileSync(new URL("../src/shaders/particles.wgsl",import.meta.url),"utf8");
  const host=readFileSync(new URL("../src/particles.js",import.meta.url),"utf8");
  const main=readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
  const reset=shader.slice(shader.indexOf("fn particleResetMain("),shader.indexOf("fn particleRenderResetMain("));
  const emit=shader.slice(shader.indexOf("fn particleEmitMain("),shader.indexOf("fn particleSeedEmissionNeighborsMain("));
  assert.match(reset,/particleBondOrder\[index\] = vec2<f32>\(0\.0\)/);
  assert.match(emit,/particleBondOrder\[index\] = vec2<f32>\(0\.0\)/);
  assert.match(render,/mode == 7u/);
  assert.match(render,/particleBondOrder\[index\]\.x/);
  assert.match(render,/particleBondOrder\[index\]\.y/);
  assert.match(render,/mode == 8u/);
  assert.match(host,/renderModeValue = Math\.min\(Math\.max\(Math\.floor\(renderMode\), 0\), 8\)/);
  assert.match(main,/\{ value: 7, label: "bond order" \}/);
  assert.match(main,/\{ value: 8, label: "grain order" \}/);
});
test("WGSL, material ABI and GPU pipelines are present, opt-in, and preserve crystal mode",()=>{
  const shader=readFileSync(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
  const host=readFileSync(new URL("../src/particles.js",import.meta.url),"utf8");
  const main=readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
  assert.match(shader,/fn particlePolytopeSupport/);
  assert.match(shader,/fn particleValenceReciprocal/);
  assert.match(shader,/fn particleValenceSpinMain/);
  assert.match(shader,/!crystalActive/);
  assert.match(host,/PARTICLE_CONFIG_BYTES = 496/);
  assert.match(host,/valenceSpinPipeline/);
  assert.match(main,/particleValenceMode: 0/);
});
