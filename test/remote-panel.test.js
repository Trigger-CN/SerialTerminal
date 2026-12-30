'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/remote/panel.js'), 'utf8');
const { createDialogDocument } = require('./app-dialog-fixture');
const { t, translations } = require('../src/common/i18n');

function fixture(initial = {}, tokenResponse = () => ({ token: 'synthetic-token-only', serviceId: 'synthetic-service' })) {
  let form, timer, cleared = 0, confirmed = true, language = 'zh-CN', confirmText, copied;
  const dom = createDialogDocument();
  const elements = new Map(), nodes = [], calls = [];
  class Element extends dom.Element {
    constructor(tag) { super(); this.tag = tag; this.children = []; this.value = ''; this.checked = false; this.classList.toggle = (name, value) => value ? this.classes.add(name) : this.classes.delete(name); }
    append(...children) { this.children.push(...children); }
    replaceChildren() { this.children = []; this.textContent = ''; }
    addEventListener(name, callback) { super.addEventListener(name, callback); }
    contains() { return true; }
    querySelector(selector) { return elements.get(selector); }
    setAttribute(name, value) { this.attributes ??= {}; this.attributes[name] = value; }
    querySelectorAll(selector) {
      const data = { '[data-i18n]': 'i18n', '[data-i18n-title]': 'i18nTitle', '[data-i18n-aria-label]': 'i18nAriaLabel' }[selector];
      if (data) return nodes.filter(node => node.dataset?.[data]);
      if (selector === '.app-dialog-close') return [elements.get('.remote-dismiss')];
      if (selector.startsWith('button,')) return [elements.get('.remote-dismiss'), elements.get('.remote-close')];
      const container = elements.get(selector.split(' ')[0]);
      return container.children.flatMap(label => label.children).filter(input => input.tag === 'input' && input.checked);
    }
    set innerHTML(html) {
      this.html = html;
      for (const [, tag, attributes] of html.matchAll(/<(button|section|input|textarea|select|option|label|div|p|pre|span|h2|h3|small|legend)\b([^>]*)>/g)) {
        const element = new Element(tag), classes = /class="([^"]*)"/.exec(attributes)?.[1]?.split(' ') || [];
        for (const name of classes) elements.set('.' + name, element);
        const id = /\bid="([^"]*)"/.exec(attributes)?.[1]; if (id) elements.set('#' + id, element);
        element.dataset = {};
        for (const [, name, value] of attributes.matchAll(/data-(i18n(?:-title|-aria-label)?)="([^"]*)"/g)) {
          element.dataset[name.replace(/-([a-z])/g, (_, char) => char.toUpperCase())] = value;
        }
        nodes.push(element);
        element.value = /value="([^"]*)"/.exec(attributes)?.[1] || (classes.includes('remote-ssh-auth') ? 'password' : '');
        element.hidden = /\bhidden\b/.test(attributes);
      }
    }
  }
  let state = { enabled: false, groups: [{ id: 'a', name: '<Group A>', portPath: 'SYNTHETIC' }, { id: 'b', name: 'Group B' }], sessions: [], projections: [], ...initial };
  const get = selector => elements.get(selector);
  const ipc = { invoke: async (channel, options) => {
    calls.push([channel, options ? { ...options } : options]);
    if (channel === 'remote-api-status') return state;
    if (channel === 'remote-api-start') { state = { ...state, ...options, authorizedGroups: options.groups, groups: state.groups, enabled: true, endpoint: 'http://127.0.0.1:17321/api/v1', serviceId: 'synthetic-service', serverInstanceId: 'synthetic-instance' }; return; }
    if (channel === 'remote-api-stop') { state = { ...state, enabled: false }; return; }
    if (channel === 'remote-api-token') return tokenResponse();
    if (channel === 'remote-ssh-start') { state.ssh = { state: 'connected', host: options.host, sshPort: options.port, username: options.username, remotePort: 43210, command: './st setup --service-id synthetic-service', serviceId: 'synthetic-service', serverInstanceId: 'synthetic-instance' }; return state.ssh; }
    if (channel === 'remote-ssh-stop') { state.ssh = { state: 'idle' }; return; }
    if (channel === 'remote-ssh-key-file') return '/synthetic/key';
    if (channel === 'serial-control-local') state.sessions[0].control = { mode: 'local', automationPaused: true };
    if (channel === 'serial-control-resume') state.sessions[0].control.automationPaused = false;
  } };
  dom.document.createElement = tag => new Element(tag);
  dom.document.createTextNode = text => ({ textContent: text });
  const context = { module: { exports: {} }, URL, Date, require: name => { assert.equal(name, '../common/app-dialog'); return require('../src/common/app-dialog'); },
    navigator: { clipboard: { writeText: async text => { copied = text; } } },
    document: dom.document,
    window: { confirm: text => { confirmText = text; return confirmed; } }, setInterval: callback => { timer = callback; return 1; }, clearInterval: () => { cleared++; }
  };
  vm.runInNewContext(source, context);
  const panel = context.module.exports.mountRemotePanel({ append: element => { form = element; } }, ipc, (key, params) => t(language, key, params));
  return { get, calls, html: () => form.html, open: () => get('.remote-open').onclick(),
    inputs: selector => get(selector).children.map(label => label.children[0]), tick: () => timer(), escape: () => dom.document.fire('keydown', { key: 'Escape' }),
    setConfirm: value => { confirmed = value; }, confirmText: () => confirmText, cleared: () => cleared,
    copied: () => copied, setSsh: ssh => { state.ssh = ssh; },
    setLanguage: value => { language = value; panel.refreshLanguage(); },
    failToken: () => { tokenResponse = () => { throw new Error('<synthetic-error>'); }; } };
}

