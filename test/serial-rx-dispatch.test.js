'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { SerialSessionService } = require('../src/serial/serial-session-service');
const { SerialHistory } = require('../src/serial/serial-history');
const { DecoderSource } = require('../src/log-codecs/decoder-source');
const { LIMITS } = require('../src/log-codecs/external-decoder');
const { OperationService } = require('../src/remote/operation-service');
const tick = () => new Promise(resolve => setImmediate(resolve));
const { createFixture: createMainFixture } = require('./main-serial-fixture');
const gate = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const prepared = { config: { codecId: 'test' }, manifest: { capabilities: { live: true } } };

function fixture(t, hooks = {}) {
  const ports = [], decoded = [], receipts = [], order = [];
  let time = 100, clockCalls = 0;
  const history = new SerialHistory();
  const push = history.push.bind(history);
  history.push = (...args) => { order.push('history'); const receipt = push(...args); receipts.push(receipt); return receipt; };
  class Port extends EventEmitter {
    constructor() { super(); ports.push(this); }
    open(callback) { this.isOpen = true; callback(); }
    close(callback) { this.isOpen = false; this.emit('close'); callback?.(); }
  }
  const service = new SerialSessionService({
    createPort: () => new Port(), history, now: () => { clockCalls++; return time; },
    decoder: { start: async () => {}, finish: async () => {}, push: (...args) => { order.push('decoder'); decoded.push(args); } },
    ...hooks
  });
  t.after(async () => {
    for (const session of service.sessions.values()) service.disconnect(session.groupId);
    await Promise.all([...service.sessions.values()].map(session => session.decoderDrain));
  });
  return { service, history, ports, decoded, receipts, order, clockCalls: () => clockCalls,
    time: value => { time = value; }, connect: (groupId = 'a', path = groupId) => service.connect({ groupId, path, baudRate: 9600 }) };
}
const readRaw = async (history, id) => {
  const page = await history.read(id, { view: 'raw', start: 'earliest', maxBytes: 65536 });
  return Buffer.concat(page.records.map(record => Buffer.from(record.base64, 'base64')));
};

test('RX commits history and exact decoder receipt without any display callback', async t => {
  const f = fixture(t); await f.connect();
  f.ports[0].emit('data', Buffer.from('ab')); f.time(250); f.ports[0].emit('data', Buffer.from('cd'));
  const session = f.service.get('a');
  assert.deepEqual(f.order, ['history', 'decoder', 'history', 'decoder']);
  assert.equal(f.clockCalls(), 2); assert.equal(session.throughput.rxCurrentBytes, 4);
  assert.equal((await readRaw(f.history, session.remoteSessionId)).toString(), 'abcd');
  for (let i = 0; i < 2; i++) {
    assert.strictEqual(f.decoded[i][4], f.receipts[i]); assert(Object.isFrozen(f.receipts[i]));
    assert.equal(f.receipts[i].sessionId, session.remoteSessionId); assert.equal(f.receipts[i].seq, String(i + 1));
    assert.equal(f.receipts[i].byteOffset, String(i * 2)); assert.equal(f.receipts[i].receivedAt, f.decoded[i][3]);
  }
  assert.deepEqual(f.decoded.map(args => args[3]), [100, 250]);
});

test('display receives the committed timestamp and same receipt after decoder enqueue', async t => {
  const delivered = []; const f = fixture(t, { onData: (...args) => { f.order.push('display'); delivered.push(args); } });
  await f.connect(); f.ports[0].emit('data', Buffer.from('one'));
  assert.deepEqual(f.order, ['history', 'decoder', 'display']);
  assert.strictEqual(delivered[0][4], f.receipts[0]); assert.equal(delivered[0][3], 100);
  assert.equal(delivered[0][2], f.service.get('a').connectionSessionId);
  assert.equal((await readRaw(f.history, delivered[0][4].sessionId)).toString(), 'one');
});

