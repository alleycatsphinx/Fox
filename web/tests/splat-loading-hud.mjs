import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const bundle = JSON.parse(readFileSync(new URL("../fox-configurations.json", import.meta.url), "utf8"));

function makeHarness() {
  const start = main.indexOf("function updateSplatLoadProgress(progress = {}) {");
  const end = main.indexOf("const errorPanel = document.querySelector", start);
  assert.ok(start >= 0 && end > start);
  const timer = [];
  const hud = { hidden: true, classList: { toggle() {}, remove() {} } };
  const title = { textContent: "" };
  const fill = { style: { width: "" } };
  const meta = { textContent: "" };
  const fakeWindow = {
    setTimeout(callback, delay) {
      timer.push({ callback, delay, cancelled: false });
      return timer.length;
    },
    clearTimeout(id) {
      if (timer[id - 1]) timer[id - 1].cancelled = true;
    },
  };
  const create = new Function(
    "splatLoadHud", "splatLoadTitle", "splatLoadFill", "splatLoadMeta",
    "window", "formatLoadBytes",
    `let splatLoadHudHideTimer = null;
     let splatLoadHudDismissed = false;
     ${main.slice(start, end)}
     return updateSplatLoadProgress;`
  );
  const update = create(hud, title, fill, meta, fakeWindow, bytes => bytes + " B");
  return { update, timer, hud, title, meta };
}

test("Cedar Mill Creek Falls is first-visitor default with an enabled Gaussian source", () => {
  assert.match(main, /entry.name === "Cedar Mill Creek Falls"/);
  assert.match(main, /!localStorage.getItem\(CONFIG_STORAGE_KEY\)/);
  const cedar = bundle.library.entries.find(item => item.name === "Cedar Mill Creek Falls");
  assert.ok(cedar?.config);
  assert.equal(cedar.config.cpu.splat.enabled, true);
  assert.equal(cedar.config.cpu.splat.splitCompare, true);
  assert.match(cedar.config.cpu.splat.sourceUrl, /^https:\/\/lumalabs\.ai\/capture\//);
});

test("Gaussian loading HUD starts centered and disappears after 3000ms", () => {
  assert.match(html, /#splat-load-hud \{\s*position:fixed; left:50%; top:50%/);
  assert.match(html, /translate\(-50%,-50%\)/);
  assert.match(html, /LOADING GAUSSIAN SPLAT/);
  const h = makeHarness();
  h.update({ phase: "resolving", label: "Cedar", loaded: 0 });
  assert.equal(h.hud.hidden, false);
  assert.equal(h.timer.length, 1);
  assert.equal(h.timer[0].delay, 3000);
  h.update({ phase: "download", label: "Cedar", loaded: 250, total: 1000 });
  h.update({ phase: "complete", label: "Cedar", count: 200 });
  assert.equal(h.timer.length, 1, "streaming progress and completion must not restart timer");
  h.timer[0].callback();
  assert.equal(h.hud.hidden, true);
  h.update({ phase: "download", label: "Cedar", loaded: 900, total: 1000 });
  assert.equal(h.hud.hidden, true, "late streaming progress must not reopen HUD");
});

test("A later local file load starts a fresh three-second timer", () => {
  const h = makeHarness();
  h.update({ phase: "resolving", label: "first" });
  h.timer[0].callback();
  h.update({ phase: "read", label: "second.ply", loaded: 0 });
  assert.equal(h.hud.hidden, false);
  assert.equal(h.timer.length, 2);
  assert.equal(h.timer[1].delay, 3000);
});
