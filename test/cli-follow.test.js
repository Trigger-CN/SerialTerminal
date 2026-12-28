'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { Writable } = require('node:stream');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const iconv = require('iconv-lite');
const { run } = require('../cli/st');
const { SerialHistory } = require('../src/serial/serial-history');
const { createApiServer } = require('../src/remote/api-server');
const TOKEN = 'follow-synthetic-token-'.repeat(3);

async function until(check) {
  for (let i = 0; i < 400; i++) { if (check()) return; await delay(5); }
  assert.fail('follow did not reach expected state');
}
async function fixture(t, limits) {
  fs.mkdirSync(path.join(__dirname, '../.me/tmp/agent-25e632dbca08'), { recursive: true });
  const directory = fs.mkdtempSync(path.join(__dirname, '../.me/tmp/agent-25e632dbca08/cli-follow-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const history = new SerialHistory({ limits }), sessionId = history.open({ groupId: 'a', portPath: 'SYNTHETIC' });
  const reads = [], original = history.read.bind(history);
  history.read = (...args) => { reads.push(args[1]); return original(...args); };
  const api = createApiServer({ history, token: TOKEN, serviceId: 'follow-test', groups: ['a'], port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const config = path.join(directory, 'targets.json');
  fs.writeFileSync(config, JSON.stringify({ defaultTarget: 'lab', targets: { lab: { endpoint: info.endpoint, expectedServiceId: 'follow-test', tokenEnv: 'FOLLOW_TOKEN' } } }));
  const env = { ...process.env, FOLLOW_TOKEN: TOKEN, SERIALTERMINAL_CONFIG: '' };
  const args = ['--config', config, 'output', 'follow', '--session', sessionId, '--format', 'text'];
  function collect(options = {}) {
    let text = '';
    const stdout = new Writable({ write(chunk, encoding, callback) { text += chunk.toString(); callback(); } });
    const controller = new AbortController();
    const promise = run([...args, ...(options.args || [])], { env, stdout, signal: controller.signal, stdin: { on() { assert.fail('must not consume device input'); } } });
    // Attach a rejection handler before a test triggers a failure.
    promise.catch(() => {});
    return { stdout, controller, promise, text: () => text };
  }
  function invoke(extra, input = '') {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(__dirname, '../cli/st.js'), '--config', config, ...extra], { cwd: directory, env });
      const chunks = []; let stderr = '';
      const timer = setTimeout(() => { child.kill(); reject(new Error('CLI follow timed out')); }, 10000);
      child.stdout.on('data', chunk => chunks.push(chunk)); child.stderr.on('data', chunk => { stderr += chunk; });
      child.on('error', error => { clearTimeout(timer); reject(error); });
      child.on('close', code => { clearTimeout(timer); resolve({ code, stdout: Buffer.concat(chunks), stderr }); });
      child.stdin.end(input);
    });
  }
  return { history, sessionId, reads, api, info, config, env, args, collect, invoke };
}

test('text follow streams immediately, defaults to now, preserves controls and never consumes serial input', async t => {
  const f = await fixture(t); f.history.push(f.sessionId, Buffer.from('prior history'));
  const c = f.collect(); await until(() => f.history.waiters.size === 1);
  const first = '中\r\n\u001b[31m\0prompt>';
  f.history.push(f.sessionId, Buffer.from(first)); await until(() => c.text() === first);
  assert.equal(f.history.get(f.sessionId).connected, true);
  f.history.push(f.sessionId, Buffer.from('\rnext>')); f.history.close(f.sessionId);
  await c.promise; assert.equal(c.text(), first + '\rnext>');
  assert.equal(f.reads[0].view, 'text'); assert.equal(f.reads[0].start, undefined);
  assert.equal(f.reads[0].timeoutMs, '25000'); assert.equal(c.stdout.listenerCount('error'), 0);
});

test('text follow uses server cursor decoding across single-byte pages in UTF8 and GBK', async t => {
  for (const encoding of ['utf8', 'gbk']) {
    const f = await fixture(t), text = '中文\r\n\u001b[0m\0no-newline>';
    f.history.push(f.sessionId, iconv.encode(text, encoding)); f.history.close(f.sessionId);
    const result = await f.invoke(['output', 'follow', '--session', f.sessionId, '--format', 'text', '--encoding', encoding, '--start', 'earliest', '--max-bytes', '1'], 'ignored keyboard\u0003');
    assert.equal(result.code, 0, result.stderr); assert.equal(result.stderr, '');
    assert.deepEqual(result.stdout, Buffer.from(text)); assert(f.reads.length > 5);
    assert(f.reads.slice(1).every(query => query.cursor && query.start === undefined && query.encoding === encoding));
  }
});

