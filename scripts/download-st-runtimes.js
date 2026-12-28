'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { NODE_VERSION, RUNTIMES, workspacePath } = require('./package-st');

async function downloadRuntimes(directory, { fetchImpl = fetch } = {}) {
  const destination = workspacePath(directory);
  if (fs.existsSync(destination)) throw new Error('Runtime directory already exists; choose a new directory');
  fs.mkdirSync(destination, { recursive: true });
  for (const [name, expected] of Object.entries(RUNTIMES)) {
    const source = `https://nodejs.org/download/release/${NODE_VERSION}/${name === 'node.exe' ? 'win-x64/node.exe' : name}`;
    const response = await fetchImpl(source, { signal: AbortSignal.timeout(300000) });
    if (!response.ok) throw new Error(`Runtime download failed: ${name} HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error('Official runtime SHA256 mismatch: ' + name);
    fs.writeFileSync(path.join(destination, name), bytes, { flag: 'wx' });
  }
}
if (require.main === module) {
  if (process.argv.length !== 3) { console.error('Usage: node scripts/download-st-runtimes.js NEW_WORKSPACE_DIRECTORY'); process.exitCode = 2; }
  else downloadRuntimes(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { downloadRuntimes };
