import { POCKET_QUALITY, clampPocketQuality, fullFoxUrl } from "./pocket-profile.js?v=20261022-pocket1";

const canvas = document.querySelector("#view");
const status = document.querySelector("#pocket-status");
const qualitySelect = document.querySelector("#pocket-quality");
const resetButton = document.querySelector("#pocket-reset");
const pauseButton = document.querySelector("#pocket-pause");
document.querySelector("#pocket-full").href = fullFoxUrl(location.href);

let quality = clampPocketQuality(qualitySelect.value);
let yaw = 0.25, pitch = 0.12, elapsed = 0, pulseAt = -10;
let pulseX = 0, pulseY = 0, paused = false, hidden = document.hidden;
let drag = null, frameIndex = 0, particleCount = 1024;
let adaptiveScale = 1, slowFrames = 0, lastFrame = 0, lastDraw = 0;
let logicalWidth = 1, logicalHeight = 1, frameCallback = null, fallbackMode = false, gpuCanvasClaimed = false;
const startTime = performance.now();
function showStatus(message) { status.textContent = message; }
function finishStartup() {
  window.__foxReady = true;
  requestAnimationFrame(() => window.__foxStartup?.complete());
}
function resize() {
  const rect = canvas.getBoundingClientRect();
  logicalWidth = Math.max(1, rect.width);
  logicalHeight = Math.max(1, rect.height);
  const ratio = Math.min(devicePixelRatio || 1, 1.5);
  const scale = POCKET_QUALITY[quality].renderScale * adaptiveScale;
  const w = Math.max(1, Math.round(logicalWidth * ratio * scale));
  const h = Math.max(1, Math.round(logicalHeight * ratio * scale));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}
qualitySelect.addEventListener("change", () => {
  quality = clampPocketQuality(qualitySelect.value);
  adaptiveScale = 1; slowFrames = 0;
  particleCount = POCKET_QUALITY[quality].particles;
  showStatus(particleCount.toLocaleString() + " particles · " + quality);
  resize();
});
resetButton.addEventListener("click", () => {
  yaw = 0.25; pitch = 0.12; elapsed = 0; pulseAt = -10;
  showStatus("View reset");
});
pauseButton.addEventListener("click", () => {
  paused = !paused;
  pauseButton.textContent = paused ? "Play" : "Pause";
  pauseButton.setAttribute("aria-pressed", String(paused));
  if (!paused) { lastFrame = 0; requestAnimationFrame(loop); }
});
document.addEventListener("visibilitychange", () => {
  hidden = document.hidden;
  if (!hidden && !paused) { lastFrame = 0; requestAnimationFrame(loop); }
});
canvas.addEventListener("pointerdown", event => {
  if (event.button !== 0 && event.pointerType === "mouse") return;
  drag = {x:event.clientX, y:event.clientY, originX:event.clientX, originY:event.clientY, moved:false};
  canvas.setPointerCapture?.(event.pointerId);
});
canvas.addEventListener("pointermove", event => {
  if (!drag) return;
  const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
  if (Math.abs(event.clientX-drag.originX)+Math.abs(event.clientY-drag.originY)>12) drag.moved = true;
  yaw += dx * .006;
  pitch = Math.min(Math.max(pitch + dy*.005, -1.3),1.3);
  drag.x = event.clientX; drag.y = event.clientY;
});
function endPointer(event) {
  if (!drag) return;
  if (!drag.moved && event.type === "pointerup") {
    const box = canvas.getBoundingClientRect();
    pulseX = (event.clientX-box.left)/Math.max(box.width,1)*2-1;
    pulseY = 1-(event.clientY-box.top)/Math.max(box.height,1)*2;
    pulseAt = elapsed;
    showStatus("A ripple through FOX");
  }
  drag = null;
}
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);
window.addEventListener("resize", resize);
window.visualViewport?.addEventListener("resize", resize);