test('text follow accepts a matching continuation and idle completed sessions emit no bytes', async t => {
  const f = await fixture(t); f.history.push(f.sessionId, Buffer.from('中tail>'));
  const first = await f.history.read(f.sessionId, { view: 'text', start: 'earliest', maxBytes: 1 });
  assert.equal(first.text, ''); f.history.close(f.sessionId);
  const c = f.collect({ args: ['--cursor', first.nextCursor] }); await c.promise;
  assert.equal(c.text(), '中tail>');
  const empty = f.history.open({ groupId: 'a', portPath: 'EMPTY' }); f.history.close(empty);
  const result = await f.invoke(['output', 'follow', '--session', empty, '--format', 'text']);
  assert.equal(result.code, 0, result.stderr); assert.equal(result.stdout.length, 0); assert.equal(result.stderr, '');
});

test('NDJSON follow retains complete response framing and default raw view', async t => {
  const f = await fixture(t); f.history.push(f.sessionId, Buffer.from('中\r\n\u001b[0m')); f.history.close(f.sessionId);
  const result = await f.invoke(['output', 'follow', '--session', f.sessionId, '--format', 'ndjson', '--start', 'earliest', '--max-bytes', '2']);
  assert.equal(result.code, 0, result.stderr); assert.equal(result.stderr, '');
  const pages = result.stdout.toString().trim().split('\n').map(JSON.parse);
  assert(pages.length > 1); assert(pages.every(page => page.data.view === 'raw' && page.meta.target === 'lab'));
  assert.equal(Buffer.concat(pages.flatMap(page => page.data.records.map(record => Buffer.from(record.base64, 'base64')))).toString(), '中\r\n\u001b[0m');
  assert.equal(pages.at(-1).data.completed, true);
});

test('text follow rejects incompatible options and invalid cursors without stdout', async t => {
  const f = await fixture(t); f.history.close(f.sessionId);
  const base = ['output', 'follow', '--session', f.sessionId];
  for (const args of [
    [...base], [...base, '--format', 'binary'], ['output', 'follow', '--format', 'text'],
    [...base, '--format', 'text', '--view', 'raw'], [...base, '--format', 'text', '--json'],
    [...base, '--format', 'text', '--view', 'logs'], [...base, '--format', 'text', '--timeout-ms', '0'],
    [...base, '--format', 'text', '--start', 'now', '--cursor', 'mixed'],
    [...base, '--format', 'text', '--encoding', 'utf16'],
    ['output', 'read', '--session', f.sessionId, '--format', 'text']
  ]) {
    const result = await f.invoke(args); assert.equal(result.code, 2, result.stderr); assert.equal(result.stdout.length, 0);
  }
  const wrong = await f.history.read(f.sessionId, { view: 'raw' });
  const result = await f.invoke([...base, '--format', 'text', '--cursor', wrong.nextCursor]);
  assert.equal(result.code, 4); assert.equal(JSON.parse(result.stderr).error.code, 'CURSOR_INVALID'); assert.equal(result.stdout.length, 0);
});

test('slow output applies page backpressure and cancellation stops pending writes without leaking listeners', async t => {
  const f = await fixture(t); f.history.push(f.sessionId, Buffer.from('abcdef')); f.history.close(f.sessionId);
  const callbacks = [], chunks = [];
  const stdout = new Writable({ highWaterMark: 1, write(chunk, encoding, callback) { chunks.push(chunk.toString()); callbacks.push(callback); } });
  const controller = new AbortController();
  const promise = run([...f.args, '--start', 'earliest', '--max-bytes', '1'], { env: f.env, stdout, signal: controller.signal });
  const rejected = assert.rejects(promise, { code: 'CANCELLED' });
  await until(() => callbacks.length === 1); await delay(30); assert.equal(f.reads.length, 1);
  callbacks.shift()(); await until(() => callbacks.length === 1); assert.equal(f.reads.length, 2);
  controller.abort(); await rejected;
  assert.deepEqual(chunks, ['a', 'b']); assert.equal(stdout.destroyed, true);
  callbacks.shift()(Object.assign(new Error('late broken pipe'), { code: 'EPIPE' })); await delay(10);
  assert.equal(stdout.listenerCount('error'), 0); assert.equal(stdout.listenerCount('close'), 0);
});

