import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source=(name)=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
const main=source("src/main.js");
const particles=source("src/particles.js");
const voxel=source("src/voxel.js");

test("Inspector registers real FOX GPU resources and render targets",()=>{
  assert.match(main,/createGpuMemoryInspector\(device\)/);
  for(const key of ["particle-state","particle-neighbors","particle-agents",
    "voxel-pages","voxel-distance","voxel-refined","voxel-deep","voxel-nodes",
    "field-color","field-depth"]){
    assert(main.includes('"'+key+'"'),"Missing resource "+key);
  }
  assert.match(main,/gpuMemoryInspector\.setFrame\(state\.frame\)/);
  assert.match(main,/fieldDepthView = fieldDepthTexture\.createView\(\);[\s\S]*?registerTexture\("field-color"/);
});
test("Inspectable producer buffers opt into COPY_SRC",()=>{
  for(const label of ["Particles / State","Particles / Nearest Neighbors","Particles / Agent State"]){
    const start=particles.indexOf('label: "'+label+'"');
    assert(start>=0,label);
    assert.match(particles.slice(start,start+210),/GPUBufferUsage\.COPY_SRC/);
  }
  for(const label of ["Voxel / Distance Bricks","Voxel / Adaptive Brick Pool L1",
    "Voxel / Adaptive Deep Brick Pool L2-L5"]){
    const start=voxel.indexOf('label: "'+label+'"');
    assert(start>=0,label);
    assert.match(voxel.slice(start,start+225),/GPUBufferUsage\.COPY_SRC/);
  }
});
test("Scene HUD status metrics initialize before configuration import",()=>{
  const metric=main.indexOf("let cameraMeasuredVelocity = 0;");
  const load=main.indexOf("let encodingRestartSnapshot = null;");
  assert(metric>0&&metric<load);
});
