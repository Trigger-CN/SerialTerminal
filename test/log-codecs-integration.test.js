'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { DecoderSource } = require('../src/log-codecs/decoder-source');
const { ExternalDecoder, prepareDecoder, validateResult, LIMITS } = require('../src/log-codecs/external-decoder');
const { decodeFile, PREVIEW_LIMIT } = require('../src/log-codecs/offline');
const { createLogCodecService, assertExportTarget, commitTemporaryOutput } = require('../src/log-codecs/electron-service');
const builtin = path.join(__dirname, '../tools/log-codecs/pigweed');
const example = path.join(__dirname, '../tools/log-codecs/example/decoder.json');
const plain = { config: { codecId: 'plain' }, manifest: null };
const fake = id => ({ config: { codecId: id }, manifest: { capabilities: { live: true } } });
const tick = () => new Promise(resolve => setImmediate(resolve));
function temp(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'serial-codec-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}
class Pass extends EventEmitter {
  constructor() { super(); this.offset = 0; }
  async start() { this.ready = {}; }
  async feed(bytes) {
    const start = this.offset; this.offset += bytes.length;
    return { committed: this.offset, units: bytes.length ? [{ start, end: this.offset, kind: 'raw' }] : [], diagnostics: [] };
  }
  async finish() { return { committed: this.offset, units: [], diagnostics: [] }; }
  dispose() { this.closed = true; }
  async close() { this.dispose(); }
}

test('one large RX entry is split into bounded feeds without mutating queued bytes', async () => {
  const events = [], feeds = [];
  const worker = new Pass();
  const original = worker.feed.bind(worker);
  worker.feed = bytes => { feeds.push(bytes.length); return original(bytes); };
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: () => worker });
  await source.select(fake('pass'));
  const bytes = Buffer.alloc(3 * LIMITS.maxFeedBytes + 17, 0xab);
  source.push(bytes, 123);
  await source.finish();
  assert.deepEqual(feeds, [65536, 65536, 65536, 17]);
  assert.deepEqual(Buffer.concat(events.filter(event => event.kind === 'raw').map(event => event.bytes)), bytes);
});

test('old finish failure never consumes bytes after a pending switch boundary', async () => {
  let release;
  const finishing = new Promise(resolve => { release = resolve; });
  class Old extends Pass {
    async feed(bytes) { this.offset += bytes.length; return { committed: 0, units: [], diagnostics: [] }; }
    async finish() { await finishing; throw new Error('old finish failed'); }
  }
  const events = [];
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: prepared => prepared.config.codecId === 'old' ? new Old() : new Pass() });
  await source.select(fake('old'));
  source.push(Buffer.from('old'), 1); await source.settled();
  const switching = source.select(fake('next'));
  await tick();
  source.push(Buffer.from('next'), 2);
  release(); await switching; await source.finish();
  const raw = events.filter(event => event.kind === 'raw');
  assert.equal(raw.map(event => event.bytes.toString()).join(''), 'oldnext');
  assert.equal(raw.find(event => event.bytes.toString() === 'next').codecId, 'next');
  assert.deepEqual(raw.map(event => event.sourceRange), [{ start: '0', end: '3' }, { start: '3', end: '7' }]);
});

test('preload failure leaves the current decoder running', async () => {
  class Bad extends Pass { async start() { throw new Error('bad resources'); } }
  const events = [];
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: prepared => prepared.config.codecId === 'bad' ? new Bad() : new Pass() });
  await source.select(fake('good'));
  await assert.rejects(source.select(fake('bad')), /bad resources/);
  source.push(Buffer.from('ok'), 1); await source.finish();
  assert.equal(events.find(event => event.kind === 'raw').codecId, 'good');
});
test('finish waits for a preloading decoder and never activates it after disconnect', async () => {
  let releaseStart, releaseStop;
  const startGate = new Promise(resolve => { releaseStart = resolve; });
  const events = [];
  class Slow extends Pass {
    async start() { await startGate; this.ready = {}; }
    dispose() {
      this.closed = true;
      this.disposing = true;
      this.stopPromise ||= new Promise(resolve => { releaseStop = resolve; });
      return this.stopPromise;
    }
  }
  let worker;
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: () => (worker = new Slow()) });
  const selecting = source.select(fake('slow'));
  source.push(Buffer.from('tail'), 10);
  await source.settled();
  const finishing = source.finish();
  await tick();
  assert.equal(worker.disposing, true);
  let finished = false; finishing.then(() => { finished = true; });
  releaseStart();
  await tick();
  assert.equal(finished, false);
  releaseStop();
  await assert.rejects(selecting, /ended/);
  await finishing;
  assert.equal(source.worker, null);
  assert.equal(Buffer.concat(events.filter(event => event.kind === 'raw').map(event => event.bytes)).toString(), 'tail');
});


