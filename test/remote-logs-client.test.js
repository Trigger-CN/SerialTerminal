'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { SerialHistory } = require('../src/serial/serial-history');
const { ProjectionHistory } = require('../src/log-codecs/projection-history');
const { createApiServer } = require('../src/remote/api-server');
const { ApiClient } = require('../src/remote/api-client');
const { createMcpTools } = require('../src/remote/mcp-tools');
const { readLogs, LOG_OUTPUT_BYTES, MCP_LOG_PAGE_BYTES } = require('../src/remote/logs-client');
const { run, exitCode } = require('../cli/st');

async function fixture(t, { published = true, limits, now } = {}) {
  const history = new SerialHistory(), projections = new ProjectionHistory({ limits, now });
  const sessionId = history.open({ groupId: 'a' }), otherSession = history.open({ groupId: 'b' }), projectionId = 'codec.projection-1';
  let seq = 0;
  const append = extra => projections.append({ schemaVersion: 1, sessionId, projectionId, eventSeq: String(++seq), runId: 'run', receivedAt: 10,
    kind: 'codec-state', origin: 'host', state: 'ready', ...extra });
  const log = text => append({ kind: 'log', origin: 'device', records: [{ recordIndex: 0, message: text, ending: 'lf' }, { recordIndex: 1, message: 'tail', ending: 'none' }] });
  append();
  projections.append({ schemaVersion: 1, sessionId, projectionId: 'private', eventSeq: '1', kind: 'codec-state', state: 'ready' });
  const token = 'test-token-'.repeat(6), serviceId = 'logs-client-service';
  const api = createApiServer({ history, projectionHistory: projections, logPublications: published ? [{ sessionId, projectionId, policyVersion: 1 }] : [],
    groups: ['a'], serviceId, token, port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'logs-client-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const config = path.join(directory, 'targets.json');
  fs.writeFileSync(config, JSON.stringify({ targets: { lab: { endpoint: info.endpoint, expectedServiceId: serviceId, tokenEnv: 'LAB_TOKEN' } } }));
  const args = ['--config', config, '--target', 'lab', 'logs', 'read', '--session', sessionId, '--projection', projectionId, '--instance', info.serverInstanceId];
  const client = new ApiClient({ target: 'lab', endpoint: info.endpoint, expectedServiceId: serviceId, token });
  const capabilities = (await client.request('capabilities')).data;
  const input = { sessionId, projectionId, serverInstanceId: info.serverInstanceId };
  const cli = async (extra = [], base = args) => {
    let output = ''; await run([...base, ...extra], { env: { LAB_TOKEN: token }, stdout: { write: value => { output += value; } } });
    return { value: JSON.parse(output), text: output };
  };
  return { history, projections, sessionId, otherSession, projectionId, append, log, api, info, token, serviceId, config, args, cli, client, capabilities, input };
}

test('CLI logs requires explicit identities and rejects raw-only options, follow and implicit targets', async t => {
  const f = await fixture(t);
  for (const key of ['--session', '--projection', '--instance']) {
    const args = [...f.args], index = args.indexOf(key); args.splice(index, 2);
    await assert.rejects(f.cli([], args), { code: 'INVALID_ARGUMENT' });
  }
  for (const extra of [['--encoding', 'utf8'], ['--timeout-ms', '1'], ['--max-bytes', '1'], ['--view', 'logs'], ['--format', 'ndjson'], ['--wait'],
    ['--start', 'now', '--cursor', 'c'], ['--max-events', '257'], ['--max-result-bytes', '1023'], ['--max-events', '1', '--max-events', '2']])
    await assert.rejects(f.cli(extra), { code: 'INVALID_ARGUMENT' });
  const noTarget = [...f.args]; noTarget.splice(noTarget.indexOf('--target'), 2);
  await assert.rejects(f.cli([], noTarget), { code: 'TARGET_REQUIRED' });
  const follow = f.args.map(word => word === 'read' ? 'follow' : word);
  await assert.rejects(f.cli([], follow), { code: 'INVALID_ARGUMENT' });
  const output = ['--config', f.config, '--target', 'lab', 'output', 'follow', '--session', f.sessionId, '--view', 'logs', '--format', 'ndjson'];
  await assert.rejects(f.cli([], output), { code: 'INVALID_ARGUMENT' });
});

test('CLI whole-event logs pagination preserves UTF8, escaped controls and explicit completion', async t => {
  const f = await fixture(t); f.log('中文\u001b]52;c;untrusted\u0007\n\\"'); f.log('second');
  let page = await f.cli(['--start', 'earliest', '--max-events', '1']);
  assert.equal(page.value.meta.target, 'lab'); assert.equal(page.value.data.truncated, true); assert(page.text.endsWith('\n'));
  const cursor = page.value.data.nextCursor;
  page = await f.cli(['--cursor', cursor, '--max-events', '1']);
  assert.equal(page.value.data.events[0].records.length, 2); assert.equal(page.value.data.events[0].records[0].message, '中文\u001b]52;c;untrusted\u0007\n\\"');
  assert(!page.text.includes('\u001b')); assert(page.text.includes('\\u001b'));
  assert.deepEqual((await f.cli(['--cursor', cursor, '--max-events', '1'])).value.data.events, page.value.data.events);
  f.append({ state: 'completed' });
  const end = await f.cli(['--cursor', page.value.data.nextCursor]); assert.equal(end.value.data.completed, true);
  assert.deepEqual(end.value.data.events.map(e => e.eventSeq), ['3', '4']);
});

test('client logs stays inside exact HTTP and CLI budgets without clipping or advancing failed reads', async t => {
  const f = await fixture(t); const cursor = (await f.cli()).value.data.nextCursor; f.log('中文'.repeat(300));
  const first = await f.cli(['--cursor', cursor]); const wireBytes = Buffer.byteLength(JSON.stringify({ ...first.value, meta: { apiVersion: 'v1', serviceId: f.serviceId, serverInstanceId: f.info.serverInstanceId } }));
  assert.equal((await f.cli(['--cursor', cursor, '--max-result-bytes', String(wireBytes)])).value.data.events[0].records[0].message, '中文'.repeat(300));
  await assert.rejects(f.cli(['--cursor', cursor, '--max-result-bytes', String(wireBytes - 1)]), { code: 'RESULT_TOO_LARGE' });
  assert.deepEqual((await f.cli(['--cursor', cursor])).value.data.events, first.value.data.events);
  assert(Buffer.byteLength(first.text) <= LOG_OUTPUT_BYTES);
  await assert.rejects(f.cli(['--max-result-bytes', String(LOG_OUTPUT_BYTES)]), { code: 'INVALID_ARGUMENT' });
});

test('client publication denial, wrong session/projection, raw cursor and instance mismatch do not fall back', async t => {
  const f = await fixture(t), denied = await fixture(t, { published: false });
  await assert.rejects(denied.cli(), { code: 'FORBIDDEN' });
  await assert.rejects(readLogs(f.client, f.capabilities, { ...f.input, serverInstanceId: 'old' }), { code: 'INSTANCE_CHANGED' });
  for (const input of [{ projectionId: 'private' }, { sessionId: f.otherSession }, { projectionId: '../bad' }])
    await assert.rejects(readLogs(f.client, f.capabilities, { ...f.input, ...input }), { code: input.sessionId ? 'SESSION_NOT_FOUND' : input.projectionId === 'private' ? 'PROJECTION_NOT_FOUND' : 'INVALID_ARGUMENT' });
  const raw = await f.client.request(`sessions/${f.sessionId}/output`);
  await assert.rejects(f.cli(['--cursor', raw.data.nextCursor]), { code: 'CURSOR_INVALID' });
  assert.equal(exitCode({ code: 'PROJECTION_GAP' }), 4); assert.equal(exitCode({ code: 'PROJECTION_EVENT_TOO_LARGE', status: 413 }), 7);
});

test('CLI exposes gap and oversized successor checkpoints only for explicit caller recovery', async t => {
  const f = await fixture(t, { limits: { projectionEvents: 2 } }); const cursor = (await f.cli()).value.data.nextCursor;
  f.log('a'); f.log('b'); f.log('c');
  let gap; await assert.rejects(f.cli(['--cursor', cursor]), error => { gap = error; return error.code === 'PROJECTION_GAP'; });
  const recovered = await f.cli(['--cursor', gap.details.earliestCursor]); assert.equal(recovered.value.data.events[0].eventSeq, '3');
  const before = (await f.cli()).value.data.nextCursor;
  f.append({ kind: 'diagnostic', code: 'PROJECTION_EVENT_TOO_LARGE', sourceRange: { start: '0', end: '2' } }); f.log('after');
  let large; await assert.rejects(f.cli(['--cursor', before]), error => { large = error; return error.code === 'PROJECTION_EVENT_TOO_LARGE'; });
  await assert.rejects(f.cli(['--cursor', before]), { code: 'PROJECTION_EVENT_TOO_LARGE' });
  assert.equal((await f.cli(['--cursor', large.details.nextCursor])).value.data.events[0].records[0].message, 'after');
});

test('MCP conditionally exposes a distinct read-only logs schema, never enlarging raw/text or write tools', async t => {
  const f = await fixture(t), denied = await fixture(t, { published: false });
  const tools = await createMcpTools(f.client), old = await createMcpTools(denied.client); t.after(() => tools.close()); t.after(() => old.close());
  assert(!old.has('serial_read_logs')); assert(!tools.has('serial_write')); assert(!tools.has('serial_acquire_control'));
  const definition = tools.list().find(tool => tool.name === 'serial_read_logs');
  assert.equal(definition.annotations.readOnlyHint, true); assert.equal(definition.inputSchema.properties.maxResultBytes.maximum, MCP_LOG_PAGE_BYTES);
  assert.deepEqual(definition.inputSchema.required, ['sessionId', 'serverInstanceId', 'projectionId']);
  assert.deepEqual(tools.list().find(tool => tool.name === 'serial_read_output').inputSchema.properties.view.enum, ['raw', 'text']);
  for (const extra of [{ timeoutMs: 1 }, { encoding: 'utf8' }, { maxResultBytes: MCP_LOG_PAGE_BYTES + 1 }, { serverInstanceId: 'old' }]) {
    const result = await tools.call('serial_read_logs', { ...f.input, ...extra });
    assert(result.isError); assert.equal(result.structuredContent.error.code, extra.serverInstanceId ? 'INSTANCE_CHANGED' : 'INVALID_ARGUMENT');
  }
  const missing = { ...f.input }; delete missing.projectionId;
  assert.equal((await tools.call('serial_read_logs', missing)).structuredContent.error.code, 'INVALID_ARGUMENT');
  f.log('中文\u001b'); const page = await tools.call('serial_read_logs', { ...f.input, start: 'earliest' });
  assert.equal(page.isError, false); assert.deepEqual(JSON.parse(page.content[0].text), page.structuredContent);
  assert(Buffer.byteLength(JSON.stringify({ jsonrpc: '2.0', id: 'x'.repeat(100), result: page })) + 1 <= LOG_OUTPUT_BYTES);
});

test('MCP propagates explicit gap/oversized errors, does not advance or cross projections', async t => {
  const f = await fixture(t, { limits: { projectionEvents: 1 } }), tools = await createMcpTools(f.client); t.after(() => tools.close());
  const cursor = (await tools.call('serial_read_logs', f.input)).structuredContent.data.nextCursor;
  f.log('a'); f.log('b');
  const gap = await tools.call('serial_read_logs', { ...f.input, cursor }); assert.equal(gap.structuredContent.error.code, 'PROJECTION_GAP');
  const page = await tools.call('serial_read_logs', { ...f.input, cursor: gap.structuredContent.error.details.earliestCursor });
  assert.equal(page.structuredContent.data.events[0].records[0].message, 'b');
  const next = page.structuredContent.data.nextCursor; f.append({ kind: 'diagnostic', code: 'PROJECTION_EVENT_TOO_LARGE' });
  assert.equal((await tools.call('serial_read_logs', { ...f.input, cursor: next })).structuredContent.error.code, 'PROJECTION_EVENT_TOO_LARGE');
  assert.equal((await tools.call('serial_read_logs', { ...f.input, projectionId: 'private' })).structuredContent.error.code, 'PROJECTION_NOT_FOUND');
});

test('MCP bounds actual escaped double representation without truncating the original HTTP page', async t => {
  const f = await fixture(t); for (let i = 0; i < 14; i++) f.log('\\"\u001b中文'.repeat(1500));
  const tools = await createMcpTools(f.client); t.after(() => tools.close());
  const result = await tools.call('serial_read_logs', { ...f.input, start: 'earliest', maxResultBytes: MCP_LOG_PAGE_BYTES });
  assert.equal(result.isError, false); assert(result.structuredContent.data.truncated);
  assert(Buffer.byteLength(JSON.stringify(result)) + 1024 <= LOG_OUTPUT_BYTES);
  for (const event of result.structuredContent.data.events.filter(e => e.kind === 'log')) assert.equal(event.records[0].message, '\\"\u001b中文'.repeat(1500));
  f.client.target = 'x'.repeat(400000);
  const large = await tools.call('serial_read_logs', { ...f.input, start: 'earliest', maxResultBytes: MCP_LOG_PAGE_BYTES });
  assert.equal(large.isError, true); assert.equal(large.structuredContent.error.code, 'RESULT_TOO_LARGE');
  assert(Buffer.byteLength(JSON.stringify(large)) + 1024 <= LOG_OUTPUT_BYTES);
});

test('logs reject unsupported capability policy and malformed or oversized response pages', async t => {
  const f = await fixture(t); const page = await readLogs(f.client, f.capabilities, { ...f.input, start: 'earliest' });
  for (const change of [{ logPolicyVersion: 2 }, { views: ['raw'] }, { views: 'logs' }, { logLimits: {} }])
    await assert.rejects(readLogs(f.client, { ...f.capabilities, ...change }, f.input), { code: 'INVALID_RESPONSE' });
  const client = { instanceId: f.info.serverInstanceId, target: 'lab', request: async () => ({ ...page, data: { ...page.data, projectionId: 'wrong' } }) };
  await assert.rejects(readLogs(client, f.capabilities, f.input), { code: 'INVALID_RESPONSE' });
  client.request = async () => ({ ...page, padding: 'x'.repeat(10000) });
  await assert.rejects(readLogs(client, f.capabilities, { ...f.input, maxResultBytes: 1024 }), { code: 'RESPONSE_TOO_LARGE' });
});

test('client reserves exact target and newline overhead below the CLI line limit', async t => {
  const f = await fixture(t); let query;
  const client = { target: 'lab', instanceId: f.info.serverInstanceId, request: async (_route, options) => {
    query = options.query;
    return { ok: true, data: { ...f.input, policyVersion: 1, view: 'logs', events: [], projectionState: { ...f.input, policyVersion: 1 }, nextCursor: 'c', truncated: false, completed: false }, meta: { target: 'lab' } };
  } };
  await readLogs(client, f.capabilities, f.input);
  assert.equal(query.maxResultBytes, 131072);
  const maximum = LOG_OUTPUT_BYTES - (Buffer.byteLength(JSON.stringify({ target: 'lab' })) - 1) - 1;
  await readLogs(client, f.capabilities, { ...f.input, maxResultBytes: maximum }); assert.equal(query.maxResultBytes, maximum);
  await assert.rejects(readLogs(client, f.capabilities, { ...f.input, maxResultBytes: maximum + 1 }), { code: 'INVALID_ARGUMENT' });
});

test('logs cancellation aborts the current HTTP GET without any retry or mutation', async t => {
  const f = await fixture(t); let calls = 0, seen;
  const client = { instanceId: f.info.serverInstanceId, request: (_route, options) => { calls++; seen = options; return new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })); } };
  const controller = new AbortController(), pending = readLogs(client, f.capabilities, f.input, { signal: controller.signal }); controller.abort();
  await assert.rejects(pending, /aborted/); assert.equal(calls, 1); assert.equal(seen.method, undefined); assert.equal(seen.query.view, 'logs');
});