test('Remote settings use the shared dialog/form and stay hidden until opened', async () => {
  const f = fixture();
  assert.match(f.html(), /<section class="app-dialog app-settings-dialog remote-dialog" role="dialog"/);
  for (const name of ['app-dialog-header', 'app-dialog-body', 'app-dialog-actions', 'app-settings-section', 'app-settings-grid']) assert(f.html().includes(name));
  const css = fs.readFileSync(path.join(__dirname, '../style.css'), 'utf8').replace(/\r\n/g, '\n');
  for (const part of ['dialog', 'body', 'section', 'section-heading', 'grid']) assert(css.includes(`.app-settings-${part},\n.chart-settings-${part}`));
  assert.match(css, /\.remote-open\s*\{\s*width:\s*100%;\s*\}/);
  assert.match(f.html(), /app-dialog-overlay remote-overlay hidden/);
  assert.match(css, /@media \(max-width: 680px\)[\s\S]*\.app-settings-grid, \.remote-permissions \{ grid-template-columns: 1fr;/);
  await f.open(); assert.equal(f.get('.remote-overlay').hidden, false);
  assert.equal(f.calls.filter(([name]) => name !== 'remote-api-status').length, 0);
  assert.equal(f.inputs('.remote-groups')[0].checked, false);
  assert.equal(f.inputs('.remote-groups')[0].disabled, false);
  assert.equal(f.get('.remote-disable').disabled, true);
  assert.match(f.get('.remote-controls').textContent, /暂无/);
  assert.match(f.get('.remote-log-projections').textContent, /暂无/);
});

test('Remote settings preserve explicit permissions and publication payload with enable/disable locks', async () => {
  const publication = { sessionId: 's1', projectionId: 'p1', policyVersion: 1 };
  const f = fixture({ projections: [{ ...publication, groupId: 'a', codecId: 'test', state: 'ready' }] });
  await f.open();
  for (const selector of ['.remote-groups', '.remote-control-groups', '.remote-write-groups', '.remote-manage-groups', '.remote-log-projections']) f.inputs(selector)[0].checked = true;
  await f.get('.remote-enable').onclick();
  const payload = f.calls.find(([name]) => name === 'remote-api-start')[1];
  assert.deepEqual(JSON.parse(JSON.stringify(payload)), { port: 17321, forwardedPort: 17322, groups: ['a'], controlGroups: ['a'], writeGroups: ['a'], manageGroups: ['a'], logPublications: [publication] });
  assert.equal(f.get('.remote-enable').disabled, true); assert.equal(f.get('.remote-disable').disabled, false); assert.equal(f.get('.remote-rotate').disabled, true);
  assert(f.inputs('.remote-groups').every(input => input.disabled)); assert(f.inputs('.remote-log-projections').every(input => input.disabled));
  assert(f.get('.remote-service-state').classes.has('enabled'));
  assert.match(f.get('.remote-status').textContent, /synthetic-instance/);
  await f.get('.remote-disable').onclick();
  assert.equal(f.get('.remote-enable').disabled, false); assert.equal(f.get('.remote-rotate').disabled, false);
});

for (const close of ['.remote-close', '.remote-dismiss', 'escape']) test(`Remote ${close} clears displayed token and stops polling without disabling API`, async () => {
  const f = fixture(); await f.open(); await f.get('.remote-token').onclick();
  assert.equal(f.get('.remote-secret').value, 'synthetic-token-only'); assert.equal(f.get('.remote-secret').hidden, false);
  const before = f.cleared();
  if (close === 'escape') f.escape(); else if (close === '.remote-dismiss') f.get(close).fire('click'); else f.get(close).onclick();
  assert.equal(f.get('.remote-secret').value, ''); assert.equal(f.get('.remote-secret').hidden, true);
  assert.equal(f.cleared(), before + 1); assert(!f.calls.some(([name]) => name === 'remote-api-stop'));
});

test('Remote session actions remain explicit and rotation still requires confirmation', async () => {
  const f = fixture({ sessions: [{ groupId: 'a', portPath: 'SYNTHETIC', control: { mode: 'remote', controller: 'synthetic-ai', expiresAt: Date.now() + 10000, automationPaused: true } }] });
  await f.open(); await f.tick();
  assert(!f.calls.some(([name]) => name.startsWith('serial-control-')));
  let buttons = f.get('.remote-controls').children[0].children[1].children;
  assert.equal(buttons[0].disabled, false); assert.equal(buttons[1].disabled, true);
  await buttons[0].onclick();
  buttons = f.get('.remote-controls').children[0].children[1].children;
  assert.equal(buttons[0].disabled, true); assert.equal(buttons[1].disabled, false);
  await buttons[1].onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls.filter(([name]) => name.startsWith('serial-control-')))), [['serial-control-local', { groupId: 'a' }], ['serial-control-resume', { groupId: 'a' }]]);
  f.setConfirm(false); await f.get('.remote-rotate').onclick(); assert(!f.calls.some(([name]) => name === 'remote-api-rotate-token'));
  await f.get('.remote-token').onclick(); f.setConfirm(true); await f.get('.remote-rotate').onclick();
  assert(f.calls.some(([name]) => name === 'remote-api-rotate-token')); assert.equal(f.get('.remote-secret').value, '');
});