test('raw ranges split by receive timestamp even when one result commits several feeds', async () => {
  class Buffered extends Pass {
    async feed(bytes) { this.offset += bytes.length; return { committed: 0, units: [], diagnostics: [] }; }
    async finish() { return { committed: this.offset, units: [{ kind: 'raw', start: 0, end: this.offset }], diagnostics: [] }; }
  }
  const events = [];
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: () => new Buffered() });
  await source.select(fake('buffered'));
  source.push(Buffer.from('a'), 100); source.push(Buffer.from('b'), 200); await source.finish();
  assert.deepEqual(events.filter(event => event.kind === 'raw').map(event => event.receivedAt), [100, 200]);
});

test('response budgets reject excessive text, attributes and nested payloads', () => {
  const result = record => ({ committed: 1, units: [{ kind: 'records', start: 0, end: 1, records: [record] }], diagnostics: [] });
  assert.throws(() => validateResult(result({ message: 'x'.repeat(2 * 1024 * 1024 + 1), ending: 'lf' }), 0, 1), /Too much/);
  let nested = {}; for (let index = 0; index < 10; index++) nested = { nested };
  assert.throws(() => validateResult(result({ message: 'x', ending: 'lf', attributes: nested }), 0, 1), /nesting/);
});

test('custom adapter example decodes Unicode lines and preserves an incomplete tail', async t => {
  const prepared = await prepareDecoder({ codecId: 'example.utf8-lines', manifestPath: example, executable: 'python' }, builtin);
  const worker = new ExternalDecoder(prepared); t.after(() => worker.dispose());
  await worker.start('file');
  const input = Buffer.from('中文\ntrailing');
  const response = await worker.feed(input);
  assert.equal(response.units[0].records[0].message, '中文');
  assert.equal((await worker.finish('eof')).units[0].kind, 'raw');
  await worker.close();
});

test('protocol errors, process exits and request timeouts reject the owned process', async t => {
  const directory = temp(t);
  for (const [name, body, expected] of [
    ['banner', "process.stdout.write('banner\\n')", /JSON|Unexpected/],
    ['exit', 'process.exit(7)', /exited/],
    ['timeout', 'setInterval(() => {}, 1000)', /timed out/]
  ]) {
    const file = path.join(directory, `${name}.js`); fs.writeFileSync(file, body);
    const worker = new ExternalDecoder({ executable: process.execPath, args: [file], directory, resources: {}, options: {}, manifest: {} }, { initTimeoutMs: name === 'timeout' ? 150 : 5000 });
    try { await assert.rejects(worker.start(), expected); } finally { await worker.dispose(); }
    assert.equal(worker.closed, true);
  }
});

