'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { AuditJournal } = require('../src/remote/audit-journal');
const { SerialHistory } = require('../src/serial/serial-history');
const { SerialControl } = require('../src/serial/serial-control');
const { createApiServer } = require('../src/remote/api-server');
const { ApiClient } = require('../src/remote/api-client');
const { createMcpTools } = require('../src/remote/mcp-tools');
const { run, exitCode } = require('../cli/st');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, { manual = false, auditLimits, writable = true } = {}) {
  const history = new SerialHistory(), sessions = new Map(), writes = [], callbacks = [], drains = [];
  for (const groupId of ['a', 'private']) {
    const id = history.open({ groupId, portPath: groupId === 'a' ? 'COM3' : 'SECRET_PORT_PATH' });
    sessions.set(groupId, { groupId, sessionId: 1, remoteSessionId: id, cleanupComplete: false, throughput: { txCurrentBytes: 0 },
      port: { isOpen: true, write(bytes, cb) { writes.push(Buffer.from(bytes)); callbacks.push(cb); if (!manual) cb(); },
        drain(cb) { drains.push(cb); if (!manual) cb(); } } });
  }
  const control = new SerialControl({ getSession: groupId => sessions.get(groupId) });
  const token = 'secret-token-'.repeat(6);
  const api = createApiServer({ history, control, serviceId: 'audit-test', token, groups: ['a'],
    controlGroups: ['a'], writeGroups: writable ? ['a'] : [], port: 0, auditLimits });
  const info = await api.start();
  t.after(async () => { await api.stop(); for (const group of sessions.keys()) control.disconnect(group); });
  const client = new ApiClient({ target: 'lab', endpoint: info.endpoint, expectedServiceId: 'audit-test', token });
  await client.request('capabilities');
  const sessionId = sessions.get('a').remoteSessionId;
  const post = (route, body, requestId) => client.request(route, { method: 'POST', body, requestId });
  const acquire = () => post(`sessions/${sessionId}/leases`, { controller: 'SECRET_CONTROLLER' }, 'acquire');
  const read = async () => (await client.request('audit', { query: { start: 'earliest' } })).data.events;
  return { history, sessions, sessionId, control, token, api, info, client, writes, callbacks, drains, post, acquire, read };
}

test('audit pagination is repeatable, precise, bounded and independent of raw cursors', () => {
  const journal = new AuditJournal(); journal.seq = 9007199254740995n;
  const now = journal.read().nextCursor;
  journal.append('service', { action: 'started', token: 'SECRET', leaseId: 'SECRET', response: 'SECRET', message: 'SECRET' });
  journal.append('request', { action: 'write', requestId: 'request', payload: 'SECRET', principal: 'shared-token' });
  const page = journal.read({ cursor: now, maxEvents: 1 });
  assert.equal(page.events[0].seq, '9007199254740996'); assert.equal(page.truncated, true);
  assert.deepEqual(journal.read({ cursor: now, maxEvents: 1 }).events, page.events);
  assert.equal(journal.read({ cursor: page.nextCursor }).events[0].requestId, 'request');
  assert(!JSON.stringify(journal.read({ start: 'earliest' })).includes('SECRET'));
  assert.throws(() => new AuditJournal().read({ cursor: now }), { code: 'CURSOR_INVALID' });
  assert.throws(() => journal.read({ cursor: now, start: 'earliest' }), { code: 'INVALID_ARGUMENT' });
  for (const input of [{ maxEvents: 257 }, { maxEvents: 0 }, { endpoint: 'SECRET' }, { start: 'wrong' }]) assert.throws(() => journal.read(input), { code: 'INVALID_ARGUMENT' });
  assert(Object.isFrozen(page.events[0]));
});

test('audit eviction reports a gap and expiry/cursor metadata have independent budgets', () => {
  let time = 0;
  const journal = new AuditJournal({ now: () => time, limits: { events: 2, retentionMs: 10, cursorRetentionMs: 20, cursors: 3 } });
  const cursor = journal.read().nextCursor;
  for (let i = 0; i < 3; i++) journal.append('service', { action: 'started' });
  assert.equal(journal.events.length, 2);
  let earliest;
  assert.throws(() => journal.read({ cursor }), error => { earliest = error.details.earliestCursor; return error.code === 'AUDIT_GAP'; });
  assert.equal(journal.read({ cursor: earliest }).events[0].seq, '2');
  const next = journal.read().nextCursor;
  time = 10;
  assert.throws(() => journal.read({ cursor: earliest }), { code: 'AUDIT_GAP' });
  assert.equal(journal.read({ cursor: next }).events.length, 0);
  time = 20; assert.throws(() => journal.read({ cursor: next }), { code: 'CURSOR_INVALID' });
  assert(journal.cursors.size <= 3); assert.equal(journal.bytes, 0);
});

