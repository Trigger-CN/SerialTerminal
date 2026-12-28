'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { randomUUID, createHash } = require('node:crypto');
const { ApiClient, discoverService } = require('./api-client');
const { apiError } = require('./api-contract');
const { readToken, validateToken, saveCredential, writePrivateFile } = require('./credentials');

const DEFAULT_ENDPOINT = 'http://127.0.0.1:17322/api/v1';
const identity = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) && value !== 'REPLACE_WITH_SERVICE_ID_FROM_B';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const cancelled = signal => { if (signal?.aborted) throw apiError('CANCELLED', 'Setup cancelled; configuration was not activated'); };

function question(input, output, text, signal) {
  cancelled(signal);
  if (!input.isTTY) return Promise.reject(apiError('INVALID_ARGUMENT', 'First connection requires a terminal to confirm identity, or supply --service-id from B'));
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input, output, terminal: true, historySize: 0 });
    let finished = false;
    const finish = (error, answer) => {
      if (finished) return;
      finished = true; signal?.removeEventListener('abort', abort); rl.close();
      if (error) reject(error); else resolve(answer.trim());
    };
    const abort = () => finish(apiError('CANCELLED', 'Setup cancelled'));
    rl.once('SIGINT', abort); rl.once('close', () => { if (!finished) abort(); });
    signal?.addEventListener('abort', abort, { once: true });
    rl.question(text, answer => finish(null, answer));
  });
}

function snapshot(file) {
  let before;
  try { before = fs.lstatSync(file); }
  catch (error) { if (error.code === 'ENOENT') return null; throw apiError('INVALID_CONFIG', 'Cannot inspect target configuration'); }
  if (!before.isFile() || before.nlink !== 1 || before.size > 1024 * 1024) throw apiError('INVALID_CONFIG', 'Target config must be a regular single-link file, at most 1 MiB');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const stat = fs.fstatSync(fd);
    if (stat.dev !== before.dev || stat.ino !== before.ino || stat.size > 1024 * 1024) throw apiError('CONFIG_CHANGED', 'Configuration changed; run setup again');
    const buffer = Buffer.alloc(1024 * 1024 + 1), size = fs.readSync(fd, buffer, 0, buffer.length, 0);
    if (size > 1024 * 1024) throw apiError('INVALID_CONFIG', 'Target config exceeds 1 MiB');
    return { bytes: buffer.subarray(0, size), dev: stat.dev, ino: stat.ino };
  } finally { fs.closeSync(fd); }
}
function unchanged(file, previous) {
  const current = snapshot(file);
  if (!!current !== !!previous || (current && (current.dev !== previous.dev || current.ino !== previous.ino || hash(current.bytes) !== hash(previous.bytes)))) throw apiError('CONFIG_CHANGED', 'Configuration changed; old settings retained, run setup again');
}

