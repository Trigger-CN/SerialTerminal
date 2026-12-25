'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const iconv = require('iconv-lite');
const { SerialHistory } = require('../src/serial/serial-history');
const { createApiServer } = require('../src/remote/api-server');
const { ApiClient } = require('../src/remote/api-client');
const { run } = require('../cli/st');
const { createRemoteService } = require('../src/remote/electron-service');
const TOKEN = 'a'.repeat(64);
const open = history => history.open({ groupId: 'a', portPath: 'COM3' });
async function serve(t, history, serviceId = 'terminal-a') {
  const api = createApiServer({ history, serviceId, token: TOKEN, groups: ['a'], port: 0, allowedHosts: ['127.0.0.1:17322'] });
  const info = await api.start(); t.after(() => api.stop());
  return { api, info, client: new ApiClient({ target: serviceId, endpoint: info.endpoint, expectedServiceId: serviceId, token: TOKEN }) };
}

test('history keeps exact raw records and independent repeatable cursors', async () => {
  const history = new SerialHistory(), id = open(history);
  const start = await history.read(id, { start: 'now' });
  history.push(id, Buffer.from([0, 0xff, 0x1b]), 123);
  const a = await history.read(id, { cursor: start.nextCursor, maxBytes: 2 });
  const b = await history.read(id, { cursor: start.nextCursor, maxBytes: 2 });
  assert.deepEqual(a.records, b.records); assert.equal(a.truncated, true);
  assert.deepEqual(Buffer.from(a.records[0].base64, 'base64'), Buffer.from([0, 0xff]));
  assert.equal(a.records[0].seq, '1'); assert.equal(a.records[0].receivedAt, 123);
  const tail = await history.read(id, { cursor: a.nextCursor });
  assert.equal(tail.records[0].byteOffset, '2');
  assert.deepEqual(Buffer.from(tail.records[0].base64, 'base64'), Buffer.from([0x1b]));
});

test('UTF8 and GBK decode across receive and pagination boundaries without waiting for newline', async () => {
  for (const encoding of ['utf8', 'gbk']) {
    const history = new SerialHistory(), id = open(history), input = iconv.encode('中文> ', encoding);
    history.push(id, input.subarray(0, 1));
    let page = await history.read(id, { start: 'earliest', view: 'text', encoding, maxBytes: 1 });
    assert.equal(page.text, '');
    history.push(id, input.subarray(1));
    let text = '';
    do {
      page = await history.read(id, { cursor: page.nextCursor, view: 'text', encoding, maxBytes: 1 });
      text += page.text;
    } while (page.truncated);
    assert.equal(text, '中文> ');
    history.close(id);
    assert.equal((await history.read(id, { cursor: page.nextCursor, view: 'text', encoding })).completed, true);
  }
});

test('invalid UTF8 is reported and an incomplete final character flushes on disconnect', async () => {
  const history = new SerialHistory(), id = open(history);
  history.push(id, Buffer.from([0xff, 0xe4]));
  const page = await history.read(id, { start: 'earliest', view: 'text' });
  assert.equal(page.decodeWarning, true); assert.equal(page.text, '\ufffd');
  history.close(id);
  const ended = await history.read(id, { cursor: page.nextCursor, view: 'text' });
  assert.equal(ended.text, '\ufffd'); assert.equal(ended.completed, true);
});

test('eviction produces HISTORY_GAP, wrong view/session rejects cursors and reconnect stays separate', async () => {
  const history = new SerialHistory({ limits: { sessionBytes: 3 } }), id = open(history);
  const start = await history.read(id);
  history.push(id, Buffer.from('abc')); history.push(id, Buffer.from('def'));
  await assert.rejects(history.read(id, { cursor: start.nextCursor }), { code: 'HISTORY_GAP' });
  const page = await history.read(id, { start: 'earliest' });
  await assert.rejects(history.read(id, { cursor: page.nextCursor, view: 'text' }), { code: 'CURSOR_INVALID' });
  history.close(id); const next = open(history); assert.notEqual(next, id);
  await assert.rejects(history.read(next, { cursor: page.nextCursor }), { code: 'CURSOR_INVALID' });
  assert.equal((await history.read(id, { cursor: page.nextCursor })).completed, true);
});

