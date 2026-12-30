'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { mountUpdateDownloadLauncher } = require('../src/common/update-download-launcher');
const { t, translations } = require('../src/common/i18n');
const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
const slice = (start, end) => main.slice(main.indexOf(start), main.indexOf(end, main.indexOf(start)));
const tick = () => new Promise(resolve => setImmediate(resolve));

function mainFixture() {
  const windows = [];
  class Window extends EventEmitter {
    constructor(options = {}) {
      super(); this.options = options; this.visible = true; this.minimized = false; this.destroyed = false;
      this.messages = []; this.webContents = new EventEmitter(); this.webContents.owner = this;
      this.webContents.send = (name, data) => this.messages.push({ name, data }); windows.push(this);
    }
    static fromWebContents(sender) { return sender.owner; }
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.visible; }
    isMinimized() { return this.minimized; }
    show() { this.visible = true; this.emit('show'); }
    hide() { this.visible = false; this.emit('hide'); }
    minimize() { this.minimized = true; this.emit('minimize'); }
    restore() { this.minimized = false; this.emit('restore'); }
    focus() { this.focused = true; }
    loadFile(file) { this.file = file; }
    setClosable() {}
    close() { this.destroyed = true; this.emit('closed'); }
  }
  let resolveDownload, rejectDownload;
  const download = new Promise((resolve, reject) => { resolveDownload = resolve; rejectDownload = reject; });
  const handlers = new Map();
  const autoUpdater = new EventEmitter();
  const context = vm.createContext({
    mainWindow: new Window(), prefsWindow: new Window(), updateDownloadWindow: null, updateDownloadToken: null,
    updatePromptState: { phase: 'available', latestInfo: { version: '9.9.9' }, latestProgress: null },
    BrowserWindow: Window, APP_ICON_PATH: '', themedTitleBar: () => ({}), tr: key => t('zh-CN', key),
    getManualUpdateDownloadUrl: () => 'https://example.invalid/', getUpdateChannel: () => 'Synthetic',
    activeUpdateMetadataUrl: '', process: { platform: 'win32' }, UPDATE_PACKAGE_TYPE: 'exe',
    CancellationToken: class { cancel() { this.cancelled = true; } },
    downloadUpdateWithFallback: () => { context.downloadCalls++; return download; }, downloadCalls: 0,
    sendUpdateStatusToPrefs: () => {}, log: { error: () => {} }, updateFeedFallbackActive: false,
    updateDownloadFallbackActive: false, autoUpdater, withUpdateChannel: info => info, saveConfig: () => {},
    updateDownloadSpeed: { update: () => 123 },
    ipcMain: { on: (name, fn) => handlers.set(name, fn), handle: (name, fn) => handlers.set(name, fn) }
  });
  vm.runInContext(slice('function getUpdateDownloadState()', '// ---------------------------------------------------------------------------'), context);
  vm.runInContext(slice('function createUpdateDownloadWindow(info)', 'function getReleaseUrl()'), context);
  vm.runInContext(slice('function startUpdateDownload(info)', 'async function downloadUpdateWithFallback(token)'), context);
  vm.runInContext(slice('function cancelUpdateDownload()', 'function shouldShowAutomaticUpdatePrompt('), context);
  vm.runInContext(slice("autoUpdater.on('error'", "ipcMain.on('check-for-updates'"), context);
  vm.runInContext(slice("ipcMain.on('quit-and-install'", "ipcMain.handle('create-shell-tab-session'"), context);
  const call = (name, window = context.mainWindow) => handlers.get(name)({ sender: window.webContents });
  const lastState = () => context.mainWindow.messages.filter(item => item.name === 'update-download-state').at(-1)?.data;
  return { context, windows, autoUpdater, call, lastState, resolveDownload, rejectDownload };
}

