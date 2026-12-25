'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const iconv = require('iconv-lite');
const { SerialOutputBuckets } = require('../src/serial/serial-output-buckets');
const { SerialDataParser, MAX_UNTERMINATED_LINE } = require('../src/serial/serial-data-parser');
const { HexStreamFormatter } = require('../src/terminal/hex-formatter');
const { CodecTextOutput } = require('../src/log-codecs/output');
const { EventEmitter } = require('node:events');
const { SerialSessionService } = require('../src/serial/serial-session-service');
const { SerialHistory } = require('../src/serial/serial-history');
const renderer = fs.readFileSync(path.join(__dirname, '..', 'renderer.js'), 'utf8');
const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
function extract(source, name) {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    return source.slice(start, source.indexOf('\n}', start) + 2);
}
async function fixture(mode = 'text') {
    const handlers = {}, writes = [], logs = [], callbacks = [];
    const buckets = new SerialOutputBuckets();
    const runtimes = new Map(), decoders = new Map(), formats = new Map(), counters = new Map();
    const filters = new Map();
    const context = vm.createContext({
        Buffer, Uint8Array, Date, Number, Array, Math, REGISTRY_DEFAULT_GROUP_ID: 'default',
        currentBatchReceivedAt: null,
        currentBatchTimestamp: null, timestampColor: '', lineNoColor: '', logIncludeTimestamp: true,
        logIncludeLineNumbers: true, serialRuntimes: runtimes, serialOutputBuckets: buckets,
        serialOutputFlushScheduled: false, lastSerialOutputFlushAt: 0, performance: { now: () => 0 },
        serialGroupRegistry: { accepts: () => ({ accepted: true }) }, serialSessionId: 0,
        ipcRenderer: { on: (name, handler) => { handlers[name] = handler; } },
        resolveSerialGroupId: id => id,
        chartTabsStore: { getList: () => [] }, filterTabsStore: { getList: id => [filters.get(id)] },
        getGroupDisplay: () => ({ receiveDisplayMode: mode }),
        getGroupDisplayPrefs: () => ({ showTimestamp: true, showLineNumbers: true }),
        groupState: id => counters.get(id), hexToAnsi: () => '',
        collectGlobalHighlightMatches: () => [], applyHighlighting: text => text,
        writeTerminalOutput: (term, output) => writes.push({ term, output: output.replace(/\x1b\[[0-9;]*m/g, '') }),
        writeMainTabLog: (output, id) => logs.push({ term: id, output }),
        writeFilterTabLog: (tab, output) => logs.push({ term: tab.term, output }),
        processQuickSendAutoTriggers() {}, scheduleSerialOutputFlush() {}, flushPendingSerialOutput() {},
        getTextDecoder: id => decoders.get(id), getHexFormatter: id => formats.get(id)
    });
    for (const name of ['formatTimestamp', 'getPrefix', 'getLogPrefix', 'queueSerialOutput', 'flushSerialOutputQueue', 'dispatchSerialBatch', 'dispatchDecodedEvent', 'writeTextLines', 'writeHexLines']) {
        vm.runInContext(extract(renderer, name), context);
    }
    const start = renderer.indexOf("ipcRenderer.on('serial-output-bytes',");
    vm.runInContext(renderer.slice(start, renderer.indexOf("\nipcRenderer.on('serial-error'", start)), context);
    for (const id of ['default', 'g-2']) {
        counters.set(id, { serialLineCounter: 1, logLineCounter: 1 });
        runtimes.set(id, { term: id, dataParser: new SerialDataParser({ prefixProvider: at => context.getPrefix(id, at) }) });
        decoders.set(id, new CodecTextOutput('utf8'));
        filters.set(id, { term: `${id}-filter`, dataMode: mode });
        formats.set(id, new HexStreamFormatter({ bytesPerLine: 8, idleFlushMs: 1000 }, lines => context.writeHexLines(id, lines)));
    }
    let now = 1000;
    class Port extends EventEmitter {
        open(callback) { this.isOpen = true; callback(); }
        close() { this.isOpen = false; this.emit('close'); }
    }
    const service = new SerialSessionService({
        createPort: () => new Port(), history: new SerialHistory(), now: () => now,
        decoder: { start: async () => {}, finish: async () => {},
            push: (id, sessionId, bytes, receivedAt) => callbacks.push(() => context.dispatchDecodedEvent(id, { kind: 'raw', bytes, receivedAt })) },
        onCreateSession: session => { session.outputBuckets = new Map(); },
        onData: (session, bytes, id, receivedAt) => mainContext.queueSerialOutput(session, bytes, id, receivedAt)
    });
    const mainContext = vm.createContext({ Buffer, Uint8Array, serialSessions: service.sessions,
        setImmediate: fn => callbacks.push(fn), mainWindow: { isDestroyed: () => false,
            webContents: { send: (name, payload) => handlers[name]({}, payload) } } });
    vm.runInContext(extract(main, 'queueSerialOutput') + '\n' + extract(main, 'flushSerialOutputQueue'), mainContext);
    for (const groupId of ['default', 'g-2']) await service.connect({ groupId, path: groupId, baudRate: 9600 });
    return { context, writes, logs, buckets, runtimes, formats, handlers,
        receive(text, at, id = 'default') {
            now = at; service.get(id).port.emit('data', Buffer.isBuffer(text) ? text : Buffer.from(text));
        },
        deliver() { while (callbacks.length) callbacks.shift()(); },
        restore() { context.flushSerialOutputQueue(); },
        async close() {
            for (const formatter of formats.values()) formatter.dispose();
            for (const session of service.sessions.values()) service.disconnect(session.groupId);
            await Promise.all([...service.sessions.values()].map(session => session.decoderDrain));
        }
    };
}
const stamp = at => new Date(at).toLocaleTimeString('en-GB', { hour12: false }) + '.' + String(new Date(at).getMilliseconds()).padStart(3, '0');

test('delayed background delivery and frame drain preserve each reception time in main/filter and saved log', async () => {
    const f = await fixture();
    try {
        f.receive('first\n', 1000); f.receive('other\n', 2500, 'g-2'); f.receive('second\n', 3000);
        assert.equal(f.writes.length, 0);
        f.deliver();
        f.receive('third\n', 5000); f.deliver();
        f.restore();
        for (const term of ['default', 'default-filter']) {
            const output = f.writes.filter(w => w.term === term).map(w => w.output).join('');
            for (const [text, at, number] of [['first', 1000, '0001'], ['second', 3000, '0002'], ['third', 5000, '0003']]) {
                assert.ok(output.includes(`[${stamp(at)}] [${number}] ${text}\r\n`), output);
            }
            assert.ok(!output.includes('other'));
            assert.equal(f.logs.filter(w => w.term === term).map(w => w.output).join(''), output.replace(/\r\n/g, '\n'));
        }
        assert.ok(f.writes.find(w => w.term === 'g-2').output.includes(`[${stamp(2500)}] [0001] other`));
    } finally { await f.close(); }
});

test('partial text line uses its first chunk time and subsequent lines use their own time', async () => {
    const f = await fixture();
    try {
        f.receive('par', 1000); f.deliver(); f.restore();
        f.receive('tial\nnext\n', 9000); f.deliver(); f.restore();
        const output = f.writes.filter(w => w.term === 'default').map(w => w.output).join('');
        assert.ok(output.includes(`[${stamp(1000)}] [0001] partial`));
        assert.ok(output.includes(`[${stamp(9000)}] [0002] next`));
    } finally { await f.close(); }
});

test('HEX complete and delayed idle-flush lines retain first byte time across batches', async () => {
    const f = await fixture('hex');
    try {
        f.receive(Buffer.from([1, 2]), 1000); f.deliver();
        f.receive(Buffer.from([3, 4, 5, 6, 7, 8, 9]), 9000); f.deliver(); f.restore();
        f.formats.get('default').flush();
        for (const term of ['default', 'default-filter']) {
            const output = f.writes.filter(w => w.term === term).map(w => w.output).join('');
            assert.ok(output.includes(`[${stamp(1000)}] [0001] 00000000`), output);
            assert.ok(output.includes(`[${stamp(9000)}] [0002] 00000008`), output);
        }
    } finally { await f.close(); }
});

test('split multibyte characters remain intact during timestamped replay', async () => {
    const f = await fixture();
    try {
        const text = Buffer.from('中\n');
        f.receive(text.subarray(0, 1), 1000); f.deliver(); f.restore();
        f.receive(text.subarray(1), 2000); f.deliver(); f.restore();
        assert.ok(f.writes.find(w => w.term === 'default').output.includes('中'));
    } finally { await f.close(); }
});

test('missing or malformed IPC timestamp segments fall back to the saved payload time', async () => {
    const f = await fixture('hex');
    try {
        for (const timestamps of [undefined, [{ byteLength: 999, receivedAt: 1000 }], [null]]) {
            f.handlers['serial-output-bytes']({}, { groupId: 'default', sessionId: 1, bytes: Buffer.from('fallback\n'), receivedAt: 6000, timestamps });
        }
        f.restore();
        const output = f.writes.filter(w => w.term === 'default').map(w => w.output).join('');
        assert.equal(output.split(`[${stamp(6000)}]`).length - 1, 3);
    } finally { await f.close(); }
});

test('parser flush, oversized lines, and reset keep or clear the saved start time', () => {
    const parser = new SerialDataParser({ prefixProvider: at => `[${at}]` });
    parser.parse('tail', 1000);
    assert.equal(parser.flush()[0].prefix, '[1000]');
    parser.reset();
    parser.parse('old', 2000); parser.reset();
    const large = parser.parse('x'.repeat(MAX_UNTERMINATED_LINE + 1), 3000);
    assert.equal(large[0].receivedAt, 3000);
    assert.equal(large[0].prefix, '[3000]');
    assert.equal(parser.parse('rest\nnext\n', 4000)[1].prefix, '[4000]');
});

test('group drains retain timestamp boundaries and clear drops their metadata', () => {
    const buckets = new SerialOutputBuckets();
    buckets.push('g-1', Buffer.from('a'), 1000); buckets.push('g-1', Buffer.from('bc'), 2000);
    assert.deepEqual(buckets.drainGroup('g-1').timestamps, [{ byteLength: 1, receivedAt: 1000 }, { byteLength: 2, receivedAt: 2000 }]);
    buckets.push('g-1', Buffer.from('old'), 3000); buckets.clear('g-1');
    buckets.push('g-1', Buffer.from('new'), 4000);
    assert.deepEqual(buckets.drain()[0].timestamps, [{ byteLength: 3, receivedAt: 4000 }]);
});
