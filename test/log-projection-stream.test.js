'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { ProjectionStream, PROJECTION_LIMITS } = require('../src/log-codecs/projection-stream');
const { DecoderSource } = require('../src/log-codecs/decoder-source');
const { SerialHistory } = require('../src/serial/serial-history');
const { SerialSessionService } = require('../src/serial/serial-session-service');
const { createLogCodecService } = require('../src/log-codecs/electron-service');
const { PIGWEED_CODEC_ID } = require('../src/log-codecs/config');
const plain = { config: { codecId: 'plain' }, manifest: null };
const prepared = { config: { codecId: PIGWEED_CODEC_ID }, manifest: { capabilities: { live: true } } };
const gate = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const tick = () => new Promise(resolve => setImmediate(resolve));
function projection(codecId = PIGWEED_CODEC_ID) {
  const events = [], stream = new ProjectionStream({ onEvent: event => events.push(event), now: () => 100 });
  stream.state({ projectionId: 'projection', codecId, state: 'ready', runId: 'run' });
  stream.bind('physical');
  const input = { projectionId: 'projection', sourceSessionId: 'physical', sourceRange: { start: '0', end: '4' },
    sourceSeqRange: { first: '1', last: '2' }, receivedAt: 23, runId: 'run' };
  return { events, stream, input };
}
class Worker extends EventEmitter {
  constructor() { super(); this.offset = 0; this.committed = 0; this.runId = 'run-' + Worker.count++; }
  async start() { this.ready = {}; }
  async feed(bytes) { this.offset += bytes.length; return { committed: this.committed, units: [], diagnostics: [] }; }
  async finish() {
    const start = this.committed; this.committed = this.offset;
    return { committed: this.offset, units: start < this.offset ? [{ kind: 'records', start, end: this.offset,
      records: [{ message: 'one', ending: 'lf' }, { message: 'two', ending: 'none' }] }] : [], diagnostics: [] };
  }
  async close() { this.closed = true; }
  async dispose() { this.closed = true; }
}
Worker.count = 0;
function sourceFixture(t, options = {}) {
  const events = [], local = [], stream = new ProjectionStream({ onEvent: event => events.push(event) });
  let source;
  source = new DecoderSource({ createDecoder: () => new Worker(),
    onEvents: batch => { stream.accept(batch); local.push(...batch); },
    onState: state => stream.state({ ...state, prepared: source.prepared }), ...options });
  t.after(() => source.dispose());
  const history = new SerialHistory(), sessionId = history.open({ groupId: 'a' });
  const push = (text, time) => { const bytes = Buffer.from(text); source.push(bytes, time, history.push(sessionId, bytes, time)); };
  return { events, local, stream, source, history, sessionId, push };
}

test('stable log records preserve Unicode, original levels and shared source ranges while excluding private fields', () => {
  const f = projection();
  const records = [
    { message: '中文\u001b]52;device\u0007', ending: 'lf', level: 'USER', module: 'LVGL', file: 'C:\\private\\user\\gui.c', line: 924,
      attributes: { pigweed: { flags: 1, token: '80b451e3', path: 'SECRET' }, password: 'SECRET' }, command: 'SECRET' },
    { message: 'second', ending: 'none', file: '/home/SECRET/main.c', line: 0 }
  ];
  f.stream.accept([{ ...f.input, kind: 'records', records, executable: 'SECRET' }]);
  const event = f.events[1];
  assert.equal(event.kind, 'log'); assert.equal(event.origin, 'device'); assert.equal(event.schemaVersion, 1);
  assert.deepEqual(event.sourceRange, f.input.sourceRange); assert.equal(event.receivedAt, 23);
  assert.deepEqual(event.records.map(record => record.recordIndex), [0, 1]);
  assert.equal(event.records[0].message, records[0].message); assert.equal(event.records[0].level, 'USER');
  assert.deepEqual(event.records[0].sourceLocation, { file: 'gui.c', line: 924 });
  assert.deepEqual(event.records[1].sourceLocation, { file: 'main.c', line: 0 });
  assert.deepEqual(event.records[0].attributes, { pigweed: { flags: 1, token: '80b451e3' } });
  assert(!JSON.stringify(event).includes('SECRET')); assert(!JSON.stringify(event).includes('private'));
  assert(JSON.stringify(event).includes('\\u001b'));
  assert(Object.isFrozen(event.records[0].attributes.pigweed));
  records[0].message = 'changed'; assert.notEqual(event.records[0].message, 'changed');
  assert.throws(() => { event.records[0].message = 'observer'; }, TypeError);
});

