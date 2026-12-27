'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { readCredential, validateToken } = require('./credentials');
const { ApiClient } = require('./api-client');
const { apiError } = require('./api-contract');

const configDirectories = new WeakMap();

function loadConfig(file) {
  if (!file) throw apiError('INVALID_ARGUMENT', '--config or SERIALTERMINAL_CONFIG is required');
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!config || !config.targets || typeof config.targets !== 'object' || Array.isArray(config.targets)) throw apiError('INVALID_TARGET', 'Invalid target configuration');
  configDirectories.set(config, path.dirname(path.resolve(file)));
  return config;
}
function targetEntry(config, target) {
  if (!target) throw apiError('TARGET_REQUIRED', 'Choose --target or explicitly configure defaultTarget');
  if (!Object.hasOwn(config.targets, target)) throw apiError('TARGET_NOT_FOUND', 'Target is not configured');
  const entry = config.targets[target];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) || Object.hasOwn(entry, 'token') ||
    ['tokenEnv', 'tokenFile'].filter(key => Object.hasOwn(entry, key)).length !== 1) throw apiError('INVALID_TARGET', 'Target requires exactly one of tokenEnv or tokenFile, never an inline token');
  if (Object.hasOwn(entry, 'tokenEnv') && (typeof entry.tokenEnv !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(entry.tokenEnv))) throw apiError('INVALID_TARGET', 'Invalid tokenEnv credential reference');
  if (Object.hasOwn(entry, 'tokenFile') && (typeof entry.tokenFile !== 'string' || !entry.tokenFile.trim() || entry.tokenFile.includes('\0'))) throw apiError('INVALID_TARGET', 'Invalid tokenFile credential reference');
  return entry;
}
function credentialFile(config, entry) {
  return path.resolve(configDirectories.get(config) || process.cwd(), entry.tokenFile);
}
function targetClient(config, target, env = process.env, tokenOverride) {
  const entry = targetEntry(config, target);
  const token = tokenOverride !== undefined ? validateToken(tokenOverride) : entry.tokenFile !== undefined
    ? readCredential(credentialFile(config, entry), target, entry.expectedServiceId) : env[entry.tokenEnv];
  if (!token) throw apiError('UNAUTHENTICATED', 'Credential environment variable is not set for this target', 401);
  return new ApiClient({ ...entry, target, token: validateToken(token) });
}
module.exports = { loadConfig, targetEntry, credentialFile, targetClient };