test('empty and stale RX never allocates time, history or decoder work across reconnects and groups', async t => {
  const f = fixture(t); await f.connect(); await f.connect('b');
  const oldPort = f.ports[0], oldId = f.service.get('a').remoteSessionId;
  oldPort.emit('data', Buffer.alloc(0)); assert.equal(f.clockCalls(), 0);
  oldPort.emit('data', Buffer.from('OLD')); oldPort.close();
  oldPort.emit('data', Buffer.from('CLOSED')); await f.connect();
  oldPort.emit('data', Buffer.from('STALE')); f.ports[1].emit('data', Buffer.from('B')); f.ports[2].emit('data', Buffer.from('NEW'));
  assert.equal(f.clockCalls(), 3); assert.equal(f.decoded.length, 3);
  assert.equal((await readRaw(f.history, oldId)).toString(), 'OLD');
  const a = f.service.get('a'), b = f.service.get('b');
  assert.notEqual(a.remoteSessionId, oldId); assert.equal((await readRaw(f.history, a.remoteSessionId)).toString(), 'NEW');
  assert.equal((await readRaw(f.history, b.remoteSessionId)).toString(), 'B');
  assert.deepEqual(f.receipts.map(receipt => receipt.seq), ['1', '1', '1']);
  assert.deepEqual(f.decoded.map(args => args[0]), ['a', 'b', 'a']);
});

test('history unavailable at open still feeds decoder and local output without inventing evidence', async t => {
  const delivered = []; const f = fixture(t, { onData: (...args) => delivered.push(args) });
  f.history.open = () => { throw new Error('history full'); }; await f.connect();
  f.ports[0].emit('data', Buffer.from('local'));
  assert.equal(f.receipts.length, 0); assert.equal(f.decoded[0][4], undefined); assert.equal(delivered[0][4], undefined);
  assert.equal(f.decoded[0][3], 100); assert.equal(delivered[0][3], 100);
  assert.equal(f.service.get('a').remoteSessionId, null);
});

class SlowWorker extends EventEmitter {
  constructor(started, release) { super(); this.offset = 0; this.started = started; this.release = release; }
  async start() {}
  async feed(bytes) {
    const start = this.offset; this.offset += bytes.length; this.started.resolve(); await this.release.promise;
    return { committed: this.offset, units: [{ kind: 'raw', start, end: this.offset }], diagnostics: [] };
  }
  async finish() { return { committed: this.offset, units: [], diagnostics: [] }; }
  async close() {}
  async dispose() {}
}
function decodingFixture(t) {
  const started = gate(), release = gate(), events = [];
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: () => new SlowWorker(started, release) });
  const f = fixture(t, { decoder: { start: () => source.select(prepared),
    push: (_groupId, _sessionId, bytes, at, receipt) => source.push(bytes, at, receipt), finish: () => source.finish() } });
  t.after(async () => { release.resolve(); await source.dispose(); });
  return { ...f, source, events, started, release };
}

test('slow real DecoderSource cannot delay raw history or lose copied RX provenance', async t => {
  const f = decodingFixture(t); await f.connect(); f.events.length = 0;
  const first = Buffer.from('ab'); f.ports[0].emit('data', first); await f.started.promise;
  first.fill(88); f.time(300); f.ports[0].emit('data', Buffer.from('cd'));
  const id = f.service.get('a').remoteSessionId;
  assert.equal((await readRaw(f.history, id)).toString(), 'abcd'); assert.equal(f.events.length, 0);
  f.release.resolve(); await f.source.settled();
  const raw = f.events.filter(event => event.kind === 'raw');
  assert.equal(Buffer.concat(raw.map(event => event.bytes)).toString(), 'abcd');
  assert.deepEqual(raw.map(event => event.receivedAt), [100, 300]);
  assert.deepEqual(raw.map(event => event.sourceSeqRange.first), ['1', '2']);
  assert(raw.every(event => event.sourceSessionId === id));
});

test('decoder queue fallback preserves history and original bytes independently of display', async t => {
  const f = decodingFixture(t); await f.connect(); f.events.length = 0;
  f.ports[0].emit('data', Buffer.from('A')); await f.started.promise;
  const bulk = Buffer.alloc(LIMITS.maxQueueBytes, 66);
  f.history.limits.sessionBytes = bulk.length + 1;
  f.ports[0].emit('data', bulk);
  const id = f.service.get('a').remoteSessionId;
  assert.equal(f.history.get(id).end, BigInt(bulk.length + 1));
  assert.equal(f.source.state, 'fallback'); assert(f.events.some(event => event.code === 'QUEUE_LIMIT'));
  f.release.resolve(); await f.source.settled();
  const raw = Buffer.concat(f.events.filter(event => event.kind === 'raw').map(event => event.bytes));
  assert.equal(raw.length, bulk.length + 1); assert.equal(raw[0], 65); assert.equal(raw.at(-1), 66);
  assert.equal(f.history.get(id).records.length, 2); assert.equal(f.history.get(id).seq, 2n);
});

