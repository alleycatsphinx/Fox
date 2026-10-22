const DEFAULT_CDP = 'http://127.0.0.1:9222';
const MAX_EVENTS = 300;

export class ChromeTransport {
  constructor({cdpUrl = process.env.FOX_CHROME_CDP_URL || DEFAULT_CDP} = {}) {
    const u = new URL(cdpUrl);
    if (u.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(u.hostname)) {
      throw new Error('Chrome debugging must be bound to localhost');
    }
    this.origin = u.origin;
    this.websocket = null;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.targetId = null;
  }

  async tabs() {
    const res = await fetch(this.origin + '/json/list', {signal: AbortSignal.timeout(3500)});
    if (!res.ok) throw new Error(`Chrome DevTools returned HTTP ${res.status}`);
    return await res.json();
  }

  async ensureTarget(allowedFoxUrl) {
    const tabs = (await this.tabs()).filter(tab => tab.type === 'page' && allowedFoxUrl(tab.url));
    if (!tabs.length) throw new Error('No permitted FOX tab in dedicated Chrome. Open http://127.0.0.1:1337/ in that Chrome window.');
    const target = tabs.find(tab => tab.id === this.targetId) || tabs[0];
    if (this.websocket?.readyState === WebSocket.OPEN && this.targetId === target.id) return target;
    this.close();
    this.targetId = target.id;
    await this.connect(target.webSocketDebuggerUrl);
    await this.call('Runtime.enable');
    await this.call('Page.enable');
    await this.call('Log.enable');
    await this.call('Network.enable');
    await this.call('Performance.enable');
    return target;
  }

  async connect(url) {
    const ws = new WebSocket(url);
    this.websocket = ws;
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Chrome CDP websocket timed out')), 5000);
      ws.addEventListener('open', () => {clearTimeout(timeout); resolve()}, {once:true});
      ws.addEventListener('error', () => {clearTimeout(timeout); reject(new Error('Chrome CDP websocket rejected the connection'))}, {once:true});
    });
    ws.addEventListener('message', ({data}) => {
      let message;
      try { message = JSON.parse(data); } catch { return; }
      if (message.id !== undefined) {
        const pending = this.pending.get(message.id);
        if (pending) {
          this.pending.delete(message.id);
          clearTimeout(pending.timer);
          if (message.error) pending.reject(new Error(message.error.message));
          else pending.resolve(message.result || {});
        }
      } else if (message.method) {
        const relevant = /^(Runtime\.(consoleAPICalled|exceptionThrown)|Log\.entryAdded|Network\.loadingFailed|Page\.loadEventFired)$/.test(message.method);
        if (relevant) {
          const msg = message.method === 'Runtime.consoleAPICalled'
            ? message.params.args?.map(arg => arg.value ?? arg.description ?? arg.type).join(' ')
            : message.method === 'Runtime.exceptionThrown'
              ? message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text
              : message.method === 'Log.entryAdded' ? message.params.entry?.text
              : message.method === 'Network.loadingFailed' ? message.params.errorText
              : 'Page loaded';
          this.events.push({at:new Date().toISOString(), type:message.method, message:String(msg ?? ''), params:message.params});
          if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
        }
      }
    });
    ws.addEventListener('close', () => {
      for (const item of this.pending.values()) {clearTimeout(item.timer); item.reject(new Error('CDP socket closed'))}
      this.pending.clear();
    });
  }

  call(method, params = {}) {
    if (this.websocket?.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Chrome tab not connected'));
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {this.pending.delete(id); reject(new Error(`${method} timed out`))}, 15000);
      this.pending.set(id, {resolve,reject,timer});
      this.websocket.send(JSON.stringify({id,method,params}));
    });
  }

  async screenshot() {
    const result = await this.call('Page.captureScreenshot', {format:'png', fromSurface:true, captureBeyondViewport:false});
    return Buffer.from(result.data, 'base64');
  }

  async evaluate(expression, {sideEffects = false} = {}) {
    const result = await this.call('Runtime.evaluate', {
      expression, returnByValue:true, awaitPromise:true, timeout:12000,
      ...(sideEffects ? {} : {throwOnSideEffect:true}),
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'Expression failed');
    return result.result?.value ?? result.result?.description ?? null;
  }

  close() {
    if (this.websocket) {try {this.websocket.close()} catch {} this.websocket = null;}
    this.targetId = null;
  }
}
