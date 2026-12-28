'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const SOURCES = [
  ['cli/st.js', 'cli/st.js'],
  ['src/remote/api-client.js', 'src/remote/api-client.js'],
  ['src/remote/api-contract.js', 'src/remote/api-contract.js'],
  ['src/remote/operation-client.js', 'src/remote/operation-client.js'],
  ['src/remote/logs-client.js', 'src/remote/logs-client.js'],
  ['src/remote/capture-client.js', 'src/remote/capture-client.js'],
  ['src/remote/target-config.js', 'src/remote/target-config.js'],
  ['src/remote/credentials.js', 'src/remote/credentials.js'],
  ['src/remote/setup-client.js', 'src/remote/setup-client.js'],
  ['src/remote/mcp-tools.js', 'src/remote/mcp-tools.js'],
  ['src/remote/mcp-server.js', 'src/remote/mcp-server.js'],
  ['cli/targets.example.json', 'targets.example.json'],
  ['cli/README.md', 'README.md'],
  ['cli/README.md', 'cli/README.md'],
  ['LICENSE', 'LICENSE'],
  ...['REMOTE_AGENT_USAGE.md', 'REMOTE_AGENT_API_DESIGN.md', 'REMOTE_AGENT_IMPLEMENTATION_PLAN.md', 'REMOTE_AGENT_SERVER_AI_TEST.md', 'REMOTE_AGENT_STANDALONE.md'].map(name => ['docs/' + name, 'docs/' + name])
];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function build(output = path.join(ROOT, 'dist', 'cli')) {
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  const name = `serialterminal-cli-${version}`;
  const destination = path.resolve(output), directory = path.join(destination, name);
  if (!destination.startsWith(ROOT + path.sep)) throw new Error('CLI artifacts must be written inside the workspace');
  if (fs.existsSync(directory) || fs.existsSync(directory + '.tar.gz')) throw new Error('Output already exists; select a new --out directory');
  fs.mkdirSync(directory, { recursive: true });
  const written = [];
  function write(relative, bytes, mode = 0o644) {
    const target = path.join(directory, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes, { flag: 'wx', mode });
    written.push(relative);
  }
  for (const [source, target] of SOURCES) {
    let bytes = fs.readFileSync(path.join(ROOT, source));
    if (target === 'README.md') bytes = Buffer.from(bytes.toString('utf8').replaceAll('](../docs/', '](docs/'));
    if (source === 'docs/REMOTE_AGENT_IMPLEMENTATION_PLAN.md') {
      // Keep source-only decoder references explicit without shipping unrelated tools.
      bytes = Buffer.from(bytes.toString('utf8')
        .replace('[共用数据契约](SERIAL_DATA_CONTRACT.md)', '共用数据契约（源码资料 `docs/SERIAL_DATA_CONTRACT.md`，不随 CLI 包提供）')
        .replace('[解码功能使用说明](LOG_CODEC_USAGE.md)', '解码功能使用说明（源码资料 `docs/LOG_CODEC_USAGE.md`，不随 CLI 包提供）'));
    }
    write(target, bytes);
  }
  write('st', '#!/bin/sh\nexec node "$(dirname "$0")/cli/st.js" "$@"\n', 0o755);
  write('st.cmd', '@echo off\r\nnode "%~dp0cli\\st.js" %*\r\nexit /b %errorlevel%\r\n');
  write('package.json', JSON.stringify({ name: 'serialterminal-cli', version, private: true,
    description: 'Portable SerialTerminal API client; no npm install required', license: 'MIT', engines: { node: '>=22.12.0' } }, null, 2) + '\n');
  const revision = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  const files = Object.fromEntries(written.sort().map(file => [file, sha256(fs.readFileSync(path.join(directory, file)))]));
  write('BUILD.json', JSON.stringify({ name, version, builtAt: new Date().toISOString(),
    sourceRevision: revision.status === 0 ? revision.stdout.trim() : null,
    sourceState: 'workspace snapshot; file hashes identify packaged content',
    runtimeBundled: false, requiredNode: '>=22.12.0', files }, null, 2) + '\n');
  write('FILES.sha256', written.sort().map(file => `${sha256(fs.readFileSync(path.join(directory, file)))}  ${file}`).join('\n') + '\n');
  const archive = directory + '.tar.gz';
  const packed = spawnSync('tar', ['-czf', archive, '-C', destination, name], { encoding: 'utf8' });
  if (packed.error || packed.status !== 0) throw new Error('tar packaging failed; unpacked files retained: ' + (packed.error?.message || packed.stderr));
  const checksum = archive + '.sha256';
  fs.writeFileSync(checksum, `${sha256(fs.readFileSync(archive))}  ${path.basename(archive)}\n`, { flag: 'wx' });
  return { directory, archive, checksum, files: written.length };
}
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--out')) {
    console.error('Usage: node scripts/package-cli.js [--out WORKSPACE_DIRECTORY]'); process.exitCode = 2;
  } else {
    try { console.log(JSON.stringify(build(args[1]), null, 2)); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
module.exports = { build, SOURCES };
