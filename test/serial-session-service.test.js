'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { SerialSessionService } = require('../src/serial/serial-session-service');
const { SerialHistory } = require('../src/serial/serial-history');
const tick = () => new Promise(resolve => setImmediate(resolve));
const gate = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

function fixture(t, hooks = {}) {
  const ports = [], events = [], starts = [], finishes = [], writes = [];
  const history = new SerialHistory();
  class Port extends EventEmitter {
    constructor(options) { super(); this.options = options; this.isOpen = false; ports.push(this); }
    open(callback) { this.opened = error => { this.isOpen = !error; callback(error); }; if (!this.deferOpen) queueMicrotask(() => this.opened()); }
    close(callback) { this.isOpen = false; this.emit('close'); callback?.(); }
    write(bytes, callback) { writes.push(Buffer.from(bytes)); callback(null); }
    drain(callback) { callback(null); }
  }
  const service = new SerialSessionService({
    createPort: options => new Port(options), history,
    decoder: { start: async (...args) => starts.push(args), push: () => {}, finish: async (...args) => finishes.push(args) },
    onConnected: session => events.push(['connected', session.groupId, session.connectionSessionId]),
    onData: (session, bytes, id) => events.push(['data', session.groupId, id, bytes.toString()]),
    onError: (session, error) => events.push(['error', session.groupId, error.message]),
    onDisconnected: session => events.push(['disconnected', session.groupId]),
    onDrained: session => events.push(['drained', session.groupId, session.connectionSessionId]),
    ...hooks
  });
  const connect = (groupId = 'a', path = 'COM1', options = {}) => service.connect({ groupId, path, baudRate: '9600', ...options });
  t.after(async () => {
    for (const session of service.sessions.values()) service.disconnect(session.groupId);
    await Promise.all([...service.sessions.values()].map(session => session.decoderDrain));
  });
  return { service, history, ports, events, starts, finishes, writes, connect };
}

test('core connects, reads, writes and closes without Electron or a display adapter', async t => {
  const f = fixture(t); const result = await f.connect(' a ', 'COM1', { requestId: 'req', sendEncoding: 'gbk' });
  const session = f.service.get('a');
  assert.equal(result.groupId, 'a'); assert.equal(session.rendererRequestId, 'req');
  assert.equal(session.sendEncoding, 'gbk'); assert.equal(session.throughput.rxHistory, undefined);
  assert.deepEqual(f.ports[0].options, { path: 'COM1', baudRate: 9600, dataBits: 8, stopBits: 1, parity: 'none', autoOpen: false });
  f.ports[0].emit('data', Buffer.from('RX'));
  assert.equal(f.history.get(session.remoteSessionId).end, 2n);
  assert.equal(session.throughput.rxCurrentBytes, 2);
  const write = await f.service.control.writeLocal({ groupId: 'a', sessionId: result.sessionId }, Buffer.from('TX'));
  assert.equal(write.ok, true); assert.equal(f.writes[0].toString(), 'TX');
  assert.equal(session.throughput.txCurrentBytes, 2);
  f.service.disconnect('a'); await session.decoderDrain;
  assert.equal(f.history.get(session.remoteSessionId).connected, false);
  assert.equal(f.service.claims.size(), 0); assert.equal(session.port, null);
  assert.deepEqual(f.events.map(event => event[0]), ['connected', 'data', 'disconnected', 'drained']);
});

test('target claims are checked before closing the current group and stale port events are ignored', async t => {
  const f = fixture(t); await f.connect('a', 'COM1'); await f.connect('b', 'COM2');
  const old = f.ports[0];
  await assert.rejects(f.connect('a', 'com2'), /SERIAL_PORT_IN_USE/); assert.equal(old.isOpen, true);
  await f.connect('a', 'COM3'); const id = f.service.get('a').remoteSessionId;
  const before = f.events.length;
  old.emit('data', Buffer.from('OLD')); old.emit('error', new Error('late')); old.emit('close');
  assert.equal(f.events.length, before); assert.equal(f.service.get('a').port, f.ports[2]);
  f.ports[1].emit('data', Buffer.from('B')); f.ports[2].emit('data', Buffer.from('A'));
  assert.equal(f.history.get(id).end, 1n); assert.equal(f.service.claims.ownerOf('COM2'), 'b');
});

test('physical close ends history and leases immediately while reconnect waits for decoder drain', async t => {
  const draining = gate(), reached = gate(); const f = fixture(t);
  await f.connect(); const session = f.service.get('a'), oldId = session.remoteSessionId, oldGeneration = session.connectionSessionId;
  const owner = {}, lease = f.service.control.acquire('a', oldId, {}, owner);
  f.service.decoder.finish = async () => { reached.resolve(); await draining.promise; };
  f.ports[0].close(); await reached.promise;
  assert.equal(f.history.get(oldId).connected, false);
  assert.throws(() => f.service.control.renew(lease.leaseId, owner), /lease/i);
  assert.equal(session.port, null); assert.equal(f.service.claims.size(), 0);
  const next = f.connect(); await tick(); assert.equal(f.ports.length, 1);
  draining.resolve(); await next;
  assert.notEqual(session.remoteSessionId, oldId); assert.notEqual(session.connectionSessionId, oldGeneration);
  assert(f.events.findIndex(event => event[0] === 'drained') < f.events.findLastIndex(event => event[0] === 'connected'));
});

