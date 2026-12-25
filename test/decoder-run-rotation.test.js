'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { DecoderSource } = require('../src/log-codecs/decoder-source');
const { CodecTextOutput } = require('../src/log-codecs/output');
const { ExternalDecoder, prepareDecoder, LIMITS } = require('../src/log-codecs/external-decoder');
const { SerialHistory } = require('../src/serial/serial-history');
const prepared = { config: { codecId: 'test' }, manifest: { capabilities: { live: true } } };
const plain = { config: { codecId: 'plain' }, manifest: null };
const tick = () => new Promise(resolve => setImmediate(resolve));
const gate = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
class Worker extends EventEmitter {
  constructor(runId) { super(); this.runId = runId; this.offset = 0; this.committed = 0; this.feeds = []; }
  async start() { this.ready = {}; }
  async feed(bytes) {
    this.feeds.push({ offset: this.offset, bytes: Buffer.from(bytes) });
    this.offset += bytes.length;
    return { committed: this.committed, units: [], diagnostics: [] };
  }
  async finish(reason) {
    this.reason = reason;
    const start = this.committed; this.committed = this.offset;
    return { committed: this.offset, units: start < this.offset ? [{ kind: 'raw', start, end: this.offset }] : [], diagnostics: [] };
  }
  async close() { this.closed = true; }
  async dispose() { this.closed = true; }
}
function fixture(t, create = index => new Worker('run-' + index), runByteLimit = 3) {
  const events = [], workers = [], states = [];
  const source = new DecoderSource({ runByteLimit, onEvents: batch => events.push(...batch), onState: state => states.push(state),
    createDecoder: () => { const worker = create(workers.length); workers.push(worker); return worker; } });
  t.after(() => source.dispose());
  return { source, workers, events, states };
}
const rawText = events => Buffer.concat(events.filter(event => event.kind === 'raw').map(event => event.bytes)).toString();

test('multiple rotations preserve absolute ranges, source evidence, projection and event sequence within a single RX', async t => {
  const f = fixture(t); await f.source.select(prepared);
  f.events.length = 0;
  const begin = BigInt(Number.MAX_SAFE_INTEGER) + 10n;
  f.source.received = f.source.committed = f.source.base = begin;
  const projection = f.source.projectionId;
  const history = new SerialHistory(), id = history.open({ groupId: 'a' });
  history.get(id).end = begin;
  const bytes = Buffer.from('abcdefgh'); f.source.push(bytes, 100, history.push(id, bytes, 100));
  await f.source.settled(); await f.source.finish();
  assert.equal(rawText(f.events), 'abcdefgh'); assert.equal(f.workers.length, 3);
  assert.deepEqual(f.workers.map(worker => worker.offset), [3, 3, 2]);
  assert.deepEqual(f.workers.map(worker => worker.feeds[0].offset), [0, 0, 0]);
  const raw = f.events.filter(event => event.kind === 'raw');
  assert.deepEqual(raw.map(event => event.sourceRange), [
    { start: String(begin), end: String(begin + 3n) }, { start: String(begin + 3n), end: String(begin + 6n) }, { start: String(begin + 6n), end: String(begin + 8n) }
  ]);
  assert(raw.every(event => event.sourceSessionId === id && event.sourceSeqRange.first === '1' && event.receivedAt === 100));
  assert(f.events.every(event => event.projectionId === projection));
  assert.deepEqual(f.events.map(event => event.eventSeq), f.events.map((_event, index) => String(index + 1)));
  const boundaries = f.events.filter(event => event.kind === 'run-boundary');
  assert.deepEqual(boundaries.map(event => [event.previousRunId, event.nextRunId]), [['run-0', 'run-1'], ['run-1', 'run-2']]);
  assert.equal(f.source.committed, begin + 8n);
});

test('run boundary keeps incomplete UTF-8 text and finish commits in original receive-time order', async t => {
  const f = fixture(t, undefined, 1); await f.source.select(prepared);
  const bytes = Buffer.from('中');
  for (let i = 0; i < bytes.length; i++) f.source.push(bytes.subarray(i, i + 1), 10 + i);
  await f.source.settled(); await f.source.finish();
  const output = new CodecTextOutput();
  assert.equal(f.events.map(event => output.accept(event)).join(''), '中');
  assert.deepEqual(f.events.filter(event => event.kind === 'raw').map(event => event.receivedAt), [10, 11, 12]);
});

test('replacement start and old finish failures recover original bytes once without reviving a decoder', async t => {
  for (const phase of ['start', 'finish']) {
    const f = fixture(t, index => {
      const worker = new Worker('run-' + index);
      if (phase === 'start' && index === 1) worker.start = async () => { throw new Error('replacement start failed'); };
      if (phase === 'finish' && index === 0) worker.finish = async () => { throw new Error('old finish failed'); };
      return worker;
    });
    await f.source.select(prepared); f.source.push(Buffer.from('abcdef'), 20);
    await f.source.settled();
    assert.equal(rawText(f.events), 'abcdef'); assert.equal(f.source.state, 'fallback');
    assert.equal(f.source.worker, null); assert.equal(f.workers[1].closed, true);
    assert.equal(f.events.filter(event => event.kind === 'run-boundary').length, 0);
    await f.source.finish(); assert.equal(rawText(f.events), 'abcdef');
  }
});

