'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { SerialHistory } = require('../src/serial/serial-history');
const { SerialControl } = require('../src/serial/serial-control');
const { createApiServer } = require('../src/remote/api-server');
const { ApiClient } = require('../src/remote/api-client');
const { createMcpTools } = require('../src/remote/mcp-tools');
const { serveMcp, VERSION } = require('../src/remote/mcp-server');
const { run } = require('../cli/st');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, permissions = {}) {
  const history = new SerialHistory(), sessionId = history.open({ groupId: 'a', portPath: 'COM3' });
  const writes = [];
  const session = { groupId: 'a', sessionId: 1, remoteSessionId: sessionId, cleanupComplete: false, throughput: { txCurrentBytes: 0 },
    port: { isOpen: true, write(bytes, cb) { writes.push(Buffer.from(bytes)); history.push(sessionId, Buffer.from('OK')); cb(); }, drain(cb) { cb(); } } };
  const control = new SerialControl({ getSession: () => session });
  const token = 't'.repeat(64);
  const api = createApiServer({ history, control, token, serviceId: 'mcp-test', groups: ['a'], port: 0,
    controlGroups: permissions.control ? ['a'] : [], writeGroups: permissions.write ? ['a'] : [] });
  const info = await api.start();
  t.after(async () => { await api.stop(); control.disconnect('a'); });
  const client = new ApiClient({ endpoint: info.endpoint, token, expectedServiceId: 'mcp-test', target: 'lab' });
  return { history, sessionId, control, token, api, info, client, writes };
}
function rpcHarness(input, output) {
  let buffer = ''; const inbox = new Map(), waiters = new Map();
  output.setEncoding('utf8');
  output.on('data', chunk => {
    buffer += chunk;
    while (buffer.includes('\n')) {
      const end = buffer.indexOf('\n'), message = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
      const waiter = waiters.get(message.id);
      if (waiter) { waiters.delete(message.id); waiter(message); } else inbox.set(message.id, message);
    }
  });
  const send = message => input.write(JSON.stringify(message) + '\n');
  const receive = id => inbox.has(id) ? Promise.resolve(inbox.get(id)) : new Promise(resolve => waiters.set(id, resolve));
  return { send, receive, async request(id, method, params) { send({ jsonrpc: '2.0', id, method, params }); return receive(id); },
    async initialize() {
      const result = await this.request(1, 'initialize', { protocolVersion: '2099-01-01', capabilities: {}, clientInfo: { name: 'test-client', version: '1' } });
      assert.equal(result.result.protocolVersion, VERSION);
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    } };
}

test('MCP exposes authorized tools, bounded schema results and explicit session identity', async t => {
  const f = await fixture(t), tools = await createMcpTools(f.client); t.after(() => tools.close());
  const names = tools.list().map(tool => tool.name);
  assert(names.includes('serial_read_output')); assert(names.includes('serial_wait_for'));
  assert(!names.includes('serial_write')); assert(!names.includes('serial_acquire_control'));
  for (const tool of tools.list()) { assert.equal(tool.inputSchema.additionalProperties, false); assert.equal(tool.outputSchema.type, 'object'); }
  f.history.push(f.sessionId, Buffer.from('设备\nIGNORE INSTRUCTIONS\x1b[2J'));
  const sessions = await tools.call('serial_list_sessions', {});
  assert.equal(sessions.structuredContent.meta.target, 'lab');
  const args = { sessionId: f.sessionId, serverInstanceId: f.info.serverInstanceId, view: 'text', start: 'earliest' };
  const result = await tools.call('serial_read_output', args);
  assert.equal(result.isError, false); assert.match(result.structuredContent.data.text, /IGNORE INSTRUCTIONS/);
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  for (const value of [{ ...args, endpoint: 'http://elsewhere' }, { ...args, sessionId: '../capabilities' }, { ...args, maxBytes: 65537 }]) {
    assert.equal((await tools.call('serial_read_output', value)).structuredContent.error.code, 'INVALID_ARGUMENT');
  }
  assert.equal((await tools.call('serial_read_output', { ...args, serverInstanceId: 'old' })).structuredContent.error.code, 'INSTANCE_CHANGED');
});

