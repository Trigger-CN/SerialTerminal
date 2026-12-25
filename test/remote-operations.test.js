'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { SerialHistory } = require('../src/serial/serial-history');
const { SerialControl } = require('../src/serial/serial-control');
const { OperationService, payloadBytes } = require('../src/remote/operation-service');
const { createApiServer } = require('../src/remote/api-server');
const { ApiClient } = require('../src/remote/api-client');
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(t, options = {}) {
  const history = new SerialHistory(), id = history.open({ groupId: 'a', portPath: 'COM3' });
  const writes = [], callbacks = [], drains = [];
  const session = { groupId: 'a', sessionId: 1, remoteSessionId: id, cleanupComplete: false, throughput: { txCurrentBytes: 0 },
    port: { isOpen: true, write: (bytes, cb) => { writes.push(Buffer.from(bytes)); callbacks.push(cb); options.onWrite?.(bytes, history, id); if (!options.manual) cb(); }, drain: cb => { drains.push(cb); if (!options.manual) cb(); } } };
  const control = new SerialControl({ getSession: () => session });
  const operations = new OperationService({ history, control, owner: 'owner', limits: options.limits, now: options.now });
  const lease = control.acquire('a', id, {}, 'owner');
  t.after(() => { operations.stop(); control.disconnect('a'); });
  const body = { leaseId: lease.leaseId, payload: { type: 'text', text: 'AT', newline: 'crlf' } };
  return { history, id, session, control, operations, lease, writes, callbacks, drains, body, submit: (kind, value, key = 'request') => operations.submit(history.get(id), kind, value, key), get: id => operations.snapshot(operations.get(id)) };
}

test('exchange registers before synchronous RX and requires write callback plus drain evidence', async t => {
  const f = fixture(t, { manual: true, onWrite: (_bytes, h, id) => h.push(id, Buffer.from('OK')) });
  const accepted = f.submit('exchange', { ...f.body, waitFor: { type: 'text', value: 'OK' } });
  assert.equal(accepted.state, 'accepted'); await tick();
  let op = f.get(accepted.operationId); assert.equal(op.matched, true); assert.equal(op.terminal, false); assert.equal(op.writeStage, 'submitted');
  f.callbacks[0](); op = f.get(op.operationId); assert.equal(op.writeStage, 'write_callback'); assert.equal(op.terminal, false);
  f.drains[0](); await tick(); op = f.get(op.operationId);
  assert.equal(op.state, 'succeeded'); assert.equal(op.writeStage, 'drained'); assert.equal(op.bytesWritten, 4); assert.equal(Buffer.from(op.response.base64, 'base64').toString(), 'OK');
});

test('write deduplication survives lease release; changed payload conflicts and no bytes replay', async t => {
  const f = fixture(t), a = f.submit('write', f.body); await tick();
  f.control.release(f.lease.leaseId, 'owner');
  const b = f.submit('write', { payload: { newline: 'crlf', text: 'AT', type: 'text' }, leaseId: f.lease.leaseId });
  assert.equal(a.operationId, b.operationId); assert.equal(b.state, 'succeeded'); assert.equal(f.writes.length, 1);
  assert.throws(() => f.submit('write', { ...f.body, payload: { type: 'text', text: 'OTHER' } }), { code: 'IDEMPOTENCY_CONFLICT' });
  assert.equal(f.operations.byRequest('request').operationId, a.operationId);
});

test('text and byte matchers span RX chunks; wait-for explicitly starts at a raw cursor', async t => {
  for (const encoding of ['utf8', 'gbk']) {
    const f = fixture(t), cursor = (await f.history.read(f.id)).nextCursor;
    const a = f.submit('wait-for', { cursor, waitFor: { type: 'text', value: '中文>', encoding } }); await tick();
    const bytes = require('iconv-lite').encode('中文>', encoding);
    for (const byte of bytes) f.history.push(f.id, Buffer.from([byte]));
    assert.equal(f.get(a.operationId).state, 'succeeded'); assert.equal(f.writes.length, 0);
  }
  const f = fixture(t), cursor = (await f.history.read(f.id)).nextCursor;
  f.history.push(f.id, Buffer.from([0, 255]));
  const a = f.submit('wait-for', { cursor, waitFor: { type: 'bytesHex', value: '00 FF 42' } }); await tick();
  f.history.push(f.id, Buffer.from([66])); assert.equal(f.get(a.operationId).state, 'succeeded');
});

