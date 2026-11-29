export function restoreFoxConfigNumber(value, {
  integer = false,
  minimum = -Infinity,
  maximum = Infinity,
} = {}) {
  if (!Number.isFinite(value)) return null;
  if (!integer) return value;
  return Math.min(Math.max(Math.round(value), minimum), maximum);
}

const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const paths={"simulation/particles/collision":"simulation/particles/dynamics/collision","simulation/particles/mouse injection":"simulation/particles/dynamics/collision/mouse","simulation/particles/agent injection":"simulation/particles/dynamics/communication/mouse"};
export function normalizeFoxImport(data,migrate){
 if(!obj(data))throw Error("Invalid FOX JSON file");
 const config=(v,n)=>{if(!obj(v)||!Number.isInteger(v.version)||!obj(v.gpu))throw Error(n+" is not a FOX configuration");return migrate(v)};
 const entries=(items)=>{if(!Array.isArray(items))throw Error("Missing library entries");return items.map(e=>{
  if(!obj(e)||typeof e.id!=="string"||!e.id||typeof e.name!=="string"||!e.name.trim()||typeof e.path!=="string"||!["full","quick","sub"].includes(e.kind))throw Error("Invalid library entry");
  if(e.kind==="sub"){if(!Array.isArray(e.values))throw Error("Invalid subconfiguration");return {...e,path:paths[e.path]??e.path}}
  return {...e,config:config(e.config,e.name)};
 })};
 const presets=(items)=>{if(!Array.isArray(items))throw Error("Missing presets");return items.map(p=>{if(!obj(p)||typeof p.id!=="string"||!p.id||typeof p.name!=="string"||!p.name.trim())throw Error("Invalid demo preset");return {...p,config:config(p.config,p.name)}})};
 const bare=obj(data.gpu)&&Number.isInteger(data.version);
 const kind=data.kind;
 if(!bare&&!["fox-state-export","fox-configuration-library"].includes(kind))throw Error("Unsupported FOX export format");
 const state=bare?{currentConfig:data}:data;
 return {kind:bare?"single-config":kind,currentConfig:state.currentConfig==null?null:config(state.currentConfig,"Current"),savedConfig:state.savedConfig==null?null:config(state.savedConfig,"Saved"),libraryEntries:kind==="fox-configuration-library"?entries(data.library?.entries):null,presets:kind==="fox-configuration-library"?(data.demos?.presets===undefined?null:presets(data.demos.presets)):kind==="fox-state-export"?(data.presetStore?.presets===undefined?null:presets(data.presetStore.presets)):null};
}
// Preserve the full library in storage. Ordinary exported bundles keep every
// sub/full configuration but only the most recently updated quicksave.
// Returning entries in their original order also preserves display order on import.
export function selectFoxExportEntries(entries, { includeAllQuicks = false } = {}) {
 const source = Array.isArray(entries) ? entries : [];
 if (includeAllQuicks) return [...source]; // lossless pre-import safety backup
 let latestIndex = -1;
 let latestTime = "";
 for (let index = 0; index < source.length; index++) {
  const entry = source[index];
  if (entry?.kind !== "quick") continue;
  const time = String(entry.updatedAt ?? entry.createdAt ?? "");
  if (latestIndex < 0 || time > latestTime) {
   latestIndex = index;
   latestTime = time;
  }
 }
 return source.filter((entry, index) =>
  entry?.kind !== "quick" || index === latestIndex
 );
}

export function mergeFoxEntries(existing,incoming,type){
 const out=[...existing],ids=new Set(existing.map(x=>x.id)),key=x=>type==="library"?x.kind+"|"+x.path+"|"+x.name.toLowerCase():x.name.toLowerCase(),keys=new Set(existing.map(key));let added=0,skipped=0;
 for(const x of incoming){const k=key(x);if(ids.has(x.id)||keys.has(k)){skipped++;continue}out.push(x);ids.add(x.id);keys.add(k);added++}
 return {entries:out,added,skipped};
}
