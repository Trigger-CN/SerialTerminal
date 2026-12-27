'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { SerialHistory } = require('../src/serial/serial-history');
const { ProjectionHistory, ProjectionReader } = require('../src/log-codecs/projection-history');
const { ProjectionStream } = require('../src/log-codecs/projection-stream');
const { createLogCodecService } = require('../src/log-codecs/electron-service');
const { createApiServer } = require('../src/remote/api-server');
const { createRemoteService } = require('../src/remote/electron-service');
const { ApiClient } = require('../src/remote/api-client');
const TOKEN = 'a'.repeat(64);
const publication = (sessionId, projectionId) => ({ sessionId, projectionId, policyVersion: 1 });
const event = (sessionId, projectionId, seq, extra = {}) => ({ schemaVersion: 1, sessionId, projectionId, eventSeq: String(seq),
  runId: 'run', receivedAt: 10, kind: 'codec-state', origin: 'host', codecId: 'test', state: 'ready', ...extra });
const record = (sessionId, projectionId, seq, text = '中文') => event(sessionId, projectionId, seq, { kind: 'log', origin: 'device',
  sourceRange: { start: '0', end: '3' }, records: [{ recordIndex: 0, message: text, ending: 'lf' }, { recordIndex: 1, message: 'two', ending: 'none' }] });
// OS-assigned test ports can be in fetch's browser forbidden-port list; test the Node HTTP boundary directly.
function requestHttp(url, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers, agent: false }, res => {
      const chunks = [];
      res.on('error', reject); res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks), text = buffer.toString('utf8');
        try { resolve({ status: res.statusCode, json: JSON.parse(text), bytes: buffer.length, text }); } catch (error) { reject(error); }
      });
    });
    req.on('error', reject); req.end(body);
  });
}
async function serve(t, history, projectionHistory, logPublications = [], extra = {}) {
  const api = createApiServer({ history, projectionHistory, logPublications, serviceId: 'logs-test', token: TOKEN, groups: ['a', 'b'], port: 0, ...extra });
  const info = await api.start(); t.after(() => api.stop());
  async function request(route, query = {}) {
    return requestHttp(info.endpoint + '/' + route + (Object.keys(query).length ? '?' + new URLSearchParams(query) : ''), { headers: { Authorization: `Bearer ${TOKEN}` } });
  }
  const read = (sessionId, projectionId, input) => request(`sessions/${sessionId}/output`, { view: 'logs', projectionId, ...input });
  return { api, info, request, read };
}
function source(options) {
  const history = new SerialHistory(), projections = new ProjectionHistory(options);
  const a = history.open({ groupId: 'a' }), b = history.open({ groupId: 'b' }), hidden = history.open({ groupId: 'hidden' });
  for (const [id, projectionId] of [[a, 'a-old'], [a, 'a-private'], [b, 'b-projection'], [hidden, 'hidden-projection']]) projections.append(event(id, projectionId, 1));
  return { history, projections, a, b, hidden };
}

test('logs default closed separately from raw/text authorization and never expose unpublished summaries', async t => {
  const f = source(), server = await serve(t, f.history, f.projections);
  const caps = (await server.request('capabilities')).json.data;
  assert.equal(caps.features.logs, false); assert.deepEqual(caps.views, ['raw', 'text']); assert.equal(caps.logLimits, undefined);
  assert.equal((await server.read(f.a, 'a-old')).status, 403);
  assert.equal((await server.request(`sessions/${f.a}`)).json.data.projections, undefined);
  const all = await server.request('sessions'); assert(!all.text.includes('a-private')); assert(!all.text.includes('hidden-projection'));
  f.history.push(f.a, Buffer.from('raw>'));
  assert.equal((await server.request(`sessions/${f.a}/output`, { view: 'text', start: 'earliest' })).json.data.text, 'raw>');
  const noAuth = await requestHttp(server.info.endpoint + `/sessions/${f.a}/output?view=logs&projectionId=a-old`); assert.equal(noAuth.status, 401);
});