test('closing, hiding and minimizing preserve the single download; reopening restores or recreates only its view', () => {
  const { context: c, call, lastState, windows } = mainFixture();
  c.startUpdateDownload({ version: '9.9.9' });
  const first = c.updateDownloadWindow, token = c.updateDownloadToken;
  assert.equal(first.options.modal, undefined);
  assert.equal(lastState().phase, 'downloading');
  assert.equal(lastState().percent, 0);
  assert.equal(lastState().windowVisible, true);
  call('hide-update-download', first);
  assert.equal(lastState().windowVisible, false);
  call('show-update-download');
  assert.equal(c.updateDownloadWindow, first); assert.equal(first.focused, true);
  assert.equal(lastState().windowVisible, true);
  first.minimize(); assert.equal(lastState().windowVisible, false);
  call('show-update-download'); assert.equal(first.isMinimized(), false);
  assert.equal(lastState().windowVisible, true);
  call('close-update-download', first);
  assert.equal(c.updateDownloadWindow, null); assert.equal(lastState().windowVisible, false);
  call('show-update-download'); assert.notEqual(c.updateDownloadWindow, first);
  assert.equal(c.updateDownloadWindow.file, 'update-progress.html');
  assert.equal(windows.length, 4); assert.equal(c.downloadCalls, 1);
  assert.equal(c.updateDownloadToken, token); assert.equal(token.cancelled, undefined);
});

test('progress and completed state survive closed views and replay without automatic installation', () => {
  const { context: c, autoUpdater, call, lastState } = mainFixture();
  let installs = 0; autoUpdater.quitAndInstall = () => installs++;
  c.startUpdateDownload({ version: '9.9.9' }); c.updateDownloadWindow.close();
  autoUpdater.emit('download-progress', { percent: 42, bytesPerSecond: 999 });
  assert.equal(lastState().percent, 42); assert.equal(lastState().windowVisible, false);
  call('show-update-download');
  c.updateDownloadWindow.webContents.emit('did-finish-load');
  const progress = c.updateDownloadWindow.messages.at(-1).data;
  assert.equal(progress.status, 'progress'); assert.equal(progress.data.bytesPerSecond, 123);
  c.updateDownloadWindow.close(); autoUpdater.emit('update-downloaded', { version: '9.9.9' });
  assert.equal(lastState().phase, 'downloaded'); assert.equal(lastState().percent, 100);
  assert.equal(c.updateDownloadWindow, null); assert.equal(installs, 0);
  call('show-update-download'); c.updateDownloadWindow.webContents.emit('did-finish-load');
  assert.equal(c.updateDownloadWindow.messages.at(-1).data.status, 'downloaded');
  call('quit-and-install', c.mainWindow); assert.equal(installs, 0);
  call('quit-and-install', c.updateDownloadWindow); assert.equal(installs, 1);
  assert.equal(c.downloadCalls, 1);
});

test('new query/reopen/hide IPC reject other windows and idle reopen cannot initiate a download', () => {
  const { context: c, call } = mainFixture();
  assert.equal(call('get-update-download-state', c.prefsWindow), null);
  call('show-update-download'); assert.equal(c.updateDownloadWindow, null);
  c.startUpdateDownload({}); const view = c.updateDownloadWindow;
  call('hide-update-download', c.prefsWindow); assert.equal(view.isVisible(), true);
  view.hide(); call('show-update-download', c.prefsWindow); assert.equal(view.isVisible(), false);
  assert.equal(call('get-update-download-state').phase, 'downloading');
  call('cancel-update-download', c.prefsWindow); assert.equal(c.updateDownloadToken.cancelled, undefined);
});

test('explicit cancellation and both error paths broadcast inactive state and never install', async () => {
  const cancelled = mainFixture(), c = cancelled.context;
  c.startUpdateDownload({}); cancelled.call('cancel-update-download', c.updateDownloadWindow);
  cancelled.rejectDownload(Error('cancelled')); await tick();
  assert.equal(cancelled.lastState().phase, 'available'); assert.equal(c.updateDownloadWindow, null);
  assert.equal(c.updateDownloadToken, null);
  const failed = mainFixture(); failed.context.startUpdateDownload({}); failed.context.updateDownloadWindow.hide();
  failed.rejectDownload(Error('synthetic failure')); await tick();
  assert.equal(failed.lastState().phase, 'available'); assert.equal(failed.context.updateDownloadToken, null);
  const emitted = mainFixture(); emitted.context.startUpdateDownload({});
  emitted.autoUpdater.emit('error', Error('synthetic updater error'));
  assert.equal(emitted.lastState().phase, 'available');
});

