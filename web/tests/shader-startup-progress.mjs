import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const bootstrapStart = html.lastIndexOf(
  "<script>",
  html.indexOf('const overlay = document.querySelector("#fox-startup");')
);
assert.ok(bootstrapStart >= 0, "bootstrap exists before main module");
const bootstrapEnd = html.indexOf("</script>", bootstrapStart);
const script = html.slice(bootstrapStart + "<script>".length, bootstrapEnd);

function mockStartup() {
  assert.ok(script, "inline startup progress script is present before module load");
  const elements = new Map([
    ["#fox-startup", {hidden:false}],
    ["#fox-startup-stage", {textContent:"Preparing WebGPU…"}],
    ["#fox-startup-fill", {style:{width:"3%"}}],
  ]);
  const window = {};
  runInNewContext(script, {
    document:{querySelector:id=>elements.get(id)},
    window,
    Number,
    String,
  });
  return {startup:window.__foxStartup, elements};
}

test("startup overlay exists before the module; only displays during startup", () => {
  assert.ok(html.includes('id="fox-startup" role="status" aria-live="polite"'));
  assert.ok(html.includes('id="fox-startup-track"'));
  assert.ok(html.includes('id="fox-startup-stage"'));
  assert.ok(html.includes('#fox-startup[hidden] { display:none; }'));
  assert.ok(html.indexOf('id="fox-startup"') < html.indexOf('<script type="module"'));
  assert.ok(html.includes("Initialization stages · not elapsed-time progress"));
});

test("startup progress stays monotonic and bounded while compiling shaders", () => {
  const {startup,elements} = mockStartup();
  startup.update("Compiling Fox Field…", 27);
  assert.equal(elements.get("#fox-startup-stage").textContent, "Compiling Fox Field…");
  assert.equal(elements.get("#fox-startup-fill").style.width, "27%");
  startup.update("Older report", 10);
  assert.equal(elements.get("#fox-startup-fill").style.width, "27%");
  startup.update("Building GPU pipelines", 1000);
  assert.equal(elements.get("#fox-startup-fill").style.width, "99%");
  startup.complete();
  assert.equal(elements.get("#fox-startup").hidden, true);
  assert.equal(elements.get("#fox-startup-fill").style.width, "100%");
  startup.update("Late event", 40);
  assert.equal(elements.get("#fox-startup-stage").textContent, "Ready");
});

test("fatal startup errors dismiss progress so errors remain visible", () => {
  const {startup,elements} = mockStartup();
  startup.fail();
  assert.equal(elements.get("#fox-startup").hidden, true);
  assert.ok(html.includes("window.__foxStartup?.fail();"));
  assert.ok(main.includes("startupProgress?.fail();"));
});

test("startup stages follow GPU operations and dismiss after first render frame", () => {
  const markers = [
    'Requesting WebGPU adapter…',
    'Fetching shader sources…',
    'Shader sources ready',
    'Compiling " + label',
    'Building GPU pipelines…',
    'Building voxel pipelines…',
    'Preparing fluid simulation…',
    'Preparing particle systems…',
    'Setting up controls and renderer…',
    'Rendering first frame…',
  ];
  let last = 0;
  for (const marker of markers) {
    const position=main.indexOf(marker, last);
    assert.ok(position >= last, "missing or reordered startup marker: " + marker);
    last=position+marker.length;
  }
  assert.ok(main.includes("await module.getCompilationInfo()"));
  assert.ok(main.includes("requestAnimationFrame(() => startupProgress?.complete())"));
});
