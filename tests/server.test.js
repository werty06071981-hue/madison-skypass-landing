import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';

let child; const port = 34567; const base = `http://127.0.0.1:${port}`;
test('server redirect flow is one-time', async (t) => {
  child = spawn(process.execPath, ['app/src/server.js'], {env:{...process.env, PORT:String(port), PRIMARY_DESTINATION:'https://example.com'}});
  await new Promise((resolve, reject) => { const timer=setTimeout(()=>reject(new Error('server timeout')),3000); child.stdout.on('data', d=>{if(String(d).includes('model-landing')){clearTimeout(timer);resolve();}}); child.on('error',reject); });
  const state = await fetch(`${base}/api/redirect-state`).then(r=>r.json());
  assert.ok(state.state);
  const issued = await fetch(`${base}/api/redirect-token`, {method:'POST',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({state:state.state})}).then(r=>r.json());
  assert.ok(issued.token);
  const first = await fetch(`${base}/go?t=${encodeURIComponent(issued.token)}`, {redirect:'manual'});
  assert.equal(first.status,302);
  const replay = await fetch(`${base}/go?t=${encodeURIComponent(issued.token)}`, {redirect:'manual'});
  assert.equal(replay.status,410);
  t.after(() => child.kill('SIGTERM'));
});
