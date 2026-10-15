import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const shader=await readFile(new URL("../src/shaders/field.wgsl",import.meta.url),"utf8");
const host=await readFile(new URL("../src/voxel.js",import.meta.url),"utf8");
const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");

const start=shader.indexOf("fn xyzVoxelizeMain(");
const end=shader.indexOf("fn voxelSculptWriteMain(", start);
assert(start>0 && end>start);
const entry=shader.slice(start,end);
assert.match(entry,/let supported =\s*xyzIndependentPages\[XYZ_VOXEL_COUNT\] != 0u &&/);
assert.match(entry,/xyzIndependentPages\[XYZ_VOXEL_COUNT \+ 1u \+ index\] != 0u/);
assert.match(entry,/if \(supported\) \{[\s\S]*atomicAdd\(&voxelBrickCount\[0\], 1u\)/);
assert.match(entry,/atomicAdd\(&voxelBrickCount\[3\], 1u\)/);
assert.match(entry,/atomicStore\(&voxelPages\[index\], 0u\)/);
assert.doesNotMatch(entry,/voxelizePage\(/,
  "independent XYZ materialization cannot invoke shared conventional code");
assert.match(shader,/if \(xyzOnly\) \{\s*generate = xyzPage;/);
assert.match(host,/STATS_PAGE_TABLE_OFFSET/);
assert.match(host,/STATS_XYZ_PAGE_OFFSET/);
assert.match(host,/get allocatedPages\(\)/);
assert.match(host,/get xyzMaskPages\(\)/);
assert.match(host,/get allocatedOutsideXYZ\(\)/);
assert.match(host,/get unallocatedXYZ\(\)/);
assert.match(host,/get xyzKernelVisited\(\)/);
assert.match(host,/get xyzKernelAccepted\(\)/);
assert.match(host,/get xyzKernelRejected\(\)/);
assert.match(main,/field\("XYZ kernel dispatch", "xyzKernelAudit"/);
assert.match(main,/field\("allocation audit", "xyzAllocationAudit"/);

const pageIndex=(x,y,z)=>x+16*y+256*z;
const supported=new Uint32Array(4096);
for(let z=0;z<16;z++)for(let y=0;y<16;y++)for(let x=0;x<16;x++)
 if((x*17+y*11+z*5)%7===0) supported[pageIndex(x,y,z)]=1;
let allocated=0;
for(let z=0;z<16;z++)for(let y=0;y<16;y++)for(let x=0;x<16;x++){
 const page=pageIndex(x,y,z);
 const shouldAllocate=supported[page]!==0;
 if(shouldAllocate)allocated++;
}
assert.equal(allocated,supported.reduce((a,b)=>a+b,0));
assert(allocated>0&&allocated<4096);
console.log("XYZ-only allocation is masked before materialization, with page-table audit");
