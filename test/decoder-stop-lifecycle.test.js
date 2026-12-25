'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { DecoderSource } = require('../src/log-codecs/decoder-source');
const { ExternalDecoder, prepareDecoder } = require('../src/log-codecs/external-decoder');
const { SerialSessionService } = require('../src/serial/serial-session-service');
const { SerialHistory } = require('../src/serial/serial-history');
const tick = () => new Promise(resolve => setImmediate(resolve));
const gate = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const prepared = { config: { codecId: 'test' }, manifest: { capabilities: { live: true } } };
const plain = { config: { codecId: 'plain' }, manifest: null };
const rawText = events => Buffer.concat(events.filter(event => event.kind === 'raw').map(event => event.bytes)).toString();

class Worker extends EventEmitter {
  constructor() { super(); this.offset = 0; this.disposals = 0; }
  async start() {}
  async feed(bytes) { this.offset += bytes.length; return { committed: 0, units: [], diagnostics: [] }; }
  async finish() { return { committed: this.offset, units: this.offset ? [{ kind: 'raw', start: 0, end: this.offset }] : [], diagnostics: [] }; }
  async close() { await this.dispose(); }
  async dispose() { this.closed = true; this.disposals++; }
}
function fixture(t, worker = new Worker()) {
  const events = [], states = [], stopped = gate();
  worker.dispose = () => { worker.closed = true; worker.disposals++; return stopped.promise; };
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), onState: state => states.push(state), createDecoder: () => worker });
  t.after(async () => { stopped.resolve(); await source.dispose(); });
  return { source, worker, events, states, stopped };
}

for (const action of ['finish', 'dispose']) test(`${action} waits for a worker already retiring after fallback`, { timeout: 5000 }, async t => {
  const f = fixture(t); await f.source.select(prepared); f.events.length = 0;
  f.source.push(Buffer.from('tail'), 123); await f.source.settled();
  f.source.fallback(new Error('decode failed'));
  assert.equal(rawText(f.events), 'tail');
  let complete = false; const ending = f.source[action]().then(() => { complete = true; });
  assert.strictEqual(f.source[action](), action === 'finish' ? f.source.finishPromise : f.source.disposePromise);
  await tick(); assert.equal(complete, false);
  assert.equal(f.states.some(state => state.state === 'completed'), false);
  f.stopped.resolve(); await ending;
  assert.equal(f.worker.disposals, 1); assert.equal(rawText(f.events), 'tail');
  if (action === 'finish') assert.equal(f.source.state, 'completed');
});

test('dispose also waits for graceful close already detached from the active worker', { timeout: 5000 }, async t => {
  const f = fixture(t), closing = gate();
  f.worker.close = () => { closing.resolve(); return f.stopped.promise; };
  await f.source.select(prepared); const ending = f.source.finish(); await closing.promise;
  assert.equal(f.source.worker, null);
  let disposed = false; const disposal = f.source.dispose().then(() => { disposed = true; });
  await tick(); assert.equal(disposed, false);
  f.stopped.resolve(); await Promise.all([ending, disposal]);
  assert.equal(f.states.some(state => state.state === 'completed'), false);
});

for (const action of ['finish', 'switch']) test(`${action} settles after graceful close failure and forced stop`, { timeout: 5000 }, async t => {
  const f = fixture(t), closing = gate();
  f.worker.close = async () => { closing.resolve(); throw new Error('close failed'); };
  await f.source.select(prepared); f.events.length = 0;
  f.source.push(Buffer.from('data'), 456); await f.source.settled();
  let complete = false;
  const ending = (action === 'finish' ? f.source.finish() : f.source.select(plain)).then(() => { complete = true; });
  await closing.promise; await tick(); assert.equal(complete, false);
  assert.equal(f.worker.disposals, 1);
  assert(f.events.some(event => event.kind === 'diagnostic' && event.message === 'close failed'));
  f.stopped.resolve(); await ending;
  assert.equal(rawText(f.events), 'data');
  if (action === 'switch') { f.source.push(Buffer.from('next'), 789); await f.source.finish(); assert.equal(rawText(f.events), 'datanext'); }
});

