'use strict';

function createDialogDocument({ animated = false, reducedMotion = false } = {}) {
  class Element {
    constructor() {
      this.events = new Map(); this.style = {}; this.hidden = false; this.disabled = false;
      this.tabIndex = 0; this.isConnected = true; this.classes = new Set();
      this.classList = { add: name => this.classes.add(name), remove: name => this.classes.delete(name), contains: name => this.classes.has(name) };
    }
    addEventListener(name, callback) { if (!this.events.has(name)) this.events.set(name, new Set()); this.events.get(name).add(callback); }
    removeEventListener(name, callback) { this.events.get(name)?.delete(callback); }
    fire(name, props = {}) {
      const event = { target: this, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...props };
      for (const callback of [...(this.events.get(name) || [])]) { callback(event); if (event.stopped) break; }
      return event;
    }
    focus() { document.activeElement = this; document.fire('focusin', { target: this }); }
    setAttribute() {}
    getClientRects() { return this.hidden ? [] : [{}]; }
    closest() { return this.hidden ? this : null; }
    matches() { return false; }
  }
  const document = new Element();
  document.activeElement = new Element();
  const animations = [];
  if (animated) {
    document.defaultView = {
      getComputedStyle: node => ({ opacity: node.renderedOpacity || '1' }),
      matchMedia: () => ({ matches: reducedMotion })
    };
    Element.prototype.animate = function (frames, options) {
      const node = this;
      node.renderedOpacity = String(frames[0].opacity);
      let resolve, reject;
      const finished = new Promise((yes, no) => { resolve = yes; reject = no; });
      const animation = {
        frames, options, finished, cancelled: false,
        finish() { node.renderedOpacity = String(frames.at(-1).opacity); resolve(); },
        cancel() { this.cancelled = true; delete node.renderedOpacity; reject(new Error('Animation cancelled')); }
      };
      animations.push(animation);
      return animation;
    };
  }
  function dialog() {
    const root = new Element(), panel = new Element(), dismiss = new Element(), input = new Element(), cancel = new Element();
    root.hidden = true; root.classes.add('hidden');
    panel.contains = node => [panel, dismiss, input, cancel].includes(node);
    panel.querySelectorAll = () => [dismiss, input, cancel];
    root.querySelector = () => panel;
    root.querySelectorAll = () => [dismiss];
    return { root, panel, dismiss, input, cancel };
  }
  return { document, Element, dialog, animations };
}

module.exports = { createDialogDocument };
