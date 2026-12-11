'use strict';

const PIGWEED_CODEC_ID = 'pigweed-base64-metadata-v1';
const plainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function normalizeReceiveCodec(value) {
  if (!plainObject(value)) return { codecId: 'plain', enabled: false };
  const codecId = typeof value.codecId === 'string' ? value.codecId.slice(0, 128) : 'plain';
  if (codecId === 'plain') return { codecId, enabled: false };
  const enabled = value.enabled !== false;
  let options = {};
  try {
    const json = JSON.stringify(plainObject(value.options) ? value.options : {});
    if (Buffer.byteLength(json, 'utf8') <= 65536) options = JSON.parse(json);
  } catch { /* An invalid imported configuration must not prevent opening the application. */ }
  const resourceBindings = {};
  for (const [key, binding] of Object.entries(plainObject(value.resourceBindings) ? value.resourceBindings : {})) {
    if (!/^[a-zA-Z][\w-]{0,63}$/.test(key) || !plainObject(binding)) continue;
    if (typeof binding.path !== 'string' || binding.path.length > 32768) continue;
    resourceBindings[key] = { path: binding.path, format: typeof binding.format === 'string' ? binding.format.slice(0, 64) : '' };
  }
  return {
    codecId, enabled, manifestPath: typeof value.manifestPath === 'string' ? value.manifestPath.slice(0, 32768) : '',
    executable: typeof value.executable === 'string' ? value.executable.slice(0, 32768) : '',
    options, resourceBindings
  };
}

module.exports = { PIGWEED_CODEC_ID, normalizeReceiveCodec, plainObject };
