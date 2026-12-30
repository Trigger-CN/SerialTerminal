'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const http = require('node:http');
const { EventEmitter } = require('node:events');
const { generateKeyPairSync, createHash } = require('node:crypto');
const { Server, utils } = require('ssh2');
const { createSshTunnel, connectionOptions } = require('../src/remote/ssh-tunnel');
const { createApiServer } = require('../src/remote/api-server');
const { createRemoteService } = require('../src/remote/electron-service');
const { SerialHistory } = require('../src/serial/serial-history');
const { ApiClient } = require('../src/remote/api-client');
const { setup } = require('../src/remote/setup-client');
const TEMP = os.tmpdir();
const token = 'a'.repeat(64), apiInfo = { endpoint: 'http://127.0.0.1:17321/api/v1', serviceId: 'synthetic-service', serverInstanceId: 'synthetic-instance' };
function temporary(t) { fs.mkdirSync(TEMP, { recursive: true }); const dir = fs.mkdtempSync(path.join(TEMP, 'ssh-test-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; }
class FakeClient extends EventEmitter {
  constructor({ key = 'synthetic-host-key', forwardError, hold } = {}) { super(); this.key = Buffer.from(key); this.forwardError = forwardError; this.hold = hold; }
  connect(options) { this.options = options; queueMicrotask(() => options.hostVerifier(this.key, approved => { this.approved = approved; if (approved && !this.closed && !this.hold) this.emit('ready'); })); }
  forwardIn(host, port, done) { this.forward = [host, port]; done(this.forwardError, 45000); }
  destroy() { if (this.closed) return; this.closed = true; this.emit('close'); }
}
function fake(t, extra = {}) {
  const dir = temporary(t), client = new FakeClient(extra); let approvals = 0, allowed = 0, revoked = 0;
  const tunnel = createSshTunnel({ hostFile: path.join(dir, 'hosts.json'), createClient: () => client, connectLocal: extra.connectLocal,
    confirmHost: async () => { approvals++; return extra.approve !== false; }, allowPort: port => { assert.equal(port, 45000); allowed++; return () => { revoked++; }; } });
  t.after(() => tunnel.stop());
  return { tunnel, client, dir, approvals: () => approvals, counts: () => [allowed, revoked] };
}
const input = { host: 'ssh.example', username: 'alice', password: 'synthetic-password' };

test('SSH dynamically allocates loopback forwarding, pins first host and exposes a token-free setup command', async t => {
  const f = fake(t), state = await f.tunnel.start(input, apiInfo);
  assert.deepEqual(f.client.forward, ['127.0.0.1', 0]); assert.equal(state.remotePort, 45000); assert.equal(state.state, 'connected');
  assert.equal(f.approvals(), 1); assert.match(state.command, /--target 'st-synthetic-service'/); assert.match(state.command, /45000\/api\/v1/);
  assert.match(state.command, /--service-id 'synthetic-service' && \.\/st --target/); assert(!JSON.stringify(state).includes(input.password));
  const stored = fs.readFileSync(path.join(f.dir, 'hosts.json'), 'utf8'); assert(!stored.includes(input.password)); assert.match(stored, /SHA256:/);
  await assert.rejects(f.tunnel.start(input, apiInfo), { code: 'BUSY' });
  await f.tunnel.stop(); assert.deepEqual(f.counts(), [1, 1]); assert.deepEqual(f.tunnel.snapshot(), { state: 'idle' });
});

test('SSH host rejection, key changes and forward failures never leave a usable command', async t => {
  const rejected = fake(t, { approve: false }); await assert.rejects(rejected.tunnel.start(input, apiInfo), { code: 'SSH_HOST_KEY_REJECTED' });
  assert(!fs.existsSync(path.join(rejected.dir, 'hosts.json'))); assert.equal(rejected.tunnel.snapshot().command, undefined);
  const changed = fake(t); fs.writeFileSync(path.join(changed.dir, 'hosts.json'), JSON.stringify({ version: 1, hosts: { '[ssh.example]:22': 'SHA256:' + 'A'.repeat(43) } }));
  await assert.rejects(changed.tunnel.start(input, apiInfo), { code: 'SSH_HOST_KEY_CHANGED' }); assert.equal(changed.approvals(), 0); assert.equal(changed.client.forward, undefined);
  const refused = fake(t, { forwardError: new Error('synthetic sensitive server message') }); await assert.rejects(refused.tunnel.start(input, apiInfo), { code: 'SSH_FORWARD_FAILED' });
  assert(!JSON.stringify(refused.tunnel.snapshot()).includes('sensitive')); assert.deepEqual(refused.counts(), [0, 0]);
});

test('SSH trusts only matching pins and late confirmation after cancellation cannot reconnect', async t => {
  const dir = temporary(t), client = new FakeClient(), hostFile = path.join(dir, 'hosts.json');
  const fingerprint = 'SHA256:' + createHash('sha256').update(client.key).digest('base64').replace(/=+$/, '');
  fs.writeFileSync(hostFile, JSON.stringify({ version: 1, hosts: { '[ssh.example]:22': fingerprint } }));
  const pinned = createSshTunnel({ hostFile, createClient: () => client, confirmHost: () => { throw new Error('Must not prompt'); } });
  await pinned.start(input, apiInfo); await pinned.stop();
  let confirm; const pendingClient = new FakeClient(), tunnel = createSshTunnel({ hostFile: path.join(dir, 'other.json'), createClient: () => pendingClient, confirmHost: () => new Promise(resolve => { confirm = resolve; }) });
  const pending = assert.rejects(tunnel.start(input, apiInfo), { code: 'CANCELLED' });
  await new Promise(resolve => setImmediate(resolve)); await tunnel.stop(); confirm(true); await pending; await new Promise(resolve => setImmediate(resolve));
  assert.equal(pendingClient.forward, undefined); assert(!fs.existsSync(path.join(dir, 'other.json'))); assert.equal(tunnel.snapshot().state, 'idle');
});

test('SSH rejects unrequested channels and connection loss revokes the exact dynamic Host allowance', async t => {
  const f = fake(t); await f.tunnel.start(input, apiInfo); let rejected = 0;
  for (const details of [{ destIP: '0.0.0.0', destPort: 45000, srcIP: '127.0.0.1' }, { destIP: '127.0.0.1', destPort: 45001, srcIP: '127.0.0.1' }, { destIP: '127.0.0.1', destPort: 45000, srcIP: '192.0.2.1' }]) f.client.emit('tcp connection', details, () => assert.fail('accepted'), () => { rejected++; });
  assert.equal(rejected, 3); f.client.destroy(); assert.deepEqual(f.counts(), [1, 1]);
  assert.equal(f.tunnel.snapshot().state, 'error'); assert.equal(f.tunnel.snapshot().command, undefined);
});

test('SSH input validation is not a shell command and private-key secrets are not status fields', t => {
  for (const bad of [{ host: '-oProxyCommand=x' }, { host: 'host;cmd' }, { username: 'a\ncmd' }, { port: 0 }, { target: 'x;cmd' }, { password: '' }]) assert.throws(() => connectionOptions({ ...input, ...bad }), { code: 'INVALID_ARGUMENT' });
  const dir = temporary(t), keyFile = path.join(dir, 'id-test'); fs.writeFileSync(keyFile, 'synthetic-key');
  const options = connectionOptions({ host: '::1', username: 'alice', auth: 'key', keyFile, passphrase: 'synthetic-phrase' });
  assert.equal(options.privateKey.toString(), 'synthetic-key'); assert.equal(options.passphrase, 'synthetic-phrase'); assert.equal(options.password, undefined);
});

test('dynamic API Host authorization is exact, revocable and preserves existing manual forwarding', async t => {
  const api = createApiServer({ history: new SerialHistory(), serviceId: 'test', token, groups: ['g'], port: 0, allowedHosts: ['127.0.0.1:17322'] });
  const info = await api.start(); t.after(() => api.stop());
  const request = host => new Promise((resolve, reject) => { const req = http.get(info.endpoint + '/capabilities', { headers: { Host: host, Authorization: `Bearer ${token}` } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); }); req.on('error', reject); });
  assert.equal(await request('127.0.0.1:45678'), 403); const revoke = api.allowForwardedPort(45678);
  assert.equal(await request('127.0.0.1:45678'), 200); assert.equal(await request('localhost:45678'), 200); assert.equal(await request('evil:45678'), 403);
  revoke(); assert.equal(await request('127.0.0.1:45678'), 403); assert.equal(await request('127.0.0.1:17322'), 200);
  assert.throws(() => api.allowForwardedPort(0), { code: 'INVALID_ARGUMENT' });
});

test('Electron SSH IPC remains local, requires API and stopping API or app always stops its tunnel', async t => {
  const directory = temporary(t), handlers = {}, sender = { mainFrame: {} }, event = { sender, senderFrame: sender.mainFrame }; let stopped = 0, started;
  const remote = createRemoteService({ ipcMain: { handle: (name, fn) => { handlers[name] = fn; } }, userData: directory,
    safeStorage: { isEncryptionAvailable: () => true, encryptString: text => Buffer.from(text), decryptString: bytes => bytes.toString() }, getWindow: () => ({ webContents: sender }), getGroups: () => [{ id: 'g' }],
    createTunnel: () => ({ snapshot: () => ({ state: started ? 'connected' : 'idle' }), start: async (_options, info) => { started = info; }, stop: async () => { stopped++; started = null; } }) });
  t.after(() => remote.stop());
  await assert.rejects(handlers['remote-ssh-start']({ sender: {} }, input), { code: 'FORBIDDEN' });
  await assert.rejects(handlers['remote-ssh-start'](event, input), { code: 'INVALID_ARGUMENT' });
  const probe = net.createServer(); await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve)); const port = probe.address().port; await new Promise(resolve => probe.close(resolve));
  await handlers['remote-api-start'](event, { groups: ['g'], port }); await handlers['remote-ssh-start'](event, input);
  assert(started.serviceId); assert.equal(handlers['remote-api-status'](event).ssh.state, 'connected');
  await handlers['remote-api-stop'](event); assert.equal(stopped, 1); assert.equal(started, null);
});

