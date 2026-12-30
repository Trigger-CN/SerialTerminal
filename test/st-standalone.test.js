'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { gunzipSync } = require('node:zlib');
const { bundle, tarGzip, workspacePath, CLIENTS } = require('../scripts/package-st');
const { SerialHistory } = require('../src/serial/serial-history');
const { ProjectionHistory } = require('../src/log-codecs/projection-history');
const { createApiServer } = require('../src/remote/api-server');
const ROOT = path.resolve(__dirname, '..');
const TEMP = path.join(ROOT, '.me/tmp/agent-25e632dbca08');

function temporary(t) {
  fs.mkdirSync(TEMP, { recursive: true });
  const directory = fs.mkdtempSync(path.join(TEMP, 'st-standalone-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}
function execute(command, args, directory, env, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: directory, env });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const timer = setTimeout(() => { child.kill(); reject(new Error('Client did not finish within 20 seconds')); }, 20000);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    if (input !== undefined) child.stdin.end(input);
    else child.stdin.end();
  });
}

test('standalone bundle is restricted to the client allowlist and boots away from source', t => {
  const directory = temporary(t), file = path.join(directory, 'bundle.cjs');
  const text = bundle(); fs.writeFileSync(file, text);
  assert.equal(CLIENTS.length, 11);
  for (const name of ['api-server.js', 'serial-session-service.js', 'node_modules/', 'management-service.js', 'ssh-tunnel.js', "require('ssh2')"]) assert(!text.includes(name), name);
  assert.throws(() => workspacePath(path.resolve(ROOT, '..', 'outside-build')), /inside the workspace/);
  const result = spawnSync(process.execPath, [file, '--help'], { cwd: directory, encoding: 'utf8', env: { ...process.env, NODE_PATH: '' } });
  assert.equal(result.status, 0, result.stderr); assert.equal(result.stderr, '');
  assert.match(result.stdout, /--settoken TOKEN/); assert.match(result.stdout, /mcp serve --stdio/);
});

test('standalone tar encodes Unix executable mode independently of the host', () => {
  const tar = gunzipSync(tarGzip('release', [['st', Buffer.from('binary'), 0o755], ['README.md', Buffer.from('guide'), 0o644]]));
  assert.equal(tar.subarray(0, 100).toString().replace(/\0.*$/, ''), 'release/st');
  assert.equal(parseInt(tar.subarray(100, 108).toString(), 8), 0o755);
  assert.equal(parseInt(tar.subarray(124, 136).toString(), 8), 6);
  assert.equal(parseInt(tar.subarray(1024 + 100, 1024 + 108).toString(), 8), 0o644);
});

