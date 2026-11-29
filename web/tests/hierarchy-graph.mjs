import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

const field=fs.readFileSync(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
const host=fs.readFileSync(new URL("../src/particles.js",import.meta.url),"utf8");
const main=fs.readFileSync(new URL("../src/main.js",import.meta.url),"utf8");

const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const scale=(a,s)=>a.map(x=>x*s);
const cross=(a,b)=>[
  a[1]*b[2]-a[2]*b[1],
  a[2]*b[0]-a[0]*b[2],
  a[0]*b[1]-a[1]*b[0],
];

function reduce(points,velocities){
  const n=points.length;
  const center=[0,0,0], velocity=[0,0,0];
  for(let i=0;i<n;i++){
    for(let k=0;k<3;k++){
      center[k]+=points[i][k]/n;
      velocity[k]+=velocities[i][k]/n;
    }
  }
  let L=[0,0,0];
  let xx=0,xy=0,xz=0,yy=0,yz=0,zz=0;
  for(let i=0;i<n;i++){
    const r=sub(points[i],center);
    const dv=sub(velocities[i],velocity);
    L=add(L,cross(r,dv));
    xx+=r[1]*r[1]+r[2]*r[2];
    xy-=r[0]*r[1];
    xz-=r[0]*r[2];
    yy+=r[0]*r[0]+r[2]*r[2];
    yz-=r[1]*r[2];
    zz+=r[0]*r[0]+r[1]*r[1];
  }
  return {center,velocity,L,I:[xx,xy,xz,yy,yz,zz]};
}

function omegaFrom(node){
  let [a,b,c,d,e,f]=node.I;
  let det=a*(d*f-e*e)-b*(b*f-c*e)+c*(b*e-c*d);
  if(Math.abs(det)<=1e-10){
    const tr=Math.max(a+d+f,0);
    const q=Math.max(tr*1e-6,1e-9);
    a+=q; d+=q; f+=q;
    det=a*(d*f-e*e)-b*(b*f-c*e)+c*(b*e-c*d);
  }
  const [x,y,z]=node.L;
  return [
    ((d*f-e*e)*x+(c*e-b*f)*y+(b*e-c*d)*z)/det,
    ((c*e-b*f)*x+(a*f-c*c)*y+(b*c-a*e)*z)/det,
    ((b*e-c*d)*x+(b*c-a*e)*y+(a*d-b*b)*z)/det,
  ];
}

test("four-level hierarchy covers the full particle population",()=>{
  assert.match(host,/PARTICLE_HIERARCHY_LEVEL_MAX_COUNTS = \[8192, 256, 8, 1\]/);
  assert.match(host,/PARTICLE_HIERARCHY_NODE_COUNT = 8457/);
  assert.match(field,/PARTICLE_HIERARCHY_FANOUT: u32 = 32u/);
  assert.match(field,/PARTICLE_HIERARCHY_L3_BASE: u32 = 8456u/);
  assert.equal(8192+256+8+1,8457);
});

test("hierarchy links are typed for structural and future information graphs",()=>{
  assert.match(field,/PARTICLE_HIERARCHY_PARENT/);
  assert.match(field,/PARTICLE_HIERARCHY_CHILD/);
  assert.match(field,/PARTICLE_HIERARCHY_PEER/);
  assert.match(field,/PARTICLE_HIERARCHY_STRUCTURAL/);
  assert.match(field,/PARTICLE_HIERARCHY_COMMAND/);
  assert.match(field,/PARTICLE_HIERARCHY_RELAY/);
  assert.match(field,/PARTICLE_HIERARCHY_SENSOR/);
  assert.match(field,/PARTICLE_HIERARCHY_CRYSTAL/);
  assert.match(field,/particleHierarchyLinks\[particleIndex\] = link/);
});

test("GPU reduction and broadcast are wired with zero-default rigidity",()=>{
  assert.match(main,/particleGraphHierarchyStrength: 0/);
  assert.match(main,/multilevel force/);
  assert.match(main,/\["graphHierarchyStrength", "particleGraphHierarchyStrength", 0, 50, false\]/);
  assert.match(host,/Particles \/ Multilevel Graph Reduction/);
  assert.match(host,/Particles \/ Multilevel Graph Broadcast/);
  assert.match(host,/entryPoint: "particleHierarchyReduceMain"/);
  assert.match(host,/entryPoint: "particleHierarchyApplyMain"/);
  assert.match(host,/binding: 83, resource: \{ buffer: hierarchyNodeBuffer \}/);
  assert.match(host,/binding: 84, resource: \{ buffer: hierarchyLinkBuffer \}/);
  assert.match(field,/particleConfig\.crystalMaterial\.w/);
});

test("full inertia reduction recovers an imposed rigid angular velocity",()=>{
  const points=[
    [-2,-1,0.5],[1.5,-0.2,-1],[0.4,2.1,0.3],[-0.7,0.8,2.2],
    [2.3,1.1,1.7],[-1.4,-2.2,-1.3],[0.9,-1.7,2.6],[-2.5,1.4,-0.8],
  ];
  const V=[0.7,-1.1,0.35], omega=[0.43,-0.27,0.61];
  const center=points.reduce((a,p)=>add(a,scale(p,1/points.length)),[0,0,0]);
  const velocities=points.map(p=>add(V,cross(omega,sub(p,center))));
  const node=reduce(points,velocities);
  const got=omegaFrom(node);
  for(let i=0;i<3;i++) assert.ok(Math.abs(got[i]-omega[i])<2e-6);
});

test("rigid projection preserves cluster linear and angular momentum",()=>{
  const points=[
    [-2,-1,0.5],[1.5,-0.2,-1],[0.4,2.1,0.3],[-0.7,0.8,2.2],
    [2.3,1.1,1.7],[-1.4,-2.2,-1.3],[0.9,-1.7,2.6],[-2.5,1.4,-0.8],
  ];
  const velocities=[
    [1,2,-.5],[-.7,.4,1.1],[2.2,-1.3,.6],[-1.5,.9,-.2],
    [.2,-2.1,1.7],[1.4,.3,-1.8],[-.9,1.8,.4],[.6,-.2,2.3],
  ];
  const node=reduce(points,velocities);
  const omega=omegaFrom(node);
  const targets=points.map(p=>add(node.velocity,cross(omega,sub(p,node.center))));
  const sumOriginal=velocities.reduce(add,[0,0,0]);
  const sumTarget=targets.reduce(add,[0,0,0]);
  for(let i=0;i<3;i++) assert.ok(Math.abs(sumOriginal[i]-sumTarget[i])<2e-5);

  const torque=(vs)=>points.reduce((acc,p,i)=>
    add(acc,cross(sub(p,node.center),vs[i])),[0,0,0]);
  const t0=torque(velocities), t1=torque(targets);
  for(let i=0;i<3;i++) assert.ok(Math.abs(t0[i]-t1[i])<2e-4);
});

test("hierarchy executes upward before downward broadcast each physics step",()=>{
  const reduce=host.indexOf("encodeStructuralHierarchy(encoder, workgroups);");
  const graph=host.indexOf("graphDynamics.setPipeline(graphDynamicsPipeline);");
  const broadcast=host.indexOf("encodeHierarchyBroadcast(encoder, workgroups, iteration);");
  assert.ok(reduce>=0 && graph>reduce && broadcast>graph);
});

test("crystal orientation inherits structural parent angular velocity",()=>{
  assert.match(field,/let hierarchyActive = particleConfig\.crystalMaterial\.w > 1e-6/);
  assert.match(field,/frameAngularVelocity = parent\.angularVelocity\.xyz/);
  assert.match(field,/local bond noise cannot feed itself back into endless torque/);
  assert.match(host,/binding: 83, resource: \{ buffer: hierarchyNodeBuffer \}/);
  assert.match(host,/binding: 84, resource: \{ buffer: hierarchyLinkBuffer \}/);
});

test("structural contacts are resolved between L0 and upper reductions",()=>{
  const l0=host.indexOf('label: "Particles / Hierarchy Reduce L0"');
  const collide=host.lastIndexOf('label: "Particles / Structural Cluster Collision"');
  const upper=host.lastIndexOf('label: `Particles / Hierarchy Reduce L${level}`');
  assert.ok(l0>=0 && collide>l0 && upper>collide);
  assert.match(host,/entryPoint: "particleHierarchyCollideMain"/);
  assert.match(field,/fn particleHierarchyCollideMain/);
  assert.match(field,/particleApplyCapsuleImpulse\(center, velocity, extent\)/);
  assert.match(field,/let predicted = center \+ velocity \* dt/);
});

test("hierarchy collision disables competing leaf mouse and wall response",()=>{
  assert.match(
    field,
    /let hierarchyCollisionActive = particleConfig\.crystalMaterial\.w > 1e-6 &&\s*particleConfig\.crystalMaterial\.x > 0\.5/
  );
  assert.match(
    field,
    /if \(!hierarchyCollisionActive\) \{\s*let capsuleResult/
  );
  assert.match(
    field,
    /if \(!hierarchyCollisionActive\) \{\s*let wallBounce/
  );
});

test("hierarchy-only mode does not reapply stale graph force",()=>{
  assert.match(field,/graphDynamicsEnabled =[\s\S]{0,260}crystalMaterial\.y/);
  assert.doesNotMatch(field,/graphDynamicsEnabled =[\s\S]{0,240}crystalMaterial\.w/);
});

test("coarse rigid broadcast writes particle velocity directly",()=>{
  assert.match(field,/var targetVelocity = velocity/);
  assert.match(field,/let level = 3u - reverseLevel/);
  assert.match(field,/let response = 1\.0 - exp\(-strength \* dt \* 6\.0\)/);
  assert.match(field,/particleStates\[index\]\.velocityLife = vec4<f32>/);
});

test("an off-center local contact becomes parent angular momentum",()=>{
  const points=[
    [-1,-1,0],[1,-1,0],[-1,1,0],[1,1,0],
  ];
  const before=points.map(()=>[-2,0,0]);
  const after=before.map(v=>[...v]);
  // Lower-left cluster hits a wall and reverses while the others continue.
  after[0]=[2,0,0];
  const parent=reduce(points,after);
  assert.ok(Math.abs(parent.L[2])>1e-6);
  assert.ok(parent.velocity[0]>-2 && parent.velocity[0]<0);
});
