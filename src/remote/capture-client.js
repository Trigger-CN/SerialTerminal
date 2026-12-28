'use strict';

const { performance } = require('node:perf_hooks');
const { setTimeout: delay } = require('node:timers/promises');
const { apiError, integer, ENCODINGS } = require('./api-contract');
const { readLogs } = require('./logs-client');

const CAPTURE_LIMITS = Object.freeze({ durationMs: 3000, maxDurationMs: 20000, maxBytes: 65536, maxEvents: 256, resultBytes: 192 * 1024 });
async function capture(client, capabilities, input, signal) {
  const allowed = ['sessionId', 'serverInstanceId', 'view', 'encoding', 'projectionId', 'start', 'cursor', 'durationMs', 'maxBytes', 'maxEvents'];
  if (!input || Object.keys(input).some(key => !allowed.includes(key)) || !/^[\w-]{1,100}$/.test(input.sessionId || '') ||
      typeof input.serverInstanceId !== 'string' || !input.serverInstanceId) throw apiError('INVALID_ARGUMENT', 'Explicit current session and instance are required');
  if (input.serverInstanceId !== client.instanceId) throw apiError('INSTANCE_CHANGED', 'Capture instance changed', 409);
  const view = input.view || 'text', encoding = input.encoding || 'utf8';
  if (!['raw', 'text', 'logs'].includes(view) || !capabilities.views.includes(view) || !ENCODINGS.has(encoding) ||
      (view !== 'text' && input.encoding !== undefined) || (view !== 'logs' && input.projectionId !== undefined) ||
      (input.start !== undefined && !['now', 'earliest'].includes(input.start)) ||
      (input.cursor !== undefined && (typeof input.cursor !== 'string' || !input.cursor || input.start !== undefined))) throw apiError('INVALID_ARGUMENT', 'Invalid capture source or start');
  const duration = integer(input.durationMs, CAPTURE_LIMITS.durationMs, 0, CAPTURE_LIMITS.maxDurationMs, 'durationMs');
  const maxBytes = integer(input.maxBytes, 16384, 1, CAPTURE_LIMITS.maxBytes, 'maxBytes');
  const maxEvents = integer(input.maxEvents, 100, 1, CAPTURE_LIMITS.maxEvents, 'maxEvents');
  if (view !== 'logs' && input.maxEvents !== undefined) throw apiError('INVALID_ARGUMENT', 'maxEvents is only for logs');
  if (view === 'logs' && input.maxBytes !== undefined) throw apiError('INVALID_ARGUMENT', 'Use maxEvents for logs; output is also byte-bounded');
  let cursor = input.cursor, first = true, startCursor = cursor || null, meta;
  const started = performance.now(), deadline = started + duration;
  const data = { sessionId: input.sessionId, view, ...(view === 'text' ? { encoding, text: '' } : {}),
    ...(view === 'raw' ? { base64: '' } : {}), ...(view === 'logs' ? { projectionId: input.projectionId, events: [] } : {}),
    startCursor, nextCursor: cursor || null, sourceRange: null, stopReason: duration ? 'duration' : 'snapshot', completed: false, hasMore: false,
    stats: { sourceBytes: 0, events: 0, pages: 0, elapsedMs: 0, decodeWarning: false, firstReceivedAt: null, lastReceivedAt: null } };
  const chunks = [];
  const result = () => ({ ok: true, data, meta });
  try {
    do {
      if (signal?.aborted) throw apiError('CANCELLED', 'Capture cancelled', 499);
      const remaining = Math.max(0, deadline - performance.now());
      const start = first && !cursor ? input.start || 'now' : undefined;
      let page;
      if (view === 'logs') {
        page = await readLogs(client, capabilities, { sessionId: input.sessionId, serverInstanceId: input.serverInstanceId,
          projectionId: input.projectionId, start, cursor, maxEvents: Math.min(100, maxEvents - data.stats.events), maxResultBytes: 131072 }, { signal });
      } else {
        page = await client.request(`sessions/${input.sessionId}/output`, { signal, timeoutMs: Math.max(1000, Math.ceil(remaining) + 1000), query: { view,
          ...(view === 'text' ? { encoding } : {}), start, cursor, maxBytes: Math.min(16384, maxBytes - data.stats.sourceBytes),
          timeoutMs: duration ? Math.min(1000, Math.floor(remaining)) : 0 } });
      }
      meta = page.meta; const value = page.data;
      if (value.sessionId !== input.sessionId || value.view !== view || typeof value.nextCursor !== 'string' || typeof value.completed !== 'boolean' || typeof value.truncated !== 'boolean' ||
          (view !== 'logs' && (!Array.isArray(value.records) || value.records.some(record => !Number.isSafeInteger(record.byteLength) || record.byteLength < 0))) ||
          (view === 'text' && typeof value.text !== 'string')) throw apiError('INVALID_RESPONSE', 'Capture page has unexpected source or shape');
      const bytes = view === 'logs' ? 0 : value.records.reduce((sum, record) => sum + record.byteLength, 0);
      if (data.stats.sourceBytes + bytes > maxBytes) throw apiError('INVALID_RESPONSE', 'Capture page exceeded source budget');
      let sourceRange = data.sourceRange;
      if (view !== 'logs') {
        let end = sourceRange?.endByteOffset;
        for (const record of value.records) {
          if (typeof record.byteOffset !== 'string' || !/^(0|[1-9]\d*)$/.test(record.byteOffset) ||
              (end !== undefined && record.byteOffset !== end)) throw apiError('INVALID_RESPONSE', 'Capture source byte ranges are invalid or discontinuous');
          end = String(BigInt(record.byteOffset) + BigInt(record.byteLength));
          sourceRange = { startByteOffset: sourceRange?.startByteOffset ?? record.byteOffset, endByteOffset: end };
        }
      }
      const oldText = data.text, oldCount = data.events?.length, oldProjectionState = data.projectionState, oldRange = data.sourceRange;
      data.sourceRange = sourceRange;
      if (view === 'logs') data.projectionState = value.projectionState;
      if (view === 'text') data.text += value.text;
      if (view === 'logs') data.events.push(...value.events);
      let raw;
      if (view === 'raw') {
        raw = Buffer.concat(value.records.map(record => {
          if (typeof record.base64 !== 'string') throw apiError('INVALID_RESPONSE', 'Raw capture requires base64 records');
          const bytes = Buffer.from(record.base64, 'base64');
          if (bytes.length !== record.byteLength || bytes.toString('base64') !== record.base64) throw apiError('INVALID_RESPONSE', 'Invalid raw capture bytes');
          return bytes;
        }));
        data.base64 = Buffer.concat([...chunks, raw]).toString('base64');
      }
      if (Buffer.byteLength(JSON.stringify(result())) + 4096 > CAPTURE_LIMITS.resultBytes) {
        data.sourceRange = oldRange;
        if (view === 'text') data.text = oldText;
        if (view === 'logs') data.events.length = oldCount;
        if (view === 'raw') data.base64 = Buffer.concat(chunks).toString('base64');
        if (view === 'logs') data.projectionState = oldProjectionState;
        if (!data.stats.pages) throw apiError('RESULT_TOO_LARGE', 'First capture page exceeds output budget; reduce capture limits', 413);
        data.stopReason = 'output_limit'; data.hasMore = true; break;
      }
      if (raw) chunks.push(raw);
      cursor = value.nextCursor; data.nextCursor = cursor; first = false;
      data.stats.pages++; data.stats.sourceBytes += bytes; data.stats.events += view === 'logs' ? value.events.length : 0;
      for (const record of view === 'logs' ? value.events : value.records) if (Number.isSafeInteger(record.receivedAt)) {
        if (data.stats.firstReceivedAt === null) data.stats.firstReceivedAt = record.receivedAt;
        data.stats.lastReceivedAt = record.receivedAt;
      }
      data.stats.decodeWarning ||= !!value.decodeWarning;
      data.hasMore = value.truncated; data.completed = value.completed;
      if (view === 'logs' && data.projectionState.state === 'failed' && !value.truncated) { data.stopReason = 'projection_failed'; break; }
      if (data.completed) { data.stopReason = 'completed'; break; }
      if (data.stats.sourceBytes >= maxBytes || data.stats.events >= maxEvents) { data.stopReason = 'limit'; break; }
      if (data.stats.pages >= 256) { data.stopReason = 'page_limit'; break; }
      if ((!duration && !value.truncated) || (duration && performance.now() >= deadline)) break;
      if (view === 'logs' && !value.truncated) await delay(Math.min(250, Math.max(0, deadline - performance.now())), undefined, { signal });
    } while (!duration ? data.hasMore : performance.now() < deadline);
  } catch (error) {
    // Never hide an eviction, identity change or cancellation behind a successful partial capture.
    error.details = { ...error.details, sessionId: input.sessionId, projectionId: input.projectionId,
      serverInstanceId: input.serverInstanceId, resumeFromCursor: input.cursor || null, partialDataReturned: false,
      observedBytes: data.stats.sourceBytes, observedEvents: data.stats.events };
    throw error;
  }
  data.stats.elapsedMs = Math.ceil(performance.now() - started);
  return result();
}
module.exports = { capture, CAPTURE_LIMITS };
