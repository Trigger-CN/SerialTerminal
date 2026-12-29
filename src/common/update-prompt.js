'use strict';
const { createAppDialog } = require('./app-dialog');

function mountUpdatePrompt({ document, ipcRenderer }) {
  const root = document.getElementById('update-prompt-dialog');
  const get = id => document.getElementById(`update-prompt-${id}`);
  let pending = null;
  const modal = createAppDialog({ root, document, onClose: () => finish(1), initialFocus: get('later') });
  function finish(response) {
    if (!pending) return;
    const requestId = pending;
    pending = null;
    modal.hide();
    ipcRenderer.send('update-prompt-response', { requestId, response });
  }
  get('now').addEventListener('click', () => finish(0));
  get('later').addEventListener('click', () => finish(1));
  get('skip').addEventListener('click', () => finish(2));
  ipcRenderer.on('show-update-prompt', (_event, data) => {
    if (pending) finish(1);
    pending = data.requestId;
    for (const id of ['title', 'message', 'detail']) get(id).textContent = data[id];
    get('now').textContent = data.buttons[0];
    get('later').textContent = data.buttons[1];
    get('skip').textContent = data.buttons[2];
    modal.show({ focus: get('later') });
  });
}

module.exports = { mountUpdatePrompt };