test('HTTP logs advertise exact capabilities, publish only explicit projections and keep whole repeatable events', async t => {
  const f = source(), approval = [publication(f.a, 'a-old')], server = await serve(t, f.history, f.projections, approval);
  approval[0].projectionId = 'a-private';
  const caps = (await server.request('capabilities')).json.data;
  assert.equal(caps.features.logs, true); assert.equal(caps.logPolicyVersion, 1); assert.equal(caps.logLimits.maxPageEvents, 256);
  assert.deepEqual(caps.views, ['raw', 'text', 'logs']); assert.equal(caps.features.control, false); assert.equal(caps.features.write, false);
  const list = (await server.request('sessions')).json.data;
  assert.deepEqual(list.find(item => item.sessionId === f.a).projections.map(item => item.projectionId), ['a-old']);
  assert.deepEqual(list.find(item => item.sessionId === f.b).projections, []);
  assert.equal((await server.read(f.a, 'a-private')).json.error.code, 'PROJECTION_NOT_FOUND');
  assert.equal((await server.read(f.b, 'a-old')).json.error.code, 'PROJECTION_NOT_FOUND');
  assert.equal((await server.read(f.hidden, 'hidden-projection')).json.error.code, 'SESSION_NOT_FOUND');
  const cursor = (await server.read(f.a, 'a-old')).json.data.nextCursor;
  f.projections.append(record(f.a, 'a-old', 2)); f.projections.append(record(f.a, 'a-old', 3, 'tail'));
  const page = await server.read(f.a, 'a-old', { cursor, maxEvents: 1 });
  assert.equal(page.status, 200); assert.equal(page.json.data.events[0].records.length, 2); assert.equal(page.json.data.truncated, true);
  assert.equal(page.json.meta.serverInstanceId, server.info.serverInstanceId);
  assert.deepEqual((await server.read(f.a, 'a-old', { cursor, maxEvents: 1 })).json.data.events, page.json.data.events);
  assert.equal((await server.read(f.a, 'a-old', { cursor: page.json.data.nextCursor })).json.data.events[0].eventSeq, '3');
});

test('HTTP logs enforce full UTF8 envelope size including identity and final flags without advancing on failure', async t => {
  const f = source(); f.projections.append(record(f.a, 'a-old', 2, '中文'.repeat(200))); f.projections.append(record(f.a, 'a-old', 3, '中文'.repeat(200)));
  const server = await serve(t, f.history, f.projections, [publication(f.a, 'a-old')]);
  const cursor = f.projections.read(f.a, 'a-old', { start: 'earliest', maxEvents: 1 }).data.nextCursor;
  assert.equal((await server.read(f.a, 'a-old', { cursor })).json.error.code, 'CURSOR_INVALID');
  const start = await server.read(f.a, 'a-old', { start: 'earliest', maxEvents: 1 });
  const input = { cursor: start.json.data.nextCursor, maxEvents: 1 };
  const single = await server.read(f.a, 'a-old', input); assert(single.bytes > 1024);
  const exact = await server.read(f.a, 'a-old', { ...input, maxResultBytes: single.bytes });
  assert.equal(exact.status, 200); assert.equal(exact.bytes, single.bytes);
  assert.equal((await server.read(f.a, 'a-old', { ...input, maxResultBytes: single.bytes - 1 })).json.error.code, 'RESULT_TOO_LARGE');
  assert.deepEqual((await server.read(f.a, 'a-old', input)).json.data.events, single.json.data.events);
});