test('custom codec attributes, diagnostic messages, paths and unvalidated firmware claims are not projected', () => {
  const f = projection('custom');
  f.stream.accept([{ ...f.input, kind: 'records', records: [{ message: 'ok', ending: 'lf', attributes: { pigweed: { flags: 1 }, secret: 'SECRET' } }] },
    { ...f.input, kind: 'diagnostic', code: 'DECODE_FAILED', message: 'SECRET /home/user/decoder.py', stderr: 'SECRET' }]);
  assert.equal(f.events[1].records[0].attributes, undefined); assert.equal(f.events[2].message, undefined);
  assert.equal(f.events[2].origin, 'host'); assert.equal(f.events[2].code, 'DECODE_FAILED');
  const sha256 = 'a'.repeat(64);
  f.stream.state({ projectionId: 'projection', codecId: 'custom', state: 'ready', runId: 'run',
    prepared: { resources: { firmware: { path: 'SECRET', sha256, format: 'elf' } }, executable: 'SECRET', options: { secret: 'SECRET' } },
    ready: { adapterVersion: '1.2.3', resources: [{ key: 'firmware', sha256, validation: 'valid', path: 'SECRET' }],
      firmwareMatch: { status: 'matched', reason: 'SECRET' } } });
  const state = f.events.at(-1);
  assert.deepEqual(state.resources, [{ key: 'firmware', sha256, format: 'elf', validation: 'valid' }]);
  assert.equal(state.adapterVersion, '1.2.3'); assert.equal(state.firmwareMatch.status, 'unknown');
  assert(!JSON.stringify(f.events).includes('SECRET'));
});

test('raw spans retain only source metadata, preserve fallback reasons and never copy raw bytes', () => {
  const f = projection();
  f.stream.accept([{ ...f.input, kind: 'raw', reason: 'decode-fallback', bytes: Buffer.from('SECRET') }]);
  const event = f.events[1];
  assert.equal(event.kind, 'raw-span'); assert.equal(event.reason, 'decode-fallback');
  assert.deepEqual(event.sourceSeqRange, f.input.sourceSeqRange); assert.equal(event.bytes, undefined); assert.equal(event.text, undefined);
  assert(!JSON.stringify(event).includes('SECRET'));
});

test('unbound, foreign and missing provenance cannot fabricate device events or reuse physical identities', () => {
  const events = [], stream = new ProjectionStream({ onEvent: event => events.push(event) });
  stream.state({ projectionId: 'p', codecId: 'plain', state: 'ready' });
  stream.accept([{ projectionId: 'p', kind: 'raw', bytes: Buffer.from('SECRET') }]); assert.equal(events.length, 0);
  stream.bind('physical'); stream.bind('physical'); assert.throws(() => stream.bind('other'), /already bound/);
  assert.equal(events[0].sessionId, 'physical');
  stream.accept([{ kind: 'raw', projectionId: 'p', sourceSessionId: 'foreign', sourceRange: { start: '0', end: '1' } },
    { kind: 'records', projectionId: 'p', sourceSessionId: 'physical', records: [{ message: 'SECRET' }] }]);
  assert(events.slice(1).every(event => event.kind === 'diagnostic' && event.code === 'PROJECTION_SOURCE_INVALID'));
  assert(!JSON.stringify(events).includes('SECRET')); assert.throws(() => new ProjectionStream({ onEvent() {} }).bind(1));
});

test('projection sequence stays precise and source evidence copies only approved range fields', () => {
  const f = projection(); f.stream.current.seq = 9007199254740997n;
  f.stream.accept([{ ...f.input, sourceRange: { start: '9007199254740998', end: '9007199254741002', secret: 'SECRET' },
    sourceSeqRange: { first: '9007199254740998', last: '9007199254740999', secret: 'SECRET' }, kind: 'raw', bytes: Buffer.alloc(4) }]);
  assert.equal(f.events[1].eventSeq, '9007199254740998');
  assert.equal(f.events[1].sourceRange.start, '9007199254740998'); assert(!JSON.stringify(f.events).includes('SECRET'));
});

test('an oversized multi-record unit becomes one explicit error with its source range instead of truncated messages', () => {
  const f = projection();
  f.stream.accept([{ ...f.input, kind: 'records', records: [{ message: '中'.repeat(PROJECTION_LIMITS.eventBytes), ending: 'lf' }] }]);
  const event = f.events[1];
  assert.equal(event.code, 'PROJECTION_EVENT_TOO_LARGE'); assert.equal(event.kind, 'diagnostic');
  assert.deepEqual(event.sourceRange, f.input.sourceRange); assert.equal(event.records, undefined);
  assert(Buffer.byteLength(JSON.stringify(event)) <= PROJECTION_LIMITS.eventBytes);
  f.stream.accept([{ ...f.input, kind: 'raw', bytes: Buffer.alloc(4) }]); assert.equal(f.events[2].eventSeq, '3');
});

