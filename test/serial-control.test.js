'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SerialControl } = require('../src/serial/serial-control');
const { SerialHistory } = require('../src/serial/serial-history');
const { createApiServer } = require('../src/remote/api-server');
const { ApiClient } = require('../src/remote/api-client');

function fixture() {
  let time = 0;
  const writes = [], callbacks = [], events = [];
  const session = { groupId: 'a', sessionId: 1, remoteSessionId: 'rx-1', cleanupComplete: false,
    throughput: { txCurrentBytes: 0 }, port: { isOpen: true, write: (bytes, callback) => { writes.push(bytes.toString()); callbacks.push(callback); } } };
  const control = new SerialControl({ getSession: id => id === 'a' ? session : null, now: () => time, onChange: event => events.push(event) });
  return { control, session, writes, callbacks, events, time: value => { time = value; } };
}
const request = (source = 'terminal', controlGeneration = '0') => ({ groupId: 'a', sessionId: 1, source, controlGeneration });

test('main-process send queue serializes and prevents lease acquisition while writes are pending', async () => {
  const f = fixture();
  const first = f.control.writeLocal(request(), Buffer.from('first'));
  const second = f.control.writeLocal(request(), Buffer.from('second'));
  assert.throws(() => f.control.acquire('a', 'rx-1', {}, 'owner'), { code: 'BUSY' });
  await Promise.resolve(); assert.deepEqual(f.writes, ['first']);
  f.callbacks.shift()(null); assert.equal((await first).ok, true);
  await Promise.resolve(); assert.deepEqual(f.writes, ['first', 'second']);
  f.callbacks.shift()(null); assert.equal((await second).ok, true);
  assert.equal(f.session.throughput.txCurrentBytes, 11);
});

test('all local send sources are blocked during remote control; automation remains paused after release', async () => {
  const f = fixture(), lease = f.control.acquire('a', 'rx-1', { controller: 'agent' }, 'owner');
  for (const source of ['terminal', 'paste', 'selection', 'main-input', 'quick-send', 'auto-send', 'quick-send-trigger']) {
    assert.equal((await f.control.writeLocal(request(source, '1'), Buffer.from('x'))).code, 'CONTROL_REMOTE');
  }
  assert.throws(() => f.control.acquire('a', 'rx-1', {}, 'other'), { code: 'LEASE_CONFLICT' });
  assert.throws(() => f.control.release(lease.leaseId, 'other'), { code: 'LEASE_EXPIRED' });
  f.control.release(lease.leaseId, 'owner');
  assert.equal(f.control.snapshot('a').automationPaused, true);
  assert.equal((await f.control.writeLocal(request('auto-send', '2'), Buffer.from('x'))).code, 'AUTOMATION_PAUSED');
  assert.equal((await f.control.writeLocal(request('terminal', '0'), Buffer.from('x'))).code, 'CONTROL_CHANGED');
  f.control.resumeAutomation('a');
  const sent = f.control.writeLocal(request('auto-send', '2'), Buffer.from('x'));
  await Promise.resolve(); f.callbacks.shift()(null); assert.equal((await sent).ok, true);
});

test('lease expiry, manual takeback and disconnect invalidate old leases without resuming automation', () => {
  const f = fixture();
  const first = f.control.acquire('a', 'rx-1', { ttlMs: 1000 }, 'owner');
  f.time(500); f.control.renew(first.leaseId, 'owner', 1000);
  f.time(1499); assert.equal(f.control.snapshot('a').mode, 'remote');
  f.time(1500); assert.equal(f.control.snapshot('a').mode, 'local');
  assert.throws(() => f.control.renew(first.leaseId, 'owner'), { code: 'LEASE_EXPIRED' });
  const second = f.control.acquire('a', 'rx-1', {}, 'owner');
  f.control.takeLocal('a'); assert.throws(() => f.control.release(second.leaseId, 'owner'), { code: 'LEASE_EXPIRED' });
  const third = f.control.acquire('a', 'rx-1', {}, 'owner');
  f.control.disconnect('a'); f.session.sessionId++; f.session.remoteSessionId = 'rx-2';
  assert.throws(() => f.control.renew(third.leaseId, 'owner'), { code: 'LEASE_EXPIRED' });
  assert.throws(() => f.control.acquire('a', 'rx-1', {}, 'owner'), { code: 'STALE_SESSION' });
  assert.equal(f.control.snapshot('a').automationPaused, true);
});

test('queued writes cannot cross reconnect and submitted disconnect reports uncertain execution', async () => {
  const f = fixture();
  const first = f.control.writeLocal(request(), Buffer.from('1'));
  const second = f.control.writeLocal(request(), Buffer.from('2'));
  await Promise.resolve(); f.control.disconnect('a'); f.session.sessionId++;
  f.callbacks.shift()(null);
  assert.equal((await first).executionUnknown, true);
  assert.equal((await second).code, 'STALE_SERIAL_SESSION'); assert.deepEqual(f.writes, ['1']);
});

test('send queue budgets reject excess queued bytes before port submission', async () => {
  const f = fixture();
  const first = f.control.writeLocal(request(), Buffer.alloc(1024 * 1024));
  assert.equal((await f.control.writeLocal(request(), Buffer.from('x'))).code, 'BUSY');
  await Promise.resolve(); f.callbacks.shift()(new Error('device gone'));
  const result = await first; assert.equal(result.code, 'SERIAL_WRITE_FAILED'); assert.equal(result.executionUnknown, true);
});