test('Pigweed rejects empty databases, changed resources and conflicting manifest hashes', async t => {
  const directory = temp(t); const csv = path.join(directory, 'tokens.csv'); const manifest = path.join(directory, 'manifest.json');
  const config = { codecId: 'pigweed-base64-metadata-v1', executable: 'python', resourceBindings: { firmware: { path: csv, format: 'token-csv' } } };
  fs.writeFileSync(csv, '');
  let prepared = await prepareDecoder(config, builtin);
  let worker = new ExternalDecoder(prepared); await assert.rejects(worker.start(), /No Pigweed tokens/); await worker.dispose();
  fs.writeFileSync(csv, '12345678,          ,"Hello %d"\n');
  prepared = await prepareDecoder(config, builtin); fs.appendFileSync(csv, '87654321,          ,"Other"\n');
  worker = new ExternalDecoder(prepared); await assert.rejects(worker.start(), /changed while loading/); await worker.dispose();
  fs.writeFileSync(manifest, JSON.stringify({ csv_sha256: '0'.repeat(64) }));
  config.resourceBindings.manifest = { path: manifest, format: 'manifest' };
  worker = new ExternalDecoder(await prepareDecoder(config, builtin));
  await assert.rejects(worker.start(), /does not match manifest/); await worker.dispose();
});

test('offline preview is bounded while full export preserves every byte', async t => {
  const directory = temp(t), inputPath = path.join(directory, 'input.log'), outputPath = path.join(directory, 'decoded.txt');
  const input = Buffer.from('abc\n'.repeat(PREVIEW_LIMIT / 4 + 100)); fs.writeFileSync(inputPath, input);
  let preview = '';
  const result = await decodeFile({ inputPath, outputPath, prepared: plain, job: {}, onProgress: value => { preview += value.text || ''; } });
  assert.equal(result.truncated, true); assert.equal(Buffer.byteLength(preview), PREVIEW_LIMIT);
  assert.deepEqual(fs.readFileSync(outputPath), input);
  await assert.rejects(decodeFile({ inputPath, outputPath: inputPath, prepared: plain, job: {}, onProgress() {} }), /must not overwrite/);
});
test('offline export claims a missing target atomically and preserves a racing destination', async t => {
  const directory = temp(t);
  const inputPath = path.join(directory, 'input.log');
  const outputPath = path.join(directory, 'decoded.txt');
  const temporaryPath = path.join(directory, 'decoded.tmp');
  fs.writeFileSync(inputPath, 'input');
  await assert.doesNotReject(assertExportTarget(outputPath, [inputPath]));
  fs.writeFileSync(temporaryPath, 'decoded');
  fs.writeFileSync(outputPath, 'racer', { flag: 'wx' });
  await assert.rejects(commitTemporaryOutput(temporaryPath, outputPath), { code: 'OUTPUT_EXISTS' });
  assert.equal(fs.readFileSync(outputPath, 'utf8'), 'racer');
  await fs.promises.unlink(outputPath);
  await commitTemporaryOutput(temporaryPath, outputPath);
  assert.equal(fs.readFileSync(outputPath, 'utf8'), 'decoded');
  await assert.rejects(fs.promises.stat(temporaryPath), { code: 'ENOENT' });
  await assert.rejects(assertExportTarget(outputPath, [inputPath]), { code: 'OUTPUT_EXISTS' });
});


test('offline cancellation terminates work before all input is read', async t => {
  const directory = temp(t), inputPath = path.join(directory, 'input.log'); fs.writeFileSync(inputPath, Buffer.alloc(200000));
  const job = {};
  await assert.rejects(decodeFile({ inputPath, prepared: plain, job, onProgress: value => { if (value.bytesRead) job.cancel(); } }), /cancelled/);
});

test('Electron service keeps groups isolated and drains only after renderer acknowledgement', async () => {
  const handles = {}, listeners = {}, events = [];
  const configs = new Map([['a', {}], ['b', {}]]);
  const service = createLogCodecService({ ipcMain: { handle: (name, fn) => { handles[name] = fn; }, on: (name, fn) => { listeners[name] = fn; } },
    dialog: {}, getWindow: () => ({ isDestroyed: () => false, webContents: { send: (name, payload) => events.push({ name, payload }) } }),
    builtinDirectory: builtin, getGroupConfig: id => configs.get(id), saveGroupConfig: (id, receiveCodec) => configs.set(id, { receiveCodec }) });
  await service.start('a', 1, null, 10); await service.start('b', 1, null, 20);
  service.push('a', 1, Buffer.from('A'), 100); service.push('b', 1, Buffer.from('B'), 200);
  let finished = false; const ending = service.finish('a', 1).then(() => { finished = true; });
  await tick(); assert.equal(finished, false);
  const outputs = events.filter(event => event.name === 'serial-decoded-output').flatMap(event => event.payload.events.filter(item => item.kind === 'raw').map(item => [event.payload.groupId, item.bytes.toString()]));
  assert.deepEqual(outputs, [['a', 'A'], ['b', 'B']]);
  listeners['serial-decoder-ack']({}, { groupId: 'b', sessionId: 1 }); await tick(); assert.equal(finished, false);
  listeners['serial-decoder-ack']({}, { groupId: 'a', sessionId: 1 }); await ending;
  service.dispose();
});

