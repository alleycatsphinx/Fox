import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
const main = readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
const host = readFileSync(new URL("../src/particles.js",import.meta.url),"utf8");
const field = readFileSync(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
const html = readFileSync(new URL("../index.html",import.meta.url),"utf8");

test("particle sort controls and neighbor searches precede update controls",()=>{
  const particles=main.indexOf('subgroup("particles", [');
  const sort=main.indexOf('subgroup("sort", [',particles);
  const updates=main.indexOf('subgroup("updates", [',particles);
  assert(particles>=0 && particles<sort && sort<updates);
  for(const key of ["particleSortSpaceFillingCurveEnabled","particleSortCurveRotationEnabled",
    "particleSortDimensionality","particleSortNeighborSubgraphEnabled","particleNeighborSearches"])
    assert(main.includes(key),key);
  assert.match(main,/value: 6, label: "6D \(stub: uses 3D\)"/);
  for(const label of ["neighbor searches","simulation speed","physics passes","communication hops","lighting passes"])
    assert(main.includes('field("'+label+'"'),label);
});
test("settings survive snapshot, load, and GPU update",()=>{
  assert.match(main,/sort: \{\s*spaceFillingCurve: cpuInput\.particleSortSpaceFillingCurveEnabled/);
  assert.match(main,/neighborSearches: cpuInput\.particleNeighborSearches/);
  assert.match(main,/const sortSettings = particles\.sort \?\? \{\}/);
  assert.match(main,/sortSettings\.dimensionality === 6 \? 6 : 3/);
  assert.match(main,/\["neighborSearches", "particleNeighborSearches", 1, 8, true\]/);
  assert.match(main,/sortSpaceFillingCurve: cpuInput\.particleSortSpaceFillingCurveEnabled/);
  assert.match(main,/sortNeighborSubgraph: cpuInput\.particleSortNeighborSubgraphEnabled/);
  assert.match(main,/neighborSearchUpdates: cpuInput\.particleNeighborSearches/);
  assert.match(main,/sortDimensionalityRequested: cpuInput\.particleSortDimensionality/);
});
test("3D Morton and linear cell orderings each cover the 64 cubed grid",()=>{
  const morton=(x,y,z)=>{
    let key=0;
    for(let bit=0;bit<6;bit++){
      key|=((x>>>bit)&1)<<(3*bit);
      key|=((y>>>bit)&1)<<(3*bit+1);
      key|=((z>>>bit)&1)<<(3*bit+2);
    }
    return key;
  };
  const seenMorton=new Uint8Array(64**3), seenLinear=new Uint8Array(64**3);
  for(let z=0;z<64;z++)for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const linear=x+y*64+z*4096, curve=morton(x,y,z);
    assert(!seenMorton[curve] && !seenLinear[linear]);
    seenMorton[curve]=seenLinear[linear]=1;
  }
  assert(seenMorton.every(Boolean) && seenLinear.every(Boolean));
  assert.match(field,/particleConfig\.renderControl\.y & 1u/);
  assert.match(field,/return coord\.x \+ coord\.y \* 64u \+ coord\.z \* 4096u/);
  assert.match(field,/return x \| \(y << 1u\) \| \(z << 2u\)/);
});
test("neighbor searches encode distinct per-search GPU snapshots",()=>{
  assert.match(host,/PARTICLE_MAX_NEIGHBOR_SEARCHES = 8/);
  assert.match(host,/encoder\.copyBufferToBuffer\(\s*searchConfigBuffers/);
  assert.match(host,/localityQuaternion\(\(localityRotationIndex \+ search\) >>> 0\)/);
  assert.match(host,/device\.queue\.writeBuffer\(searchConfigBuffers\[search\], 0, snapshot\)/);
  assert.match(host,/function encodeNeighborSearches\(encoder, workgroups\)/);
  assert.match(host,/neighborSubgraphEnabled \? PARTICLE_NEIGHBOR_RELAXATIONS : 0/);
  assert.match(host,/nextSearches !== neighborSearches\) spatialDirty = true/);
  assert.match(host,/sortDimensionalityRequested === 6 \? 6 : 3/);
  assert.match(host,/const PARTICLE_CONFIG_BYTES = 384/);
});
test("WebGPU shaders and host are cache-busted consistently",()=>{
  assert.match(field,/renderControl: vec4<u32>/);
  assert.match(main,/particles\.js\?v=20261023-sort201/);
  assert.match(html,/main\.js\?v=20261023-sort201/);
});