test('SSH rekey checks the fingerprint approved for this connection without another trust prompt', async t => {
  const f = fake(t); await f.tunnel.start(input, apiInfo);
  let approved; f.client.options.hostVerifier(f.client.key, value => { approved = value; });
  assert.equal(approved, true); assert.equal(f.approvals(), 1); assert.equal(f.tunnel.snapshot().state, 'connected');
  f.client.options.hostVerifier(Buffer.from('different-synthetic-key'), value => { approved = value; });
  assert.equal(approved, false); assert.equal(f.tunnel.snapshot().errorCode, 'SSH_HOST_KEY_CHANGED');
  assert.equal(f.tunnel.snapshot().command, undefined); assert.deepEqual(f.counts(), [1, 1]);
});

test('SSH refuses malformed and oversized host stores before connecting', async t => {
  for (const content of ['not-json', JSON.stringify({ version: 1, hosts: [] }), JSON.stringify({ version: 1, hosts: { bad: 'invalid' } }), ' '.repeat(1024 * 1024 + 1)]) {
    const f = fake(t); fs.writeFileSync(path.join(f.dir, 'hosts.json'), content);
    await assert.rejects(f.tunnel.start(input, apiInfo), { code: 'SSH_HOST_STORE_INVALID' });
    assert.equal(f.client.options, undefined); assert.equal(f.approvals(), 0);
  }
});