test('Remote ignores a token response arriving after close, even after reopening', async () => {
  let resolveToken;
  const f = fixture({}, () => new Promise(resolve => { resolveToken = resolve; }));
  await f.open();
  const pending = f.get('.remote-token').onclick();
  f.get('.remote-close').onclick(); await f.open();
  resolveToken({ token: 'synthetic-late-token', serviceId: 'synthetic-service' });
  await pending;
  assert.equal(f.get('.remote-secret').value, '');
  assert.equal(f.get('.remote-secret').hidden, true);
  assert(!f.calls.some(([name]) => name === 'remote-api-stop'));
});

test('Remote static text and accessibility labels resolve in all configured languages', () => {
  const f = fixture();
  for (const language of Object.keys(translations)) {
    f.setLanguage(language);
    assert.equal(f.get('#remote-settings-title').textContent, t(language, 'remote.title'));
    assert.equal(f.get('.remote-enable').textContent, t(language, 'remote.enable'));
    assert.equal(f.get('.remote-dismiss').title, t(language, 'remote.close'));
    assert.equal(f.get('.remote-dismiss').attributes['aria-label'], t(language, 'remote.close'));
    assert.equal(f.get('.remote-secret').attributes['aria-label'], t(language, 'remote.tokenLabel'));
  }
  assert.equal(f.calls.length, 0);
});

test('Remote language changes preserve drafts and focused control nodes without IPC', async () => {
  const f = fixture({ sessions: [{ groupId: 'a', portPath: 'SYNTHETIC', control: { mode: 'remote', controller: '<synthetic-ai>', expiresAt: Date.now() + 10000, automationPaused: true } }],
    projections: [{ groupId: 'a', sessionId: 's1', projectionId: 'p1', policyVersion: 1, codecId: '<test>', state: 'ready' }] });
  await f.open();
  const checked = f.inputs('.remote-groups')[0], projection = f.inputs('.remote-log-projections')[0];
  checked.checked = true; projection.checked = true; f.get('.remote-port').value = '18000';
  const controls = f.get('.remote-controls').children[0].children[1].children;
  const before = f.calls.length;
  for (const language of Object.keys(translations)) {
    f.setLanguage(language);
    assert.equal(f.inputs('.remote-groups')[0], checked); assert(checked.checked);
    assert.equal(f.inputs('.remote-log-projections')[0], projection); assert(projection.checked);
    assert.equal(f.get('.remote-port').value, '18000');
    assert.equal(f.get('.remote-controls').children[0].children[1].children[0], controls[0]);
    assert.equal(controls[0].textContent, t(language, 'remote.takeLocal'));
    assert(f.get('.remote-controls').children[0].children[0].textContent.includes(t(language, 'remote.automationPaused')));
    assert(f.get('.remote-log-projections').children[0].children[1].textContent.includes(t(language, 'remote.projectionReady')));
    assert(f.get('.remote-manage-groups').children[1].children[1].textContent.includes(t(language, 'remote.selectLocalPort')));
    assert.equal(f.calls.length, before);
  }
});