test('HTTP gaps and oversized units require explicit recovery; raw and audit checkpoints cannot enter logs', async t => {
  const f = source({ limits: { projectionEvents: 2 } }), server = await serve(t, f.history, f.projections, [publication(f.a, 'a-old')]);
  const cursor = (await server.read(f.a, 'a-old')).json.data.nextCursor;
  for (let seq = 2; seq <= 4; seq++) f.projections.append(record(f.a, 'a-old', seq));
  const gap = await server.read(f.a, 'a-old', { cursor }); assert.equal(gap.status, 410); assert.equal(gap.json.error.code, 'PROJECTION_GAP');
  const recovered = await server.read(f.a, 'a-old', { cursor: gap.json.error.details.earliestCursor }); assert.equal(recovered.json.data.events[0].eventSeq, '3');
  const raw = await server.request(`sessions/${f.a}/output`), audit = await server.request('audit');
  for (const other of [raw.json.data.nextCursor, audit.json.data.nextCursor]) assert.equal((await server.read(f.a, 'a-old', { cursor: other })).json.error.code, 'CURSOR_INVALID');
  assert.equal((await server.request(`sessions/${f.a}/output`, { cursor: recovered.json.data.nextCursor })).json.error.code, 'CURSOR_INVALID');
  const before = (await server.read(f.a, 'a-old')).json.data.nextCursor;
  f.projections.append(event(f.a, 'a-old', 5, { kind: 'diagnostic', code: 'PROJECTION_EVENT_TOO_LARGE', sourceRange: { start: '8', end: '12' } }));
  f.projections.append(record(f.a, 'a-old', 6));
  const large = await server.read(f.a, 'a-old', { cursor: before });
  assert.equal(large.status, 413); assert.equal(large.json.error.code, 'PROJECTION_EVENT_TOO_LARGE'); assert.equal(large.json.error.details.eventSeq, '5');
  assert.equal((await server.read(f.a, 'a-old', { cursor: before })).status, 413);
  assert.equal((await server.read(f.a, 'a-old', { cursor: large.json.error.details.nextCursor })).json.data.events[0].eventSeq, '6');
});

test('network checkpoints stay independent of local readers and expire on API restart or publication changes', async t => {
  const f = source(), server = await serve(t, f.history, f.projections, [publication(f.a, 'a-old')]);
  const local = f.projections.read(f.a, 'a-old').data.nextCursor, remote = (await server.read(f.a, 'a-old')).json.data.nextCursor;
  const port = server.api.server.address().port; await server.api.stop();
  assert.equal(f.projections.read(f.a, 'a-old', { cursor: local }).data.events.length, 0);
  const next = await serve(t, f.history, f.projections, [publication(f.a, 'a-old')], { port });
  assert.notEqual(next.info.serverInstanceId, server.info.serverInstanceId);
  assert.equal((await next.read(f.a, 'a-old', { cursor: remote })).json.error.code, 'CURSOR_INVALID');
  await next.api.stop(); const revoked = await serve(t, f.history, f.projections, [], { port });
  assert.equal((await revoked.read(f.a, 'a-old', { cursor: remote })).status, 403);
  assert.equal(f.projections.list(f.a).length, 2);
});

test('network reader budgets and creation expiry do not consume or renew local checkpoints', () => {
  let now = 0; const f = source({ now: () => now, limits: { cursors: 2, cursorRetentionMs: 10 } });
  const local = f.projections.read(f.a, 'a-old').data.nextCursor;
  const reader = new ProjectionReader(f.projections, [publication(f.a, 'a-old')]);
  const first = reader.read(f.a, 'a-old').data.nextCursor;
  now = 5; reader.read(f.a, 'a-old', { cursor: first });
  assert.equal(f.projections.read(f.a, 'a-old', { cursor: local }).data.events.length, 0);
  reader.read(f.a, 'a-old'); assert.equal(reader.cursors.size, 2);
  assert.throws(() => reader.read(f.a, 'a-old', { cursor: first }), { code: 'CURSOR_INVALID' });
  const latest = reader.read(f.a, 'a-old').data.nextCursor; now = 15;
  assert.throws(() => reader.read(f.a, 'a-old', { cursor: latest }), { code: 'CURSOR_INVALID' });
});

