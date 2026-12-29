'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLogCodecPanel } = require('../src/log-codecs/panel');
const { normalizeReceiveCodec, PIGWEED_CODEC_ID } = require('../src/log-codecs/config');
const { createDialogDocument } = require('./app-dialog-fixture');

function fixture() {
  const dom = createDialogDocument(), modalNodes = dom.dialog();
  class Element extends dom.Element {
    constructor() { super(); this.value = ''; this.textContent = ''; this.querySelector = () => modalNodes.panel; this.querySelectorAll = () => []; }
    addEventListener(name, callback) { this.events.set(name, callback); }
  }
  const nodes = new Map(), handlers = new Map(), calls = [];
  const byId = id => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
  const groups = new Map([
    ['default', { id: 'default' }],
    ['plain', { id: 'plain', receiveCodec: { codecId: 'plain', enabled: true } }],
    ['pigweed', { id: 'pigweed', receiveCodec: { codecId: PIGWEED_CODEC_ID, resourceBindings: { firmware: { path: '/synthetic/firmware.elf', format: 'elf' } } } }],
    ['custom', { id: 'custom', receiveCodec: { codecId: 'synthetic.custom' } }]
  ]);
  const document = dom.document;
  document.getElementById = byId;
  document.addEventListener = () => {};
  const panel = createLogCodecPanel({ document, tr: key => key, getGroup: id => groups.get(id), getDisplay: () => ({ receiveEncoding: 'utf8' }),
    ipcRenderer: {
      on: (name, callback) => handlers.set(name, callback),
      invoke: async (name, options) => { calls.push([name, options]); assert.equal(name, 'log-codec-apply'); return { config: normalizeReceiveCodec(options.config) }; }
    },
    onApplied: (id, config) => { groups.get(id).receiveCodec = config; }
  });
  return { panel, document, byId, calls, groups, state: value => handlers.get('serial-decoder-state')({}, value) };
}

test('decoder sidebar refresh accepts a default group and explicit plain configuration without resources', () => {
  const f = fixture();
  for (const id of ['default', 'plain', 'custom']) {
    f.byId('log-codec-firmware-path').value = 'stale-path';
    assert.doesNotThrow(() => f.panel.refresh(id));
    assert.equal(f.byId('log-codec-firmware').hidden, true);
    assert.equal(f.byId('log-codec-firmware-path').value, '');
    assert.equal(f.byId('log-codec-enabled').checked, id === 'custom');
    assert.match(f.byId('log-codec-summary').textContent, id === 'custom' ? /synthetic.custom/ : /codec.plain.*codec.disabled/);
  }
  assert.equal(f.calls.length, 0);
});

test('switching from Pigweed to a plain group clears its firmware display without changing either configuration', () => {
  const f = fixture(), before = JSON.stringify([...f.groups]);
  f.panel.refresh('pigweed');
  assert.equal(f.byId('log-codec-firmware').hidden, false);
  assert.equal(f.byId('log-codec-firmware-path').value, '/synthetic/firmware.elf');
  f.panel.refresh('default');
  assert.equal(f.byId('log-codec-firmware').hidden, true);
  assert.equal(f.byId('log-codec-firmware-path').value, '');
  f.panel.refresh('pigweed');
  assert.equal(f.byId('log-codec-firmware-path').value, '/synthetic/firmware.elf');
  assert.equal(JSON.stringify([...f.groups]), before); assert.equal(f.calls.length, 0);
});

test('decoder status events refresh plain groups and preserve an actively edited firmware path', () => {
  const f = fixture(); f.panel.refresh('default');
  assert.doesNotThrow(() => f.state({ groupId: 'default', codecId: 'plain', state: 'plain' }));
  f.panel.refresh('pigweed');
  const input = f.byId('log-codec-firmware-path'); f.document.activeElement = input; input.value = '/synthetic/editing.csv';
  f.state({ groupId: 'pigweed', codecId: PIGWEED_CODEC_ID, state: 'ready' });
  assert.equal(input.value, '/synthetic/editing.csv');
  f.document.activeElement = null; f.panel.refresh('pigweed');
  assert.equal(input.value, '/synthetic/firmware.elf'); assert.equal(f.calls.length, 0);
});

test('applying plain mode refreshes successfully and retains the minimal plain configuration contract', async () => {
  const f = fixture(); f.panel.refresh('pigweed');
  const applied = await f.panel.applyConfig('pigweed', { codecId: 'plain' });
  assert.deepEqual(applied, { codecId: 'plain', enabled: false });
  assert.equal(f.byId('log-codec-firmware').hidden, true); assert.equal(f.byId('log-codec-firmware-path').value, '');
  assert.deepEqual(f.calls, [['log-codec-apply', { groupId: 'pigweed', config: { codecId: 'plain' } }]]);
});
