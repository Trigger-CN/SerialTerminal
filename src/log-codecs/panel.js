'use strict';

const { normalizeReceiveCodec, PIGWEED_CODEC_ID } = require('./config');

function createLogCodecPanel({ document, ipcRenderer, tr, getGroup, getDisplay, onApplied }) {
  const byId = id => document.getElementById(id);
  const dialog = byId('log-codec-dialog');
  const select = byId('log-codec-select');
  const fields = byId('log-codec-fields');
  const status = byId('log-codec-status');
  const preview = byId('log-codec-preview');
  const executable = byId('log-codec-executable');
  let groupId = null;
  let visibleGroupId = null;
  const choices = new Map();
  let draft = { codecId: 'plain' };
  let manifest = null;
  let generation = 0;
  let busy = false;
  let jobId = null;
  let previousFocus = null;
  const states = new Map();
  const element = (name, text) => { const node = document.createElement(name); if (text !== undefined) node.textContent = text; return node; };
  const label = key => tr(`codec.${key}`);
  function setBusy(value) {
    busy = value;
    for (const node of dialog.querySelectorAll('button, select, input')) node.disabled = value;
    byId('log-codec-close').disabled = false;
    byId('log-codec-cancel').disabled = !jobId;
  }
  function showError(error) { status.textContent = `${label('failed')}: ${error.message || error}`; }
  async function browse(kind, input, changed) {
    try {
      const file = await ipcRenderer.invoke('log-codec-select-file', kind);
      if (file) { input.value = file; changed(file); }
    } catch (error) { showError(error); }
  }
  function fileRow(input, kind, changed) {
    const row = element('div'); row.className = 'log-codec-file-row';
    const button = element('button', label('browse')); button.type = 'button';
    button.addEventListener('click', () => browse(kind, input, changed));
    row.append(input, button);
    return row;
  }
  function renderFields() {
    fields.replaceChildren();
    byId('log-codec-runtime').hidden = !manifest;
    if (!manifest) return;
    executable.value = draft.executable || '';
    byId('log-codec-description').textContent = `${manifest.name} · ${manifest.id}`;
    for (const resource of manifest.resourceInputs) {
      const container = element('label', `${resource.label || resource.key}${resource.required ? ' *' : ''}`);
      const input = element('input'); input.type = 'text'; input.value = draft.resourceBindings[resource.key]?.path || '';
      const format = element('select'); format.setAttribute('aria-label', label('format'));
      for (const value of resource.acceptedFormats) { const option = element('option', value); option.value = value; format.append(option); }
      format.value = draft.resourceBindings[resource.key]?.format || resource.acceptedFormats[0];
      const update = () => { draft.resourceBindings[resource.key] = { path: input.value.trim(), format: format.value }; };
      input.addEventListener('input', update); format.addEventListener('change', update);
      const row = fileRow(input, 'resource', update); row.classList.add('log-codec-resource-row'); row.append(format); container.append(row); fields.append(container);
    }
    for (const setting of manifest.settings) {
      const container = element('label', `${setting.label || setting.key}${setting.required ? ' *' : ''}`);
      const input = element(setting.type === 'enum' ? 'select' : 'input');
      if (setting.type === 'enum') for (const value of setting.values) { const option = element('option', value); option.value = value; input.append(option); }
      else input.type = setting.type === 'boolean' ? 'checkbox' : setting.type === 'number' ? 'number' : 'text';
      const value = draft.options[setting.key] ?? setting.default;
      if (setting.type === 'boolean') input.checked = value === true;
      else input.value = value ?? '';
      if (setting.min !== undefined) input.min = setting.min;
      if (setting.max !== undefined) input.max = setting.max;
      const update = () => { draft.options[setting.key] = setting.type === 'boolean' ? input.checked : setting.type === 'number' && input.value !== '' ? Number(input.value) : input.value; };
      input.addEventListener('input', update); input.addEventListener('change', update);
      container.append(['file', 'directory'].includes(setting.type) ? fileRow(input, setting.type, update) : input);
      fields.append(container);
    }
  }
  async function describe() {
    const token = ++generation;
    manifest = null; fields.replaceChildren();
    byId('log-codec-description').textContent = '';
    if (draft.codecId !== 'plain') {
      const result = await ipcRenderer.invoke('log-codec-describe', draft);
      if (token !== generation) return;
      manifest = result;
    }
    renderFields();
  }
  function setChoices() {
    select.replaceChildren();
    const available = new Map([['plain', label('plain')], [PIGWEED_CODEC_ID, 'Pigweed']]);
    for (const id of choices.keys()) if (!available.has(id)) available.set(id, id);
    for (const [value, text] of available) {
      const option = element('option', text); option.value = value; select.append(option);
    }
    select.value = draft.codecId;
  }
  async function applyConfig(id, config) {
    const result = await ipcRenderer.invoke('log-codec-apply', { groupId: id, config });
    onApplied(id, result.config);
    refresh(id);
    return result.config;
  }
  function refresh(id) {
    visibleGroupId = id;
    if (!id) return;
    const group = getGroup(id);
    if (!group) return;
    const config = normalizeReceiveCodec(group.receiveCodec);
    const state = states.get(id);
    const summary = byId('log-codec-summary');
    const isPigweed = config.codecId === PIGWEED_CODEC_ID;
    byId('log-codec-enabled').checked = config.enabled;
    byId('log-codec-firmware').hidden = !isPigweed;
    if (document.activeElement !== byId('log-codec-firmware-path')) {
      byId('log-codec-firmware-path').value = config.resourceBindings?.firmware?.path || '';
    }
    summary.textContent = `${config.codecId === 'plain' ? label('plain') : config.codecId}${!config.enabled ? ` · ${label('disabled')}` : state ? ` · ${state.state}` : ''}`;
    summary.title = state?.error || state?.warning || '';
  }
  async function open(id) {
    if (busy) return;
    groupId = id;
    const group = getGroup(id);
    if (!group) return;
    draft = normalizeReceiveCodec(group.receiveCodec);
    choices.clear(); choices.set(draft.codecId, normalizeReceiveCodec(draft));
    previousFocus = document.activeElement;
    dialog.classList.remove('hidden');
    byId('log-codec-title').textContent = `${label('title')} · ${group.title || id}`;
    status.textContent = draft.codecId === 'plain' ? label('plain') : label('firmwareUnknown'); preview.value = '';
    setChoices(); setBusy(false);
    try { await describe(); } catch (error) { showError(error); }
    select.focus();
  }
  function close() {
    if (jobId) ipcRenderer.send('log-codec-offline-cancel', jobId);
    dialog.classList.add('hidden');
    generation++;
    previousFocus?.focus();
  }
  select.addEventListener('change', async () => {
    const next = select.value;
    choices.set(draft.codecId, normalizeReceiveCodec(draft));
    if (next !== draft.codecId) draft = normalizeReceiveCodec(choices.get(next) || { codecId: next });
    try { await describe(); status.textContent = next === 'plain' ? label('plain') : label('firmwareUnknown'); } catch (error) { showError(error); }
  });
  document.addEventListener('log-codec-diagnostic', event => {
    const detail = event.detail;
    if (detail.groupId === groupId) status.textContent = `${detail.code}: ${detail.message}`;
    if (detail.groupId === visibleGroupId) byId('log-codec-summary').title = `${detail.code}: ${detail.message}`;
    const state = states.get(detail.groupId);
    if (state) states.set(detail.groupId, { ...state, warning: `${detail.code}: ${detail.message}` });
  });
  executable.addEventListener('input', () => { draft.executable = executable.value.trim(); });
  byId('log-codec-executable-browse').addEventListener('click', () => browse('executable', executable, value => { draft.executable = value; }));
  byId('log-codec-import').addEventListener('click', async () => {
    try {
      const file = await ipcRenderer.invoke('log-codec-select-file', 'manifest');
      if (!file) return;
      const descriptor = await ipcRenderer.invoke('log-codec-describe', { codecId: 'custom', manifestPath: file });
      if (['plain', PIGWEED_CODEC_ID].includes(descriptor.id)) throw new Error(label('reservedId'));
      choices.set(draft.codecId, normalizeReceiveCodec(draft));
      draft = normalizeReceiveCodec({ codecId: descriptor.id, manifestPath: file });
      choices.set(draft.codecId, normalizeReceiveCodec(draft));
      setChoices(); await describe(); status.textContent = label('executionWarning');
    } catch (error) { showError(error); }
  });
  byId('log-codec-enabled').addEventListener('change', async event => {
    const id = visibleGroupId;
    const group = getGroup(id);
    const config = normalizeReceiveCodec(group?.receiveCodec);
    if (event.target.checked && config.codecId === 'plain') {
      event.target.checked = false;
      open(id);
      return;
    }
    try { await applyConfig(id, { ...config, enabled: event.target.checked }); }
    catch (error) { event.target.checked = config.enabled; byId('log-codec-summary').title = error.message || String(error); }
  });
  async function applyFirmwarePath(file) {
    const id = visibleGroupId;
    const group = getGroup(id);
    if (!group) return;
    const format = /\.csv$/i.test(file) ? 'token-csv' : /\.elf$/i.test(file) ? 'elf' : '';
    if (!format) throw new Error('Select an ELF or token CSV file');
    const config = normalizeReceiveCodec(group.receiveCodec);
    const pigweedConfig = config.codecId === PIGWEED_CODEC_ID ? config : normalizeReceiveCodec({ codecId: PIGWEED_CODEC_ID, enabled: false });
    const resourceBindings = { ...pigweedConfig.resourceBindings, firmware: { path: file, format } };
    await applyConfig(id, { ...pigweedConfig, resourceBindings });
  }
  byId('log-codec-firmware-path').addEventListener('change', async event => {
    try { await applyFirmwarePath(event.target.value.trim()); }
    catch (error) { byId('log-codec-summary').title = error.message || String(error); event.target.value = getGroup(visibleGroupId)?.receiveCodec?.resourceBindings?.firmware?.path || ''; }
  });
  byId('log-codec-firmware-browse').addEventListener('click', async () => {
    try {
      const file = await ipcRenderer.invoke('log-codec-select-file', 'firmware');
      if (file) await applyFirmwarePath(file);
    } catch (error) { byId('log-codec-summary').title = error.message || String(error); }
  });
  byId('log-codec-apply').addEventListener('click', async () => {
    setBusy(true);
    try {
      const config = normalizeReceiveCodec({ ...draft, enabled: draft.codecId !== 'plain' });
      const applied = await applyConfig(groupId, config);
      status.textContent = `${label('applied')}${draft.codecId === 'plain' ? '' : ` · ${label('firmwareUnknown')}`}`;
      close();
      return applied;
    } catch (error) { showError(error); } finally { setBusy(false); }
  });
  async function offline(exportFile) {
    jobId = `file-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    preview.value = ''; status.textContent = label('running'); setBusy(true);
    try {
      const result = await ipcRenderer.invoke('log-codec-offline', { jobId, config: draft, encoding: getDisplay(groupId).receiveEncoding, export: exportFile });
      status.textContent = result.cancelled ? label('cancelled') : `${label(result.degraded ? 'fallback' : 'completed')} · ${result.bytesRead} bytes${result.truncated ? ` · ${label('previewLimit')}` : ''}${result.outputPath ? ` · ${result.outputPath}` : ''}`;
    } catch (error) { showError(error); } finally { jobId = null; setBusy(false); }
  }
  byId('log-codec-open-file').addEventListener('click', () => offline(false));
  byId('log-codec-export').addEventListener('click', () => offline(true));
  byId('log-codec-cancel').addEventListener('click', () => { if (jobId) ipcRenderer.send('log-codec-offline-cancel', jobId); });
  byId('log-codec-close').addEventListener('click', close);
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
    if (event.key !== 'Tab') return;
    const nodes = Array.from(dialog.querySelectorAll('button, select, input, textarea')).filter(node => !node.disabled && node.getClientRects().length);
    const index = nodes.indexOf(document.activeElement);
    if (nodes.length && ((event.shiftKey && index <= 0) || (!event.shiftKey && index === nodes.length - 1))) {
      event.preventDefault(); nodes[event.shiftKey ? nodes.length - 1 : 0].focus();
    }
  });
  ipcRenderer.on('log-codec-offline-progress', (_event, progress) => {
    if (progress.jobId !== jobId) return;
    if (progress.text) preview.value += progress.text;
    if (progress.totalBytes !== undefined) status.textContent = `${label('running')} · ${progress.bytesRead} / ${progress.totalBytes} bytes`;
    if (progress.diagnostic) status.textContent = `${progress.diagnostic.code}: ${progress.diagnostic.message}`;
  });
  ipcRenderer.on('serial-decoder-state', (_event, state) => {
    states.set(state.groupId, state);
    if (state.groupId === visibleGroupId) refresh(visibleGroupId);
    if (state.groupId === groupId && !busy) status.textContent = `${state.state} · ${state.error || state.warning || (state.codecId === 'plain' ? label('plain') : label('firmwareUnknown'))}`;
  });
  return { open, refresh, applyConfig };
}

module.exports = { createLogCodecPanel };
