'use strict';

function mountUpdateDownloadLauncher({ document, ipcRenderer, tr }) {
  const button = document.getElementById('update-download-launcher');
  const ring = document.getElementById('update-download-ring-progress');
  const inputPanel = document.getElementById('main-input-panel');
  const view = document.defaultView;
  let state = { phase: 'idle', percent: 0, windowVisible: false };
  let receivedEvent = false;

  function updatePosition() {
    const height = inputPanel?.getBoundingClientRect().height || 0;
    document.documentElement.style.setProperty('--update-download-bottom', `${Math.ceil(height) + 16}px`);
    document.documentElement.style.setProperty('--update-download-toast-offset', button.hidden ? '0px' : '68px');
  }

  function render() {
    const complete = state.phase === 'downloaded';
    const value = Number(state.percent);
    const percent = complete ? 100 : (Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0);
    button.hidden = !['downloading', 'downloaded'].includes(state.phase) || state.windowVisible;
    button.classList.toggle('is-complete', complete);
    ring.style.strokeDashoffset = String(100 - percent);
    const label = complete
      ? tr('updateDownload.ready')
      : tr('updateDownload.progress', { percent: Math.round(percent) });
    button.title = label;
    button.setAttribute('aria-label', label);
    updatePosition();
  }

  ipcRenderer.on('update-download-state', (_event, snapshot) => {
    receivedEvent = true;
    if (!snapshot) return;
    state = snapshot;
    render();
  });
  // Subscribe first; a late initial response must not replace a newer progress event.
  ipcRenderer.invoke('get-update-download-state').then(snapshot => {
    if (!receivedEvent && snapshot) {
      state = snapshot;
      render();
    }
  }).catch(() => {});
  button.addEventListener('click', () => ipcRenderer.send('show-update-download'));
  if (view.ResizeObserver && inputPanel) new view.ResizeObserver(updatePosition).observe(inputPanel);
  view.addEventListener('resize', updatePosition);
  render();
  return { refreshLanguage: render };
}

module.exports = { mountUpdateDownloadLauncher };
