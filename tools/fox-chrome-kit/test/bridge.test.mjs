import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedFoxUrl,checkMouse,checkKey,summarizeTarget} from '../common.mjs';

test('only FOX origins are eligible to be controlled', () => {
  for (const url of [
    'http://127.0.0.1:1337/', 'http://localhost:1337/',
    'http://127.0.0.1:8410/', 'http://localhost:5173/',
    'https://fox.secantastronomy.com/',
  ]) assert.equal(allowedFoxUrl(url,''),true,url);
  for (const url of [
    'https://example.com', 'https://gmail.com',
    'https://fox.secantastronomy.com.evil.invalid',
    'http://fox.secantastronomy.com',
    'http://127.0.0.1:9222/json/version',
    'file:///etc/passwd', 'javascript:alert(1)',
    'https://user:pass@fox.secantastronomy.com',
  ]) assert.equal(allowedFoxUrl(url,''),false,url);
});

test('explicitly configured host must match origin and path', () => {
  assert.equal(allowedFoxUrl('https://test.invalid/fox/view', 'https://test.invalid/fox/'),true);
  assert.equal(allowedFoxUrl('https://test.invalid/other','https://test.invalid/fox/'),false);
  assert.equal(allowedFoxUrl('https://different.invalid/fox/','https://test.invalid/fox/'),false);
});

test('input parameters are bounded and sanitized', () => {
  assert.deepEqual(checkMouse({x:12,y:13}),{x:12,y:13,button:'left'});
  assert.throws(()=>checkMouse({x:-1,y:15}));
  assert.throws(()=>checkMouse({x:1e15,y:1}));
  assert.throws(()=>checkMouse({x:2,y:2,button:'other'}));
  assert.equal(checkKey({key:'w'}),'w');
  assert.equal(checkKey({key:'Space'}),' ');
  assert.throws(()=>checkKey({key:'DeleteAllFiles'}));
  assert.throws(()=>checkKey({key:'\n'}));
});

test('tab metadata excludes debugging WebSocket URLs', () => {
  assert.deepEqual(summarizeTarget({id:'abc',title:'Fox',url:'http://127.0.0.1:1337',type:'page',webSocketDebuggerUrl:'ws://secret'}),
    {id:'abc',title:'Fox',url:'http://127.0.0.1:1337',type:'page'});
});
