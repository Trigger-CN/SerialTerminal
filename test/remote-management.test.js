'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { SerialSessionService } = require('../src/serial/serial-session-service');
const { SerialHistory } = require('../src/serial/serial-history');
const { createApiServer } = require('../src/remote/api-server');
const { ApiClient } = require('../src/remote/api-client');
const { createMcpTools } = require('../src/remote/mcp-tools');
const { ManagementService } = require('../src/remote/management-service');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, { manage = true, control = true } = {}) {
  const history = new SerialHistory(), ports = [], lifecycle = [];
  class Port extends EventEmitter {
    constructor(options) { super(); this.options = options; ports.push(this); this.isOpen = false; }
    open(cb) { this.opened = () => { this.isOpen = true; cb(); }; if (!this.deferred) queueMicrotask(this.opened); }
    close(cb) { this.isOpen = false; this.emit('close'); cb?.(); }
    write(_data, cb) { cb(); }
    drain(cb) { cb(); }
  }
  const serial = new SerialSessionService({ history, createPort: options => new Port(options),
    decoder: { start: async () => {}, push: () => {}, finish: async () => {} },
    onRemoteState: (session, state) => lifecycle.push([session.groupId, state, session.connectionSessionId]) });
  const config = [{ id: 'a', title: 'Device', portPath: 'COM3', serialOptions: { baudRate: '921600' } }];
  const api = createApiServer({ history, control: serial.control, serialService: serial,
    listPorts: async () => [{ path: 'COM3', manufacturer: 'Vendor' }, { path: 'COM_PRIVATE', serialNumber: 'secret' }],
    managementConfig: config, manageGroups: manage ? ['a'] : [], controlGroups: control ? ['a'] : [],
    token: 'x'.repeat(64), serviceId: 'manage-test', groups: ['a'], port: 0 });
  const info = await api.start();
  const client = new ApiClient({ endpoint: info.endpoint, expectedServiceId: 'manage-test', token: 'x'.repeat(64), target: 'lab' });
  await client.request('capabilities');
  t.after(async () => { await api.stop(); for (const s of serial.sessions.values()) serial.disconnect(s.groupId); await Promise.allSettled([...serial.sessions.values()].map(s => s.decoderDrain)); });
  const group = async () => (await client.request('groups')).data[0];
  const submit = async (action, body, key = action) => (await client.request(`groups/a/${action}`, { method: 'POST', body, requestId: key })).data;
  const settle = async op => {
    for (let i = 0; i < 50; i++) { const value = (await client.request(`operations/${op.operationId}`)).data; if (value.physicalSettled) return value; await tick(); }
    throw new Error('management did not settle');
  };
  const open = async () => settle(await submit('open', { stateToken: (await group()).stateToken }));
  const lease = async sessionId => (await client.request(`sessions/${sessionId}/leases`, { method: 'POST', body: {}, requestId: 'lease-' + sessionId })).data.leaseId;
  return { history, serial, ports, lifecycle, api, client, info, group, submit, settle, open, lease, config };
}

test('management is separately authorized and reveals only fixed approved ports', async t => {
  const f = await fixture(t, { manage: false });
  assert.equal((await f.client.request('capabilities')).data.features.manage, false);
  await assert.rejects(f.client.request('groups'), { code: 'FORBIDDEN' });
  await assert.rejects(f.submit('open', {}), { code: 'FORBIDDEN' });
  const tools = await createMcpTools(f.client); t.after(() => tools.close()); assert(!tools.has('serial_open_port'));
  assert.throws(() => createApiServer({ history: f.history, control: f.serial.control, serialService: f.serial,
    listPorts: async () => [], managementConfig: f.config, manageGroups: ['a'], groups: ['a'], serviceId: 'x', token: 'x'.repeat(64) }), { code: 'INVALID_ARGUMENT' });
  const g = await fixture(t);
  assert.deepEqual((await g.client.request('ports')).data, [{ groupId: 'a', portPath: 'COM3', present: true, busy: false, manufacturer: 'Vendor' }]);
  g.config[0].portPath = 'COM_PRIVATE'; assert.equal((await g.group()).allowedPortPath, 'COM3');
  await assert.rejects(g.client.request('groups/private/open', { method: 'POST', requestId: 'private', body: {} }), { code: 'GROUP_NOT_FOUND' });
});