test('history offsets remain precise beyond Number safe range and metadata is bounded', async () => {
  const history = new SerialHistory({ limits: { sessionRecords: 2 } }), id = open(history);
  const session = history.get(id); session.end = 9007199254740995n; session.seq = 9007199254740995n;
  history.push(id, Buffer.from('a')); history.push(id, Buffer.from('b')); history.push(id, Buffer.from('c'));
  const page = await history.read(id, { start: 'earliest' });
  assert.equal(page.records[0].byteOffset, '9007199254740996');
  assert.equal(page.records[0].seq, '9007199254740997'); assert.equal(session.records.length, 2);
});

test('long polling wakes on RX, supports abort, and closed histories expire', async () => {
  let time = 0;
  const history = new SerialHistory({ now: () => time, limits: { closedRetentionMs: 10 } }), id = open(history);
  const waiting = history.read(id, { timeoutMs: 1000 });
  history.push(id, Buffer.from('ready'));
  assert.equal((await waiting).records.length, 1);
  const controller = new AbortController();
  const cancelled = history.read(id, { timeoutMs: 1000 }, controller.signal); controller.abort();
  await assert.rejects(cancelled, { code: 'CANCELLED' }); assert.equal(history.waiters.size, 0);
  history.close(id); time = 11;
  assert.throws(() => history.get(id), { code: 'SESSION_NOT_FOUND' });
});