test('SSH stop serializes concurrent stops and blocks restart until shutdown finishes', async t => {
  const f = fake(t); await f.tunnel.start(input, apiInfo);
  const first = f.tunnel.stop(), second = f.tunnel.stop();
  await assert.rejects(f.tunnel.start(input, apiInfo), { code: 'BUSY' });
  await Promise.all([first, second]); assert.equal(f.tunnel.snapshot().state, 'idle'); assert.deepEqual(f.counts(), [1, 1]);
});

test('SSH channel limits and local stream failures close only the affected connections', async t => {
  const sockets = []; let failLocal = true, rejected = 0;
  const f = fake(t, { connectLocal: options => {
    assert.deepEqual(options, { host: '127.0.0.1', port: 17321 });
    if (failLocal) throw new Error('synthetic connect failure');
    const socket = new EventEmitter(); socket.setTimeout = (_ms, close) => { socket.timeout = close; };
    socket.destroy = () => { if (!socket.closed) { socket.closed = true; socket.emit('close'); } };
    sockets.push(socket); return socket;
  } });
  await f.tunnel.start(input, apiInfo);
  const details = { destIP: '127.0.0.1', destPort: 45000, srcIP: '127.0.0.1' };
  const reject = () => { rejected++; };
  f.client.emit('tcp connection', details, () => assert.fail('accepted'), reject); assert.equal(rejected, 1);
  failLocal = false;
  f.client.emit('tcp connection', details, () => { throw new Error('synthetic accept failure'); }, reject);
  assert.doesNotThrow(() => sockets[0].emit('connect')); assert.equal(sockets[0].closed, true);
  for (let i = 0; i < 17; i++) f.client.emit('tcp connection', details, () => assert.fail('accepted'), reject);
  assert.equal(sockets.length, 17); assert.equal(rejected, 2);
  sockets[1].emit('error', new Error('synthetic local failure'));
  f.client.emit('tcp connection', details, () => assert.fail('accepted'), reject); assert.equal(sockets.length, 18);
  await f.tunnel.stop(); assert(sockets.every(socket => socket.closed)); assert.equal(f.tunnel.snapshot().command, undefined);
});