test('lease HTTP requires explicit permission, correct instance and repeatable request keys; stop revokes control', async t => {
  const f = fixture(), history = new SerialHistory();
  const id = history.open({ groupId: 'a', portPath: 'COM3' }); f.session.remoteSessionId = id;
  const token = 'a'.repeat(64);
  const api = createApiServer({ history, control: f.control, controlGroups: ['a'], groups: ['a'], serviceId: 'a', token, port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const client = new ApiClient({ endpoint: info.endpoint, expectedServiceId: 'a', target: 'a', token });
  await client.request('capabilities');
  const route = `sessions/${id}/leases`, input = { method: 'POST', body: { controller: 'test' }, requestId: 'acquire-1' };
  const a = await client.request(route, input), b = await client.request(route, input);
  assert.deepEqual(a.data, b.data);
  await assert.rejects(client.request(route, { ...input, body: { controller: 'different' } }), { code: 'IDEMPOTENCY_CONFLICT' });
  await assert.rejects(client.request(route, { ...input, requestId: 'acquire-2' }), { code: 'LEASE_CONFLICT' });
  assert.equal((await client.request('sessions')).data[0].control.mode, 'remote');
  const wrong = await fetch(info.endpoint + '/' + route, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Service-Id': 'a', 'X-Server-Instance-Id': 'old', 'Idempotency-Key': 'wrong' }, body: '{}' });
  assert.equal(wrong.status, 409);
  await assert.rejects(client.request(`sessions/${id}/write`, { ...input, requestId: 'write' }), { code: 'METHOD_NOT_ALLOWED' });
  await api.stop(); assert.equal(f.control.snapshot('a').mode, 'local'); assert.equal(f.control.snapshot('a').automationPaused, true);
});

test('read-only groups cannot acquire control and ended sessions cannot obtain leases', async t => {
  const f = fixture(), history = new SerialHistory();
  const id = history.open({ groupId: 'a', portPath: 'COM3' }); f.session.remoteSessionId = id;
  const token = 'b'.repeat(64), api = createApiServer({ history, control: f.control, groups: ['a'], serviceId: 'a', token, port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const client = new ApiClient({ endpoint: info.endpoint, expectedServiceId: 'a', token });
  await client.request('capabilities');
  await assert.rejects(client.request(`sessions/${id}/leases`, { method: 'POST', body: {}, requestId: '1' }), { code: 'FORBIDDEN' });
  f.session.cleanupComplete = true;
  assert.throws(() => f.control.acquire('a', id, {}, 'owner'), { code: 'SERIAL_NOT_OPEN' });
});

test('CLI control pins instance, deduplicates acquire and supports renew/release', async t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { run } = require('../cli/st');
  const f = fixture(), history = new SerialHistory(), token = 'c'.repeat(64);
  const id = history.open({ groupId: 'a', portPath: 'COM3' }); f.session.remoteSessionId = id;
  const api = createApiServer({ history, control: f.control, controlGroups: ['a'], groups: ['a'], serviceId: 'a', token, port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'control-cli-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const config = path.join(directory, 'targets.json');
  fs.writeFileSync(config, JSON.stringify({ targets: { lab: { endpoint: info.endpoint, expectedServiceId: 'a', tokenEnv: 'LAB_TOKEN' } } }));
  const common = ['--config', config, '--target', 'lab', '--instance', info.serverInstanceId];
  let output = '';
  const context = { env: { LAB_TOKEN: token }, stdout: { write: text => { output += text; } } };
  const acquire = [...common, 'control', 'acquire', '--session', id, '--request-id', 'cli-acquire'];
  await run(acquire, context); const leaseId = JSON.parse(output).data.leaseId;
  output = ''; await run(acquire, context); assert.equal(JSON.parse(output).data.leaseId, leaseId);
  output = ''; await run([...common, 'control', 'renew', '--lease', leaseId, '--request-id', 'cli-renew'], context);
  assert.equal(JSON.parse(output).data.mode, 'remote');
  output = ''; await run([...common, 'control', 'release', '--lease', leaseId, '--request-id', 'cli-release'], context);
  assert.equal(JSON.parse(output).data.mode, 'local');
  const stale = [...acquire]; stale[stale.indexOf('--instance') + 1] = 'previous-instance';
  await assert.rejects(run(stale, context), { code: 'INSTANCE_CHANGED' });
});

test('disconnect resolves an in-flight write even when the port never calls back', async () => {
  const f = fixture();
  const pending = f.control.writeLocal(request(), Buffer.from('x'));
  await Promise.resolve(); f.control.disconnect('a');
  const result = await pending; assert.equal(result.executionUnknown, true);
  f.session.sessionId = 2; f.session.remoteSessionId = 'rx-2';
  const next = f.control.writeLocal({ ...request(), sessionId: 2, controlGeneration: f.control.snapshot('a').generation }, Buffer.from('y'));
  await Promise.resolve(); f.callbacks.at(-1)(null); assert.equal((await next).ok, true);
});