function progressFixture() {
  const elements = new Map(), events = new Map(), sent = [];
  const getElementById = id => {
    if (!elements.has(id)) elements.set(id, { textContent: '', style: {}, disabled: false, setAttribute() {}, querySelector: () => getElementById('dismiss') });
    return elements.get(id);
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'update-progress.js'), 'utf8'), {
    document: { getElementById },
    require: name => name === 'electron'
      ? { ipcRenderer: { on: (event, handler) => events.set(event, handler), send: name => sent.push(name) } }
      : { createAppDialog: () => ({ show() {}, hide: () => Promise.resolve() }) }
  });
  events.get('update-download-init')({}, { cancel: t('zh-CN', 'updateDownload.stop'), stopping: t('zh-CN', 'updateDownload.stopping') });
  return { elements, sent, status: (status, data) => events.get('update-download-status')({}, { status, data }) };
}

test('stop download is a distinct one-shot action and late progress preserves stopping feedback', () => {
  const f = progressFixture(), button = f.elements.get('cancel-btn');
  assert.equal(button.textContent, '终止下载');
  f.elements.get('hide-btn').onclick();
  assert.deepEqual(f.sent, ['hide-update-download']); assert.equal(button.disabled, false);
  f.status('progress', { percent: 37, bytesPerSecond: 1024 });
  button.onclick(); button.onclick();
  assert.equal(button.disabled, true); assert.equal(button.textContent, '正在终止…');
  assert.deepEqual(f.sent, ['hide-update-download', 'cancel-update-download']);
  f.status('progress', { percent: 38, bytesPerSecond: 2048 });
  assert.equal(f.elements.get('status').textContent, '正在终止…');
  assert.equal(f.elements.get('details').textContent, '');
  f.status('cancelled'); assert.equal(button.style.display, 'none');
});

test('stop button is hidden after completion or error and localized distinctly from hiding', () => {
  for (const status of ['downloaded', 'error']) {
    const f = progressFixture(); f.status(status, { version: '9.9.9' });
    assert.equal(f.elements.get('cancel-btn').style.display, 'none');
    assert.deepEqual(f.sent, []);
  }
  for (const language of Object.keys(translations)) {
    const stop = t(language, 'updateDownload.stop'), stopping = t(language, 'updateDownload.stopping');
    assert.notEqual(stop, 'updateDownload.stop'); assert.notEqual(stopping, 'updateDownload.stopping');
    assert.notEqual(stop, t(language, 'updateDownload.hide'));
  }
  const html = fs.readFileSync(path.join(__dirname, '..', 'update-progress.html'), 'utf8');
  assert.match(html, /id="cancel-btn" class="danger" type="button"/);
  const f = mainFixture(); f.context.startUpdateDownload({});
  f.context.updateDownloadWindow.webContents.emit('did-finish-load');
  const init = f.context.updateDownloadWindow.messages.find(message => message.name === 'update-download-init').data;
  assert.equal(init.cancel, '终止下载'); assert.equal(init.stopping, '正在终止…');
});

function rendererFixture() {
  const events = new Map(), sent = [], styles = {}, classes = new Set();
  let resolveInitial, observer, language = 'en', inputHeight = 48;
  const button = { hidden: true, classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) },
    setAttribute: (name, value) => { button[name] = value; }, addEventListener: (_name, fn) => { button.click = fn; } };
  const ring = { style: {} }, input = { getBoundingClientRect: () => ({ height: inputHeight }) };
  const document = { getElementById: id => ({ 'update-download-launcher': button, 'update-download-ring-progress': ring, 'main-input-panel': input }[id]),
    documentElement: { style: { setProperty: (key, value) => { styles[key] = value; } } },
    defaultView: { ResizeObserver: class { constructor(fn) { observer = fn; } observe() {} }, addEventListener: () => {} } };
  const controller = mountUpdateDownloadLauncher({ document, tr: (key, params) => t(language, key, params),
    ipcRenderer: { on: (name, fn) => events.set(name, fn), invoke: () => new Promise(resolve => { resolveInitial = resolve; }), send: name => sent.push(name) } });
  return { button, ring, classes, styles, controller, sent, resolveInitial,
    state: snapshot => events.get('update-download-state')({}, snapshot),
    resize: height => { inputHeight = height; observer(); }, language: value => { language = value; controller.refreshLanguage(); } };
}