test('open/configure/close share physical ownership, preserve history and support request recovery', async t => {
  const f = await fixture(t), first = await f.group();
  const body = { stateToken: first.stateToken, serialOptions: { baudRate: 115200 } };
  const opened = await f.settle(await f.submit('open', body)); assert.equal(opened.state, 'succeeded');
  const oldId = opened.result.sessionId; assert(oldId); assert.equal(f.ports[0].options.baudRate, 115200);
  assert.equal(f.serial.control.snapshot('a').automationPaused, true);
  assert.deepEqual(f.lifecycle.map(e => e[1]), ['connecting', 'connected']);
  f.ports[0].emit('data', Buffer.from('boot>'));
  assert.equal((await f.client.request(`sessions/${oldId}/output`, { query: { view: 'text', start: 'earliest' } })).data.text, 'boot>');
  assert.equal((await f.submit('open', body)).operationId, opened.operationId); assert.equal(f.ports.length, 1);
  assert.equal((await f.client.request('requests/open')).data.operationId, opened.operationId);
  await assert.rejects(f.submit('open', { ...body, serialOptions: { baudRate: 230400 } }), { code: 'IDEMPOTENCY_CONFLICT' });
  const leaseId = await f.lease(oldId), state = await f.group();
  const input = { stateToken: state.stateToken, sessionId: oldId, leaseId, serialOptions: { baudRate: 460800 } };
  const configured = await f.settle(await f.submit('configure', input)); assert.equal(configured.state, 'succeeded');
  assert.notEqual(configured.result.sessionId, oldId); assert.equal(f.ports[1].options.baudRate, 460800);
  assert.equal(f.history.get(oldId).connected, false); assert(!f.serial.control.leases.has(leaseId));
  assert.equal((await f.submit('configure', input)).operationId, configured.operationId);
  assert.equal(f.serial.control.snapshot('a').automationPaused, true);
  const fresh = await f.group(), newLease = await f.lease(fresh.sessionId);
  const closed = await f.settle(await f.submit('close', { stateToken: fresh.stateToken, sessionId: fresh.sessionId, leaseId: newLease }));
  assert.equal(closed.state, 'succeeded'); assert.equal((await f.group()).state, 'closed');
  assert.equal(f.serial.claims.size(), 0); assert.equal(f.ports.length, 2);
  const audit = (await f.client.request('audit', { query: { start: 'earliest' } })).data.events;
  assert(audit.some(e => e.type === 'management' && e.action === 'configure' && e.state === 'succeeded'));
  assert(!JSON.stringify(audit).includes('COM3')); assert(!JSON.stringify(audit).includes(leaseId));
});

test('stale state, invalid parameters, missing leases and cross-kind request keys cannot mutate', async t => {
  const f = await fixture(t), initial = await f.group();
  await f.serial.connect({ groupId: 'a', path: 'COM3', baudRate: 9600 });
  await assert.rejects(f.submit('open', { stateToken: initial.stateToken }), { code: 'GROUP_STATE_CHANGED' });
  const state = await f.group(), leaseId = await f.lease(state.sessionId);
  for (const serialOptions of [{ baudRate: 0 }, { baudRate: '115200' }, { baudRate: 999999999 }, { dataBits: 9 }, { stopBits: 3 }, { parity: 'bad' }, { path: 'COM_PRIVATE' }]) {
    await assert.rejects(f.submit('configure', { stateToken: state.stateToken, sessionId: state.sessionId, leaseId, serialOptions }, 'invalid'), { code: 'INVALID_ARGUMENT' });
  }
  await assert.rejects(f.submit('close', { stateToken: state.stateToken, sessionId: state.sessionId, leaseId: 'missing' }), { code: 'LEASE_EXPIRED' });
  f.serial.control.takeLocal('a');
  await assert.rejects(f.submit('close', { stateToken: state.stateToken, sessionId: state.sessionId, leaseId }), { code: 'LEASE_EXPIRED' });
  assert.equal(f.ports.length, 1); assert(f.ports[0].isOpen);
});

