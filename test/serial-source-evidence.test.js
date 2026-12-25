'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { SerialHistory } = require('../src/serial/serial-history');
const { DecoderSource } = require('../src/log-codecs/decoder-source');
const { ExternalDecoder } = require('../src/log-codecs/external-decoder');
const { createFixture } = require('./main-serial-fixture');
const prepared = { config: { codecId: 'test' }, manifest: { capabilities: { live: true } } };
class Buffered extends EventEmitter {
  constructor() { super(); this.offset = 0; }
  async start() {}
  async feed(bytes) { this.offset += bytes.length; return { committed: 0, units: [], diagnostics: [] }; }
  async finish() { return { committed: this.offset, units: [{ kind: 'records', start: 0, end: this.offset, records: [{ message: 'decoded', ending: 'lf' }] }], diagnostics: [] }; }
  async close() {}
  async dispose() {}
}

test('shared RX receipt links delayed decoder records to the same history session, seq and first-byte time after eviction', async t => {
  const history = new SerialHistory({ limits: { sessionBytes: 2 } });
  const id = history.open({ groupId: 'a', portPath: 'COM3' }), events = [];
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: () => new Buffered() });
  t.after(() => source.dispose()); await source.select(prepared);
  const first = history.push(id, Buffer.from('ab'), 101), last = history.push(id, Buffer.from('cd'), 202);
  assert(Object.isFrozen(first)); assert.equal(first.byteOffset, '0'); assert.equal(last.byteOffset, '2');
  source.push(Buffer.from('ab'), 101, first); source.push(Buffer.from('cd'), 202, last);
  await source.finish();
  const event = events.find(event => event.kind === 'records');
  assert.deepEqual(event.sourceRange, { start: '0', end: '4' });
  assert.deepEqual(event.sourceSeqRange, { first: first.seq, last: last.seq });
  assert.equal(event.sourceSessionId, id); assert.equal(event.receivedAt, 101);
  assert.equal(history.get(id).records.length, 1); assert.equal(source.retained.length, 0);
});

test('partial commits preserve source seq for raw slices; codec switches preserve the physical source', async t => {
  class Partial extends Buffered {
    async feed(bytes) {
      const start = this.offset; this.offset += bytes.length;
      return { committed: this.offset - 1, units: [{ kind: 'raw', start, end: this.offset - 1 }], diagnostics: [] };
    }
    async finish() { return { committed: this.offset, units: [{ kind: 'raw', start: this.offset - 1, end: this.offset }], diagnostics: [] }; }
  }
  const history = new SerialHistory(), id = history.open({ groupId: 'a' }), events = [];
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: () => new Partial() });
  t.after(() => source.dispose()); await source.select(prepared);
  const bytes = Buffer.from('abc'), receipt = history.push(id, bytes, 303);
  source.push(bytes, 303, receipt); await source.settled();
  await source.select({ config: { codecId: 'plain' }, manifest: null });
  const next = Buffer.from('d'); source.push(next, 404, history.push(id, next, 404)); await source.finish();
  const raw = events.filter(event => event.kind === 'raw');
  assert.equal(Buffer.concat(raw.map(event => event.bytes)).toString(), 'abcd');
  assert.deepEqual(raw.map(event => event.sourceSeqRange), [{ first: '1', last: '1' }, { first: '1', last: '1' }, { first: '2', last: '2' }]);
  assert.deepEqual(raw.map(event => event.sourceRange), [{ start: '0', end: '2' }, { start: '2', end: '3' }, { start: '3', end: '4' }]);
  assert(raw.every(event => event.sourceSessionId === id)); assert.notEqual(raw[0].projectionId, raw[2].projectionId);
});

test('absolute decoder ranges and event seq stay exact above safe integer; run offset overflow falls back without losing RX', async t => {
  const events = [], worker = new ExternalDecoder({});
  worker.offset = Number.MAX_SAFE_INTEGER;
  let requests = 0; worker.request = async () => { requests++; throw new Error('must not submit'); };
  await assert.rejects(worker.feed(Buffer.from('x')), { code: 'OFFSET_LIMIT' });
  assert.equal(worker.offset, Number.MAX_SAFE_INTEGER); assert.equal(requests, 0);
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: () => new Buffered() });
  t.after(() => source.dispose());
  const begin = BigInt(Number.MAX_SAFE_INTEGER) + 7n;
  source.received = source.committed = begin; source.eventSeq = begin;
  source.push(Buffer.from('xy'), 505); await source.settled();
  assert.deepEqual(events[0].sourceRange, { start: String(begin), end: String(begin + 2n) });
  assert.equal(events[0].eventSeq, String(begin + 1n));
  assert.doesNotThrow(() => JSON.stringify(events));
  await source.select(prepared);
  source.worker.feed = ExternalDecoder.prototype.feed.bind(worker);
  source.push(Buffer.from('z'), 606); await source.finish();
  assert(events.some(event => event.code === 'OFFSET_LIMIT'));
  assert.equal(Buffer.concat(events.filter(event => event.kind === 'raw').map(event => event.bytes)).toString(), 'xyz');
  assert.equal(requests, 0);
});

test('main serial ingress passes the exact history receipt to decoding and reconnect gets a new source', async () => {
  const f = createFixture(); const receipts = [];
  f.context.logCodecService.push = (...args) => receipts.push(args);
  await f.connect('a', 'COM3'); f.ports[0].emit('data', Buffer.from('first'));
  const history = f.context.remoteService.history;
  const first = receipts[0][4];
  assert.equal(first.seq, '1'); assert.equal(first.byteOffset, '0'); assert.equal(first.byteLength, 5);
  assert.equal(first.receivedAt, receipts[0][3]); assert.equal(history.get(first.sessionId).end, 5n);
  f.ports[0].close(); await f.connect('a', 'COM3'); f.ports[1].emit('data', Buffer.from('new'));
  const next = receipts[1][4]; assert.notEqual(first.sessionId, next.sessionId);
  assert.equal(next.seq, '1'); assert.equal(next.byteOffset, '0');
});
