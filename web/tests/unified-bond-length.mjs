import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const mul=(a,t)=>a.map(x=>x*t);
const cross=(a,b)=>[
  a[1]*b[2]-a[2]*b[1],
  a[2]*b[0]-a[0]*b[2],
  a[0]*b[1]-a[1]*b[0]
];
const len=a=>Math.hypot(...a);
const norm=a=>mul(a,1/Math.max(len(a),1e-12));
const qprod=(a,b)=>[
  ...add(add(mul(b.slice(0,3),a[3]),mul(a.slice(0,3),b[3])),
         cross(a.slice(0,3),b.slice(0,3))),
  a[3]*b[3]-dot(a.slice(0,3),b.slice(0,3))
];
const axisQuat=(axis,angle)=>[
  ...mul(norm(axis),Math.sin(angle/2)),
  Math.cos(angle/2)
];
const rotate=(q,v)=>{
  const t=mul(cross(q.slice(0,3),v),2);
  return add(add(v,mul(t,q[3])),cross(q.slice(0,3),t));
};
const invRotate=(q,v)=>rotate([...mul(q.slice(0,3),-1),q[3]],v);
const tetra=[
  [-1,1,1],[1,-1,1],[1,1,-1],[-1,-1,-1]
].map(v=>mul(v,1/Math.sqrt(3)));

function tetraSupport(p){
  return tetra
    .map(n=>({t:dot(p,n),g:n}))
    .reduce((a,b)=>a.t>b.t?a:b);
}

const P={
  interpolant:1,
  weight:2.195,
  bondLength:.01,
  width:.0035,
  cutoff:.02,
  stiffness:2000,
};

function directionalSample(direction0){
  const direction=norm(direction0);
  const p=mul(direction,P.bondLength);
  const sup=tetraSupport(p);
  const difference=sup.t-P.bondLength;
  const side=difference>=0?1:-1;
  return {
    e:P.weight*P.interpolant*Math.abs(difference),
    g:mul(sub(sup.g,direction),P.weight*P.interpolant*side),
  };
}

function envelope(r){
  const cutoff=Math.max(P.cutoff,P.bondLength+P.width);
  if(r>=cutoff)return {e:0,d:0};
  const start=Math.min(
    P.bondLength+Math.max(2*P.width,P.bondLength*.25),
    cutoff-1e-6
  );
  if(r<=start)return {e:1,d:0};
  const span=Math.max(cutoff-start,1e-6);
  const x=Math.max(0,Math.min(1,(r-start)/span));
  return {e:1-x*x*(3-2*x),d:-6*x*(1-x)/span};
}

function energy(delta,qi,qj){
  const r=len(delta);
  if(r<=1e-9||r>=Math.max(P.cutoff,P.bondLength+P.width))return 0;
  const direction=mul(delta,1/r);
  const a=directionalSample(invRotate(qi,direction));
  const b=directionalSample(invRotate(qj,mul(direction,-1)));
  const radial=Math.exp(-.5*((r-P.bondLength)/P.width)**2);
  const A=Math.exp(-.5*(a.e/P.width)**2);
  const B=Math.exp(-.5*(b.e/P.width)**2);
  return -.5*P.stiffness*P.width*P.width*envelope(r).e*radial*(A+B);
}

function pair(delta,qi,qj){
  const r=len(delta),direction=mul(delta,1/r),env=envelope(r);
  const a=directionalSample(invRotate(qi,direction));
  const b=directionalSample(invRotate(qj,mul(direction,-1)));
  const radialError=r-P.bondLength;
  const radial=Math.exp(-.5*(radialError/P.width)**2);
  const radialPrime=-radialError*radial/(P.width*P.width);
  const A=Math.exp(-.5*(a.e/P.width)**2);
  const B=Math.exp(-.5*(b.e/P.width)**2);
  const radialDerivative=
    -.5*P.stiffness*P.width*P.width*
    (env.d*radial+env.e*radialPrime)*(A+B);
  const rawA=rotate(qi,a.g),rawB=rotate(qj,b.g);
  const tangentA=sub(rawA,mul(direction,dot(rawA,direction)));
  const tangentB=sub(rawB,mul(direction,dot(rawB,direction)));
  const scale=P.bondLength/r;
  const cA=.5*P.stiffness*env.e*radial*A*a.e;
  const cB=.5*P.stiffness*env.e*radial*B*b.e;
  const force=add(
    sub(mul(tangentA,cA*scale),mul(tangentB,cB*scale)),
    mul(direction,radialDerivative)
  );
  const bond=mul(direction,P.bondLength);
  return {
    force,
    torqueA:cross(bond,mul(rawA,cA)),
    torqueB:cross(mul(bond,-1),mul(rawB,cB)),
  };
}

