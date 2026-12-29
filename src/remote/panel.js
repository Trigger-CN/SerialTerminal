'use strict';

const { createAppDialog } = require('../common/app-dialog');

function mountRemotePanel(root, ipcRenderer, tr) {
  const form = document.createElement('div');
  form.innerHTML = `<button type="button" class="secondary remote-open" data-i18n="remote.open"></button>
    <div class="app-dialog-overlay remote-overlay hidden" hidden>
    <section class="app-dialog app-settings-dialog remote-dialog" role="dialog" aria-modal="true" aria-labelledby="remote-settings-title" aria-describedby="remote-settings-hint">
      <header class="app-dialog-header">
        <h2 id="remote-settings-title" data-i18n="remote.title"></h2>
        <button type="button" class="app-dialog-close remote-dismiss" data-i18n-aria-label="remote.close" data-i18n-title="remote.close"></button>
      </header>
      <div class="app-dialog-body app-settings-body remote-settings-body">
        <section class="app-settings-section" aria-labelledby="remote-connection-title">
          <div class="app-settings-section-heading">
            <h3 id="remote-connection-title" data-i18n="remote.connectionTitle"></h3>
            <span class="remote-service-state" role="status"></span>
          </div>
          <p id="remote-settings-hint" class="remote-hint" data-i18n="remote.connectionHint"></p>
          <div class="app-settings-grid">
            <label><span data-i18n="remote.apiPort"></span><input class="remote-port" type="number" value="17321" min="1024" max="65535"><small data-i18n="remote.serverHint"></small></label>
            <label><span data-i18n="remote.forwardedPort"></span><input class="remote-forwarded" type="number" value="17322" min="1024" max="65535"><small data-i18n="remote.clientHint"></small></label>
          </div>
          <pre class="remote-status" data-i18n-aria-label="remote.statusLabel"></pre>
        </section>
        <section class="app-settings-section" aria-labelledby="remote-permissions-title">
          <div class="app-settings-section-heading"><h3 id="remote-permissions-title" data-i18n="remote.permissionsTitle"></h3><span data-i18n="remote.permissionsHint"></span></div>
          <div class="remote-permissions">
            <fieldset><legend data-i18n="remote.readTitle"></legend><p class="remote-hint" data-i18n="remote.readHint"></p><div class="remote-groups remote-options"></div></fieldset>
            <fieldset><legend data-i18n="remote.controlTitle"></legend><p class="remote-hint" data-i18n="remote.controlHint"></p><div class="remote-control-groups remote-options"></div></fieldset>
            <fieldset><legend data-i18n="remote.writeTitle"></legend><p class="remote-hint" data-i18n="remote.writeHint"></p><div class="remote-write-groups remote-options"></div></fieldset>
            <fieldset><legend data-i18n="remote.manageTitle"></legend><p class="remote-hint" data-i18n="remote.manageHint"></p><div class="remote-manage-groups remote-options"></div></fieldset>
          </div>
        </section>
        <section class="app-settings-section" aria-labelledby="remote-logs-title">
          <div class="app-settings-section-heading"><h3 id="remote-logs-title" data-i18n="remote.logsTitle"></h3><span data-i18n="remote.logsSubtitle"></span></div>
          <p class="remote-hint" data-i18n="remote.logsHint"></p>
          <div class="remote-log-projections remote-options"></div>
        </section>
        <section class="app-settings-section" aria-labelledby="remote-controls-title">
          <div class="app-settings-section-heading"><h3 id="remote-controls-title" data-i18n="remote.controlsTitle"></h3><span data-i18n="remote.controlsHint"></span></div>
          <div class="remote-controls"></div>
        </section>
        <section class="app-settings-section" aria-labelledby="remote-credentials-title">
          <div class="app-settings-section-heading"><h3 id="remote-credentials-title" data-i18n="remote.credentialsTitle"></h3><span data-i18n="remote.credentialsSubtitle"></span></div>
          <div class="remote-credential-actions">
            <button type="button" class="secondary remote-token" data-i18n="remote.revealToken"></button>
            <button type="button" class="secondary remote-rotate" data-i18n="remote.replaceToken"></button>
          </div>
          <p class="remote-hint" data-i18n="remote.credentialsHint"></p>
          <textarea class="remote-secret" readonly hidden data-i18n-aria-label="remote.tokenLabel" spellcheck="false"></textarea>
        </section>
      </div>
      <footer class="app-dialog-actions remote-footer">
        <p class="remote-message" role="status" aria-live="polite"></p>
        <div class="remote-service-actions">
          <button type="button" class="remote-enable" data-i18n="remote.enable"></button>
          <button type="button" class="secondary remote-disable" data-i18n="remote.disable"></button>
          <button type="button" class="secondary remote-close" data-i18n="remote.close"></button>
        </div>
      </footer>
    </section></div>`;
  root.append(form);
  const get = selector => form.querySelector(selector);
  const label = (key, params) => tr(`remote.${key}`, params);
  const dialog = get('.remote-overlay'), message = get('.remote-message');
  let refreshTimer, displayGeneration = 0, lastState, messageState;
  let optionTexts = [], controlTexts = [];
  const hideSecret = () => { get('.remote-secret').value = ''; get('.remote-secret').hidden = true; };
  const modal = createAppDialog({ root: dialog, document, onHide: () => { displayGeneration++; clearInterval(refreshTimer); hideSecret(); } });
  function setMessage(key, params) {
    messageState = key ? { key, params } : null;
    message.textContent = key ? label(key, params) : '';
  }
  function projectionState(value) {
    const keys = { ready: 'projectionReady', draining: 'projectionDraining', completed: 'projectionCompleted', failed: 'projectionFailed', fallback: 'projectionFallback', configured: 'projectionConfigured' };
    return keys[value] ? label(keys[value]) : value || label('unknown');
  }
  function renderService(state) {
    get('.remote-service-state').textContent = label(state.enabled ? 'enabled' : 'disabled');
    get('.remote-service-state').classList.toggle('enabled', state.enabled);
    get('.remote-status').textContent = state.enabled
      ? `${label('permissionsSummary', { control: label(state.controlGroups?.length ? 'controlAllowed' : 'controlDenied'), write: label(state.writeGroups?.length ? 'writeAllowed' : 'writeDenied'), groups: state.manageGroups?.length || 0, projections: state.logPublications?.length || 0 })}\n${state.endpoint}\n${label('serviceId')}: ${state.serviceId}\n${label('instanceId')}: ${state.serverInstanceId}\nSSH: -L 127.0.0.1:${state.forwardedPort}:127.0.0.1:${new URL(state.endpoint).port}`
      : label('disabledHint');
  }
  function refreshLanguage() {
    for (const node of form.querySelectorAll('[data-i18n]')) node.textContent = tr(node.dataset.i18n);
    for (const node of form.querySelectorAll('[data-i18n-title]')) node.title = tr(node.dataset.i18nTitle);
    for (const node of form.querySelectorAll('[data-i18n-aria-label]')) node.setAttribute('aria-label', tr(node.dataset.i18nAriaLabel));
    for (const update of optionTexts) update();
    for (const update of controlTexts) update();
    if (lastState) renderService(lastState);
    if (messageState) message.textContent = label(messageState.key, messageState.params);
  }
  async function refresh() {
    const state = await ipcRenderer.invoke('remote-api-status');
    lastState = state;
    optionTexts = [];
    for (const [selector, selected] of [['.remote-groups', state.authorizedGroups], ['.remote-control-groups', state.controlGroups], ['.remote-write-groups', state.writeGroups], ['.remote-manage-groups', state.manageGroups]]) {
      const groups = get(selector); groups.replaceChildren();
      for (const group of state.groups) {
        const row = document.createElement('label'), checkbox = document.createElement('input'), text = document.createTextNode('');
        checkbox.type = 'checkbox'; checkbox.value = group.id; checkbox.disabled = state.enabled;
        checkbox.checked = selected?.includes(group.id) || false;
        optionTexts.push(() => { text.textContent = selector === '.remote-manage-groups' ? `${group.name} · ${group.portPath || label('selectLocalPort')}` : group.name; });
        row.append(checkbox, text); groups.append(row);
      }
      if (!state.groups.length) optionTexts.push(() => { groups.textContent = label('noGroups'); });
    }
    const projections = get('.remote-log-projections'); projections.replaceChildren();
    for (const projection of state.projections || []) {
      const row = document.createElement('label'), checkbox = document.createElement('input'), text = document.createTextNode('');
      const publication = { sessionId: projection.sessionId, projectionId: projection.projectionId, policyVersion: projection.policyVersion };
      checkbox.type = 'checkbox'; checkbox.value = JSON.stringify(publication); checkbox.disabled = state.enabled;
      checkbox.checked = state.logPublications?.some(item => item.sessionId === projection.sessionId && item.projectionId === projection.projectionId) || false;
      optionTexts.push(() => { text.textContent = label('projectionSummary', { group: projection.groupId, codec: projection.codecId || label('unknown'), state: projectionState(projection.state), session: projection.sessionId, projection: projection.projectionId, policy: projection.policyVersion }); });
      row.append(checkbox, text); projections.append(row);
    }
    if (!(state.projections || []).length) optionTexts.push(() => { projections.textContent = label('noProjections'); });
    for (const update of optionTexts) update();
    renderService(state);
    renderControls(state);
    get('.remote-enable').disabled = state.enabled;
    get('.remote-disable').disabled = !state.enabled;
    get('.remote-rotate').disabled = state.enabled;
  }
  function renderControls(state) {
    const list = get('.remote-controls'); list.replaceChildren();
    controlTexts = [];
    for (const session of state.sessions || []) {
      const row = document.createElement('div'), control = session.control || {};
      row.className = 'remote-control-row';
      const summary = document.createElement('span'), actions = document.createElement('div');
      actions.className = 'remote-control-actions';
      controlTexts.push(() => {
        const seconds = Math.max(0, Math.ceil((control.expiresAt - Date.now()) / 1000));
        summary.textContent = `${session.groupId} · ${session.portPath} · ${session.managing ? label('managing') : control.mode === 'remote' ? `${control.controller} (${label('leaseRemaining', { seconds })})` : label('local')}${control.automationPaused ? ` · ${label('automationPaused')}` : ''}`;
      });
      const local = document.createElement('button'); local.className = 'secondary';
      controlTexts.push(() => { local.textContent = label('takeLocal'); });
      local.disabled = control.mode !== 'remote' && !session.managing;
      local.onclick = () => action(async () => { await ipcRenderer.invoke('serial-control-local', { groupId: session.groupId }); await updateControls(); });
      const resume = document.createElement('button'); resume.className = 'secondary';
      controlTexts.push(() => { resume.textContent = label('resume'); });
      resume.disabled = session.managing || control.mode === 'remote' || !control.automationPaused;
      resume.onclick = () => action(async () => { await ipcRenderer.invoke('serial-control-resume', { groupId: session.groupId }); await updateControls(); });
      actions.append(local, resume); row.append(summary, actions); list.append(row);
    }
    if (!(state.sessions || []).length) controlTexts.push(() => { list.textContent = label('noSessions'); });
    for (const update of controlTexts) update();
  }
  async function updateControls() { renderControls(await ipcRenderer.invoke('remote-api-status')); }
  async function action(fn) {
    setMessage();
    try { await fn(); } catch (error) { setMessage('actionFailed', { error: error.message }); }
  }
  get('.remote-open').onclick = () => action(async () => {
    await refresh(); modal.show();
    clearInterval(refreshTimer); refreshTimer = setInterval(() => action(updateControls), 1000);
  });
  get('.remote-enable').onclick = () => action(async () => {
    await ipcRenderer.invoke('remote-api-start', { port: Number(get('.remote-port').value), forwardedPort: Number(get('.remote-forwarded').value),
      groups: [...form.querySelectorAll('.remote-groups input:checked')].map(input => input.value),
      controlGroups: [...form.querySelectorAll('.remote-control-groups input:checked')].map(input => input.value),
      writeGroups: [...form.querySelectorAll('.remote-write-groups input:checked')].map(input => input.value),
      manageGroups: [...form.querySelectorAll('.remote-manage-groups input:checked')].map(input => input.value),
      logPublications: [...form.querySelectorAll('.remote-log-projections input:checked')].map(input => JSON.parse(input.value)) });
    await refresh();
  });
  get('.remote-disable').onclick = () => action(async () => { await ipcRenderer.invoke('remote-api-stop'); await refresh(); });
  get('.remote-token').onclick = () => action(async () => {
    const generation = displayGeneration;
    const identity = await ipcRenderer.invoke('remote-api-token');
    if (!modal.isOpen || generation !== displayGeneration) return;
    get('.remote-secret').hidden = false; get('.remote-secret').value = identity.token;
    setMessage('tokenRevealed', { serviceId: identity.serviceId });
  });
  get('.remote-rotate').onclick = () => action(async () => {
    if (!window.confirm(label('replaceConfirm'))) return;
    await ipcRenderer.invoke('remote-api-rotate-token'); hideSecret();
    setMessage('tokenReplaced');
  });
  get('.remote-close').onclick = () => modal.hide();
  refreshLanguage();
  return { refreshLanguage };
}
module.exports = { mountRemotePanel };