test('audit byte and page budgets keep complete events and cursor capacity evicts explicitly', () => {
  const journal = new AuditJournal({ limits: { totalBytes: 2000, cursors: 2, pageBytes: 600 } });
  const old = journal.read().nextCursor;
  for (let i = 0; i < 30; i++) journal.append('request', { action: 'write', requestId: 'r' + i, payloadBytes: 20 });
  assert(journal.bytes <= 2000); assert(journal.events.length < 30);
  let page = journal.read({ start: 'earliest' }), events = [...page.events];
  assert(page.truncated); assert(Buffer.byteLength(JSON.stringify(page)) <= 600);
  while (page.truncated) { page = journal.read({ cursor: page.nextCursor }); events.push(...page.events); }
  assert.equal(events.length, journal.events.length); assert.equal(new Set(events.map(e => e.seq)).size, events.length);
  assert.throws(() => journal.read({ cursor: old }), { code: 'CURSOR_INVALID' });
});

test('HTTP audit correlates deduplication, rejection, control and write evidence without content/secrets', async t => {
  const f = await fixture(t), lease = await f.acquire(), leaseId = lease.data.leaseId;
  const body = { leaseId, payload: { type: 'text', text: 'SECRET_TX' } };
  const accepted = await f.post(`sessions/${f.sessionId}/write`, body, 'write-1'); await tick();
  await f.post(`sessions/${f.sessionId}/write`, body, 'write-1');
  await assert.rejects(f.post(`sessions/${f.sessionId}/write`, { ...body, payload: { type: 'text', text: 'SECRET_OTHER' } }, 'write-1'), { code: 'IDEMPOTENCY_CONFLICT' });
  await f.post(`leases/${leaseId}/renew`, { ttlMs: 30000 }, 'renew');
  f.control.takeLocal('a'); f.control.resumeAutomation('a');
  const events = await f.read(), correlated = events.filter(e => e.operationId === accepted.data.operationId);
  assert.deepEqual(correlated.filter(e => e.type === 'operation').map(e => e.state), ['accepted', 'running', 'succeeded']);
  assert.deepEqual(correlated.filter(e => e.type === 'write' && e.writeStage && e.outcome !== 'settled').map(e => e.writeStage), ['submitted', 'write_callback', 'drained']);
  assert(correlated.some(e => e.payloadSha256 === createHash('sha256').update('SECRET_TX').digest('hex')));
  assert(events.some(e => e.type === 'request' && e.outcome === 'replayed'));
  assert(events.some(e => e.code === 'IDEMPOTENCY_CONFLICT' && e.outcome === 'rejected'));
  assert(events.some(e => e.action === 'taken-local' && e.principal === 'local'));
  assert(events.some(e => e.action === 'automation-resumed'));
  assert.equal(f.writes.length, 1);
  const text = JSON.stringify(events);
  for (const secret of [f.token, leaseId, 'SECRET_TX', 'SECRET_OTHER', 'SECRET_CONTROLLER']) assert(!text.includes(secret));
});

test('cancelled operation stays frozen while audit records late physical write settlement', async t => {
  const f = await fixture(t, { manual: true }), lease = await f.acquire();
  const a = await f.post(`sessions/${f.sessionId}/write`, { leaseId: lease.data.leaseId, payload: { type: 'text', text: 'SAFE' } }, 'late');
  await tick();
  await f.post(`operations/${a.data.operationId}/cancel`, {}, 'cancel');
  const frozen = (await f.client.request(`operations/${a.data.operationId}`)).data;
  assert.equal(frozen.state, 'cancelled'); assert.equal(frozen.writeStage, 'submitted');
  f.callbacks[0](); f.drains[0](); await tick();
  assert.deepEqual((await f.client.request(`operations/${a.data.operationId}`)).data, frozen);
  const events = (await f.read()).filter(e => e.operationId === a.data.operationId);
  assert(events.some(e => e.type === 'write' && e.writeStage === 'drained' && e.operationTerminal));
  assert(events.some(e => e.type === 'write' && e.outcome === 'settled' && e.bytesWritten === 4));
  assert.equal(events.filter(e => e.type === 'operation' && e.operationTerminal).length, 1);
});

