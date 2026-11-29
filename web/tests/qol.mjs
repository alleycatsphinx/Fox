import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CONFIG_BYTES } from "../src/config.js";

const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const shader = await readFile(new URL("../src/shaders/field.wgsl", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

assert.equal(CONFIG_BYTES, 784);
const schemaDeclaration = main.match(/const CONFIG_SCHEMA_VERSION = (\d+);/);
assert.ok(schemaDeclaration, "FOX must declare its configuration schema");
assert.ok(Number(schemaDeclaration[1]) >= 45, "QoL controls require schema 45 or newer");
const schemaDeclarationIndex = main.indexOf(schemaDeclaration[0]);
const schemaFirstUseIndex = main.indexOf('version: CONFIG_SCHEMA_VERSION', schemaDeclarationIndex);
assert.ok(schemaDeclarationIndex >= 0);
assert.ok(schemaFirstUseIndex > schemaDeclarationIndex);
assert.match(main, /configStatus\.textContent = ""/);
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
assert.match(main, /function migrateV42ToV43/);
assert.match(main, /function migrateV43ToV44/);
assert.match(main, /if \(migratedSplat\.sortHz === 30\) migratedSplat\.sortHz = 120/);
assert.match(main, /splatSortHz: 120/);
assert.match(main, /e\.code === "KeyP"/);
assert.match(main, /function togglePause\(\)/);
assert.match(main, /if \(paused\) return/);
assert.match(main, /motionAcceleration/);
assert.match(main, /motionDeceleration/);
assert.match(main, /camera\.velocity/);
assert.match(main, /e\.code === "KeyO"/);
assert.match(main, /function setOrbitMode/);
assert.match(main, /cameraOrbitEnabled: false/);
assert.match(main, /field\(\"orbit view\", \"cameraOrbitEnabled\"/);
assert.match(main, /spec\.key === \"cameraOrbitEnabled\"/);
assert.match(main, /setOrbitMode\(camera\.mode !== "orbit", \{ requestPointerLock: true \}\)/);
assert.match(main, /cpuInput\.cameraOrbitEnabled = orbitEnabled/);
assert.match(main, /canvas\.requestPointerLock/);
assert.match(main, /setOrbitMode\(camera\.mode !== "orbit", \{ requestPointerLock: true \}\)/);
assert.match(main, /camera\.mode === "orbit"/);
assert.match(main, /view orbit/);
assert.match(main, /view move/);
assert.match(main, /view look/);
assert.match(main, /view locked/);
assert.match(main, /view free/);
assert.match(main, /navigationSystem\.setPosition\(travel\.stop\)/);
assert.match(main, /function refreshCameraStatus/);
assert.match(main, /interactionCrosshair\.hidden = !pointerAvailable/);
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
assert.equal(thresholdControls.length, 0);
assert.match(shader, /let shiftedDistance = localSample\.distance - threshold/);
assert.match(shader, /shiftedDistance \* worldScale/);
assert.match(main, /fieldToggle\.label = "distance field"/);
assert.match(main, /distanceFieldRender\.name = "distance field"/);
assert.match(main, /nestedConfigGroup\(ui\)/);
assert.match(main, /const order = \[/);
assert.match(main, /"view",[\s\S]*"data",[\s\S]*"rendering",[\s\S]*"simulation",[\s\S]*"display",[\s\S]*"diagnostics"/);
assert.match(main, /toggle\.label = "telemetry"/);
assert.match(main, /sourceRender\.name = "systems"/);
assert.match(main, /const encoder = removeConfigGroup\("encoder"\)/);
assert.match(main, /encodingSourceFields = sourceEncode\.fields/);
assert.match(main, /splatToggle\.label = "gaussian TSDF"/);
assert.match(main, /sourceDataAfterMoves\.fields\.unshift\(/);
assert.match(main, /nestedConfigGroup\(encoder\)/);
const encodingBlockStart = main.indexOf('encoder.name = "encoding"');
const encodingBlockEnd = main.indexOf("sourceDataAfterMoves.fields.unshift(", encodingBlockStart);
const encodingBlock = main.slice(encodingBlockStart, encodingBlockEnd);
assert.doesNotMatch(encodingBlock, /field\("distance field", "fieldVoxelizeEnabled"/);
assert.doesNotMatch(encodingBlock, /field\("gaussian TSDF", "splatVoxelizeEnabled"/);
assert.doesNotMatch(encodingBlock, /actionField\("clear", "clearEncoding"/);
assert.doesNotMatch(encodingBlock, /field\("streaming", "encoderStreaming"/);
assert.doesNotMatch(encodingBlock, /\.\.\.\(sculpt \? \[sculpt\]/);
assert.match(encodingBlock, /\.\.\.\(adaptiveSubdivision \? \[adaptiveSubdivision\]/);
assert.match(main, /sourceDataAfterMoves\.fields\.splice\(/);
assert.match(main, /Math\.max\(distanceFieldIndex, 0\)/);

const dataRootStart = main.indexOf("sourceDataAfterMoves.fields.unshift(");
const dataRootEnd = main.indexOf(");", dataRootStart) + 2;
const dataRoot = main.slice(dataRootStart, dataRootEnd);
assert.match(dataRoot, /\.\.\.encodingSourceFields/);
assert.match(dataRoot, /actionField\("data", "encodeEncoding", "\[encode\]"\)/);
assert.match(dataRoot, /actionField\("data", "clearEncoding", "\[clear\]"\)/);
assert.match(dataRoot, /field\("mode", "encoderStreaming"/);
assert.match(dataRoot, /label: "single frame"/);
assert.match(dataRoot, /label: "every frame"/);
assert.match(dataRoot, /nestedConfigGroup\(encoder\)/);
assert.match(main, /removeDirectSubgroup\(rendering\.fields, "voxel"\)/);
assert.match(main, /fields: \[\s*renderDiagnostics,\s*\.\.\.\(voxels \? \[voxels\] : \[]\)/);
assert.match(main, /subgroup\("display", diagnosticDisplayFields/);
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
assert.match(shader, /materialColor \*= mix\(vec3<f32>\(1\.0\), functionColor, weight\)/);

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
assert.match(main, /function migrateV42ToV43\(/);
assert.match(main, /function migrateV43ToV44\(/);
assert.match(main, /voxelShading: \{/);

assert.match(main, /field\("splats", "particleSplatsEnabled"/);
assert.doesNotMatch(main, /cpuInput\.particleRenderEnabled \|\| cpuInput\.particleEdgesEnabled/);
const particleRenderKernel = main.slice(
  main.indexOf('name: "particles-render"'),
  main.indexOf('name: "fluid-render"')
);
assert.match(particleRenderKernel, /cpuInput\.particleRenderEnabled/);
assert.match(particleRenderKernel, /cpuInput\.particleSplatsEnabled/);
assert.match(particleRenderKernel, /cpuInput\.particleEdgesEnabled/);

assert.doesNotMatch(main, /splatVoxelStagePending/);
assert.match(main, /name: "source-grid-conventional-clear"/);
assert.match(main, /name: "source-grid-field"/);
assert.match(main, /encodingSourceSelected\(\) &&[\s\S]*voxelSystem\.rebuildRequested/);
assert.doesNotMatch(main, /cpuInput\.voxelPreviewEnabled \|\| cpuInput\.voxelWireframeEnabled[\s\S]*voxelSystem\.rebuildRequested/);
assert.match(main, /cpuInput\.encoderStreaming && encodingSourceSelected\(\)/);
assert.match(main, /clearEncoding\(\{ clearXYZ: false, refresh: false \}\);[\s\S]*requestEncodingBlit\(\)/);
assert.match(main, /fieldVoxelize: cpuInput\.fieldVoxelizeEnabled/);
assert.match(main, /voxelize: cpuInput\.splatVoxelizeEnabled/);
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
assert.match(main, /const blitOnLoadRequested = encoding\.blitOnLoad === true/);
assert.doesNotMatch(main, /restoreEncodingSources/);
assert.match(main, /cpuInput\.fieldVoxelizeEnabled = sources\.fieldVoxelize/);
assert.match(main, /consumeBlitOnLoad = true/);
assert.match(main, /function reorderPreset\(draggedId, targetId, placeAfter = false\)/);
assert.match(main, /row\.draggable = true/);
assert.match(main, /row\.addEventListener\(\"dragstart\"/);
assert.match(main, /row\.addEventListener\(\"dragover\"/);
assert.match(main, /row\.addEventListener\(\"drop\"/);
assert.match(main, /if \(!writePresetStore\(presets\)\) return false;[\s\S]*syncDemoPresetOrder\(presets\)/);
assert.match(html, /\.preset-row\.dragging/);
assert.match(html, /\.preset-row\.drop-before/);
assert.match(html, /\.preset-row\.drop-after/);
assert.match(main, /persistCurrent = false/);
assert.match(main, /const persistAppliedConfig = \(\) => \{/);
assert.match(main, /queueMicrotask\(\(\) => \{/);
assert.match(main, /if \(!splatNeedsLoad\) persistAppliedConfig\(\)/);
assert.match(main, /applyConfig\(preset\.config, \{[\s\S]*persistCurrent: true/);
assert.doesNotMatch(main, /JSON\.stringify\(normalized\)/);
assert.doesNotMatch(main, /preset\.config = normalized/);
assert.match(main, /window\.prompt\("Preset name"\)/);
assert.doesNotMatch(html, /id="presets-config"/);
assert.doesNotMatch(html, /id="export-config"/);
assert.doesNotMatch(html, /id="config-preset-spacer"/);
assert.match(html, /id="config-footer"/);
assert.match(html, /id="control-scroll"/);
assert.match(main, /CONFIG_LIBRARY_STORAGE_KEY = "fox\.configuration\.library"/);
assert.match(main, /function renderConfigPanelMode\(\)/);
assert.match(main, /function setConfigPanelMode\(mode\)/);
assert.match(main, /function bindConfigModeDropdown\(details, path, defaultOpen = false\)/);
assert.match(main, /configModeDropdownState\[path\] = details\.open/);
assert.match(main, /bindConfigModeDropdown\(details, "tree:" \+ path/);
assert.match(main, /bindConfigModeDropdown\(root, "root", true\)/);
assert.match(main, /bindConfigModeDropdown\(demos, "demos", true\)/);
assert.match(main, /bindConfigModeDropdown\(quicks, "quicks", true\)/);
assert.match(main, /configModeDropdownState = \{\};[\s\S]*closePrecisionPanel\(\)/);
assert.doesNotMatch(main, /configModeDropdownState = configDropdownStateSnapshot\(\)/);
assert.match(main, /function captureSubConfiguration\(path\)/);
assert.match(main, /function applySubConfiguration\(values, label\)/);
assert.match(main, /function quickSaveConfiguration\(\)/);
assert.match(main, /function quickLoadConfiguration\(\)/);
assert.match(main, /function exportConfigurationBundle/);
assert.match(main, /function importConfigurationBundle/);
assert.match(main, /kind: "fox-configuration-library"/);
assert.match(main, /exportConfigurationBundle\("fox-before-import", \{ includeAllQuicks: true \}\)/);
assert.match(html, /id="preset-modal" hidden/);
assert.doesNotMatch(html, /id="save-preset"/);
assert.match(html, /id="preset-list"/);
assert.match(main, /onLabel: options\.onLabel \?\? "on"/);
assert.match(main, /offLabel: options\.offLabel \?\? "off"/);
assert.match(main, /button\.classList\.toggle\("active", active\)/);
assert.match(main, /button\.setAttribute\("aria-pressed", String\(active\)\)/);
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
assert.match(softShadow, /length\(config\.light\.xyz - origin\)/);
assert.match(softShadow, /surfaceEnvelope = max/);
assert.doesNotMatch(softShadow, /config\.march\.z/);
assert.match(softShadow, /let conservativeAdvance = select/);
assert.match(softShadow, /shadowSample\.lowerBound/);

assert.match(softShadow, /max\(hitEpsilon\(distance\), normalEpsilon\(distance\)\)/);
assert.doesNotMatch(softShadow, /activeCameraPosition\(\)/);
assert.doesNotMatch(softShadow, /config\.farPlane/);
assert.match(softShadow, /i < 64u/);
assert.match(softShadow, /softnessK/);
assert.doesNotMatch(shader, /effectEnabled\(EFFECT_SHADOWS\) && NoL > 0\.0/);
assert.match(shader, /let shadowNormal = select\(-n, n, dot\(n, l\) >= 0\.0\)/);

const shadowProbe = shader.slice(
  shader.indexOf("fn shadowProbeScale("),
  shader.indexOf("fn ambientOcclusion(", shader.indexOf("fn shadowProbeScale("))
);
assert.ok(shadowProbe.length > 0);
assert.doesNotMatch(shadowProbe, /pixelFootprint/);

const fieldNormalBlock = shader.slice(
  shader.indexOf("fn fieldNormalWithEpsilon("),
  shader.indexOf("fn voxelNormal(", shader.indexOf("fn fieldNormalWithEpsilon("))
);
assert.match(fieldNormalBlock, /return normalize\(n\)/);

const visualShadeBlock = shader.slice(
  shader.indexOf("fn shade("),
  shader.indexOf("fn cameraRay(", shader.indexOf("fn shade("))
);
assert.match(visualShadeBlock, /let diffuseNoL = select\(1\.0, NoL, effectEnabled\(EFFECT_DIFFUSE\)\)/);
assert.match(visualShadeBlock, /let surfaceColor = select\(vec3<f32>\(1\.0\), materialColor, materialEnabled\)/);
assert.match(visualShadeBlock, /if \(effectEnabled\(EFFECT_LIGHT\)\) \{/);
assert.match(visualShadeBlock, /ambientContribution =[\s\S]*config\.atmosphere\.x[\s\S]*config\.ambientColor\.rgb[\s\S]*\* ao/);
assert.match(main, /field\("light", "lightEnabled"/);
assert.match(main, /field\("ambient and occlusion", "ambientOcclusionEnabled"/);
assert.match(main, /if \(cpuInput\.lightEnabled\) mask \|= EFFECT_LIGHT/);
assert.doesNotMatch(main, /ambientEnabled|albedoEnabled/);
assert.match(shader, /let effort = clamp\(f32\(hit\.steps\) \/ max\(config\.field\.x, 1\.0\), 0\.0, 1\.0\)/);

const colorSpecBlock = main.slice(
  main.indexOf("function setColorSpec("),
  main.indexOf("function syncNumericControl(", main.indexOf("function setColorSpec("))
);
assert.match(colorSpecBlock, /current\.slice\(3\)/);

assert.doesNotMatch(visualShadeBlock, /baseColor[\s\S]{0,80}config\.atmosphere\.x[\s\S]{0,80}config\.ambientColor\.rgb/);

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

const voxelFieldMain = shader.slice(
  shader.indexOf("fn voxelFieldMain"),
  shader.indexOf("@compute @workgroup_size(8, 8, 1)\nfn fieldMain")
);
assert.match(voxelFieldMain, /let voxelWins =/);
assert.match(voxelFieldMain, /voxelHit\.distance < analyticHit\.distance/);
assert.match(voxelFieldMain, /color = shade\(hit, direction, voxelSurface\)/);
assert.doesNotMatch(
  voxelFieldMain,
  /if \(useVoxel\) \{\s*hit = traceVoxel/
);


const displayVisibilityStart = main.indexOf("function applyDisplayVisibility()");
const displayVisibilityEnd = main.indexOf("\nlet demoRunning", displayVisibilityStart);
const displayVisibility = main.slice(displayVisibilityStart, displayVisibilityEnd);
assert.match(displayVisibility, /hud\.hidden = !cpuInput\.telemetryUiEnabled/);
assert.match(displayVisibility, /kernelHud\.hidden = !cpuInput\.kernelsUiEnabled/);
assert.match(displayVisibility, /presetModal\.hidden = presetsHidden/);
assert.match(displayVisibility, /refreshCameraStatus\(\)/);
assert.match(displayVisibility, /refreshPanelVisibility\(\)/);
assert.match(html, /#hud\[hidden\], #kernel-hud\[hidden\] \{ display:none; \}/);
assert.match(html, /<button id="speed-minus">\[ - \]<\/button>/);
assert.match(html, /<button id="speed-plus">\[ \+ \]<\/button>/);
assert.match(html, /class="speed-velocity-label">velocity<\/span>/);
assert.doesNotMatch(html, /id="speed-value"/);
assert.match(main, /CAMERA_SPEED_HUD_LABELS = \["slowest", "slow", "mid", "fast", "fastest"\]/);
assert.match(main, /cameraSpeedGear\.textContent = CAMERA_SPEED_HUD_LABELS\[gearIndex\]/);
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
assert.match(main, /field\("x", "lightRotationVelocity", 0/);
assert.match(main, /rotationAnimation: \[\.\.\.state\.lightRotationVelocity\]/);
assert.match(main, /assignVector\(state\.lightRotationVelocity, light\.rotationAnimation\)/);
assert.match(main, /rotateSplatEulerPoint\(state\.light, lightPhase\)/);
assert.match(shader, /let count = max\(config\.starControl\.x/);
assert.match(shader, /let size = max\(config\.starControl\.y/);
assert.match(shader, /let rawRotationPhase = config\.starRotationVelocity\.xyz \* config\.time/);
assert.match(shader, /if \(count <= 0\.0\) \{ return vec3<f32>\(0\.0\); \}/);
assert.match(shader, /mix\(0\.075, 0\.34, rarity\) \* size/);
assert.match(main, /subgroup\("demos"/);
assert.match(main, /actionField\("start", "startPresetDemo", "Start demo"\)/);
assert.match(main, /if \(action === "startPresetDemo"\)/);
assert.match(main, /field\("active", "demoModeEnabled"/);
assert.match(main, /field\(\s*"duration coefficient \(seconds\)",\s*"demoDurationSeconds"/);
assert.match(main, /function startDemoMode\(now\)/);
assert.match(main, /function stopDemoMode\(\)/);
assert.match(main, /function updateDemoMode\(now\)/);
assert.match(main, /collapseControlsForDemo/);
assert.match(main, /stopDemoButton\.addEventListener\("click"/);
assert.match(main, /field\("motion", "cameraStatusEnabled"/);
assert.match(main, /cameraStatus\.hidden = !cpuInput\.cameraStatusEnabled/);
assert.match(html, /id="stop-demo"[^>]*hidden>Stop Demo<\/button>/);
assert.match(html, /#camera-status \{/);
assert.match(html, /bottom:12px/);
assert.match(html, /id="demo-preset-status" hidden/);
assert.match(html, /#demo-preset-status \{[^}]*top:12px/);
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
assert.match(html, /width:26px; height:34px/);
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
assert.match(html, /data-view-mode="locked"/);
assert.match(html, /data-view-mode="orbit"/);
assert.match(html, /data-view-mode="free"/);
assert.match(main, /button\.dataset\.viewMode === mode/);
assert.match(main, /button\.disabled = travelling/);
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
assert.match(shadeBlock, /let Fr = surfaceColor \* \(\(D \* V\) \* F\.x\)/);
assert.match(shadeBlock, /let toLight = config\.light\.xyz - hit\.position/);
assert.match(shadeBlock, /let l = toLight \/ lightDistance/);
assert.doesNotMatch(shadeBlock, /activeCameraPosition\(\)/);

assert.match(main, /likelyPrematureNormalization/);
assert.doesNotMatch(main, /localStorage\.setItem\(CONFIG_STORAGE_KEY, JSON\.stringify\(\{[\s\S]*configSnapshot\(\)[\s\S]*savedAt: migrated\.savedAt/);

assert.match(main, /const interactionPointer = \{/);
assert.match(main, /function interactionClientPoint\(\)/);
assert.match(main, /function updateInteractionPointer\(event\)/);
assert.match(main, /function canvasUvFromClient\(clientX, clientY\)/);
assert.match(main, /async function sculptPickAt\(clientX, clientY\)/);
assert.match(main, /async function readTerrainPickAt\(clientX, clientY\)/);
assert.match(main, /if \(sculptPickBusy\) return undefined/);
assert.match(main, /if \(fieldHit === undefined\) return undefined/);
assert.match(main, /if \(hit === undefined\) return undefined/);
assert.match(main, /voxelHit\.distance < analyticHit\.distance/);
assert.match(main, /const MOVE_TO_HOVER_MS = 1500/);
assert.match(main, /moveToReady = stableFor >= MOVE_TO_HOVER_MS/);
assert.match(main, /cpuInput\.sculptEnabled \|\| !moveToReady \|\| !interactionPickHit/);
assert.match(main, /interactionCrosshair\.classList\.toggle\("travel-ready", moveToReady\)/);
assert.match(main, /if \(overControls\) return/);
assert.match(html, /id="sculpt-hud" hidden/);
assert.match(html, /id="velocity-value"/);
assert.match(main, /refreshConfigHistoryButtons\(\);[\s\S]*?let cameraMeasuredVelocity = 0;[\s\S]*?refreshCameraStatus\(\);/);
assert.match(html, /class="travel-ready-arrow"/);
assert.match(html, /#camera-status\.travelling/);
assert.match(main, /sculptHud\.hidden = !cpuInput\.voxelPreviewEnabled/);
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

// Lifecycle/resource regression coverage.
assert.match(main, /function releaseTransientInputState\(\)[\s\S]*keys\.clear\(\)/);
assert.match(main, /addEventListener\("blur", releaseTransientInputState\)/);
assert.match(
  main,
  /visibilitychange[\s\S]*document\.hidden[\s\S]*releaseTransientInputState\(\)[\s\S]*stopRendering\(\)/
);
assert.match(main, /controlsTitle\.addEventListener\("pointercancel"[\s\S]*panelDrag = null/);
assert.match(main, /controlsTitle\.addEventListener\("lostpointercapture"[\s\S]*panelDrag = null/);
assert.match(main, /controlsPanel\.addEventListener\("pointercancel"[\s\S]*panelResize = null/);
assert.match(main, /controlsPanel\.addEventListener\("lostpointercapture"[\s\S]*panelResize = null/);
assert.match(main, /presetHeader\.addEventListener\("lostpointercapture"[\s\S]*presetPanelDrag = null/);
assert.match(
  main,
  /window\.addEventListener\("resize"[\s\S]*applyPanelGeometry\(panelGeometrySnapshot\(\)\)[\s\S]*refreshControls\(\)/
);
assert.match(main, /cpuInput\.presetsPanelPosition = \[presetLeft, presetTop\]/);
assert.match(main, /WASDQE \/ Z reset \/ right faster/);
assert.match(
  main,
  /function writeLocalStorageJson\(key, value, label = "state"\)[\s\S]*try \{[\s\S]*localStorage\.setItem\(key, JSON\.stringify\(value\)\)[\s\S]*catch/
);
assert.match(main, /function writePresetStore\(presets\)[\s\S]*return writeLocalStorageJson/);
assert.match(main, /function writeConfigLibrary\(entries\)[\s\S]*return writeLocalStorageJson/);
assert.doesNotMatch(main, /localStorage\.setItem\(PRESET_STORAGE_KEY/);
assert.doesNotMatch(main, /localStorage\.setItem\(CONFIG_LIBRARY_STORAGE_KEY/);

assert.match(main, /function releaseTransientInputState\(\)[\s\S]*camera\.velocity\.fill\(0\)/);
assert.match(
  main,
  /sessionStorage\.setItem\("fox\.encodingRestart"[\s\S]*catch \(error\)[\s\S]*restart save failed/
);

// Successful Save-menu actions should return to the main configuration UI;
// cancelled/failed saves remain in the Save browser because the transition is
// guarded by each save function's boolean result.
assert.match(
  main,
  /if \(promptSaveLibraryEntry\(entry\.kind, entry\.path, entry\)\) \{\s*setConfigPanelMode\("configuration"\)/
);
assert.match(
  main,
  /if \(promptSaveLibraryEntry\("sub", path\)\) \{\s*setConfigPanelMode\("configuration"\)/
);
assert.match(
  main,
  /if \(promptSaveLibraryEntry\("full", CONFIG_LIBRARY_FULL_PATH\)\) \{\s*setConfigPanelMode\("configuration"\)/
);
assert.match(
  main,
  /if \(saveDemoConfiguration\(preset\)\) \{\s*setConfigPanelMode\("configuration"\)/
);
assert.match(
  main,
  /if \(saveDemoConfiguration\(\)\) \{\s*setConfigPanelMode\("configuration"\)/
);
assert.match(
  main,
  /if \(quickSaveConfiguration\(\)\) \{\s*setConfigPanelMode\("configuration"\)/
);

// Fractal material coordinates must remain spatially stable under tiny
// camera-dependent ray-march hit-position differences. Raw deep iterates grow
// exponentially with fractal scale, so material functions normalize each orbit
// sample and never feed the raw final iterate into procedural color.
const fractalMaterialStart = shader.indexOf("fn materialFractalFunction");
const fractalMaterialEnd = shader.indexOf("fn materialFractalBFunction", fractalMaterialStart);
const fractalMaterial = shader.slice(fractalMaterialStart, fractalMaterialEnd);
assert.match(fractalMaterial, /let scaleMagnitude = max\(abs\(scale\), 1e-4\)/);
assert.match(fractalMaterial, /inverseScale = inverseScale \/ scaleMagnitude/);
assert.match(fractalMaterial, /let stableOrbit = abs\(p\) \* inverseScale/);
assert.match(fractalMaterial, /let weight = 1\.0 \/ \(fi \* fi\)/);
assert.match(fractalMaterial, /let source = orbit \/ max\(orbitWeight, 1e-6\)/);
assert.doesNotMatch(fractalMaterial, /mix\(abs\(p\), orbit/);

const fractalBMaterialStart = shader.indexOf("fn materialFractalBFunction");
const fractalBMaterialEnd = shader.indexOf("fn materialAsteroidFunction", fractalBMaterialStart);
const fractalBMaterial = shader.slice(fractalBMaterialStart, fractalBMaterialEnd);
assert.match(fractalBMaterial, /let stableOrbit = abs\(p\) \* inverseScale/);
assert.match(fractalBMaterial, /branches = branches \+ branch \* weight/);
assert.doesNotMatch(fractalBMaterial, /mix\(abs\(p\), orbit/);