function loop(now) {
  if (paused || hidden) return;
  requestAnimationFrame(loop);
  if (now - lastDraw < 1000 / POCKET_QUALITY[quality].fps - 2) return;
  const dt = Math.min(Math.max(lastFrame ? (now-lastFrame)/1000 : 1/30, 0), .08);
  lastDraw = now; lastFrame = now;
  elapsed += dt;
  // Grow the introduction only once we've observed smooth, responsive frames.
  if (frameIndex === 0 && !fallbackMode) showStatus("Drag to orbit · tap to stir");
  if (!fallbackMode && frameIndex === 60 && dt < .043) {
    particleCount = POCKET_QUALITY[quality].particles;
    showStatus(particleCount.toLocaleString() + " particles · " + quality);
  }
  // Screen pixels, not simulator memory, are the adaptive performance knob.
  if (dt > .047) slowFrames++;
  else slowFrames = Math.max(0, slowFrames-2);
  if (!fallbackMode && slowFrames >= 25) {
    adaptiveScale = Math.max(.65, adaptiveScale * .85);
    particleCount = Math.max(512, Math.floor(particleCount * .75 / 64) * 64);
    slowFrames = 0;
    resize();
    showStatus("Reduced detail for smoother motion");
  }
  frameIndex++;
  try { frameCallback?.(); } catch (error) {
    paused = true; showStatus("Renderer stopped · " + String(error?.message ?? error));
    console.error("FOX Pocket render failure", error);
  }
}
function start(frame) {
  frameCallback = frame;
  resize();
  frame();
  finishStartup();
  requestAnimationFrame(loop);
}

function startCanvasFallback(reason) {
  fallbackMode = true;
  const context = canvas.getContext("2d", {alpha:false});
  if (!context) throw new Error("Neither WebGPU nor 2D Canvas is available");
  qualitySelect.value = "eco";
  qualitySelect.disabled = true;
  quality = "eco"; particleCount = 256;
  showStatus(reason + " · 2D fallback");
  start(() => {
    const w=canvas.width,h=canvas.height;
    const s=Math.min(w,h),cx=w*.5,cy=h*.49,r=s*.36;
    const g=context.createRadialGradient(cx,cy,2,cx,cy,r*1.8);
    g.addColorStop(0,"#153b42");g.addColorStop(.55,"#0a2029");g.addColorStop(1,"#030911");
    context.fillStyle=g;context.fillRect(0,0,w,h);
    const sphere=context.createRadialGradient(cx-r*.35,cy-r*.43,0,cx,cy,r);
    sphere.addColorStop(0,"#246c70");sphere.addColorStop(.8,"#124147");
    sphere.addColorStop(1,"#16363e");
    context.beginPath();context.arc(cx,cy,r,0,Math.PI*2);
    context.fillStyle=sphere;context.fill();
    for (let i=0;i<256;i++) {
      const t=(i+.5)/256, y=1-2*t, a=i*2.39996323+elapsed*.16;
      const rad=Math.sqrt(Math.max(0,1-y*y));
      const x=Math.cos(a)*rad,z=Math.sin(a)*rad;
      const wx=Math.cos(yaw)*x+Math.sin(yaw)*z;
      const wz=-Math.sin(yaw)*x+Math.cos(yaw)*z;
      const wy=Math.cos(pitch)*y-Math.sin(pitch)*wz;
      const depth=Math.sin(pitch)*y+Math.cos(pitch)*wz;
      if(depth < -.3)continue;
      const px=cx+wx*r*.98,py=cy+wy*r*.98;
      context.beginPath();context.arc(px,py,Math.max(1,s*.0022),0,Math.PI*2);
      context.fillStyle=i%6===0?"#f4c875":"#7bdcd2";context.fill();
    }
    if (elapsed-pulseAt <1.2) {
      const radius=(elapsed-pulseAt)*r;
      context.strokeStyle="rgba(131,242,217,.6)";context.lineWidth=2;
      context.beginPath();context.arc(cx+pulseX*r,cy-pulseY*r,radius,0,Math.PI*2);context.stroke();
    }
  });
}