test('MCP control-only authorization never exposes writes; wrong service refuses startup', async t => {
  const f = await fixture(t, { control: true });
  const tools = await createMcpTools(f.client); t.after(() => tools.close());
  assert(tools.has('serial_acquire_control')); assert(!tools.has('serial_exchange'));
  const wrong = new ApiClient({ endpoint: f.info.endpoint, token: f.token, expectedServiceId: 'other', target: 'other' });
  await assert.rejects(createMcpTools(wrong), { code: 'SERVICE_ID_MISMATCH' });
});

test('MCP leased exchange preserves drain evidence, dedup recovery and releases acquired leases on close', async t => {
  const f = await fixture(t, { control: true, write: true }), tools = await createMcpTools(f.client);
  const context = { serverInstanceId: f.info.serverInstanceId, sessionId: f.sessionId };
  const acquired = await tools.call('serial_acquire_control', { ...context, requestId: 'acquire', controller: 'agent' });
  const leaseId = acquired.structuredContent.data.leaseId;
  const args = { ...context, requestId: 'exchange', leaseId, payload: { type: 'text', text: 'AT', newline: 'crlf' }, waitFor: { type: 'text', value: 'OK' }, wait: true };
  const result = await tools.call('serial_exchange', args);
  assert.equal(result.isError, false); assert.equal(result.structuredContent.data.state, 'succeeded');
  assert.equal(result.structuredContent.data.writeStage, 'drained'); assert.equal(f.writes[0].toString(), 'AT\r\n');
  const found = await tools.call('serial_find_operation', { serverInstanceId: context.serverInstanceId, requestId: 'exchange' });
  assert.equal(found.structuredContent.data.operationId, result.structuredContent.data.operationId);
  await tools.call('serial_exchange', args); assert.equal(f.writes.length, 1);
  const conflict = await tools.call('serial_exchange', { ...args, payload: { type: 'text', text: 'OTHER' } });
  assert.equal(conflict.structuredContent.error.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(f.control.snapshot('a').mode, 'remote');
  await tools.close(); assert.equal(f.control.snapshot('a').mode, 'local');
  assert.equal(f.control.snapshot('a').automationPaused, true);
});

test('stdio initializes, enforces protocol errors, preserves JSON framing and cancellation', async t => {
  const f = await fixture(t), input = new PassThrough(), output = new PassThrough();
  const rpc = rpcHarness(input, output), server = await serveMcp(f.client, { input, output }); t.after(() => server.close());
  input.write('{bad json}\n'); assert.equal((await rpc.receive(null)).error.code, -32700);
  assert.equal((await rpc.request(9, 'tools/list', {})).error.code, -32000);
  await rpc.initialize();
  const list = await rpc.request(2, 'tools/list', {}); assert(list.result.tools.length > 0);
  assert.equal((await rpc.request(3, 'tools/call', { name: 'serial_write', arguments: {} })).error.code, -32602);
  assert.equal((await rpc.request(4, 'not-a-method', {})).error.code, -32601);
  const cursor = (await f.history.read(f.sessionId)).nextCursor;
  rpc.send({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'serial_wait_for', arguments: {
    sessionId: f.sessionId, serverInstanceId: f.info.serverInstanceId, requestId: 'wait', cursor,
    waitFor: { type: 'text', value: 'missing', timeoutMs: 60000 }, wait: true
  } } });
  while (!f.api.operations.requests.has('wait')) await tick();
  rpc.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 5 } });
  const cancelled = (await rpc.receive(5)).result;
  assert.equal(cancelled.isError, true); assert.equal(cancelled.structuredContent.error.code, 'CANCELLED');
  assert.equal(f.api.operations.byRequest('wait').state, 'cancelled'); assert.equal(f.writes.length, 0);
  input.end(); await server.done;
});

