import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const a=main.indexOf("function preferredNumericRange(spec) {");
const b=main.indexOf("function applySavedNumericRanges(",a);
assert.ok(a>=0 && b>a);
const preferred=runInNewContext(main.slice(a,b)+";preferredNumericRange", {Math});
const check=(key,index,min,max)=>{
 const range=preferred({key,index});
 assert.equal(range?.[0],min,key+" min");
 assert.equal(range?.[1],max,key+" max");
};
const pi=3.14;
for(const stem of ["particleEmitter","particleEmitterMouse","particleCollector"]){
 for(const axis of [0,1,2]){
  check(stem+"Position",axis,-0.5,0.5);
  check(stem+"Rotation",axis,-pi,pi);
  check(stem+"Scale",axis,0,1);
 }
}
for(const stem of ["sceneTranslationScale","fractalTranslationScale","fractalBTranslationScale"]){
 check(stem,0,-0.5,0.5);check(stem,3,0,1);
}
for(const stem of ["fractalRotationScale","asteroidRotationScale"]){
 check(stem,0,-pi,pi);check(stem,3,0,1);
}
check("fractalBRotationA",0,-pi,pi);
check("fractalBRotationB",1,-pi,pi);
check("fractalBRotationC",2,-pi,pi);
check("asteroidPositionScale",2,-0.5,0.5);
check("asteroidPositionScale",3,0,1);
check("splatScale",null,0,1);
check("particleEmitterNoise",1,-1,1);
check("particleEmitterVelocity",2,-1,1);
assert.match(main,/Math\.min\(preferred \? preferred\[0\].*value\)/);
assert.match(main,/Math\.max\(preferred \? preferred\[1\].*value\)/);
assert.match(main,/numericRanges: Object\.fromEntries\(controlInputs/);
assert.match(main,/applySavedNumericRanges\(saved\.ui\?\.numericRanges\)/);
const loadStart=main.indexOf("function applyConfig(");
const clear=main.indexOf("clearEncoding({ refresh: false });",loadStart);
const applyGpu=main.indexOf("const gpu = saved.gpu",loadStart);
assert.ok(clear>loadStart && clear<applyGpu,"clear existing geometry before applying scene");
assert.match(main,/sceneXYZClearPending = !xyzOccupancy\.clear\(\)/);
assert.match(main,/!xyzMergePending && !sceneXYZClearPending/);
assert.match(main,/sceneXYZClearPending && xyzOccupancy\.clear\(\)/);
assert.match(main,/cpuInput\.encoderBlitOnLoad = blitOnLoadRequested;/);
assert.doesNotMatch(main,/blitOnLoadRequested && !consumeBlitOnLoad/);
const request=main.slice(loadStart,main.indexOf("const SYSTEM_SPLAT_SOURCES",loadStart));
assert.match(request,/if \(blitOnLoadRequested && !splatNeedsLoad\)/);
assert.match(request,/if \(cpuInput\.fieldVoxelizeEnabled \|\|/);
assert.match(request,/requestEncodingBlit\(\);/);
console.log("FOX v193 scene reset, SDF re-encode, and transform ranges verified");