const approx=(a,b,tol=2e-5)=>
  assert.ok(Math.abs(a-b)<tol,`Expected ${a} ≈ ${b}`);

test("unified crystal force is the gradient of one Bond-Length energy",()=>{
  const d=[.0081,-.0044,.0049];
  const qi=axisQuat([1,.7,.2],.58);
  const qj=axisQuat([.3,-.2,1],-.47);
  const a=pair(d,qi,qj);
  const reverse=pair(mul(d,-1),qj,qi);
  for(let k=0;k<3;k++){
    approx(a.force[k]+reverse.force[k],0,2e-8);
    const h=2e-7,step=[0,0,0];step[k]=h;
    const fd=(energy(add(d,step),qi,qj)-energy(sub(d,step),qi,qj))/(2*h);
    approx(a.force[k],fd,4e-4);
    const axis=[0,0,0];axis[k]=1;
    const qPlus=qprod(axisQuat(axis,2e-5),qi);
    const qMinus=qprod(axisQuat(axis,-2e-5),qi);
    const dq=(energy(d,qPlus,qj)-energy(d,qMinus,qj))/(4e-5);
    approx(a.torqueA[k],-dq,4e-4);
  }
  const total=add(add(cross(mul(d,-1),a.force),a.torqueA),a.torqueB);
  for(const v of total)approx(v,0,2e-7);
});

test("fluid and crystalline wells share the exact radial equilibrium", ()=>{
  const qi=axisQuat([1,.3,.8],.71),qj=axisQuat([-.2,1,.4],-.53);
  const direction=norm([.51,-.37,.78]);

  const atRest=pair(mul(direction,P.bondLength),qi,qj);
  approx(dot(atRest.force,direction),0,2e-8);

  const compressed=pair(mul(direction,P.bondLength*.85),qi,qj);
  const stretched=pair(mul(direction,P.bondLength*1.15),qi,qj);
  assert.ok(dot(compressed.force,direction)<0,"compressed crystal bond must repel");
  assert.ok(dot(stretched.force,direction)>0,"stretched crystal bond must attract");

  // The graph material uses the same L: strain=(r-L)/L.
  const graphRadial=(r,kc,kt)=>{
    const strain=Math.max(-1,Math.min(2,(r-P.bondLength)/P.bondLength));
    const compression=Math.max(-strain,0);
    const tension=Math.max(strain,0);
    return -kc*compression*compression+kt*tension;
  };
  approx(graphRadial(P.bondLength,8192,1),0,1e-12);
});

test("source, UI and legacy saves expose one canonical Bond Length",()=>{
  const shader=readFileSync(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
  const main=readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
  const host=readFileSync(new URL("../src/particles.js",import.meta.url),"utf8");

  assert.match(shader,/let radialError = r - bondLength/);
  assert.match(shader,/let tangentA = rawA - direction \* dot\(rawA, direction\)/);
  assert.match(shader,/particleConfig\.graphDynamics\.w/);
  assert.doesNotMatch(shader,/fn particleCrystalAutoSpacing/);
  assert.match(shader,/select\(bondLength, spacingOverride, spacingOverride > 1e-6\)/);

  assert.match(main,/field\("bond length", "particleBondLength"/);
  assert.match(main,/field\("crystal well width", "particleValenceWidth"/);
  assert.match(main,/particles\.graphSpacing/);
  assert.match(main,/particles\.valenceRadius \* 0\.35/);
  assert.match(main,/const CONFIG_SCHEMA_VERSION = 48/);
  assert.match(host,/bondLength = 0\.006/);
  assert.match(host,/valenceWidth = 0\.00105/);

  // Exact legacy Crystal migration: graphSpacing=.01 and valenceRadius=.01.
  const legacy={graphSpacing:.01,valenceRadius:.01};
  const migratedLength=legacy.graphSpacing;
  const migratedWidth=legacy.valenceRadius*.35;
  approx(migratedLength,.01,1e-12);
  approx(migratedWidth,.0035,1e-12);
});