function childResult(child, input) {
  return new Promise((resolve, reject) => {
    let stdout = '', stderr = ''; const timer = setTimeout(() => { child.kill(); reject(new Error('child timeout')); }, 10000);
    child.stdout.on('data', bytes => { stdout += bytes; }); child.stderr.on('data', bytes => { stderr += bytes; }); child.once('error', reject);
    child.once('close', code => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    child.stdin.end(input);
  });
}

test('real CLI and stdio MCP subprocesses read published logs with clean JSON output', async t => {
  const f = await fixture(t); f.log('设备\u001b输出');
  const cli = await childResult(spawn(process.execPath, [path.join(__dirname, '../cli/st.js'), ...f.args, '--start', 'earliest'], { env: { ...process.env, LAB_TOKEN: f.token }, stdio: ['pipe', 'pipe', 'pipe'] }), '');
  assert.equal(cli.code, 0, cli.stderr); assert.equal(cli.stderr, ''); assert.equal(JSON.parse(cli.stdout).data.events[1].records[0].message, '设备\u001b输出');
  const child = spawn(process.execPath, [path.join(__dirname, '../cli/st.js'), '--config', f.config, '--target', 'lab', 'mcp', 'serve', '--stdio'], { env: { ...process.env, LAB_TOKEN: f.token }, stdio: ['pipe', 'pipe', 'pipe'] });
  const messages = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'serial_read_logs', arguments: { ...f.input, start: 'earliest' } } }
  ];
  let text = '', errors = ''; child.stdout.on('data', bytes => { text += bytes; if (text.split('\n').some(line => { try { return JSON.parse(line).id === 3; } catch { return false; } })) child.stdin.end(); });
  child.stderr.on('data', bytes => { errors += bytes; });
  const finished = new Promise((resolve, reject) => { const timer = setTimeout(() => { child.kill(); reject(new Error('MCP timeout')); }, 10000); child.once('error', reject); child.once('close', code => { clearTimeout(timer); resolve(code); }); });
  child.stdin.write(messages.map(item => JSON.stringify(item)).join('\n') + '\n');
  assert.equal(await finished, 0, errors); assert.equal(errors, '');
  const replies = text.trim().split('\n').map(line => JSON.parse(line));
  assert(replies.find(reply => reply.id === 2).result.tools.some(tool => tool.name === 'serial_read_logs'));
  assert.equal(replies.find(reply => reply.id === 3).result.structuredContent.data.events[1].records[0].message, '设备\u001b输出');
});

test('service identity mismatch and an API restart remain explicit client failures', async t => {
  const f = await fixture(t), client = new ApiClient({ target: 'wrong', endpoint: f.info.endpoint, expectedServiceId: 'wrong', token: f.token });
  await assert.rejects(client.request('capabilities'), { code: 'SERVICE_ID_MISMATCH' });
  await f.api.stop();
  const api = createApiServer({ history: f.history, projectionHistory: f.projections, logPublications: [{ sessionId: f.sessionId, projectionId: f.projectionId, policyVersion: 1 }], groups: ['a'], serviceId: f.serviceId, token: f.token, port: new URL(f.info.endpoint).port * 1 });
  await api.start(); t.after(() => api.stop());
  await assert.rejects(readLogs(f.client, f.capabilities, f.input), { code: 'INSTANCE_CHANGED' });
  await assert.rejects(f.cli(), { code: 'INSTANCE_CHANGED' });
});
