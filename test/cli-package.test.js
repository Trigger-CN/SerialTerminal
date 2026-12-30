'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { build } = require('../scripts/package-cli');
const { SerialHistory } = require('../src/serial/serial-history');
const { ProjectionHistory } = require('../src/log-codecs/projection-history');
const { createApiServer } = require('../src/remote/api-server');
const { run } = require('../cli/st');

const ROOT = path.resolve(__dirname, '..');
const sha256 = data => createHash('sha256').update(data).digest('hex');

test('portable archive contains only allowlisted clients and works extracted away from source', async t => {
  const temporary = path.join(ROOT, '.me', 'tmp', 'agent-25e632dbca08');
  fs.mkdirSync(temporary, { recursive: true });
  const directory = fs.mkdtempSync(path.join(temporary, 'cli-package-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const result = build(path.join(directory, 'artifacts'));
  assert.throws(() => build(path.join(directory, 'artifacts')), /already exists/);
  assert.equal(fs.readFileSync(result.checksum, 'utf8').split(' ')[0], sha256(fs.readFileSync(result.archive)));
  const extracted = path.join(directory, 'server upload'); fs.mkdirSync(extracted);
  const unpacked = spawnSync('tar', ['-xzf', result.archive, '-C', extracted], { encoding: 'utf8' });
  assert.equal(unpacked.status, 0, unpacked.stderr);
  const clientDirectory = path.join(extracted, path.basename(result.directory));
  const manifest = JSON.parse(fs.readFileSync(path.join(clientDirectory, 'BUILD.json'), 'utf8'));
  assert.equal(manifest.runtimeBundled, false);
  for (const [file, hash] of Object.entries(manifest.files)) assert.equal(sha256(fs.readFileSync(path.join(clientDirectory, file))), hash);
  assert.equal(fs.existsSync(path.join(clientDirectory, 'node_modules')), false);
  assert.equal(fs.existsSync(path.join(clientDirectory, 'main.js')), false);
  assert.equal(fs.existsSync(path.join(clientDirectory, 'src/remote/api-server.js')), false);
  assert.equal(fs.existsSync(path.join(clientDirectory, 'src/log-codecs')), false);
  assert.equal(fs.existsSync(path.join(clientDirectory, 'src/remote/logs-client.js')), true);
  assert.equal(fs.existsSync(path.join(clientDirectory, 'src/remote/capture-client.js')), true);
  assert.equal(fs.existsSync(path.join(clientDirectory, 'src/remote/management-service.js')), false);
  assert.equal(fs.existsSync(path.join(clientDirectory, 'src/remote/ssh-tunnel.js')), false);
  const aiGuide = fs.readFileSync(path.join(clientDirectory, 'docs/REMOTE_AGENT_SERVER_AI_TEST.md'), 'utf8');
  for (const text of ['serial_capture', 'serial_list_groups', 'serial_open_port', 'serial_configure_port', 'SERIALTERMINAL_LAB_TOKEN', 'mcpServers', 'physicalSettled']) assert(aiGuide.includes(text), text);
  for (const file of Object.keys(manifest.files).filter(name => name.endsWith('.md'))) {
    const text = fs.readFileSync(path.join(clientDirectory, file), 'utf8');
    for (const [, link] of text.matchAll(/\]\(([^)]+)\)/g)) {
      if (/^(https?:|#)/.test(link)) continue;
      assert.equal(fs.existsSync(path.resolve(clientDirectory, path.dirname(file), link.split('#')[0])), true, `${file}: ${link}`);
    }
  }
  const plan = fs.readFileSync(path.join(clientDirectory, 'docs/REMOTE_AGENT_IMPLEMENTATION_PLAN.md'), 'utf8');
  assert.match(plan, /源码资料 `docs\/SERIAL_DATA_CONTRACT.md`，不随 CLI 包提供/);
  assert.match(plan, /源码资料 `docs\/LOG_CODEC_USAGE.md`，不随 CLI 包提供/);
  const script = path.join(clientDirectory, 'cli/st.js');
  const help = spawnSync(process.execPath, [script, '--help'], { cwd: extracted, encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr); assert.match(help.stdout, /check/);
  const history = new SerialHistory();
  const id = history.open({ groupId: 'a', portPath: 'COM3' }); history.push(id, Buffer.from('设备 READY>'));
  const token = 'x'.repeat(64);
  const projectionHistory = new ProjectionHistory(), projectionId = 'package-projection';
  projectionHistory.append({ schemaVersion: 1, sessionId: id, projectionId, eventSeq: '1', kind: 'codec-state', state: 'ready', origin: 'host' });
  projectionHistory.append({ schemaVersion: 1, sessionId: id, projectionId, eventSeq: '2', kind: 'log', origin: 'device', records: [{ recordIndex: 0, message: '解码日志', ending: 'lf' }] });
  const api = createApiServer({ history, projectionHistory, logPublications: [{ sessionId: id, projectionId, policyVersion: 1 }], token, serviceId: 'package-test', groups: ['a'], port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const config = path.join(extracted, 'targets.json');
  fs.writeFileSync(config, JSON.stringify({ targets: { lab: { endpoint: info.endpoint, expectedServiceId: 'package-test', tokenEnv: 'CLI_PACKAGE_TOKEN' } } }));
  const checked = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, '--config', config, '--target', 'lab', 'check', '--session', id, '--json'], {
      cwd: extracted, env: { ...process.env, CLI_PACKAGE_TOKEN: token, NODE_PATH: '' }
    });
    let stdout = '', stderr = ''; child.stdout.on('data', bytes => { stdout += bytes; }); child.stderr.on('data', bytes => { stderr += bytes; });
    child.on('error', reject); child.on('close', code => resolve({ code, stdout, stderr }));
  });
  assert.equal(checked.code, 0, checked.stderr);
  const value = JSON.parse(checked.stdout); assert.equal(value.meta.serviceId, 'package-test'); assert.equal(value.meta.target, 'lab');
  assert.equal(value.data.output.text, '设备 READY>'); assert.equal(history.get(id).connected, true);
  const audited = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, '--config', config, '--target', 'lab', 'audit', 'read', '--instance', info.serverInstanceId, '--start', 'earliest'], {
      cwd: extracted, env: { ...process.env, CLI_PACKAGE_TOKEN: token, NODE_PATH: '' }
    });
    let stdout = '', stderr = ''; child.stdout.on('data', bytes => { stdout += bytes; }); child.stderr.on('data', bytes => { stderr += bytes; });
    child.on('error', reject); child.on('close', code => resolve({ code, stdout, stderr }));
  });
  assert.equal(audited.code, 0, audited.stderr); assert.equal(JSON.parse(audited.stdout).data.events[0].action, 'started');
  const logs = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, '--config', config, '--target', 'lab', 'logs', 'read', '--instance', info.serverInstanceId, '--session', id, '--projection', projectionId, '--start', 'earliest'], {
      cwd: extracted, env: { ...process.env, CLI_PACKAGE_TOKEN: token, NODE_PATH: '' }
    });
    let stdout = '', stderr = ''; child.stdout.on('data', bytes => { stdout += bytes; }); child.stderr.on('data', bytes => { stderr += bytes; });
    child.on('error', reject); child.on('close', code => resolve({ code, stdout, stderr }));
  });
  assert.equal(logs.code, 0, logs.stderr); assert.equal(JSON.parse(logs.stdout).data.events[1].records[0].message, '解码日志');
  const credentialConfig = path.join(extracted, 'file-targets.json');
  fs.writeFileSync(credentialConfig, JSON.stringify({ targets: { lab: { endpoint: info.endpoint, expectedServiceId: 'package-test', tokenFile: 'lab.credential.json' } } }));
  const saved = spawnSync(process.execPath, [script, '--config', credentialConfig, '--target', 'lab', 'credentials', 'set', '--settoken', token, '--json'], {
    cwd: extracted, env: { ...process.env, NODE_PATH: '' }, encoding: 'utf8'
  });
  assert.equal(saved.status, 0, saved.stderr); assert.equal(JSON.parse(saved.stdout).data.saved, true);
  assert(!saved.stdout.includes(token)); assert(!saved.stderr.includes(token));
  const mcp = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, '--config', credentialConfig, '--target', 'lab', 'mcp', 'serve', '--stdio'], {
      cwd: extracted, env: { ...process.env, NODE_PATH: '' }
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', bytes => {
      stdout += bytes;
      if (stdout.split('\n').filter(Boolean).length >= 5) child.stdin.end();
    });
    child.stderr.on('data', bytes => { stderr += bytes; });
    child.on('error', reject); child.on('close', code => resolve({ code, stdout, stderr }));
    for (const message of [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'package-test', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'serial_list_sessions', arguments: {} } },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'serial_read_audit', arguments: { serverInstanceId: info.serverInstanceId, start: 'earliest', maxEvents: 1 } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'serial_read_logs', arguments: { serverInstanceId: info.serverInstanceId, sessionId: id, projectionId, start: 'earliest' } } },
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'serial_capture', arguments: { serverInstanceId: info.serverInstanceId, sessionId: id, start: 'earliest', durationMs: 0 } } }
    ]) child.stdin.write(JSON.stringify(message) + '\n');
  });
  assert.equal(mcp.code, 0, mcp.stderr); assert.equal(mcp.stderr, '');
  const messages = mcp.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.equal(messages.find(message => message.id === 2).result.structuredContent.data[0].sessionId, id);
  assert.equal(messages.find(message => message.id === 3).result.structuredContent.data.events[0].action, 'started');
  assert.equal(messages.find(message => message.id === 4).result.structuredContent.data.events[1].records[0].message, '解码日志');
  assert.equal(messages.find(message => message.id === 5).result.structuredContent.data.text, '设备 READY>');
  history.close(id);
  const plain = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, '--config', config, '--target', 'lab', 'output', 'follow', '--session', id, '--format', 'text', '--start', 'earliest', '--max-bytes', '1'], { cwd: extracted, env: { ...process.env, CLI_PACKAGE_TOKEN: token, NODE_PATH: '' } });
    let stdout = '', stderr = ''; child.stdout.on('data', chunk => { stdout += chunk; }); child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject); child.on('close', code => resolve({ code, stdout, stderr })); child.stdin.end();
  });
  assert.equal(plain.code, 0, plain.stderr); assert.equal(plain.stderr, ''); assert.equal(plain.stdout, '设备 READY>');
});

