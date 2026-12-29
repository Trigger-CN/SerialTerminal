'use strict';
const { randomUUID } = require('node:crypto');

function requestUpdatePrompt({ window, ipcMain, data }) {
  const contents = window.webContents;
  const requestId = randomUUID();
  return new Promise(resolve => {
    let settled = false;
    function finish(response = 1) {
      if (settled) return;
      settled = true;
      ipcMain.removeListener('update-prompt-response', reply);
      contents.removeListener('destroyed', cancelled);
      contents.removeListener('render-process-gone', cancelled);
      contents.removeListener('did-start-navigation', navigation);
      contents.removeListener('did-finish-load', send);
      resolve({ response });
    }
    function cancelled() { finish(1); }
    function navigation(_event, _url, isInPlace, isMainFrame) {
      if (isMainFrame && !isInPlace) cancelled();
    }
    function reply(event, value) {
      if (event.sender !== contents || event.senderFrame !== contents.mainFrame || value?.requestId !== requestId) return;
      if (![0, 1, 2].includes(value.response)) return;
      finish(value.response);
    }
    ipcMain.on('update-prompt-response', reply);
    contents.once('destroyed', cancelled);
    contents.once('render-process-gone', cancelled);
    contents.on('did-start-navigation', navigation);
    if (window.isDestroyed() || contents.isDestroyed()) return cancelled();
    function send() {
      if (settled) return;
      try {
        contents.send('show-update-prompt', { ...data, requestId });
        if (window.isMinimized()) window.restore();
        window.show();
        window.focus();
      } catch { cancelled(); }
    }
    if (contents.isLoadingMainFrame()) contents.once('did-finish-load', send);
    else send();
  });
}

module.exports = { requestUpdatePrompt };
