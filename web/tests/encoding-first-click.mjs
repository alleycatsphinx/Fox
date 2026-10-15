import assert from "node:assert/strict";
import vm from "node:vm";
import {readFile} from "node:fs/promises";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const clearStart=main.indexOf("function clearEncoding() {");
const clearEnd=main.indexOf("function runControlAction(",clearStart);
const blitStart=main.indexOf("function requestEncodingBlit() {");
const blitEnd=main.indexOf("function clearEncoding()",blitStart);
assert(clearStart>0&&clearEnd>clearStart&&blitStart>0&&blitEnd>blitStart);
const calls=[];
const ctx={
  xyzDiscardCapture:false,xyzMergePending:true,xyzMerged:true,
  splatVoxelStagePending:true,splatVoxelizedThisFrame:true,
  cpuInput:{fieldVoxelizeEnabled:false,splatVoxelizeEnabled:false},
  xyzOccupancy:{clear(){calls.push("XYZ clear")}},
  splatSystem:{
    requestVoxelize(){calls.push("Gaussian source dirty")},
    setVoxelizeEnabled(v, invalidate){calls.push("Gaussian active "+v)}
  },
  voxelSystem:{
    clearEncoding(){calls.push("brick clear")},
    requestRebuild(){calls.push("brick rebuild")}
  },
  fluidSystem:{invalidateObstacles(){calls.push("obstacles")}},
  refreshControls(){calls.push("refresh")}
};
vm.runInNewContext(main.slice(blitStart,clearEnd)+"\nclearEncoding();",ctx);
assert.equal(ctx.xyzMergePending,false);
assert.equal(ctx.xyzMerged,false);
assert.equal(ctx.splatVoxelStagePending,false,
  "Clear must reset the prior source-stage pending flag");
assert.equal(ctx.splatVoxelizedThisFrame,false);
ctx.cpuInput.splatVoxelizeEnabled=true;
vm.runInNewContext("requestEncodingBlit();",ctx);
assert(calls.includes("brick rebuild"));
assert(calls.includes("Gaussian source dirty"));
const section = main.slice(
  main.indexOf('name: "splat-voxelize"'), main.indexOf('name: "voxelize"'));
assert.match(section,/splatSystem\.voxelSourceEnabled/);
assert.doesNotMatch(section,/xyzRestorePending/);
assert.match(main,/xyzOccupancy\.pollSourceAudit\(\)/);
assert.match(main,/field\("XYZ source pages", "xyzSourcePages"/);
assert.match(main,/field\("conventional pages", "xyzCompositePages"/);
console.log("Fox Clear -> first Encode resets independent source state cleanly");
