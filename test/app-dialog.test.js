'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createAppDialog } = require('../src/common/app-dialog');
const { createDialogDocument } = require('./app-dialog-fixture');

test('shared dialog closes once from X, cleans listeners and restores focus', () => {
  const f = createDialogDocument(), nodes = f.dialog(), previous = f.document.activeElement;
  let closed = 0;
  const modal = createAppDialog({ root: nodes.root, document: f.document, onHide: () => closed++ });
  modal.show({ focus: nodes.input });
  assert.equal(nodes.root.hidden, false); assert.equal(f.document.activeElement, nodes.input);
  nodes.dismiss.fire('click'); nodes.dismiss.fire('click');
  assert.equal(closed, 1); assert.equal(nodes.root.hidden, true);
  assert.equal(f.document.activeElement, previous);
  assert.equal(f.document.events.get('keydown').size, 0);
});

test('Escape closes only the top dialog and returns focus into the underlying dialog', () => {
  const f = createDialogDocument(), a = f.dialog(), b = f.dialog();
  const first = createAppDialog({ root: a.root, document: f.document });
  const second = createAppDialog({ root: b.root, document: f.document });
  first.show({ focus: a.input }); second.show({ focus: b.input });
  assert(Number(b.root.style.zIndex) > Number(a.root.style.zIndex));
  const event = f.document.fire('keydown', { key: 'Escape' });
  assert(event.prevented && event.stopped); assert.equal(second.isOpen, false); assert.equal(first.isOpen, true);
  assert.equal(f.document.activeElement, a.input);
  f.document.fire('keydown', { key: 'Escape' }); assert.equal(first.isOpen, false);
});

test('Tab wraps visible enabled controls and outside focus stays inside', () => {
  const f = createDialogDocument(), nodes = f.dialog();
  const modal = createAppDialog({ root: nodes.root, document: f.document });
  modal.show({ focus: nodes.cancel });
  f.document.fire('keydown', { key: 'Tab' }); assert.equal(f.document.activeElement, nodes.dismiss);
  f.document.fire('keydown', { key: 'Tab', shiftKey: true }); assert.equal(f.document.activeElement, nodes.cancel);
  new f.Element().focus(); assert.equal(f.document.activeElement, nodes.dismiss);
  modal.hide();
});

test('backdrop cancellation is opt-in and content clicks never close', () => {
  const f = createDialogDocument(), nodes = f.dialog();
  const modal = createAppDialog({ root: nodes.root, document: f.document, closeOnBackdrop: true });
  modal.show(); nodes.root.fire('click', { target: nodes.input }); assert(modal.isOpen);
  nodes.root.fire('click'); assert.equal(modal.isOpen, false);
});

test('removing a lower dialog preserves strict stacking for the next dialog', () => {
  const f = createDialogDocument(), a = f.dialog(), b = f.dialog(), c = f.dialog();
  const first = createAppDialog({ root: a.root, document: f.document });
  const second = createAppDialog({ root: b.root, document: f.document });
  const third = createAppDialog({ root: c.root, document: f.document });
  first.show(); second.show(); first.hide(); third.show();
  assert(Number(c.root.style.zIndex) > Number(b.root.style.zIndex));
  assert.equal(second.isTop, false); assert.equal(third.isTop, true);
  third.hide(); second.hide();
});

test('the app shortcut handler cannot operate the underlying terminal while any shared dialog is open', () => {
  const { hasOpenAppDialog } = require('../src/common/app-dialog');
  const source = fs.readFileSync(path.join(__dirname, '../renderer.js'), 'utf8');
  const handler = source.slice(source.indexOf('function handleAppShortcut('), source.indexOf('function pushMainInputHistory('));
  let called = 0;
  const f = createDialogDocument(), nodes = f.dialog();
  const modal = createAppDialog({ root: nodes.root, document: f.document });
  const run = new Function('hasOpenAppDialog', 'document', 'shortcutFromEvent', `${handler}; handleAppShortcut({});`);
  const shortcut = () => { called++; return ''; };
  assert.equal(hasOpenAppDialog(f.document), false);
  modal.show(); run(hasOpenAppDialog, f.document, shortcut); assert.equal(called, 0);
  modal.hide(); run(hasOpenAppDialog, f.document, shortcut); assert.equal(called, 1);
});

