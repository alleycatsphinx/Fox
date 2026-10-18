import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");

const blitStart = main.indexOf("function requestEncodingBlit() {");
const clearStart = main.indexOf("function clearEncoding(", blitStart);
const clearEnd = main.indexOf("function runControlAction(", clearStart);
assert(blitStart > 0 && clearStart > blitStart && clearEnd > clearStart);

const calls = [];
const ctx = {
  xyzDiscardCapture: false,
  xyzMergePending: true,
  xyzMerged: true,
  encodingRequested: false,
  splatVoxelizedThisFrame: true,
  cpuInput: {
    fieldVoxelizeEnabled: true,
    splatVoxelizeEnabled: true,
    xyzVoxelInputStatus: "ready",
  },
  xyzOccupancy: { clear() { calls.push("XYZ clear"); } },
  splatSystem: {
    requestVoxelize() { calls.push("Gaussian source dirty"); },
    setVoxelizeEnabled(v, invalidate) {
      calls.push("Gaussian active " + v + " invalidate=" + invalidate);
    },
  },
  voxelSystem: {
    clearEncoding() { calls.push("brick clear"); },
    requestRebuild() { calls.push("brick rebuild"); },
  },
  fluidSystem: { invalidateObstacles() { calls.push("obstacles"); } },
  refreshControls() { calls.push("refresh"); },
  cancelScheduledDefaultTsdfCapture() { calls.push("cancel scheduled TSDF"); },
};

vm.runInNewContext(main.slice(blitStart, clearEnd), ctx);

vm.runInNewContext("clearEncoding();", ctx);
assert.equal(ctx.xyzMergePending, false);
assert.equal(ctx.xyzMerged, false);
assert.equal(ctx.splatVoxelizedThisFrame, false);
assert.equal(ctx.cpuInput.fieldVoxelizeEnabled, true);
assert.equal(ctx.cpuInput.splatVoxelizeEnabled, true);
assert(calls.includes("brick clear"));
assert(calls.includes("XYZ clear"));

ctx.xyzMergePending = true;
ctx.xyzMerged = true;
calls.length = 0;
vm.runInNewContext("clearEncoding({ clearXYZ: false, refresh: false });", ctx);
assert.equal(ctx.xyzMergePending, true);
assert.equal(ctx.xyzMerged, true);
assert(!calls.includes("XYZ clear"));
assert(!calls.includes("refresh"));

calls.length = 0;
vm.runInNewContext("requestEncodingBlit();", ctx);
assert(calls.includes("brick rebuild"));
assert.equal(ctx.encodingRequested, true);
assert(calls.includes("Gaussian source dirty"));
assert(calls.some((call) => call.startsWith("Gaussian active false")));

assert.match(main, /actionField\("data", "encodeEncoding", "\[encode\]"\)/);
assert.match(main, /actionField\("data", "clearEncoding", "\[clear\]"\)/);
assert.match(
  main,
  /cpuInput\.encoderStreaming && encodingSourceSelected\(\)[\s\S]*clearEncoding\(\{ clearXYZ: false, refresh: false \}\);[\s\S]*requestEncodingBlit\(\)/
);
assert.match(
  main,
  /name: "source-grid-conventional-clear"[\s\S]*encodingRequested &&[\s\S]*splatSystem\.voxelDirty/
);
assert.match(
  main,
  /name: "voxelize"[\s\S]*encodingRequested &&[\s\S]*encodingSourceSelected\(\)/
);
const sourceToggleStart = main.indexOf(
  '} else if (spec.key === "fieldVoxelizeEnabled")'
);
const sourceToggleSection = main.slice(
  sourceToggleStart,
  main.indexOf('spec.key === "voxelRefinedParentWireframeEnabled"', sourceToggleStart)
);
assert.match(sourceToggleSection, /Persistent source selection/);
assert.match(sourceToggleSection, /setVoxelizeEnabled\(false, false\)/);
assert.doesNotMatch(sourceToggleSection, /requestVoxelize\(\)/);
assert.doesNotMatch(sourceToggleSection, /requestRebuild\(\)/);
assert.match(
  main,
  /setSourceRevision\([\s\S]*cpuInput\.encoderStreaming \|\| encodingRequested/
);
assert.match(
  main,
  /writeConfig\([\s\S]*cpuInput\.encoderStreaming \|\| encodingRequested/
);
assert.match(main, /fieldVoxelize: cpuInput\.fieldVoxelizeEnabled/);
assert.match(main, /voxelize: cpuInput\.splatVoxelizeEnabled/);

const sourceSection = main.slice(
  main.indexOf('name: "source-grid-conventional-clear"'),
  main.indexOf('name: "voxelize"')
);
assert.match(sourceSection, /splatSystem\.encodeVoxelize/);
assert.match(sourceSection, /voxelSystem\.encodeFieldSourceGrid/);
assert.doesNotMatch(sourceSection, /splatSystem\.voxelSourceEnabled/);
assert.doesNotMatch(sourceSection, /xyzRestorePending/);
assert.match(main, /xyzOccupancy\.pollSourceAudit\(\)/);
assert.match(main, /field\("XYZ source pages", "xyzSourcePages"/);
assert.match(main, /field\("conventional pages", "xyzCompositePages"/);

console.log("Fox persistent source encoding and clear-before-encode tests passed");
