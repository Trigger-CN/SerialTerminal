'use strict';

const stacks = new WeakMap();

function hasOpenAppDialog(document) { return Boolean(stacks.get(document)?.length); }

function createAppDialog({ root, document = root.ownerDocument, onClose, onHide, closeOnBackdrop = false, restoreOnHide = true, initialFocus }) {
  const panel = root.matches('.app-dialog') ? root : root.querySelector('.app-dialog');
  let previousFocus = null;
  let opened = false;
  let closing = false;
  let animation = null;
  let hiding = null;
  let stack = stacks.get(document);
  if (!stack) { stack = []; stacks.set(document, stack); }
  const top = () => stack[stack.length - 1]?.controller === controller;
  const focusable = () => [...panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]')]
    .filter(node => !node.closest('[hidden], .hidden'))
    .filter(node => !node.disabled && node.tabIndex >= 0 && node.getClientRects().length);
  const focusFirst = () => (initialFocus || focusable()[0] || panel).focus({ preventScroll: true });

  function cancelAnimation() {
    const current = animation;
    animation = null;
    current?.cancel();
  }

  function opacity() {
    return document.defaultView?.getComputedStyle(root).opacity || '1';
  }

  function fade(from, to, finished) {
    if (!root.animate || document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finished?.();
      return Promise.resolve();
    }
    const current = root.animate([{ opacity: from }, { opacity: to }], { duration: 180, easing: 'ease-out', fill: 'both' });
    animation = current;
    const complete = () => {
      if (animation !== current) return;
      animation = null;
      finished?.();
      current.cancel();
    };
    return current.finished.then(complete, complete);
  }

  function keydown(event) {
    if (!opened || !top()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      requestClose();
    } else if (event.key === 'Tab') {
      const nodes = focusable();
      const index = nodes.indexOf(document.activeElement);
      const next = index < 0 ? 0 : (index + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length;
      event.preventDefault();
      (nodes[next] || panel).focus({ preventScroll: true });
      event.stopImmediatePropagation();
    }
  }

  function focusin(event) {
    if (opened && top() && !panel.contains(event.target)) focusFirst();
  }

  function requestClose() {
    if (!opened || closing) return;
    closing = true;
    try { if (onClose) onClose(); else controller.hide(); }
    finally { closing = false; }
  }

  function deactivate(restoreFocus) {
    if (!opened) return;
    const wasTop = top();
    opened = false;
    stack.splice(stack.findIndex(entry => entry.controller === controller), 1);
    stack.forEach((entry, index) => { entry.root.style.zIndex = String(1001 + index); });
    document.removeEventListener('keydown', keydown, true);
    document.removeEventListener('focusin', focusin, true);
    onHide?.();
    if (restoreFocus && wasTop && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    previousFocus = null;
  }

  const controller = {
    show({ focus } = {}) {
      if (!opened) {
        const from = hiding && !root.hidden ? opacity() : '0';
        cancelAnimation();
        previousFocus = document.activeElement;
        root.inert = false;
        root.hidden = false; root.classList.remove('hidden');
        opened = true;
        stack.push({ controller, root });
        root.style.zIndex = String(1000 + stack.length);
        document.addEventListener('keydown', keydown, true);
        document.addEventListener('focusin', focusin, true);
        fade(from, '1');
      }
      if (focus) focus.focus({ preventScroll: true });
      else focusFirst();
    },
    hide({ restoreFocus = restoreOnHide } = {}) {
      if (!opened) return hiding || Promise.resolve();
      const from = opacity();
      cancelAnimation();
      // Release business state now; retain only the inert visual until the fade ends.
      root.inert = true;
      hiding = fade(from, '0', () => {
        root.hidden = true; root.classList.add('hidden');
        root.inert = false;
      });
      deactivate(restoreFocus);
      return hiding;
    },
    requestClose,
    get isOpen() { return opened; },
    get isTop() { return opened && top(); }
  };
  panel.setAttribute('tabindex', '-1');
  root.querySelectorAll('.app-dialog-close').forEach(button => button.addEventListener('click', requestClose));
  if (closeOnBackdrop) root.addEventListener('click', event => { if (event.target === root && top()) requestClose(); });
  return controller;
}

module.exports = { createAppDialog, hasOpenAppDialog };