test('cancellation fences late open, blocks local reconnect and retains unsettled operation evidence', async t => {
  const f = await fixture(t), create = f.serial.createPort;
  f.serial.createPort = options => { const port = create(options); port.deferred = true; return port; };
  const op = await f.submit('open', { stateToken: (await f.group()).stateToken });
  await tick(); assert.equal(f.ports.length, 1);
  await assert.rejects(f.serial.connect({ groupId: 'a', path: 'COM3', baudRate: 9600 }), /management/);
  const cancelled = await f.client.request(`operations/${op.operationId}/cancel`, { method: 'POST', body: {}, requestId: 'cancel' });
  assert.equal(cancelled.data.state, 'indeterminate'); assert.equal(cancelled.data.physicalSettled, false);
  assert.equal((await f.group()).state, 'managing');
  f.ports[0].opened(); const ended = await f.settle(op);
  assert.notEqual(ended.state, 'succeeded'); assert.equal(ended.physicalSettled, true); assert(!f.ports[0].isOpen);
  assert.equal(f.lifecycle.some(e => e[1] === 'connected'), false);
  assert.equal((await f.group()).state, 'closed');
});

test('configure waits for old decoder drain; stop cannot later open another port', async t => {
  const f = await fixture(t), opened = await f.open(), sessionId = opened.result.sessionId;
  const leaseId = await f.lease(sessionId), state = await f.group();
  let release; const draining = new Promise(resolve => { release = resolve; });
  f.serial.decoder.finish = () => draining;
  const op = await f.submit('configure', { stateToken: state.stateToken, sessionId, leaseId, serialOptions: { baudRate: 921600 } });
  await tick(); assert.equal(f.history.get(sessionId).connected, false); assert.equal(f.ports.length, 1);
  f.api.management.stop(); release(); await tick(); await tick();
  const ended = f.api.management.snapshot(f.api.management.get(op.operationId));
  assert.notEqual(ended.state, 'succeeded'); assert.equal(ended.physicalSettled, true); assert.equal(f.ports.length, 1);
});

test('MCP exposes explicit management schemas and a low-call-count open then capture workflow', async t => {
  const f = await fixture(t), tools = await createMcpTools(f.client); t.after(() => tools.close());
  const names = tools.list().map(t => t.name);
  for (const name of ['serial_list_groups', 'serial_list_ports', 'serial_open_port', 'serial_close_port', 'serial_configure_port', 'serial_capture']) assert(names.includes(name));
  const group = (await tools.call('serial_list_groups', {})).structuredContent.data[0];
  const context = { serverInstanceId: f.info.serverInstanceId };
  const opened = await tools.call('serial_open_port', { ...context, groupId: 'a', stateToken: group.stateToken, requestId: 'mcp-open', wait: true });
  assert.equal(opened.isError, false);
  const sessionId = opened.structuredContent.data.result.sessionId;
  f.ports[0].emit('data', Buffer.from('设备\n\x1b[2J'));
  const sample = await tools.call('serial_capture', { ...context, sessionId, start: 'earliest', durationMs: 0 });
  assert.equal(sample.isError, false); assert.equal(sample.structuredContent.data.text, '设备\n\x1b[2J');
  assert(sample.structuredContent.data.nextCursor); assert.equal(sample.structuredContent.data.stats.sourceBytes, 11);
  const bad = await tools.call('serial_open_port', { ...context, groupId: 'a', stateToken: group.stateToken, requestId: 'bad', path: 'COM_PRIVATE' });
  assert.equal(bad.structuredContent.error.code, 'INVALID_ARGUMENT');
});


