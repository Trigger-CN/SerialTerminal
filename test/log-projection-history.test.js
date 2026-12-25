'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ProjectionHistory } = require('../src/log-codecs/projection-history');
const { ProjectionStream } = require('../src/log-codecs/projection-stream');
const { SerialHistory } = require('../src/serial/serial-history');
const { createLogCodecService } = require('../src/log-codecs/electron-service');
const event = (seq, extra = {}) => ({ schemaVersion: 1, sessionId: 'serial', projectionId: 'projection', eventSeq: String(seq),
  runId: 'run', receivedAt: 100, kind: 'raw-span', origin: 'device', sourceRange: { start: String(seq), end: String(BigInt(seq) + 1n) }, ...extra });
const read = (history, input, meta) => history.read('serial', 'projection', input, meta);
const log = (seq, text = 'one') => event(seq, { kind: 'log', records: [{ recordIndex: 0, message: text, ending: 'lf' },
  { recordIndex: 1, message: 'two', ending: 'none' }] });
const ready = (seq, extra = {}) => event(seq, { kind: 'codec-state', origin: 'host', state: 'ready', codecId: 'test', ...extra });

test('independent projection pages are repeatable and keep complete multi-record events and precise sequence', () => {
  const history = new ProjectionHistory(); history.append(ready(1));
  const cursor = read(history).data.nextCursor;
  const begin = 9007199254740997n;
  history.append(log(begin)); history.append(event(begin + 1n));
  const page = read(history, { cursor, maxEvents: 1 }, { serviceId: 'service', serverInstanceId: 'instance' });
  assert.equal(page.data.events[0].eventSeq, String(begin)); assert.equal(page.data.events[0].records.length, 2);
  assert.equal(page.data.truncated, true); assert.equal(page.meta.serverInstanceId, 'instance');
  assert.deepEqual(read(history, { cursor, maxEvents: 1 }).data.events, page.data.events);
  assert.equal(read(history, { cursor: page.data.nextCursor }).data.events[0].eventSeq, String(begin + 1n));
  assert(Object.isFrozen(page.data.events[0].records[0]));
});

test('event storage is a frozen snapshot and reader mutation cannot change another reader', () => {
  const history = new ProjectionHistory(), input = log(1); history.append(input); input.records[0].message = 'changed';
  const first = read(history, { start: 'earliest' });
  assert.equal(first.data.events[0].records[0].message, 'one');
  assert.throws(() => { first.data.events[0].records[0].message = 'observer'; }, TypeError);
  first.data.events.length = 0; first.data.projectionState.state = 'bad';
  assert.equal(read(history, { start: 'earliest' }).data.events.length, 1);
  assert.equal(history.list('serial')[0].state, 'ready');
});

test('complete UTF-8 envelope budgets include meta and cursor and never split or truncate messages', () => {
  const history = new ProjectionHistory(); history.append(log(1, '中文'.repeat(160))); history.append(log(2, '中文'.repeat(160)));
  const meta = { target: '设备'.repeat(40), serviceId: 's', serverInstanceId: 'i' };
  const full = read(history, { start: 'earliest' }, meta);
  const single = read(history, { start: 'earliest', maxEvents: 1 }, meta);
  const exact = Buffer.byteLength(JSON.stringify(single));
  assert(exact >= 1024); assert(Buffer.byteLength(JSON.stringify(full)) > exact);
  const page = read(history, { start: 'earliest', maxResultBytes: exact }, meta);
  assert.equal(Buffer.byteLength(JSON.stringify(page)), exact); assert.equal(page.data.events.length, 1);
  assert.equal(page.data.events[0].records[0].message, '中文'.repeat(160)); assert.equal(page.data.truncated, true);
  assert.throws(() => read(history, { start: 'earliest', maxResultBytes: exact - 1 }, meta), { code: 'RESULT_TOO_LARGE' });
  assert.equal(read(history, { cursor: page.data.nextCursor }, meta).data.events[0].eventSeq, '2');
});

test('terminal booleans fit an exact envelope boundary and do not require a spare byte', () => {
  const history = new ProjectionHistory(); history.append(event(1, { kind: 'codec-state', origin: 'host', state: 'completed' }));
  const meta = { padding: 'x'.repeat(1100) }, page = read(history, { start: 'earliest' }, meta);
  const size = Buffer.byteLength(JSON.stringify(page));
  assert.equal(read(history, { start: 'earliest', maxResultBytes: size }, meta).data.completed, true);
  assert.equal(Buffer.byteLength(JSON.stringify(read(history, { start: 'earliest', maxResultBytes: size }, meta))), size);
});

