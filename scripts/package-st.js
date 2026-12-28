'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isBuiltin } = require('node:module');
const { spawnSync } = require('node:child_process');
const { gzipSync } = require('node:zlib');
const { SOURCES } = require('./package-cli');
const { createHash } = require('node:crypto');
const { parseReleaseTag } = require('./validate-release-tag');

const ROOT = path.resolve(__dirname, '..');
const NODE_VERSION = 'v22.24.0';
const RUNTIMES = {
  'node.exe': 'f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825',
  'node-v22.24.0-linux-x64.tar.gz': '041b90ba23e6cdf953295aa9eb437e4eba1e161eb492d52b63c1860ae428a463'
};
const CLIENTS = SOURCES.map(([source]) => source).filter(source => source.endsWith('.js'));
const sha256 = data => createHash('sha256').update(data).digest('hex');

function workspacePath(value) {
  const target = path.resolve(value);
  if (!target.startsWith(ROOT + path.sep)) throw new Error('Build paths must be inside the workspace');
  let ancestor = target;
  while (!fs.existsSync(ancestor)) ancestor = path.dirname(ancestor);
  const real = fs.realpathSync(ancestor), root = fs.realpathSync(ROOT);
  if (real !== root && !real.startsWith(root + path.sep)) throw new Error('Build paths must not escape through links');
  return target;
}

function packageVersion(value = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'))).version) {
  const version = parseReleaseTag('v' + value).version;
  if (version.length > 48) throw new Error('st version is too long for portable archive names');
  return version;
}
function versionFromTag(tag) {
  if (typeof tag !== 'string' || !tag.startsWith('st-v')) throw new Error('st releases require an st-v<version> tag');
  return packageVersion(tag.slice(4));
}
function packageReadme(version) {
  return fs.readFileSync(path.join(ROOT, 'docs/REMOTE_AGENT_STANDALONE.md'), 'utf8')
    .replaceAll('serialterminal-st-0.1.2-text.1-', `serialterminal-st-${packageVersion(version)}-`);
}

function bundle() {
  const sources = {}, maps = {};
  for (const file of CLIENTS) {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/^#![^\n]*\n/, '');
    const calls = [...source.matchAll(/\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g)];
    if (calls.length !== [...source.matchAll(/\brequire\s*\(/g)].length) throw new Error('Only literal require calls may be bundled: ' + file);
    maps[file] = {};
    for (const [, , name] of calls) {
      if (isBuiltin(name)) continue;
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), name)) + '.js';
      if (!name.startsWith('.') || !CLIENTS.includes(resolved)) throw new Error('Dependency is not allowlisted: ' + name);
      maps[file][name] = resolved;
    }
    sources[file] = source;
  }
  // Each module retains its own exports/cache and the CLI's require.main entry guard.
  return "'use strict';\nconst nativeRequire = require;\nconst factories = {\n" +
    Object.entries(sources).map(([file, source]) => `${JSON.stringify(file)}: function(require, module, exports) {\n${source}\n}`).join(',\n') +
    `\n};\nconst maps = ${JSON.stringify(maps)};\nconst cache = Object.create(null);\nconst entry = { exports: {} };\n` +
    `function load(id) {\n  if (cache[id]) return cache[id].exports;\n  const mod = id === 'cli/st.js' ? entry : { exports: {} };\n  cache[id] = mod;\n  const localRequire = name => Object.hasOwn(maps[id], name) ? load(maps[id][name]) : nativeRequire(name);\n  localRequire.main = entry;\n  factories[id](localRequire, mod, mod.exports);\n  return mod.exports;\n}\nload('cli/st.js');\n`;
}

