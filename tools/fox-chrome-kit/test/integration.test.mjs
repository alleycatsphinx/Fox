import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Minimal fake CDP implementation validates full sidecar HTTP -> WS -> CDP ->
// HTTP behavior without assuming this CI environment can start a GPU compositor.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==','base64');
const packets = [];
function wsPacket(text) {
  const body = Buffer.from(text);
  if (body.length < 126) return Buffer.concat([Buffer.from([0x81,body.length]),body]);
  const head = Buffer.alloc(4);head[0]=0x81;head[1]=126;head.writeUInt16BE(body.length,2);
  return Buffer.concat([head,body]);
}
function parseClientPacket(b) {
  if (b.length < 6) return null;
  const marker = b[1] & 0x7f;
  const masked = !!(b[1] & 0x80);
  let off = 2;
  let n = marker;
  if (marker === 126) {if (b.length < 4) return null;n = b.readUInt16BE(2);off=4}
  if (marker === 127) {if (b.length < 10) return null;n = Number(b.readBigUInt64BE(2));off=10}
  if (b.length < off+(masked?4:0)+n) return null;
  const mask = masked ? b.subarray(off,off+4) : null;
  if(masked)off+=4;
  const out = Buffer.from(b.subarray(off,off+n));
  if(masked)for (let i=0;i<n;i++) out[i] ^= mask[i%4];
  const opcode = b[0] & 0x0f;
  return {message: opcode === 1 ? JSON.parse(out.toString()) : null,taken:off+n};
}

await test('authenticated sidecar can capture PNG and dispatch Chrome CDP input', {timeout:20000}, async () => {
  let cdpPort = 0;
  const fake = createServer((req,res) => {
    if (req.url==='/json/list') {
      res.writeHead(200,{'Content-Type':'application/json'});
      res.end(JSON.stringify([{id:'FOX1',type:'page',url:'http://127.0.0.1:1337/',title:'Fox mock',webSocketDebuggerUrl:`ws://127.0.0.1:${cdpPort}/devtools/page/FOX1`}]));
    } else {res.writeHead(404);res.end()}
  });
  const sockets = new Set();
  fake.on('upgrade',(req,socket) => {
    sockets.add(socket);
    socket.on('close',()=>sockets.delete(socket));
    const key = req.headers['sec-websocket-key'];
    const accept = createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
    let pending = Buffer.alloc(0);
    socket.on('data', b => {
      pending=Buffer.concat([pending,b]);
      while(true) {
        const frame=parseClientPacket(pending);
        if(!frame) break;
        pending=pending.subarray(frame.taken);
        if (!frame.message) continue;
        const {id,method,params}=frame.message;
        packets.push({method,params});
        const result = method==='Page.captureScreenshot' ? {data:png.toString('base64')}
          : method==='Runtime.evaluate' ? {result:{value:{title:'Mock FOX',canvases:[{id:'sim',width:640,height:360}]}}}
          : method==='Performance.getMetrics'?{metrics:[]} : {};
        socket.write(wsPacket(JSON.stringify({id,result})));
      }
    });
    socket.on('error',()=>{});
  });
  await new Promise(resolve=>fake.listen(0,'127.0.0.1',resolve));
  cdpPort = fake.address().port;
  const probe = createServer();
  await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const apiPort = probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const temp=mkdtempSync(join(tmpdir(),'fox-test-'));
  const tokenFile=join(temp,'token');
  const child=spawn(process.execPath,['server.mjs'],{
    cwd:new URL('..',import.meta.url).pathname,
    env:{...process.env,FOX_CHROME_TOKEN_FILE:tokenFile},
    stdio:['ignore','pipe','pipe'],
  });
  let errors='';child.stderr.on('data',b=>errors+=b.toString());
  const request=async (path,{token=null,method='GET',body}={}) => fetch('http://127.0.0.1:9231'+path,{
    method,headers:{...(token?{'X-Fox-Token':token}:{}),...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(6000),
  });
  try {
    let ok=false;
    for(let i=0;i<60;i++) {
      await new Promise(r=>setTimeout(r,40));
      try {const r=await request('/health');if(r.ok){ok=true;break}}catch{}
    }
    assert.equal(ok,true,'sidecar start timed out: '+errors);
    const token=readFileSync(tokenFile,'utf8').trim();
    assert.equal((await request('/tabs')).status,401);
    assert.equal((await request('/tabs',{token})).status,200);
    const s=await request('/screenshot',{token});
    assert.equal(s.status,200);
    assert.equal(s.headers.get('content-type'),'image/png');
    assert.deepEqual(Buffer.from(await s.arrayBuffer()),png);
    const snapshot=await (await request('/snapshot',{token})).json();
    assert.equal(snapshot.snapshot.title,'Mock FOX');
    assert.equal((await request('/click',{token,method:'POST',body:{x:210,y:80}})).status,200);
    assert.equal((await request('/key',{token,method:'POST',body:{key:'ArrowUp'}})).status,200);
    assert.equal((await request('/navigate',{token,method:'POST',body:{url:'https://gmail.com'}})).status,400);
    assert.equal((await request('/evaluate',{token,method:'POST',body:{expression:'document.cookie'}})).status,403);
    assert.ok(packets.some(p=>p.method==='Page.captureScreenshot'));
    assert.ok(packets.filter(p=>p.method==='Input.dispatchMouseEvent').length===3);
    assert.ok(packets.some(p=>p.method==='Input.dispatchKeyEvent' && p.params.windowsVirtualKeyCode===38));
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve(); child.once('exit',resolve);setTimeout(resolve,800)});
    for (const socket of sockets) socket.destroy();
    fake.close();
    rmSync(temp,{recursive:true,force:true});
  }
});
