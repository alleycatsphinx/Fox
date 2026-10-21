import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
const main=source("src/main.js");
const particle=source("src/particles.js");
const wgsl=source("src/shaders/field.wgsl");

test("Collector UI offers density and one shared collection threshold",()=>{
  assert.match(main,/\{value:3,label:"density threshold"\}/);
  assert.match(main,/field\("collection threshold","particleCollectorThreshold"/);
  assert.doesNotMatch(main,/field\("motion threshold","particleCollectorThreshold"/);
});
test("Collector method 3 survives config reload, and legacy motion values migrate",()=>{
  assert.match(main,/Math\.min\(collector\.method, 3\)/);
  assert.match(main,/const collectionThreshold = Number\.isFinite\(collector\.collectionThreshold\)/);
  assert.match(main,/collector\.collectionThreshold\s*\n\s*\? collector\.collectionThreshold : collector\.motionThreshold/);
  assert.equal((main.match(/collectionThreshold: cpuInput\.particleCollectorThreshold/g)||[]).length,2);
  assert.match(particle,/collector\.collectionThreshold \?\? collector\.motionThreshold/);
});
test("GPU collection mode 3 uses resolved neighbor count and shared threshold",()=>{
  const collect=wgsl.slice(wgsl.indexOf("fn particleCollectMain("),wgsl.indexOf("fn particleEmitMain("));
  assert.match(collect,/method == 2u[\s\S]*length\(state\.velocityLife\.xyz\) >= particleEmissionConfig\.settings\.x/);
  assert.match(collect,/method == 3u[\s\S]*resolved \+= 1u/);
  assert.match(collect,/if \(f32\(resolved\) < particleEmissionConfig\.settings\.x\) \{ return; \}/);
  assert.match(collect,/if \(!particleInsideCollector\(state\.positionRadius\.xyz\)\) \{ return; \}/);
  assert.match(collect,/particleNeighbors\[firstNeighbor \+ slot\] != PARTICLE_EMPTY/);
});
