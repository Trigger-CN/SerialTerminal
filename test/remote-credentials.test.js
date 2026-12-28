'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readToken, readCredential, saveCredential } = require('../src/remote/credentials');
const { loadConfig, targetClient } = require('../src/remote/target-config');
const { run, exitCode } = require('../cli/st');
const { SerialHistory } = require('../src/serial/serial-history');
const { createApiServer } = require('../src/remote/api-server');

const TEMP = path.join(__dirname, '../.me/tmp/agent-25e632dbca08');
const SCRIPT = path.join(__dirname, '../cli/st.js');
const TOKEN = 'synthetic-test-token'.repeat(3);
function directory(t) {
  fs.mkdirSync(TEMP, { recursive: true });
  const dir = fs.mkdtempSync(path.join(TEMP, 'credentials-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function configAt(dir, entry = { tokenFile: 'lab.credential.json' }, endpoint = 'http://127.0.0.1:17322/api/v1') {
  const file = path.join(dir, 'targets.json');
  fs.writeFileSync(file, JSON.stringify({ defaultTarget: 'lab', targets: { lab: { endpoint, expectedServiceId: 'credential-test', ...entry } } }));
  return file;
}
async function childResult(args, input = '') {
  const child = spawn(process.execPath, [SCRIPT, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  child.stdout.on('data', data => { stdout += data; }); child.stderr.on('data', data => { stderr += data; });
  const closed = once(child, 'close'); child.stdin.end(input);
  const [code] = await closed;
  return { code, stdout, stderr };
}

test('credential file round trip is target/service bound, private and never overwritten', t => {
  const dir = directory(t), file = path.join(dir, 'lab.credential.json');
  saveCredential(file, 'lab', 'credential-test', TOKEN);
  assert.equal(readCredential(file, 'lab', 'credential-test'), TOKEN);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  for (const [target, service] of [['other', 'credential-test'], ['lab', 'other']]) {
    assert.throws(() => readCredential(file, target, service), { code: 'CREDENTIAL_TARGET_MISMATCH' });
  }
  assert.throws(() => saveCredential(file, 'lab', 'credential-test', 'new-token'), { code: 'CREDENTIAL_FILE_EXISTS' });
  assert.equal(readCredential(file, 'lab', 'credential-test'), TOKEN);
  const oversized = path.join(dir, 'oversized.credential.json');
  assert.throws(() => saveCredential(oversized, 'lab', 'x'.repeat(16384), TOKEN), { code: 'CREDENTIAL_FILE_ERROR' });
  assert.equal(fs.existsSync(oversized), false);
});

test('tokenFile resolves beside config, not cwd; env/file are exclusive and never fallback', t => {
  const dir = directory(t), config = loadConfig(configAt(dir));
  saveCredential(path.join(dir, 'lab.credential.json'), 'lab', 'credential-test', TOKEN);
  assert.equal(targetClient(config, 'lab', { LAB_TOKEN: 'wrong' }).token, TOKEN);
  const entry = { endpoint: 'http://127.0.0.1:17322/api/v1', expectedServiceId: 'credential-test' };
  for (const credential of [{}, { tokenEnv: 'LAB_TOKEN', tokenFile: 'file' }, { token: TOKEN }, { tokenFile: '' }, { tokenEnv: 'BAD NAME' }]) {
    assert.throws(() => targetClient({ targets: { lab: { ...entry, ...credential } } }, 'lab', { LAB_TOKEN: TOKEN }), { code: 'INVALID_TARGET' });
  }
  assert.equal(targetClient({ targets: { lab: { ...entry, tokenEnv: 'LAB_TOKEN' } } }, 'lab', { LAB_TOKEN: TOKEN }).token, TOKEN);
  assert.throws(() => targetClient(config, 'missing'), { code: 'TARGET_NOT_FOUND' });
  assert.throws(() => targetClient(config), { code: 'TARGET_REQUIRED' });
  fs.unlinkSync(path.join(dir, 'lab.credential.json'));
  assert.throws(() => targetClient(config, 'lab', { LAB_TOKEN: TOKEN }), { code: 'CREDENTIAL_FILE_ERROR' });
});

test('file errors and malformed content never disclose credential contents', t => {
  const dir = directory(t), file = path.join(dir, 'bad.credential.json');
  saveCredential(file, 'lab', 'credential-test', TOKEN);
  for (const body of [TOKEN, '{"token":"' + TOKEN, ...['\nInjected', '\n', '\r\n', '\u2028'].map(suffix => JSON.stringify({ version: 1, target: 'lab', serviceId: 'credential-test', token: TOKEN + suffix })), ' '.repeat(16385)]) {
    fs.writeFileSync(file, body);
    assert.throws(() => readCredential(file, 'lab', 'credential-test'), error => {
      assert(!error.message.includes(TOKEN)); assert(!JSON.stringify(error.details).includes(TOKEN)); return true;
    });
  }
  assert.throws(() => readCredential(dir, 'lab', 'credential-test'), { code: 'CREDENTIAL_FILE_ERROR' });
  assert.equal(exitCode({ code: 'CREDENTIAL_FILE_ERROR' }), 3);
});

test('credential file rejects permissive access and links', t => {
  const dir = directory(t), file = path.join(dir, 'lab.credential.json');
  saveCredential(file, 'lab', 'credential-test', TOKEN);
  if (process.platform === 'win32') {
    const { spawnSync } = require('node:child_process');
    const grant = spawnSync('icacls', [file, '/grant', '*S-1-1-0:(R)'], { encoding: 'utf8' });
    assert.equal(grant.status, 0, grant.stderr);
    assert.throws(() => readCredential(file, 'lab', 'credential-test'), { code: 'CREDENTIAL_PERMISSIONS' });
  } else {
    fs.chmodSync(file, 0o644);
    assert.throws(() => readCredential(file, 'lab', 'credential-test'), { code: 'CREDENTIAL_PERMISSIONS' });
    fs.chmodSync(file, 0o600);
    const link = path.join(dir, 'link'); fs.symlinkSync(file, link);
    assert.throws(() => readCredential(link, 'lab', 'credential-test'), { code: 'CREDENTIAL_FILE_ERROR' });
  }
  const hardlink = path.join(dir, 'hardlink.credential.json'); fs.linkSync(file, hardlink);
  assert.throws(() => readCredential(hardlink, 'lab', 'credential-test'), { code: 'CREDENTIAL_FILE_ERROR' });
});

test('piped token input is bounded, single line, cancellable and non-echoing', async () => {
  for (const suffix of ['', '\n', '\r\n']) {
    const input = new PassThrough(), pending = readToken({ input, fromStdin: true });
    input.end(TOKEN + suffix); assert.equal(await pending, TOKEN); assert.equal(input.listenerCount('data'), 0);
  }
  for (const text of ['', TOKEN + '\nother', TOKEN + '\rX', 'x'.repeat(4097), 'space token', '\x1b[2J']) {
    const input = new PassThrough(), pending = readToken({ input, fromStdin: true });
    input.end(text); await assert.rejects(pending, { code: 'INVALID_CREDENTIAL' });
  }
  const input = new PassThrough(), controller = new AbortController();
  const pending = readToken({ input, fromStdin: true, signal: controller.signal }); controller.abort();
  await assert.rejects(pending, { code: 'CANCELLED' }); assert.equal(input.listenerCount('data'), 0);
  await assert.rejects(readToken({ input: new PassThrough() }), { code: 'INVALID_ARGUMENT' });
});

test('hidden terminal input restores raw/pause state and does not print token', async () => {
  const input = new PassThrough(); input.isTTY = true; input.isRaw = false;
  const modes = []; input.setRawMode = mode => { input.isRaw = mode; modes.push(mode); };
  let output = ''; const prompt = { write: text => { output += text; } };
  const pending = readToken({ input, prompt }); input.write('mistak\x7f\x7f\x7f\x7f\x7f\x7f' + TOKEN + '\r');
  assert.equal(await pending, TOKEN); assert.deepEqual(modes, [true, false]); assert(!output.includes(TOKEN)); assert.equal(input.isPaused(), true);
  const cancelled = readToken({ input, prompt }); input.write('\x03');
  await assert.rejects(cancelled, { code: 'CANCELLED' }); assert.equal(input.isRaw, false);
});

test('credentials set saves without API access and returns no secrets; requires explicit file target', async t => {
  const dir = directory(t), config = configAt(dir), args = ['--config', config, '--target', 'lab', 'credentials', 'set', '--token-stdin', '--json'];
  const result = await childResult(args, TOKEN + '\n');
  assert.equal(result.code, 0, result.stderr); assert.deepEqual(JSON.parse(result.stdout).data, { target: 'lab', saved: true, encrypted: false });
  assert(!result.stdout.includes(TOKEN)); assert(!result.stderr.includes(TOKEN)); assert.match(result.stderr, /unencrypted/);
  assert.equal(readCredential(path.join(dir, 'lab.credential.json'), 'lab', 'credential-test'), TOKEN);
  const existing = await childResult(args, TOKEN + '\n'); assert.equal(existing.code, 3); assert.match(existing.stderr, /CREDENTIAL_FILE_EXISTS/);
  await assert.rejects(run(['--config', config, 'credentials', 'set', '--token-stdin']), { code: 'INVALID_ARGUMENT' });
  configAt(dir, { tokenEnv: 'LAB_TOKEN' });
  await assert.rejects(run(args), { code: 'INVALID_ARGUMENT' });
  await assert.rejects(run(['--config', config, '--target', 'lab', 'mcp', 'serve', '--stdio', '--token-stdin']), { code: 'INVALID_ARGUMENT' });
});

test('explicit offline credentials set --settoken remains compatible and never echoes it', async t => {
  const dir = directory(t), config = configAt(dir);
  const args = ['--config', config, '--target', 'lab', 'credentials', 'set', '--settoken', TOKEN, '--json'];
  const result = await childResult(args);
  assert.equal(result.code, 0, result.stderr); assert.equal(JSON.parse(result.stdout).data.saved, true);
  assert(!result.stdout.includes(TOKEN)); assert(!result.stderr.includes(TOKEN)); assert.match(result.stderr, /shell history/);
  const file = path.join(dir, 'lab.credential.json');
  assert.equal(readCredential(file, 'lab', 'credential-test'), TOKEN);
  const existing = await childResult(args);
  assert.equal(existing.code, 3); assert(!existing.stderr.includes(TOKEN));
  const otherConfig = configAt(dir, { tokenFile: 'other.credential.json' });
  const explicit = await childResult(['--config', otherConfig, '--target', 'lab', 'credentials', 'set', '--settoken', TOKEN]);
  assert.equal(explicit.code, 0, explicit.stderr);
  assert.equal(readCredential(path.join(dir, 'other.credential.json'), 'lab', 'credential-test'), TOKEN);
});

test('--settoken rejects conflicts and malformed arguments without disclosing token values', async t => {
  const dir = directory(t), config = configAt(dir), base = ['--config', config, '--target', 'lab', 'credentials', 'set'];
  for (const args of [
    [...base, '--settoken'], [...base, '--settoken', TOKEN, '--settoken', TOKEN],
    [...base, '--settoken=' + TOKEN], [...base, '--settoken', TOKEN, '--token-stdin'],
    [...base, '--settoken', TOKEN, '--help'], [...base, '--settoken', TOKEN, 'check'],
    [...base, '--settoken', TOKEN, 'mcp', 'serve', '--stdio'],
    [...base, '--settoken', TOKEN + '\n'], ['--config', config, 'credentials', 'set', '--settoken', TOKEN]
  ]) {
    const result = await childResult(args);
    assert.notEqual(result.code, 0); assert.equal(result.stdout, '');
    assert(!result.stderr.includes(TOKEN), result.stderr);
    assert.equal(fs.existsSync(path.join(dir, 'lab.credential.json')), false);
  }
  configAt(dir, { tokenEnv: 'LAB_TOKEN' });
  const envTarget = await childResult([...base, '--settoken', TOKEN]);
  assert.equal(envTarget.code, 2); assert(!envTarget.stderr.includes(TOKEN));
});

test('temporary stdin overrides only this CLI call, does not save, and file credentials work in MCP', { timeout: 20000 }, async t => {
  const dir = directory(t), history = new SerialHistory(); history.open({ groupId: 'a', portPath: 'COM8' });
  const api = createApiServer({ history, token: TOKEN, serviceId: 'credential-test', groups: ['a'], port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const config = configAt(dir, { tokenFile: 'lab.credential.json' }, info.endpoint);
  const checked = await childResult(['--config', config, '--target', 'lab', 'check', '--token-stdin', '--json'], TOKEN + '\n');
  assert.equal(checked.code, 0, checked.stderr); assert.equal(JSON.parse(checked.stdout).meta.target, 'lab');
  assert.equal(fs.existsSync(path.join(dir, 'lab.credential.json')), false);
  saveCredential(path.join(dir, 'lab.credential.json'), 'lab', 'credential-test', TOKEN);
  const child = spawn(process.execPath, [SCRIPT, '--config', config, '--target', 'lab', 'mcp', 'serve', '--stdio'], { stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  let stdout = '', stderr = '';
  child.stderr.on('data', data => { stderr += data; });
  child.stdout.on('data', data => {
    stdout += data;
    if (stdout.split('\n').filter(Boolean).length >= 2) child.stdin.end();
  });
  const closed = once(child, 'close');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'credential-test', version: '1' } } }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'serial_list_sessions', arguments: {} } }) + '\n');
  const [code] = await closed; assert.equal(code, 0, stderr); assert.equal(stderr, ''); assert(!stdout.includes(TOKEN));
  const messages = stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.equal(messages.find(message => message.id === 2).result.structuredContent.meta.target, 'lab');
});
