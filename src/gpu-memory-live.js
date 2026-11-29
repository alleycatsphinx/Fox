// Live GPU-native memory atlas. No MAP_READ, copyBufferToBuffer, or CPU pixel data.
// Every source word/texel contributes to the overview via fragment reductions.
const glyphs=[
["111","101","101","101","111"], // 0
["010","110","010","010","111"], // 1
["111","001","111","100","111"], // 2
["111","001","111","001","111"], // 3
["101","101","111","001","001"], // 4
["111","100","111","001","111"], // 5
["111","100","111","101","111"], // 6
["111","001","001","001","001"], // 7
["111","101","111","101","111"], // 8
["111","101","111","001","111"], // 9
["111","101","111","101","101"], // A
["110","101","110","101","110"], // B
["111","100","100","100","111"], // C
["110","101","101","101","110"], // D
["111","100","111","100","111"], // E
["111","100","111","100","100"], // F
["101","101","010","101","101"], // X
["000","010","000","010","000"], // :
["000","000","000","000","000"], // space
["000","000","111","000","000"] // dash
];
const mask=rows=>rows.join("").split("").reduce((v,n,i)=>v+(n==="1"?2**i:0),0);
const fonts=glyphs.map(x=>mask(x)+"u").join(",");
export const memoryAtlasWGSL=String.raw`
struct Params {
  dims: vec4<u32>,    // canvas width, canvas height, source words, view mode
  rect: vec4<u32>,    // start word, window words, origin texel x, origin texel y
  view: vec4<u32>,    // view texture w/h, resource texture w/h
  hover: vec4<u32>,   // mouse x/y, active, FOX frame
};
@group(0) @binding(0) var<uniform> p: Params;
const HUD:u32=26u;
const FONT:array<u32,20>=array<u32,20>(${fonts});
@vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4<f32> {
  let tri=array<vec2<f32>,3>(vec2<f32>(-1.,-1.),vec2<f32>(3.,-1.),vec2<f32>(-1.,3.));
  return vec4<f32>(tri[i],0.,1.);
}
// Exact uint arithmetic for floor(index * span / total), with a base-256
// carry. Avoids f32 precision gaps in whole-buffer overviews.
fn scaledIndex(index:u32,span:u32,total:u32)->u32 {
  let q=span/total;
  let rem=span%total;
  let high=index>>8u;
  let low=index&255u;
  let product=high*rem;
  let carry=product/total;
  let part=(product%total)*256u+low*rem;
  return index*q+carry*256u+part/total;
}
fn wordsFor(pixel:vec2<u32>)->vec2<u32> {
  let body=max(p.dims.y-HUD,1u);
  let cells=p.dims.x*body;
  let index=min(pixel.y-HUD,body-1u)*p.dims.x+min(pixel.x,p.dims.x-1u);
  let start=p.rect.x+scaledIndex(index,p.rect.y,cells);
  let stop=p.rect.x+scaledIndex(index+1u,p.rect.y,cells);
  return vec2<u32>(min(start,p.dims.z-1u),min(max(stop,start+1u),p.dims.z));
}
fn texelFor(pixel:vec2<u32>)->vec2<u32> {
  let body=max(p.dims.y-HUD,1u);
  let x=min(pixel.x,p.dims.x-1u);
  let y=min(pixel.y-HUD,body-1u);
  return vec2<u32>(
    min(p.rect.z+u32(floor(f32(x)*f32(p.view.x)/f32(p.dims.x))),p.view.z-1u),
    min(p.rect.w+u32(floor(f32(y)*f32(p.view.y)/f32(body))),p.view.w-1u));
}
fn texelStop(pixel:vec2<u32>)->vec2<u32> {
  let body=max(p.dims.y-HUD,1u);
  let x=min(pixel.x,p.dims.x-1u);
  let y=min(pixel.y-HUD,body-1u);
  let first=texelFor(pixel);
  return vec2<u32>(
    min(max(p.rect.z+u32(ceil(f32(x+1u)*f32(p.view.x)/f32(p.dims.x))),first.x+1u),p.view.z),
    min(max(p.rect.w+u32(ceil(f32(y+1u)*f32(p.view.y)/f32(body))),first.y+1u),p.view.w));
}
fn digits(pos:u32, addr:u32, value:u32)->u32 {
  if (pos==0u || pos==13u) {return 0u;}
  if (pos==1u || pos==14u) {return 16u;}
  if (pos>=2u && pos<10u) {return (addr>>((9u-pos)*4u))&15u;}
  if (pos==10u || pos==12u) {return 18u;}
  if (pos==11u) {return 17u;}
  if (pos>=15u && pos<23u) {return (value>>((22u-pos)*4u))&15u;}
  return 18u;
}
fn drawHud(coord:vec2<u32>, addr:u32, value:u32)->vec4<f32> {
  let px=i32(coord.x)-7;
  let py=i32(coord.y)-5;
  if (px<0 || py<0) {return vec4<f32>(0.04,0.07,0.11,1.);}
  let col=u32(px)/12u;
  let gx=(u32(px)%12u)/3u;
  let gy=u32(py)/3u;
  if (col<23u && gx<3u && gy<5u) {
    let bit=(FONT[digits(col,addr,value)]>>(gy*3u+gx))&1u;
    if (bit!=0u) {return vec4<f32>(0.75,0.99,0.84,1.);}
  }
  return vec4<f32>(0.04,0.07,0.11,1.);
}
fn rawColor(word:u32)->vec3<f32> {
  if (p.dims.w==2u) {
    let v=bitcast<f32>(word);
    if (v!=v) {return vec3<f32>(1.,0.2,0.9);}
    let t=clamp(log2(1.+abs(v))*0.08,0.,1.);
    return vec3<f32>(t,0.65*(1.-t),0.95-t*0.7);
  }
  if (p.dims.w==1u) {
    return vec3<f32>(f32((word>>16u)&255u),f32((word>>8u)&255u),f32(word&255u))/255.;
  }
  return vec3<f32>(f32(word&255u),f32((word>>8u)&255u),f32((word>>16u)&255u))/255.;
}
fn hoverCoords()->vec2<u32> {
  return vec2<u32>(min(p.hover.x,p.dims.x-1u),clamp(p.hover.y,HUD,p.dims.y-1u));
}
`;
export const bufferAtlasWGSL=memoryAtlasWGSL+String.raw`
@group(0) @binding(1) var<storage,read> data:array<u32>;
fn hoverRaw()->vec2<u32> {
  let first=wordsFor(hoverCoords()).x;
  return vec2<u32>(first*4u,data[first]);
}
@fragment fn fragment(@builtin(position) position:vec4<f32>)->@location(0) vec4<f32> {
  let coord=vec2<u32>(position.xy);
  if(coord.y<HUD) {
    if(p.hover.z==0u){return drawHud(coord,0u,0u);}
    let selected=hoverRaw();
    return drawHud(coord,selected.x,selected.y);
  }
  let interval=wordsFor(coord);
  var color=vec3<f32>(0.);
  // Every word in the visible memory interval contributes to this pixel.
  for(var i=interval.x;i<interval.y;i=i+1u) {
    color+=rawColor(data[i]);
  }
  color/=f32(max(interval.y-interval.x,1u));
  if(p.hover.z!=0u && all(coord==hoverCoords())) {
    color=vec3<f32>(1.,1.,1.);
  }
  return vec4<f32>(color,1.);
}
`;
export const textureAtlasWGSL=memoryAtlasWGSL+String.raw`
@group(0) @binding(1) var img:texture_2d<f32>;
fn hoverRaw()->vec2<u32> {
  let xy=texelFor(hoverCoords());
  let value=textureLoad(img,vec2<i32>(xy),0);
  let bits=select(pack4x8unorm(value),bitcast<u32>(value.x),p.dims.w==2u);
  return vec2<u32>((xy.y*p.view.z+xy.x)*4u,bits);
}
@fragment fn fragment(@builtin(position) position:vec4<f32>)->@location(0) vec4<f32> {
  let coord=vec2<u32>(position.xy);
  if(coord.y<HUD) {
    if(p.hover.z==0u){return drawHud(coord,0u,0u);}
    let selected=hoverRaw();
    return drawHud(coord,selected.x,selected.y);
  }
  let first=texelFor(coord);
  let last=texelStop(coord);
  var color=vec3<f32>(0.);
  // GPU-only full-coverage reduction: no texture pixels skipped in overviews.
  for(var y=first.y;y<last.y;y=y+1u) {
    for(var x=first.x;x<last.x;x=x+1u) {
      let texel=textureLoad(img,vec2<i32>(i32(x),i32(y)),0);
      if(p.dims.w==2u) {
        let value=texel.x;
        let c=clamp(log2(1.+abs(value))*0.09,0.,1.);
        color+=vec3<f32>(c,0.75*(1.-c),0.96-c*0.55);
      } else { color+=texel.xyz; }
    }
  }
  color/=f32(max((last.x-first.x)*(last.y-first.y),1u));
  if(p.hover.z!=0u && all(coord==hoverCoords())) {
    color=vec3<f32>(1.,1.,1.);
  }
  return vec4<f32>(color,1.);
}
`;