test('shared dialog fades both ways while close cleanup and focus restoration stay immediate', async () => {
  const f = createDialogDocument({ animated: true }), nodes = f.dialog(), previous = f.document.activeElement;
  let hidden = 0;
  const modal = createAppDialog({ root: nodes.root, document: f.document, onHide: () => hidden++ });
  modal.show();
  const enter = f.animations[0];
  assert.deepEqual(enter.frames, [{ opacity: '0' }, { opacity: '1' }]);
  assert.equal(enter.options.duration, 180);
  enter.finish(); await Promise.resolve();
  const pending = modal.hide();
  assert.equal(modal.isOpen, false); assert.equal(hidden, 1);
  assert.equal(nodes.root.hidden, false); assert.equal(nodes.root.inert, true);
  assert.equal(f.document.activeElement, previous);
  assert.deepEqual(f.animations[1].frames, [{ opacity: '1' }, { opacity: '0' }]);
  assert.equal(modal.hide(), pending);
  f.animations[1].finish(); await pending;
  assert.equal(nodes.root.hidden, true); assert.equal(nodes.root.inert, false);
  assert.equal(hidden, 1);
});

test('reopening during fade-out cancels stale hiding and continues from the current opacity', async () => {
  const f = createDialogDocument({ animated: true }), nodes = f.dialog();
  const modal = createAppDialog({ root: nodes.root, document: f.document });
  modal.show(); f.animations[0].finish(); await Promise.resolve();
  const hiding = modal.hide(), exit = f.animations[1];
  nodes.root.renderedOpacity = '0.4'; modal.show();
  assert.equal(exit.cancelled, true); assert.equal(nodes.root.inert, false);
  assert.deepEqual(f.animations[2].frames, [{ opacity: '0.4' }, { opacity: '1' }]);
  exit.finish(); await hiding;
  assert.equal(modal.isOpen, true); assert.equal(nodes.root.hidden, false);
  f.animations[2].finish(); await Promise.resolve();
  const final = modal.hide(); f.animations[3].finish(); await final;
});

test('closing during fade-in cancels entry and fades from the current opacity', async () => {
  const f = createDialogDocument({ animated: true }), nodes = f.dialog();
  const modal = createAppDialog({ root: nodes.root, document: f.document });
  modal.show(); nodes.root.renderedOpacity = '0.3';
  const pending = modal.hide();
  assert.equal(f.animations[0].cancelled, true);
  assert.deepEqual(f.animations[1].frames, [{ opacity: '0.3' }, { opacity: '0' }]);
  f.animations[1].finish(); await pending; assert.equal(nodes.root.hidden, true);
});

test('a standalone visible dialog also fades in on its first show', async () => {
  const f = createDialogDocument({ animated: true }), nodes = f.dialog();
  nodes.root.hidden = false; nodes.root.classList.remove('hidden');
  const modal = createAppDialog({ root: nodes.root, document: f.document });
  modal.show(); assert.equal(f.animations[0].frames[0].opacity, '0');
  const pending = modal.hide(); f.animations[1].finish(); await pending;
});

test('an externally cancelled fade still completes hiding instead of leaving an inert overlay', async () => {
  const f = createDialogDocument({ animated: true }), nodes = f.dialog();
  const modal = createAppDialog({ root: nodes.root, document: f.document });
  modal.show();
  const pending = modal.hide(); f.animations[1].cancel(); await pending;
  assert.equal(nodes.root.hidden, true); assert.equal(nodes.root.inert, false);
});

test('reduced motion skips fades and immediately hides the dialog', async () => {
  const f = createDialogDocument({ animated: true, reducedMotion: true }), nodes = f.dialog();
  const modal = createAppDialog({ root: nodes.root, document: f.document });
  modal.show(); await modal.hide();
  assert.equal(f.animations.length, 0); assert.equal(nodes.root.hidden, true);
});

test('shared CSS fixes header/footer and gives only body the scrolling space', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/common/app-dialog.css'), 'utf8');
  assert.match(css, /\.app-dialog-header, \.app-dialog-actions \{ flex: 0 0 auto; \}/);
  assert.match(css, /\.app-dialog-body\s*\{[^}]*min-height: 0;[^}]*overflow: auto;/s);
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  for (const match of html.matchAll(/<header class="app-dialog-header">([\s\S]*?)<\/header>/g)) assert.match(match[1], /app-dialog-close/);
});