test('empty completed pages use their final envelope size and failed budget checks do not advance checkpoints', () => {
  const history = new ProjectionHistory(); history.append(ready(1, { state: 'completed' }));
  const meta = { padding: 'x'.repeat(1100) }, empty = read(history, {}, meta);
  const size = Buffer.byteLength(JSON.stringify(empty)), cursors = history.cursors.size;
  assert.throws(() => read(history, { maxResultBytes: size - 1 }, meta), { code: 'RESULT_TOO_LARGE' });
  assert.equal(history.cursors.size, cursors);
  const page = read(history, { maxResultBytes: size }, meta);
  assert.equal(Buffer.byteLength(JSON.stringify(page)), size); assert.equal(page.data.completed, true);
  assert.equal(page.data.events.length, 0);
});

test('per-projection count, byte and monotonic event-age eviction reports explicit recoverable gaps', () => {
  for (const mode of ['count', 'bytes', 'age']) {
    let now = 0;
    const history = new ProjectionHistory({ now: () => now, limits: { projectionEvents: mode === 'count' ? 2 : 100,
      projectionBytes: mode === 'bytes' ? 700 : 100000, retentionMs: mode === 'age' ? 10 : 10000 } });
    history.append(ready(1)); const cursor = read(history).data.nextCursor;
    for (let seq = 2; seq <= 5; seq++) history.append(log(seq, 'x'.repeat(100)));
    if (mode === 'age') { now = 10; history.prune(); }
    let earliest;
    assert.throws(() => read(history, { cursor }), error => { earliest = error.details.earliestCursor; return error.code === 'PROJECTION_GAP'; });
    const page = read(history, { cursor: earliest });
    if (mode === 'age') assert.equal(page.data.events.length, 0);
    else assert(BigInt(page.data.events[0].eventSeq) > 2n);
    assert(history.bytes <= history.limits.projectionBytes); assert(history.events <= history.limits.projectionEvents);
  }
});

test('global budgets evict by append order independent of receivedAt and preserve unrelated projections', () => {
  for (const mode of ['count', 'bytes']) {
    const history = new ProjectionHistory({ limits: { totalEvents: mode === 'count' ? 2 : 100, totalBytes: mode === 'bytes' ? 700 : 100000 } });
    history.append(ready(1)); const cursor = read(history).data.nextCursor;
    history.append(event(1, { sessionId: 'other', projectionId: 'other-projection', receivedAt: 9999999999 }));
    history.append(log(2)); history.append(log(3)); history.append(log(4));
    assert(history.events <= history.limits.totalEvents); assert(history.bytes <= history.limits.totalBytes);
    assert.equal(history.list('other').length, 1);
    assert.throws(() => read(history, { cursor }), { code: 'PROJECTION_GAP' });
  }
});

test('projection metadata capacity prefers terminal entries and stays bounded when all sources remain active', () => {
  const history = new ProjectionHistory({ limits: { projections: 2 } });
  history.append(ready(1)); history.append(ready(1, { projectionId: 'ended' }));
  history.append(event(2, { projectionId: 'ended', kind: 'codec-state', origin: 'host', state: 'completed' }));
  history.append(event(1, { projectionId: 'new' }));
  assert.throws(() => history.read('serial', 'ended'), { code: 'PROJECTION_NOT_FOUND' });
  assert.equal(history.projections.size, 2); assert.equal(read(history).data.events.length, 0);
  history.append(event(1, { projectionId: 'newest' }));
  assert.equal(history.projections.size, 2); assert.throws(() => read(history), { code: 'PROJECTION_NOT_FOUND' });
  history.append(event(2));
  assert.equal(history.projections.size, 2); assert.throws(() => read(history), { code: 'PROJECTION_NOT_FOUND' });
});