test('codec switch finishes the old projection and announces its successor while raw history remains continuous', async t => {
  const f = sourceFixture(t); await f.source.select(prepared); const old = f.source.projectionId;
  f.stream.bind(f.sessionId);
  f.push('ab', 11); f.push('cd', 22); await f.source.settled();
  await f.source.select(plain); const next = f.source.projectionId;
  f.push('e', 33); await f.source.finish();
  const log = f.events.find(event => event.kind === 'log'); assert.equal(log.records.length, 2);
  assert.equal(log.receivedAt, 11); assert.deepEqual(log.sourceSeqRange, { first: '1', last: '2' });
  const ending = f.events.filter(event => event.projectionId === old).at(-1);
  assert.equal(ending.state, 'completed'); assert.equal(ending.nextProjectionId, next);
  const boundary = f.events.find(event => event.kind === 'codec-boundary' && event.reason === 'switch' && event.projectionId === old);
  assert.equal(boundary.nextProjectionId, next); assert.notEqual(old, next);
  for (const projectionId of [old, next]) {
    const selected = f.events.filter(event => event.projectionId === projectionId);
    assert.deepEqual(selected.map(event => event.eventSeq), selected.map((_event, index) => String(index + 1)));
    assert.equal(selected.at(-1).state, 'completed');
  }
  assert.equal(f.history.get(f.sessionId).end, 5n);
});

test('offset-limit rotation changes only run identity and keeps one projection with continuous sequence', async t => {
  const f = sourceFixture(t, { runByteLimit: 2 }); await f.source.select(prepared); const id = f.source.projectionId;
  f.stream.bind(f.sessionId);
  f.push('abcde', 44); await f.source.settled(); await f.source.finish();
  assert(f.events.every(event => event.projectionId === id));
  assert.equal(f.events.filter(event => event.kind === 'codec-boundary' && event.reason === 'offset-limit').length, 2);
  assert.equal(f.events.filter(event => event.state === 'completed').length, 1);
  assert.equal(new Set(f.events.filter(event => event.kind === 'log').map(event => event.runId)).size, 3);
  assert.deepEqual(f.events.map(event => event.eventSeq), f.events.map((_event, index) => String(index + 1)));
});

test('RX ending and projection completion are separate; failed stop never reports completed', async t => {
  for (const fail of [false, true]) {
    const stopping = gate(), reached = gate();
    const f = sourceFixture(t, { createDecoder: () => {
      const worker = new Worker(); worker.close = async () => { reached.resolve(); await stopping.promise; if (fail) throw new Error('SECRET'); };
      if (fail) worker.dispose = async () => { throw new Error('SECRET_STOP'); }; return worker;
    } });
    await f.source.select(prepared); f.stream.bind(f.sessionId); f.push('tail', 55); await f.source.settled(); f.history.close(f.sessionId);
    const finishing = f.source.finish(); await reached.promise;
    assert.equal(f.history.get(f.sessionId).connected, false); assert(!f.events.some(event => event.state === 'completed'));
    assert(f.events.some(event => event.state === 'draining')); stopping.resolve();
    if (fail) { await assert.rejects(finishing, /SECRET_STOP/); assert.equal(f.events.at(-1).state, 'failed'); }
    else { await finishing; assert.equal(f.events.at(-1).state, 'completed'); }
    assert(!JSON.stringify(f.events).includes('SECRET'));
  }
});

function serviceFixture(t) {
  const handles = {}, outputs = [], errors = [];
  const service = createLogCodecService({ ipcMain: { handle: (name, fn) => { handles[name] = fn; }, on() {} },
    dialog: { showMessageBox: async () => ({ response: 1 }) },
    getWindow: () => null, builtinDirectory: path.join(__dirname, '../tools/log-codecs/pigweed'),
    getGroupConfig: () => ({}), saveGroupConfig() {}, onProjectionError: error => errors.push(error) });
  service.subscribeProjections(event => outputs.push(event)); t.after(() => service.dispose());
  return { service, handles, outputs, errors };
}