test('timeout and cancellation preserve submitted uncertainty and never revive on late RX/drain', async t => {
  const f = fixture(t, { manual: true });
  const a = f.submit('exchange', { ...f.body, waitFor: { type: 'text', value: 'OK', timeoutMs: 10 } });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(f.get(a.operationId).completionReason, 'TIMEOUT'); assert.equal(f.get(a.operationId).executionUnknown, true);
  const b = f.submit('write', f.body, 'second'); await tick(); f.operations.cancel(b.operationId);
  f.callbacks[0](); f.drains[0](); await tick();
  f.history.push(f.id, Buffer.from('OK'));
  assert.equal(f.writes.length, 1); assert.equal(f.get(a.operationId).state, 'failed'); assert.equal(f.get(b.operationId).state, 'cancelled');
});

test('write errors cannot become success from coincidental RX; control loss and disconnect terminate', async t => {
  const f = fixture(t, { manual: true, onWrite: (_bytes, h, id) => h.push(id, Buffer.from('OK')) });
  const a = f.submit('exchange', { ...f.body, waitFor: { type: 'text', value: 'OK' } }); await tick();
  f.callbacks[0](new Error('partial write')); await tick(); assert.equal(f.get(a.operationId).state, 'indeterminate');
  const b = f.submit('exchange', { ...f.body, waitFor: { type: 'text', value: 'DONE' } }, 'second'); await tick();
  f.control.takeLocal('a'); assert.equal(f.get(b.operationId).completionReason, 'CONTROL_LOST');
  f.control.disconnect('a'); f.history.close(f.id); f.session.cleanupComplete = true;
  assert.equal(f.get(b.operationId).state, 'indeterminate');
  assert.throws(() => f.submit('wait-for', { cursor: a.startCursor, waitFor: { type: 'text', value: 'OK' } }, 'third'), { code: 'STALE_SESSION' });
});

test('response, active, retention and history gap budgets fail explicitly', async t => {
  let time = 0;
  const f = fixture(t, { limits: { operations: 1, retentionMs: 10 }, now: () => time });
  const cursor = (await f.history.read(f.id)).nextCursor;
  const a = f.submit('wait-for', { cursor, waitFor: { type: 'text', value: 'missing' }, maxResponseBytes: 3 }); await tick();
  assert.throws(() => f.submit('write', f.body, 'busy'), { code: 'BUSY' });
  f.history.push(f.id, Buffer.from('abcde')); assert.equal(f.get(a.operationId).completionReason, 'OUTPUT_LIMIT');
  assert.equal(f.get(a.operationId).response.byteLength, 3);
  assert.throws(() => f.submit('write', f.body, 'full'), { code: 'CAPACITY_EXCEEDED' });
  time = 10; assert.throws(() => f.operations.byRequest('request'), { code: 'RESULT_EXPIRED' });
  f.history.limits.sessionBytes = 1; f.history.push(f.id, Buffer.from('evicted'));
  assert.throws(() => f.submit('wait-for', { cursor, waitFor: { type: 'text', value: 'x' } }, 'gap'), { code: 'HISTORY_GAP' });
});

test('payload validation preserves explicit CR and rejects malformed binary and fields', () => {
  assert.deepEqual(payloadBytes({ type: 'text', text: '\r' }), Buffer.from([13]));
  assert.deepEqual(payloadBytes({ type: 'bytes', base64: 'AA0K' }), Buffer.from([0, 13, 10]));
  for (const payload of [{ type: 'bytes', base64: 'AB==' }, { type: 'bytes', base64: 'A===' }, { type: 'hex', hex: '0' }, { type: 'text', text: 'a', command: 'x' }]) assert.throws(() => payloadBytes(payload));
});