test('projection checkpoints are opaque, bounded, creation-expiring and bound to session/projection/policy/history', () => {
  let now = 0; const history = new ProjectionHistory({ now: () => now, limits: { cursors: 3, cursorRetentionMs: 10 } });
  history.append(ready(1)); const cursor = read(history).data.nextCursor;
  history.append(event(1, { sessionId: 'other', projectionId: 'other-projection' }));
  assert.throws(() => history.read('other', 'other-projection', { cursor }), { code: 'CURSOR_INVALID' });
  const foreign = new ProjectionHistory(); foreign.append(ready(1));
  assert.throws(() => read(foreign, { cursor }), { code: 'CURSOR_INVALID' });
  now = 5; read(history, { cursor }); now = 10;
  assert.throws(() => read(history, { cursor }), { code: 'CURSOR_INVALID' });
  const newer = read(history).data.nextCursor; history.cursors.get(newer).policyVersion = 2;
  assert.throws(() => read(history, { cursor: newer }), { code: 'CURSOR_INVALID' });
  const old = read(history).data.nextCursor; for (let i = 0; i < 4; i++) read(history);
  assert.equal(history.cursors.size, 3); assert.throws(() => read(history, { cursor: old }), { code: 'CURSOR_INVALID' });
  history.clearCursors(); assert.equal(history.cursors.size, 0); assert.equal(history.list('serial').length, 1);
});

test('configuration successors remain separate from old projection checkpoints through draining and completion', () => {
  const history = new ProjectionHistory(), stream = new ProjectionStream({ onEvent: item => history.append(item) });
  stream.state({ projectionId: 'projection', codecId: 'old', state: 'ready' }); stream.bind('serial');
  const cursor = read(history).data.nextCursor;
  stream.state({ projectionId: 'projection', codecId: 'old', state: 'draining' });
  assert.equal(read(history, { cursor }).data.completed, false);
  stream.state({ projectionId: 'next', codecId: 'new', state: 'ready' });
  const page = read(history, { cursor });
  assert.equal(page.data.completed, true); assert.equal(page.data.projectionState.nextProjectionId, 'next');
  assert.deepEqual(page.data.events.map(item => item.state), ['draining', 'completed']);
  assert.equal(history.read('serial', 'next', { start: 'earliest' }).data.events[0].eventSeq, '1');
  assert.throws(() => history.read('serial', 'next', { cursor }), { code: 'CURSOR_INVALID' });
});

test('completed and failed projection retention uses monotonic terminal time, reads do not extend it', () => {
  for (const state of ['completed', 'failed']) {
    let now = 0; const history = new ProjectionHistory({ now: () => now, limits: { closedRetentionMs: 10 } });
    history.append(ready(1)); history.append(event(2, { kind: 'codec-state', origin: 'host', state }));
    const page = read(history, { start: 'earliest' }); assert.equal(page.data.projectionState.state, state);
    assert.equal(page.data.completed, state === 'completed'); now = 9; read(history);
    now = 10; assert.throws(() => read(history), { code: 'PROJECTION_NOT_FOUND' });
    assert.equal(history.bytes, 0); assert.equal(history.events, 0); assert.equal(history.cursors.size, 0);
  }
});

test('failed late events do not extend terminal retention or revive expired metadata; completed projections ignore late output', () => {
  let now = 0; const history = new ProjectionHistory({ now: () => now, limits: { closedRetentionMs: 10 } });
  history.append(ready(1)); history.append(ready(2, { state: 'failed' }));
  now = 9; history.append(event(3));
  assert.equal(read(history, { start: 'earliest' }).data.events.at(-1).eventSeq, '3');
  assert.equal(history.list('serial')[0].state, 'failed');
  now = 10; history.append(event(4));
  assert.throws(() => read(history), { code: 'PROJECTION_NOT_FOUND' }); assert.equal(history.events, 0);
  history.append(ready(1, { projectionId: 'completed', state: 'completed' }));
  history.append(event(2, { projectionId: 'completed', kind: 'log', records: [{ message: 'late', ending: 'none' }] }));
  history.append(event(3, { projectionId: 'completed' }));
  assert.equal(history.read('serial', 'completed', { start: 'earliest' }).data.events.length, 1);
});

test('oversized-unit markers fail at their position until the caller explicitly accepts the error and advances', () => {
  const history = new ProjectionHistory(); history.append(ready(1));
  history.append(event(2, { kind: 'diagnostic', origin: 'host', code: 'PROJECTION_EVENT_TOO_LARGE' })); history.append(log(3));
  const page = read(history, { start: 'earliest' }); assert.equal(page.data.events.length, 1); assert.equal(page.data.truncated, true);
  let nextCursor;
  for (let i = 0; i < 2; i++) assert.throws(() => read(history, { cursor: page.data.nextCursor }), error => {
    nextCursor = error.details.nextCursor; assert.deepEqual(error.details.sourceRange, { start: '2', end: '3' });
    return error.code === 'PROJECTION_EVENT_TOO_LARGE' && error.details.eventSeq === '2';
  });
  assert.equal(read(history, { cursor: nextCursor }).data.events[0].eventSeq, '3');
});

