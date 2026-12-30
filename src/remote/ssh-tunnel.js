'use strict';

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { createHash, randomUUID } = require('node:crypto');
const { apiError } = require('./api-contract');

function connectionOptions(value) {
  if (!value || typeof value !== 'object') throw apiError('INVALID_ARGUMENT', 'SSH connection settings are required');
  const host = String(value.host || '').trim(), username = String(value.username || '').trim();
  if (!(net.isIP(host) || /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(host))) throw apiError('INVALID_ARGUMENT', 'Invalid SSH host');
  if (!/^[a-z0-9_.@\\-]{1,128}$/i.test(username)) throw apiError('INVALID_ARGUMENT', 'Invalid SSH username');
  const port = value.port === undefined ? 22 : Number(value.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw apiError('INVALID_ARGUMENT', 'Invalid SSH port');
  const auth = value.auth || 'password';
  if (!['password', 'key'].includes(auth)) throw apiError('INVALID_ARGUMENT', 'Choose password or private key authentication');
  const target = value.target || '';
  if (typeof target !== 'string' || (target && !/^[a-z0-9_-]{1,64}$/i.test(target))) throw apiError('INVALID_ARGUMENT', 'Invalid CLI target name');
  const result = { host, port, username, target };
  if (auth === 'password') {
    if (typeof value.password !== 'string' || !value.password || value.password.length > 4096) throw apiError('INVALID_ARGUMENT', 'SSH password is required');
    result.password = value.password;
  } else {
    if (typeof value.keyFile !== 'string' || !value.keyFile || value.keyFile.includes('\0')) throw apiError('INVALID_ARGUMENT', 'Select an SSH private key file');
    const stat = fs.lstatSync(value.keyFile);
    if (!stat.isFile() || stat.size > 1024 * 1024) throw apiError('INVALID_ARGUMENT', 'Private key must be a regular file, at most 1 MiB');
    result.privateKey = fs.readFileSync(value.keyFile);
    if (value.passphrase) {
      if (typeof value.passphrase !== 'string' || value.passphrase.length > 4096) throw apiError('INVALID_ARGUMENT', 'Invalid key passphrase');
      result.passphrase = value.passphrase;
    }
  }
  return result;
}

function readHosts(file) {
  try {
    if (!fs.existsSync(file)) return { version: 1, hosts: {} };
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error('Invalid store');
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (value?.version !== 1 || !value.hosts || typeof value.hosts !== 'object' || Array.isArray(value.hosts) ||
        Object.values(value.hosts).some(item => typeof item !== 'string' || !/^SHA256:[A-Za-z0-9+/]{43}$/.test(item))) throw new Error('Invalid store');
    return value;
  } catch { throw apiError('SSH_HOST_STORE_INVALID', 'SSH host store is invalid'); }
}

function setupCommand({ remotePort, serviceId, target }) {
  const quote = text => `'${String(text).replaceAll("'", "'\\''")}'`;
  return `./st setup --target ${quote(target)} --endpoint 'http://127.0.0.1:${remotePort}/api/v1' --service-id ${quote(serviceId)} && ./st --target ${quote(target)} check --json`;
}

function createSshTunnel({ hostFile, confirmHost = async () => false, createClient = () => new (require('ssh2').Client)(),
  connectLocal = options => net.createConnection(options), allowPort = () => () => {} }) {
  let current, stopPending, state = { state: 'idle' };
  const snapshot = () => ({ ...state });
  function revoke(record) {
    record.revoke?.(); record.revoke = null;
    for (const close of [...record.connections]) close();
  }
  function failure(record, code) {
    if (record !== current || record.stopping || record.failed) return;
    record.failed = true; revoke(record);
    state = { ...state, state: 'error', errorCode: code };
    delete state.remotePort; delete state.endpoint; delete state.command;
    record.reject(apiError(code, code));
    record.client.destroy();
  }
  async function start(input, api) {
    if (current || stopPending) throw apiError('BUSY', 'Disconnect the existing SSH connection first');
    const options = connectionOptions(input);
    const local = new URL(api.endpoint);
    if (local.hostname !== '127.0.0.1' || local.protocol !== 'http:' || !local.port || !api.serviceId || !api.serverInstanceId) throw apiError('INVALID_ARGUMENT', 'Enable the local API first');
    const hosts = readHosts(hostFile), hostKey = `[${options.host.toLowerCase()}]:${options.port}`;
    const target = options.target || `st-${api.serviceId}`;
    if (!/^[a-z0-9_-]{1,64}$/i.test(target)) throw apiError('INVALID_ARGUMENT', 'Supply a CLI target name');
    const client = createClient();
    let resolve, reject;
    const result = new Promise((yes, no) => { resolve = yes; reject = no; });
    const record = { client, resolve, reject, connections: new Set(), stopping: false };
    current = record;
    state = { state: 'connecting', host: options.host, sshPort: options.port, username: options.username,
      target, serviceId: api.serviceId, serverInstanceId: api.serverInstanceId };
    record.timer = setTimeout(() => failure(record, 'SSH_CONNECT_TIMEOUT'), 90000);
    client.on('error', error => failure(record, error.level === 'client-authentication' ? 'SSH_AUTH_FAILED' : 'SSH_CONNECTION_FAILED'));
    client.on('close', () => {
      clearTimeout(record.timer); revoke(record);
      if (current !== record) return;
      current = null;
      if (record.stopping) state = { state: 'idle' };
      else if (!record.failed) {
        state = { ...state, state: 'error', errorCode: 'SSH_DISCONNECTED' };
        delete state.remotePort; delete state.endpoint; delete state.command;
        record.reject(apiError('SSH_DISCONNECTED', 'SSH_DISCONNECTED'));
      }
    });
    client.on('tcp connection', (details, accept, rejectConnection) => {
      const reject = () => { try { rejectConnection(); } catch {} };
      if (current !== record || state.state !== 'connected' || details.destIP !== '127.0.0.1' || details.destPort !== state.remotePort ||
          !['127.0.0.1', '::1'].includes(details.srcIP) || record.connections.size >= 16) { reject(); return; }
      let channel, socket, closed = false, accepted = false;
      try { socket = connectLocal({ host: '127.0.0.1', port: Number(local.port) }); } catch { reject(); return; }
      const close = () => {
        if (closed) return;
        closed = true; record.connections.delete(close);
        if (!accepted) { accepted = true; reject(); }
        channel?.destroy(); socket.destroy();
      };
      record.connections.add(close);
      socket.setTimeout(65000, close);
      socket.on('error', close); socket.on('close', close);
      socket.once('connect', () => {
        if (closed || current !== record || record.stopping || record.failed) { close(); return; }
        accepted = true;
        try {
          channel = accept(); channel.on('error', close); channel.on('close', close);
          channel.pipe(socket); socket.pipe(channel);
        } catch { close(); }
      });
    });
    client.once('ready', () => {
      if (current !== record || record.stopping || record.failed) return;
      state = { ...state, state: 'forwarding' };
      client.forwardIn('127.0.0.1', 0, (error, port) => {
        if (current !== record || record.stopping || record.failed) return;
        if (error || !Number.isInteger(port) || port < 1 || port > 65535) { failure(record, 'SSH_FORWARD_FAILED'); return; }
        try { record.revoke = allowPort(port); }
        catch { failure(record, 'SSH_FORWARD_FAILED'); return; }
        clearTimeout(record.timer);
        state = { ...state, state: 'connected', remotePort: port, endpoint: `http://127.0.0.1:${port}/api/v1` };
        state.command = setupCommand(state);
        resolve(snapshot());
      });
    });
    try {
      client.connect({ ...options, keepaliveInterval: 15000, keepaliveCountMax: 3, readyTimeout: 80000,
        hostVerifier: (key, done) => {
          const fingerprint = 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '');
          if (current !== record || record.stopping || record.failed) { done(false); return; }
          state = { ...state, fingerprint };
          const expectedFingerprint = record.fingerprint || (Object.hasOwn(hosts.hosts, hostKey) ? hosts.hosts[hostKey] : undefined);
          if (expectedFingerprint) {
            const match = expectedFingerprint === fingerprint;
            if (!match) failure(record, 'SSH_HOST_KEY_CHANGED');
            else record.fingerprint = fingerprint;
            done(match); return;
          }
          state = { ...state, state: 'verifying' };
          Promise.resolve().then(() => confirmHost({ host: options.host, port: options.port, fingerprint })).then(approved => {
            if (current !== record || record.stopping || record.failed) { done(false); return; }
            if (!approved) { failure(record, 'SSH_HOST_KEY_REJECTED'); done(false); return; }
            const latest = readHosts(hostFile);
            if (Object.hasOwn(latest.hosts, hostKey) && latest.hosts[hostKey] !== fingerprint) throw new Error('Host changed');
            Object.defineProperty(latest.hosts, hostKey, { value: fingerprint, enumerable: true, writable: true, configurable: true });
            const pending = path.join(path.dirname(hostFile), `remote-ssh-hosts-${randomUUID()}.tmp`);
            fs.writeFileSync(pending, JSON.stringify(latest, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
            fs.renameSync(pending, hostFile);
            record.fingerprint = fingerprint;
            state = { ...state, state: 'connecting' }; done(true);
          }).catch(() => { failure(record, 'SSH_HOST_STORE_INVALID'); done(false); });
        }
      });
    } catch { failure(record, 'SSH_CONNECTION_FAILED'); }
    return result.finally(() => { clearTimeout(record.timer); });
  }
  async function stop() {
    if (stopPending) return stopPending;
    const record = current;
    if (!record) { state = { state: 'idle' }; return; }
    record.stopping = true; clearTimeout(record.timer); revoke(record);
    state = { state: 'disconnecting' };
    record.reject(apiError('CANCELLED', 'SSH connection cancelled'));
    stopPending = new Promise(resolve => {
      const timer = setTimeout(resolve, 1000);
      record.client.once('close', () => { clearTimeout(timer); resolve(); });
      record.client.destroy();
    });
    try { await stopPending; } finally {
      if (current === record) current = null;
      if (!current) state = { state: 'idle' };
      stopPending = null;
    }
  }
  return { start, stop, snapshot };
}

module.exports = { createSshTunnel, connectionOptions, setupCommand };