test('disconnect and disposal during replacement preload never activate the replacement', async t => {
  for (const action of ['finish', 'dispose']) {
    const loading = gate(), started = gate();
    const f = fixture(t, index => {
      const worker = new Worker('run-' + index);
      if (index === 1) {
        worker.start = async () => { started.resolve(); await loading.promise; };
        worker.dispose = async () => { worker.closed = true; loading.resolve(); };
      }
      return worker;
    });
    await f.source.select(prepared); f.source.push(Buffer.from('abcdef'), 30);
    await started.promise; await f.source[action](); await tick();
    assert.equal(f.source.worker, null); assert.equal(f.workers[1].closed, true);
    assert.equal(f.events.filter(event => event.kind === 'run-boundary').length, 0);
    if (action === 'finish') assert.equal(rawText(f.events), 'abcdef');
  }
});

test('a queued user codec switch wins after rotation failure at the exact switch boundary', async t => {
  const finishing = gate(), reached = gate();
  const f = fixture(t, index => {
    const worker = new Worker('run-' + index);
    if (index === 0) worker.finish = async () => { reached.resolve(); await finishing.promise; throw new Error('finish failed'); };
    return worker;
  });
  await f.source.select(prepared); f.source.push(Buffer.from('abcdef'), 40);
  await reached.promise;
  const switching = f.source.select(plain);
  f.source.push(Buffer.from('NEXT'), 50);
  finishing.resolve(); await switching; await f.source.finish();
  assert.equal(rawText(f.events), 'abcdefNEXT');
  const next = f.events.find(event => event.kind === 'raw' && event.bytes.toString() === 'NEXT');
  assert.equal(next.codecId, 'plain'); assert.equal(f.workers[1].closed, true);
});

test('queue pressure during replacement preload cannot reactivate a fallback run', async t => {
  const loading = gate(), started = gate();
  const f = fixture(t, index => {
    const worker = new Worker('run-' + index);
    if (index === 1) worker.start = async () => { started.resolve(); await loading.promise; };
    return worker;
  });
  await f.source.select(prepared); f.source.push(Buffer.from('abcd'), 60);
  await started.promise;
  const overflow = Buffer.alloc(LIMITS.maxQueueBytes + 1, 65); f.source.push(overflow, 70);
  loading.resolve(); await f.source.settled();
  assert.equal(f.source.worker, null); assert.equal(f.workers[1].closed, true);
  const bytes = Buffer.concat(f.events.filter(event => event.kind === 'raw').map(event => event.bytes));
  assert.equal(bytes.length, overflow.length + 4); assert.equal(bytes.subarray(0, 4).toString(), 'abcd');
});

test('default budget rotates before unsafe offset while keeping absolute mapping exact', async t => {
  const f = fixture(t, undefined, Number.MAX_SAFE_INTEGER - LIMITS.maxFeedBytes);
  await f.source.select(prepared); f.events.length = 0;
  const oldOffset = f.source.runByteLimit - 1;
  f.source.runBytes = oldOffset; f.source.received = f.source.committed = BigInt(oldOffset);
  f.workers[0].offset = f.workers[0].committed = oldOffset;
  f.source.push(Buffer.from('xy'), 80); await f.source.settled(); await f.source.finish();
  assert.equal(rawText(f.events), 'xy'); assert.equal(f.workers.length, 2);
  assert.deepEqual(f.workers.map(worker => worker.feeds.map(feed => feed.offset)), [[oldOffset], [0]]);
  const raw = f.events.filter(event => event.kind === 'raw');
  assert.deepEqual(raw.map(event => event.sourceRange), [
    { start: String(oldOffset), end: String(oldOffset + 1) },
    { start: String(BigInt(oldOffset) + 1n), end: String(BigInt(oldOffset) + 2n) }
  ]);
});

test('disconnect during old run finish prevents replacement activation and preserves tail once', async t => {
  const finishing = gate(), reached = gate();
  const f = fixture(t, index => {
    const worker = new Worker('run-' + index);
    if (index === 0) {
      const finish = worker.finish.bind(worker);
      worker.finish = async reason => { reached.resolve(); await finishing.promise; return finish(reason); };
    }
    return worker;
  });
  await f.source.select(prepared); f.source.push(Buffer.from('abcdef'), 90);
  await reached.promise;
  const closed = f.source.finish(); finishing.resolve(); await closed;
  assert.equal(rawText(f.events), 'abcdef'); assert.equal(f.source.worker, null);
  assert.equal(f.workers[1].closed, true);
  assert.equal(f.events.filter(event => event.kind === 'run-boundary').length, 0);
});

test('real JSONL decoder processes rotate with reset wire offsets and preserve file input', async t => {
  const preparedFile = await prepareDecoder({ codecId: 'example.utf8-lines', manifestPath: path.join(__dirname, '../tools/log-codecs/example/decoder.json'), executable: 'python' });
  const events = [], workers = [];
  const source = new DecoderSource({ kind: 'file', runByteLimit: 3, onEvents: batch => events.push(...batch),
    createDecoder: config => { const worker = new ExternalDecoder(config); workers.push(worker); return worker; } });
  t.after(() => source.dispose()); await source.select(preparedFile);
  source.push(Buffer.from('abcdefg'), 0); await source.settled(); await source.finish('eof');
  const output = new CodecTextOutput();
  assert.equal(events.map(event => output.accept(event)).join(''), 'abcdefg');
  assert.equal(workers.length, 3); assert.equal(new Set(workers.map(worker => worker.runId)).size, 3);
  assert.deepEqual(workers.map(worker => worker.offset), [3, 3, 1]);
  assert(workers.every(worker => worker.closed));
});
