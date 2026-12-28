'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SerialHistory } = require('../src/serial/serial-history');
const { createApiServer } = require('../src/remote/api-server');
const { ApiClient } = require('../src/remote/api-client');
const { capture, CAPTURE_LIMITS } = require('../src/remote/capture-client');
const { createMcpTools } = require('../src/remote/mcp-tools');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, limits) {
  const history = new SerialHistory({ limits }), sessionId = history.open({ groupId: 'a', portPath: 'COM8' });
  const api = createApiServer({ history, serviceId: 'capture-test', token: 'x'.repeat(64), groups: ['a'], port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const client = new ApiClient({ endpoint: info.endpoint, expectedServiceId: 'capture-test', token: 'x'.repeat(64), target: 'lab' });
  const capabilities = (await client.request('capabilities')).data;
  const context = { sessionId, serverInstanceId: info.serverInstanceId };
  return { history, sessionId, api, info, client, capabilities, context };
}

test('capture collapses many source chunks/pages into compact text and preserves exact continuation', async t => {
  const f = await fixture(t);
  for (let i = 0; i < 600; i++) f.history.push(f.sessionId, Buffer.from('中\n'));
  const result = await capture(f.client, f.capabilities, { ...f.context, start: 'earliest', durationMs: 0, maxBytes: 65536 });
  assert.equal(result.data.text, '中\n'.repeat(600)); assert.equal(result.data.stats.pages, 3);
  assert.equal(result.data.stats.sourceBytes, 2400); assert.equal(result.data.hasMore, false);
  assert.deepEqual(result.data.sourceRange, { startByteOffset: '0', endByteOffset: '2400' });
  assert.equal(result.data.stopReason, 'snapshot'); assert(!Object.hasOwn(result.data, 'records'));
  assert(Number.isSafeInteger(result.data.stats.firstReceivedAt));
  assert(result.data.stats.lastReceivedAt >= result.data.stats.firstReceivedAt);
  f.history.push(f.sessionId, Buffer.from('next>'));
  const next = await capture(f.client, f.capabilities, { ...f.context, cursor: result.data.nextCursor, durationMs: 0 });
  assert.equal(next.data.text, 'next>');
  assert.deepEqual(next.data.sourceRange, { startByteOffset: '2400', endByteOffset: '2405' });
});

test('bounded capture waits for new data without newline and returns limits and repeatable raw cursor', async t => {
  const f = await fixture(t);
  const source = await f.history.read(f.sessionId, { start: 'now' });
  const pending = capture(f.client, f.capabilities, { ...f.context, view: 'raw', cursor: source.nextCursor, maxBytes: 3, durationMs: 200 });
  await tick(); f.history.push(f.sessionId, Buffer.from([0, 0xff, 0x1b, 0x04]));
  const result = await pending;
  assert.deepEqual(Buffer.from(result.data.base64, 'base64'), Buffer.from([0, 0xff, 0x1b]));
  assert.equal(result.data.stopReason, 'limit'); assert.equal(result.data.hasMore, true);
  const replay = await capture(f.client, f.capabilities, { ...f.context, view: 'raw', cursor: source.nextCursor, maxBytes: 3, durationMs: 0 });
  assert.equal(replay.data.base64, result.data.base64);
  const rest = await capture(f.client, f.capabilities, { ...f.context, view: 'raw', cursor: result.data.nextCursor, durationMs: 0 });
  assert.equal(Buffer.from(rest.data.base64, 'base64')[0], 4);
});

test('capture handles split UTF8 and completed session without inventing empty output success', async t => {
  const f = await fixture(t), bytes = Buffer.from('设备>');
  f.history.push(f.sessionId, bytes.subarray(0, 1));
  const first = await capture(f.client, f.capabilities, { ...f.context, start: 'earliest', durationMs: 0 });
  assert.equal(first.data.text, ''); assert.equal(first.data.stats.sourceBytes, 1);
  assert.deepEqual(first.data.sourceRange, { startByteOffset: '0', endByteOffset: '1' });
  f.history.push(f.sessionId, bytes.subarray(1)); f.history.close(f.sessionId);
  const result = await capture(f.client, f.capabilities, { ...f.context, cursor: first.data.nextCursor, durationMs: 0 });
  assert.equal(result.data.text, '设备>'); assert.equal(result.data.stopReason, 'completed'); assert.equal(result.data.completed, true);
  assert.deepEqual(result.data.sourceRange, { startByteOffset: '1', endByteOffset: String(bytes.length) });
});

test('capture rejects unsupported options, identities, projections and mixed cursor/start', async t => {
  const f = await fixture(t);
  for (const extra of [{ view: 'auto' }, { view: 'raw', encoding: 'utf8' }, { projectionId: 'guess' }, { cursor: 'a', start: 'now' }, { durationMs: 20001 }, { maxBytes: 65537 }, { maxEvents: 1 }, { follow: true }]) {
    await assert.rejects(capture(f.client, f.capabilities, { ...f.context, ...extra }), { code: 'INVALID_ARGUMENT' });
  }
  await assert.rejects(capture(f.client, f.capabilities, { ...f.context, serverInstanceId: 'old' }), { code: 'INSTANCE_CHANGED' });
  await assert.rejects(capture(f.client, f.capabilities, { ...f.context, view: 'logs' }), { code: 'INVALID_ARGUMENT' });
});

test('history gaps and cancellation are errors with continuation evidence, never silent partial success', async t => {
  const f = await fixture(t, { sessionBytes: 2 });
  const start = await f.history.read(f.sessionId, { view: 'text' }); f.history.push(f.sessionId, Buffer.from('lost'));
  await assert.rejects(capture(f.client, f.capabilities, { ...f.context, cursor: start.nextCursor, durationMs: 0 }), { code: 'HISTORY_GAP' });
  const abort = new AbortController();
  const pending = capture(f.client, f.capabilities, { ...f.context, durationMs: 1000 }, abort.signal);
  abort.abort(); await assert.rejects(pending);
  await tick(); assert.equal(f.history.waiters.size, 0);
});

test('capture output budget does not advance beyond returned text and final MCP framing stays bounded', async t => {
  const f = await fixture(t);
  f.history.push(f.sessionId, Buffer.alloc(65536, 0));
  const tools = await createMcpTools(f.client); t.after(() => tools.close());
  const result = await tools.call('serial_capture', { ...f.context, start: 'earliest', durationMs: 0, maxBytes: 65536 });
  assert.equal(result.isError, false); assert.equal(result.structuredContent.data.stopReason, 'output_limit');
  assert(Buffer.byteLength(JSON.stringify(result.structuredContent)) <= CAPTURE_LIMITS.resultBytes);
  assert(Buffer.byteLength(JSON.stringify(result)) + 1024 <= 1024 * 1024);
  const accepted = result.structuredContent.data.stats.sourceBytes;
  assert.equal(result.structuredContent.data.text.length, accepted);
  assert.deepEqual(result.structuredContent.data.sourceRange, { startByteOffset: '0', endByteOffset: String(accepted) });
  let previous = accepted, cursor = result.structuredContent.data.nextCursor;
  while (previous < 65536) {
    const rest = await capture(f.client, f.capabilities, { ...f.context, cursor, durationMs: 0, maxBytes: 65536 });
    assert(rest.data.stats.sourceBytes > 0);
    assert.equal(rest.data.text.length, rest.data.stats.sourceBytes);
    assert.equal(rest.data.sourceRange.startByteOffset, String(previous));
    previous += rest.data.stats.sourceBytes; cursor = rest.data.nextCursor;
    assert.equal(rest.data.sourceRange.endByteOffset, String(previous));
  }
  assert.equal(previous, 65536);
});

test('capture invalid external response is not presented as a valid observation', async () => {
  const capabilities = { views: ['text'] }, client = { instanceId: 'i', request: async () => ({ data: { sessionId: 'other' } }) };
  await assert.rejects(capture(client, capabilities, { sessionId: 's', serverInstanceId: 'i', durationMs: 0 }), { code: 'INVALID_RESPONSE' });
});


test('decoded capture requires explicit approved projection and preserves whole events and pagination', async t => {
  const { ProjectionHistory } = require('../src/log-codecs/projection-history');
  const history = new SerialHistory(), projectionHistory = new ProjectionHistory();
  const sessionId = history.open({ groupId: 'a' }), projectionId = 'capture-projection';
  let seq = 0;
  const append = extra => projectionHistory.append({ schemaVersion: 1, sessionId, projectionId, eventSeq: String(++seq),
    origin: 'host', kind: 'codec-state', state: 'ready', ...extra });
  append();
  for (let i = 0; i < 130; i++) append({ kind: 'log', origin: 'device', records: [{ recordIndex: 0, message: '日志' + i, ending: 'lf' }] });
  const api = createApiServer({ history, projectionHistory, logPublications: [{ sessionId, projectionId, policyVersion: 1 }], groups: ['a'], serviceId: 'logs-capture', token: 'x'.repeat(64), port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const client = new ApiClient({ endpoint: info.endpoint, expectedServiceId: 'logs-capture', token: 'x'.repeat(64), target: 'lab' });
  const capabilities = (await client.request('capabilities')).data;
  const context = { sessionId, serverInstanceId: info.serverInstanceId, view: 'logs', projectionId, durationMs: 0, start: 'earliest' };
  await assert.rejects(capture(client, capabilities, { ...context, projectionId: undefined }), { code: 'INVALID_ARGUMENT' });
  const first = await capture(client, capabilities, { ...context, maxEvents: 120 });
  assert.equal(first.data.events.length, 120); assert.equal(first.data.stats.pages, 2); assert.equal(first.data.stopReason, 'limit');
  assert.equal(first.data.sourceRange, null);
  assert.equal(first.data.hasMore, true); assert.equal(first.data.events[119].records[0].message, '日志118');
  const next = await capture(client, capabilities, { ...context, start: undefined, cursor: first.data.nextCursor });
  assert.equal(next.data.events.length, 11); assert.equal(next.data.events[0].records[0].message, '日志119');
  await assert.rejects(capture(client, capabilities, { ...context, projectionId: 'private' }), { code: 'PROJECTION_NOT_FOUND' });
});


test('failed multi-page capture never offers an advanced cursor for data that was not returned', async () => {
  let calls = 0;
  const client = { instanceId: 'i', request: async () => {
    if (++calls === 2) throw Object.assign(new Error('link ended'), { code: 'NETWORK_ERROR' });
    return { ok: true, meta: { serverInstanceId: 'i' }, data: { sessionId: 's', view: 'text', nextCursor: 'advanced', text: 'not returned',
      records: [{ byteOffset: '0', byteLength: 12, receivedAt: 123 }], completed: false, truncated: true } };
  } };
  await assert.rejects(capture(client, { views: ['text'] }, { sessionId: 's', serverInstanceId: 'i', cursor: 'original', durationMs: 0 }), error => {
    assert.equal(error.code, 'NETWORK_ERROR'); assert.equal(error.details.resumeFromCursor, 'original');
    assert.equal(error.details.partialDataReturned, false); assert.equal(error.details.nextCursor, undefined); assert.equal(error.details.observedBytes, 12); return true;
  });
});

test('capture refuses an oversized first page even when the caller supplied a cursor', async () => {
  const client = { instanceId: 'i', request: async () => ({ ok: true, meta: { padding: 'x'.repeat(100000) },
    data: { sessionId: 's', view: 'text', nextCursor: 'advanced', text: '\0'.repeat(16384),
      records: [{ byteOffset: '0', byteLength: 16384 }], completed: false, truncated: false } }) };
  await assert.rejects(capture(client, { views: ['text'] }, { sessionId: 's', serverInstanceId: 'i', cursor: 'original', durationMs: 0 }), error => {
    assert.equal(error.code, 'RESULT_TOO_LARGE'); assert.equal(error.details.resumeFromCursor, 'original');
    assert.equal(error.details.partialDataReturned, false); assert.equal(error.details.observedBytes, 0); return true;
  });
});

test('capture preserves decimal ranges beyond safe integers and rejects discontinuous source pages', async () => {
  const start = 9007199254740993n;
  const makePage = (offset, truncated = true) => ({ ok: true, meta: { serverInstanceId: 'i' }, data: {
    sessionId: 's', view: 'text', nextCursor: 'next', text: 'x', records: [{ byteOffset: offset, byteLength: 1 }], completed: false, truncated
  } });
  let calls = 0;
  const client = { instanceId: 'i', request: async () => makePage(String(start + BigInt(calls++)), calls < 2) };
  const result = await capture(client, { views: ['text'] }, { sessionId: 's', serverInstanceId: 'i', durationMs: 0 });
  assert.deepEqual(result.data.sourceRange, { startByteOffset: String(start), endByteOffset: String(start + 2n) });
  for (const offset of [undefined, '-1', '01', 3]) {
    await assert.rejects(capture({ instanceId: 'i', request: async () => makePage(offset) }, { views: ['text'] },
      { sessionId: 's', serverInstanceId: 'i', durationMs: 0 }), { code: 'INVALID_RESPONSE' });
  }
  calls = 0;
  await assert.rejects(capture({ instanceId: 'i', request: async () => makePage(String(calls++ * 2)) }, { views: ['text'] },
    { sessionId: 's', serverInstanceId: 'i', durationMs: 0 }), error => {
      assert.equal(error.code, 'INVALID_RESPONSE'); assert.equal(error.details.partialDataReturned, false);
      assert.equal(error.details.observedBytes, 1); assert.equal(error.details.nextCursor, undefined); return true;
    });
});
