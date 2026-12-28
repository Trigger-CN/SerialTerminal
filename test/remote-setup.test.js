'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { setup } = require('../src/remote/setup-client');
const { readCredential } = require('../src/remote/credentials');
const { SerialHistory } = require('../src/serial/serial-history');
const { createApiServer } = require('../src/remote/api-server');
const TOKEN = 'setup-synthetic-token'.repeat(3);
const TEMP = path.join(__dirname, '../.me/tmp/agent-25e632dbca08');
function directory(t) {
  fs.mkdirSync(TEMP, { recursive: true });
  const dir = fs.mkdtempSync(path.join(TEMP, 'setup-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
async function apiAt(t) {
  const history = new SerialHistory(); history.open({ groupId: 'a', portPath: 'SYNTHETIC' });
  const api = createApiServer({ history, token: TOKEN, serviceId: 'setup-service', groups: ['a'], port: 0 });
  const info = await api.start(); t.after(() => api.stop()); return info;
}
function invoke(args, dir, input = '') {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '../cli/st.js'), ...args], { cwd: dir, env: { ...process.env, SERIALTERMINAL_CONFIG: '' } });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('setup timed out')); }, 20000);
    child.stdout.on('data', data => { stdout += data; }); child.stderr.on('data', data => { stderr += data; });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    child.stdin.end(input);
  });
}
const silent = { write() {} };

test('one settoken command creates config/private credential/default target and check needs no config flags', async t => {
  const dir = directory(t), info = await apiAt(t);
  const result = await invoke(['--settoken', TOKEN, '--endpoint', info.endpoint, '--service-id', 'setup-service', '--json'], dir);
  assert.equal(result.code, 0, result.stderr); assert(!result.stderr.includes(TOKEN)); assert(!result.stdout.includes(TOKEN));
  const data = JSON.parse(result.stdout).data; assert.equal(data.verified, true); assert.equal(data.target, 'lab');
  const config = JSON.parse(fs.readFileSync(path.join(dir, 'targets.json')));
  assert.equal(config.defaultTarget, 'lab'); assert.equal(config.targets.lab.expectedServiceId, 'setup-service');
  assert.equal(readCredential(path.join(dir, config.targets.lab.tokenFile), 'lab', 'setup-service'), TOKEN);
  const checked = await invoke(['check', '--json'], dir);
  assert.equal(checked.code, 0, checked.stderr); assert.equal(JSON.parse(checked.stdout).meta.target, 'lab');
});

test('setup repairs the shipped template and stale hand-created credential without touching either old credential or other targets', async t => {
  const dir = directory(t), info = await apiAt(t), file = path.join(dir, 'targets.json');
  const other = { endpoint: info.endpoint, expectedServiceId: 'other', tokenEnv: 'OTHER_TOKEN' };
  const initial = JSON.stringify({ custom: 'keep', targets: { lab: { endpoint: info.endpoint, expectedServiceId: 'REPLACE_WITH_SERVICE_ID_FROM_B', tokenEnv: 'OLD', tokenFile: 'lab.credential.json', token: 'synthetic-old-inline' }, other } });
  fs.writeFileSync(file, initial); fs.writeFileSync(path.join(dir, 'lab.credential.json'), '{}');
  const result = await invoke(['--target', 'lab', '--settoken', TOKEN, '--service-id', 'setup-service'], dir);
  assert.equal(result.code, 0, result.stderr);
  const config = JSON.parse(fs.readFileSync(file)), data = JSON.parse(result.stdout).data;
  assert.equal(config.custom, 'keep'); assert.deepEqual(config.targets.other, other); assert.equal(config.defaultTarget, undefined);
  assert(!Object.hasOwn(config.targets.lab, 'tokenEnv')); assert(!Object.hasOwn(config.targets.lab, 'token'));
  assert.equal(fs.readFileSync(path.join(dir, 'lab.credential.json'), 'utf8'), '{}');
  assert.equal(fs.readFileSync(data.backup, 'utf8'), initial);
  const first = config.targets.lab.tokenFile;
  const rotated = await invoke(['--target', 'lab', '--settoken', TOKEN], dir);
  assert.equal(rotated.code, 0, rotated.stderr);
  assert.notEqual(JSON.parse(fs.readFileSync(file)).targets.lab.tokenFile, first);
  assert.equal(readCredential(path.join(dir, first), 'lab', 'setup-service'), TOKEN);
});