test('failed preload shares one stop with concurrent disconnect', { timeout: 5000 }, async t => {
  const f = fixture(t), starting = gate();
  f.worker.start = async () => { starting.resolve(); throw new Error('start failed'); };
  const selecting = f.source.select(prepared); const rejected = assert.rejects(selecting, /start failed/);
  await starting.promise; await tick();
  let finished = false; const ending = f.source.finish().then(() => { finished = true; });
  await tick(); assert.equal(finished, false); assert.equal(f.worker.disposals, 1);
  f.stopped.resolve(); await Promise.all([rejected, ending]);
  assert.equal(f.worker.disposals, 1); assert.equal(f.source.worker, null);
});

test('same-group reconnect waits for failed decoder stop while history and another group remain independent', { timeout: 5000 }, async t => {
  const history = new SerialHistory(), ports = [], sources = [], stopped = gate();
  class Port extends EventEmitter {
    constructor() { super(); ports.push(this); }
    open(callback) { this.isOpen = true; callback(); }
    close(callback) { this.isOpen = false; this.emit('close'); callback?.(); }
  }
  const active = new Map();
  const decoder = {
    async start(groupId, id) {
      const worker = new Worker();
      if (groupId === 'a' && !sources.some(item => item.groupId === 'a')) worker.dispose = () => { worker.closed = true; return stopped.promise; };
      const events = [], source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: () => worker });
      const item = { groupId, id, source, events }; sources.push(item); active.set(groupId, item); await source.select(prepared);
    },
    push(groupId, _id, bytes, at, receipt) { active.get(groupId).source.push(bytes, at, receipt); },
    finish(groupId) { return active.get(groupId).source.finish(); }
  };
  const service = new SerialSessionService({ createPort: () => new Port(), history, decoder });
  const connect = groupId => service.connect({ groupId, path: groupId, baudRate: 9600 });
  t.after(async () => {
    stopped.resolve(); for (const item of sources) await item.source.dispose();
    for (const session of service.sessions.values()) service.disconnect(session.groupId);
    await Promise.all([...service.sessions.values()].map(session => session.decoderDrain));
  });
  await connect('a'); await connect('b');
  const session = service.get('a'), oldId = session.remoteSessionId, old = sources[0];
  const owner = {}, lease = service.control.acquire('a', oldId, {}, owner);
  ports[0].emit('data', Buffer.from('old')); await old.source.settled();
  old.source.fallback(new Error('decode failed')); service.disconnect('a');
  assert.equal(history.get(oldId).connected, false);
  assert.throws(() => service.control.renew(lease.leaseId, owner), /lease/i);
  const reconnecting = connect('a'); await tick();
  assert.equal(ports.length, 2); assert.equal(sources.length, 2);
  ports[1].emit('data', Buffer.from('B')); await sources[1].source.settled();
  assert.equal(history.get(service.get('b').remoteSessionId).end, 1n);
  const page = await history.read(oldId, { view: 'raw', start: 'earliest' });
  assert.equal(Buffer.from(page.records[0].base64, 'base64').toString(), 'old');
  assert.equal(rawText(old.events), 'old');
  stopped.resolve(); await reconnecting;
  assert.equal(ports.length, 3); assert.notEqual(session.remoteSessionId, oldId);
  ports[0].emit('data', Buffer.from('late')); ports[2].emit('data', Buffer.from('new'));
  await sources[2].source.finish(); assert.equal(rawText(sources[2].events), 'new');
  assert.equal(history.get(oldId).end, 3n); assert.equal(history.get(session.remoteSessionId).end, 3n);
});

