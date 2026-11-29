import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

const field = fs.readFileSync(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");
const host = fs.readFileSync(new URL("../src/particles.js", import.meta.url), "utf8");
const main = fs.readFileSync(new URL("../src/main.js", import.meta.url), "utf8");

const SC = [
  [-0.309016994374947, 0.809016994374947, 0.5],
  [ 0.309016994374947,-0.809016994374947,-0.5],
  [ 0.809016994374947, 0.5,-0.309016994374947],
  [-0.809016994374947,-0.5, 0.309016994374947],
  [ 0.5,-0.309016994374947, 0.809016994374947],
  [-0.5, 0.309016994374947,-0.809016994374947],
];
const DIA_A = [
  [-0.934172358962716, 0.356822089773090, 0],
  [ 0.356822089773090, 0,-0.934172358962716],
  [ 0,-0.934172358962716, 0.356822089773090],
  [ 0.577350269189626, 0.577350269189626, 0.577350269189626],
];
const DIA_B = DIA_A.map(v=>v.map(x=>-x));
const BCC = [
  [-0.577350269189626,-0.577350269189626,-0.577350269189626],
  [ 0.577350269189626, 0.577350269189626, 0.577350269189626],
  [-0.934172358962716, 0.356822089773090, 0],
  [ 0.934172358962716,-0.356822089773090, 0],
  [ 0.356822089773090, 0,-0.934172358962716],
  [-0.356822089773090, 0, 0.934172358962716],
  [ 0, 0.934172358962716,-0.356822089773090],
  [ 0,-0.934172358962716, 0.356822089773090],
];

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const len=v=>Math.sqrt(dot(v,v));
const norm=v=>{const l=len(v);return v.map(x=>x/l);};

test("crystal formation is wired as a zero-default GPU feature",()=>{
  assert.match(main,/particleGraphCrystal: 0/);
  assert.match(main,/particleGraphBondStrength: 0/);
  assert.match(main,/label: "diamond \/ tetrahedral"/);
  assert.match(main,/label: "simple cubic"/);
  assert.match(main,/label: "BCC \/ cube corners"/);
  assert.match(main,/legacy crystal length override \(0 = bond length\)/);
  assert.match(main,/particleGraphCrystalSpacing: 0/);
  assert.match(main,/\["graphCrystal", "particleGraphCrystal", 0, 3, true\]/);
  assert.match(host,/Particles \/ Crystal Bond Formation/);
  assert.match(host,/entryPoint: "particleCrystalBondMain"/);
  assert.match(host,/binding: 59, resource: \{ buffer: neighborScratchBuffer \}/);
  assert.match(host,/binding: 82, resource: \{ buffer: crystalFrameBuffer \}/);
  assert.match(field,/fn particleCrystalBondMain/);
});

test("simple cubic uses three orthogonal projected-cube edge axes",()=>{
  for(let i=0;i<3;i++){
    const a=SC[i*2], b=SC[i*2+1];
    assert.ok(Math.abs(dot(a,a)-1)<1e-12);
    assert.ok(Math.abs(dot(a,b)+1)<1e-12);
  }
  assert.ok(Math.abs(dot(SC[0],SC[2]))<1e-12);
  assert.ok(Math.abs(dot(SC[0],SC[4]))<1e-12);
  assert.ok(Math.abs(dot(SC[2],SC[4]))<1e-12);
  assert.match(field,/if \(mode == 2u\) \{ return 6u; \}/);
});

test("diamond uses reciprocal complementary tetrahedral sublattices",()=>{
  for(let i=0;i<4;i++){
    assert.ok(Math.abs(dot(DIA_A[i],DIA_A[i])-1)<1e-12);
    assert.ok(Math.abs(dot(DIA_A[i],DIA_B[i])+1)<1e-12);
    for(let j=i+1;j<4;j++){
      assert.ok(Math.abs(dot(DIA_A[i],DIA_A[j])+1/3)<1e-12);
    }
  }
  assert.match(field,/return select\(targetDirection, -targetDirection, sublattice != 0u\)/);
  assert.match(field,/return site;\s*}\s*return site \^ 1u/s);
  assert.match(field,/\(\(index \^ candidate\) & 1u\) != 0u/);
});

test("BCC retains the eight projected cube-corner directions",()=>{
  for(let i=0;i<8;i+=2){
    assert.ok(Math.abs(dot(BCC[i],BCC[i])-1)<1e-12);
    assert.ok(Math.abs(dot(BCC[i],BCC[i+1])+1)<1e-12);
  }
  assert.match(field,/if \(mode == 3u\) \{ return 8u; \}/);
});