test('check requires an explicit target, never chooses a session and rejects unexpected write options', async t => {
  const temporary = path.join(ROOT, '.me', 'tmp', 'agent-25e632dbca08');
  const directory = fs.mkdtempSync(path.join(temporary, 'cli-check-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const history = new SerialHistory(); history.open({ groupId: 'a', portPath: 'COM3' });
  const token = 'z'.repeat(64), api = createApiServer({ history, token, serviceId: 'check-test', groups: ['a'], port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const config = path.join(directory, 'targets.json'); fs.writeFileSync(config, JSON.stringify({ targets: { lab: { endpoint: info.endpoint, expectedServiceId: 'check-test', tokenEnv: 'CHECK_TOKEN' } } }));
  let stdout = ''; const context = { env: { CHECK_TOKEN: token }, stdout: { write: text => { stdout += text; } } };
  await assert.rejects(run(['--config', config, 'check'], context), { code: 'TARGET_REQUIRED' });
  await assert.rejects(run(['--config', config, '--target', 'lab', 'check', '--text', 'NO'], context), { code: 'INVALID_ARGUMENT' });
  await run(['--config', config, '--target', 'lab', 'check'], context);
  assert.equal(JSON.parse(stdout).data.sessions.length, 1); assert.equal(Object.hasOwn(JSON.parse(stdout).data, 'output'), false);
});
