'use strict';

const fs = require('node:fs');
const { ApiClient } = require('./api-client');
const { apiError } = require('./api-contract');

function loadConfig(file) {
  if (!file) throw apiError('INVALID_ARGUMENT', '--config or SERIALTERMINAL_CONFIG is required');
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!config.targets || typeof config.targets !== 'object' || Array.isArray(config.targets)) throw apiError('INVALID_TARGET', 'Invalid target configuration');
  return config;
}
function targetClient(config, target, env = process.env) {
  if (!target) throw apiError('TARGET_REQUIRED', 'Choose --target or explicitly configure defaultTarget');
  if (!Object.hasOwn(config.targets, target)) throw apiError('TARGET_NOT_FOUND', 'Target is not configured');
  const entry = config.targets[target];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) || typeof entry.tokenEnv !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(entry.tokenEnv)) throw apiError('INVALID_TARGET', 'Target requires a tokenEnv credential reference');
  const token = env[entry.tokenEnv];
  if (!token) throw apiError('UNAUTHENTICATED', `Credential environment variable is not set: ${entry.tokenEnv}`, 401);
  return new ApiClient({ ...entry, target, token });
}
module.exports = { loadConfig, targetClient };