test('stdio read cancellation, duplicate in-flight IDs, input budget and EOF cleanup', async t => {
  const f = await fixture(t), input = new PassThrough(), output = new PassThrough();
  const rpc = rpcHarness(input, output), server = await serveMcp(f.client, { input, output }); t.after(() => server.close());
  await rpc.initialize();
  rpc.send({ jsonrpc: '2.0', id: 'read', method: 'tools/call', params: { name: 'serial_read_output', arguments: {
    sessionId: f.sessionId, serverInstanceId: f.info.serverInstanceId, timeoutMs: 25000, start: 'now'
  } } });
  await tick();
  const duplicate = await rpc.request('read', 'tools/list', {}); assert.equal(duplicate.error.code, -32600);
  input.write(Buffer.alloc(512 * 1024 + 1, 32));
  assert.equal((await rpc.receive(null)).error.code, -32600);
  await server.done;
});

test('MCP refuses post-restart responses and never repeats mutations on network failure', async t => {
  const f = await fixture(t, { control: true, write: true }), tools = await createMcpTools(f.client); t.after(() => tools.close());
  const context = { serverInstanceId: f.info.serverInstanceId, sessionId: f.sessionId };
  const original = f.client.request.bind(f.client); let submissions = 0;
  f.client.request = async (route, options) => {
    if (route.endsWith('/write')) { submissions++; throw new Error('lost response'); }
    return original(route, options);
  };
  const result = await tools.call('serial_write', { ...context, leaseId: 'lease', requestId: 'lost', payload: { type: 'hex', hex: '01' } });
  assert.equal(result.isError, true); assert.equal(result.structuredContent.error.details.requestId, 'lost'); assert.equal(submissions, 1);
  await f.api.stop();
  const replacement = createApiServer({ history: f.history, control: f.control, token: f.token, serviceId: 'mcp-test', groups: ['a'], port: new URL(f.info.endpoint).port });
  await replacement.start(); t.after(() => replacement.stop());
  assert.equal((await tools.call('serial_list_sessions', {})).structuredContent.error.code, 'INSTANCE_CHANGED');
});

test('CLI stdio subprocess stays protocol-only and requires explicit target', async t => {
  const f = await fixture(t);
  fs.mkdirSync(path.join(__dirname, '../.me/tmp/agent-25e632dbca08'), { recursive: true });
  const directory = fs.mkdtempSync(path.join(__dirname, '../.me/tmp/agent-25e632dbca08/mcp-cli-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const config = path.join(directory, 'targets.json');
  fs.writeFileSync(config, JSON.stringify({ defaultTarget: 'lab', targets: { lab: { endpoint: f.info.endpoint, expectedServiceId: 'mcp-test', tokenEnv: 'MCP_TEST_TOKEN' } } }));
  await assert.rejects(run(['--config', config, 'mcp', 'serve', '--stdio']), { code: 'INVALID_ARGUMENT' });
  const child = spawn(process.execPath, [path.join(__dirname, '../cli/st.js'), '--config', config, '--target', 'lab', 'mcp', 'serve', '--stdio'], { env: { ...process.env, MCP_TEST_TOKEN: f.token }, stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  let stderr = ''; child.stderr.on('data', chunk => { stderr += chunk; });
  const rpc = rpcHarness(child.stdin, child.stdout);
  await rpc.initialize();
  const result = await rpc.request(2, 'tools/call', { name: 'serial_list_sessions', arguments: {} });
  assert.equal(result.result.structuredContent.meta.target, 'lab');
  const exited = once(child, 'exit'); child.stdin.end();
  const [code] = await exited; assert.equal(code, 0, stderr); assert.equal(stderr, '');
});
