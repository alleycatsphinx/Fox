// FOX GPU memory atlas. GPU-native live view is default; CPU readback optional.
import { createGpuMemoryLive } from "./gpu-memory-live.js?v=20261021-196";
// Overview cells represent sampled regions; exact values require zooming in.
export function zoomWindow(begin, extent, total, focus, factor) {
  if (!(total > 0)) return { begin: 0, extent: 0 };
  const width = Math.max(1, Math.min(total, Math.round(extent * factor)));
  const pivot = Math.max(0, Math.min(1, focus));
  const origin = Math.max(0, Math.min(total - width,
    Math.round(begin + extent * pivot - width * pivot)));
  return { begin: origin, extent: width };
}
export function linearSamples(start, bytes, unit, limit = 512) {
  const count = Math.max(1, Math.min(limit, Math.ceil(bytes / unit)));
  const begin = Math.floor(start / unit);
  const last = Math.floor((start + bytes - 1) / unit);
  const spread = Math.max(0, last - begin);
  return Array.from({length:count}, (_,i) =>
    (begin + Math.floor(spread * i / Math.max(1,count-1))) * unit);
}
export function wordAt(bytes, offset = 0) {
  if (offset < 0 || offset + 4 > bytes.length) return null;
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u=dv.getUint32(offset,true), f=dv.getFloat32(offset,true);
  return {u32:u, i32:dv.getInt32(offset,true),
    f32:Number.isFinite(f)?Number(f.toPrecision(7)):String(f),
    hex:u.toString(16).padStart(8,"0").toUpperCase()};
}
const MAX_BUFFER_SAMPLES=512;
const MAX_TEXTURE_ROWS=64;
const MAX_TEXTURE_WIDTH=8192;
const LIVE_PERIOD=1200;
const align256=n=>Math.ceil(n/256)*256;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const short=n=>n>=1048576?(n/1048576).toFixed(1)+" MiB":n>=1024?(n/1024).toFixed(1)+" KiB":n+" B";
function el(tag,parent,text,id){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(id)node.id=id;
  if(parent)parent.append(node);
  return node;
}
export function createGpuMemoryInspector(device){
  const registry=new Map();
  let selected=null, snapshot=null, previous=null, busy=false, live=false;
  let range={begin:0,extent:0}, texView=null, pointer=null, serial=0, lastRead=0, tick=0;
  const sheet=el("style",document.head);
  sheet.textContent=[
  "#fox-inspect-open{position:fixed;top:52px;right:12px;z-index:25;padding:6px 10px;background:#101923dc;color:#dceaf2;border:1px solid #9ab4cb77;border-radius:4px;font:12px ui-monospace,monospace;cursor:pointer}",
  "#fox-inspect{position:fixed;top:87px;right:12px;z-index:45;width:min(560px,calc(100vw - 24px));max-height:calc(100vh - 102px);box-sizing:border-box;overflow:auto;padding:12px;background:#10131cf2;color:#dfe8f1;border:1px solid #8eabc877;border-radius:6px;box-shadow:0 14px 40px #0009;font:12px ui-monospace,monospace}",
  "#fox-inspect[hidden],#fox-inspect-open[hidden]{display:none}",
  "#fox-inspect button,#fox-inspect select{padding:5px 7px;border:1px solid #63758eaa;border-radius:3px;background:#202b3b;color:#e9f2fd;font:inherit;cursor:pointer}",
  "#fox-inspect button:disabled{opacity:.45}",
  "#fox-inspect .head,#fox-inspect .tools{display:flex;align-items:center;gap:7px;margin-bottom:8px}",
  "#fox-inspect .head h3{flex:1;margin:0;letter-spacing:.1em;font-size:13px}",
  "#fox-inspect select{max-width:100%;min-width:0;flex:1}",
  "#fox-inspect canvas{display:block;width:100%;height:256px;image-rendering:pixelated;touch-action:none;cursor:crosshair;border:1px solid #52647c;background:#0a0d13}",
  "#fox-inspect #fox-inspect-spatial{height:120px;margin-top:8px}",
  "#fox-inspect #fox-inspect-spatial[hidden],#fox-inspect canvas[hidden]{display:none}",
  "#fox-inspect .status{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;color:#b2c2d6;margin:7px 0}",
  "#fox-inspect pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#080c14;border:1px solid #52647c88;padding:8px;margin:8px 0 0}",
  "#fox-inspect .note{font-size:10px;color:#99abc0}"
  ].join("\n");
  const open=el("button",document.body,"GPU MEMORY","fox-inspect-open");
  const panel=el("section",document.body,undefined,"fox-inspect"); panel.hidden=true;
  const header=el("div",panel);header.className="head";
  el("h3",header,"GPU MEMORY INSPECTOR");
  const close=el("button",header,"×");close.title="Close inspector";
  const pickerLine=el("div",panel);pickerLine.className="tools";
  const viewMode=el("select",pickerLine,undefined,"fox-inspect-view-mode");
  for(const [value,label] of [["gpu","GPU LIVE"],["cpu","CPU READBACK"]]){
    const option=el("option",viewMode,label);option.value=value;
  }
  const picker=el("select",pickerLine,undefined,"fox-inspect-resource");
  const mode=el("select",pickerLine);
  for(const [value,label] of [["bytes","Bytes"],["uint","U32"],["float","Float"],["delta","Δ Changed"]]){
    const option=el("option",mode,label);option.value=value;
  }
  const axes=el("select",pickerLine);
  for(const [value,label] of [["xy","XY"],["xz","XZ"],["yz","YZ"]]){
    const option=el("option",axes,label);option.value=value;
  }
  const toolbar=el("div",panel);toolbar.className="tools";
  const captureButton=el("button",toolbar,"Capture");
  const liveButton=el("button",toolbar,"Live: off");
  const fitButton=el("button",toolbar,"Fit");
  const minus=el("button",toolbar,"−");
  const plus=el("button",toolbar,"+");
  const info=el("div",panel);info.className="status";
  const atlas=el("canvas",panel,undefined,"fox-inspect-atlas");
  atlas.width=512;atlas.height=256;atlas.hidden=true;
  const gpuCanvas=el("canvas",panel,undefined,"fox-inspect-gpu");
  gpuCanvas.width=512;gpuCanvas.height=256;
  const gpuView=createGpuMemoryLive(device,gpuCanvas);
  let gpuPointer=null;
  const spatial=el("canvas",panel,undefined,"fox-inspect-spatial");
  spatial.width=512;spatial.height=120;spatial.hidden=true;
  const stats=el("div",panel);stats.className="status";
  const detail=el("pre",panel,"Click an address or texel for its exact sampled value.");
  const note=el("div",panel,
    "Overview = bounded samples; zoom for detail. Exact bytes are only claimed for sampled values. Wheel: zoom · drag: pan. Readback does not pause simulation.");
  note.className="note";
  let gpuMode=true;
  function setViewMode(){
    gpuMode=viewMode.value!=="cpu";
    gpuCanvas.hidden=!gpuMode;atlas.hidden=gpuMode;spatial.hidden=gpuMode;
    captureButton.hidden=gpuMode;liveButton.hidden=gpuMode;
    detail.hidden=gpuMode;axes.hidden=gpuMode;
    for(const option of mode.options){if(option.value==="delta")option.disabled=gpuMode;}
    if(gpuMode&&mode.value==="delta")mode.value="bytes";
    if(gpuMode){live=false;liveButton.textContent="Live: off";}
    note.textContent=gpuMode
      ?"GPU LIVE — full-coverage GPU reduction every frame, no CPU readback. Hover text is drawn on the GPU. Wheel zooms; drag pans."
      :"CPU READBACK — optional snapshots, exported for agents and exact analysis.";
    draw();
    if(gpuMode)renderGpu();else void capture();
  }
  viewMode.onchange=setViewMode;
  function total(r){return r.kind==="texture"?r.width*r.height:r.size}
  function readable(r){return !!(r.usage & (r.kind==="texture"?GPUTextureUsage.COPY_SRC:GPUBufferUsage.COPY_SRC))}
  function selectedResource(){return registry.get(selected)}
  function reset(){
    const r=selectedResource(); if(!r)return;
    range={begin:0,extent:total(r)};
    texView=r.kind==="texture"?{x:0,y:0,w:r.width,h:r.height}:null;
    snapshot=null;previous=null;draw(); if(!panel.hidden&&!gpuMode)void capture();
  }
  function updatePicker(){
    const chosen=selected;
    picker.replaceChildren();
    for(const r of registry.values()){
      const option=el("option",picker,r.name+(readable(r)?"":" [no COPY_SRC]"));
      option.value=r.id;
    }
    selected=registry.has(chosen)?chosen:(registry.keys().next().value||null);
    if(selected)picker.value=selected;
    if(!snapshot||snapshot.id!==selected)reset();
  }
  function registerBuffer(id,buffer,meta={}){
    const size=meta.size??buffer.size,usage=meta.usage??buffer.usage;
    if(!Number.isInteger(size)||size<=0)throw Error("Inspector buffer requires size: "+id);
    registry.set(id,{id,name:meta.name||buffer.label||id,kind:"buffer",buffer,size,usage,
      record:Math.max(4,Math.floor(meta.record||4)),semantic:meta.semantic||"",
      writer:meta.writer||"untracked"});
    updatePicker();
  }
  function registerTexture(id,texture,meta={}){
    const {width,height}=meta;
    if(!(width>0&&height>0))throw Error("Inspector texture needs dimensions: "+id);
    const replacesSelection=selected===id;
    registry.set(id,{id,name:meta.name||texture.label||id,kind:"texture",texture,
      width,height,usage:meta.usage??texture.usage,format:meta.format||"rgba8unorm",
      semantic:"texture",writer:meta.writer||"untracked"});
    updatePicker();
    gpuView.invalidate();
    // A render target can be recreated at a new resolution. Never display
    // an old snapshot under its replacement texture's identity.
    if(replacesSelection)reset();
  }
  function unregister(id){
    registry.delete(id);if(selected===id)selected=null;gpuView.invalidate();updatePicker();
  }
  async function bufferRead(r){
    // Read whole semantic records for a distant overview, but switch to
    // aligned 4-byte words at high zoom. This allows inspecting every neighbor
    // slot and every component of particle state, not only record starts.
    const exact=range.extent<=16384;
    const unit=exact?4:Math.ceil(r.record/4)*4;
    const aligned=clamp(Math.floor(range.begin/unit)*unit,0,Math.max(0,r.size-unit));
    const extent=clamp(Math.ceil(range.extent/unit)*unit,unit,r.size-aligned);
    const offsets=exact?[aligned]:linearSamples(aligned,extent,unit,MAX_BUFFER_SAMPLES)
      .filter((offset)=>offset+unit<=r.size);
    const length=exact?extent:offsets.length*unit;
    const staging=device.createBuffer({size:length,
      usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ,label:"FOX inspector transient buffer staging"});
    try{
      const encoder=device.createCommandEncoder();
      if(exact)encoder.copyBufferToBuffer(r.buffer,aligned,staging,0,length);
      else offsets.forEach((offset,i)=>encoder.copyBufferToBuffer(r.buffer,offset,staging,i*unit,unit));
      device.queue.submit([encoder.finish()]);
      await staging.mapAsync(GPUMapMode.READ);
      const data=new Uint8Array(staging.getMappedRange().slice(0));
      staging.unmap();
      return {id:r.id,kind:"buffer",exact,data,offsets,unit,
        first:aligned,sourceCount:exact?Math.floor(length/unit):offsets.length};
    }finally{try{staging.unmap()}catch{}staging.destroy()}
  }
  async function textureRead(r){
    if(!["rgba8unorm","bgra8unorm","r32float"].includes(r.format))
      throw Error("Texture format not yet supported: "+r.format);
    const box=texView;
    const w=clamp(Math.round(box.w),1,Math.min(MAX_TEXTURE_WIDTH,r.width)),
      h=clamp(Math.round(box.h),1,r.height);
    const x=clamp(Math.round(box.x),0,r.width-w),
      y=clamp(Math.round(box.y),0,r.height-h);
    const rows=Math.min(h,MAX_TEXTURE_ROWS),pitch=align256(w*4);
    const ys=Array.from({length:rows},(_,i)=>y+Math.floor((h-1)*i/Math.max(1,rows-1)));
    const staging=device.createBuffer({size:rows*pitch,
      usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ,label:"FOX inspector transient texture staging"});
    try{
      const encoder=device.createCommandEncoder();
      ys.forEach((py,i)=>encoder.copyTextureToBuffer(
        {texture:r.texture,origin:{x,y:py,z:0}},
        {buffer:staging,offset:i*pitch,bytesPerRow:pitch,rowsPerImage:1},
        {width:w,height:1,depthOrArrayLayers:1}));
      device.queue.submit([encoder.finish()]);
      await staging.mapAsync(GPUMapMode.READ);
      const mapped=new Uint8Array(staging.getMappedRange());
      const data=new Uint8Array(rows*w*4);
      for(let i=0;i<rows;i++)data.set(mapped.subarray(i*pitch,i*pitch+w*4),i*w*4);
      staging.unmap();
      return {id:r.id,kind:"texture",exact:rows===h,data,ys,x,y,w,h,rows};
    }finally{try{staging.unmap()}catch{}staging.destroy()}
  }
  async function capture(){
    const r=selectedResource();
    if(panel.hidden||gpuMode||busy||!r)return false;
    if(!readable(r)){info.textContent=r.name+" is not readable (missing COPY_SRC at creation).";return false}
    busy=true;captureButton.disabled=true;
    const ticket=++serial, submittedTick=tick;
    try{
      const frame=r.kind==="texture"?await textureRead(r):await bufferRead(r);
      frame.tick=submittedTick;
      if(ticket!==serial||selected!==r.id)return false;
      previous=snapshot;snapshot=frame;lastRead=performance.now();draw();return true;
    }catch(e){
      info.textContent="GPU readback failed: "+e.message;
      console.warn("FOX memory inspector",e);
      live=false;liveButton.textContent="Live: off";return false;
    }finally{busy=false;captureButton.disabled=false}
  }
  function cell(index){
    if(!snapshot)return null;
    const r=selectedResource();if(!r)return null;
    let offset=0,at=0;
    if(snapshot.kind==="texture"){
      const px=clamp(Math.floor((index%32)*snapshot.w/32),0,snapshot.w-1);
      const ry=clamp(Math.floor(Math.floor(index/32)*snapshot.rows/16),0,snapshot.rows-1);
      offset=(snapshot.ys[ry]*r.width)+(snapshot.x+px);
      at=(ry*snapshot.w+px)*4;
    }else if(snapshot.exact){
      const limit=snapshot.sourceCount;
      const word=clamp(Math.floor(index*limit/512),0,Math.max(0,limit-1));
      at=word*snapshot.unit;
      offset=snapshot.first+at;
    }else{
      const slot=clamp(Math.floor(index*snapshot.offsets.length/512),0,snapshot.offsets.length-1);
      offset=snapshot.offsets[slot];at=slot*snapshot.unit;
    }
    return {offset,at,word:wordAt(snapshot.data,at)};
  }
  function color(c){
    if(!c||!c.word)return "#1c2431";
    const u=c.word.u32;
    if(mode.value==="delta"&&previous&&snapshot &&
      previous.id===snapshot.id&&previous.data.length===snapshot.data.length){
      const a=snapshot.data,b=previous.data,n=c.at;
      const same=a[n]===b[n]&&a[n+1]===b[n+1]&&a[n+2]===b[n+2]&&a[n+3]===b[n+3];
      return same?"#1e2e3b":"#ffa04c";
    }
    if(mode.value==="float"){
      const f=Number(c.word.f32),v=Number.isFinite(f)?clamp(Math.abs(f)*64,0,255):255;
      return "rgb("+Math.round(v)+","+Math.round(190-v*.4)+","+Math.round(230-v*.6)+")";
    }
    if(mode.value==="uint")return "rgb("+((u>>>16)&255)+","+((u>>>8)&255)+","+(u&255)+")";
    return "rgb("+(u&255)+","+((u>>>8)&255)+","+((u>>>16)&255)+")";
  }
  function plotSpatial(){
    const r=selectedResource();if(!r||r.semantic!=="particles"||!snapshot){spatial.hidden=true;return}
    spatial.hidden=false;
    const ctx=spatial.getContext("2d");
    ctx.fillStyle="#090e17";ctx.fillRect(0,0,512,120);
    const dv=new DataView(snapshot.data.buffer,snapshot.data.byteOffset,snapshot.data.byteLength);
    const step=snapshot.exact?32:snapshot.unit;
    const first=snapshot.exact?(32-(snapshot.first%32))%32:0;
    const n=Math.max(0,Math.floor((snapshot.data.length-first)/step)),points=[];
    for(let i=0;i<n;i++){
      const at=first+i*step;
      if(at+12>dv.byteLength)break;
      const ix=axes.value==="yz"?4:0,iy=axes.value==="xz"?8:axes.value==="yz"?8:4;
      const x=dv.getFloat32(at+ix,true),y=dv.getFloat32(at+iy,true);
      if(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<1e8&&Math.abs(y)<1e8)
        points.push({x,y,id:i});
    }
    if(!points.length)return;
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const minx=Math.min(...xs),maxx=Math.max(...xs),miny=Math.min(...ys),maxy=Math.max(...ys);
    for(const p of points){
      const x=4+(p.x-minx)/(maxx-minx||1)*504,y=4+(p.y-miny)/(maxy-miny||1)*112;
      ctx.fillStyle="hsl("+(p.id/n*290).toFixed(0)+" 90% 65%)";
      ctx.fillRect(x,y,3,3);
    }
  }
  function draw(){
    const r=selectedResource();if(!r)return;
    const visible=r.kind==="texture"
      ?("x "+texView.x+".."+(texView.x+texView.w)+", y "+texView.y+".."+(texView.y+texView.h))
      :("bytes 0x"+range.begin.toString(16)+"..0x"+(range.begin+range.extent).toString(16));
    info.textContent=r.name+" | "+(r.kind==="texture"?r.width+"×"+r.height+" "+r.format:short(r.size))+
      " | "+visible+" | last writer: "+r.writer;
    if(gpuMode){
      stats.textContent="GPU LIVE · "+(tick||0)+" / direct GPU resource rendering · no CPU transfer";
      return;
    }
    const ctx=atlas.getContext("2d");
    ctx.fillStyle="#0a0e14";ctx.fillRect(0,0,512,256);
    if(!snapshot){stats.textContent="Capture to inspect this resource.";spatial.hidden=true;return}
    for(let i=0;i<512;i++){
      ctx.fillStyle=color(cell(i));
      ctx.fillRect((i%32)*16,Math.floor(i/32)*16,16,16);
    }
    stats.textContent=(snapshot.exact?"Exact selected region":"Sampled overview")+
      " | readback "+short(snapshot.data.length)+" | frame "+snapshot.tick+
      (previous?.id===snapshot.id?" (Δ "+(snapshot.tick-previous.tick)+" ticks)":"")+
      " | "+new Date().toLocaleTimeString();
    if(r.semantic==="neighbors"){
      const dv=new DataView(snapshot.data.buffer,snapshot.data.byteOffset,snapshot.data.byteLength);
      let valid=0,invalid=0,changed=0,compared=0,sum=0;
      const slots=snapshot.exact?snapshot.sourceCount:snapshot.sourceCount*24;
      for(let i=0;i<slots;i++){
        const recordIndex=Math.floor(i/24),slot=i%24;
        const at=snapshot.exact?i*4:recordIndex*snapshot.unit+slot*4;
        if(at+4>dv.byteLength)continue;
        const address=snapshot.exact?snapshot.first+at:snapshot.offsets[recordIndex]+slot*4;
        const v=dv.getUint32(at,true);
        if(v===0xFFFFFFFF){invalid++;continue}
        valid++;
        const owner=Math.floor(address/96);
        sum+=Math.abs(v-owner);
        if(previous?.id===snapshot.id&&previous.data.length===snapshot.data.length){
          const old=new DataView(previous.data.buffer,previous.data.byteOffset,previous.data.byteLength).getUint32(at,true);
          changed+=(v!==old);compared++;
        }
      }
      stats.textContent+="\nNeighborhood sampled: "+valid+" linked, "+invalid+
        " sentinel; change "+(compared?(100*changed/compared).toFixed(1)+"%":"n/a")+
        "; mean |neighbor−owner index| "+(valid?(sum/valid).toFixed(0):"n/a");
    }
    plotSpatial();
  }
  function zoom(factor,pivot=.5){
    const r=selectedResource();if(!r)return;
    if(r.kind==="buffer"){range=zoomWindow(range.begin,range.extent,r.size,pivot,factor);
      range.begin=Math.floor(range.begin/4)*4;range.extent=Math.max(4,Math.ceil(range.extent/4)*4);
    }else{
      const old=texView;
      const w=clamp(Math.round(old.w*factor),1,r.width),
        h=clamp(Math.round(old.h*factor),1,r.height);
      texView={x:clamp(Math.round(old.x+old.w*pivot-w*pivot),0,r.width-w),
        y:clamp(Math.round(old.y+old.h*.5-h*.5),0,r.height-h),w,h};
    }
    snapshot=null;draw();if(gpuMode)renderGpu();else queueCapture();
  }
  let scheduled=null;
  function queueCapture(){if(gpuMode)return;clearTimeout(scheduled);scheduled=setTimeout(()=>void capture(),250)}
  function selectAt(event){
    if(!snapshot)return;
    const rect=atlas.getBoundingClientRect();
    const x=clamp(Math.floor((event.clientX-rect.left)/rect.width*32),0,31);
    const y=clamp(Math.floor((event.clientY-rect.top)/rect.height*16),0,15);
    const c=cell(y*32+x);if(!c?.word)return;
    const r=selectedResource();
    const position=r.kind==="texture"?"texel "+(c.offset%r.width)+","+
      Math.floor(c.offset/r.width):"byte 0x"+c.offset.toString(16).toUpperCase();
    detail.textContent=r.name+"\n"+position+"\n0x"+c.word.hex+
      " | u32 "+c.word.u32+" | i32 "+c.word.i32+" | f32 "+c.word.f32;
  }
  open.onclick=()=>{panel.hidden=false;open.hidden=true;reset()};
  close.onclick=()=>{panel.hidden=true;open.hidden=false;live=false;liveButton.textContent="Live: off"};
  picker.onchange=()=>{selected=picker.value;reset()};
  mode.onchange=()=>{draw();if(gpuMode)renderGpu()};
  axes.onchange=draw;
  captureButton.onclick=()=>void capture();
  liveButton.onclick=()=>{live=!live;liveButton.textContent="Live: "+(live?"on":"off");if(live)void capture()};
  fitButton.onclick=()=>{reset();if(gpuMode)renderGpu()};
  minus.onclick=()=>zoom(2);plus.onclick=()=>zoom(.5);
  atlas.addEventListener("wheel",e=>{
    e.preventDefault();const box=atlas.getBoundingClientRect();
    zoom(e.deltaY>0?2:.5,(e.clientX-box.left)/box.width);
  },{passive:false});
  atlas.addEventListener("pointerdown",e=>{
    pointer={x:e.clientX,y:e.clientY,range:{...range},tex:texView&&{...texView}};
    atlas.setPointerCapture(e.pointerId);selectAt(e);
  });
  atlas.addEventListener("pointermove",e=>{
    if(!pointer)return;
    const r=selectedResource(),rect=atlas.getBoundingClientRect();
    const dx=(e.clientX-pointer.x)/rect.width,dy=(e.clientY-pointer.y)/rect.height;
    if(r.kind==="buffer"){
      range.begin=clamp(Math.floor((pointer.range.begin-dx*range.extent)/4)*4,0,r.size-range.extent);
    }else{
      texView.x=clamp(Math.round(pointer.tex.x-dx*texView.w),0,r.width-texView.w);
      texView.y=clamp(Math.round(pointer.tex.y-dy*texView.h),0,r.height-texView.h);
    }
    snapshot=null;draw();
  });
  atlas.addEventListener("pointerup",()=>{if(pointer){pointer=null;queueCapture()}});
  atlas.addEventListener("pointercancel",()=>{pointer=null});
  atlas.addEventListener("click",selectAt);
  function renderGpu(){
    const resource=selectedResource();
    if(!resource||!gpuMode||panel.hidden)return;
    gpuView.render(resource,{
      begin:range.begin,extent:range.extent,texture:texView,mode:mode.value,frame:tick
    });
    if(gpuView.error)stats.textContent=gpuView.error;
  }
  const gpuPos=e=>{
    const box=gpuCanvas.getBoundingClientRect();
    return {
      x:Math.max(0,Math.min(gpuCanvas.width-1,
        (e.clientX-box.left)*gpuCanvas.width/Math.max(1,box.width))),
      y:Math.max(0,Math.min(gpuCanvas.height-1,
        (e.clientY-box.top)*gpuCanvas.height/Math.max(1,box.height)))
    };
  };
  gpuCanvas.addEventListener("wheel",e=>{
    e.preventDefault();const p=gpuPos(e);
    zoom(e.deltaY>0?2:.5,p.x/gpuCanvas.width);
  },{passive:false});
  gpuCanvas.addEventListener("pointerdown",e=>{
    const p=gpuPos(e);
    gpuPointer={...p,begin:range.begin,tex:texView&&{...texView}};
    gpuCanvas.setPointerCapture(e.pointerId);
    gpuView.pointer(p.x,p.y,true);renderGpu();
  });
  gpuCanvas.addEventListener("pointermove",e=>{
    const p=gpuPos(e);
    gpuView.pointer(p.x,p.y,true);
    if(gpuPointer){
      const r=selectedResource(),dx=(p.x-gpuPointer.x)/gpuCanvas.width,
        dy=(p.y-gpuPointer.y)/gpuCanvas.height;
      if(r?.kind==="buffer"){
        range.begin=clamp(Math.floor((gpuPointer.begin-dx*range.extent)/4)*4,
          0,r.size-range.extent);
      }else if(r?.kind==="texture"&&texView&&gpuPointer.tex){
        texView.x=clamp(Math.round(gpuPointer.tex.x-dx*texView.w),0,r.width-texView.w);
        texView.y=clamp(Math.round(gpuPointer.tex.y-dy*texView.h),0,r.height-texView.h);
      }
      draw();
    }
    renderGpu();
  });
  gpuCanvas.addEventListener("pointerup",()=>{gpuPointer=null;renderGpu()});
  gpuCanvas.addEventListener("pointercancel",()=>{gpuPointer=null});
  gpuCanvas.addEventListener("pointerleave",()=>{gpuView.pointer(0,0,false);renderGpu()});
  const clock=setInterval(()=>{
    if(live&&!panel.hidden&&!document.hidden&&!busy&&performance.now()-lastRead>=LIVE_PERIOD)void capture();
  },350);
  setViewMode();
  return {registerBuffer,registerTexture,unregister,capture,renderGpu,
    setFrame(value){if(Number.isFinite(value))tick=value;},
    dispose(){clearInterval(clock);clearTimeout(scheduled);gpuView.dispose();panel.remove();open.remove();sheet.remove()},
    get resources(){return [...registry.values()].map(r=>({id:r.id,name:r.name,kind:r.kind,
      size:r.size,width:r.width,height:r.height,readable:readable(r),writer:r.writer}))}};
}