test('disconnect during old drain cancels reconnect before starting another decoder or port', async t => {
  const draining = gate(), reached = gate(); const f = fixture(t); await f.connect();
  f.service.decoder.finish = async () => { reached.resolve(); await draining.promise; };
  const pending = f.connect('a', 'COM2'); await reached.promise;
  f.service.disconnect('a'); draining.resolve(); await assert.rejects(pending, /cancelled/);
  assert.equal(f.ports.length, 1); assert.equal(f.starts.length, 1); assert.equal(f.service.claims.size(), 0);
});

test('disconnect during decoder startup prevents port creation and drains only that connection', async t => {
  const loading = gate(), reached = gate(); const f = fixture(t);
  f.service.decoder.start = async () => { reached.resolve(); await loading.promise; };
  const pending = f.connect(); await reached.promise; f.service.disconnect('a'); loading.resolve();
  await assert.rejects(pending, /cancelled/);
  assert.equal(f.ports.length, 0); assert.equal(f.finishes.length, 1); assert.equal(f.service.claims.size(), 0);
});

test('late successful open after cancellation closes its port and rejects duplicate attempts', async t => {
  const f = fixture(t); const create = f.service.createPort;
  f.service.createPort = options => { const port = create(options); port.deferOpen = true; return port; };
  const pending = f.connect(); await tick();
  await assert.rejects(f.connect('a', 'COM2'), /already in progress/);
  f.service.disconnect('a'); assert.equal(f.service.claims.ownerOf('COM1'), 'a');
  f.ports[0].opened(); await assert.rejects(pending, /cancelled/);
  assert.equal(f.ports[0].isOpen, false); assert.equal(f.service.claims.size(), 0);
  assert.equal(f.history.list().length, 0); assert.equal(f.events.some(event => event[0] === 'connected'), false);
});

test('constructor and open failures release claims and settle decoder before reuse', async t => {
  for (const phase of ['construct', 'open']) {
    const f = fixture(t), create = f.service.createPort;
    f.service.createPort = options => {
      if (phase === 'construct') throw new Error('construct failed');
      const port = create(options); port.open = callback => queueMicrotask(() => callback(new Error('open failed'))); return port;
    };
    await assert.rejects(f.connect(), /failed/);
    assert.equal(f.finishes.length, 1); assert.equal(f.service.claims.size(), 0);
    f.service.createPort = create; await f.connect(); assert.equal(f.service.get('a').port.isOpen, true);
  }
});

test('same-port close failure restores the live claim and leaves other groups untouched', async t => {
  const f = fixture(t); await f.connect(); await f.connect('b', 'COM2');
  const port = f.ports[0], close = port.close;
  port.close = callback => callback(new Error('close failed'));
  await assert.rejects(f.connect(), /close failed/);
  assert.equal(f.service.claims.ownerOf('COM1'), 'a'); assert.equal(f.ports[1].isOpen, true);
  await assert.rejects(f.connect('c', 'COM1'), /SERIAL_PORT_IN_USE/);
  port.close = close;
});

test('history capacity failure cannot retain the previous physical session identity', async t => {
  const warnings = []; const f = fixture(t, { onWarning: error => warnings.push(error) }); await f.connect();
  const session = f.service.get('a'), old = session.remoteSessionId;
  f.history.open = () => { throw new Error('history full'); };
  await f.connect();
  assert.equal(session.remoteSessionId, null); assert.equal(f.history.get(old).connected, false);
  assert.equal(warnings.length, 1); assert.equal(session.port.isOpen, true);
});

test('close during open is fenced and cannot report a successful connection afterward', async t => {
  const f = fixture(t), create = f.service.createPort;
  f.service.createPort = options => { const port = create(options); port.deferOpen = true; return port; };
  const pending = f.connect(); await tick(); f.ports[0].emit('close'); f.ports[0].opened();
  await assert.rejects(pending, /cancelled/);
  assert.equal(f.service.claims.size(), 0); assert.equal(f.history.list().length, 0);
});

test('disconnect during asynchronous log preparation releases the reserved target without opening', async t => {
  const loading = gate(), reached = gate();
  const f = fixture(t, { beforeConnect: async () => { reached.resolve(); await loading.promise; } });
  const pending = f.connect(); await reached.promise; f.service.disconnect('a'); loading.resolve();
  await assert.rejects(pending, /cancelled/);
  assert.equal(f.ports.length, 0); assert.equal(f.starts.length, 0); assert.equal(f.service.claims.size(), 0);
});

test('decoder drain failure is reported once and fences same-group reconnect', async t => {
  const f = fixture(t); await f.connect(); await f.connect('b', 'COM2');
  const session = f.service.get('a'), oldId = session.remoteSessionId, generation = session.connectionSessionId;
  f.service.decoder.finish = async groupId => { if (groupId === 'a') throw new Error('decoder stop failed'); };
  f.ports[0].close(); await tick();
  await assert.rejects(session.decoderDrain, /decoder stop failed/);
  assert.equal(f.history.get(oldId).connected, false); assert.equal(session.port, null);
  assert.equal(f.events.filter(event => event[0] === 'error').length, 1);
  assert.deepEqual(f.events.find(event => event[0] === 'error'), ['error', 'a', 'decoder stop failed']);
  assert.equal(f.events.some(event => event[0] === 'drained' && event[1] === 'a'), false);
  assert.equal(session.connectionSessionId, generation);
  await assert.rejects(f.connect('a', 'COM3'), /decoder stop failed/);
  assert.equal(f.ports.length, 2); assert.equal(f.service.claims.ownerOf('COM3'), null);
  f.ports[1].emit('data', Buffer.from('B'));
  assert.equal(f.history.get(f.service.get('b').remoteSessionId).end, 1n);
  // The rejected drain remains on the live session; replace it only in fixture teardown.
  session.decoderDrain = Promise.resolve();
});