test('audit scopes controls to authorized groups, rejects unauthenticated reads and does not audit GETs', async t => {
  const f = await fixture(t, { writable: false });
  const hidden = f.sessions.get('private').remoteSessionId;
  const secretLease = f.control.acquire('private', hidden, {}, 'private-owner'); f.control.takeLocal('private');
  const before = f.api.audit.seq;
  const response = await fetch(f.info.endpoint + '/audit'); assert.equal(response.status, 401);
  await f.read(); await f.read(); assert.equal(f.api.audit.seq, before);
  await assert.rejects(f.post(`sessions/${hidden}/leases`, {}, 'hidden'), { code: 'SESSION_NOT_FOUND' });
  await assert.rejects(f.post(`sessions/${f.sessionId}/write`, { secret: 'SECRET_BODY' }, 'denied'), { code: 'METHOD_NOT_ALLOWED' });
  const events = await f.read(), text = JSON.stringify(events);
  for (const secret of [hidden, secretLease.leaseId, 'private', 'SECRET_PORT_PATH', 'SECRET_BODY']) assert(!text.includes(secret));
  assert(events.some(e => e.code === 'METHOD_NOT_ALLOWED'));
  await assert.rejects(f.client.request('audit', { query: { unknown: 'value' } }), { code: 'INVALID_ARGUMENT' });
  const duplicate = await fetch(f.info.endpoint + '/audit?start=now&start=earliest', { headers: { Authorization: `Bearer ${f.token}` } });
  assert.equal(duplicate.status, 400);
});

test('audit lifecycle and request failures remain independent of operation retention', async t => {
  const f = await fixture(t), lease = await f.acquire();
  await assert.rejects(f.post(`leases/${lease.data.leaseId}/renew`, { ttlMs: 1, token: 'SECRET' }, 'bad'), { code: 'INVALID_ARGUMENT' });
  await f.api.stop();
  const old = f.api.audit.read({ start: 'earliest' });
  assert(old.events.some(e => e.action === 'started')); assert(old.events.some(e => e.action === 'stopped'));
  assert(old.events.some(e => e.action === 'service-stopped')); assert(old.events.some(e => e.code === 'INVALID_ARGUMENT'));
  const next = createApiServer({ history: f.history, control: f.control, serviceId: 'audit-test', token: f.token, groups: ['a'], port: 0 });
  await next.start(); t.after(() => next.stop());
  assert.throws(() => next.audit.read({ cursor: old.nextCursor }), { code: 'CURSOR_INVALID' });
  assert.equal(f.history.get(f.sessionId).connected, true);
});

test('CLI and MCP read audit from a pinned instance with bounded arguments and no mutations', async t => {
  const f = await fixture(t), directory = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-cli-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const config = path.join(directory, 'targets.json');
  fs.writeFileSync(config, JSON.stringify({ targets: { lab: { endpoint: f.info.endpoint, expectedServiceId: 'audit-test', tokenEnv: 'LAB_TOKEN' } } }));
  let output = ''; const context = { env: { LAB_TOKEN: f.token }, stdout: { write: text => { output += text; } } };
  const args = ['--config', config, '--target', 'lab', 'audit', 'read'];
  await assert.rejects(run(args, context), { code: 'INVALID_ARGUMENT' });
  await assert.rejects(run([...args, '--instance', 'old'], context), { code: 'INSTANCE_CHANGED' });
  await run([...args, '--instance', f.info.serverInstanceId, '--start', 'earliest', '--max-events', '1'], context);
  const result = JSON.parse(output); assert.equal(result.meta.target, 'lab'); assert.equal(result.data.events[0].action, 'started');
  const tools = await createMcpTools(f.client); t.after(() => tools.close());
  assert(tools.has('serial_read_audit'));
  const ok = await tools.call('serial_read_audit', { serverInstanceId: f.info.serverInstanceId, start: 'earliest', maxEvents: 1 });
  assert.equal(ok.isError, false); assert.equal(ok.structuredContent.data.events[0].action, 'started');
  assert.equal((await tools.call('serial_read_audit', { serverInstanceId: 'old' })).structuredContent.error.code, 'INSTANCE_CHANGED');
  assert.equal((await tools.call('serial_read_audit', { serverInstanceId: f.info.serverInstanceId, maxEvents: 257 })).structuredContent.error.code, 'INVALID_ARGUMENT');
  assert.equal(f.writes.length, 0); assert.equal(exitCode({ code: 'AUDIT_GAP' }), 4);
});

test('MCP keeps audit tool hidden for older services without the declared feature', async () => {
  const tools = await createMcpTools({ request: async () => ({ data: { apiVersion: 'v1', features: { read: true }, views: ['raw', 'text'] } }) });
  assert(!tools.has('serial_read_audit')); await tools.close();
});