test('feed failure keeps collecting raw input while the failed worker stops', { timeout: 5000 }, async t => {
  const f = fixture(t);
  f.worker.feed = async () => { throw new Error('feed failed'); };
  await f.source.select(prepared); f.events.length = 0;
  f.source.push(Buffer.from('first'), 100); await f.source.settled();
  f.source.push(Buffer.from('next'), 200); await f.source.settled();
  assert.equal(rawText(f.events), 'firstnext');
  assert.deepEqual(f.events.filter(event => event.kind === 'raw').map(event => event.receivedAt), [100, 200]);
  let finished = false; const ending = f.source.finish().then(() => { finished = true; });
  await tick(); assert.equal(finished, false);
  f.stopped.resolve(); await ending; assert.equal(rawText(f.events), 'firstnext');
});

for (const action of ['finish', 'switch']) test(`${action} rejects a failed stop without a false completed state`, { timeout: 5000 }, async () => {
  const failure = new Error('stop failed'), worker = new Worker(), states = [];
  worker.close = async () => { throw new Error('close failed'); };
  worker.dispose = async () => { throw failure; };
  const source = new DecoderSource({ onEvents: () => {}, onState: state => states.push(state), createDecoder: () => worker });
  await source.select(prepared);
  const ending = action === 'finish' ? source.finish() : source.select(plain);
  await assert.rejects(ending, error => error === failure);
  await source.settled(); assert.equal(source.busy, false);
  if (action === 'switch') assert.equal(source.switchBoundary, null);
  if (action === 'switch') await assert.rejects(source.finish(), error => error === failure);
  assert.equal(states.some(state => state.state === 'completed'), false);
  await source.dispose(); assert.equal(source.stopError, failure);
});

for (const action of ['finish', 'dispose']) test(`${action} waits for the ready replacement while old close is pending`, { timeout: 5000 }, async t => {
  const oldStopped = gate(), nextStopped = gate(), closing = gate(), workers = [], states = [];
  const source = new DecoderSource({ onEvents: () => {}, onState: state => states.push(state),
    createDecoder: () => {
      const worker = new Worker();
      worker.dispose = () => { worker.closed = true; worker.disposals++; return (workers.indexOf(worker) === 0 ? oldStopped : nextStopped).promise; };
      if (!workers.length) worker.close = () => { closing.resolve(); return oldStopped.promise; };
      workers.push(worker); return worker;
    } });
  t.after(async () => { oldStopped.resolve(); nextStopped.resolve(); await source.dispose(); });
  await source.select(prepared);
  const selecting = source.select(prepared), rejected = assert.rejects(selecting, /ended|closed/);
  await closing.promise;
  let completed = false; const ending = source[action]().then(() => { completed = true; });
  oldStopped.resolve(); await tick();
  assert.equal(completed, false); assert.equal(workers[1].disposals, 1);
  nextStopped.resolve(); await Promise.all([ending, rejected]);
  assert.equal(source.worker, null); assert.equal(source.preloading.size, 0);
  assert.equal(workers[1].disposals, 1);
  assert.equal(states.filter(state => state.state === 'ready' && state.ready !== undefined).length, 1);
});

test('fallback finish waits for the real JSONL child close event', { timeout: 10000 }, async t => {
  const config = await prepareDecoder({ codecId: 'example.utf8-lines', manifestPath: path.join(__dirname, '../tools/log-codecs/example/decoder.json'), executable: 'python' });
  const events = []; let worker, processClosed = false;
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: preparedConfig => (worker = new ExternalDecoder(preparedConfig)) });
  t.after(() => source.dispose()); await source.select(config); events.length = 0;
  worker.child.once('close', () => { processClosed = true; });
  source.push(Buffer.from('tail'), 100); await source.settled();
  worker.fail(new Error('injected decoder failure'));
  await source.finish();
  assert.equal(processClosed, true); assert.equal(source.state, 'completed'); assert.equal(rawText(events), 'tail');
});