test('production service binds the public session after decoder start and shares events without a window or new workers', async t => {
  const f = serviceFixture(t), history = new SerialHistory(), ports = [];
  class Port extends EventEmitter {
    open(callback) { this.isOpen = true; callback(); }
    close() { this.isOpen = false; this.emit('close'); }
  }
  const core = new SerialSessionService({ history, decoder: f.service, createPort: () => { const port = new Port(); ports.push(port); return port; } });
  await core.connect({ groupId: 'a', path: 'COM1', baudRate: 9600 }); const first = core.get('a').remoteSessionId;
  assert.equal(f.outputs[0].sessionId, first); assert.equal(f.outputs[0].kind, 'codec-state');
  const another = [], unsubscribe = f.service.subscribeProjections(event => another.push(event));
  f.service.subscribeProjections(() => { throw new Error('observer failed'); });
  ports[0].emit('data', Buffer.from('raw')); await tick();
  assert.equal(another[0], f.outputs.at(-1)); assert.equal(another[0].kind, 'raw-span'); assert.equal(f.errors.length, 1);
  const last = another.length; unsubscribe(); core.disconnect('a'); await core.get('a').decoderDrain;
  assert.equal(another.length, last); assert.equal(f.outputs.at(-1).state, 'completed');
  await core.connect({ groupId: 'a', path: 'COM1', baudRate: 9600 }); const next = core.get('a').remoteSessionId;
  assert.notEqual(next, first); assert.equal(f.outputs.at(-1).sessionId, next);
  const before = f.outputs.length; f.service.bindSession('a', 1, 'stale'); assert.equal(f.outputs.length, before);
  core.disconnect('a'); await core.get('a').decoderDrain;
});

test('history allocation failure leaves decoding local and cannot publish a guessed public session', async t => {
  const f = serviceFixture(t), history = new SerialHistory(); history.open = () => { throw new Error('full'); };
  class Port extends EventEmitter { open(cb) { this.isOpen = true; cb(); } close() { this.isOpen = false; this.emit('close'); } }
  let port;
  const core = new SerialSessionService({ history, decoder: f.service, createPort: () => (port = new Port()) });
  await core.connect({ groupId: 'a', path: 'COM1', baudRate: 9600 }); port.emit('data', Buffer.from('local')); await tick();
  core.disconnect('a'); await core.get('a').decoderDrain; assert.equal(f.outputs.length, 0);
});


test('real JSONL decoder projects delayed Unicode tails for the same physical source without a second decode', async t => {
  const f = serviceFixture(t), history = new SerialHistory(), id = history.open({ groupId: 'a' });
  const connection = await f.service.start('a', 1, { codecId: 'example.utf8-lines',
    manifestPath: path.join(__dirname, '../tools/log-codecs/example/decoder.json'), executable: 'python' });
  assert.equal(connection.source.state, 'ready');
  f.service.bindSession('a', 1, id);
  const bytes = Buffer.from('中文\ntail');
  for (let index = 0; index < bytes.length; index++) {
    const part = bytes.subarray(index, index + 1), time = 100 + index;
    f.service.push('a', 1, part, time, history.push(id, part, time));
  }
  await connection.source.settled(); history.close(id); await f.service.finish('a', 1);
  const log = f.outputs.find(event => event.kind === 'log');
  assert.equal(log.records[0].message, '中文'); assert.equal(log.receivedAt, 100);
  assert.deepEqual(log.sourceSeqRange, { first: '1', last: '7' });
  assert.equal(log.sessionId, id); assert(f.outputs.some(event => event.kind === 'raw-span'));
  assert.equal(f.outputs.at(-1).state, 'completed'); assert.equal(connection.source.worker, null);
});

test('failed preloading leaves the old projection usable and failed stopping does not complete or activate a successor', async t => {
  for (const phase of ['preload', 'stop']) {
    let index = 0;
    const f = sourceFixture(t, { createDecoder: () => {
      const worker = new Worker(), current = index++;
      if (phase === 'preload' && current === 1) worker.start = async () => { throw new Error('SECRET_PRELOAD'); };
      if (phase === 'stop' && current === 0) {
        worker.close = async () => { throw new Error('SECRET_CLOSE'); };
        worker.dispose = async () => { throw new Error('SECRET_STOP'); };
      }
      return worker;
    } });
    await f.source.select(prepared); f.stream.bind(f.sessionId); const old = f.source.projectionId;
    f.push('before', 60); await f.source.settled();
    await assert.rejects(f.source.select(prepared), /SECRET/);
    assert.equal(f.source.projectionId, old); assert(!f.events.some(event => event.state === 'completed'));
    if (phase === 'preload') { f.push('after', 61); await f.source.finish(); assert.equal(f.events.at(-1).state, 'completed'); }
    else assert.equal(f.events.at(-1).state, 'failed');
    assert(!JSON.stringify(f.events).includes('SECRET'));
  }
});

test('completed streams ignore late output and state repetition without changing the last terminal event', () => {
  const f = projection();
  f.stream.state({ projectionId: 'projection', codecId: PIGWEED_CODEC_ID, state: 'completed' });
  const last = f.events.at(-1), count = f.events.length;
  f.stream.accept([{ ...f.input, kind: 'raw', bytes: Buffer.from('late') }]);
  f.stream.state({ projectionId: 'projection', codecId: PIGWEED_CODEC_ID, state: 'ready' });
  assert.equal(f.events.length, count); assert.equal(f.events.at(-1), last); assert.equal(last.state, 'completed');
});