test('HTTP operation lookup recovers lost POST response and independent write ACL is required', async t => {
  const f = fixture(t), token = 'a'.repeat(64);
  f.control.release(f.lease.leaseId, 'owner');
  const api = createApiServer({ history: f.history, control: f.control, serviceId: 'a', token, groups: ['a'], controlGroups: ['a'], writeGroups: ['a'], port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const client = new ApiClient({ endpoint: info.endpoint, expectedServiceId: 'a', token }); await client.request('capabilities');
  const lease = await client.request(`sessions/${f.id}/leases`, { method: 'POST', body: {}, requestId: 'lease' });
  const body = { ...f.body, leaseId: lease.data.leaseId };
  await client.request(`sessions/${f.id}/write`, { method: 'POST', body, requestId: 'lost-response' }); await tick();
  const recovered = await client.request('requests/lost-response');
  assert.equal(recovered.data.state, 'succeeded'); assert.equal(f.writes.length, 1);
  const repeated = await client.request(`sessions/${f.id}/write`, { method: 'POST', body, requestId: 'lost-response' });
  assert.equal(repeated.data.operationId, recovered.data.operationId); assert.equal(f.writes.length, 1);
  f.history.close(f.id);
  assert.equal((await client.request(`operations/${recovered.data.operationId}`)).data.state, 'succeeded');
  await assert.rejects(client.request('requests/unknown'), { code: 'RESULT_EXPIRED' });
});

test('accepted wait replays historical bytes before new synchronous RX; old prefix cannot be skipped', async t => {
  const f = fixture(t), cursor = (await f.history.read(f.id)).nextCursor;
  f.history.push(f.id, Buffer.from('prefix'));
  const op = f.submit('wait-for', { cursor, waitFor: { type: 'text', value: 'prefix-tail' } });
  f.history.push(f.id, Buffer.from('-tail')); await tick();
  assert.equal(f.get(op.operationId).state, 'succeeded');
});

test('read-only HTTP wait supports cancellation and POST connection loss does not cancel accepted write', async t => {
  const f = fixture(t, { manual: true }), token = 'b'.repeat(64), http = require('node:http');
  f.control.release(f.lease.leaseId, 'owner');
  const api = createApiServer({ history: f.history, control: f.control, groups: ['a'], controlGroups: ['a'], serviceId: 'a', token, port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const client = new ApiClient({ endpoint: info.endpoint, expectedServiceId: 'a', token }); await client.request('capabilities');
  await assert.rejects(client.request(`sessions/${f.id}/write`, { method: 'POST', body: f.body, requestId: 'no-write' }), { code: 'METHOD_NOT_ALLOWED' });
  const cursor = (await f.history.read(f.id)).nextCursor;
  const waiting = await client.request(`sessions/${f.id}/wait-for`, { method: 'POST', body: { cursor, waitFor: { type: 'text', value: 'NEVER' } }, requestId: 'wait' });
  const cancelled = await client.request(`operations/${waiting.data.operationId}/cancel`, { method: 'POST', body: {}, requestId: 'cancel' });
  assert.equal(cancelled.data.state, 'cancelled');
  await assert.rejects(client.request(`sessions/${f.id}/leases`, { method: 'POST', body: {}, requestId: 'cancel' }), { code: 'IDEMPOTENCY_CONFLICT' });
  const writeApi = createApiServer({ history: f.history, control: f.control, groups: ['a'], controlGroups: ['a'], writeGroups: ['a'], serviceId: 'a', token, port: 0 });
  const writeInfo = await writeApi.start(); t.after(() => writeApi.stop());
  const writer = new ApiClient({ endpoint: writeInfo.endpoint, expectedServiceId: 'a', token }); await writer.request('capabilities');
  const lease = await writer.request(`sessions/${f.id}/leases`, { method: 'POST', body: {}, requestId: 'lease' });
  const json = JSON.stringify({ ...f.body, leaseId: lease.data.leaseId });
  await new Promise((resolve, reject) => {
    const req = http.request(writeInfo.endpoint + `/sessions/${f.id}/write`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(json), 'X-Service-Id': 'a', 'X-Server-Instance-Id': writeInfo.serverInstanceId, 'Idempotency-Key': 'dropped' } }, res => { res.destroy(); resolve(); });
    req.on('error', reject); req.end(json);
  });
  assert.equal(f.writes.length, 1); f.callbacks[0](); f.drains[0](); await tick();
  assert.equal((await writer.request('requests/dropped')).data.state, 'succeeded');
});

test('CLI exchange, request recovery, raw wait, timeout and cancel use pinned instance without replay', async t => {
  const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
  const { run } = require('../cli/st');
  const f = fixture(t, { onWrite: (_bytes, h, id) => h.push(id, Buffer.from('OK')) }), token = 'c'.repeat(64);
  f.control.release(f.lease.leaseId, 'owner');
  const api = createApiServer({ history: f.history, control: f.control, groups: ['a'], controlGroups: ['a'], writeGroups: ['a'], serviceId: 'a', token, port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const client = new ApiClient({ endpoint: info.endpoint, expectedServiceId: 'a', token }); await client.request('capabilities');
  const lease = await client.request(`sessions/${f.id}/leases`, { method: 'POST', body: {}, requestId: 'lease' });
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'operation-cli-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const config = path.join(directory, 'targets.json'); fs.writeFileSync(config, JSON.stringify({ targets: { lab: { endpoint: info.endpoint, expectedServiceId: 'a', tokenEnv: 'LAB_TOKEN' } } }));
  let output = ''; const context = { env: { LAB_TOKEN: token }, stdout: { write: text => { output += text; } } };
  const common = ['--config', config, '--target', 'lab', '--instance', info.serverInstanceId];
  await run([...common, 'exchange', '--session', f.id, '--lease', lease.data.leaseId, '--request-id', 'cli-exchange', '--text', 'AT', '--newline', 'crlf', '--expect-text', 'OK', '--wait'], context);
  assert.equal(JSON.parse(output).data.state, 'succeeded'); assert.equal(f.writes[0].toString(), 'AT\r\n');
  output = ''; await run([...common, 'operation', 'find', '--request-id', 'cli-exchange'], context); assert.equal(JSON.parse(output).data.state, 'succeeded'); assert.equal(f.writes.length, 1);
  const cursor = (await f.history.read(f.id)).nextCursor;
  output = ''; await run([...common, 'wait-for', '--session', f.id, '--request-id', 'cli-wait', '--cursor', cursor, '--expect-text', 'NO', '--timeout-ms', '1000'], context);
  const id = JSON.parse(output).data.operationId;
  output = ''; await run([...common, 'operation', 'cancel', '--id', id, '--request-id', 'cli-cancel'], context); assert.equal(JSON.parse(output).data.state, 'cancelled');
  await assert.rejects(run([...common, 'wait-for', '--session', f.id, '--request-id', 'timeout', '--cursor', cursor, '--expect-text', 'NO', '--timeout-ms', '5', '--wait'], context), { code: 'TIMEOUT' });
});

test('API stop ends active work and failed startup releases history/control subscriptions', async t => {
  const f = fixture(t), token = 'd'.repeat(64);
  f.control.release(f.lease.leaseId, 'owner');
  const api = createApiServer({ history: f.history, control: f.control, groups: ['a'], serviceId: 'a', token, port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const client = new ApiClient({ endpoint: info.endpoint, expectedServiceId: 'a', token }); await client.request('capabilities');
  const cursor = (await f.history.read(f.id)).nextCursor;
  const op = await client.request(`sessions/${f.id}/wait-for`, { method: 'POST', body: { cursor, waitFor: { type: 'text', value: 'never' } }, requestId: 'waiting' });
  const observers = f.history.observers.size, listeners = f.control.listeners.size;
  const failed = createApiServer({ history: f.history, control: f.control, groups: ['a'], serviceId: 'a', token, port: api.server.address().port });
  await assert.rejects(failed.start(), { code: 'EADDRINUSE' });
  assert.equal(f.history.observers.size, observers); assert.equal(f.control.listeners.size, listeners);
  await api.stop(); assert.equal(api.operations.get(op.data.operationId).reason, 'SERVICE_STOPPING');
});

test('client wait renews, queries and best-effort cancels without replaying TX', async () => {
  const { waitOperation } = require('../src/remote/operation-client');
  const calls = [], controller = new AbortController();
  const initial = { data: { operationId: 'op', requestId: 'req', terminal: false } };
  const client = { instanceId: 'instance', request: async (route, options) => {
    calls.push([route, options?.method || 'GET']);
    if (route.endsWith('/renew')) controller.abort();
    return { data: { terminal: false } };
  } };
  await assert.rejects(waitOperation(client, initial, { leaseId: 'lease', signal: controller.signal }), error => error.details.operationId === 'op');
  assert.deepEqual(calls, [['leases/lease/renew', 'POST'], ['operations/op/cancel', 'POST']]);
});