test('interactive discovery explicitly confirms B identity; rejection and interruption leave no files', async t => {
  const info = await apiAt(t);
  for (const answer of ['n', 'yes']) {
    const dir = directory(t), file = path.join(dir, 'targets.json'); let prompts = 0;
    const operation = setup({ config: file, endpoint: info.endpoint, settoken: TOKEN }, { input: { isTTY: true }, output: silent, ask: async text => { prompts++; assert.match(text, /B panel/); return answer; } });
    if (answer === 'n') { await assert.rejects(operation, { code: 'CANCELLED' }); assert.deepEqual(fs.readdirSync(dir), []); }
    else { assert.equal((await operation).serviceId, 'setup-service'); assert(fs.existsSync(file)); }
    assert.equal(prompts, 1);
  }
  const dir = directory(t), controller = new AbortController();
  await assert.rejects(setup({ config: path.join(dir, 'targets.json'), endpoint: info.endpoint, settoken: TOKEN }, { input: { isTTY: true }, output: silent, signal: controller.signal, ask: async () => { controller.abort(); return 'yes'; } }), { code: 'CANCELLED' });
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('wrong token, identity mismatch, missing noninteractive trust and ambiguous targets do not change settings', async t => {
  const dir = directory(t), info = await apiAt(t), file = path.join(dir, 'targets.json');
  const first = await invoke(['--settoken', TOKEN, '--endpoint', info.endpoint], dir);
  assert.equal(first.code, 2); assert.match(first.stderr, /service-id/); assert.deepEqual(fs.readdirSync(dir), []);
  const initial = JSON.stringify({ targets: { lab: { endpoint: info.endpoint, expectedServiceId: 'pinned-other', tokenEnv: 'OLD' } } }); fs.writeFileSync(file, initial);
  for (const options of [
    { settoken: TOKEN }, { settoken: TOKEN, 'service-id': 'setup-service' }
  ]) await assert.rejects(setup({ config: file, ...options }, { output: silent }), { code: 'SERVICE_ID_MISMATCH' });
  assert.equal(fs.readFileSync(file, 'utf8'), initial); assert.deepEqual(fs.readdirSync(dir), ['targets.json']);
  await assert.rejects(setup({ config: path.join(dir, 'new.json'), endpoint: info.endpoint, 'service-id': 'setup-service', settoken: 'wrong-token' }, { output: silent }), { code: 'UNAUTHENTICATED' });
  fs.writeFileSync(file, JSON.stringify({ targets: { a: {}, b: {} } }));
  await assert.rejects(setup({ config: file, settoken: TOKEN }, { output: silent }), { code: 'TARGET_REQUIRED' });
});

test('setup stdin saves automatically and config races/malformed input preserve user work', async t => {
  const dir = directory(t), info = await apiAt(t), file = path.join(dir, 'targets.json');
  const saved = await invoke(['setup', '--endpoint', info.endpoint, '--service-id', 'setup-service', '--token-stdin'], dir, TOKEN + '\n');
  assert.equal(saved.code, 0, saved.stderr); assert(!saved.stdout.includes(TOKEN)); assert(!saved.stderr.includes(TOKEN));
  const original = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, '{bad JSON');
  await assert.rejects(setup({ config: file, settoken: TOKEN }, { output: silent }), { code: 'INVALID_CONFIG' });
  assert.equal(fs.readFileSync(file, 'utf8'), '{bad JSON');
  fs.writeFileSync(file, JSON.stringify({ targets: { lab: { endpoint: info.endpoint, expectedServiceId: 'REPLACE_WITH_SERVICE_ID_FROM_B' } } }));
  const changed = JSON.stringify({ userChanged: true, targets: {} });
  await assert.rejects(setup({ config: file, settoken: TOKEN }, { input: { isTTY: true }, output: silent, ask: async () => { fs.writeFileSync(file, changed); return 'y'; } }), { code: 'CONFIG_CHANGED' });
  assert.equal(fs.readFileSync(file, 'utf8'), changed);
  assert(original.includes('tokenFile'));
});

test('untrusted discovery errors never echo token and redirects do not forward credentials', async t => {
  const dir = directory(t); let hits = 0;
  const server = http.createServer((req, res) => { hits++; res.writeHead(401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: { code: TOKEN, message: TOKEN } })); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => new Promise(resolve => server.close(resolve)));
  const endpoint = `http://127.0.0.1:${server.address().port}/api/v1`;
  await assert.rejects(setup({ config: path.join(dir, 'targets.json'), endpoint, settoken: TOKEN }, { input: { isTTY: true }, output: silent }), error => { assert.equal(error.code, 'UNAUTHENTICATED'); assert(!JSON.stringify(error).includes(TOKEN)); return true; });
  assert.equal(hits, 1); assert.deepEqual(fs.readdirSync(dir), []);
  server.removeAllListeners('request'); server.on('request', (req, res) => { hits++; res.writeHead(302, { Location: endpoint + '/elsewhere' }); res.end(); });
  await assert.rejects(setup({ config: path.join(dir, 'targets.json'), endpoint, settoken: TOKEN }, { input: { isTTY: true }, output: silent }), { code: 'REDIRECT_REJECTED' });
  assert.equal(hits, 2);
  const pinned = path.join(dir, 'pinned.json');
  fs.writeFileSync(pinned, JSON.stringify({ targets: { lab: { endpoint, expectedServiceId: 'setup-service', tokenEnv: 'OLD' } } }));
  server.removeAllListeners('request'); server.on('request', (req, res) => {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, meta: { serviceId: 'setup-service', serverInstanceId: 'test' }, error: { code: 'UNAUTHENTICATED', message: TOKEN, details: { token: TOKEN } } }));
  });
  const denied = await invoke(['--config', pinned, '--settoken', TOKEN], dir);
  assert.equal(denied.code, 3); assert(!denied.stderr.includes(TOKEN));
  server.removeAllListeners('request'); server.on('request', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, meta: { serviceId: TOKEN, serverInstanceId: 'test' }, data: { serviceId: TOKEN } }));
  });
  await assert.rejects(setup({ config: path.join(dir, 'new.json'), endpoint, settoken: TOKEN }, { input: { isTTY: true }, output: { write: text => assert(!text.includes(TOKEN)) } }), { code: 'INVALID_RESPONSE' });
});

