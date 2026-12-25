'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { normalizeReceiveCodec } = require('../src/log-codecs/config');
const { validateResult, prepareDecoder, ExternalDecoder } = require('../src/log-codecs/external-decoder');
const { DecoderSource } = require('../src/log-codecs/decoder-source');
const { CodecTextOutput } = require('../src/log-codecs/output');
const builtin = path.join(__dirname, '../tools/log-codecs/pigweed');

test('codec configuration clones nested fields and preserves unknown IDs', () => {
  const input = { codecId: 'vendor.custom', options: { x: { enabled: true } }, resourceBindings: { firmware: { path: '/x.elf', format: 'elf' } } };
  const result = normalizeReceiveCodec(input);
  result.options.x.enabled = false;
  assert.equal(input.options.x.enabled, true);
  assert.equal(result.codecId, 'vendor.custom');
  assert.deepEqual(normalizeReceiveCodec(), { codecId: 'plain', enabled: false });
});

test('commit validation rejects gaps, overlap, invalid records and unfinished finish', () => {
  assert.throws(() => validateResult({ committed: 4, units: [{ start: 1, end: 4, kind: 'raw' }], diagnostics: [] }, 0, 4));
  assert.throws(() => validateResult({ committed: 2, units: [{ start: 0, end: 2, kind: 'records', records: [] }], diagnostics: [] }, 0, 4));
  assert.throws(() => validateResult({ committed: 0, units: [], diagnostics: [] }, 0, 4, true));
  assert.equal(validateResult({ committed: 0, units: [], diagnostics: [] }, 0, 4).committed, 0);
});

test('source keeps partial input, switches at an ordered boundary and recovers uncommitted bytes', async () => {
  class Fake extends EventEmitter {
    constructor() { super(); this.committed = 0; this.offset = 0; }
    async start() { this.ready = {}; }
    async feed(bytes) { this.offset += bytes.length; return { committed: 0, units: [], diagnostics: [] }; }
    async finish() { return { committed: this.offset, units: [{ start: 0, end: this.offset, kind: 'raw' }], diagnostics: [] }; }
    dispose() { this.closed = true; }
    async close() { this.dispose(); }
  }
  const events = [];
  const source = new DecoderSource({ onEvents: batch => events.push(...batch), createDecoder: () => new Fake() });
  await source.select({ config: { codecId: 'fake' }, manifest: { capabilities: { live: true } } });
  source.push(Buffer.from('abc'), 100);
  await source.settled();
  assert.equal(source.committed, 0n);
  await source.select({ config: { codecId: 'plain' }, manifest: null });
  source.push(Buffer.from('d'), 200);
  await source.finish();
  assert.equal(Buffer.concat(events.filter(event => event.kind === 'raw').map(event => event.bytes)).toString(), 'abcd');
  assert.equal(events.find(event => event.kind === 'raw').receivedAt, 100);
});

test('source failure replays only pending bytes once', async () => {
  const events = [];
  const source = new DecoderSource({ onEvents: batch => events.push(...batch) });
  source.push(Buffer.from('a'), 1);
  await source.settled();
  source.push(Buffer.from('b'), 2);
  source.fallback(new Error('failure'));
  await source.finish();
  assert.equal(events.filter(event => event.kind === 'raw').map(event => event.bytes.toString()).join(''), 'ab');
});

test('record text is Unicode and does not execute terminal control sequences', () => {
  const output = new CodecTextOutput('gbk');
  assert.equal(output.accept({ kind: 'raw', bytes: Buffer.from([0xd6]) }), '');
  assert.equal(output.accept({ kind: 'raw', bytes: Buffer.from([0xd0]) }), '中');
  const rendered = output.accept({ kind: 'records', records: [{ message: '\x1b]52;unsafe\x07中文', ending: 'lf', level: 'INFO', file: '/private/user/test.c', line: 2 }] });
  assert.match(rendered, /test.c:2/);
  assert.ok(!rendered.includes('\x1b'));
  assert.ok(rendered.includes('中文'));
  assert.ok(!rendered.includes('/private'));
});

test('Pigweed adapter accepts a matching CSV through a real JSONL process', async t => {
  const directory = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'serial-codec-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const csv = path.join(directory, 'tokens.csv');
  fs.writeFileSync(csv, '12345678,          ,"Hello %d"\n');
  const prepared = await prepareDecoder({ codecId: 'pigweed-base64-metadata-v1', executable: 'python', resourceBindings: { firmware: { path: csv, format: 'token-csv' } } }, builtin);
  const worker = new ExternalDecoder(prepared);
  t.after(() => worker.dispose());
  await worker.start('file');
  const binary = Buffer.from([2, 0, 0, 0, 0x78, 0x56, 0x34, 0x12, 14]);
  const frame = Buffer.from('$' + binary.toString('base64') + '\n');
  const first = await worker.feed(frame.subarray(0, 4));
  assert.equal(first.committed, 0);
  const second = await worker.feed(frame.subarray(4));
  assert.equal(second.units[0].records[0].message, 'Hello 7');
  assert.equal(second.committed, frame.length);
  await worker.finish('eof');
  await worker.close();
});