test('HTTP API enforces read-only, token, Origin, group authorization and query schema', async t => {
  const history = new SerialHistory(), id = open(history);
  const hidden = history.open({ groupId: 'private', portPath: 'COM4' });
  const { info, client } = await serve(t, history);
  assert.equal((await client.request('capabilities')).data.features.write, false);
  assert.equal((await client.request('sessions')).data.length, 1);
  await assert.rejects(client.request(`sessions/${hidden}`), { code: 'SESSION_NOT_FOUND' });
  await assert.rejects(client.request(`sessions/${id}/output`, { query: { unknown: 'x' } }), { code: 'INVALID_ARGUMENT' });
  const missing = await fetch(info.endpoint + '/sessions'); assert.equal(missing.status, 401);
  const origin = await fetch(info.endpoint + '/sessions', { headers: { Authorization: `Bearer ${TOKEN}`, Origin: 'https://example.com' } }); assert.equal(origin.status, 403);
  const post = await fetch(info.endpoint + `/sessions/${id}/write`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` } }); assert.equal(post.status, 405);
});

test('client rejects swapped services and same-service restarts without replay', async t => {
  const history = new SerialHistory(); open(history);
  const { api, info, client } = await serve(t, history);
  await assert.rejects(new ApiClient({ target: 'wrong', endpoint: info.endpoint, expectedServiceId: 'different', token: TOKEN }).request('sessions'), { code: 'SERVICE_ID_MISMATCH' });
  await client.request('sessions'); const port = api.server.address().port;
  await api.stop();
  const restarted = createApiServer({ history, serviceId: 'terminal-a', token: TOKEN, groups: ['a'], port });
  await restarted.start(); t.after(() => restarted.stop());
  await assert.rejects(client.request('sessions'), { code: 'INSTANCE_CHANGED' });
});

test('client refuses redirects without forwarding credentials', async t => {
  let received = false;
  const destination = http.createServer((req, res) => { received = true; res.end('{}'); });
  await new Promise(resolve => destination.listen(0, '127.0.0.1', resolve)); t.after(() => destination.close());
  const redirect = http.createServer((req, res) => { res.writeHead(302, { Location: `http://127.0.0.1:${destination.address().port}/api/v1` }); res.end(); });
  await new Promise(resolve => redirect.listen(0, '127.0.0.1', resolve)); t.after(() => redirect.close());
  const client = new ApiClient({ target: 'a', endpoint: `http://127.0.0.1:${redirect.address().port}/api/v1`, expectedServiceId: 'a', token: TOKEN });
  await assert.rejects(client.request('sessions'), { code: 'REDIRECT_REJECTED' }); assert.equal(received, false);
});

test('CLI routes explicit targets with same-named ports and refuses implicit selection', async t => {
  const a = new SerialHistory(), b = new SerialHistory(); open(a); open(b);
  const sa = await serve(t, a, 'a'), sb = await serve(t, b, 'b');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-client-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const config = path.join(directory, 'targets.json');
  fs.writeFileSync(config, JSON.stringify({ targets: { a: { endpoint: sa.info.endpoint, expectedServiceId: 'a', tokenEnv: 'A_TOKEN' }, b: { endpoint: sb.info.endpoint, expectedServiceId: 'b', tokenEnv: 'B_TOKEN' } } }));
  let output = '';
  const context = { env: { A_TOKEN: TOKEN, B_TOKEN: TOKEN }, stdout: { write: text => { output += text; } } };
  await assert.rejects(run(['--config', config, 'sessions', 'list'], context), { code: 'TARGET_REQUIRED' });
  await run(['--config', config, '--target', 'b', 'sessions', 'list', '--json'], context);
  const result = JSON.parse(output); assert.equal(result.meta.serviceId, 'b'); assert.equal(result.meta.target, 'b'); assert.equal(result.data[0].portPath, 'COM3');
});

test('Electron identity is encrypted and stable; API startup is explicit and local-only', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-identity-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const sender = { mainFrame: {} }, event = { sender, senderFrame: sender.mainFrame };
  function service(available) {
    const handlers = {};
    const remote = createRemoteService({ ipcMain: { handle: (name, handler) => { handlers[name] = handler; } },
      safeStorage: { isEncryptionAvailable: () => available, encryptString: text => Buffer.from(text.split('').reverse().join('')), decryptString: bytes => bytes.toString().split('').reverse().join('') },
      userData: directory, getWindow: () => ({ webContents: sender }), getGroups: () => [{ id: 'a' }] });
    return { handlers, remote };
  }
  const first = service(true); const identity = first.handlers['remote-api-token'](event);
  assert.equal(first.handlers['remote-api-status'](event).enabled, false);
  assert.equal(fs.readFileSync(path.join(directory, 'remote-api-identity.json'), 'utf8').includes(identity.token), false);
  assert.deepEqual(service(true).handlers['remote-api-token'](event), identity);
  assert.throws(() => service(false).handlers['remote-api-token'](event), { code: 'SECURE_STORAGE_UNAVAILABLE' });
  assert.throws(() => first.handlers['remote-api-token']({ sender: {} }), { code: 'FORBIDDEN' });
  first.handlers['remote-api-rotate-token'](event);
  const replacement = first.handlers['remote-api-token'](event);
  assert.equal(replacement.serviceId, identity.serviceId); assert.notEqual(replacement.token, identity.token);
  assert.deepEqual(service(true).handlers['remote-api-token'](event), replacement);
  const portProbe = http.createServer();
  await new Promise(resolve => portProbe.listen(0, '127.0.0.1', resolve));
  const port = portProbe.address().port; await new Promise(resolve => portProbe.close(resolve));
  const starting = first.handlers['remote-api-start'](event, { groups: ['a'], port, forwardedPort: 17322 });
  const cancelledStart = assert.rejects(starting, { code: 'SERVICE_STOPPING' });
  await first.remote.stop(); await cancelledStart;
  assert.equal(first.handlers['remote-api-status'](event).enabled, false);
});

test('small RX chunks obey result record budget and local lifecycle hooks share the journal', async () => {
  const history = new SerialHistory(), id = open(history);
  for (let i = 0; i < 400; i++) history.push(id, Buffer.from('x'));
  const first = await history.read(id, { start: 'earliest' });
  assert.equal(first.records.length, 256); assert.equal(first.truncated, true);
  const tail = await history.read(id, { cursor: first.nextCursor }); assert.equal(tail.records.length, 144);
  const fixture = require('./main-serial-fixture').createFixture();
  await fixture.connect('default', 'COM_A');
  const sessionId = fixture.run("getSerialSession('default').remoteSessionId");
  fixture.ports[0].emit('data', Buffer.from('prompt>'));
  const shared = fixture.run('remoteService.history');
  const page = await shared.read(sessionId, { start: 'earliest', view: 'text' }); assert.equal(page.text, 'prompt>');
  fixture.ports[0].close();
  assert.equal((await shared.read(sessionId, { cursor: page.nextCursor, view: 'text' })).completed, true);
});