test('late decoded events cannot fall back to the default group or revive an ended session', () => {
  const vm = require('node:vm');
  const renderer = fs.readFileSync(path.join(__dirname, '../renderer.js'), 'utf8');
  const handlers = {}, delivered = [], sent = [];
  const sessions = new Map([['default', 1], ['other', 1]]), ended = new Map();
  const context = vm.createContext({
    ipcRenderer: { on: (name, fn) => { handlers[name] = fn; }, send: (...args) => sent.push(args) },
    serialConnectionSessions: sessions, serialDecoderEndedSessions: ended,
    serialGroups: [{ id: 'default' }, { id: 'other' }],
    serialGroupRegistry: { getGroup: id => ['default', 'other'].includes(id) ? {} : null },
    serialRuntimes: { get: () => ({}) }, getGroupDisplay: () => ({ receiveDisplayMode: 'text' }),
    flushPendingSerialOutput() {}, flushTextReceive() {},
    dispatchDecodedEvent: (id, event) => delivered.push([id, event]),
    // Demonstrate the old resolveSerialGroupId fallback is never used here.
    resolveSerialGroupId: () => 'default'
  });
  const start = renderer.indexOf("ipcRenderer.on('serial-decoded-output',");
  vm.runInContext(renderer.slice(start, renderer.indexOf("ipcRenderer.on('serial-output-bytes',", start)), context);
  const events = [{ kind: 'raw', bytes: Buffer.from('x') }];
  handlers['serial-decoded-output']({}, { groupId: 'missing', sessionId: 1, events });
  handlers['serial-decoded-output']({}, { groupId: 'other', sessionId: 2, events });
  handlers['serial-decoded-output']({}, { groupId: 'other', sessionId: 1, events });
  handlers['serial-decoder-ended']({}, { groupId: 'other', sessionId: 1 });
  handlers['serial-decoded-output']({}, { groupId: 'other', sessionId: 1, events });
  assert.deepEqual(delivered.map(item => item[0]), ['other']);
  assert.equal(sent[0][0], 'serial-decoder-ack');
});

test('Pigweed preserves invalid/unknown frames, URL-safe input, idle candidates and EOF tails', async t => {
  const directory = temp(t), csv = path.join(directory, 'tokens.csv');
  fs.writeFileSync(csv, 'ffffffff,          ,"Hello"\n');
  const prepared = await prepareDecoder({ codecId: 'pigweed-base64-metadata-v1', executable: 'python', resourceBindings: { firmware: { path: csv, format: 'token-csv' } } }, builtin);
  const worker = new ExternalDecoder(prepared); t.after(async () => { await worker.dispose(); });
  await worker.start('file');
  const frame = '$' + Buffer.from([2, 0, 0, 0, 255, 255, 255, 255]).toString('base64url') + '=' + '\r\n';
  assert.equal((await worker.feed(Buffer.from(frame))).units[0].records[0].message, 'Hello');
  const bad = Buffer.from('$AAAAAAAAAAAA\n');
  const result = await worker.feed(bad);
  assert.equal(result.units[0].kind, 'raw'); assert.equal(result.diagnostics.length, 1);
  await worker.feed(Buffer.from('$PROMPT'));
  assert.equal((await worker.feed(Buffer.alloc(0), 'idle')).units[0].kind, 'raw');
  await worker.feed(Buffer.from('$TAIL'));
  assert.equal((await worker.finish('eof')).units[0].kind, 'raw');
  await worker.close();
});
