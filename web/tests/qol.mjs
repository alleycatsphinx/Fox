import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CONFIG_BYTES } from "../src/config.js";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const shader = await readFile(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

assert.equal(CONFIG_BYTES, 416);
assert.match(main, /CONFIG_SCHEMA_VERSION = 34/);
const schemaDeclarationIndex = main.indexOf("const CONFIG_SCHEMA_VERSION = 34;");
const schemaFirstUseIndex = main.indexOf('configStatus.textContent = "v" + CONFIG_SCHEMA_VERSION;');
assert.ok(schemaDeclarationIndex >= 0);
assert.ok(schemaFirstUseIndex > schemaDeclarationIndex);
assert.match(main, /function migrateV23ToV24/);
assert.match(main, /function migrateV24ToV25/);
assert.match(main, /function migrateV25ToV26/);
assert.match(main, /function migrateV26ToV27/);
assert.match(main, /function migrateV27ToV28/);
assert.match(main, /function migrateV28ToV29/);
assert.match(main, /function migrateV29ToV30/);
assert.match(main, /function migrateV30ToV31/);
assert.match(main, /function migrateV31ToV32/);
assert.match(main, /function migrateV32ToV33/);
assert.match(main, /function migrateV33ToV34/);
assert.match(main, /e\.code === "KeyP"/);
assert.match(main, /function togglePause\(\)/);
assert.match(main, /if \(paused\) return/);
assert.match(main, /motionAcceleration/);
assert.match(main, /motionDeceleration/);
assert.match(main, /camera\.velocity/);
assert.match(main, /e\.code === "KeyO"/);
assert.match(main, /function setOrbitMode/);
assert.match(main, /camera\.mode === "orbit"/);
assert.match(main, /camera orbit/);
assert.match(main, /camera move/);
assert.match(main, /camera look/);
assert.match(main, /camera locked/);
assert.match(main, /camera free/);
assert.match(main, /navigationSystem\.setPosition\(travel\.stop\)/);
assert.match(main, /function refreshCameraStatus/);
const voxelRevisionStart = main.indexOf("function syncVoxelSourceRevision()");
const voxelRevisionEnd = main.indexOf("function frame(", voxelRevisionStart);
const voxelRevisionBlock = main.slice(voxelRevisionStart, voxelRevisionEnd);
assert.doesNotMatch(voxelRevisionBlock, /state\.time/);
assert.doesNotMatch(voxelRevisionBlock, /Math\.floor/);
assert.match(voxelRevisionBlock, /voxelSystem\.setSourceRevision/);
assert.match(main, /canvas\.addEventListener\("wheel"/);
assert.match(main, /camera\.orbitRadius \* zoomFactor/);
assert.match(main, /passive: false/);
assert.match(main, /bool-toggle/);
assert.match(main, /color-control/);
assert.match(main, /numeric-control/);
assert.match(main, /precision-slider-panel/);
assert.match(main, /panelGeometrySnapshot/);
assert.match(main, /applyPanelGeometry/);
assert.ok(main.includes('subgroup("render"'));
assert.ok(main.includes('subgroup("encode"'));
assert.doesNotMatch(main, /name: "encode"/);
assert.match(main, /name: "source data"/);
assert.ok(main.includes('subgroup("encode"'));
assert.doesNotMatch(main, /name: "encode"/);
assert.match(main, /name: "ui"/);
assert.match(main, /field\("font size", "uiFontSize"/);
assert.match(main, /field\("slider width", "uiSliderWidth"/);
assert.match(main, /function applyUiPreferences/);
assert.match(main, /function restructureConfigGroups\(\)/);
assert.match(main, /name: "view"/);
assert.match(main, /scale\.label = "sub sample"/);
assert.match(main, /voxels\.name = "voxels"/);
assert.match(main, /name: "diagnostics"/);
assert.match(main, /renderDiagnostics\.name = "rendering"/);
assert.match(main, /analysisPanel\.querySelector\("summary"\)\.textContent = "tests"/);
assert.match(main, /encoder\.name = "encoding"/);
assert.match(main, /telemetry\.name = "display"/);
assert.match(main, /toggle\.label = "telemetry"/);
assert.match(main, /PRESET_STORAGE_KEY = "fox\.configuration\.presets"/);
assert.match(main, /function saveAsPreset\(\)/);
assert.match(main, /function loadPreset\(id\)/);
assert.match(main, /function renderPresetList\(\)/);
assert.match(main, /localStorage\.setItem\(CONFIG_STORAGE_KEY, JSON\.stringify\(normalized\)\)/);
assert.match(main, /preset\.config = normalized/);
assert.match(main, /window\.prompt\("Preset name"\)/);
assert.match(html, /id="presets-config">Presets<\/button>/);
assert.match(html, /id="config-preset-spacer"/);
assert.match(html, /id="preset-modal" hidden/);
assert.match(html, /id="save-preset"[^>]*>Save as preset<\/button>/);
assert.match(html, /id="preset-list"/);
assert.match(main, /"\u25fc"/);
assert.match(main, /"\u25fb"/);
assert.doesNotMatch(main, /name: "scene sources"/);
assert.doesNotMatch(main, /name: "voxel prototype"/);

assert.match(shader, /fn starfield\(/);
assert.match(shader, /fn lightFlare\(/);
assert.match(shader, /fn fieldCurvature\(/);
assert.match(shader, /fn spectralZucconi6\(/);
assert.match(shader, /fn spectralZucconi6W\(/);
assert.match(shader, /return max\(max\(p\.x, p\.y\), p\.z\) \* norm - norm \* threshold/);
assert.doesNotMatch(shader, /return abs\(max\(max\(p\.x, p\.y\), p\.z\)\)/);

const softShadow = shader.slice(
  shader.indexOf("fn softShadow("),
  shader.indexOf("fn D_GGX", shader.indexOf("fn softShadow("))
);
assert.ok(softShadow.length > 0);
assert.doesNotMatch(softShadow, /config\.reserved\.w/);
assert.match(softShadow, /length\(config\.light\.xyz - p\)/);

const snapshot = main.slice(
  main.indexOf("function configSnapshot()"),
  main.indexOf("function migrateV1ToV2", main.indexOf("function configSnapshot()"))
);
assert.ok(snapshot.length > 0);
assert.doesNotMatch(snapshot, /shadowStrength/);
assert.doesNotMatch(snapshot, /shadowAmbientInfluence/);
assert.doesNotMatch(snapshot, /whiteAlbedo/);

assert.match(html, /#controls\.collapsed/);
assert.match(html, /resize:both/);
assert.match(html, /#camera-status/);
assert.match(html, /<summary>analysis<\/summary>/);
assert.match(html, /font-weight:700/);
assert.match(html, /--fox-slider-width/);
assert.match(html, /padding:6px 18px 10px 9px/);
assert.match(html, /#controls details > \.control-row/);
assert.match(html, /margin-left:14px/);

console.log("Fox QoL, shading, and configuration tests passed");
