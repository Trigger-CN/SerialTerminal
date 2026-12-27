'use strict';

function mountRemotePanel(root, ipcRenderer) {
  const form = document.createElement('div');
  form.innerHTML = `<button type="button" class="secondary remote-open">Remote Agent / 远程访问</button>
    <dialog class="remote-dialog"><h3>Remote Agent · SSH API</h3>
    <p>共享所选组的接收历史；控制租约与发送需分别授权。发送可能改变设备状态。自动任务在租约结束后保持暂停。</p>
    <label>B API port <input class="remote-port" type="number" value="17321" min="1024" max="65535"></label>
    <label>A forwarded port <input class="remote-forwarded" type="number" value="17322" min="1024" max="65535"></label>
    <fieldset><legend>授权串口组 / Authorized groups</legend><div class="remote-groups"></div></fieldset>
    <fieldset><legend>允许申请控制租约 / Allow control leases</legend><div class="remote-control-groups"></div></fieldset>
    <fieldset><legend>允许远程发送 / Allow serial writes</legend><div class="remote-write-groups"></div></fieldset>
    <fieldset><legend>允许远程开关和重配 / Allow serial management</legend>
      <p>需同时批准控制租约；仅管理启用时本地配置的端口。打开端口可能触发设备复位；改参数会断开重连。自动任务保持暂停，日志新投影不继承批准。</p>
      <div class="remote-manage-groups"></div></fieldset>
    <fieldset><legend>发布指定解码投影 / Publish selected log projections</legend>
      <p>额外开放已保留及后续解码输出，可能含敏感设备文本。只批准所选投影和字段策略；切换、重试、重连不继承。变更须停用再启用，原始读取授权不等于日志发布。</p>
      <div class="remote-log-projections"></div></fieldset>
    <div class="remote-controls"></div>
    <pre class="remote-status"></pre><p class="remote-message" role="status"></p>
    <button type="button" class="remote-enable">启用 / Enable</button>
    <button type="button" class="remote-disable">停用 / Disable</button>
    <button type="button" class="remote-token">显示访问令牌 / Reveal token</button>
    <button type="button" class="remote-rotate">撤销旧令牌 / Replace token</button>
    <textarea class="remote-secret" readonly hidden aria-label="API token" spellcheck="false"></textarea>
    <button type="button" class="remote-close">关闭 / Close</button></dialog>`;
  root.append(form);
  const get = selector => form.querySelector(selector);
  const dialog = get('dialog'), message = get('.remote-message');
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
      const row = document.createElement('p'), control = session.control || {};
      const seconds = Math.max(0, Math.ceil((control.expiresAt - Date.now()) / 1000));
      row.append(document.createTextNode(`${session.groupId} · ${session.portPath} · ${session.managing ? '远程管理中 / Managing' : control.mode === 'remote' ? `${control.controller} (${seconds}s)` : 'Local / 本地'}${control.automationPaused ? ' · 自动任务已暂停' : ''} `));
      const local = document.createElement('button'); local.textContent = '收回控制 / Take local';
      local.disabled = control.mode !== 'remote' && !session.managing;
      local.onclick = () => action(async () => { await ipcRenderer.invoke('serial-control-local', { groupId: session.groupId }); await updateControls(); });
      const resume = document.createElement('button'); resume.textContent = '恢复自动任务 / Resume';
      resume.disabled = session.managing || control.mode === 'remote' || !control.automationPaused;
      resume.onclick = () => action(async () => { await ipcRenderer.invoke('serial-control-resume', { groupId: session.groupId }); await updateControls(); });
      row.append(local, resume); list.append(row);
    }
  }
  async function updateControls() { renderControls(await ipcRenderer.invoke('remote-api-status')); }
  let refreshTimer;
  dialog.addEventListener('close', () => clearInterval(refreshTimer));
  async function action(fn) {
    message.textContent = '';
    try { await fn(); } catch (error) { message.textContent = error.message; }
  }
  get('.remote-open').onclick = () => action(async () => {
    await refresh(); dialog.showModal();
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
    const identity = await ipcRenderer.invoke('remote-api-token');
    get('.remote-secret').hidden = false; get('.remote-secret').value = identity.token;
    message.textContent = `serviceId: ${identity.serviceId} · 令牌仅交给获准访问所选分组的客户端。`;
  });
  const hideSecret = () => { get('.remote-secret').value = ''; get('.remote-secret').hidden = true; };
  get('.remote-rotate').onclick = () => action(async () => {
    if (!window.confirm('撤销旧令牌？所有客户端都需要更新凭据。Replace the API token?')) return;
    await ipcRenderer.invoke('remote-api-rotate-token'); hideSecret();
    message.textContent = '旧令牌已撤销，请重新显示并配置新令牌。';
  });
  get('.remote-close').onclick = () => dialog.close();
  dialog.addEventListener('close', hideSecret);
}
module.exports = { mountRemotePanel };