if (process.env.ST_EXECUTABLE) test('actual standalone executable works without Node PATH, source files or external modules', async t => {
  const original = workspacePath(process.env.ST_EXECUTABLE), directory = temporary(t);
  const executable = path.join(directory, process.platform === 'win32' ? 'st.exe' : 'st');
  fs.copyFileSync(original, executable); fs.chmodSync(executable, 0o755);
  const env = { ...process.env, PATH: directory, NODE_PATH: directory, NODE_OPTIONS: '--require=nonexistent-external-module' };
  delete env.ST_EXECUTABLE;
  if (process.platform === 'win32') {
    // An inherited PowerShell 7 module path must not select a different ACL implementation.
    const moduleDirectory = path.join(directory, 'Microsoft.PowerShell.Security');
    fs.mkdirSync(moduleDirectory);
    fs.writeFileSync(path.join(moduleDirectory, 'Microsoft.PowerShell.Security.psd1'), `@{
      ModuleVersion = '7.0.0.0'
      GUID = 'a3c81535-6496-43fa-a1d3-330b6021bd45'
      RootModule = 'Microsoft.PowerShell.Security.psm1'
      FunctionsToExport = @('Get-Acl', 'Set-Acl')
    }`);
    fs.writeFileSync(path.join(moduleDirectory, 'Microsoft.PowerShell.Security.psm1'), `
      function Get-Acl { throw 'Unexpected inherited ACL module' }
      function Set-Acl { throw 'Unexpected inherited ACL module' }
      Export-ModuleMember -Function Get-Acl,Set-Acl
    `);
    for (const key of Object.keys(env)) if (key.toUpperCase() === 'PSMODULEPATH') delete env[key];
    env.PSModulePath = directory;
  }
  const invoke = (args, input) => execute(executable, args, directory, env, input);
  const help = await invoke(['--help']);
  assert.equal(help.code, 0, help.stderr); assert.equal(help.stderr, '');
  assert.match(help.stdout, /Node runtime included/); assert(!help.stdout.includes('node cli/st.js'));
  const token = 'standalone-synthetic-token-'.repeat(3), serviceId = 'standalone-service';
  const history = new SerialHistory(), sessionId = history.open({ groupId: 'a', portPath: 'SYNTHETIC' });
  history.push(sessionId, Buffer.from('通用串口 bytes\n'));
  const projectionHistory = new ProjectionHistory(), projectionId = 'standalone-projection';
  projectionHistory.append({ schemaVersion: 1, sessionId, projectionId, eventSeq: '1', kind: 'codec-state', state: 'ready', origin: 'host' });
  projectionHistory.append({ schemaVersion: 1, sessionId, projectionId, eventSeq: '2', kind: 'log', origin: 'device', records: [{ recordIndex: 0, message: 'synthetic log', ending: 'lf' }] });
  const api = createApiServer({ history, projectionHistory, logPublications: [{ sessionId, projectionId, policyVersion: 1 }], token, serviceId, groups: ['a'], port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const config = path.join(directory, 'targets.json');
  const saved = await invoke(['--settoken', token, '--endpoint', info.endpoint, '--service-id', serviceId, '--json']);
  assert.equal(saved.code, 0, saved.stderr); assert.equal(JSON.parse(saved.stdout).data.saved, true);
  assert(!saved.stdout.includes(token)); assert(!saved.stderr.includes(token));
  const again = await invoke(['--config', config, '--target', 'lab', '--settoken', token]);
  assert.equal(again.code, 0, again.stderr); assert(!again.stderr.includes(token));
  const invalid = await invoke(['--settoken=' + token]);
  assert.equal(invalid.code, 2); assert(!invalid.stderr.includes(token));
  const configured = JSON.parse(fs.readFileSync(config, 'utf8'));
  assert.equal(configured.defaultTarget, 'lab'); assert(!configured.targets.lab.tokenEnv);
  const defaultCheck = await invoke(['check', '--json']);
  assert.equal(defaultCheck.code, 0, defaultCheck.stderr);
  const checked = await invoke(['--config', config, '--target', 'lab', 'check', '--session', sessionId, '--json']);
  assert.equal(checked.code, 0, checked.stderr);
  assert.equal(JSON.parse(checked.stdout).data.output.text, '通用串口 bytes\n');
  const captured = await invoke(['capture', '--session', sessionId, '--instance', info.serverInstanceId, '--start', 'earliest', '--duration-ms', '0', '--max-bytes', '65536', '--json']);
  assert.equal(captured.code, 0, captured.stderr); assert.equal(captured.stderr, '');
  const sample = JSON.parse(captured.stdout).data;
  assert.equal(sample.text, '通用串口 bytes\n'); assert.equal(sample.stopReason, 'snapshot');
  assert.deepEqual(sample.sourceRange, { startByteOffset: '0', endByteOffset: String(Buffer.byteLength(sample.text)) });
  const continued = await invoke(['capture', '--session', sessionId, '--instance', info.serverInstanceId, '--cursor', sample.nextCursor, '--duration-ms', '30']);
  assert.equal(continued.code, 0, continued.stderr); assert.equal(JSON.parse(continued.stdout).data.stopReason, 'duration');
  assert.equal(JSON.parse(continued.stdout).data.sourceRange, null);
  const textSession = history.open({ groupId: 'a', portPath: 'TEXT-SYNTHETIC' });
  const plain = '中\r\n\u001b[32m\0prompt>';
  history.push(textSession, Buffer.from(plain)); history.close(textSession);
  const followed = await invoke(['output', 'follow', '--session', textSession, '--format', 'text', '--start', 'earliest', '--max-bytes', '1']);
  assert.equal(followed.code, 0, followed.stderr); assert.equal(followed.stderr, ''); assert.equal(followed.stdout, plain);
  const stdinConfig = path.join(directory, 'stdin-targets.json');
  fs.writeFileSync(stdinConfig, JSON.stringify({ targets: { lab: { endpoint: info.endpoint, expectedServiceId: serviceId, tokenFile: 'stdin.credential.json' } } }));
  const fromStdin = await invoke(['--config', stdinConfig, '--target', 'lab', 'credentials', 'set', '--token-stdin'], token + '\n');
  assert.equal(fromStdin.code, 0, fromStdin.stderr); assert(!fromStdin.stdout.includes(token)); assert(!fromStdin.stderr.includes(token));
  const mcp = await new Promise((resolve, reject) => {
    const child = spawn(executable, ['--config', config, '--target', 'lab', 'mcp', 'serve', '--stdio'], { cwd: directory, env });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('MCP timeout')); }, 20000);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.stdout.on('data', chunk => { stdout += chunk; if (stdout.split('\n').filter(Boolean).length >= 5) child.stdin.end(); });
    for (const message of [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'standalone-test', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'serial_list_sessions', arguments: {} } },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'serial_read_audit', arguments: { serverInstanceId: info.serverInstanceId, start: 'earliest', maxEvents: 1 } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'serial_read_logs', arguments: { serverInstanceId: info.serverInstanceId, sessionId, projectionId, start: 'earliest' } } },
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'serial_capture', arguments: { serverInstanceId: info.serverInstanceId, sessionId, start: 'earliest', durationMs: 0 } } }
    ]) child.stdin.write(JSON.stringify(message) + '\n');
  });
  assert.equal(mcp.code, 0, mcp.stderr); assert.equal(mcp.stderr, '');
  const messages = mcp.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.equal(messages.find(message => message.id === 1).result.protocolVersion, '2025-06-18');
  assert.equal(messages.find(message => message.id === 2).result.structuredContent.data[0].sessionId, sessionId);
  assert.equal(messages.find(message => message.id === 3).result.structuredContent.data.events[0].action, 'started');
  assert.equal(messages.find(message => message.id === 4).result.structuredContent.data.events[1].records[0].message, 'synthetic log');
  assert.equal(messages.find(message => message.id === 5).result.structuredContent.data.text, '通用串口 bytes\n');
});