async function startWebGPU() {
  if (!navigator.gpu) return startCanvasFallback("WebGPU unavailable");
  window.__foxStartup?.update("Requesting compact GPU device…",18);
  const adapter = await navigator.gpu.requestAdapter({powerPreference:"low-power"}) ??
    await navigator.gpu.requestAdapter();
  if (!adapter) return startCanvasFallback("No WebGPU adapter");
  // No optional features, enlarged buffers, voxel pipelines, or capture textures.
  const device = await adapter.requestDevice();
  const format = navigator.gpu.getPreferredCanvasFormat();
  window.__foxStartup?.update("Compiling lightweight FOX Pocket shaders…",40);
  const response = await fetch("./src/shaders/pocket.wgsl?v=20261022-pocket1");
  if (!response.ok) throw new Error("Pocket shader HTTP " + response.status);
  const source = await response.text();
  const module = device.createShaderModule({label:"FOX Pocket",code:source});
  if (module.getCompilationInfo) {
    const info = await module.getCompilationInfo();
    const errors = info.messages.filter(x=>x.type==="error");
    if (errors.length) throw new Error(errors.map(x=>x.lineNum+":"+x.message).join("; "));
  }
  window.__foxStartup?.update("Preparing particles…",75);
  const uniform = device.createBuffer({label:"FOX Pocket state",size:64,
    usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const background = device.createRenderPipeline({
    label:"FOX Pocket analytic sphere",layout:"auto",
    vertex:{module,entryPoint:"backgroundVertex"},
    fragment:{module,entryPoint:"backgroundFragment",targets:[{format}]},
    primitive:{topology:"triangle-list"}
  });
  const particles = device.createRenderPipeline({
    label:"FOX Pocket surface particles",layout:"auto",
    vertex:{module,entryPoint:"particleVertex"},
    fragment:{module,entryPoint:"particleFragment",targets:[{
      format,
      blend:{
        color:{srcFactor:"src-alpha",dstFactor:"one",operation:"add"},
        alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha",operation:"add"}
      }
    }]},
    primitive:{topology:"triangle-list"}
  });
  const group = pipeline => device.createBindGroup({
    layout:pipeline.getBindGroupLayout(0),
    entries:[{binding:0,resource:{buffer:uniform}}]
  });
  const backgroundGroup=group(background),particleGroup=group(particles);
  // Acquire the WebGPU canvas only after successful shader/pipeline validation.
  // Unsupported shader features can still fall back to Canvas2D.
  gpuCanvasClaimed = true;
  const context = canvas.getContext("webgpu");
  if (!context) throw new Error("WebGPU canvas context unavailable");
  context.configure({device,format,alphaMode:"opaque"});
  const state=new Float32Array(16);
  device.lost.then(info => {
    paused=true;
    showStatus("WebGPU device lost · " + (info.message || info.reason) + " · try Full FOX");
  });
  window.__foxStartup?.update("Rendering first Pocket frame…",95);
  start(() => {
    state.set([yaw,pitch,elapsed,0],0);
    state.set([canvas.width,canvas.height,0,0],4);
    state.set([pulseX,pulseY,elapsed-pulseAt,0],8);
    state.set([particleCount,2.6,.74,0],12);
    device.queue.writeBuffer(uniform,0,state);
    const encoder=device.createCommandEncoder();
    const pass=encoder.beginRenderPass({colorAttachments:[{
      view:context.getCurrentTexture().createView(),
      loadOp:"clear",storeOp:"store",clearValue:{r:.005,g:.015,b:.025,a:1}
    }]});
    pass.setPipeline(background);pass.setBindGroup(0,backgroundGroup);pass.draw(3);
    pass.setPipeline(particles);pass.setBindGroup(0,particleGroup);
    pass.draw(particleCount*6);pass.end();
    device.queue.submit([encoder.finish()]);
  });
}
try {
  await startWebGPU();
} catch (error) {
  console.warn("FOX Pocket WebGPU failed", error);
  if (gpuCanvasClaimed) throw error;
  startCanvasFallback("Simplified renderer");
}
