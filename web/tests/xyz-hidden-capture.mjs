import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
const splat=await readFile(new URL("../src/splat.js",import.meta.url),"utf8");

const actionStart=main.indexOf('if (action === "captureXYZ")');
const actionEnd=main.indexOf('if (action === "clearXYZ")',actionStart);
const action=main.slice(actionStart,actionEnd);
assert.doesNotMatch(action,/splatEnabled/);
assert.match(action,/!splatSystem\.count/);
assert.match(action,/splatSystem\.requestXYZCapture\(\)/);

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