function tarGzip(name, files) {
  const parts = [];
  for (const [file, data, mode] of files) {
    const filename = name + '/' + file;
    if (Buffer.byteLength(filename) > 100) throw new Error('Archive name exceeds ustar field');
    const header = Buffer.alloc(512);
    header.write(filename);
    const octal = (offset, size, value) => header.write(value.toString(8).padStart(size - 1, '0') + '\0', offset, size, 'ascii');
    octal(100, 8, mode); octal(108, 8, 0); octal(116, 8, 0);
    octal(124, 12, data.length); octal(136, 12, 0);
    header.fill(32, 148, 156); header[156] = 48;
    header.write('ustar\0', 257, 'ascii'); header.write('00', 263, 'ascii');
    const checksum = header.reduce((sum, byte) => sum + byte, 0);
    header.write(checksum.toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
    parts.push(header, data, Buffer.alloc((512 - data.length % 512) % 512));
  }
  return gzipSync(Buffer.concat([...parts, Buffer.alloc(1024)]));
}

async function build({ runtimeDirectory, output, version: requestedVersion }) {
  if (process.version !== NODE_VERSION || process.arch !== 'x64' || !['win32', 'linux'].includes(process.platform)) throw new Error('Build with official Node ' + NODE_VERSION + ' on Windows/Linux x64');
  const version = packageVersion(requestedVersion);
  const destination = workspacePath(output), runtimes = workspacePath(runtimeDirectory);
  if (fs.existsSync(destination)) throw new Error('Output already exists; choose a new directory');
  if (require('postject/package.json').version !== '1.0.0-alpha.6') throw new Error('Expected pinned postject 1.0.0-alpha.6');
  for (const [file, expected] of Object.entries(RUNTIMES)) {
    if (sha256(fs.readFileSync(path.join(runtimes, file))) !== expected) throw new Error('Official runtime SHA256 mismatch: ' + file);
  }
  fs.mkdirSync(destination, { recursive: true });
  const staging = path.join(destination, 'build'); fs.mkdirSync(staging);
  const archive = 'node-v22.24.0-linux-x64';
  const extracted = spawnSync('tar', ['-xzf', path.join(runtimes, archive + '.tar.gz'), '-C', staging, archive + '/bin/node', archive + '/LICENSE'], { encoding: 'utf8' });
  if (extracted.error || extracted.status !== 0) throw new Error('Cannot extract runtime: ' + (extracted.error?.message || extracted.stderr));
  const bundleText = bundle(), main = path.join(staging, 'st.cjs'), blob = path.join(staging, 'st.blob');
  fs.writeFileSync(main, bundleText, { flag: 'wx' });
  const config = path.join(staging, 'sea.json');
  fs.writeFileSync(config, JSON.stringify({ main, output: blob, disableExperimentalSEAWarning: true, useSnapshot: false, useCodeCache: false, execArgvExtension: 'none' }), { flag: 'wx' });
  const prepared = spawnSync(process.execPath, ['--experimental-sea-config', config], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' } });
  if (prepared.error || prepared.status !== 0) throw new Error('SEA generation failed: ' + (prepared.error?.message || prepared.stderr));
  const revision = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  if (revision.status !== 0) throw new Error('Cannot identify source revision');
  const sourceFiles = Object.fromEntries(CLIENTS.map(file => [file, sha256(fs.readFileSync(path.join(ROOT, file)))]));
  const { inject } = require('postject'), results = [];
  for (const platform of ['linux-x64', 'win-x64']) {
    const name = `serialterminal-st-${version}-${platform}`, directory = path.join(destination, name);
    fs.mkdirSync(directory);
    const executable = platform === 'win-x64' ? 'st.exe' : 'st';
    const binary = path.join(directory, executable);
    fs.copyFileSync(platform === 'win-x64' ? path.join(runtimes, 'node.exe') : path.join(staging, archive, 'bin/node'), binary, fs.constants.COPYFILE_EXCL);
    await inject(binary, 'NODE_SEA_BLOB', fs.readFileSync(blob), { sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2' });
    fs.chmodSync(binary, 0o755);
    const files = [[executable, fs.readFileSync(binary), 0o755]];
    const add = (file, data) => { fs.writeFileSync(path.join(directory, file), data, { flag: 'wx' }); files.push([file, Buffer.from(data), 0o644]); };
    add('README.md', packageReadme(version));
    add('targets.example.json', fs.readFileSync(path.join(ROOT, 'cli/targets.example.json')));
    add('LICENSE', fs.readFileSync(path.join(ROOT, 'LICENSE')));
    add('NODE-LICENSE', fs.readFileSync(path.join(staging, archive, 'LICENSE')));
    add('BUILD.json', JSON.stringify({ version, platform, runtimeBundled: true, nodeVersion: NODE_VERSION,
      sourceRevision: revision.stdout.trim(), sourceState: 'workspace snapshot; sourceFiles identify exact embedded content',
      sourceFiles, bundleSha256: sha256(Buffer.from(bundleText)), executableSha256: sha256(files[0][1]),
      runtimeSource: 'https://nodejs.org/download/release/' + NODE_VERSION + '/', runtimeDownloads: RUNTIMES,
      postjectVersion: '1.0.0-alpha.6', useSnapshot: false, useCodeCache: false, codeSigned: false,
      minimumSystem: platform === 'linux-x64' ? 'Linux x86_64, kernel >=4.18, glibc >=2.28, libstdc++ >=6.0.25 (GLIBCXX_3.4.25)' : 'Windows 10 x64 or later',
      runtimeVerification: 'See the corresponding CI run or separate validation report; build alone does not establish runtime acceptance'
    }, null, 2) + '\n');
    add('FILES.sha256', files.map(([file, data]) => `${sha256(data)}  ${file}`).join('\n') + '\n');
    const packed = path.join(destination, name + '.tar.gz');
    fs.writeFileSync(packed, tarGzip(name, files), { flag: 'wx' });
    fs.writeFileSync(packed + '.sha256', `${sha256(fs.readFileSync(packed))}  ${path.basename(packed)}\n`, { flag: 'wx' });
    results.push({ platform, directory, executable: binary, archive: packed, checksum: packed + '.sha256' });
  }
  return results;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (![4, 6].includes(args.length) || args[0] !== '--runtime-dir' || args[2] !== '--out' || (args.length === 6 && args[4] !== '--version')) {
    console.error('Usage: node scripts/package-st.js --runtime-dir WORKSPACE_DIRECTORY --out NEW_WORKSPACE_DIRECTORY [--version SEMVER]'); process.exitCode = 2;
  } else build({ runtimeDirectory: args[1], output: args[3], version: args[5] }).then(result => console.log(JSON.stringify(result, null, 2))).catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { bundle, tarGzip, workspacePath, CLIENTS, NODE_VERSION, RUNTIMES, packageVersion, versionFromTag, packageReadme, build };
