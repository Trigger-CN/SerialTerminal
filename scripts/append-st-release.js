'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { fetch: undiciFetch } = require('undici');
const { parseReleaseTag } = require('./validate-release-tag');
const { hashGitHubAsset } = require('./validate-github-release');

async function appendStRelease({ directory, repository, tag, revision, token, fetchImpl = undiciFetch, hashAsset }) {
  const { version } = parseReleaseTag(tag);
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository || '')) throw new Error('Expected owner/repository');
  if (!/^[a-f0-9]{40}$/.test(revision || '')) throw new Error('Expected source commit');
  if (!token) throw new Error('GITHUB_TOKEN is required');
  const names = ['linux-x64', 'win-x64'].flatMap(platform => {
    const name = `serialterminal-st-${version}-${platform}.tar.gz`;
    return [name, name + '.sha256'];
  }).concat('ST_CLI_MCP_USAGE.md');
  if (JSON.stringify(fs.readdirSync(directory).sort()) !== JSON.stringify([...names].sort())) {
    throw new Error('Expected exactly the five CLI release assets');
  }
  const files = new Map(names.map(name => {
    const bytes = fs.readFileSync(path.join(directory, name));
    if (!bytes.length) throw new Error(`Empty CLI asset: ${name}`);
    return [name, { bytes, sha512: createHash('sha512').update(bytes).digest('hex') }];
  }));
  for (const name of names.filter(name => name.endsWith('.tar.gz'))) {
    const expected = `${createHash('sha256').update(files.get(name).bytes).digest('hex')}  ${name}\n`;
    if (files.get(name + '.sha256').bytes.toString('utf8') !== expected) throw new Error(`SHA256 mismatch: ${name}`);
  }
  const base = `/repos/${repository}`;
  async function request(endpoint, { upload = false, body } = {}) {
    const response = await fetchImpl(`https://${upload ? 'uploads' : 'api'}.github.com${endpoint}`, {
      method: upload ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
        'User-Agent': 'SerialTerminal-ST-Assets', 'X-GitHub-Api-Version': '2022-11-28',
        ...(upload ? { 'Content-Type': 'application/octet-stream' } : {})
      },
      ...(body ? { body } : {}), redirect: 'error', signal: AbortSignal.timeout(600000)
    });
    if (!response.ok) throw new Error(`GitHub ${upload ? 'upload' : 'read'} returned HTTP ${response.status}`);
    return response.json();
  }
  let object = (await request(`${base}/git/ref/tags/${encodeURIComponent(tag)}`)).object;
  for (let depth = 0; object?.type === 'tag' && depth < 5; depth++) {
    object = (await request(`${base}/git/tags/${object.sha}`)).object;
  }
  if (object?.type !== 'commit' || object.sha !== revision) throw new Error('Release tag source mismatch');
  const release = await request(`${base}/releases/tags/${encodeURIComponent(tag)}`);
  if (release.tag_name !== tag || release.draft) throw new Error('Expected an existing published release');
  async function assets() {
    const all = [];
    for (let page = 1; ; page++) {
      const items = await request(`${base}/releases/${release.id}/assets?per_page=100&page=${page}`);
      all.push(...items);
      if (items.length < 100) break;
    }
    if (new Set(all.map(asset => asset.name)).size !== all.length) throw new Error('Duplicate release assets');
    return all;
  }
  async function verify(asset) {
    const local = files.get(asset.name);
    if (asset.size !== local.bytes.length) throw new Error(`Existing CLI asset differs: ${asset.name}`);
    const remote = hashAsset ? await hashAsset(asset, local.bytes.length)
      : await hashGitHubAsset(asset, local.bytes.length, { token, fetchImpl, apiHostname: 'api.github.com' });
    if (remote.size !== local.bytes.length || remote.sha512 !== local.sha512) {
      throw new Error(`Existing CLI asset differs: ${asset.name}`);
    }
  }
  const before = await assets();
  for (const asset of before.filter(asset => files.has(asset.name))) await verify(asset);
  const existingNames = new Set(before.map(asset => asset.name));
  const missing = names.filter(name => !existingNames.has(name));
  // Only POST missing assets; never PATCH the release, move its tag, or delete/overwrite assets.
  for (const name of missing) {
    await request(`${base}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, { upload: true, body: files.get(name).bytes });
  }
  const after = await assets();
  for (const asset of before) {
    const current = after.find(item => item.name === asset.name);
    if (!current || current.id !== asset.id || current.size !== asset.size || current.digest !== asset.digest) {
      throw new Error(`Original release asset changed: ${asset.name}`);
    }
  }
  for (const name of names) {
    const asset = after.find(item => item.name === name);
    if (!asset) throw new Error(`Missing CLI asset after upload: ${name}`);
    await verify(asset);
  }
  return { tag, revision, uploaded: missing, verified: names };
}

if (require.main === module) {
  if (process.argv.length !== 3) {
    console.error('Usage: node scripts/append-st-release.js CLI_ASSET_DIRECTORY');
    process.exitCode = 1;
  } else {
    appendStRelease({ directory: process.argv[2], repository: process.env.GITHUB_REPOSITORY,
      tag: process.env.RELEASE_TAG, revision: process.env.ST_REVISION, token: process.env.GITHUB_TOKEN })
      .then(result => console.log(JSON.stringify(result)))
      .catch(error => { console.error(error.message); process.exitCode = 1; });
  }
}
module.exports = { appendStRelease };
