import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
const splat=await readFile(new URL("../src/splat.js",import.meta.url),"utf8");

const helperStart=main.indexOf("function requestDefaultTsdfCapture");
const helperEnd=main.indexOf("function scheduleDefaultTsdfCapture",helperStart);
const helper=main.slice(helperStart,helperEnd);
assert.doesNotMatch(helper,/splatEnabled/);
assert.match(helper,/!splatSystem\.count/);
assert.match(helper,/splatSystem\.requestXYZCapture\(\)/);

const actionStart=main.indexOf('if (action === "captureXYZ")');
const actionEnd=main.indexOf('if (action === "clearXYZ")',actionStart);
const action=main.slice(actionStart,actionEnd);
assert.match(action,/requestDefaultTsdfCapture\("Camera TSDF"\)/);

const captureGateStart=main.indexOf("// Capture uses its own command buffer");
const captureGateEnd=main.indexOf("if (",captureGateStart+40);
const captureArea=main.slice(captureGateStart,captureGateStart+1500);
assert.match(captureArea,/xyzOccupancy\.pending && xyzOccupancy\.hasPositionView/);
assert.match(captureArea,/splatSystem\.count > 0/);
assert.doesNotMatch(captureArea,/cpuInput\.splatEnabled/);

assert.match(splat,/const splatViewActive = renderEnabled \|\| xyzCaptureRequested/);
assert.match(splat,/if \(splatViewActive\) requestDepthSort/);
assert.match(splat,/!xyzRenderBindGroup \|\| !count \|\| sortBusy/);
assert.match(splat,/Splat \/ Project Hidden XYZ Capture/);

console.log("Camera TSDF capture remains active and camera-current while Gaussian display is hidden");

const scheduleStart = main.indexOf("function scheduleDefaultTsdfCapture");
const scheduleEnd = main.indexOf("function completeInteractiveSplatLoad", scheduleStart);
const schedule = main.slice(scheduleStart, scheduleEnd);
assert.match(schedule, /xyzOccupancy\.pending \|\| xyzMergePending/);
assert.match(schedule, /retryFrames > DEFAULT_TSDF_RETRY_FRAMES/);
assert.match(schedule, /requestAnimationFrame\(attempt\)/);
assert.match(schedule, /cancelScheduled: false/);
assert.match(main, /const DEFAULT_TSDF_RETRY_FRAMES = 240/);
assert.match(main, /function cancelScheduledDefaultTsdfCapture\(\)/);
assert.match(
  main,
  /async function loadSplatUrlFromControls\(\)[\s\S]*cancelScheduledDefaultTsdfCapture\(\)/
);
assert.match(
  main,
  /async function loadLocalSplatFile\(file\)[\s\S]*cancelScheduledDefaultTsdfCapture\(\)/
);
assert.match(
  main,
  /if \(splatNeedsLoad\) \{[\s\S]*cancelScheduledDefaultTsdfCapture\(\)[\s\S]*splatStatus = "loading\.\.\."/
);
