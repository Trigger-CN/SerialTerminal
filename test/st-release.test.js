'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { gzipSync, gunzipSync } = require('node:zlib');
const yaml = require('js-yaml');
const { packageVersion, versionFromTag, packageReadme, tarGzip, NODE_VERSION, RUNTIMES, CLIENTS, bundle } = require('../scripts/package-st');
const { downloadRuntimes } = require('../scripts/download-st-runtimes');
const { archiveFiles, verifyPackages, extractExecutable } = require('../scripts/verify-st-package');
const ROOT = path.resolve(__dirname, '..');
const TEMP = path.join(ROOT, '.me/tmp/agent-25e632dbca08');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function temporary(t) {
  fs.mkdirSync(TEMP, { recursive: true });
  const directory = fs.mkdtempSync(path.join(TEMP, 'st-release-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('st tag/version selection is independent of desktop tags and renders matching download paths', () => {
  assert.equal(versionFromTag('st-v0.2.0'), '0.2.0');
  assert.equal(versionFromTag('st-v0.2.0-rc.1'), '0.2.0-rc.1');
  assert.equal(packageVersion(), require('../package.json').version);
  for (const value of ['v0.2.0', 'st-v01.2.0', 'st-v1.0.0-01', 'st-v1.0.0+meta', 'st-v1.2.3/escape', 'st-v1.0.0-' + 'a'.repeat(50)]) assert.throws(() => versionFromTag(value));
  for (const value of ['../escape', '1.0.0\n', '1.0.0;echo']) assert.throws(() => packageVersion(value));
  const longest = '1.0.0-' + 'a'.repeat(42);
  assert.equal(longest.length, 48); assert.equal(versionFromTag('st-v' + longest), longest);
  assert.throws(() => packageVersion(longest + 'a'), /too long/);
  assert.doesNotThrow(() => tarGzip(`serialterminal-st-${longest}-linux-x64`, [['targets.example.json', Buffer.from('{}'), 0o644]]));
  const guide = packageReadme('1.2.3-rc.1');
  assert(guide.includes('serialterminal-st-1.2.3-rc.1-linux-x64.tar.gz'));
  assert(guide.includes('serialterminal-st-1.2.3-rc.1-win-x64'));
  assert(!guide.includes('serialterminal-st-0.1.2-text.1-'));
});

test('st workflow publishes only tag pushes to a separate GitHub Release after both platform tests', () => {
  const source = fs.readFileSync(path.join(ROOT, '.github/workflows/st-release.yml'), 'utf8');
  const workflow = yaml.load(source), { build, verify, publish } = workflow.jobs;
  assert.deepEqual(workflow.on.push.tags, ['st-v*']);
  assert.deepEqual(workflow.on.push.branches, ['main']);
  assert(workflow.on.pull_request); assert(Object.hasOwn(workflow.on, 'workflow_dispatch'));
  assert.equal(workflow.permissions.contents, 'read'); assert.equal(publish.permissions.contents, 'write');
  assert.equal(workflow.env.GIT_CONFIG_KEY_0, 'core.autocrlf'); assert.equal(workflow.env.GIT_CONFIG_VALUE_0, 'false');
  assert.match(publish.if, /github.event_name == 'push'/); assert.match(publish.if, /refs\/tags\/st-v/);
  assert.deepEqual(publish.needs, ['build', 'verify']); assert.equal(verify.needs, 'build');
  assert.deepEqual(verify.strategy.matrix.os, ['ubuntu-22.04', 'windows-2022']);
  assert(build.steps.some(step => step.run?.includes('download-st-runtimes.js')));
  assert(build.steps.some(step => step.run?.includes('verify-st-package.js')));
  assert(verify.steps.some(step => step.run?.includes('ST_EXECUTABLE=')));
  assert(verify.steps.some(step => step.run === 'node --test test/st-standalone.test.js'));
  const upload = build.steps.find(step => step.uses === 'actions/upload-artifact@v4');
  assert.equal(upload.with.name, 'st-packages'); assert.equal(upload.with['if-no-files-found'], 'error');
  assert(!upload.with.path.includes('**')); assert(!upload.with.path.includes('.exe'));
  const release = publish.steps.find(step => step.uses?.startsWith('softprops/action-gh-release@'));
  assert.equal(release.with.overwrite_files, false); assert.equal(release.with.make_latest, false);
  assert(!release.with.files.includes('**')); assert(release.with.files.includes('ST_CLI_MCP_USAGE.md'));
  assert.doesNotMatch(source, /COS_SECRET|GITEE_|publish-cos|publish-gitee|mirror-github|git push|pull_request_target/);
  for (const job of [build, verify]) assert(job.steps.some(step => step.run === 'npm ci --ignore-scripts'));
  for (const job of [build, verify, publish]) assert(job.steps.some(step => step.uses === 'actions/setup-node@v6' && step.with['node-version'] === '22.24.0'));
  const desktop = yaml.load(fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8'));
  assert.deepEqual(desktop.on.push.tags, ['v*']); assert(!'st-v1.2.3'.startsWith('v'));
  const mirror = fs.readFileSync(path.join(ROOT, 'scripts/mirror-github-release-to-gitee.js'), 'utf8');
  const selector = mirror.slice(mirror.indexOf('function selectWindowsUpdateAssets'), mirror.indexOf('async function mirrorRelease'));
  assert(!selector.includes('serialterminal-st-'));
  assert(selector.includes('SerialTerminal-Setup-') && selector.includes('latest.yml'));
});

test('pinned runtime downloader rejects HTTP/hash failures and never overwrites an existing path', async t => {
  const directory = temporary(t), destination = path.join(directory, 'runtime');
  let calls = 0;
  await assert.rejects(downloadRuntimes(destination, { fetchImpl: async url => {
    calls++; assert.equal(url, `https://nodejs.org/download/release/${NODE_VERSION}/win-x64/node.exe`);
    return { ok: true, arrayBuffer: async () => Buffer.from('untrusted runtime') };
  } }), /SHA256 mismatch/);
  assert.equal(fs.readdirSync(destination).length, 0); assert.equal(calls, 1);
  await assert.rejects(downloadRuntimes(destination, { fetchImpl: () => assert.fail('must not overwrite') }), /already exists/);
  await assert.rejects(downloadRuntimes(path.join(directory, 'http'), { fetchImpl: async () => ({ ok: false, status: 503 }) }), /HTTP 503/);
});

function syntheticPackages(directory, change) {
  const version = '1.2.3-rc.1', revision = 'a'.repeat(40);
  for (const platform of ['linux-x64', 'win-x64']) {
    const binary = platform === 'win-x64' ? 'st.exe' : 'st', blob = Buffer.alloc(256);
    if (platform === 'win-x64') { blob.write('MZ'); blob.writeUInt32LE(64, 60); blob.write('PE\0\0', 64); blob.writeUInt16LE(0x8664, 68); }
    else { Buffer.from([127, 69, 76, 70, 2, 1]).copy(blob); blob.writeUInt16LE(62, 18); }
    blob.write('NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:1', 100);
    const build = { version, platform, sourceRevision: revision, nodeVersion: NODE_VERSION, runtimeBundled: true, codeSigned: false, useSnapshot: false, useCodeCache: false, postjectVersion: '1.0.0-alpha.6', runtimeDownloads: RUNTIMES,
      sourceFiles: Object.fromEntries(CLIENTS.map(file => [file, hash(fs.readFileSync(path.join(ROOT, file)))])), bundleSha256: hash(Buffer.from(bundle())), executableSha256: hash(blob) };
    const files = [[binary, blob, 0o755], ['README.md', Buffer.from(packageReadme(version)), 0o644], ['targets.example.json', fs.readFileSync(path.join(ROOT, 'cli/targets.example.json')), 0o644],
      ['LICENSE', fs.readFileSync(path.join(ROOT, 'LICENSE')), 0o644], ['NODE-LICENSE', Buffer.from('synthetic license'), 0o644], ['BUILD.json', Buffer.from(JSON.stringify(build)), 0o644]];
    change?.(files, platform);
    files.push(['FILES.sha256', Buffer.from(files.map(([name, bytes]) => `${hash(bytes)}  ${name}`).join('\n') + '\n'), 0o644]);
    const name = `serialterminal-st-${version}-${platform}.tar.gz`, bytes = tarGzip(name.slice(0, -7), files);
    fs.writeFileSync(path.join(directory, name), bytes);
    fs.writeFileSync(path.join(directory, name + '.sha256'), `${hash(bytes)}  ${name}\n`);
  }
  return [version, revision];
}

test('st verifier checks archive allowlist, exact source provenance, hashes and exclusive safe extraction', t => {
  const directory = temporary(t), [version, revision] = syntheticPackages(directory);
  const results = verifyPackages(directory, version, revision); assert.equal(results.length, 2);
  const destination = path.join(directory, 'native');
  const executable = extractExecutable(results[1], destination);
  assert.equal(path.basename(executable), 'st.exe'); assert(fs.readFileSync(executable).subarray(0, 2).equals(Buffer.from('MZ')));
  assert.throws(() => extractExecutable(results[1], destination), /already exists/);
  assert.throws(() => verifyPackages(directory, version, 'b'.repeat(40)), /provenance/);
  const sum = path.join(directory, results[0].filename + '.sha256'); fs.appendFileSync(sum, 'extra');
  assert.throws(() => verifyPackages(directory, version, revision), /SHA256 mismatch/);
});

test('st verifier rejects injected files, changed source hashes, bad executable modes and unsafe tar members', t => {
  for (const change of [
    files => files.push(['private.credential.json', Buffer.from('not-a-real-secret'), 0o644]),
    files => { const item = files.find(([name]) => name === 'BUILD.json'); const build = JSON.parse(item[1]); build.sourceFiles['cli/st.js'] = '0'.repeat(64); item[1] = Buffer.from(JSON.stringify(build)); },
    files => { files[0][2] = 0o644; }
  ]) {
    const directory = temporary(t), args = syntheticPackages(directory, change);
    assert.throws(() => verifyPackages(directory, ...args));
  }
  assert.throws(() => archiveFiles(tarGzip('package', [['../escape', Buffer.from('x'), 0o644]]), 'package'), /Invalid st archive/);
  const tar = gunzipSync(tarGzip('package', [['st', Buffer.from('x'), 0o755]])); tar[0] ^= 1;
  assert.throws(() => archiveFiles(gzipSync(tar), 'package'));
});
