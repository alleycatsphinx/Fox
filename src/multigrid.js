// Geometric V-cycle for the same cell-centered Poisson equation as the reference
// solver. Even smoothing counts preserve A as the published pressure buffer.
export function createMultigrid(device, dimension, pressureA, pressureB, rhs) {
  const code = `
struct Params { n: u32, fineN: u32, wrap: u32, pad: u32 }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> a: array<f32>;
@group(0) @binding(2) var<storage, read_write> b: array<f32>;
@group(0) @binding(3) var<storage, read_write> rhs: array<f32>;
@group(0) @binding(4) var<storage, read> fine: array<f32>;
@group(0) @binding(5) var<storage, read> fineRhs: array<f32>;
fn coord(p: vec3<i32>, n: u32) -> vec3<u32> {
  let size = i32(n);
  if (params.wrap != 0u) { return vec3<u32>((p % vec3<i32>(size) + vec3<i32>(size)) % vec3<i32>(size)); }
  return vec3<u32>(clamp(p, vec3<i32>(0), vec3<i32>(size - 1)));
}
fn index(p: vec3<u32>, n: u32) -> u32 { return p.x + n * (p.y + n * p.z); }
fn value(p: vec3<i32>, fromA: bool) -> f32 {
  let i = index(coord(p, params.n), params.n);
  if (fromA) { return a[i]; } return b[i];
}
fn neighbors(p: vec3<i32>, fromA: bool) -> f32 {
  return value(p+vec3<i32>(1,0,0),fromA)+value(p-vec3<i32>(1,0,0),fromA)+value(p+vec3<i32>(0,1,0),fromA)+value(p-vec3<i32>(0,1,0),fromA)+value(p+vec3<i32>(0,0,1),fromA)+value(p-vec3<i32>(0,0,1),fromA);
}
fn relaxPressure(p: vec3<u32>, fromA: bool) {
  if (any(p >= vec3<u32>(params.n))) { return; }
  let i=index(p,params.n);
  let result=mix(value(vec3<i32>(p),fromA),(neighbors(vec3<i32>(p),fromA)-rhs[i])/6.0,2.0/3.0);
  if (fromA) { b[i]=result; } else { a[i]=result; }
}
@compute @workgroup_size(4,4,4) fn smoothAB(@builtin(global_invocation_id) p: vec3<u32>) { relaxPressure(p,true); }
@compute @workgroup_size(4,4,4) fn smoothBA(@builtin(global_invocation_id) p: vec3<u32>) { relaxPressure(p,false); }
fn fineValue(p: vec3<i32>) -> f32 { return fine[index(coord(p,params.fineN),params.fineN)]; }
@compute @workgroup_size(4,4,4)
fn restrictResidual(@builtin(global_invocation_id) p: vec3<u32>) {
  if (any(p >= vec3<u32>(params.n))) { return; }
  var residual=0.0;
  for(var z=0;z<2;z++){for(var y=0;y<2;y++){for(var x=0;x<2;x++){
    let q=vec3<i32>(p*2u)+vec3<i32>(x,y,z);
    let lap=fineValue(q+vec3<i32>(1,0,0))+fineValue(q-vec3<i32>(1,0,0))+fineValue(q+vec3<i32>(0,1,0))+fineValue(q-vec3<i32>(0,1,0))+fineValue(q+vec3<i32>(0,0,1))+fineValue(q-vec3<i32>(0,0,1))-6.0*fineValue(q);
    residual += fineRhs[index(coord(q,params.fineN),params.fineN)]-lap;
  }}}
  let i=index(p,params.n);rhs[i]=residual*0.5;a[i]=0.0;b[i]=0.0;
}
@compute @workgroup_size(4,4,4)
fn prolong(@builtin(global_invocation_id) p: vec3<u32>) {
  if (any(p >= vec3<u32>(params.n))) { return; }
  // Here fine is the coarser correction and fineN is its dimension.
  let q=(vec3<f32>(p)+0.5)*0.5-0.5;
  let base=vec3<i32>(floor(q));let f=fract(q);var correction=0.0;
  for(var z=0;z<2;z++){for(var y=0;y<2;y++){for(var x=0;x<2;x++){
    let w=select(1.0-f.x,f.x,x==1)*select(1.0-f.y,f.y,y==1)*select(1.0-f.z,f.z,z==1);
    correction+=w*fineValue(base+vec3<i32>(x,y,z));
  }}}
  a[index(p,params.n)]+=correction;
}
`;
  const module = device.createShaderModule({label:'Fluid / Multigrid',code});
  const pipelines = Object.fromEntries(['smoothAB','smoothBA','restrictResidual','prolong'].map(entryPoint => [entryPoint,device.createComputePipeline({label:'Multigrid / '+entryPoint,layout:'auto',compute:{module,entryPoint}})]));
  const owned = [];
  const buffer = (size, usage) => { const b=device.createBuffer({size,usage});owned.push(b);return b; };
  const levels=[{n:dimension,a:pressureA,b:pressureB,rhs}];
  // Only exact 2:1 transitions; odd bottom levels are solved by smoothing.
  while(levels.at(-1).n > 4 && levels.at(-1).n % 2 === 0){const n=levels.at(-1).n/2;levels.push({n,a:buffer(n**3*4,GPUBufferUsage.STORAGE),b:buffer(n**3*4,GPUBufferUsage.STORAGE),rhs:buffer(n**3*4,GPUBufferUsage.STORAGE)});}
  for(let i=0;i<levels.length;i++){
    const level=levels[i];level.params=[];level.groups={};
    for(const name of ['smoothAB','smoothBA','restrictResidual','prolong']){
      if(name==='restrictResidual' && i===0 || name==='prolong' && i===levels.length-1)continue;
      const other=name==='restrictResidual'?levels[i-1]:levels[i+1];
      const params=buffer(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);level.params.push({buffer:params,otherN:other?.n??level.n});
      const bindings=[[0,params]];
      if(name.startsWith('smooth'))bindings.push([1,level.a],[2,level.b],[3,level.rhs]);
      else if(name==='restrictResidual')bindings.push([1,level.a],[2,level.b],[3,level.rhs],[4,other.a],[5,other.rhs]);
      else bindings.push([1,level.a],[4,other.a]);
      level.groups[name]=device.createBindGroup({layout:pipelines[name].getBindGroupLayout(0),entries:bindings.map(([binding,buffer])=>({binding,resource:{buffer}}))});
    }
  }
  let wrapValue;
  function configure(wrap){if(wrap===wrapValue)return;wrapValue=wrap;for(const level of levels)for(const p of level.params)device.queue.writeBuffer(p.buffer,0,new Uint32Array([level.n,p.otherN,wrap?1:0,0]));}
  function encode(encoder,cycles=2){
    function run(level,name){const pass=encoder.beginComputePass({label:`fluid multigrid ${name} ${level.n}³`});pass.setPipeline(pipelines[name]);pass.setBindGroup(0,level.groups[name]);const g=Math.ceil(level.n/4);pass.dispatchWorkgroups(g,g,g);pass.end();}
    function smooth(level,count){for(let i=0;i<count;i++)run(level,i%2?'smoothBA':'smoothAB');}
    function cycle(i){const level=levels[i];if(i===levels.length-1){smooth(level,24);return;}smooth(level,2);run(levels[i+1],'restrictResidual');cycle(i+1);run(level,'prolong');smooth(level,2);}
    for(let i=0;i<cycles;i++)cycle(0);
  }
  return {configure,encode,destroy(){for(const b of owned)b.destroy();}};
}
