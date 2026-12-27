'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { SerialGroupRegistry } = require('../src/serial/serial-group-registry');

const source = fs.readFileSync(path.join(__dirname, '..', 'renderer.js'), 'utf8');
const snippet = source.slice(source.indexOf("ipcRenderer.on('serial-remote-state'"), source.indexOf("ipcRenderer.on('serial-decoder-started'"));
function fixture() {
  let handler;
  const groups = [{ id: 'default', portPath: 'COM_LOCAL', serialOptions: { baudRate: '9600', receiveEncoding: 'gbk' } },
    { id: 'b', portPath: 'COM_B', serialOptions: { baudRate: '9600' } }];
  const registry = new SerialGroupRegistry(); registry.ensureGroup('b');
  const calls = [], requests = new Map(), sessions = new Map(), connecting = new Set();
  vm.runInNewContext(snippet, {
    ipcRenderer: { on: (_name, callback) => { handler = callback; } },
    getSerialGroupById: id => groups.find(g => g.id === id), serialGroupRegistry: registry,
    serialConnectRequests: requests, serialConnectionSessions: sessions, serialConnectingGroups: connecting,
    serialDecoderEndedSessions: new Map(), getHexFormatter: id => ({ reset: () => calls.push(['hex', id]) }),
    resetTextReceive: id => calls.push(['text', id]), serialWriteChains: new Map(), resetQuickTriggerReceive: id => calls.push(['triggers', id]),
    setGroupConnectBusy: (id, busy) => calls.push(['busy', id, busy]),
    chartTabsStore: { getList: id => [{ id }] }, clearChartDataSession: tab => calls.push(['chart', tab.id]),
    serialGroupContext: { resetLineCounters: id => calls.push(['lines', id]) },
    bindGroupTerminalInput: id => calls.push(['input', id]), activeGroupId: 'default',
    applyGroupSerialOptionsToSidebar: id => calls.push(['sidebar', id]), REGISTRY_DEFAULT_GROUP_ID: 'default', serialSessionId: 0,
    updateSerialConnectionState: connected => calls.push(['connected', connected]), updateAutoSendState: () => calls.push(['auto']),
    refreshConnectButtonState: () => {}, renderSerialGroupTabBar: () => {}, syncAllGroupMainTabTitles: () => {}
  });
  return { groups, registry, calls, requests, sessions, connecting, send: payload => handler({}, payload) };
}

test('remote connect registers the correct GUI generation before decoder output and updates only its group', () => {
  const f = fixture();
  f.send({ groupId: 'b', state: 'connecting', sessionId: 7, requestId: 'remote-1' });
  assert.equal(f.sessions.get('b'), 7); assert(f.connecting.has('b')); assert.equal(f.registry.getGroup('b').connected, false);
  f.send({ groupId: 'b', state: 'connected', sessionId: 7, requestId: 'remote-1', path: 'COM_B', serialOptions: { baudRate: 921600, dataBits: 8, stopBits: 1, parity: 'none' } });
  assert.equal(f.registry.getGroup('b').connected, true); assert.equal(f.registry.getGroup('b').sessionId, 7);
  assert.equal(f.groups[1].serialOptions.baudRate, '921600'); assert.equal(f.groups[0].serialOptions.baudRate, '9600');
  assert.equal(f.registry.getGroup('default').connected, false); assert(!f.calls.some(c => c[0] === 'sidebar'));
  assert(!f.calls.some(c => c[0] === 'auto')); assert(f.calls.some(c => c[0] === 'chart' && c[1] === 'b'));
});

test('late remote completion cannot supersede a newer GUI request; unknown groups are ignored', () => {
  const f = fixture(); f.requests.set('default', 123);
  f.send({ groupId: 'default', state: 'connected', sessionId: 9, requestId: 'remote-old' });
  f.send({ groupId: 'removed', state: 'connecting', sessionId: 1, requestId: 'remote-x' });
  assert.equal(f.registry.getGroup('default').connected, false); assert.equal(f.calls.length, 0);
  f.send({ groupId: 'default', state: 'connecting', sessionId: 10, requestId: 'remote-current' });
  f.send({ groupId: 'default', state: 'failed', sessionId: 10, requestId: 'remote-current' });
  assert(!f.connecting.has('default')); assert.equal(f.registry.getGroup('default').connected, false);
});
