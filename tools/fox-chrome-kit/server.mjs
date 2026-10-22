import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ChromeTransport } from './cdp.mjs';
import { allowedFoxUrl, checkKey, checkMouse, summarizeTarget } from './common.mjs';

const BIND = '127.0.0.1';
const PORT = Number(process.env.FOX_CHROME_API_PORT || 9231);
const TOKEN_FILE = process.env.FOX_CHROME_TOKEN_FILE || join(dirname(fileURLToPath(import.meta.url)), '.local', 'token');
const ENABLE_EVAL = process.env.FOX_CHROME_ALLOW_EVAL === '1';
if (!Number.isInteger(PORT) || PORT < 1025 || PORT > 65535) throw new Error('Bad API port');
mkdirSync(dirname(TOKEN_FILE), {recursive:true, mode:0o700});
let token;
try {token = readFileSync(TOKEN_FILE, 'utf8').trim()} catch {
  token = randomBytes(32).toString('hex');
  writeFileSync(TOKEN_FILE, token + '\n', {mode:0o600, flag:'wx'});
}
chmodSync(TOKEN_FILE, 0o600);
if (!/^[a-f0-9]{64}$/.test(token)) throw new Error(`Malformed token file ${TOKEN_FILE}`);
const transport = new ChromeTransport();
const reader = body => new Promise((resolve, reject) => {
  let size = 0;
  const chunks = [];
  body.on('data', b => {size += b.length; if(size > 1024 * 64) {reject(new Error('Payload too large'));body.destroy()} else chunks.push(b)});
  body.on('end', () => {try {resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))} catch {reject(new Error('Invalid JSON'))}});
  body.on('error', reject);
});
const json = (res, code, obj) => {
  const payload = JSON.stringify(obj);
  res.writeHead(code, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'});
  res.end(payload);
};
const authenticate = request => {
  const received = request.headers['x-fox-token'];
  if (typeof received !== 'string' || received.length !== token.length) return false;
  return timingSafeEqual(Buffer.from(received), Buffer.from(token));
};
const web = createServer(async (req, res) => {
  try {
    const u = new URL(req.url, `http://${BIND}:${PORT}`);
    if (req.method === 'GET' && u.pathname === '/health') return json(res, 200, {
      status:'running', service:'Fox Chrome bridge', version:'0.1.0',
      allowEval:ENABLE_EVAL, cdp: 'localhost only', tokenRequired:true,
    });
    if (!authenticate(req)) return json(res, 401, {error:'Missing or invalid X-Fox-Token'});
    if (req.method === 'GET' && u.pathname === '/tabs') {
      const tabs = (await transport.tabs()).filter(x => x.type === 'page' && allowedFoxUrl(x.url));
      return json(res, 200, {tabs:tabs.map(summarizeTarget)});
    }
    const target = await transport.ensureTarget(allowedFoxUrl);
    if (req.method === 'GET' && u.pathname === '/status') {
      return json(res, 200, {connected:true, target:summarizeTarget(target),
        queuedEvents:transport.events.length, allowEval:ENABLE_EVAL});
    }
    if (req.method === 'GET' && u.pathname === '/screenshot') {
      const png = await transport.screenshot();
      res.writeHead(200, {'Content-Type':'image/png','Content-Length':png.length,'Cache-Control':'no-store'});
      return res.end(png);
    }
    if (req.method === 'GET' && u.pathname === '/events') {
      const limit = Math.min(Math.max(Number(u.searchParams.get('limit') || 50) || 50, 1), 300);
      const list = transport.events.slice(-limit);
      return json(res, 200, {events:list});
    }
    if (req.method === 'GET' && u.pathname === '/metrics') {
      return json(res, 200, await transport.call('Performance.getMetrics'));
    }
    if (req.method === 'GET' && u.pathname === '/snapshot') {
      const expression = `(() => ({url:location.href,title:document.title,visible:document.visibilityState,\n        canvases:Array.from(document.querySelectorAll('canvas')).slice(0,20).map(e=>({width:e.width,height:e.height,id:e.id})),\n        headings:Array.from(document.querySelectorAll('h1,h2,h3')).slice(0,30).map(e=>e.textContent?.trim()),\n        buttons:Array.from(document.querySelectorAll('button')).slice(0,80).map(e=>({text:e.textContent?.trim().slice(0,120),disabled:e.disabled}))}))()`;
      // The expression is fixed and returns a structural snapshot, not secrets or cookies.
      return json(res, 200, {snapshot:await transport.evaluate(expression,{sideEffects:true})});
    }
    if (req.method !== 'POST') return json(res, 404, {error:'No such route'});
    const data = await reader(req);
    if (u.pathname === '/navigate') {
      if (typeof data.url !== 'string' || !allowedFoxUrl(data.url)) throw new Error('Navigation restricted to FOX origins');
      return json(res, 200, await transport.call('Page.navigate', {url:data.url}));
    }
    if (u.pathname === '/click') {
      const {x,y,button} = checkMouse(data);
      await transport.call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
      await transport.call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button,clickCount:1});
      await transport.call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button,clickCount:1});
      return json(res, 200, {clicked:true,x,y,button});
    }
    if (u.pathname === '/move') {
      const {x,y} = checkMouse(data);
      await transport.call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
      return json(res, 200, {moved:true,x,y});
    }
    if (u.pathname === '/key') {
      const key = checkKey(data);
      const text = key.length === 1 ? key : undefined;
      const keyCodes = {ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,
        Escape:27,Enter:13,Tab:9,Backspace:8,Shift:16,' ':32};
      const windowsVirtualKeyCode = keyCodes[key] ?? key.toUpperCase().charCodeAt(0);
      await transport.call('Input.dispatchKeyEvent',{type:'keyDown',key,...(text?{text}:{}),windowsVirtualKeyCode});
      await transport.call('Input.dispatchKeyEvent',{type:'keyUp',key,windowsVirtualKeyCode});
      return json(res, 200, {key,dispatched:true});
    }
    if (u.pathname === '/text') {
      if (typeof data.text !== 'string' || data.text.length > 10000) throw new Error('Text length must be <= 10,000');
      await transport.call('Input.insertText',{text:data.text});
      return json(res, 200, {inserted:data.text.length});
    }
    if (u.pathname === '/evaluate') {
      if (!ENABLE_EVAL) return json(res, 403, {error:'Evaluate disabled; opt in with FOX_CHROME_ALLOW_EVAL=1'});
      if (typeof data.expression !== 'string' || data.expression.length > 8192) throw new Error('Expression required (<=8KB)');
      return json(res, 200, {result:await transport.evaluate(data.expression,{sideEffects:true})});
    }
    return json(res, 404, {error:'No such route'});
  } catch (error) {
    const code = /not connected|No permitted|failed to fetch|ECONNREFUSED|fetch failed/.test(error.message) ? 503 : 400;
    return json(res, code, {error:error.message});
  }
});
web.listen(PORT, BIND, () => {
  console.log(`Fox Chrome bridge listening at http://${BIND}:${PORT}`);
  console.log(`Token: ${TOKEN_FILE} (not printed to logs)`);
  console.log(`Chrome DevTools: http://127.0.0.1:9222`);
  console.log(`Page JavaScript evaluation: ${ENABLE_EVAL ? 'ON' : 'OFF (opt in with FOX_CHROME_ALLOW_EVAL=1)'}`);
  console.log('Commands: node foxctl.mjs status | screenshot out.png | events | snapshot | click X Y | key W');
});
process.on('SIGINT', () => {transport.close();web.close();});
process.on('SIGTERM', () => {transport.close();web.close();});
