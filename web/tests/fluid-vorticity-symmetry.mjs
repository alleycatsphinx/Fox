import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const sim=readFileSync(new URL("../src/shaders/fluid-sim.wgsl",import.meta.url),"utf8");
const render=readFileSync(new URL("../src/shaders/fluid-render.wgsl",import.meta.url),"utf8");

const helper=(source,name)=>{
  const start=source.indexOf("fn "+name+"(");
  assert.notEqual(start,-1,"Missing WGSL helper: "+name);
  const begin=source.indexOf("{",start);
  let depth=0;
  for(let i=begin;i<source.length;i++){
    if(source[i]==="{")depth++;
    else if(source[i]==="}"&&--depth===0)return source.slice(start,i+1).trim();
  }
  throw Error("Unterminated "+name);
};

test("rendered curl samples the same periodic/clamped boundary as the solver",()=>{
  assert.equal(helper(render,"fluidBoundaryCoord"),helper(sim,"fluidBoundaryCoord"));
  assert.equal(helper(render,"fluidWrap1"),helper(sim,"fluidWrap1"));
  assert.match(render,/fn fluidCurlMagnitude[\s\S]*?fluidBoundaryCoord/);
  assert.match(sim,/fn fluidCurlAt[\s\S]*?fluidLatestBoundary/);
});

test("periodic curl is continuous across a wrap seam",()=>{
  const n=24,vel=Array.from({length:n},(_,i)=>Math.sin(2*Math.PI*i/n));
  const wrapped=i=>vel[((i%n)+n)%n],clamped=i=>vel[Math.max(0,Math.min(n-1,i))];
  const at0Periodic=0.5*(wrapped(1)-wrapped(-1));
  const at0Clamped=0.5*(clamped(1)-clamped(-1));
  assert.ok(Math.abs(at0Periodic-Math.sin(2*Math.PI/n))<1e-12);
  assert.ok(Math.abs(at0Clamped-at0Periodic*0.5)<1e-12,
    "Clamping while the simulation wraps underestimates seam curl");
});

test("central-difference confinement is symmetric under half-turn rotation",()=>{
  // Self-contained CPU reference for the shader's 0.5 centered derivatives
  // and normalized |curl| gradient. This cannot replace GPU acceptance.
  const n=11,c=(n-1)/2,sigma=2.4,gain=0.12;
  const vec=(x,y)=> {
    const dx=x-c,dy=y-c,e=Math.exp(-(dx*dx+dy*dy)/(2*sigma*sigma));
    return [-dy*e,dx*e];
  };
  const limit=i=>Math.max(0,Math.min(n-1,i));
  const vort=(x,y)=>{
    const [vxpy]=vec(x,limit(y+1));
    const [vxmy]=vec(x,limit(y-1));
    const [,vypx]=vec(limit(x+1),y);
    const [,vymx]=vec(limit(x-1),y);
    return 0.5*((vypx-vymx)-(vxpy-vxmy));
  };
  const force=(x,y)=>{
    const xm=Math.abs(vort(limit(x-1),y)),xp=Math.abs(vort(limit(x+1),y));
    const ym=Math.abs(vort(x,limit(y-1))),yp=Math.abs(vort(x,limit(y+1)));
    const gx=0.5*(xp-xm),gy=0.5*(yp-ym),mag=Math.hypot(gx,gy);
    if(mag<1e-8)return [0,0];
    const w=vort(x,y);
    return [gain*gy*w/mag,-gain*gx*w/mag];
  };
  for(let x=2;x<=8;x++)for(let y=2;y<=8;y++){
    const f=force(x,y),g=force(n-1-x,n-1-y);
    assert.ok(Math.hypot(f[0]+g[0],f[1]+g[1])<1e-10,
      "Asymmetric confinement at "+x+","+y);
  }
  assert.match(sim,/cross\(grad \/ gm, omega\)/);
});
