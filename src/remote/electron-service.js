'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const { SerialHistory } = require('../serial/serial-history');
const { createApiServer } = require('./api-server');
const { apiError, integer } = require('./api-contract');
const { createSshTunnel } = require('./ssh-tunnel');

function createRemoteService({ ipcMain, safeStorage, userData, getWindow, getGroups, getControl = () => null, getSessions = () => [], getSerialService = () => null, listPorts, projectionHistory, confirmSshHost, chooseSshKey, createTunnel = createSshTunnel }) {
  const history = new SerialHistory();
  const identityPath = path.join(userData, 'remote-api-identity.json');
  let identity, api, status = { enabled: false }, changing = false, generation = 0, stopping = 0;
  const tunnel = createTunnel({ hostFile: path.join(userData, 'remote-ssh-hosts.json'), confirmHost: confirmSshHost,
    allowPort: port => { if (!api) throw apiError('SERVICE_STOPPING', 'API is disabled'); return api.allowForwardedPort(port); } });
  let tunnelStarting = false, tunnelStopping = false;
  function assertLocal(event) {
    if (event.sender !== getWindow()?.webContents || event.senderFrame !== event.sender.mainFrame) throw apiError('FORBIDDEN', 'Main window access required', 403);
  }
  function storageReady() {
    if (!safeStorage.isEncryptionAvailable() || safeStorage.getSelectedStorageBackend?.() === 'basic_text') throw apiError('SECURE_STORAGE_UNAVAILABLE', 'OS credential encryption is unavailable; API remains disabled');
  }
  function loadIdentity() {
    storageReady();
    if (identity) return identity;
    if (fs.existsSync(identityPath)) {
      const stored = JSON.parse(fs.readFileSync(identityPath, 'utf8'));
      const token = safeStorage.decryptString(Buffer.from(stored.encryptedToken, 'base64'));
      if (typeof stored.serviceId !== 'string' || !/^[\w-]{1,80}$/.test(stored.serviceId) || !/^[a-f0-9]{64}$/.test(token)) throw apiError('INVALID_IDENTITY', 'Repair the API identity file locally before enabling');
      identity = { serviceId: stored.serviceId, token };
    } else {
      const token = randomBytes(32).toString('hex');
      const serviceId = randomUUID();
      fs.writeFileSync(identityPath, JSON.stringify({ serviceId, encryptedToken: safeStorage.encryptString(token).toString('base64') }), { flag: 'wx', mode: 0o600 });
      identity = { serviceId, token };
    }
    return identity;
  }
  ipcMain.handle('remote-api-status', event => {
    assertLocal(event);
    history.prune();
    const projections = projectionHistory ? [...history.sessions.values()].flatMap(session =>
      projectionHistory.list(session.id).map(projection => ({ ...projection, groupId: session.groupId }))) : [];
    return { ...status, ssh: tunnel.snapshot(), projections, groups: getGroups().map(g => ({ id: g.id, name: g.name || g.title || g.id, portPath: g.portPath })),
      sessions: getSessions().filter(s => (s.port?.isOpen && !s.cleanupComplete) || s.remoteManagement).map(s => ({
        groupId: s.groupId, sessionId: s.remoteSessionId, portPath: s.portPath, managing: !!s.remoteManagement, control: getControl()?.snapshot(s.groupId) })) };
  });
  ipcMain.handle('remote-ssh-key-file', async event => { assertLocal(event); return chooseSshKey ? chooseSshKey() : null; });
  ipcMain.handle('remote-ssh-start', async (event, options) => {
    assertLocal(event);
    if (changing || stopping || tunnelStarting || tunnelStopping) throw apiError('BUSY', 'SSH connection is changing');
    if (!api || !status.enabled) throw apiError('INVALID_ARGUMENT', 'Enable the API first');
    tunnelStarting = true;
    try { return await tunnel.start(options, status); } finally { tunnelStarting = false; }
  });
  ipcMain.handle('remote-ssh-stop', async event => {
    assertLocal(event);
    if (tunnelStopping) throw apiError('BUSY', 'SSH connection is stopping');
    tunnelStopping = true;
    try { await tunnel.stop(); } finally { tunnelStopping = false; }
  });
  ipcMain.handle('remote-api-token', event => { assertLocal(event); return loadIdentity(); });
  ipcMain.handle('remote-api-rotate-token', event => {
    assertLocal(event);
    if (api || changing) throw apiError('BUSY', 'Disable the API before replacing credentials', 409);
    const current = loadIdentity();
    const token = randomBytes(32).toString('hex');
    fs.writeFileSync(identityPath, JSON.stringify({ serviceId: current.serviceId, encryptedToken: safeStorage.encryptString(token).toString('base64') }), { mode: 0o600 });
    identity = { serviceId: current.serviceId, token };
    return { serviceId: identity.serviceId };
  });
  ipcMain.handle('remote-api-start', async (event, options = {}) => {
    assertLocal(event);
    if (changing || stopping || api) throw apiError('BUSY', 'Disable the existing API before reconfiguring', 409);
    changing = true;
    const startedGeneration = generation;
    try {
      const known = new Set(getGroups().map(g => g.id));
      if (!Array.isArray(options.groups) || !options.groups.length || options.groups.some(g => !known.has(g))) throw apiError('INVALID_ARGUMENT', 'Select existing serial groups');
      const port = integer(options.port, 17321, 1024, 65535, 'port');
      const forwardedPort = integer(options.forwardedPort, 17322, 1024, 65535, 'forwardedPort');
      const { serviceId, token } = loadIdentity();
      if (options.controlGroups !== undefined && (!Array.isArray(options.controlGroups) || options.controlGroups.some(g => !options.groups.includes(g)))) throw apiError('INVALID_ARGUMENT', 'Control groups must be readable groups');
      if (options.writeGroups !== undefined && (!Array.isArray(options.writeGroups) || options.writeGroups.some(g => !(options.controlGroups || []).includes(g)))) throw apiError('INVALID_ARGUMENT', 'Write groups must have control authorization');
      if (options.manageGroups !== undefined && (!Array.isArray(options.manageGroups) || options.manageGroups.some(g => !(options.controlGroups || []).includes(g)))) throw apiError('INVALID_ARGUMENT', 'Management groups must have control authorization');
      const next = createApiServer({ history, serviceId, token, groups: [...new Set(options.groups)], port,
        control: getControl(), controlGroups: options.controlGroups || [], writeGroups: options.writeGroups || [],
        serialService: getSerialService(), listPorts, manageGroups: options.manageGroups || [], managementConfig: getGroups(),
        projectionHistory, logPublications: options.logPublications === undefined ? [] : options.logPublications,
        allowedHosts: [`127.0.0.1:${forwardedPort}`, `localhost:${forwardedPort}`] });
      const started = await next.start();
      if (startedGeneration !== generation) { await next.stop(); throw apiError('SERVICE_STOPPING', 'API startup was cancelled', 503); }
      api = next;
      status = { enabled: true, ...started, authorizedGroups: [...options.groups], controlGroups: [...(options.controlGroups || [])], writeGroups: [...(options.writeGroups || [])],
        manageGroups: [...(options.manageGroups || [])],
        logPublications: (options.logPublications || []).map(item => ({ ...item })), forwardedPort };
      return status;
    } finally { changing = false; }
  });
  async function stop() {
    generation++; stopping++;
    const current = api; api = null;
    status = { enabled: false };
    try {
      try { await tunnel.stop(); } finally { if (current) await current.stop(); }
    } finally { stopping--; }
  }
  ipcMain.handle('remote-api-stop', async event => {
    assertLocal(event);
    if (changing) throw apiError('BUSY', 'API settings are changing', 409);
    changing = true;
    try { await stop(); return status; } finally { changing = false; }
  });
  return { history, stop };
}
module.exports = { createRemoteService };
