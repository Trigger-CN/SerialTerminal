'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const iconv = require('iconv-lite');
const { SerialOutputBuckets } = require('../src/serial/serial-output-buckets');

const renderer = fs.readFileSync(path.join(__dirname, '../renderer.js'), 'utf8');
const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
function section(source, start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  assert(first >= 0 && last > first, `Missing source section: ${start}`);
  return source.slice(first, last);
}

function fixture({ highWaterBytes = 1024 * 1024 } = {}) {
  const timers = new Map();
  const frames = [];
  const writes = [];
  const hex = [];
  const paused = new Set();
  const groups = new Map([['default', {}], ['g-1', {}]]);
  let timerId = 0;
  const context = vm.createContext({
    Buffer, iconv, Date, performance: { now: () => 100 },
    setTimeout: callback => { timers.set(++timerId, callback); return timerId; },
    clearTimeout: id => timers.delete(id),
    // 模拟最小化：动画帧可以排队，但永远不执行。
    requestAnimationFrame: callback => frames.push(callback),
    REGISTRY_DEFAULT_GROUP_ID: 'default', resolveSerialGroupId: id => id || 'default',
    serialOutputBuckets: new SerialOutputBuckets({ highWaterBytes }),
    serialOutputFlushScheduled: false, serialOutputFlushTimer: null, lastSerialOutputFlushAt: 0,
    SERIAL_OUTPUT_FRAME_MS: 1000 / 100, currentBatchReceivedAt: null, currentBatchTimestamp: null,
    serialRuntimes: new Map([...groups.keys()].map(id => [id, { term: {} }])),
    getGroupDisplay: () => ({ receiveDisplayMode: 'hex', receiveEncoding: 'utf8', sendEncoding: 'utf8', newlineMode: 'crlf' }),
    getHexFormatter: id => ({ push: (bytes, receivedAt) => hex.push({ id, text: bytes.toString(), receivedAt }) }),
    formatTimestamp: () => '', quickSendAutoTriggerEnabled: true,
    quickSendList: [{ id: 'reply', mode: 'text', content: 'ACK', autoTrigger: { enabled: true, text: 'READY', useRegex: true } }],
    quickTriggerDecoders: new Map(), quickTriggerBuffers: new Map(), SUPPORTED_ENCODINGS: new Set(['utf8']),
    isAutomationPaused: id => paused.has(id), quickSendTriggerInFlight: new Set(),
    activeGroupId: 'default', serialWriteChains: new Map(),
    SEND_LIMITS: { main: 100, quick: 100 }, isGroupConnected: id => groups.has(id),
    serialGroupRegistry: { getGroup: id => groups.get(id) }, getGroupSessionId: () => 1,
    validateSendContent: (_mode, content) => ({ ok: true, bytes: Buffer.from(content) }),
    ipcRenderer: { invoke: async (channel, request) => {
      if (channel === 'serial-control-status') return { generation: '0' };
      assert.equal(channel, 'serial-write');
      writes.push(request);
      return { ok: true, bytesWritten: request.content.length };
    } },
    scrollToBottomOnSend: false, renderSentRecord: () => {}, flashQuickSendItem: () => {},
    setActionStatus: () => {}, trFallback: (_key, fallback) => fallback
  });
  for (const [start, end] of [
    ['function scheduleSerialOutputFlush(', '// Decoder output has its own physical-session gate:'],
    ['function flushPendingSerialOutput(', 'function writeTextLines('],
    ['function createQuickTriggerDecoder(', '// 不传 groupId'],
    ['async function sendSerialRequest(', 'function putTextInMainInput('],
    ['function buildQuickTriggerRegex(', 'function getQuickEditorItem('],
    ['async function triggerQuickSendItem(', 'function showQuickSendClickResult('],
    ['function processQuickSendAutoTriggers(', 'function normalizeSidebarQuickSendOrder(']
  ]) vm.runInContext(section(renderer, start, end), context);
  return {
    context, frames, writes, hex, paused, timers,
    queue: (text, group = 'default', receivedAt = 123) => context.queueSerialOutput(Buffer.from(text), group, receivedAt),
    flush: async () => {
      const pending = [...timers.values()];
      timers.clear();
      pending.forEach(callback => callback());
      await new Promise(resolve => setImmediate(resolve));
    }
  };
}

test('main window disables background throttling without changing renderer isolation settings', () => {
  let options;
  const context = vm.createContext({
    currentConfig: {}, getMainWindowTitle: () => 'test', APP_ICON_PATH: '',
    themedTitleBar: () => ({}), loadConfig: {},
    BrowserWindow: class {
      constructor(value) { options = value; this.webContents = { id: 1, on() {} }; }
      loadFile() {}
      on() {}
    }
  });
  vm.runInContext(`${section(main, 'function createWindow() {', 'function createPrefsWindow(')}\ncreateWindow();`, context);
  assert.equal(options.webPreferences.backgroundThrottling, false);
  assert.equal(options.webPreferences.nodeIntegration, true);
  assert.equal(options.webPreferences.contextIsolation, false);
});

test('received bytes trigger a reply without animation frames and keep the source group', async () => {
  const f = fixture();
  f.queue('REA', 'g-1', 100);
  await f.flush();
  assert.equal(f.writes.length, 0);
  f.queue('DY\n', 'g-1', 200);
  await f.flush();
  assert.equal(f.writes.length, 1);
  assert.equal(f.writes[0].groupId, 'g-1');
  assert.equal(f.writes[0].content, 'ACK');
  assert.equal(f.writes[0].source, 'quick-send-trigger');
  assert.deepEqual(f.hex.map(entry => entry.receivedAt), [100, 200]);
  assert.equal(f.frames.length, 0);
  assert.equal(f.context.serialOutputBuckets.hasPending(), false);
});

test('background flushing preserves per-group match buffers and automation pause/disable', async () => {
  const f = fixture();
  f.queue('REA', 'default');
  f.queue('DY', 'g-1');
  await f.flush();
  assert.equal(f.writes.length, 0);
  f.queue('DY', 'default');
  await f.flush();
  assert.deepEqual(f.writes.map(request => request.groupId), ['default']);
  f.paused.add('g-1');
  f.queue('READY', 'g-1');
  await f.flush();
  f.context.quickSendAutoTriggerEnabled = false;
  f.queue('READY', 'default');
  await f.flush();
  assert.equal(f.writes.length, 1);
});

test('explicit and high-water flushes do not dispatch the same receive bytes twice', async () => {
  const f = fixture({ highWaterBytes: 8 });
  f.queue('REA', 'g-1');
  f.queue('DY\nxx', 'g-1');
  await f.flush();
  assert.equal(f.writes.length, 1);
  assert.equal(f.timers.size, 0);
  f.queue('READY', 'g-1');
  f.context.flushPendingSerialOutput();
  await f.flush();
  assert.equal(f.writes.length, 2);
  assert.equal(f.context.serialOutputBuckets.hasPending(), false);
});