export function createGpuMemoryLive(device,canvas){
  const context=canvas.getContext("webgpu");
  if(!context) throw Error("WebGPU canvas context unavailable");
  const format=navigator.gpu.getPreferredCanvasFormat();
  context.configure({device,format,alphaMode:"opaque"});
  const params=device.createBuffer({label:"FOX GPU atlas parameters",size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const pipelines={};
  for(const [kind,wgsl] of [["buffer",bufferAtlasWGSL],["texture",textureAtlasWGSL]]){
    const module=device.createShaderModule({label:"FOX / memory atlas / "+kind,code:wgsl});
    pipelines[kind]=device.createRenderPipeline({
      label:"FOX / memory atlas / "+kind,
      layout:"auto",
      vertex:{module,entryPoint:"vertex"},
      fragment:{module,entryPoint:"fragment",targets:[{format}]},
      primitive:{topology:"triangle-list"}
    });
  }
  let hover={x:0,y:0,active:false},cached={id:null,ref:null,bind:null,kind:null},lastError="";
  function pointer(x,y,active=true){hover={x,y,active}}
  function render(resource,opts){
    if(!resource||canvas.hidden)return;
    const kind=resource.kind;
    if(kind==="buffer" && resource.size>device.limits.maxStorageBufferBindingSize){
      lastError="This allocation exceeds the maximum single storage-buffer binding";
      return;
    }
    try {
      const pipeline=pipelines[kind];
      if(!pipeline)return;
      const ref=kind==="buffer"?resource.buffer:resource.texture;
      if(cached.id!==resource.id||cached.ref!==ref||cached.kind!==kind){
        cached={id:resource.id,ref,kind,bind:device.createBindGroup({
          label:"FOX GPU atlas / "+resource.name,
          layout:pipeline.getBindGroupLayout(0),
          entries:[
            {binding:0,resource:{buffer:params}},
            {binding:1,resource:kind==="buffer"?
              {buffer:ref,offset:0,size:resource.size}:ref.createView()}
          ]
        })};
      }
      const viewport=opts.texture||{x:0,y:0,w:1,h:1};
      const width=canvas.width,height=canvas.height;
      const mode=resource.format==="r32float" || opts.mode==="float"
        ? 2 : opts.mode==="uint" ? 1 : 0;
      const words=Math.max(1,Math.floor(resource.size/4)||1);
      const start=Math.floor(opts.begin/4);
      const span=Math.max(1,Math.ceil(opts.extent/4));
      device.queue.writeBuffer(params,0,new Uint32Array([
        width,height,words,mode,
        start,span,Math.floor(viewport.x),Math.floor(viewport.y),
        Math.max(1,Math.floor(viewport.w)),Math.max(1,Math.floor(viewport.h)),
        resource.width||1,resource.height||1,
        Math.max(0,Math.min(width-1,Math.floor(hover.x))),
        Math.max(0,Math.min(height-1,Math.floor(hover.y))),
        hover.active?1:0,opts.frame>>>0
      ]));
      const encoder=device.createCommandEncoder({label:"FOX GPU memory live draw"});
      const pass=encoder.beginRenderPass({label:"FOX / memory atlas / direct GPU",
        colorAttachments:[{view:context.getCurrentTexture().createView(),
          loadOp:"clear",storeOp:"store",clearValue:{r:.02,g:.03,b:.05,a:1}}]});
      pass.setPipeline(pipeline);pass.setBindGroup(0,cached.bind);pass.draw(3);pass.end();
      device.queue.submit([encoder.finish()]);
      lastError="";
    }catch(error){lastError=String(error?.message||error);console.warn("FOX GPU live memory atlas",error)}
  }
  return {render,pointer, get error(){return lastError},
    invalidate(){cached={id:null,ref:null,bind:null,kind:null}},
    dispose(){params.destroy();context.unconfigure()}
  };
}