test('configuration switch never authorizes successors or leaks their IDs; locally approved old and new projections remain separate', async t => {
  const history = new SerialHistory(), id = history.open({ groupId: 'a' }), projections = new ProjectionHistory();
  const stream = new ProjectionStream({ onEvent: item => projections.append(item) });
  stream.state({ projectionId: 'old', state: 'ready', codecId: 'test' }); stream.bind(id);
  const server = await serve(t, history, projections, [publication(id, 'old')]);
  const cursor = (await server.read(id, 'old')).json.data.nextCursor;
  stream.state({ projectionId: 'NEW_PRIVATE_ID', state: 'ready', codecId: 'secret-codec' });
  const page = await server.read(id, 'old', { cursor }); assert.equal(page.json.data.completed, true); assert(!page.text.includes('NEW_PRIVATE_ID'));
  assert(!JSON.stringify((await server.request(`sessions/${id}`)).json).includes('NEW_PRIVATE_ID'));
  assert.equal(projections.list(id).find(item => item.projectionId === 'old').nextProjectionId, 'NEW_PRIVATE_ID');
  assert.equal((await server.read(id, 'NEW_PRIVATE_ID')).json.error.code, 'PROJECTION_NOT_FOUND');
  const filtered = new ProjectionReader(projections, [publication(id, 'old')]);
  const meta = { padding: 'x'.repeat(1100) }, local = projections.read(id, 'old', { start: 'earliest' }, meta);
  const safe = filtered.read(id, 'old', { start: 'earliest' }, meta), bytes = Buffer.byteLength(JSON.stringify(safe));
  assert(Buffer.byteLength(JSON.stringify(local)) > bytes);
  assert.equal(Buffer.byteLength(JSON.stringify(filtered.read(id, 'old', { start: 'earliest', maxResultBytes: bytes }, meta))), bytes);
  await server.api.stop();
  const both = await serve(t, history, projections, [publication(id, 'old'), publication(id, 'NEW_PRIVATE_ID')]);
  assert.equal((await both.read(id, 'old', { start: 'earliest' })).json.data.projectionState.nextProjectionId, 'NEW_PRIVATE_ID');
  assert.equal((await both.read(id, 'NEW_PRIVATE_ID', { cursor })).json.error.code, 'CURSOR_INVALID');
});

test('HTTP input schema rejects unknown/duplicate/raw-only options and cannot mutate decoders', async t => {
  const f = source(), server = await serve(t, f.history, f.projections, [publication(f.a, 'a-old')]);
  for (const input of [{ encoding: 'utf8' }, { timeoutMs: 1 }, { maxBytes: 1 }, { policyVersion: 2 }, { maxEvents: 257 }, { maxResultBytes: 1023 }, { start: 'now', cursor: 'x' }]) {
    assert.equal((await server.read(f.a, 'a-old', input)).json.error.code, 'INVALID_ARGUMENT');
  }
  assert.equal((await server.request(`sessions/${f.a}/output`, { view: 'logs' })).json.error.code, 'INVALID_ARGUMENT');
  const duplicate = await requestHttp(server.info.endpoint + `/sessions/${f.a}/output?view=logs&projectionId=a-old&projectionId=a-private`, { headers: { Authorization: `Bearer ${TOKEN}` } });
  assert.equal(duplicate.status, 400);
  const mutation = await requestHttp(server.info.endpoint + `/sessions/${f.a}/decoder`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: '{}' });
  assert.equal(mutation.status, 405); assert.equal(f.projections.list(f.a).length, 2);
});

test('publication setup validates session, readable group, exact projection and fixed policy without starting API', () => {
  const f = source(), options = { history: f.history, projectionHistory: f.projections, serviceId: 'test', token: TOKEN, groups: ['a'] };
  for (const logPublications of [null, {}, [publication(f.a, 'missing')], [publication(f.hidden, 'hidden-projection')],
    [publication(f.a, 'a-old'), publication(f.a, 'a-old')], [{ ...publication(f.a, 'a-old'), policyVersion: 2 }],
    [{ ...publication(f.a, 'a-old'), executable: 'SECRET' }], [publication(f.b, 'a-old')]]) {
    assert.throws(() => createApiServer({ ...options, logPublications }));
  }
  assert.throws(() => createApiServer({ ...options, projectionHistory: undefined, logPublications: [publication(f.a, 'a-old')] }), { code: 'INVALID_ARGUMENT' });
});

test('expired sessions and evicted projections are unavailable rather than silently returned as raw/text', async t => {
  let now = 0;
  const history = new SerialHistory({ now: () => now, limits: { closedRetentionMs: 10 } }), id = history.open({ groupId: 'a' });
  const projections = new ProjectionHistory({ now: () => now, limits: { closedRetentionMs: 5 } }); projections.append(event(id, 'old', 1));
  const server = await serve(t, history, projections, [publication(id, 'old')]);
  history.close(id); projections.append(event(id, 'old', 2, { state: 'completed' }));
  assert.equal((await server.read(id, 'old', { start: 'earliest' })).json.data.completed, true);
  now = 5; assert.equal((await server.read(id, 'old')).json.error.code, 'PROJECTION_NOT_FOUND');
  now = 10; assert.equal((await server.read(id, 'old')).json.error.code, 'SESSION_NOT_FOUND');
});

