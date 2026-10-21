import assert from "node:assert/strict";
import test from "node:test";
import { zoomWindow, linearSamples, wordAt } from "../src/gpu-memory-inspector.js";

test("Memory zoom covers the complete allocation or zoomed region", () => {
  assert.deepEqual(zoomWindow(0, 1024*1024, 1024*1024, .5, 1),
    {begin:0,extent:1024*1024});
  assert.deepEqual(zoomWindow(0, 1024*1024, 1024*1024, .5, .5),
    {begin:262144,extent:524288});
  assert.deepEqual(zoomWindow(900,100,1000,1,2), {begin:800,extent:200});
  assert.deepEqual(zoomWindow(200,10,1000,0,.5), {begin:200,extent:5});
  assert.deepEqual(zoomWindow(5,5,0,.5,2), {begin:0,extent:0});
});

test("Sampling is bounded and ordered over large sparse allocations", () => {
  const offsets=linearSamples(0, 2**30, 32, 512);
  assert.equal(offsets.length,512);
  assert.equal(offsets[0],0);
  assert.equal(offsets.at(-1)%32,0);
  assert(offsets.every((n,i)=>i===0||n>=offsets[i-1]));
  const small=linearSamples(128,128,32,512);
  assert.deepEqual(small,[128,160,192,224]);
});

test("Byte inspection decodes exact LE values without modifying source", () => {
  const b=new Uint8Array([0,0,128,63,255,255,255,255]);
  assert.deepEqual(wordAt(b,0),{u32:1065353216,i32:1065353216,f32:1,hex:"3F800000"});
  assert.equal(wordAt(b,4).u32,4294967295);
  assert.equal(wordAt(b,5),null);
  assert.deepEqual([...b],[0,0,128,63,255,255,255,255]);
});