test('Electron application shutdown rejects concurrent SSH and API starts', async t => {
  const directory = temporary(t), handlers = {}, sender = { mainFrame: {} }, event = { sender, senderFrame: sender.mainFrame };
  let release; const remote = createRemoteService({ ipcMain: { handle: (name, fn) => { handlers[name] = fn; } }, userData: directory,
    safeStorage: { isEncryptionAvailable: () => true, encryptString: text => Buffer.from(text), decryptString: bytes => bytes.toString() },
    getWindow: () => ({ webContents: sender }), getGroups: () => [{ id: 'g' }],
    createTunnel: () => ({ snapshot: () => ({ state: 'idle' }), stop: () => new Promise(resolve => { release = resolve; }) }) });
  const probe = net.createServer(); await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port; await new Promise(resolve => probe.close(resolve));
  await handlers['remote-api-start'](event, { groups: ['g'], port });
  const stopping = remote.stop(); assert.equal(handlers['remote-api-status'](event).enabled, false);
  await assert.rejects(handlers['remote-ssh-start'](event, input), { code: 'BUSY' });
  await assert.rejects(handlers['remote-api-start'](event, { groups: ['g'], port }), { code: 'BUSY' });
  release(); await stopping;
  await assert.rejects(handlers['remote-ssh-start'](event, input), { code: 'INVALID_ARGUMENT' });
});