test('launcher handles the initial query/event race and renderer reload from a background download', async () => {
  const f = rendererFixture();
  f.state({ phase: 'downloading', percent: 61, windowVisible: false });
  f.resolveInitial({ phase: 'idle' }); await tick();
  assert.equal(f.button.hidden, false); assert.equal(f.ring.style.strokeDashoffset, '39');
  const reload = rendererFixture(); reload.resolveInitial({ phase: 'downloaded', windowVisible: false }); await tick();
  assert.equal(reload.button.hidden, false); assert.equal(reload.classes.has('is-complete'), true);
});

test('launcher visibility, ring clamping, completion and button semantics follow download state', () => {
  const f = rendererFixture(); assert.equal(f.button.hidden, true);
  for (const [value, expected] of [[0, '100'], [37.4, '62.6'], [-3, '100'], [120, '0'], [Infinity, '100'], [NaN, '100']]) {
    f.state({ phase: 'downloading', percent: value, windowVisible: false });
    assert.equal(f.button.hidden, false); assert.equal(f.ring.style.strokeDashoffset, expected);
    assert.equal(f.classes.has('is-complete'), false);
  }
  f.state({ phase: 'downloading', percent: 25, windowVisible: true }); assert.equal(f.button.hidden, true);
  f.state({ phase: 'downloaded', windowVisible: false });
  assert.equal(f.classes.has('is-complete'), true); assert.equal(f.ring.style.strokeDashoffset, '0');
  assert.match(f.button['aria-label'], /downloaded/); f.button.click();
  assert.deepEqual(f.sent, ['show-update-download']);
  for (const phase of ['available', 'idle']) { f.state({ phase }); assert.equal(f.button.hidden, true); }
});

test('dynamic input height and toast offsets avoid control overlap; accessibility refreshes in all languages', () => {
  const f = rendererFixture(); f.state({ phase: 'downloading', percent: 42 });
  assert.equal(f.styles['--update-download-bottom'], '64px'); assert.equal(f.styles['--update-download-toast-offset'], '68px');
  f.resize(128.2); assert.equal(f.styles['--update-download-bottom'], '145px');
  f.resize(0); assert.equal(f.styles['--update-download-bottom'], '16px');
  for (const language of Object.keys(translations)) {
    f.language(language); assert.equal(f.button.title, t(language, 'updateDownload.progress', { percent: 42 }));
    assert.equal(f.button['aria-label'], f.button.title); assert.match(f.button.title, /42/);
    assert.notEqual(t(language, 'updateDownload.hide'), 'updateDownload.hide');
  }
  f.state({ phase: 'idle' }); assert.equal(f.styles['--update-download-toast-offset'], '0px');
});

test('production markup, lifecycle wiring, animation and reduced motion preserve updater safety', () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  const progress = fs.readFileSync(path.join(root, 'update-progress.js'), 'utf8');
  assert.match(html, /id="update-download-launcher"[^>]*type="button"[^>]*hidden[^>]*aria-label=/);
  assert.match(html, /id="update-download-ring-progress"[^>]*pathLength="100"/);
  assert.match(css, /\.update-download-launcher\s*\{[^}]*z-index: 900;[^}]*width: 56px;[^}]*height: 56px;/s);
  assert.match(css, /\.update-download-arrow \{ animation: update-download-bounce/);
  assert.match(css, /\.is-complete \.update-download-tray \{ display: none; animation: none; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.update-download-arrow \{ animation: none; \}/);
  assert.match(renderer, /updateDownloadLauncher\?\.refreshLanguage\(\)/);
  assert.match(progress, /hideBtn\.onclick = \(\) => ipcRenderer\.send\('hide-update-download'\)/);
  assert.match(progress, /onClose: \(\) => modal\.hide\(\)\.then\(\(\) => ipcRenderer\.send\('close-update-download'\)\)/);
  assert.equal((main.match(/autoUpdater\.downloadUpdate\(token\)/g) || []).length, 1);
});
