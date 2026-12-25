'use strict';

const LIMITS = Object.freeze({
  sessionBytes: 8 * 1024 * 1024, totalBytes: 64 * 1024 * 1024,
  sessionRecords: 32768, sessions: 64, readers: 256,
  readBytes: 16384, maxReadBytes: 65536, maxWaitMs: 25000,
  closedRetentionMs: 10 * 60 * 1000, readerRetentionMs: 10 * 60 * 1000
});
const ENCODINGS = new Set(['utf8', 'ascii', 'gbk']);
function apiError(code, message, status = 400, details = {}) {
  return Object.assign(new Error(message), { code, status, details });
}
function integer(value, fallback, min, max, name) {
  if (value === undefined) return fallback;
  const number = typeof value === 'number' ? value : /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(number) || number < min || number > max) throw apiError('INVALID_ARGUMENT', `Invalid ${name}`);
  return number;
}
function readOptions(input = {}) {
  const allowed = new Set(['view', 'encoding', 'start', 'cursor', 'maxBytes', 'timeoutMs']);
  for (const key of Object.keys(input)) if (!allowed.has(key)) throw apiError('INVALID_ARGUMENT', `Unknown parameter: ${key}`);
  const view = input.view || 'raw';
  if (!['raw', 'text'].includes(view)) throw apiError('INVALID_ARGUMENT', 'Supported views: raw, text');
  const encoding = input.encoding || 'utf8';
  if (!ENCODINGS.has(encoding) || (view === 'raw' && input.encoding)) throw apiError('INVALID_ARGUMENT', 'Invalid encoding for view');
  if (input.cursor && input.start) throw apiError('INVALID_ARGUMENT', 'cursor and start are mutually exclusive');
  if (input.start !== undefined && !['now', 'earliest'].includes(input.start)) throw apiError('INVALID_ARGUMENT', 'Invalid start');
  return { view, encoding, start: input.start || 'now', cursor: input.cursor,
    maxBytes: integer(input.maxBytes, LIMITS.readBytes, 1, LIMITS.maxReadBytes, 'maxBytes'),
    timeoutMs: integer(input.timeoutMs, 0, 0, LIMITS.maxWaitMs, 'timeoutMs') };
}
module.exports = { LIMITS, ENCODINGS, apiError, integer, readOptions };