async function freePort() {
  const probe = http.createServer(); await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port; await new Promise(resolve => probe.close(resolve)); return port;
}

test('production decoder history is published through local-only startup without extra workers or losing drain/reconnect isolation', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-logs-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const sender = { mainFrame: {} }, local = { sender, senderFrame: sender.mainFrame }, handlers = {};
  const codecs = createLogCodecService({ ipcMain: { handle() {}, on() {} }, dialog: { showMessageBox: async () => ({ response: 1 }) },
    getWindow: () => null, builtinDirectory: path.join(__dirname, '../tools/log-codecs/pigweed'), getGroupConfig: () => ({}), saveGroupConfig() {} });
  const remote = createRemoteService({ ipcMain: { handle: (name, fn) => { handlers[name] = fn; } }, projectionHistory: codecs.projectionHistory,
    safeStorage: { isEncryptionAvailable: () => true, encryptString: value => Buffer.from(value), decryptString: bytes => bytes.toString() },
    userData: directory, getWindow: () => ({ webContents: sender }), getGroups: () => [{ id: 'a' }] });
  t.after(async () => { await remote.stop(); codecs.dispose(); });
  const id = remote.history.open({ groupId: 'a' });
  const connection = await codecs.start('a', 1, { codecId: 'example.utf8-lines', executable: 'python', manifestPath: path.join(__dirname, '../tools/log-codecs/example/decoder.json') });
  codecs.bindSession('a', 1, id); const worker = connection.source.worker;
  const state = handlers['remote-api-status'](local), projection = state.projections[0]; assert.equal(state.enabled, false); assert.equal(projection.groupId, 'a');
  const port = await freePort(), options = { groups: ['a'], port, logPublications: [publication(id, projection.projectionId)] };
  await assert.rejects(handlers['remote-api-start']({ sender: {} }, options), { code: 'FORBIDDEN' });
  const started = await handlers['remote-api-start'](local, options), identity = handlers['remote-api-token'](local);
  const get = async (sessionId, projectionId, extra = {}) => {
    const response = await requestHttp(started.endpoint + `/sessions/${sessionId}/output?` + new URLSearchParams({ view: 'logs', projectionId, ...extra }), { headers: { Authorization: `Bearer ${identity.token}` } });
    return response.json;
  };
  const cursor = (await get(id, projection.projectionId)).data.nextCursor;
  for (let i = 0; i < 3; i++) await get(id, projection.projectionId);
  assert.equal(connection.source.worker, worker);
  const bytes = Buffer.from('中文\ntail'); codecs.push('a', 1, bytes, 123, remote.history.push(id, bytes, 123)); await connection.source.settled();
  remote.history.close(id); await codecs.finish('a', 1);
  const page = await get(id, projection.projectionId, { cursor }); assert.equal(page.data.completed, true);
  assert.equal(page.data.events.find(item => item.kind === 'log').records[0].message, '中文');
  const nextId = remote.history.open({ groupId: 'a' }); await codecs.start('a', 2); codecs.bindSession('a', 2, nextId);
  const next = codecs.projectionHistory.list(nextId)[0]; assert.equal((await get(nextId, next.projectionId)).error.code, 'PROJECTION_NOT_FOUND');
  await codecs.finish('a', 2); await remote.stop();
  assert.equal(codecs.projectionHistory.list(id)[0].state, 'completed');
  assert.equal(handlers['remote-api-status'](local).logPublications, undefined);
  const reset = await handlers['remote-api-start'](local, { groups: ['a'], port });
  const resetClient = new ApiClient({ endpoint: reset.endpoint, expectedServiceId: reset.serviceId, token: identity.token });
  assert.equal((await resetClient.request('capabilities')).data.features.logs, false);
});
