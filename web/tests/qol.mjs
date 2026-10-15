import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CONFIG_BYTES } from "../src/config.js";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const shader = await readFile(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

assert.equal(CONFIG_BYTES, 784);
assert.match(main, /CONFIG_SCHEMA_VERSION = 42/);
const schemaDeclarationIndex = main.indexOf("const CONFIG_SCHEMA_VERSION = 42;");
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
assert.match(main, /function migrateV34ToV35/);
assert.match(main, /function migrateV35ToV36/);
assert.match(main, /function migrateV36ToV37/);
assert.match(main, /function migrateV37ToV38/);
assert.match(main, /function migrateV38ToV39/);
assert.match(main, /function migrateV39ToV40/);
assert.match(main, /function migrateV40ToV41/);
assert.match(main, /function migrateV41ToV42/);
assert.match(main, /e\.code === "KeyP"/);
assert.match(main, /function togglePause\(\)/);
assert.match(main, /if \(paused\) return/);
assert.match(main, /motionAcceleration/);
assert.match(main, /motionDeceleration/);
assert.match(main, /camera\.velocity/);
assert.match(main, /e\.code === "KeyO"/);
assert.match(main, /function setOrbitMode/);
assert.match(main, /cameraOrbitEnabled: false/);
assert.match(main, /field\(\"orbit camera\", \"cameraOrbitEnabled\"/);
assert.match(main, /spec\.key === \"cameraOrbitEnabled\"/);
assert.match(main, /setOrbitMode\(camera\.mode !== "orbit", \{ requestPointerLock: true \}\)/);
assert.match(main, /cpuInput\.cameraOrbitEnabled = orbitEnabled/);
assert.match(main, /canvas\.requestPointerLock/);
assert.match(main, /setOrbitMode\(camera\.mode !== "orbit", \{ requestPointerLock: true \}\)/);
assert.match(main, /camera\.mode === "orbit"/);
assert.match(main, /camera orbit/);
assert.match(main, /camera move/);
assert.match(main, /camera look/);
assert.match(main, /camera locked/);
assert.match(main, /camera free/);
assert.match(main, /navigationSystem\.setPosition\(travel\.stop\)/);
assert.match(main, /function refreshCameraStatus/);
assert.match(main, /interactionCrosshair\.hidden = mode !== "locked"/);
assert.match(main, /function updateInteractionCrosshair\(now\) \{[\s\S]*refreshCameraStatus\(\)/);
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
assert.match(main, /subgroup\("tint", \[/);
assert.match(main, /field\("view", "uiTintView"/);
assert.match(main, /field\("data", "uiTintData"/);
assert.match(main, /field\("rendering", "uiTintRendering"/);
assert.match(main, /field\("simulation", "uiTintSimulation"/);
assert.match(main, /field\("display", "uiTintDisplay"/);
assert.match(main, /field\("diagnostics", "uiTintDiagnostics"/);
assert.match(main, /function applyUiCategoryTints\(\)/);

assert.match(html, /id="undo-config" disabled>Undo<\/button>/);
assert.match(html, /id="redo-config" disabled>Redo<\/button>/);
assert.match(main, /CONFIG_HISTORY_LIMIT = 128/);
assert.match(main, /function recordConfigHistory\(/);
assert.match(main, /function undoConfig\(\)/);
assert.match(main, /function redoConfig\(\)/);
assert.match(main, /configUndoStack\.push\(configSnapshot\(\)\)/);
assert.match(main, /configRedoStack\.push\(configSnapshot\(\)\)/);
assert.match(main, /event\.shiftKey\) redoConfig\(\)/);
assert.match(main, /event\.ctrlKey && !editing && key === "y"/);
assert.match(main, /function applyUiPreferences/);
assert.match(main, /function restructureConfigGroups\(\)/);
assert.match(main, /name: "view"/);
assert.match(main, /resolution\.label = "resolution"/);
assert.match(main, /voxels\.name = "voxels"/);
assert.match(main, /name: "diagnostics"/);
assert.match(main, /renderDiagnostics\.name = "rendering"/);
assert.match(main, /analysisPanel\.querySelector\("summary"\)\.textContent = "tests"/);
assert.match(main, /encoder\.name = "encoding"/);
assert.match(main, /telemetry\.name = "display"/);
assert.match(main, /sourceDataAfterMoves\.name = "data"/);
assert.match(main, /implicitFunction\.name = "distance field"/);
assert.match(main, /subgroup\("rotation animation", \[/);
assert.match(main, /"sceneRotationVelocity"/);
assert.doesNotMatch(main, /subgroup\("rotation of rotation"/);

const thresholdControls = main.match(/field\("threshold", "field", 0/g) ?? [];
assert.equal(thresholdControls.length, 1);
assert.doesNotMatch(main, /field\("threshold", "fractalBRotationB", 3/);
assert.match(shader, /let shiftedDistance = localSample\.distance - thresholdOffset/);
assert.doesNotMatch(shader, /norm \* threshold/);
assert.match(main, /fieldToggle\.label = "distance field"/);
assert.match(main, /distanceFieldRender\.name = "distance field"/);
assert.match(main, /nestedConfigGroup\(ui\)/);
assert.match(main, /const order = \[/);
assert.match(main, /"view",[\s\S]*"data",[\s\S]*"rendering",[\s\S]*"simulation",[\s\S]*"display",[\s\S]*"diagnostics"/);
assert.match(main, /toggle\.label = "telemetry"/);
assert.match(main, /sourceRender\.name = "systems"/);
assert.match(main, /const encoder = removeConfigGroup\("encoder"\)/);
assert.match(main, /encodingSourceFields = sourceEncode\.fields/);
assert.match(main, /splatToggle\.label = "gaussian splat"/);
assert.match(main, /sourceDataAfterMoves\.fields\.unshift\(/);
assert.match(main, /nestedConfigGroup\(encoder\)/);
const encodingBlockStart = main.indexOf('encoder.name = "encoding"');
const encodingBlockEnd = main.indexOf("sourceDataAfterMoves.fields.unshift(", encodingBlockStart);
const encodingBlock = main.slice(encodingBlockStart, encodingBlockEnd);
assert.doesNotMatch(encodingBlock, /field\("distance field", "fieldVoxelizeEnabled"/);
assert.doesNotMatch(encodingBlock, /field\("gaussian splat", "splatVoxelizeEnabled"/);
assert.doesNotMatch(encodingBlock, /actionField\("clear", "clearEncoding"/);
assert.doesNotMatch(encodingBlock, /field\("streaming", "encoderStreaming"/);
const encodingSculptIndex = encodingBlock.indexOf('...(sculpt ? [sculpt] : [])');
const encodingAdaptiveIndex = encodingBlock.indexOf('...(adaptiveSubdivision ? [adaptiveSubdivision] : [])');
assert.ok(encodingSculptIndex >= 0 && encodingSculptIndex < encodingAdaptiveIndex);

const dataRootStart = main.indexOf("sourceDataAfterMoves.fields.unshift(");
const dataRootEnd = main.indexOf(");", dataRootStart) + 2;
const dataRoot = main.slice(dataRootStart, dataRootEnd);
assert.match(dataRoot, /\.\.\.encodingSourceFields/);
assert.match(dataRoot, /actionField\("clear", "clearEncoding", "Clear"\)/);
assert.match(dataRoot, /field\("streaming", "encoderStreaming"/);
assert.match(dataRoot, /nestedConfigGroup\(encoder\)/);
assert.match(main, /removeDirectSubgroup\(rendering\.fields, "voxel"\)/);
assert.match(main, /renderDiagnostics\.fields\.push\(voxels\)/);
assert.match(main, /analysisPanel\.classList\.add\("subgroup"\)/);
assert.match(main, /field\("kernels", "kernelsUiEnabled"/);
assert.match(main, /function trackedFrameEncoder/);
assert.match(main, /property === "beginComputePass"/);
assert.match(main, /property === "beginRenderPass"/);
assert.match(main, /function updateKernelHud/);
assert.match(main, /kernelHud\.textContent = text/);
assert.match(main, /if \(kernels\) updateKernelHud\(kernels\)/);
assert.match(main, /pipeline: voxelSystem\.renderPipeline/);
assert.match(main, /getBindGroup: \(\) => voxelSystem\.renderBindGroup/);
assert.doesNotMatch(main, /\? voxelSystem\.renderPipeline\s*: fieldPipeline/);

assert.match(main, /field\("base color", "paletteB"/);
assert.match(main, /subgroup\("function", \[/);
assert.match(main, /field\("active", "materialFunctionControl", 0/);
assert.match(main, /field\("weight", "materialFunctionControl", 1/);
assert.match(main, /subgroup\("coefficients", \[/);
for (const key of [
  "materialFunctionSphere",
  "materialFunctionCube",
  "materialFunctionBunny",
  "materialFunctionFractal",
  "materialFunctionFractalB",
  "materialFunctionAsteroid",
]) {
  assert.ok(main.includes(key));
}
assert.match(shader, /fn materialFractalFunction\(/);
assert.match(shader, /fn materialFractalBFunction\(/);
assert.match(shader, /fn materialAsteroidFunction\(/);
assert.match(shader, /baseColor \*= mix\(vec3<f32>\(1\.0\), functionColor, weight\)/);

assert.match(main, /const pointerLocked = document\.pointerLockElement === canvas/);
assert.match(main, /mouseX: pointerLocked \? 0 : fluidPointer\.x/);
assert.match(main, /mouseY: pointerLocked \? 0 : fluidPointer\.y/);
assert.doesNotMatch(main, /\bcameraLocked\b/);
assert.match(html, /--fox-ui-font-family:/);
assert.match(html, /const showRuntimeError = \(message\) =>/);
assert.match(html, /Fox runtime error/);

assert.match(html, /button, input, select, textarea \{[\s\S]*font-family:var\(--fox-ui-font-family\)/);
assert.match(main, /function cameraFreeLookActive\(\)/);
assert.match(main, /function cameraInteractionLocked\(\)/);
assert.match(main, /return cameraFreeLookActive\(\) \? "free" : "locked"/);
assert.match(main, /const locked = cameraInteractionLocked\(\)/);

assert.match(main, /systemToggles = sourceRender\.fields\.filter\(\(spec\) => !spec\.subgroup\)/);
assert.match(main, /sourceRender\.fields = sourceRender\.fields\.filter\(\(spec\) => spec\.subgroup\)/);
const renderingFieldsStart = main.indexOf("rendering.fields = [");
const renderingFieldsEnd = main.indexOf("];", renderingFieldsStart);
const renderingFieldsBlock = main.slice(renderingFieldsStart, renderingFieldsEnd);
assert.ok(renderingFieldsBlock.indexOf("...systemToggles") >= 0);
assert.ok(
  renderingFieldsBlock.indexOf("...systemToggles") <
  renderingFieldsBlock.indexOf("...(resolution ? [resolution] : [])")
);

assert.match(main, /particleToggle\.label = "particles"/);
assert.match(main, /fluidToggle\.label = "fluid"/);
assert.match(main, /simulation\.fields\.unshift\(/);

assert.match(main, /field\("weight", "reserved", 3, \{[\s\S]*min: -4, max: 4/);
assert.match(shader, /let curvatureWeight = config\.reserved\.w/);
assert.match(shader, /normalized \* abs\(curvatureWeight\)/);

assert.match(main, /subgroup\("voxels", \[/);
assert.match(main, /field\("roughness", "voxelShading", 0/);
assert.match(main, /field\("refractive index", "voxelMaterial", 3/);
assert.match(main, /field\("base color", "voxelMaterial"/);
assert.match(main, /field\("density", "voxelShading", 1/);
assert.match(main, /field\("color", "voxelFieldColor"/);
assert.match(shader, /select\(config\.render\.w, config\.voxelShading\.x, voxelSurface\)/);
assert.match(shader, /select\(config\.paletteB\.a, config\.voxelMaterial\.a, voxelSurface\)/);
assert.match(shader, /config\.voxelFieldColor\.rgb/);
assert.match(main, /function migrateV38ToV39\(/);
assert.match(main, /function migrateV39ToV40\(/);
assert.match(main, /function migrateV40ToV41\(/);
assert.match(main, /function migrateV41ToV42\(/);
assert.match(main, /voxelShading: \{/);

assert.match(main, /enabled: \(\) => cpuInput\.particleRenderEnabled/);
assert.doesNotMatch(main, /cpuInput\.particleRenderEnabled \|\| cpuInput\.particleEdgesEnabled/);
assert.match(main, /cpuInput\.particleRenderEnabled &&[\s\S]*cpuInput\.particleEdgesEnabled/);

assert.match(main, /let splatVoxelStagePending = false/);
assert.match(main, /!splatVoxelizedThisFrame/);
assert.match(main, /splatVoxelStagePending = true/);
assert.match(main, /encodingSourceSelected\(\) &&[\s\S]*voxelSystem\.rebuildRequested/);
assert.doesNotMatch(main, /cpuInput\.voxelPreviewEnabled \|\| cpuInput\.voxelWireframeEnabled[\s\S]*voxelSystem\.rebuildRequested/);
assert.match(main, /cpuInput\.encoderStreaming &&[\s\S]*cpuInput\.fieldVoxelizeEnabled/);
assert.match(main, /cpuInput\.encoderStreaming &&[\s\S]*cpuInput\.splatVoxelizeEnabled/);
assert.match(main, /subgroup\("adaptive fps"/);
assert.match(main, /field\("enable", "adaptiveFpsEnabled"/);
assert.match(main, /field\("target fps", "adaptiveFpsTarget"/);
assert.match(main, /field\("minimum", "adaptiveFpsMinScale"/);
assert.match(main, /function effectiveRenderScale\(\)/);
assert.match(main, /function updateAdaptiveRenderScale\(measuredFps\)/);
assert.match(main, /const scale = effectiveRenderScale\(\)/);
assert.match(main, /updateAdaptiveRenderScale\(fps\)/);
assert.match(main, /adaptiveFps: \{/);
assert.match(main, /PRESET_STORAGE_KEY = "fox\.configuration\.presets"/);
assert.match(main, /function saveAsPreset\(\)/);
assert.match(main, /function loadPreset\(id, \{ recordHistory = true \} = \{\}\)/);
assert.match(main, /loadPreset\(id, \{ recordHistory: false \}\)/);
assert.match(main, /function renderPresetList\(\)/);
assert.match(main, /encoderBlitOnLoad: false/);
assert.match(main, /field\(\"blit on load\", \"encoderBlitOnLoad\"/);
assert.match(main, /blitOnLoad: cpuInput\.encoderBlitOnLoad/);
assert.match(main, /cpuInput\.encoderStreaming \|\| cpuInput\.encoderBlitOnLoad/);
assert.match(main, /const blitOnLoadRequested = encoding\.blitOnLoad === true/);
assert.match(main, /consumeBlitOnLoad = true/);
assert.match(main, /!cpuInput\.encoderBlitOnLoad/);
assert.match(main, /function reorderPreset\(draggedId, targetId, placeAfter = false\)/);
assert.match(main, /row\.draggable = true/);
assert.match(main, /row\.addEventListener\(\"dragstart\"/);
assert.match(main, /row\.addEventListener\(\"dragover\"/);
assert.match(main, /row\.addEventListener\(\"drop\"/);
assert.match(main, /writePresetStore\(presets\);[\s\S]*syncDemoPresetOrder\(presets\)/);
assert.match(html, /\.preset-row\.dragging/);
assert.match(html, /\.preset-row\.drop-before/);
assert.match(html, /\.preset-row\.drop-after/);
assert.match(main, /localStorage\.setItem\(CONFIG_STORAGE_KEY, JSON\.stringify\(normalized\)\)/);
assert.doesNotMatch(main, /preset\.config = normalized/);
assert.match(main, /window\.prompt\("Preset name"\)/);
assert.match(html, /id="presets-config">Presets<\/button>/);
assert.match(html, /id="export-config">Export<\/button>/);
assert.match(main, /function exportEverything\(\)/);
assert.match(main, /kind: "fox-state-export"/);
assert.match(main, /currentConfig: liveConfig/);
assert.match(main, /savedConfig/);
assert.match(main, /presetStore/);
assert.match(main, /exportConfigButton\.addEventListener\("click", exportEverything\)/);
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
assert.match(shader, /return max\(max\(p\.x, p\.y\), p\.z\) \* norm;/);
assert.doesNotMatch(shader, /norm - norm \* threshold/);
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
assert.match(html, /padding:6px 18px 28px 9px/);
assert.match(html, /#controls details > \.control-row/);
assert.match(html, /margin-left:14px/);
assert.match(html, /details\.config-category/);
assert.match(html, /--fox-category-tint-rgb/);
assert.match(html, /details\.config-category details\.subgroup/);
assert.match(main, /details\.dataset\.configCategory = group\.name/);
assert.match(main, /tints: \{/);
assert.match(main, /const savedTints = saved\.ui\?\.tints \?\? \{\}/);

console.log("Fox QoL, shading, and configuration tests passed");

assert.doesNotMatch(main, /particles\.fields\.splice\([\s\S]*particleRenderEnabled/);
assert.match(main, /sourceRender\.name = "systems"/);

assert.match(main, /"collapseAllDropdowns"/);
assert.match(main, /"Collapse all dropdowns"/);
assert.match(main, /function configDropdownPath/);
assert.match(main, /function configDropdownStateSnapshot/);
assert.match(main, /function applyConfigDropdownState/);
assert.match(main, /function collapseAllConfigDropdowns/);
assert.match(main, /nested\.dataset\.configDropdownPath = dropdownPath/);
assert.match(main, /details\.dataset\.configDropdownPath = groupPath/);
assert.match(main, /analysisPanel\.dataset\.configDropdownPath/);
assert.match(main, /dropdowns: configDropdownStateSnapshot\(\)/);
assert.match(main, /applyConfigDropdownState\(saved\.ui\?\.dropdowns\)/);


assert.match(main, /field\("star number", "starControl", 0/);
assert.match(main, /field\("star scale", "starControl", 1/);
assert.match(main, /field\("x", "starRotationVelocity", 0/);
assert.match(shader, /let count = max\(config\.starControl\.x/);
assert.match(shader, /let size = max\(config\.starControl\.y/);
assert.match(shader, /let rawRotationPhase = config\.starRotationVelocity\.xyz \* config\.time/);
assert.match(shader, /if \(count <= 0\.0\) \{ return vec3<f32>\(0\.0\); \}/);
assert.match(shader, /mix\(0\.075, 0\.34, rarity\) \* size/);
assert.match(main, /subgroup\("preset demo"/);
assert.match(main, /actionField\("start", "startPresetDemo", "Start preset demo"\)/);
assert.match(main, /if \(action === "startPresetDemo"\)/);
assert.match(main, /field\("active", "demoModeEnabled"/);
assert.match(main, /field\(\s*"duration coefficient \(seconds\)",\s*"demoDurationSeconds"/);
assert.match(main, /function startDemoMode\(now\)/);
assert.match(main, /function stopDemoMode\(\)/);
assert.match(main, /function updateDemoMode\(now\)/);
assert.match(main, /collapseControlsForDemo/);
assert.match(main, /stopDemoButton\.addEventListener\("click"/);
assert.match(main, /field\("camera status", "cameraStatusEnabled"/);
assert.match(main, /cameraStatus\.hidden = !cpuInput\.cameraStatusEnabled/);
assert.match(html, /id="stop-demo"[^>]*hidden>Stop Demo<\/button>/);
assert.match(html, /#camera-status \{/);
assert.match(html, /bottom:12px/);
assert.match(html, /id="demo-preset-status" hidden/);
assert.match(html, /#demo-preset-status \{ top:12px; \}/);
assert.match(main, /document\.body\.append\(cameraStatus, demoPresetStatus\)/);
assert.match(main, /demoPresetStatus\.textContent = preset\.name/);
assert.match(main, /demoPresetStatus\.hidden = false/);
assert.match(main, /demoPresetStatus\.hidden = true/);
assert.match(main, /function deletePreset\(id\)/);
assert.match(main, /preset-delete/);
assert.match(main, /Delete preset/);
assert.match(main, /deleteButton\.addEventListener\("click", \(\) => deletePreset\(preset\.id\)\)/);
assert.match(html, /\.preset-delete/);
assert.match(html, /id="interaction-crosshair" hidden/);
assert.match(html, /#interaction-crosshair/);
assert.match(main, /function updateInteractionCrosshair\(now\)/);
assert.match(main, /function readPickAt\(clientX, clientY\)/);
assert.match(main, /--crosshair-scale/);
assert.match(main, /showMoveToIndicator\(x, y\)/);
assert.match(html, /\.move-to-indicator/);
assert.match(main, /<svg viewBox="0 0 48 64"/);
assert.match(main, /M24 58V10M9 25L24 10L39 25/);
assert.match(html, /stroke-width:1\.4/);
assert.match(html, /width:52px; height:68px/);
assert.match(main, /function sculptBottomPlaneFallback\(clientX, clientY\)/);
assert.match(main, /voxelSystem\.volumeMin\[1\]/);
assert.match(main, /hit\?\.position \?\? sculptBottomPlaneFallback\(clientX, clientY\)/);
assert.match(main, /function showFluidInjectionHold\(event\)/);
assert.match(main, /function releaseFluidInjectionHold\(\)/);
assert.match(html, /\.fluid-injection-hold/);
assert.match(html, /#controls-body \{[\s\S]*flex:1 1 0/);
assert.match(html, /overflow-y:auto/);


assert.match(main, /field\("map", "implicitMap"/);
assert.match(main, /label: "sphere"/);
assert.match(main, /label: "cube"/);
assert.match(main, /label: "bunny"/);
assert.match(main, /label: "fractal b"/);
assert.match(main, /label: "asteroid"/);
assert.match(main, /subgroup\("coefficients"/);
assert.match(main, /subgroup\("fractal b"/);
assert.match(main, /subgroup\("asteroid"/);
assert.match(main, /field\("roughness", "render", 3/);
assert.match(main, /field\("refractive index", "paletteB", 3/);
assert.doesNotMatch(main, /field\("intensity", "paletteB", 3/);
assert.match(main, /String.fromCharCode\(183\) \+ " " \+ mode\.toUpperCase\(\)/);
assert.doesNotMatch(main, /mode === "locked" \? "free"/);
assert.match(shader, /select\(config\.paletteB\.a, config\.voxelMaterial\.a, voxelSurface\)/);
assert.match(shader, /let fresnel0 =/);
const shadeStart = shader.indexOf("fn shade(");
const shadeEnd = shader.indexOf("fn cameraRay(", shadeStart);
const shadeBlock = shader.slice(shadeStart, shadeEnd);
assert.ok(shadeBlock.length > 0);
assert.doesNotMatch(shadeBlock, /faceNormalToRay\(surfaceNormal, ray\)/);
assert.match(shadeBlock, /let n = normalize\(surfaceNormal\)/);
assert.match(shadeBlock, /let NoV = clamp\(dot\(n, v\), 0\.0, 1\.0\) \+ 1e-5/);
assert.match(shadeBlock, /let Fr = baseColor \* \(\(D \* V\) \* F\.x\)/);
assert.match(shadeBlock, /ambientSpecular =[\s\S]*baseColor[\s\S]*F_Schlick\(NoV, f0\)\.x/);

assert.match(main, /likelyPrematureNormalization/);
assert.doesNotMatch(main, /localStorage\.setItem\(CONFIG_STORAGE_KEY, JSON\.stringify\(\{[\s\S]*configSnapshot\(\)[\s\S]*savedAt: migrated\.savedAt/);

assert.match(main, /const interactionPointer = \{/);
assert.match(main, /function interactionClientPoint\(\)/);
assert.match(main, /function updateInteractionPointer\(event\)/);
assert.match(main, /function canvasUvFromClient\(clientX, clientY\)/);
assert.match(main, /async function sculptPickAt\(clientX, clientY\)/);
assert.match(main, /interactionCrosshair\.style\.left = x \+ "px"/);
assert.match(main, /interactionCrosshair\.style\.top = y \+ "px"/);
assert.match(main, /const \[clientX, clientY\] = interactionClientPoint\(\)/);

assert.match(main, /absoluteWorldScale \/ Math\.max\(nextNormalization, 1e-8\)/);
assert.match(main, /normalizedScale >= 0\.999/);

assert.match(main, /if \(camera\.mode === "orbit"\) \{/);
assert.match(main, /setOrbitMode\(camera\.mode !== "orbit", \{ requestPointerLock: true \}\)/);
assert.match(main, /document\.exitPointerLock/);


assert.match(main, /demoModeOnReload: false/);
assert.match(main, /field\("on reload", "demoModeOnReload"/);
assert.match(main, /onReload: cpuInput\.demoModeOnReload/);
assert.match(
  main,
  /typeof savedDemo\.onReload === "boolean"[\s\S]*cpuInput\.demoModeOnReload = savedDemo\.onReload/
);
assert.match(
  main,
  /loadConfig\(\{ silent: true \}\);[\s\S]*if \(cpuInput\.demoModeOnReload\) \{[\s\S]*cpuInput\.demoModeEnabled = true/
);
assert.match(
  main,
  /const demoOnReload = cpuInput\.demoModeOnReload;[\s\S]*loadPreset\(id, \{ recordHistory: false \}\);[\s\S]*cpuInput\.demoModeOnReload = demoOnReload/
);