test('main display clearing, repeated flush and missing window never mutate source history or replay decoding', async () => {
  const f = createMainFixture(), decoded = []; const window = f.context.mainWindow;
  f.context.logCodecService.push = (...args) => decoded.push(args);
  await f.connect('a', 'COM1'); await f.connect('b', 'COM2');
  f.run('serialService.now = () => 100'); f.ports[0].emit('data', Buffer.from('A'));
  f.run('serialService.now = () => 200'); f.ports[1].emit('data', Buffer.from('B'));
  f.run('serialService.now = () => 300'); f.ports[0].emit('data', Buffer.from('C'));
  const history = f.context.remoteService.history, aId = decoded[0][4].sessionId, bId = decoded[1][4].sessionId;
  f.run("getSerialSession('a').outputBuckets.clear(); flushSerialOutputQueue(); flushSerialOutputQueue()");
  const shown = f.events.filter(event => event[0] === 'serial-output-bytes');
  assert.equal(shown.length, 1); assert.equal(shown[0][1].groupId, 'b'); assert.equal(shown[0][1].receivedAt, 200);
  assert.equal((await readRaw(history, aId)).toString(), 'AC'); assert.equal((await readRaw(history, bId)).toString(), 'B');
  const checkpoint = await history.read(aId, { view: 'raw', start: 'earliest' });
  f.context.mainWindow = null; f.ports[0].emit('data', Buffer.from('D')); f.run('flushSerialOutputQueue()');
  f.context.mainWindow = window; f.run('flushSerialOutputQueue()');
  assert.equal(f.events.filter(event => event[0] === 'serial-output-bytes').length, 1);
  assert.equal((await readRaw(history, aId)).toString(), 'ACD'); assert.equal(decoded.length, 4);
  assert.deepEqual(decoded.filter(args => args[0] === 'a').map(args => args[4].seq), ['1', '2', '3']);
  const continued = await history.read(aId, { view: 'raw', cursor: checkpoint.nextCursor });
  assert.equal(Buffer.from(continued.records[0].base64, 'base64').toString(), 'D');
  assert.equal(continued.records[0].seq, '3');
  for (const groupId of ['a', 'b']) f.listeners['disconnect-serial']({}, { groupId });
  await f.run('Promise.all([...serialSessions.values()].map(session => session.decoderDrain))');
});

test('exchange observes synchronous port RX through the same core history before decoding and display', async t => {
  const f = fixture(t); await f.connect();
  const session = f.service.get('a'), owner = 'test-owner';
  const operations = new OperationService({ history: f.history, control: f.service.control, owner });
  t.after(() => operations.stop());
  const lease = f.service.control.acquire('a', session.remoteSessionId, {}, owner);
  const writes = [];
  f.ports[0].write = (bytes, callback) => {
    writes.push(Buffer.from(bytes)); f.ports[0].emit('data', Buffer.from('OK')); callback();
  };
  f.ports[0].drain = callback => callback();
  const accepted = operations.submit(f.history.get(session.remoteSessionId), 'exchange', {
    leaseId: lease.leaseId, payload: { type: 'text', text: 'AT', newline: 'crlf' }, waitFor: { type: 'text', value: 'OK' }
  }, 'rx-exchange');
  await tick();
  const result = operations.snapshot(operations.get(accepted.operationId));
  assert.equal(result.state, 'succeeded'); assert.equal(result.writeStage, 'drained');
  assert.equal(writes.length, 1); assert.equal(writes[0].toString(), 'AT\r\n');
  assert.equal(Buffer.from(result.response.base64, 'base64').toString(), 'OK');
  assert.equal(f.receipts.length, 1); assert.strictEqual(f.receipts[0], f.decoded[0][4]);
  assert.equal(f.receipts[0].seq, '1'); assert.equal((await readRaw(f.history, session.remoteSessionId)).toString(), 'OK');
});
