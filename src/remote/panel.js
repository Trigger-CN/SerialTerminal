'use strict';

const { createAppDialog } = require('../common/app-dialog');

function mountRemotePanel(root, ipcRenderer) {
  const form = document.createElement('div');
  form.innerHTML = `<button type="button" class="secondary remote-open">Remote Agent / 远程访问</button>
    <div class="app-dialog-overlay remote-overlay hidden" hidden>
    <section class="app-dialog app-settings-dialog remote-dialog" role="dialog" aria-modal="true" aria-labelledby="remote-settings-title" aria-describedby="remote-settings-hint">
      <header class="app-dialog-header">
        <h2 id="remote-settings-title">Remote Agent · 远程访问</h2>
        <button type="button" class="app-dialog-close remote-dismiss" aria-label="关闭 / Close" title="关闭 / Close"></button>
      </header>
      <div class="app-dialog-body app-settings-body remote-settings-body">
        <section class="app-settings-section" aria-labelledby="remote-connection-title">
          <div class="app-settings-section-heading">
            <h3 id="remote-connection-title">连接与服务</h3>
            <span class="remote-service-state" role="status"></span>
          </div>
          <p id="remote-settings-hint" class="remote-hint">API 仅监听本机回环，通过 SSH 转发访问。共享所选组的接收历史；控制租约与发送需分别授权。</p>
          <div class="app-settings-grid">
            <label><span>B 端 API 端口</span><input class="remote-port" type="number" value="17321" min="1024" max="65535"><small>B 端：运行串口终端的电脑</small></label>
            <label><span>A 端 SSH 转发端口</span><input class="remote-forwarded" type="number" value="17322" min="1024" max="65535"><small>A 端：运行 AI / st 的电脑</small></label>
          </div>
          <pre class="remote-status" aria-label="服务状态与连接信息"></pre>
        </section>
        <section class="app-settings-section" aria-labelledby="remote-permissions-title">
          <div class="app-settings-section-heading"><h3 id="remote-permissions-title">串口组授权</h3><span>修改授权前需先停用服务</span></div>
          <div class="remote-permissions">
            <fieldset><legend>读取接收历史</legend><p class="remote-hint">选择允许访问的串口组；其他权限不会自动授予。</p><div class="remote-groups remote-options"></div></fieldset>
            <fieldset><legend>申请控制租约</legend><p class="remote-hint">需同时授权读取。自动任务在租约结束后保持暂停。</p><div class="remote-control-groups remote-options"></div></fieldset>
            <fieldset><legend>远程发送</legend><p class="remote-hint">需同时批准控制租约。发送可能改变设备状态。</p><div class="remote-write-groups remote-options"></div></fieldset>
            <fieldset><legend>远程开关与参数重配</legend><p class="remote-hint">需同时批准控制租约；仅管理启用时本地配置的端口。打开端口可能触发设备复位；改参数会断开重连。自动任务保持暂停，日志新投影不继承批准。</p><div class="remote-manage-groups remote-options"></div></fieldset>
          </div>
        </section>
        <section class="app-settings-section" aria-labelledby="remote-logs-title">
          <div class="app-settings-section-heading"><h3 id="remote-logs-title">发布指定解码投影</h3><span>独立于原始接收历史的额外授权</span></div>
          <p class="remote-hint">额外开放已保留及后续解码输出，可能含敏感设备文本。只批准所选投影和字段策略；切换、重试、重连不继承。变更须停用再启用，原始读取授权不等于日志发布。</p>
          <div class="remote-log-projections remote-options"></div>
        </section>
        <section class="app-settings-section" aria-labelledby="remote-controls-title">
          <div class="app-settings-section-heading"><h3 id="remote-controls-title">当前会话与控制</h3><span>仅显式操作才收回控制或恢复自动任务</span></div>
          <div class="remote-controls"></div>
        </section>
        <section class="app-settings-section" aria-labelledby="remote-credentials-title">
          <div class="app-settings-section-heading"><h3 id="remote-credentials-title">访问凭据</h3><span>令牌仅交给获准访问的客户端</span></div>
          <div class="remote-credential-actions">
            <button type="button" class="secondary remote-token">显示访问令牌 / Reveal token</button>
            <button type="button" class="secondary remote-rotate">撤销旧令牌 / Replace token</button>
          </div>
          <p class="remote-hint">撤销旧令牌需先停用服务，所有客户端都需要更新凭据。关闭此弹窗会清除已显示的令牌，不会停用 API。</p>
          <textarea class="remote-secret" readonly hidden aria-label="API token" spellcheck="false"></textarea>
        </section>
      </div>
      <footer class="app-dialog-actions remote-footer">
        <p class="remote-message" role="status" aria-live="polite"></p>
        <div class="remote-service-actions">
          <button type="button" class="remote-enable">启用 / Enable</button>
          <button type="button" class="secondary remote-disable">停用 / Disable</button>
          <button type="button" class="secondary remote-close">关闭 / Close</button>
        </div>
      </footer>
    </section></div>`;
  root.append(form);
  const get = selector => form.querySelector(selector);
  const dialog = get('.remote-overlay'), message = get('.remote-message');
  let refreshTimer, displayGeneration = 0;
  const hideSecret = () => { get('.remote-secret').value = ''; get('.remote-secret').hidden = true; };
  const modal = createAppDialog({ root: dialog, document, onHide: () => { displayGeneration++; clearInterval(refreshTimer); hideSecret(); } });
  async function refresh() {
    const state = await ipcRenderer.invoke('remote-api-status');
    for (const [selector, selected] of [['.remote-groups', state.authorizedGroups], ['.remote-control-groups', state.controlGroups], ['.remote-write-groups', state.writeGroups], ['.remote-manage-groups', state.manageGroups]]) {
      const groups = get(selector); groups.replaceChildren();
      for (const group of state.groups) {
        const label = document.createElement('label'), checkbox = document.createElement('input');
        checkbox.type = 'checkbox'; checkbox.value = group.id; checkbox.disabled = state.enabled;
        checkbox.checked = selected?.includes(group.id) || false;
        label.append(checkbox, document.createTextNode(selector === '.remote-manage-groups' ? `${group.name} · ${group.portPath || '请先本地选择端口'}` : group.name)); groups.append(label);
      }
      if (!state.groups.length) groups.textContent = '暂无串口组，请先在本地创建。';
    }
    const projections = get('.remote-log-projections'); projections.replaceChildren();
    for (const projection of state.projections || []) {
      const label = document.createElement('label'), checkbox = document.createElement('input');
      const publication = { sessionId: projection.sessionId, projectionId: projection.projectionId, policyVersion: projection.policyVersion };
      checkbox.type = 'checkbox'; checkbox.value = JSON.stringify(publication); checkbox.disabled = state.enabled;
      checkbox.checked = state.logPublications?.some(item => item.sessionId === projection.sessionId && item.projectionId === projection.projectionId) || false;
      label.append(checkbox, document.createTextNode(`${projection.groupId} · ${projection.codecId || 'unknown'} · ${projection.state} · session ${projection.sessionId} · projection ${projection.projectionId} · policy ${projection.policyVersion}`));
      projections.append(label);
    }
    if (!(state.projections || []).length) projections.textContent = '暂无可选的解码投影。';
    get('.remote-service-state').textContent = state.enabled ? '已启用 / Enabled' : '已停用 / Disabled';
    get('.remote-service-state').classList.toggle('enabled', state.enabled);
    renderControls(state);
    get('.remote-enable').disabled = state.enabled;
    get('.remote-disable').disabled = !state.enabled;
    get('.remote-rotate').disabled = state.enabled;
    get('.remote-status').textContent = state.enabled
      ? `READ + ${state.controlGroups?.length ? 'CONTROL LEASES' : 'NO CONTROL'} + ${state.writeGroups?.length ? 'WRITE' : 'NO WRITE'} + MANAGE: ${state.manageGroups?.length || 0} groups + LOGS: ${state.logPublications?.length || 0} projections\n${state.endpoint}\nserviceId: ${state.serviceId}\ninstance: ${state.serverInstanceId}\nSSH: -L 127.0.0.1:${state.forwardedPort}:127.0.0.1:${new URL(state.endpoint).port}`
      : 'Disabled / 已停用（重启默认关闭）';
  }
  function renderControls(state) {
    const list = get('.remote-controls'); list.replaceChildren();
    for (const session of state.sessions || []) {
      const row = document.createElement('div'), control = session.control || {};
      row.className = 'remote-control-row';
      const summary = document.createElement('span'), actions = document.createElement('div');
      actions.className = 'remote-control-actions';
      const seconds = Math.max(0, Math.ceil((control.expiresAt - Date.now()) / 1000));
      summary.textContent = `${session.groupId} · ${session.portPath} · ${session.managing ? '远程管理中 / Managing' : control.mode === 'remote' ? `${control.controller} (${seconds}s)` : 'Local / 本地'}${control.automationPaused ? ' · 自动任务已暂停' : ''}`;
      const local = document.createElement('button'); local.className = 'secondary'; local.textContent = '收回控制 / Take local';
      local.disabled = control.mode !== 'remote' && !session.managing;
      local.onclick = () => action(async () => { await ipcRenderer.invoke('serial-control-local', { groupId: session.groupId }); await updateControls(); });
      const resume = document.createElement('button'); resume.className = 'secondary'; resume.textContent = '恢复自动任务 / Resume';
      resume.disabled = session.managing || control.mode === 'remote' || !control.automationPaused;
      resume.onclick = () => action(async () => { await ipcRenderer.invoke('serial-control-resume', { groupId: session.groupId }); await updateControls(); });
      actions.append(local, resume); row.append(summary, actions); list.append(row);
    }
    if (!(state.sessions || []).length) list.textContent = '暂无打开或远程管理中的串口会话。';
  }
  async function updateControls() { renderControls(await ipcRenderer.invoke('remote-api-status')); }
  async function action(fn) {
    message.textContent = '';
    try { await fn(); } catch (error) { message.textContent = error.message; }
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
    message.textContent = `serviceId: ${identity.serviceId} · 令牌仅交给获准访问所选分组的客户端。`;
  });
  get('.remote-rotate').onclick = () => action(async () => {
    if (!window.confirm('撤销旧令牌？所有客户端都需要更新凭据。Replace the API token?')) return;
    await ipcRenderer.invoke('remote-api-rotate-token'); hideSecret();
    message.textContent = '旧令牌已撤销，请重新显示并配置新令牌。';
  });
  get('.remote-close').onclick = () => modal.hide();
}
module.exports = { mountRemotePanel };
