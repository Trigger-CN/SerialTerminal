'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { gunzipSync } = require('node:zlib');
const { CLIENTS, NODE_VERSION, RUNTIMES, bundle, packageVersion, packageReadme, workspacePath } = require('./package-st');
const sha256 = data => createHash('sha256').update(data).digest('hex');

function archiveFiles(bytes, prefix) {
  const tar = gunzipSync(bytes), files = new Map();
  let offset = 0;
  while (offset + 512 <= tar.length && tar[offset] !== 0) {
    const header = tar.subarray(offset, offset + 512);
    const text = (start, end) => header.subarray(start, end).toString('utf8').replace(/\0.*$/, '');
    const name = text(0, 100), size = parseInt(text(124, 136), 8), mode = parseInt(text(100, 108), 8);
    if (!name.startsWith(prefix + '/') || name.slice(prefix.length + 1).includes('/') || header[156] !== 48 ||
        !Number.isSafeInteger(size) || size < 0 || offset + 512 + size > tar.length || files.has(name)) throw new Error('Invalid st archive member');
    const checksum = header.reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);
    if (checksum !== parseInt(text(148, 156), 8)) throw new Error('Invalid tar header checksum');
    files.set(name, { data: tar.subarray(offset + 512, offset + 512 + size), mode });
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  if (tar.length - offset < 1024 || tar.subarray(offset).some(byte => byte !== 0)) throw new Error('Invalid st archive ending');
  return files;
}
function verifyPackages(directory, version, revision) {
  const output = workspacePath(directory); packageVersion(version);
  if (!/^[0-9a-f]{40}$/.test(revision)) throw new Error('Expected a full source commit');
  const expected = ['linux-x64', 'win-x64'].flatMap(platform => {
    const name = `serialterminal-st-${version}-${platform}.tar.gz`;
    return [name, name + '.sha256'];
  });
  const archives = fs.readdirSync(output).filter(name => name.endsWith('.tar.gz') || name.endsWith('.sha256')).sort();
  if (JSON.stringify(archives) !== JSON.stringify(expected.sort())) throw new Error('Unexpected st release archives');
  const results = [];
  for (const platform of ['linux-x64', 'win-x64']) {
    const name = `serialterminal-st-${version}-${platform}`, filename = name + '.tar.gz';
    const packed = fs.readFileSync(path.join(output, filename));
    if (fs.readFileSync(path.join(output, filename + '.sha256'), 'utf8') !== `${sha256(packed)}  ${filename}\n`) throw new Error('Archive SHA256 mismatch');
    const files = archiveFiles(packed, name), binary = platform === 'win-x64' ? 'st.exe' : 'st';
    const allowed = [binary, 'README.md', 'targets.example.json', 'LICENSE', 'NODE-LICENSE', 'BUILD.json', 'FILES.sha256'].sort();
    if (JSON.stringify([...files.keys()].map(file => file.slice(name.length + 1)).sort()) !== JSON.stringify(allowed)) throw new Error('st package allowlist mismatch');
    const read = file => files.get(name + '/' + file).data;
    const manifest = read('FILES.sha256').toString('utf8').trimEnd().split('\n').map(line => {
      const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
      if (!match || !allowed.includes(match[2]) || match[2] === 'FILES.sha256' || sha256(read(match[2])) !== match[1]) throw new Error('Package file SHA256 mismatch');
      return match[2];
    });
    if (JSON.stringify(manifest.sort()) !== JSON.stringify(allowed.filter(file => file !== 'FILES.sha256'))) throw new Error('Incomplete package manifest');
    const build = JSON.parse(read('BUILD.json'));
    if (build.version !== version || build.platform !== platform || build.sourceRevision !== revision || build.nodeVersion !== NODE_VERSION ||
        !build.runtimeBundled || build.codeSigned !== false || build.useSnapshot !== false || build.useCodeCache !== false ||
        build.postjectVersion !== '1.0.0-alpha.6' || JSON.stringify(build.runtimeDownloads) !== JSON.stringify(RUNTIMES) ||
        JSON.stringify(Object.keys(build.sourceFiles).sort()) !== JSON.stringify([...CLIENTS].sort()) ||
        Object.entries(build.sourceFiles).some(([file, hash]) => hash !== sha256(fs.readFileSync(path.join(__dirname, '..', file)))) ||
        build.bundleSha256 !== sha256(Buffer.from(bundle()))) throw new Error('st build provenance mismatch');
    const blob = read(binary);
    if (sha256(blob) !== build.executableSha256 || !blob.includes(Buffer.from('NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:1')) ||
        files.get(name + '/' + binary).mode !== 0o755) throw new Error('Invalid st executable');
    if (platform === 'win-x64') {
      const pe = blob.readUInt32LE(60);
      if (blob.subarray(0, 2).toString() !== 'MZ' || blob.subarray(pe, pe + 4).toString() !== 'PE\0\0' || blob.readUInt16LE(pe + 4) !== 0x8664) throw new Error('Expected PE x64');
    } else if (!blob.subarray(0, 6).equals(Buffer.from([127, 69, 76, 70, 2, 1])) || blob.readUInt16LE(18) !== 62) throw new Error('Expected ELF x64');
    if (!read('README.md').equals(Buffer.from(packageReadme(version))) ||
        !read('LICENSE').equals(fs.readFileSync(path.join(__dirname, '../LICENSE'))) ||
        !read('targets.example.json').equals(fs.readFileSync(path.join(__dirname, '../cli/targets.example.json'))) || !read('NODE-LICENSE').length) throw new Error('Package documentation/license mismatch');
    results.push({ platform, filename, sha256: sha256(packed), files, name, binary });
  }
  return results;
}
function extractExecutable(result, directory) {
  const destination = workspacePath(directory);
  if (fs.existsSync(destination)) throw new Error('Verification extraction directory already exists');
  fs.mkdirSync(destination, { recursive: true });
  const binary = path.join(destination, result.binary);
  fs.writeFileSync(binary, result.files.get(result.name + '/' + result.binary).data, { flag: 'wx', mode: 0o755 });
  return binary;
}
if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 3) throw new Error('Usage: node scripts/verify-st-package.js WORKSPACE_DIRECTORY VERSION COMMIT');
    for (const result of verifyPackages(...args)) console.log(`${result.platform} ${result.filename} ${result.sha256} verified`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { archiveFiles, verifyPackages, extractExecutable };
