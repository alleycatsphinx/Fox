import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {Script} from "node:vm";
import {selectFoxMode, fullFoxUrl, pocketFoxUrl, POCKET_QUALITY,
  clampPocketQuality} from "../src/pocket-profile.js";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const boot=readFileSync(new URL("../src/boot.js",import.meta.url),"utf8");
const pocket=readFileSync(new URL("../src/pocket.js",import.meta.url),"utf8");
const wgsl=readFileSync(new URL("../src/shaders/pocket.wgsl",import.meta.url),"utf8");

test("phones enter Pocket; desktops and narrow desktop windows retain full FOX",()=>{
  assert.equal(selectFoxMode({userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)",viewportWidth:390,coarsePointer:true}),"pocket");
  assert.equal(selectFoxMode({userAgent:"Mozilla/5.0 (Linux; Android 16; Pixel 8) AppleWebKit Mobile",viewportWidth:432,coarsePointer:true}),"pocket");
  assert.equal(selectFoxMode({userAgent:"Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X)",viewportWidth:810,coarsePointer:true}),"pocket");
  assert.equal(selectFoxMode({userAgent:"Desktop Chrome",viewportWidth:390,coarsePointer:false}),"full");
  assert.equal(selectFoxMode({userAgent:"Desktop touch Windows",viewportWidth:390,coarsePointer:true}),"full");
  assert.equal(selectFoxMode({userAgent:"Desktop Chrome",viewportWidth:1480,coarsePointer:false}),"full");
});
test("explicit overrides, URLs and quality choices",()=>{
  assert.equal(selectFoxMode({search:"?fox=full",userAgent:"iPhone",viewportWidth:390}),"full");
  assert.equal(selectFoxMode({search:"?fox=pocket",userAgent:"Desktop Chrome"}),"pocket");
  assert.equal(fullFoxUrl("https://example.com/?x=1&fox=pocket"),"https://example.com/?x=1&fox=full");
  assert.equal(pocketFoxUrl("https://example.com/?x=1&fox=full"),"https://example.com/?x=1&fox=pocket");
  assert.equal(POCKET_QUALITY.eco.particles,1024);
  assert.equal(POCKET_QUALITY.high.particles,4096);
  assert.equal(clampPocketQuality("unknown"),"balanced");
});
test("mobile entry does not import expensive desktop modules",()=>{
  assert.match(html,/src="\.\/src\/boot\.js/);
  assert.doesNotMatch(html,/<script type="module" src="\.\/src\/main\.js/);
  assert.match(boot,/if \(mode === "pocket"\) await import\("\.\/pocket\.js/);
  assert.match(boot,/else await import\("\.\/main\.js/);
  assert.doesNotMatch(pocket,/createVoxelSystem|createFluidSystem|createGaussianSplatSystem|createParticleSystem/);
  assert.match(html,/foxMode !== "full"/);
  assert.match(html,/foxMode === "pocket"/);
  assert.match(html,/#pocket-ui/);
  assert.match(html,/#view \{ touch-action:none;/);
});
test("Pocket renders a constrained interactive sphere/particle scene",()=>{
  assert.match(html,/id="pocket-quality"/);
  assert.match(html,/id="pocket-pause"/);
  assert.match(html,/id="pocket-reset"/);
  assert.match(html,/id="pocket-full"/);
  assert.match(pocket,/powerPreference:"low-power"/);
  assert.match(pocket,/startCanvasFallback\("WebGPU unavailable"\)/);
  assert.match(pocket,/const uniform = device\.createBuffer\(/);
  assert.match(pocket,/frameIndex === 60/);
  assert.match(pocket,/slowFrames >= 25/);
  assert.match(pocket,/window\.__foxStartup\?\.complete\(\)/);
  assert.match(pocket,/canvas\.addEventListener\("pointermove"/);
  assert.match(wgsl,/@vertex fn particleVertex/);
  assert.match(wgsl,/@fragment fn backgroundFragment/);
  assert.match(wgsl,/fn pointOnSphere/);
  assert.doesNotMatch(wgsl,/var<storage/);
});


test("every inline classic script parses without duplicate declarations",()=>{
  const inline = html.split("<script>").slice(1).map(part=>part.split("</script>")[0]).filter(Boolean);
  assert(inline.length >= 3, "expected startup, error-handler and deployment inline scripts");
  for (const [index, source] of inline.entries()) {
    assert.doesNotThrow(()=>new Script(source,{filename:"FOX inline script "+index}));
  }
  // The deployment seed must not overwrite a Pocket visitor's saved config.
  assert.equal(html.split("const phone = ").length-1,1);
});
