'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const yaml = require('js-yaml');
const { appendStRelease } = require('../scripts/append-st-release');
const root = path.resolve(__dirname, '..');
const hash = (algorithm, bytes) => createHash(algorithm).update(bytes).digest('hex');
const revision = 'a'.repeat(40);

function fixture(t, options = {}) {
  fs.mkdirSync(path.join(root, '.me/tmp/agent-25e632dbca08'), { recursive: true });
  const directory = fs.mkdtempSync(path.join(root, '.me/tmp/agent-25e632dbca08/st-backfill-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const bytes = new Map();
  for (const platform of ['linux-x64', 'win-x64']) {
    const name = `serialterminal-st-0.5.0-${platform}.tar.gz`;
    bytes.set(name, Buffer.from(`synthetic ${platform} archive`));
    bytes.set(name + '.sha256', Buffer.from(`${hash('sha256', bytes.get(name))}  ${name}\n`));
  }
  bytes.set('ST_CLI_MCP_USAGE.md', Buffer.from('synthetic source-matched guide'));
  for (const [name, data] of bytes) fs.writeFileSync(path.join(directory, name), data);
  const assets = [{ id: 1, name: 'SerialTerminal-Setup-0.5.0.exe', size: 123, digest: 'desktop-preserved' }];
  const calls = [], remoteBytes = new Map();
  function existing(name, data = bytes.get(name)) {
    remoteBytes.set(name, data);
    assets.push({ id: assets.length + 1, name, size: data.length, digest: 'sha256:' + hash('sha256', data) });
  }
  const args = { directory, repository: 'Trigger-CN/SerialTerminal', tag: 'v0.5.0', revision, token: 'synthetic',
    hashAsset: async asset => { const data = remoteBytes.get(asset.name); return { size: data.length, sha512: hash('sha512', data) }; },
    fetchImpl: async (value, request) => {
      const url = new URL(value); calls.push({ url, ...request });
      const response = body => ({ ok: true, json: async () => body });
      assert.equal(request.headers.Authorization, 'Bearer synthetic');
      assert.equal(request.redirect, 'error');
      if (request.method === 'POST') {
        assert.equal(url.host, 'uploads.github.com');
        assert.equal(url.pathname, '/repos/Trigger-CN/SerialTerminal/releases/7/assets');
        assert(!assets.some(asset => asset.name === url.searchParams.get('name')));
        if (options.failUpload) throw new Error('synthetic network failure');
        existing(url.searchParams.get('name'), request.body);
        return response(assets.at(-1));
      }
      assert.equal(request.method, 'GET'); assert.equal(url.host, 'api.github.com');
      if (url.pathname.includes('/git/ref/tags/')) return response({ object: { type: 'tag', sha: 'b'.repeat(40) } });
      if (url.pathname.includes('/git/tags/')) return response({ object: { type: 'commit', sha: options.wrongRevision ? 'c'.repeat(40) : revision } });
      if (url.pathname.endsWith('/releases/tags/v0.5.0')) {
        if (options.noRelease) return { ok: false, status: 404 };
        return response({ id: 7, tag_name: 'v0.5.0', draft: Boolean(options.draft) });
      }
      assert.equal(url.pathname, '/repos/Trigger-CN/SerialTerminal/releases/7/assets');
      return response([...assets]);
    }
  };
  return { args, bytes, assets, existing, calls };
}

test('CLI backfill appends exactly five assets, preserves desktop assets and is idempotent', async t => {
  const f = fixture(t), desktop = { ...f.assets[0] };
  const result = await appendStRelease(f.args);
  assert.equal(result.uploaded.length, 5); assert.equal(result.verified.length, 5);
  assert.deepEqual(f.assets[0], desktop); assert.equal(f.assets.length, 6);
  const again = await appendStRelease(f.args);
  assert.deepEqual(again.uploaded, []);
  assert.equal(f.calls.filter(call => call.method === 'POST').length, 5);
  assert(!f.calls.some(call => ['DELETE', 'PATCH', 'PUT'].includes(call.method)));
});

test('CLI backfill verifies all existing names before uploads and refuses mismatches', async t => {
  const f = fixture(t), name = [...f.bytes.keys()][0];
  f.existing(name, Buffer.alloc(f.bytes.get(name).length, 1));
  await assert.rejects(appendStRelease(f.args), /Existing CLI asset differs/);
  assert(!f.calls.some(call => call.method === 'POST'));
});

test('CLI backfill refuses missing/draft releases, moved tags and unknown local assets', async t => {
  for (const options of [{ draft: true }, { noRelease: true }, { wrongRevision: true }]) {
    const f = fixture(t, options);
    await assert.rejects(appendStRelease(f.args), /existing published release|HTTP 404|source mismatch/);
    assert(!f.calls.some(call => call.method === 'POST'));
  }
  const f = fixture(t); fs.writeFileSync(path.join(f.args.directory, 'desktop.exe'), 'not allowed');
  await assert.rejects(appendStRelease(f.args), /exactly the five/); assert.equal(f.calls.length, 0);
});

test('CLI backfill rejects bad checksums and never compensates for failed uploads by deleting assets', async t => {
  const f = fixture(t); fs.appendFileSync(path.join(f.args.directory, [...f.bytes.keys()][1]), 'bad');
  await assert.rejects(appendStRelease(f.args), /SHA256 mismatch/); assert.equal(f.calls.length, 0);
  const failed = fixture(t, { failUpload: true });
  await assert.rejects(appendStRelease(failed.args), /synthetic network failure/);
  assert.equal(failed.assets.length, 1); assert(!failed.calls.some(call => call.method === 'DELETE'));
});

test('backfill workflow builds and tests original tag source before GitHub-only append', () => {
  const text = fs.readFileSync(path.join(root, '.github/workflows/st-backfill.yml'), 'utf8');
  const workflow = yaml.load(text), { source, packages, append } = workflow.jobs;
  assert(workflow.on.workflow_dispatch.inputs.tag.required); assert(!workflow.on.push);
  assert.equal(workflow.permissions.contents, 'read'); assert.equal(append.permissions.contents, 'write');
  assert(source.steps.some(step => step.run?.includes('refs/tags/${tag}^{commit}')));
  assert.equal(packages.uses, './.github/workflows/st-build.yml'); assert.equal(packages.needs, 'source');
  assert.equal(packages.with.source_ref, '${{ needs.source.outputs.revision }}');
  assert.deepEqual(append.needs, ['source', 'packages']);
  assert(append.steps.filter(step => step.uses === 'actions/checkout@v6').every(step => step.with['persist-credentials'] === false));
  assert.equal(append.concurrency['cancel-in-progress'], false);
  const verify = append.steps.find(step => step.name === 'Verify assets against the original tag source');
  assert(verify.run.includes('release-source/scripts/verify-st-package.js'));
  assert(verify.run.includes('cmp release-source/ST_CLI_MCP_USAGE.md'));
  assert(!verify.env.GITHUB_TOKEN);
  const publish = append.steps.at(-1);
  assert.equal(publish.run, 'node scripts/append-st-release.js release-source/dist/st-github');
  assert.doesNotMatch(text, /COS_SECRET|GITEE_|publish-cos|publish-gitee|git push|git tag|--force/);
});