test('follow handles output EPIPE and closed output during long poll without unhandled errors', async t => {
  const f = await fixture(t); f.history.push(f.sessionId, Buffer.from('data'));
  const stdout = new Writable({ write(chunk, encoding, callback) { callback(Object.assign(new Error('synthetic pipe failure'), { code: 'EPIPE' })); } });
  await assert.rejects(run([...f.args, '--start', 'earliest'], { env: f.env, stdout }), { code: 'OUTPUT_ERROR', details: { causeCode: 'EPIPE' } });
  await delay(10); assert.equal(stdout.listenerCount('error'), 0);
  const c = f.collect(); await until(() => f.history.waiters.size === 1);
  c.stdout.destroy(); await assert.rejects(c.promise, { code: 'OUTPUT_CLOSED' });
  await until(() => f.history.waiters.size === 0); assert.equal(c.stdout.listenerCount('error'), 0);
});

test('follow cancellation while idle is local, and network loss and eviction fail without restart', async t => {
  const f = await fixture(t), c = f.collect(); await until(() => f.history.waiters.size === 1);
  c.controller.abort(); await assert.rejects(c.promise, { code: 'CANCELLED' });
  await until(() => f.history.waiters.size === 0); assert.equal(f.history.get(f.sessionId).connected, true); assert.equal(c.text(), '');
  await f.api.stop(); const before = f.reads.length;
  const lost = f.collect(); await assert.rejects(lost.promise); assert.equal(f.reads.length, before); assert.equal(lost.text(), '');
  const g = await fixture(t, { sessionBytes: 4 });
  const cursor = await g.history.read(g.sessionId, { view: 'text', start: 'now' });
  g.history.push(g.sessionId, Buffer.from('evicted')); g.history.push(g.sessionId, Buffer.from('new'));
  const gap = await g.invoke(['output', 'follow', '--session', g.sessionId, '--format', 'text', '--cursor', cursor.nextCursor]);
  assert.equal(gap.code, 4); assert.equal(gap.stdout.length, 0); assert.equal(JSON.parse(gap.stderr).error.code, 'HISTORY_GAP');
});

test('CLI reports a real closed stdout pipe on stderr without an unhandled stream crash', async t => {
  const f = await fixture(t); f.history.push(f.sessionId, Buffer.from('first>'));
  const result = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '../cli/st.js'), ...f.args, '--start', 'earliest'], { env: f.env });
    let stderr = ''; const timer = setTimeout(() => { child.kill(); reject(new Error('closed pipe did not stop follow')); }, 10000);
    child.stdout.once('data', () => {
      child.stdout.destroy();
      f.history.push(f.sessionId, Buffer.alloc(65536, 120)); f.history.close(f.sessionId);
    });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => { clearTimeout(timer); resolve({ code, stderr }); }); child.stdin.end();
  });
  assert.notEqual(result.code, 0);
  const error = JSON.parse(result.stderr).error; assert(['OUTPUT_ERROR', 'OUTPUT_CLOSED'].includes(error.code), result.stderr);
  assert(!result.stderr.includes('Unhandled')); assert(!result.stderr.includes(TOKEN));
});

test('follow stops at instance change without printing the new instance body or reconnecting', async t => {
  const f = await fixture(t); let requests = 0;
  const server = http.createServer((request, response) => {
    requests++; assert.equal(request.method, 'GET'); assert.match(request.url, /\/sessions\/[^/]+\/output\?/);
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ ok: true, meta: { serviceId: 'follow-test', serverInstanceId: requests === 1 ? 'first' : 'second' }, data: { text: requests === 1 ? 'first>' : 'must-not-print', nextCursor: 'next', completed: false } }));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => new Promise(resolve => server.close(resolve)));
  const config = JSON.parse(fs.readFileSync(f.config)); config.targets.lab.endpoint = `http://127.0.0.1:${server.address().port}/api/v1`;
  fs.writeFileSync(f.config, JSON.stringify(config));
  const result = await f.invoke(['output', 'follow', '--session', f.sessionId, '--format', 'text']);
  assert.equal(result.code, 4); assert.equal(result.stdout.toString(), 'first>'); assert.equal(JSON.parse(result.stderr).error.code, 'INSTANCE_CHANGED'); assert.equal(requests, 2);
});