test('raw history and projection history evict independently; decoder-delayed events can follow a now checkpoint', async () => {
  const raw = new SerialHistory({ limits: { sessionBytes: 1 } }), sessionId = raw.open({ groupId: 'a' });
  const history = new ProjectionHistory(), stream = new ProjectionStream({ onEvent: item => history.append(item) });
  stream.state({ projectionId: 'p', codecId: 'test', state: 'ready' }); stream.bind(sessionId);
  const cursor = history.read(sessionId, 'p').data.nextCursor;
  const bytes = Buffer.from('ab'), receipt = raw.push(sessionId, bytes, 40);
  stream.accept([{ kind: 'records', projectionId: 'p', sourceSessionId: sessionId, sourceRange: { start: '0', end: '2' },
    sourceSeqRange: { first: receipt.seq, last: receipt.seq }, receivedAt: 40, records: [{ message: 'delayed', ending: 'lf' }] }]);
  raw.push(sessionId, Buffer.from('c')); assert.equal(raw.get(sessionId).records[0].start, 2n);
  const page = history.read(sessionId, 'p', { cursor }); assert.equal(page.data.events[0].records[0].message, 'delayed');
  assert.equal(page.data.events[0].receivedAt, 40); history.clear(); assert.equal(raw.get(sessionId).end, 3n);
  assert.throws(() => history.read(sessionId, 'p'), { code: 'PROJECTION_NOT_FOUND' });
});

test('unknown fields, mismatched identities and malformed stable input fail without polluting retained data', () => {
  const history = new ProjectionHistory(); history.append(ready(1));
  for (const input of [{ timeoutMs: 1 }, { start: 'bad' }, { cursor: '', start: 'now' }, { cursor: 'x', start: 'now' },
    { maxEvents: 0 }, { maxEvents: 257 }, { maxResultBytes: 1023 }, { maxResultBytes: 1048577 }]) assert.throws(() => read(history, input), { code: 'INVALID_ARGUMENT' });
  assert.throws(() => history.append(event(1)), { code: 'INVALID_ARGUMENT' });
  assert.throws(() => history.append(event(2, { sessionId: 'other' })), { code: 'INVALID_ARGUMENT' });
  assert.throws(() => history.append(event(2, { eventSeq: '01' })), { code: 'INVALID_ARGUMENT' });
  assert.throws(() => history.append(log(2, 'x'.repeat(65536))), { code: 'PROJECTION_EVENT_TOO_LARGE' });
  assert.equal(read(history, { start: 'earliest' }).data.events.length, 1);
});

test('production service retains ended projections across source replacement and no-window decoder drain', async t => {
  const service = createLogCodecService({ ipcMain: { handle() {}, on() {} }, getWindow: () => null,
    dialog: { showMessageBox: async () => ({ response: 1 }) }, builtinDirectory: path.join(__dirname, '../tools/log-codecs/pigweed'),
    getGroupConfig: () => ({}), saveGroupConfig() {} });
  t.after(() => service.dispose()); const raw = new SerialHistory();
  const sessionId = raw.open({ groupId: 'a' });
  const connection = await service.start('a', 1, { codecId: 'example.utf8-lines', executable: 'python',
    manifestPath: path.join(__dirname, '../tools/log-codecs/example/decoder.json') });
  assert.equal(connection.source.state, 'ready'); service.bindSession('a', 1, sessionId);
  const old = service.projectionHistory.list(sessionId)[0].projectionId;
  const cursor = service.projectionHistory.read(sessionId, old).data.nextCursor;
  const bytes = Buffer.from('中文\ntail'); service.push('a', 1, bytes, 50, raw.push(sessionId, bytes, 50));
  await connection.source.settled(); raw.close(sessionId);
  await service.finish('a', 1);
  const page = service.projectionHistory.read(sessionId, old, { cursor });
  assert.equal(page.data.completed, true); assert.equal(page.data.events.find(item => item.kind === 'log').records[0].message, '中文');
  const nextId = raw.open({ groupId: 'a' }); await service.start('a', 2); service.bindSession('a', 2, nextId);
  assert.equal(service.projectionHistory.list(sessionId)[0].state, 'completed');
  const next = service.projectionHistory.list(nextId)[0]; assert.notEqual(next.projectionId, old);
  assert.throws(() => service.projectionHistory.read(nextId, next.projectionId, { cursor }), { code: 'CURSOR_INVALID' });
  await service.finish('a', 2); service.dispose(); assert.equal(service.projectionHistory.projections.size, 0);
});
