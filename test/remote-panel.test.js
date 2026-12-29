'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/remote/panel.js'), 'utf8');
const { createDialogDocument } = require('./app-dialog-fixture');

function fixture(initial = {}, tokenResponse = () => ({ token: 'synthetic-token-only', serviceId: 'synthetic-service' })) {
  let form, timer, cleared = 0, confirmed = true;
  const dom = createDialogDocument();
  const elements = new Map(), calls = [];
  class Element extends dom.Element {
    constructor(tag) { super(); this.tag = tag; this.children = []; this.value = ''; this.checked = false; this.classList.toggle = (name, value) => value ? this.classes.add(name) : this.classes.delete(name); }
    append(...children) { this.children.push(...children); }
    replaceChildren() { this.children = []; this.textContent = ''; }
    addEventListener(name, callback) { super.addEventListener(name, callback); }
    contains() { return true; }
    querySelector(selector) { return elements.get(selector); }
    querySelectorAll(selector) {
      if (selector === '.app-dialog-close') return [elements.get('.remote-dismiss')];
      if (selector.startsWith('button,')) return [elements.get('.remote-dismiss'), elements.get('.remote-close')];
      const container = elements.get(selector.split(' ')[0]);
      return container.children.flatMap(label => label.children).filter(input => input.tag === 'input' && input.checked);
    }
    set innerHTML(html) {
      this.html = html;
      for (const [, tag, attributes] of html.matchAll(/<(button|section|input|textarea|div|p|pre|span)\b([^>]*)>/g)) {
        const element = new Element(tag), classes = /class="([^"]*)"/.exec(attributes)?.[1]?.split(' ') || [];
        for (const name of classes) elements.set('.' + name, element);
        element.value = /value="([^"]*)"/.exec(attributes)?.[1] || '';
        element.hidden = /\bhidden\b/.test(attributes);
      }
    }
  }
  let state = { enabled: false, groups: [{ id: 'a', name: '<Group A>', portPath: 'SYNTHETIC' }, { id: 'b', name: 'Group B' }], sessions: [], projections: [], ...initial };
  const get = selector => elements.get(selector);
  const ipc = { invoke: async (channel, options) => {
    calls.push([channel, options]);
    if (channel === 'remote-api-status') return state;
    if (channel === 'remote-api-start') { state = { ...state, ...options, authorizedGroups: options.groups, groups: state.groups, enabled: true, endpoint: 'http://127.0.0.1:17321/api/v1', serviceId: 'synthetic-service', serverInstanceId: 'synthetic-instance' }; return; }
    if (channel === 'remote-api-stop') { state = { ...state, enabled: false }; return; }
    if (channel === 'remote-api-token') return tokenResponse();
    if (channel === 'serial-control-local') state.sessions[0].control = { mode: 'local', automationPaused: true };
    if (channel === 'serial-control-resume') state.sessions[0].control.automationPaused = false;
  } };
  dom.document.createElement = tag => new Element(tag);
  dom.document.createTextNode = text => ({ textContent: text });
  const context = { module: { exports: {} }, URL, Date, require: name => { assert.equal(name, '../common/app-dialog'); return require('../src/common/app-dialog'); },
    document: dom.document,
    window: { confirm: () => confirmed }, setInterval: callback => { timer = callback; return 1; }, clearInterval: () => { cleared++; }
  };
  vm.runInNewContext(source, context);
  context.module.exports.mountRemotePanel({ append: element => { form = element; } }, ipc);
  return { get, calls, html: () => form.html, open: () => get('.remote-open').onclick(),
    inputs: selector => get(selector).children.map(label => label.children[0]), tick: () => timer(), escape: () => dom.document.fire('keydown', { key: 'Escape' }),
    setConfirm: value => { confirmed = value; }, cleared: () => cleared };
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