test('Remote enabled summary and empty states follow the current language', async () => {
  const f = fixture({ groups: [] }); await f.open();
  f.setLanguage('ja');
  assert.equal(f.get('.remote-groups').textContent, t('ja', 'remote.noGroups'));
  assert.equal(f.get('.remote-log-projections').textContent, t('ja', 'remote.noProjections'));
  assert.equal(f.get('.remote-controls').textContent, t('ja', 'remote.noSessions'));
  const enabled = fixture(); await enabled.open(); await enabled.get('.remote-enable').onclick();
  for (const language of Object.keys(translations)) {
    enabled.setLanguage(language);
    assert.equal(enabled.get('.remote-service-state').textContent, t(language, 'remote.enabled'));
    assert(enabled.get('.remote-status').textContent.includes(t(language, 'remote.controlDenied')));
    assert.match(enabled.get('.remote-status').textContent, /synthetic-service/);
    assert.doesNotMatch(enabled.get('.remote-status').textContent, /SSH: -L/);
  }
});

test('Remote token messages, native confirmation and error context are localized safely', async () => {
  const f = fixture(); await f.open(); await f.get('.remote-token').onclick();
  for (const language of Object.keys(translations)) {
    f.setLanguage(language);
    assert.equal(f.get('.remote-secret').value, 'synthetic-token-only');
    assert.equal(f.get('.remote-message').textContent, t(language, 'remote.tokenRevealed', { serviceId: 'synthetic-service' }));
    f.setConfirm(false); await f.get('.remote-rotate').onclick();
    assert.equal(f.confirmText(), t(language, 'remote.replaceConfirm'));
    await f.get('.remote-token').onclick();
  }
  f.setConfirm(true); await f.get('.remote-rotate').onclick();
  f.setLanguage('fr'); assert.equal(f.get('.remote-message').textContent, t('fr', 'remote.tokenReplaced'));
  f.failToken(); await f.get('.remote-token').onclick();
  f.setLanguage('de'); assert.equal(f.get('.remote-message').textContent, t('de', 'remote.actionFailed', { error: '<synthetic-error>' }));
});

test('SSH controls pass explicit credentials once, display allocated port and copy a token-free command', async () => {
  const f = fixture(); await f.open();
  assert(f.get('.remote-ssh-connect').disabled);
  await f.get('.remote-enable').onclick();
  f.get('.remote-ssh-host').value = 'synthetic.example'; f.get('.remote-ssh-user').value = 'alice';
  f.get('.remote-ssh-password').value = 'synthetic-password';
  await f.get('.remote-ssh-connect').onclick();
  const options = f.calls.find(([name]) => name === 'remote-ssh-start')[1];
  assert.equal(options.password, 'synthetic-password'); assert.equal(options.host, 'synthetic.example');
  assert.equal(f.get('.remote-ssh-password').value, '');
  assert.equal(f.get('.remote-ssh-command-row').hidden, false);
  assert.match(f.get('.remote-ssh-details').textContent, /43210/);
  await f.get('.remote-ssh-copy').onclick(); assert.equal(f.copied(), './st setup --service-id synthetic-service');
  assert(!f.copied().includes('synthetic-password'));
  f.get('.remote-close').onclick(); assert(!f.calls.some(([name]) => name === 'remote-ssh-stop'));
  await f.open(); await f.get('.remote-ssh-disconnect').onclick();
  assert.equal(f.get('.remote-ssh-command-row').hidden, true); assert.equal(f.get('.remote-ssh-command').value, '');
});

test('SSH authentication drafts and translated status clear secrets and stale commands safely', async () => {
  const f = fixture(); await f.open();
  f.get('.remote-ssh-password').value = 'secret'; f.get('.remote-ssh-auth').value = 'key'; f.get('.remote-ssh-auth').onchange();
  assert.equal(f.get('.remote-ssh-password').value, ''); assert(f.get('.remote-ssh-password-row').hidden);
  assert(!f.get('.remote-ssh-key-row').hidden); await f.get('.remote-ssh-browse').onclick(); assert.equal(f.get('.remote-ssh-key').value, '/synthetic/key');
  f.get('.remote-ssh-passphrase').value = 'phrase'; f.get('.remote-close').onclick(); assert.equal(f.get('.remote-ssh-passphrase').value, '');
  await f.open(); f.setSsh({ state: 'error', errorCode: 'SSH_HOST_KEY_CHANGED', host: '<untrusted>' }); await f.tick();
  for (const language of Object.keys(translations)) {
    f.setLanguage(language); assert.equal(f.get('.remote-ssh-state').textContent, t(language, 'remote.sshError'));
    assert(f.get('.remote-ssh-details').textContent.includes(t(language, 'remote.sshHostChanged')));
    assert.equal(f.get('.remote-ssh-command').value, '');
  }
});
