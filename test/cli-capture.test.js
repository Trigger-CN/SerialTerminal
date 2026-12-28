'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { run } = require('../cli/st');
const { SerialHistory } = require('../src/serial/serial-history');
const { ProjectionHistory } = require('../src/log-codecs/projection-history');
const { createApiServer } = require('../src/remote/api-server');
const TOKEN = 'cli-capture-synthetic-token'.repeat(3);

async function fixture(t, limits) {
  const temporary = path.join(__dirname, '../.me/tmp/agent-25e632dbca08');
  fs.mkdirSync(temporary, { recursive: true });
  const directory = fs.mkdtempSync(path.join(temporary, 'cli-capture-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const history = new SerialHistory({ limits }), sessionId = history.open({ groupId: 'a', portPath: 'SYNTHETIC' });
  const projectionHistory = new ProjectionHistory(), projectionId = 'capture-projection';
  projectionHistory.append({ schemaVersion: 1, sessionId, projectionId, eventSeq: '1', kind: 'codec-state', state: 'ready', origin: 'host' });
  projectionHistory.append({ schemaVersion: 1, sessionId, projectionId, eventSeq: '2', kind: 'log', origin: 'device', records: [{ recordIndex: 0, message: 'synthetic message', ending: 'lf' }] });
  const api = createApiServer({ history, projectionHistory, logPublications: [{ sessionId, projectionId, policyVersion: 1 }],
    token: TOKEN, serviceId: 'cli-capture', groups: ['a'], port: 0 });
  const info = await api.start(); t.after(() => api.stop());
  const config = path.join(directory, 'targets.json');
  fs.writeFileSync(config, JSON.stringify({ defaultTarget: 'lab', targets: { lab: { endpoint: info.endpoint, expectedServiceId: 'cli-capture', tokenEnv: 'CAPTURE_TOKEN' } } }));
  const base = ['capture', '--session', sessionId, '--instance', info.serverInstanceId];
  const env = { ...process.env, CAPTURE_TOKEN: TOKEN, SERIALTERMINAL_CONFIG: '' };
  function invoke(args) {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(__dirname, '../cli/st.js'), ...args], { cwd: directory, env });
      let stdout = '', stderr = '';
      const timer = setTimeout(() => { child.kill(); reject(new Error('CLI capture timed out')); }, 10000);
      child.stdout.on('data', data => { stdout += data; }); child.stderr.on('data', data => { stderr += data; });
      child.on('error', error => { clearTimeout(timer); reject(error); });
      child.on('close', code => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
      child.stdin.end();
    });
  }
  return { history, sessionId, projectionId, api, info, config, base, env, invoke };
}

test('CLI capture returns one compact sample and resumes exactly without content processing', async t => {
  const f = await fixture(t), text = '中\r\n\u001b[31mno-newline>';
  for (const byte of Buffer.from(text)) f.history.push(f.sessionId, Buffer.from([byte]));
  const first = await f.invoke([...f.base, '--start', 'earliest', '--duration-ms', '0', '--max-bytes', '4', '--json']);
  assert.equal(first.code, 0, first.stderr); assert.equal(first.stderr, '');
  assert.equal(first.stdout.trim().split('\n').length, 1); assert(!first.stdout.includes('\u001b'));
  const a = JSON.parse(first.stdout);
  assert.equal(a.data.stopReason, 'limit'); assert.equal(a.data.hasMore, true);
  assert.deepEqual(a.data.sourceRange, { startByteOffset: '0', endByteOffset: '4' });
  assert(!Object.hasOwn(a.data, 'records')); assert.equal(a.meta.target, 'lab');
  const next = await f.invoke([...f.base, '--cursor', a.data.nextCursor, '--duration-ms', '0']);
  assert.equal(next.code, 0, next.stderr); const b = JSON.parse(next.stdout);
  assert.equal(a.data.text + b.data.text, text); assert.equal(b.data.stopReason, 'snapshot');
  assert.deepEqual(b.data.sourceRange, { startByteOffset: '4', endByteOffset: String(Buffer.byteLength(text)) });
  const raw = await f.invoke([...f.base, '--view', 'raw', '--start', 'earliest', '--duration-ms', '0']);
  assert.equal(raw.code, 0, raw.stderr); assert.deepEqual(Buffer.from(JSON.parse(raw.stdout).data.base64, 'base64'), Buffer.from(text));
});