async function setup(options, { env = process.env, input = process.stdin, output = process.stderr, signal, ask = text => question(input, output, text, signal) } = {}) {
  const file = path.resolve(options.config || env.SERIALTERMINAL_CONFIG || 'targets.json');
  const previous = snapshot(file);
  let config;
  try { config = previous ? JSON.parse(previous.bytes.toString('utf8')) : { targets: {} }; }
  catch { throw apiError('INVALID_CONFIG', 'Target config is not valid JSON; existing file retained'); }
  if (!config || !config.targets || typeof config.targets !== 'object' || Array.isArray(config.targets)) throw apiError('INVALID_CONFIG', 'Target config must contain a targets object');
  const names = Object.keys(config.targets);
  const target = options.target || config.defaultTarget || (names.length === 1 ? names[0] : names.length === 0 ? 'lab' : undefined);
  if (!target) throw apiError('TARGET_REQUIRED', 'Several targets are configured; select --target NAME');
  if (typeof target !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(target)) throw apiError('INVALID_TARGET', 'Target name must use 1-64 letters, digits, hyphens or underscores');
  const entry = Object.hasOwn(config.targets, target) ? config.targets[target] : {};
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw apiError('INVALID_TARGET', 'Selected target is not an object');
  const oldIdentity = identity(entry.expectedServiceId) ? entry.expectedServiceId : undefined;
  if (entry.expectedServiceId !== undefined && entry.expectedServiceId !== 'REPLACE_WITH_SERVICE_ID_FROM_B' && !oldIdentity) throw apiError('INVALID_TARGET', 'Invalid pinned service identity; use a separate target');
  if (options['service-id'] !== undefined && !identity(options['service-id'])) throw apiError('INVALID_TARGET', 'Supply a valid serviceId from the B panel');
  if (oldIdentity && options['service-id'] && oldIdentity !== options['service-id']) throw apiError('SERVICE_ID_MISMATCH', 'Cannot replace a pinned service identity; use a separate target');
  let endpoint = options.endpoint || entry.endpoint || DEFAULT_ENDPOINT;
  if (!options.endpoint && !entry.endpoint && input.isTTY && !options.settoken) endpoint = await ask(`API address [${DEFAULT_ENDPOINT}]: `) || DEFAULT_ENDPOINT;
  const expected = oldIdentity || options['service-id'];
  // Validate the address before asking for or disclosing a credential.
  new ApiClient({ target, endpoint, expectedServiceId: expected || 'setup-discovery', token: 'validation-only' });
  if (!expected && !input.isTTY) throw apiError('INVALID_ARGUMENT', 'First connection needs --service-id from B, or run st setup in a terminal');
  output.write(`Connecting target ${target}; verifying API access before saving. SSH must already be running.\n`);
  if (options.settoken !== undefined) output.write('Warning: --settoken can expose credentials through shell history and process listings; hidden input is safer.\n');
  const token = options.settoken !== undefined ? validateToken(options.settoken) : await readToken({ input, prompt: output, fromStdin: !!options['token-stdin'], signal });
  cancelled(signal);
  let serviceId;
  try {
    if (expected) {
      const result = await new ApiClient({ target, endpoint, expectedServiceId: expected, token }).request('capabilities', { signal, timeoutMs: 10000 });
      serviceId = result.meta.serviceId;
    } else {
      const discovered = await discoverService({ target, endpoint, token }, { signal, timeoutMs: 10000 });
      serviceId = discovered.serviceId;
      if (serviceId.includes(token)) throw apiError('INVALID_RESPONSE', 'Service identity must not contain the credential');
      output.write(`Service identity: ${serviceId}\n`);
      if (!/^(y|yes)$/i.test(await ask('Does this match the serviceId in the B panel? [y/N]: '))) throw apiError('CANCELLED', 'Service identity was not confirmed; nothing saved');
    }
  } catch (error) {
    const messages = { CANCELLED: 'Setup cancelled; nothing activated', SERVICE_ID_MISMATCH: 'Connected service does not match the pinned identity', UNAUTHENTICATED: 'The API rejected this token; no settings were changed', REDIRECT_REJECTED: 'API redirects are not followed', INVALID_RESPONSE: 'Invalid API identity response' };
    if (Object.hasOwn(messages, error.code)) throw apiError(error.code, messages[error.code], error.status);
    if (signal?.aborted || error.name === 'AbortError') throw apiError('CANCELLED', 'Setup cancelled');
    throw apiError('SETUP_CONNECTION_FAILED', 'Could not verify API access; check the SSH tunnel, B API, forwarded port and token. Existing settings retained');
  }
  cancelled(signal); unchanged(file, previous);
  const credential = path.join(path.dirname(file), `st-${target}-${randomUUID()}.credential.json`);
  saveCredential(credential, target, serviceId, token);
  const nextEntry = { ...entry, endpoint, expectedServiceId: serviceId, tokenFile: path.basename(credential) };
  delete nextEntry.tokenEnv; delete nextEntry.token;
  Object.defineProperty(config.targets, target, { value: nextEntry, enumerable: true, configurable: true, writable: true });
  if (!config.defaultTarget && Object.keys(config.targets).length === 1) config.defaultTarget = target;
  const bytes = JSON.stringify(config, null, 2) + '\n';
  let backup;
  if (previous) {
    backup = file + '.backup-' + randomUUID();
    writePrivateFile(backup, previous.bytes);
    const pending = file + '.pending-' + randomUUID();
    writePrivateFile(pending, bytes);
    // Never truncate an existing config. Verify the snapshot again before atomic activation.
    cancelled(signal); unchanged(file, previous); fs.renameSync(pending, file);
  } else {
    cancelled(signal); unchanged(file, previous); writePrivateFile(file, bytes);
  }
  output.write('Saved private plaintext credentials and target configuration. No JSON editing required.\n');
  return { target, saved: true, encrypted: false, verified: true, serviceId, config: file, ...(backup ? { backup } : {}) };
}
module.exports = { setup, DEFAULT_ENDPOINT };
