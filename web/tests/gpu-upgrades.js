import { createMultigrid } from "../src/multigrid.js";
import { createFluidSystem } from '../src/fluid.js';
import { createDefaultState, packConfig, CONFIG_BYTES } from '../src/config.js';
const output = document.querySelector('#results');
const lines = [];
const report = text => { lines.push(text); output.textContent = lines.join('\n'); };
const assert = (ok, message) => { if (!ok) throw Error(message); };
try {
  const adapter = await navigator.gpu.requestAdapter();
  assert(adapter, 'No GPU adapter');
  const device = await adapter.requestDevice();
  const errors = [];
  device.addEventListener('uncapturederror', event => errors.push(event.error.message));
  const storage = size => device.createBuffer({size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST | GPUBufferUsage.INDIRECT});
  const uniform = size => device.createBuffer({size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  const module = async code => {
    const m = device.createShaderModule({code});
    const info = await m.getCompilationInfo();
    assert(!info.messages.some(x => x.type === 'error'), info.messages.map(x => x.message).join('\n'));
    return m;
  };
  const read = async buffer => {
    const staging = device.createBuffer({size:buffer.size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    const encoder = device.createCommandEncoder(); encoder.copyBufferToBuffer(buffer,0,staging,0,buffer.size);device.queue.submit([encoder.finish()]);
    await staging.mapAsync(GPUMapMode.READ);const data=staging.getMappedRange().slice(0);staging.unmap();staging.destroy();return data;
  };
  const source = await (await fetch('../src/shaders/splat.wgsl')).text();
  let previousError = Infinity;
  for (const n of [32, 64, 128, 256]) {
    const m = await module(source.replace('const VOXEL_DIM: u32 = 128u;', `const VOXEL_DIM: u32 = ${n}u;`));
    const uniforms = uniform(176), gaussians = storage(64), field = storage((n**3+4097)*4), optical = storage((n**3+4099)*4);
    const u = new Float32Array(44);u.set([1,1,1,0],28);u.set([-.5,-.5,-.5,0],32);u.set([.5,.5,.5,0],36);u[43]=.2;device.queue.writeBuffer(uniforms,0,u);
    const g = new Float32Array(16);g.set([.01,-.015,.02,.8]);g.set([.12,.12,.12,0],4);g[15]=1;device.queue.writeBuffer(gaussians,0,g);
    const indirect = storage(12);
    const resources = new Map([[0,uniforms],[1,gaussians],[2,field],[4,optical]]);
    const stages = {};
    for (const [name,bindings] of [['voxelClearMain',[2,4]],['voxelizeMain',[0,1,2,4]],['voxelFinalizeMain',[0,2,4]],['voxelRedistanceAB',[0,2,4]],['voxelRedistanceBA',[0,2,4]]]) {
      const pipeline = device.createComputePipeline({layout:'auto',compute:{module:m,entryPoint:name}});
      const bindGroup = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:bindings.map(binding=>({binding,resource:{buffer:resources.get(binding)}}))});stages[name]={pipeline,bindGroup};
    }
    const encoder = device.createCommandEncoder();
    const run = name => {const s=stages[name],pass=encoder.beginComputePass();pass.setPipeline(s.pipeline);pass.setBindGroup(0,s.bindGroup);if(name==='voxelizeMain')pass.dispatchWorkgroups(1);else if(name==='voxelClearMain')pass.dispatchWorkgroups(Math.min(Math.ceil(n**3/256),256),Math.ceil(n**3/(256*256)));else pass.dispatchWorkgroupsIndirect(indirect,0);pass.end();};
    run('voxelClearMain');run('voxelizeMain');encoder.copyBufferToBuffer(optical,n**3*4,indirect,0,12);run('voxelFinalizeMain');for(let i=0;i<24;i++)run(i%2?'voxelRedistanceBA':'voxelRedistanceAB');device.queue.submit([encoder.finish()]);
    const bits=new Uint32Array(await read(field)), conv=new Uint32Array(1), f=new Float32Array(conv.buffer);
    const radius=.12*Math.sqrt(2*Math.log(.8/.2));let count=0,sum=0,max=0;
    for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const exact=Math.hypot(x/(n-1)-.51,y/(n-1)-.485,z/(n-1)-.52)-radius;
      if(Math.abs(exact)>3/(n-1))continue;
      const key=bits[x+y*n+z*n*n];conv[0]=key&0x80000000?key^0x80000000:~key;const value=f[0];
      assert(Number.isFinite(value),'Nonfinite Gaussian field');const e=Math.abs(value-exact);sum+=e*e;max=Math.max(max,e);count++;
    }
    const rms=Math.sqrt(sum/count);assert(rms<1/(n-1), `Gaussian RMS too large: ${rms}`);assert(rms<previousError,'Higher resolution must improve reconstruction');previousError=rms;
    report(`PASS Gaussian ${n}³: RMS ${rms.toFixed(6)}, max ${max.toFixed(6)}, ${count} narrow-band probes`);
    for(const b of resources.values())b.destroy();indirect.destroy();
  }
  {
    const n=32, a=storage(n**3*4), b=storage(n**3*4), rhs=storage(n**3*4);
    const forcing=new Float32Array(n**3);
    for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++)forcing[x+n*(y+n*z)]=Math.cos(2*Math.PI*(x+.5)/n)+.5*Math.cos(2*Math.PI*(y+.5)/n);
    device.queue.writeBuffer(rhs,0,forcing);
    const mg=createMultigrid(device,n,a,b,rhs);mg.configure(true);
    const encoder=device.createCommandEncoder();mg.encode(encoder,2);device.queue.submit([encoder.finish()]);
    const pressure=new Float32Array(await read(a));let sum=0,initial=0;
    const at=(x,y,z)=>pressure[((x+n)%n)+n*(((y+n)%n)+n*((z+n)%n))];
    for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const i=x+n*(y+n*z), lap=at(x+1,y,z)+at(x-1,y,z)+at(x,y+1,z)+at(x,y-1,z)+at(x,y,z+1)+at(x,y,z-1)-6*at(x,y,z);
      sum+=(forcing[i]-lap)**2;initial+=forcing[i]**2;
    }
    assert(errors.length===0,errors.join('\n'));const ratio=Math.sqrt(sum/initial);assert(ratio<.4,'Multigrid did not converge: '+ratio);
    report(`PASS multigrid: two V-cycles reduce relative Poisson residual to ${ratio.toFixed(5)}`);
    mg.destroy();a.destroy();b.destroy();rhs.destroy();
  }
  const fieldSource=await(await fetch('../src/shaders/field.wgsl')).text();
  {
    const m=await module(fieldSource), count=1024;
    const config=uniform(160), states=storage(count*32), heads=storage(262144*4), indices=storage(count*4), offsets=storage((262144+1024)*4);
    const raw=new ArrayBuffer(160);new Uint32Array(raw)[0]=count;const floats=new Float32Array(raw);floats.set([-.5,-.5,-.5,0],12);floats.set([.5,.5,.5,0],16);device.queue.writeBuffer(config,0,raw);
    const positions=new Float32Array(count*8);for(let i=0;i<count;i++){positions[i*8]=i<512?0:(i%16)/16-.5;positions[i*8+1]=i<512?0:Math.floor(i/16)%16/16-.5;positions[i*8+2]=0;}
    device.queue.writeBuffer(states,0,positions);
    const buffers=new Map([[35,config],[36,states],[37,heads],[38,indices],[58,offsets]]), encoder=device.createCommandEncoder();
    for(const [name,bindings,groups] of [['particleBuildCellsMain',[35,36,37],4],['particleScanCells',[37,58],1024],['particleScanGroups',[58],1],['particleCombineCells',[37,58],1024],['particleScatterCells',[35,36,37,38],4]]){
      const pipeline=device.createComputePipeline({layout:'auto',compute:{module:m,entryPoint:name}}),bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:bindings.map(binding=>({binding,resource:{buffer:buffers.get(binding)}}))});
      const pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,bind);pass.dispatchWorkgroups(groups);pass.end();
    }
    device.queue.submit([encoder.finish()]);const start=new Uint32Array(await read(offsets)),end=new Uint32Array(await read(heads)),ids=new Uint32Array(await read(indices)),seen=new Set();
    for(let cell=0;cell<262144;cell++)for(let slot=start[cell];slot<end[cell];slot++){
      const id=ids[slot];assert(id<count&&!seen.has(id),'Particle index lost or duplicated');seen.add(id);
      const x=Math.min(63,Math.max(0,Math.floor((positions[id*8]+.5)*64))),y=Math.min(63,Math.max(0,Math.floor((positions[id*8+1]+.5)*64)));
      assert(cell===x+64*(y+64*32),'Particle assigned to wrong cell');
    }
    assert(seen.size===count,'Not all particles scattered');report('PASS compact particle ranges: 1024 IDs conserved, including a dense 512-particle cell');for(const b of buffers.values())b.destroy();
  }
  {
    const m=await module(fieldSource), count=128**3, maskPage=8+8*16+8*256;
    const config=uniform(CONFIG_BYTES), vc=uniform(64), pages=storage(4096*4), counter=storage(16), bricks=storage(512*4), source=storage((count+4097)*4);
    const state=createDefaultState();state.sourceControl=[0,0,0,0];const packed=new ArrayBuffer(CONFIG_BYTES);packConfig(state,packed);device.queue.writeBuffer(config,0,packed);
    const v=new ArrayBuffer(64);new Float32Array(v).set([-.5,-.5,-.5,1/16]);new Uint32Array(v).set([16,8,1,0],4);device.queue.writeBuffer(vc,0,v);
    const data=new Uint32Array(count+4097),float=new Float32Array([1e6]),bits=new Uint32Array(float.buffer)[0]^0x80000000;data.fill(bits,0,count);data[count]=1;data[count+1+maskPage]=1;device.queue.writeBuffer(source,0,data);
    const pipeline=device.createComputePipeline({layout:'auto',compute:{module:m,entryPoint:'voxelizeMain'}});
    const buffers=[[0,config],[6,vc],[7,pages],[8,counter],[9,bricks],[33,source]],bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:buffers.map(([binding,buffer])=>({binding,resource:{buffer}}))});
    const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,bind);pass.dispatchWorkgroups(16,16,16);pass.end();device.queue.submit([encoder.finish()]);
    const result=new Uint32Array(await read(pages));assert(result[maskPage]===1&&result.filter(x=>x!==0).length===1,'Off-center Gaussian page incorrectly rejected');
    report('PASS sparse classification: supported page retained with an unsupported center; other 4095 pages rejected');for(const [,b] of buffers)b.destroy();
  }
  const simSource=await(await fetch('../src/shaders/fluid-sim.wgsl')).text();
  const sim=await module(fieldSource+'\n'+simSource);
  const render=await module(await(await fetch('../src/shaders/fluid-render.wgsl')).text());
  const config=uniform(CONFIG_BYTES), camera=uniform(16), voxelConfig=uniform(64);
  const state=createDefaultState(),packed=new ArrayBuffer(CONFIG_BYTES);packConfig(state,packed);device.queue.writeBuffer(config,0,packed);device.queue.writeBuffer(camera,0,new Float32Array([0,0,-1,0]));
  const vc=new ArrayBuffer(64);new Float32Array(vc).set([-.5,-.5,-.5,1/16]);new Uint32Array(vc).set([16,8,4096,0],4);device.queue.writeBuffer(voxelConfig,0,vc);
  const resources={voxelConfigBuffer:voxelConfig,pageTableBuffer:storage(4096*4),brickDistanceBuffer:storage(512*4),refinedDistanceBuffer:storage(512*4),refinedNodeBuffer:storage(16),grandchildDistanceBuffer:storage(512*4)};
  const fluid=createFluidSystem(device,sim,render,config,camera,resources,'rgba8unorm',16);
  for(let frame=0;frame<8;frame++){
    fluid.updateFrame({simulate:true,multigrid:true,dt:1/60,acousticSubsteps:2,implicitCollision:true,voxelCollision:true});
    const encoder=device.createCommandEncoder();fluid.encodeSimulation(encoder);device.queue.submit([encoder.finish()]);await device.queue.onSubmittedWorkDone();await fluid.pollStats();
  }
  assert(errors.length===0,errors.join('\n'));
  const data=new Float32Array(await read(fluid.particleResources.fluidA));assert(data.every(Number.isFinite),'Nonfinite fluid state');assert(data.some(v=>Math.abs(v)>1e-8),'Fluid seed produced no state');
  report(`PASS Fluid: eight steps, finite velocities/dye, adaptive obstacle pipelines, no validation errors`);
  fluid.destroy();
  const runSchedule=async steps=>{
    const system=createFluidSystem(device,sim,render,config,camera,resources,'rgba8unorm',16);
    for(const dt of [0,...steps]){
      system.updateFrame({simulate:true,dt,acousticSubsteps:1});const encoder=device.createCommandEncoder();system.encodeSimulation(encoder);device.queue.submit([encoder.finish()]);await device.queue.onSubmittedWorkDone();await system.pollStats();
    }
    const result=new Float32Array(await read(system.finalFluidA?system.particleResources.fluidA:system.particleResources.fluidB));system.destroy();return result;
  };
  const one=await runSchedule(Array(8).fill(1/60)),two=await runSchedule(Array(4).fill(1/30));let delta=0;
  for(let i=0;i<one.length;i++)delta=Math.max(delta,Math.abs(one[i]-two[i]));
  assert(delta<1e-6,'Fixed-step frame grouping differs: '+delta);report('PASS fixed timestep: 60 Hz and 30 Hz frame grouping match (max difference '+delta+')');
  assert(errors.length===0,errors.join('\n'));
  for(const b of Object.values(resources))b.destroy();config.destroy();camera.destroy();device.destroy();
  report('PASS all GPU upgrade regressions');
} catch(error) { report('FAIL '+error.stack); }