test('CLI capture duration is a successful bounded stop, including no output and completed sessions', async t => {
  const f = await fixture(t);
  const empty = await f.invoke([...f.base, '--duration-ms', '50']);
  assert.equal(empty.code, 0, empty.stderr); assert.equal(empty.stderr, ''); const a = JSON.parse(empty.stdout).data;
  assert.equal(a.text, ''); assert.equal(a.stopReason, 'duration'); assert.equal(a.completed, false);
  assert.equal(a.sourceRange, null); assert.equal(a.stats.sourceBytes, 0); assert.equal(a.stats.firstReceivedAt, null);
  assert(a.stats.elapsedMs >= 40); assert.equal(typeof a.nextCursor, 'string');
  f.history.push(f.sessionId, Buffer.from('after>')); f.history.close(f.sessionId);
  const ended = await f.invoke([...f.base, '--cursor', a.nextCursor, '--duration-ms', '50']);
  assert.equal(ended.code, 0, ended.stderr); const b = JSON.parse(ended.stdout).data;
  assert.equal(b.stopReason, 'completed'); assert.equal(b.completed, true); assert.equal(b.text, 'after>');
});

test('CLI capture uses explicit approved log projection and never invents raw byte ranges', async t => {
  const f = await fixture(t);
  const logs = await f.invoke([...f.base, '--view', 'logs', '--projection', f.projectionId, '--start', 'earliest', '--duration-ms', '0', '--max-events', '1']);
  assert.equal(logs.code, 0, logs.stderr); const a = JSON.parse(logs.stdout).data;
  assert.equal(a.events.length, 1); assert.equal(a.sourceRange, null); assert.equal(a.stats.sourceBytes, 0);
  assert.equal(a.stopReason, 'limit'); assert.equal(a.hasMore, true);
  const next = await f.invoke([...f.base, '--view', 'logs', '--projection', f.projectionId, '--cursor', a.nextCursor, '--duration-ms', '0']);
  assert.equal(next.code, 0, next.stderr); assert.equal(JSON.parse(next.stdout).data.events[0].records[0].message, 'synthetic message');
});

test('CLI capture rejects incompatible options, old instances, wrong cursors and gaps without stdout', async t => {
  const f = await fixture(t, { sessionBytes: 4 });
  for (const args of [
    ['capture'], ['capture', '--session', f.sessionId], [...f.base, '--duration-ms', '20001'],
    [...f.base, '--duration-ms', '-1'], [...f.base, '--duration-ms', '1.5'], [...f.base, '--max-bytes', '65537'],
    [...f.base, '--start', 'now', '--cursor', 'mixed'], [...f.base, '--view', 'raw', '--encoding', 'utf8'],
    [...f.base, '--view', 'logs'], [...f.base, '--view', 'logs', '--projection', f.projectionId, '--max-bytes', '1'],
    [...f.base, '--max-events', '1'], [...f.base, '--format', 'ndjson'], [...f.base, '--timeout-ms', '1'],
    [...f.base, '--text', 'not-a-write'], [...f.base, '--projection', f.projectionId]
  ]) {
    const result = await f.invoke(args); assert.equal(result.code, 2, result.stderr); assert.equal(result.stdout, '');
  }
  const old = await f.invoke(['capture', '--session', f.sessionId, '--instance', 'old-instance', '--duration-ms', '0']);
  assert.equal(old.code, 4); assert.equal(old.stdout, '');
  const source = await f.history.read(f.sessionId, { view: 'text', start: 'now' });
  f.history.push(f.sessionId, Buffer.from('evicted')); f.history.push(f.sessionId, Buffer.from('new'));
  const gap = await f.invoke([...f.base, '--cursor', source.nextCursor, '--duration-ms', '0']);
  assert.equal(gap.code, 4); assert.equal(gap.stdout, '');
  const error = JSON.parse(gap.stderr).error; assert.equal(error.code, 'HISTORY_GAP');
  assert.equal(error.details.partialDataReturned, false); assert.equal(error.details.resumeFromCursor, source.nextCursor);
  assert.equal(error.details.nextCursor, undefined);
  const wrongView = await f.invoke([...f.base, '--view', 'raw', '--cursor', source.nextCursor, '--duration-ms', '0']);
  assert.equal(wrongView.code, 4); assert.equal(wrongView.stdout, '');
});

test('CLI capture cancellation and network failure do not emit a successful partial sample', async t => {
  const f = await fixture(t), controller = new AbortController(); let stdout = '';
  const waiting = run(['--config', f.config, ...f.base, '--duration-ms', '1000'], {
    env: f.env, signal: controller.signal, stdout: { write: text => { stdout += text; } }
  });
  const timer = setTimeout(() => controller.abort(), 50);
  await assert.rejects(waiting); clearTimeout(timer); assert.equal(stdout, '');
  await f.api.stop();
  const failed = await f.invoke([...f.base, '--duration-ms', '0']);
  assert.equal(failed.code, 6); assert.equal(failed.stdout, ''); assert(!failed.stderr.includes(TOKEN));
});