test("formation searches the full 192-candidate window per missing site",()=>{
  assert.match(field,/PARTICLE_NEIGHBOR_WINDOW: u32 = 192u/);
  assert.match(field,/crystalBestCandidate: array<u32, 8>/);
  assert.match(field,/particleCrystalSiteFromCode/);
  assert.match(field,/alignment > 0\.55/);
  assert.match(field,/crystalBestCandidate\[crystalSite\] = candidate/);
  assert.match(field,/particleNeighborScratch\[base \+ site\]/);
  assert.match(field,/crystalLockedMask != fullCrystalMask/);
});



test("legacy structural crystals default to the shared Bond Length",()=>{
  assert.doesNotMatch(field,/fn particleCrystalAutoSpacing/);
  assert.match(field,/let bondLength = max\(\s*particleConfig\.graphDynamics\.w/);
  assert.match(field,/select\(bondLength, spacingOverride, spacingOverride > 1e-6\)/);
  assert.match(field,/crystalRestLength \* 1\.75/);
  assert.match(field,/Only crystal\s*\/\/ proposals are allowed to use the larger lattice-formation envelope/);
});

test("reciprocal proposals anneal before becoming locked",()=>{
  assert.match(field,/PARTICLE_EDGE_AGE_MAX: u32 = 3u/);
  assert.match(field,/let reciprocal = particleNeighborScratch/);
  assert.match(field,/particleEdgeIndex\(reciprocal\) == index/);
  assert.match(field,/let settled = alignment > 0\.96 && radialError < 0\.12/);
  assert.match(field,/age = min\(previousAge \+ 1u, PARTICLE_EDGE_AGE_MAX\)/);
  assert.match(field,/age = previousAge - 1u/);
  assert.match(field,/let locked = alreadyLocked \|\| age >= PARTICLE_EDGE_AGE_MAX/);
  assert.match(field,/particleEdgePackCrystal\(candidate, site, age, locked\)/);
});

test("crystal dynamics uses only structural edges for tension and frame advection",()=>{
  assert.match(field,/let crystalBonded = crystalActive && particleEdgeIsCrystal\(edge\)/);
  assert.match(field,/crystalActive && !crystalBonded/);
  assert.match(field,/Only structural edges advect the material frame/);
  assert.match(field,/cross\(delta, relativeVelocity\) \/ max\(distance2, 1e-12\)/);
  assert.doesNotMatch(field,/particleCrystalSiteAllowed/);
});

function bestBySite(origin,candidates,targets,spacing=1){
  const best=Array(targets.length).fill(null);
  for(const c of candidates){
    const d=sub(c.p,origin);
    const distance=len(d);
    const dir=norm(d);
    let site=0,align=-Infinity;
    for(let s=0;s<targets.length;s++){
      const a=dot(dir,targets[s]);
      if(a>align){align=a;site=s;}
    }
    const score=align-Math.abs(distance-spacing)/spacing*0.35;
    if(align>0.55 && (!best[site]||score>best[site].score)){
      best[site]={id:c.id,score};
    }
  }
  return best;
}

test("slightly noisy simple-cubic neighborhood recovers all six sites",()=>{
  const origin=[0,0,0];
  const candidates=SC.map((v,i)=>({
    id:i+1,
    p:v.map((x,k)=>x+(i*17+k*7)%5*0.006-0.012),
  }));
  candidates.push({id:100,p:[0.73,0.61,0.35]});
  candidates.push({id:101,p:[-0.42,0.33,0.81]});
  const best=bestBySite(origin,candidates,SC,1);
  assert.equal(best.filter(Boolean).length,6);
  assert.equal(new Set(best.map(x=>x.id)).size,6);
});

test("diamond A/B local motifs are mutually reciprocal",()=>{
  const aOrigin=[0,0,0];
  const bParticles=DIA_A.map((v,i)=>({id:i*2+1,p:v}));
  const aBest=bestBySite(aOrigin,bParticles,DIA_A,1);
  assert.equal(aBest.filter(Boolean).length,4);
  for(let site=0;site<4;site++){
    const b=bParticles[site];
    const reverse=bestBySite(
      b.p,
      [{id:0,p:aOrigin}],
      [DIA_B[site]],
      1
    );
    assert.equal(reverse[0].id,0);
  }
});