test('audit records failed writes, lease expiry, release and disconnect using safe evidence', async t => {
  const f = await fixture(t, { manual: true }), lease = await f.acquire();
  const op = await f.post(`sessions/${f.sessionId}/write`, { leaseId: lease.data.leaseId, payload: { type: 'text', text: 'SAFE' } }, 'error-write');
  await tick(); f.callbacks[0](new Error('SECRET_DRIVER_MESSAGE')); await tick();
  assert.equal((await f.client.request(`operations/${op.data.operationId}`)).data.state, 'indeterminate');
  const entry = f.control.leases.get(lease.data.leaseId); entry.state.lease.deadline = -1;
  f.control.snapshot('a');
  let acquired = await f.post(`sessions/${f.sessionId}/leases`, {}, 'again');
  await f.post(`leases/${acquired.data.leaseId}/release`, {}, 'release');
  await f.post(`sessions/${f.sessionId}/leases`, {}, 'last'); f.control.disconnect('a');
  const events = await f.read();
  assert(events.some(e => e.type === 'write' && e.outcome === 'settled' && e.code === 'SERIAL_WRITE_FAILED' && e.bytesWritten === null));
  assert(events.some(e => e.type === 'operation' && e.code === 'SERIAL_WRITE_FAILED' && e.executionUnknown));
  for (const action of ['expired', 'released', 'disconnected']) assert(events.some(e => e.type === 'control' && e.action === action));
  assert(!JSON.stringify(events).includes('SECRET_DRIVER_MESSAGE'));
});

test('HTTP audit propagates explicit gaps and stale-instance mutation rejection without executing', async t => {
  const f = await fixture(t, { auditLimits: { events: 2 } });
  const cursor = (await f.client.request('audit')).data.nextCursor;
  const headers = { Authorization: `Bearer ${f.token}`, 'Content-Type': 'application/json',
    'X-Service-Id': 'audit-test', 'X-Server-Instance-Id': 'old', 'Idempotency-Key': 'stale' };
  const denied = await fetch(f.info.endpoint + `/sessions/${f.sessionId}/leases`, { method: 'POST', headers, body: '{}' });
  assert.equal(denied.status, 409);
  assert((await f.read()).some(e => e.code === 'INSTANCE_CHANGED' && e.requestId === 'stale'));
  const lease = await f.acquire(); await f.post(`leases/${lease.data.leaseId}/release`, {}, 'release');
  let earliest;
  await assert.rejects(f.client.request('audit', { query: { cursor } }), error => { earliest = error.details.earliestCursor; return error.code === 'AUDIT_GAP'; });
  assert((await f.client.request('audit', { query: { cursor: earliest } })).data.events.length > 0);
  const raw = (await f.history.read(f.sessionId)).nextCursor;
  await assert.rejects(f.client.request('audit', { query: { cursor: raw } }), { code: 'CURSOR_INVALID' });
  assert.equal(f.writes.length, 0);
});


test('concurrent and repeated API stop calls share completion and record one shutdown', async t => {
  const f = await fixture(t);
  let closed = false;
  f.api.server.once('close', () => { closed = true; });
  const first = f.api.stop(), second = f.api.stop();
  assert.equal(second, first);
  await Promise.all([first, second]);
  assert.equal(closed, true); assert.equal(f.api.server.listening, false);
  assert.equal(f.api.stop(), first);
  const events = f.api.audit.read({ start: 'earliest' }).events;
  assert.equal(events.filter(e => e.type === 'service' && e.action === 'stopped').length, 1);
});

test('rejected foreign-owner lease changes do not correlate its group or session into audit', async t => {
  const f = await fixture(t);
  const lease = f.control.acquire('a', f.sessionId, { controller: 'FOREIGN_CONTROLLER' }, 'foreign-owner');
  for (const action of ['renew', 'release']) {
    await assert.rejects(f.post(`leases/${lease.leaseId}/${action}`, action === 'renew' ? { ttlMs: 30000 } : {}, `foreign-${action}`), { code: 'LEASE_EXPIRED' });
  }
  const events = await f.read(), changes = events.filter(e => e.type === 'request');
  assert.equal(changes.length, 2);
  for (const event of changes) {
    assert.equal(event.outcome, 'rejected'); assert.equal(event.code, 'LEASE_EXPIRED');
    assert.equal(event.groupId, undefined); assert.equal(event.sessionId, undefined);
  }
  assert.equal(events.filter(e => e.type === 'control').length, 0);
  assert.equal(f.control.leases.get(lease.leaseId).state.lease.owner, 'foreign-owner');
  for (const secret of [f.sessionId, lease.leaseId, 'FOREIGN_CONTROLLER', 'foreign-owner']) assert(!JSON.stringify(events).includes(secret));
});
