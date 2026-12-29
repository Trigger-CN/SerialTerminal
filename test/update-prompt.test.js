'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { requestUpdatePrompt } = require('../src/common/update-prompt-request');

function fixture() {
  const ipcMain = new EventEmitter(), contents = new EventEmitter();
  contents.mainFrame = {}; contents.isDestroyed = () => false;
  contents.isLoadingMainFrame = () => false;
  const sent = []; contents.send = (channel, data) => sent.push([channel, data]);
  const shown = [];
  const window = { webContents: contents, isDestroyed: () => false, isMinimized: () => true, restore: () => shown.push('restore'), show: () => shown.push('show'), focus: () => shown.push('focus') };
  const request = () => requestUpdatePrompt({ window, ipcMain, data: { title: 'Synthetic update', buttons: ['Now', 'Later', 'Skip'] } });
  const reply = (response, extra = {}, event = { sender: contents, senderFrame: contents.mainFrame }) => ipcMain.emit('update-prompt-response', event, { requestId: sent.at(-1)[1].requestId, response, ...extra });
  return { ipcMain, contents, sent, shown, request, reply };
}

for (const response of [0, 1, 2]) test(`update prompt preserves explicit action ${response} and releases handlers`, async () => {
  const f = fixture(), pending = f.request();
  assert.deepEqual(f.shown, ['restore', 'show', 'focus']);
  f.reply(response); assert.deepEqual(await pending, { response });
  assert.equal(f.ipcMain.listenerCount('update-prompt-response'), 0);
  assert.equal(f.contents.listenerCount('destroyed'), 0);
  assert.equal(f.contents.listenerCount('did-start-navigation'), 0);
});

test('update choice rejects wrong sender, subframe, request ID and action', async () => {
  const f = fixture(), pending = f.request();
  let resolved = false; pending.then(() => { resolved = true; });
  f.reply(0, {}, { sender: {}, senderFrame: {} });
  f.reply(0, {}, { sender: f.contents, senderFrame: {} });
  f.reply(0, { requestId: 'stale' }); f.reply(99);
  await Promise.resolve(); assert.equal(resolved, false);
  f.reply(1); assert.deepEqual(await pending, { response: 1 });
});

for (const kind of ['destroyed', 'render-process-gone', 'navigation']) test(`update prompt treats ${kind} as Not now`, async () => {
  const f = fixture(), pending = f.request();
  if (kind === 'navigation') f.contents.emit('did-start-navigation', {}, 'file://next', false, true);
  else f.contents.emit(kind);
  assert.deepEqual(await pending, { response: 1 });
  assert.equal(f.ipcMain.listenerCount('update-prompt-response'), 0);
});

test('update prompt waits for the main frame to finish loading before sending once', async () => {
  const f = fixture(); f.contents.isLoadingMainFrame = () => true;
  const pending = f.request();
  assert.equal(f.sent.length, 0);
  f.contents.emit('did-finish-load'); f.contents.emit('did-finish-load');
  assert.equal(f.sent.length, 1);
  f.reply(1); assert.deepEqual(await pending, { response: 1 });
  assert.equal(f.contents.listenerCount('did-finish-load'), 0);
});

test('destruction before load cancels safely and never sends into a later page', async () => {
  const f = fixture(); f.contents.isLoadingMainFrame = () => true;
  const pending = f.request(); f.contents.emit('destroyed');
  assert.deepEqual(await pending, { response: 1 });
  f.contents.emit('did-finish-load'); assert.equal(f.sent.length, 0);
  for (const name of ['destroyed', 'render-process-gone', 'did-start-navigation', 'did-finish-load']) assert.equal(f.contents.listenerCount(name), 0);
  assert.equal(f.ipcMain.listenerCount('update-prompt-response'), 0);
});

test('update prompt send failure resolves as Not now and releases listeners', async () => {
  const f = fixture(); f.contents.send = () => { throw Error('synthetic send failure'); };
  assert.deepEqual(await f.request(), { response: 1 });
  assert.equal(f.ipcMain.listenerCount('update-prompt-response'), 0);
  assert.equal(f.contents.listenerCount('destroyed'), 0);
});

for (const [action, response] of [['dismiss', 1], ['escape', 1], ['now', 0], ['later', 1], ['skip', 2]]) test(`renderer update ${action} preserves safe action ${response} and text-only metadata`, () => {
  const { mountUpdatePrompt } = require('../src/common/update-prompt');
  const { createDialogDocument } = require('./app-dialog-fixture');
  const f = createDialogDocument(), nodes = f.dialog(), handler = new Map(), sent = [];
  const elements = { dialog: nodes.root, later: nodes.cancel, now: nodes.input, skip: new f.Element(), title: new f.Element(), message: new f.Element(), detail: new f.Element() };
  f.document.getElementById = id => elements[id.replace('update-prompt-', '')];
  mountUpdatePrompt({ document: f.document, ipcRenderer: { on: (name, fn) => handler.set(name, fn), send: (name, data) => sent.push([name, data]) } });
  handler.get('show-update-prompt')({}, { requestId: 'synthetic-request', title: '<b>Update</b>', message: 'Synthetic update', detail: '<script>never executed</script>', buttons: ['Now', 'Later', 'Skip'] });
  assert.equal(elements.title.textContent, '<b>Update</b>');
  assert.equal(elements.detail.textContent, '<script>never executed</script>');
  assert.equal(f.document.activeElement, nodes.cancel);
  if (action === 'escape') f.document.fire('keydown', { key: 'Escape' });
  else (action === 'dismiss' ? nodes.dismiss : elements[action]).fire('click');
  assert.deepEqual(sent, [['update-prompt-response', { requestId: 'synthetic-request', response }]]);
  assert.equal(nodes.root.hidden, true);
});