test('GUI takeback cancels opening management and close failure retains live connection ownership', async t => {
  const f = await fixture(t), create = f.serial.createPort;
  f.serial.createPort = options => { const port = create(options); port.deferred = true; return port; };
  const op = await f.submit('open', { stateToken: (await f.group()).stateToken }); await tick();
  f.serial.control.takeLocal('a'); f.ports[0].opened();
  const cancelled = await f.settle(op); assert.notEqual(cancelled.state, 'succeeded'); assert(!f.ports[0].isOpen);
  f.serial.createPort = create;
  const opened = await f.settle(await f.submit('open', { stateToken: (await f.group()).stateToken }, 'second-open'));
  const sessionId = opened.result.sessionId, leaseId = await f.lease(sessionId), group = await f.group();
  const port = f.ports[1], close = port.close; port.close = cb => cb(new Error('driver detail /private/path'));
  const failed = await f.settle(await f.submit('close', { stateToken: group.stateToken, sessionId, leaseId }));
  assert.equal(failed.state, 'failed'); assert.equal(failed.executionUnknown, true); assert.equal(failed.physicalSettled, true);
  assert(port.isOpen); assert.equal(f.serial.claims.ownerOf('COM3'), 'a');
  assert(!JSON.stringify(failed).includes('/private/path')); port.close = close;
});

test('unsettled TX blocks management; another group and local state fences remain independent', async t => {
  const f = await fixture(t), opened = await f.open(), sessionId = opened.result.sessionId;
  const leaseId = await f.lease(sessionId), group = await f.group();
  const state = f.serial.control.state(f.serial.get('a')); state.pending = 1;
  const failed = await f.settle(await f.submit('configure', { stateToken: group.stateToken, sessionId, leaseId, serialOptions: { baudRate: 230400 } }));
  assert.equal(failed.state, 'failed'); assert.equal(f.ports.length, 1); assert(f.ports[0].isOpen); state.pending = 0;
  f.serial.control.takeLocal('a'); f.serial.get('a').remoteManagement = { cancel() {} };
  assert.throws(() => f.serial.control.resumeAutomation('a'), { code: 'BUSY' });
  assert.equal(f.serial.control.snapshot('a').automationPaused, true);
  f.serial.get('a').remoteManagement = null;
  await f.serial.connect({ groupId: 'b', path: 'COM_OTHER', baudRate: 9600 });
  assert.equal(f.ports.length, 2); assert.equal((await f.client.request('sessions')).data.length, 1);
});

test('management keys are isolated from lease/write keys and identical configuration replay does not reconnect', async t => {
  const f = await fixture(t), group = await f.group();
  const opened = await f.settle(await f.submit('open', { stateToken: group.stateToken }, 'shared-key'));
  await assert.rejects(f.client.request(`sessions/${opened.result.sessionId}/leases`, { method: 'POST', requestId: 'shared-key', body: {} }), { code: 'IDEMPOTENCY_CONFLICT' });
  const leaseId = await f.lease(opened.result.sessionId), state = await f.group();
  await assert.rejects(f.submit('close', { stateToken: state.stateToken, sessionId: state.sessionId, leaseId }, 'lease-' + state.sessionId), { code: 'IDEMPOTENCY_CONFLICT' });
  assert.equal(f.ports.length, 1);
});


