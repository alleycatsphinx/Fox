import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {normalizeFoxImport,mergeFoxEntries,selectFoxExportEntries} from "../src/config-import.js";

const old={version:43,gpu:{projection:{maxIterations:1024}},cpu:{sources:{fieldRender:true}}};
const migrate=c=>({...c,version:45,migratedFrom:c.version});
const newer=normalizeFoxImport(old,migrate);
assert.equal(newer.kind,"single-config");
assert.equal(newer.currentConfig.version,45);
assert.equal(newer.libraryEntries,null);

const preset={id:"p1",name:"Original",config:old};
const library={id:"s1",kind:"sub",path:"simulation/particles/collision",name:"Particle collisions",values:[]};
const full={id:"f1",kind:"full",path:"__full__",name:"Scene",config:old};
const bundle=normalizeFoxImport({kind:"fox-configuration-library",currentConfig:old,savedConfig:old,library:{entries:[library,full]},demos:{presets:[preset]}},migrate);
assert.equal(bundle.libraryEntries.length,2);
assert.equal(bundle.libraryEntries[0].path,"simulation/particles/dynamics/collision");
assert.equal(bundle.libraryEntries[1].config.version,45);
assert.equal(bundle.presets[0].config.version,45);
assert.equal(bundle.savedConfig.version,45);

const state=normalizeFoxImport({kind:"fox-state-export",currentConfig:old,savedConfig:old,presetStore:{presets:[preset]}},migrate);
assert.equal(state.libraryEntries,null,"state export must not replace config library");
assert.equal(state.presets.length,1);

const noStore=normalizeFoxImport({kind:"fox-state-export",currentConfig:old},migrate);
assert.equal(noStore.presets,null);
assert.equal(noStore.savedConfig,null);
assert.throws(()=>normalizeFoxImport({kind:"fox-configuration-library",currentConfig:old},migrate),/library entries/i);
assert.throws(()=>normalizeFoxImport({kind:"fox-state-export",currentConfig:old,presetStore:{presets:{}}},migrate),/presets/i);
assert.throws(()=>normalizeFoxImport({kind:"fox-state-export",currentConfig:{version:45}},migrate),/FOX configuration/i);
assert.throws(()=>normalizeFoxImport({kind:"other",currentConfig:old},migrate),/Unsupported/);
assert.throws(()=>normalizeFoxImport({kind:"fox-state-export",currentConfig:old,presetStore:{presets:[{id:"p"}]}},migrate),/Invalid demo/);

const merged=mergeFoxEntries([{...preset,config:{marker:"local"}}],[preset,{id:"p2",name:"New",config:old}],"presets");
assert.equal(merged.added,1);
assert.equal(merged.skipped,1);
assert.equal(merged.entries[0].config.marker,"local");
const mergedLibrary=mergeFoxEntries([full],[{...full,id:"f2"},{...full,id:"f3",name:"New"}],"library");
assert.equal(mergedLibrary.added,1);
assert.equal(mergedLibrary.entries[0],full);

// Normal exports retain every sub/full config but only the latest quicksave.
const exportLibrary=[
  {id:"sub1",kind:"sub",name:"Particle collision",path:"simulation/particles",values:[]},
  {id:"quickOlder",kind:"quick",name:"older",updatedAt:"2026-10-20T12:00:00Z",config:old},
  {id:"full1",kind:"full",name:"Helios",path:"__full__",config:old},
  {id:"quickNewest",kind:"quick",name:"newest",updatedAt:"2026-10-22T14:59:00Z",config:old},
  {id:"sub2",kind:"sub",name:"Field lighting",path:"rendering",values:[]},
  {id:"quickMiddle",kind:"quick",name:"middle",updatedAt:"2026-10-21T20:00:00Z",config:old},
];
const initialIds=exportLibrary.map(e=>e.id);
assert.deepEqual(selectFoxExportEntries(exportLibrary).map(e=>e.id),["sub1","full1","quickNewest","sub2"]);
assert.deepEqual(selectFoxExportEntries(exportLibrary,{includeAllQuicks:true}).map(e=>e.id),initialIds);
assert.deepEqual(exportLibrary.map(e=>e.id),initialIds, "export filtering must not mutate stored library");
assert.deepEqual(selectFoxExportEntries(exportLibrary.filter(e=>e.kind!=="quick")).map(e=>e.id),["sub1","full1","sub2"]);
assert.deepEqual(selectFoxExportEntries([]),[]);
assert.deepEqual(selectFoxExportEntries(null),[]);
assert.deepEqual(selectFoxExportEntries([
  {id:"qa",kind:"quick",createdAt:"2026-10-21T01:00:00Z"},
  {id:"qb",kind:"quick",createdAt:"2026-10-22T01:00:00Z"},
]).map(e=>e.id),["qb"], "legacy quicks without updatedAt use createdAt");
assert.deepEqual(selectFoxExportEntries([
  {id:"qa",kind:"quick",updatedAt:"2026-10-22T01:00:00Z"},
  {id:"qb",kind:"quick",updatedAt:"2026-10-22T01:00:00Z"},
]).map(e=>e.id),["qa"], "equal timestamps keep the first item");

const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
assert.match(main,/configModeButton\("IMPORT FILE", importConfigurationBundle\)/);
assert.equal((main.match(/configModeButton\("IMPORT FILE", importConfigurationBundle\)/g) ?? []).length, 1, "only Load should expose Import File");
const mainConfigMode = main.slice(main.indexOf('if (configurationMode) {', main.indexOf('function renderConfigPanelMode()')), main.indexOf('if (mode === "save")', main.indexOf('function renderConfigPanelMode()')));
assert.doesNotMatch(mainConfigMode, /IMPORT FILE/, "main config header should not have Import File");
const loadMode = main.slice(main.indexOf('} else if (mode === "load") {', main.indexOf('function renderConfigPanelMode()')), main.indexOf('} else {', main.indexOf('} else if (mode === "load") {', main.indexOf('function renderConfigPanelMode()'))));
assert.match(loadMode, /configModeButton\("IMPORT FILE", importConfigurationBundle\)/, "Load retains file import");
assert.match(main,/normalizeFoxImport\(JSON.parse\(await file.text\(\)\), migrateConfig\)/);
assert.match(main,/entries: selectFoxExportEntries\(readConfigLibrary\(\), \{ includeAllQuicks \}\)/);
assert.match(main,/exportConfigurationBundle\("fox-before-import", \{ includeAllQuicks: true \}\)/);
assert(main.indexOf('exportConfigurationBundle("fox-before-import", { includeAllQuicks: true })')>main.indexOf("normalizeFoxImport(JSON.parse"));
assert.match(main,/mode === "REPLACE"/);
assert.match(main,/if \(backup\) \{/);
console.log("FOX import formats, merge safety and UI tests passed");