test('real local SSH protocol forwards authenticated API and the generated setup flow is usable', { timeout: 20000 }, async t => {
  const dir = temporary(t), privateKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' });
  const keyFile = path.join(dir, 'id-client'), clientKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' });
  fs.writeFileSync(keyFile, clientKey); const parsedKey = utils.parseKey(clientKey);
  const connections = new Set(), listeners = new Set(), methods = new Set(); let requestInfo;
  const ssh = new Server({ hostKeys: [privateKey] }, client => {
    connections.add(client); client.on('error', () => {}); client.on('close', () => connections.delete(client));
    client.on('authentication', context => {
      let allowed = context.username === 'alice';
      if (context.method === 'password') allowed &&= context.password === input.password;
      else if (context.method === 'publickey') allowed &&= context.key.data.equals(parsedKey.getPublicSSH()) && (!context.signature || parsedKey.verify(context.blob, context.signature, context.hashAlgo) === true);
      else allowed = false;
      if (allowed) { methods.add(context.method); context.accept(); } else context.reject();
    });
    client.on('ready', () => client.on('request', (accept, reject, name, info) => {
      if (name !== 'tcpip-forward') { reject?.(); return; }
      requestInfo = info;
      const listener = net.createServer(socket => {
        client.forwardOut('127.0.0.1', listener.address().port, '127.0.0.1', socket.remotePort, (error, channel) => {
          if (error) { socket.destroy(); return; }
          channel.on('error', () => socket.destroy()); socket.on('error', () => channel.destroy()); channel.pipe(socket); socket.pipe(channel);
        });
      });
      listeners.add(listener); listener.listen(0, '127.0.0.1', () => accept(listener.address().port));
      client.on('close', () => { listener.close(); listeners.delete(listener); });
    }));
  });
  await new Promise(resolve => ssh.listen(0, '127.0.0.1', resolve));
  t.after(async () => { for (const client of connections) client.end(); for (const listener of listeners) listener.close(); await new Promise(resolve => ssh.close(resolve)); });
  const api = createApiServer({ history: new SerialHistory(), serviceId: 'integration-service', token, groups: ['g'], port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const tunnel = createSshTunnel({ hostFile: path.join(dir, 'hosts.json'), confirmHost: async () => true, allowPort: port => api.allowForwardedPort(port) });
  t.after(() => tunnel.stop());
  const connected = await tunnel.start({ ...input, host: '127.0.0.1', port: ssh.address().port }, info);
  assert.equal(requestInfo.bindAddr, '127.0.0.1'); assert.equal(requestInfo.bindPort, 0); assert(connected.remotePort > 0);
  const config = path.join(dir, 'targets.json');
  const result = await setup({ config, target: connected.target, endpoint: connected.endpoint, 'service-id': info.serviceId, 'settoken': token }, { output: { write() {} } });
  assert.equal(result.verified, true);
  const client = new ApiClient({ endpoint: connected.endpoint, expectedServiceId: info.serviceId, token });
  assert.equal((await client.request('capabilities')).meta.serverInstanceId, info.serverInstanceId);
  const otherApi = createApiServer({ history: new SerialHistory(), serviceId: 'other-service', token: 'b'.repeat(64), groups: ['g'], port: 0 });
  const otherInfo = await otherApi.start(); t.after(() => otherApi.stop());
  const other = createSshTunnel({ hostFile: path.join(dir, 'hosts.json'), confirmHost: () => assert.fail('known host'), allowPort: port => otherApi.allowForwardedPort(port) });
  t.after(() => other.stop());
  const second = await other.start({ host: '127.0.0.1', port: ssh.address().port, username: 'alice', auth: 'key', keyFile }, otherInfo);
  assert.notEqual(second.remotePort, connected.remotePort); assert(methods.has('password')); assert(methods.has('publickey'));
  const otherClient = new ApiClient({ endpoint: second.endpoint, expectedServiceId: otherInfo.serviceId, token: 'b'.repeat(64) });
  assert.equal((await otherClient.request('capabilities')).meta.serverInstanceId, otherInfo.serverInstanceId);
  const wrong = new ApiClient({ endpoint: second.endpoint, expectedServiceId: info.serviceId, token: 'b'.repeat(64) });
  await assert.rejects(wrong.request('capabilities'), { code: 'SERVICE_ID_MISMATCH' });
  await other.stop();
  await tunnel.stop(); assert.equal(tunnel.snapshot().command, undefined);
});
