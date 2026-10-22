#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const port = process.env.FOX_CHROME_API_PORT || '9231';
const base = `http://127.0.0.1:${port}`;
const tokenFile = process.env.FOX_CHROME_TOKEN_FILE || join(dirname(fileURLToPath(import.meta.url)), '.local', 'token');
const [command, ...args] = process.argv.slice(2);
const readOnly = new Set(['tabs','status','snapshot','events','metrics','health','screenshot']);
const methods = {
  click:{x:Number(args[0]),y:Number(args[1])},
  move:{x:Number(args[0]),y:Number(args[1])},
  key:{key:args[0]},
  text:{text:args.join(' ')},
  navigate:{url:args[0]},
  evaluate:{expression:args.join(' ')},
};
const usage = `FOX Chrome controller:
  node foxctl.mjs status                 # current FOX tab and Chrome status
  node foxctl.mjs screenshot [file.png] # save browser image
  node foxctl.mjs events                 # console and JavaScript errors
  node foxctl.mjs snapshot               # DOM controls, titles, canvases
  node foxctl.mjs metrics                # Chrome runtime metrics
  node foxctl.mjs tabs                   # eligible FOX tabs only
  node foxctl.mjs click 200 350          # click CSS pixel coordinate
  node foxctl.mjs move 200 350           # move pointer
  node foxctl.mjs key w                  # press key
  node foxctl.mjs text "hello"           # insert text
  node foxctl.mjs navigate http://127.0.0.1:1337/
  node foxctl.mjs evaluate "document.title"  # requires explicit server opt-in`;
if (!command || !readOnly.has(command) && !(command in methods)) {
  console.log(usage);
  process.exit(command ? 1 : 0);
}
try {
  const token = command === 'health' ? '' : readFileSync(tokenFile, 'utf8').trim();
  const path = command === 'evaluate' ? 'evaluate' : command;
  const method = readOnly.has(command) ? 'GET' : 'POST';
  const res = await fetch(`${base}/${path}`, {
    method,
    headers: {'X-Fox-Token':token,...(method==='POST'?{'Content-Type':'application/json'}:{})},
    ...(method==='POST'?{body:JSON.stringify(methods[command])}:{}),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {console.error(`HTTP ${res.status}: ${await res.text()}`);process.exit(1)}
  if (command === 'screenshot') {
    const dest = args[0] || './fox-screenshot.png';
    const data = Buffer.from(await res.arrayBuffer());
    writeFileSync(dest, data);
    console.log(`Captured ${dest} (${data.length} bytes)`);
  } else {
    console.log(JSON.stringify(await res.json(), null, 2));
  }
} catch (error) {console.error('Fox Chrome:',error.message);process.exit(1)}