test('adding a second target does not silently set a default; linked configs and unsafe addresses are rejected', async t => {
  const dir = directory(t), info = await apiAt(t), file = path.join(dir, 'targets.json');
  fs.writeFileSync(file, JSON.stringify({ targets: { existing: { endpoint: info.endpoint, expectedServiceId: 'old-service', tokenEnv: 'OLD' } } }));
  await setup({ config: file, target: 'new', endpoint: info.endpoint, 'service-id': 'setup-service', settoken: TOKEN }, { output: silent });
  assert.equal(JSON.parse(fs.readFileSync(file)).defaultTarget, undefined);
  const link = path.join(dir, 'linked.json'); fs.linkSync(file, link);
  await assert.rejects(setup({ config: link, settoken: TOKEN }, { output: silent }), { code: 'INVALID_CONFIG' });
  for (const endpoint of ['http://192.0.2.1/api/v1', 'http://127.0.0.1/wrong', 'http://user:password@127.0.0.1/api/v1']) {
    await assert.rejects(setup({ config: path.join(dir, 'absent.json'), endpoint, 'service-id': 'setup-service', settoken: TOKEN }, { output: silent }), { code: 'INVALID_TARGET' });
  }
  assert.equal(fs.existsSync(path.join(dir, 'absent.json')), false);
});