test('real stdio MCP subprocess opens approved port, captures text, reconfigures and closes', async t => {
  const { spawn } = require('node:child_process');
  const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
  const f = await fixture(t);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'manage-mcp-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const config = path.join(directory, 'targets.json');
  fs.writeFileSync(config, JSON.stringify({ targets: { lab: { endpoint: f.info.endpoint, expectedServiceId: 'manage-test', tokenEnv: 'MANAGE_TEST_TOKEN' } } }));
  const child = spawn(process.execPath, [path.join(__dirname, '../cli/st.js'), '--config', config, '--target', 'lab', 'mcp', 'serve', '--stdio'], {
    env: { ...process.env, MANAGE_TEST_TOKEN: 'x'.repeat(64) }, stdio: ['pipe', 'pipe', 'pipe']
  });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  let buffer = '', stderr = '', sequence = 0;
  const waiting = new Map(); child.stderr.on('data', bytes => { stderr += bytes; });
  child.stdout.on('data', bytes => {
    buffer += bytes;
    while (buffer.includes('\n')) {
      const end = buffer.indexOf('\n'), message = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
      const waiter = waiting.get(message.id); if (waiter) { clearTimeout(waiter.timer); waiting.delete(message.id); waiter.resolve(message); }
    }
  });
  const send = value => child.stdin.write(JSON.stringify(value) + '\n');
  const request = (method, params) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => reject(new Error('stdio response timed out: ' + method)), 5000);
    waiting.set(id, { resolve, timer }); send({ jsonrpc: '2.0', id, method, params });
  });
  const call = async (name, args = {}) => {
    const message = await request('tools/call', { name, arguments: args });
    assert(!message.error, JSON.stringify(message)); assert.equal(message.result.isError, false, JSON.stringify(message));
    return message.result.structuredContent;
  };
  await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'integration', version: '1' } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const groups = await call('serial_list_groups'), context = { serverInstanceId: groups.meta.serverInstanceId };
  const first = groups.data[0];
  const opened = await call('serial_open_port', { ...context, groupId: first.groupId, stateToken: first.stateToken, requestId: 'stdio-open', wait: true });
  const sessionId = opened.data.result.sessionId; f.ports[0].emit('data', Buffer.from('stdio log>'));
  const captured = await call('serial_capture', { ...context, sessionId, start: 'earliest', durationMs: 0 });
  assert.equal(captured.data.text, 'stdio log>');
  const lease = await call('serial_acquire_control', { ...context, sessionId, requestId: 'stdio-lease' });
  const current = (await call('serial_list_groups')).data[0];
  const changed = await call('serial_configure_port', { ...context, groupId: 'a', sessionId, stateToken: current.stateToken, leaseId: lease.data.leaseId,
    serialOptions: { baudRate: 115200 }, requestId: 'stdio-configure', wait: true });
  assert.notEqual(changed.data.result.sessionId, sessionId);
  const next = (await call('serial_list_groups')).data[0];
  const newLease = await call('serial_acquire_control', { ...context, sessionId: next.sessionId, requestId: 'stdio-lease-2' });
  await call('serial_close_port', { ...context, groupId: 'a', sessionId: next.sessionId, stateToken: next.stateToken, leaseId: newLease.data.leaseId, requestId: 'stdio-close', wait: true });
  const exit = new Promise(resolve => child.once('close', resolve)); child.stdin.end();
  assert.equal(await exit, 0); assert.equal(stderr, ''); assert.equal(buffer, ''); assert.equal(waiting.size, 0);
});

test('cancelled management submission recovers its original receipt and attempts cancellation without replay', async () => {
  const abort = new AbortController(), calls = [];
  const client = { instanceId: 'i', request: async (route, options) => {
    calls.push([route, options]);
    if (route === 'capabilities') return { data: { apiVersion: 'v1', features: { manage: true }, views: ['raw', 'text'], manageGroups: ['a'] } };
    if (route === 'groups/a/open') { abort.abort(); throw Object.assign(new Error('response lost'), { code: 'NETWORK_ERROR' }); }
    if (route === 'requests/original-request') return { data: { operationId: 'original-operation' } };
    if (route === 'operations/original-operation/cancel') return { data: { state: 'indeterminate' } };
    assert.fail('unexpected route: ' + route);
  } };
  const tools = await createMcpTools(client);
  const result = await tools.call('serial_open_port', { serverInstanceId: 'i', groupId: 'a', stateToken: 'state', requestId: 'original-request' }, abort.signal);
  assert.equal(result.isError, true); assert.equal(result.structuredContent.error.code, 'CANCELLED');
  assert.equal(result.structuredContent.error.details.operationId, 'original-operation');
  assert.equal(result.structuredContent.error.details.requestId, 'original-request');
  assert.deepEqual(calls.map(([route]) => route), ['capabilities', 'groups/a/open', 'requests/original-request', 'operations/original-operation/cancel']);
  assert.equal(calls[3][1].signal, undefined); assert.notEqual(calls[3][1].requestId, 'original-request');
  await tools.close();
});
