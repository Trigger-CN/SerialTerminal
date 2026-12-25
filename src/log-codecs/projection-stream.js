'use strict';

const path = require('node:path');
const { PIGWEED_CODEC_ID } = require('./config');

const PROJECTION_LIMITS = Object.freeze({ eventBytes: 65536, records: 4096 });
const id = value => typeof value === 'string' && /^[\w.-]{1,128}$/.test(value) ? value : null;
const decimal = value => typeof value === 'string' && /^(0|[1-9]\d{0,99})$/.test(value);
const code = value => typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(value) ? value : 'DECODE_WARNING';
const range = value => value && decimal(value.start) && decimal(value.end) && BigInt(value.start) <= BigInt(value.end)
  ? { start: value.start, end: value.end } : null;
function freeze(value) {
  if (value && typeof value === 'object') { for (const item of Object.values(value)) freeze(item); Object.freeze(value); }
  return value;
}
function resourceSummary(prepared, ready) {
  return Object.entries(prepared?.resources || {}).slice(0, 16).flatMap(([key, resource]) => {
    if (!id(key) || !/^[a-f0-9]{64}$/.test(resource.sha256 || '') || !id(resource.format)) return [];
    const checked = ready?.resources?.find(item => item.key === key);
    return [{ key, format: resource.format, sha256: resource.sha256,
      validation: checked?.validation === 'valid' && checked.sha256 === resource.sha256 ? 'valid' : 'unknown' }];
  });
}
function recordProjection(record, recordIndex, codecId) {
  const result = { recordIndex, message: record.message, ending: record.ending };
  for (const key of ['level', 'module']) if (typeof record[key] === 'string') result[key] = record[key];
  if (typeof record.file === 'string' && record.file) {
    const file = path.win32.basename(path.posix.basename(record.file));
    if (file && file !== '.' && file !== '..') result.sourceLocation = { file };
  }
  if (Number.isSafeInteger(record.line) && record.line >= 0) result.sourceLocation = { ...result.sourceLocation, line: record.line };
  if (codecId === PIGWEED_CODEC_ID && record.attributes?.pigweed) {
    const input = record.attributes.pigweed, pigweed = {};
    if (Number.isSafeInteger(input.flags) && input.flags >= 0 && input.flags <= 0xffffffff) pigweed.flags = input.flags;
    if (typeof input.token === 'string' && /^[a-f0-9]{8}$/.test(input.token)) pigweed.token = input.token;
    if (Object.keys(pigweed).length) result.attributes = { pigweed };
  }
  return result;
}

// One stream observes an existing decoder. It never starts workers or retains RX bodies.
class ProjectionStream {
  constructor({ onEvent, now = () => Date.now() }) {
    this.onEvent = onEvent; this.now = now; this.sessionId = null; this.current = null; this.latest = null;
  }
  bind(sessionId) {
    if (!id(sessionId)) throw new TypeError('A public serial session ID is required');
    if (this.sessionId && this.sessionId !== sessionId) throw new Error('Projection stream is already bound');
    if (this.sessionId) return;
    this.sessionId = sessionId;
    if (this.latest) this.state(this.latest);
  }
  emit(fields, receivedAt = this.now()) {
    const current = this.current;
    if (!this.sessionId || !current || current.completed) return;
    const event = { schemaVersion: 1, sessionId: this.sessionId, projectionId: current.id,
      eventSeq: String(++current.seq), runId: current.runId, receivedAt, ...fields };
    if (Buffer.byteLength(JSON.stringify(event)) > PROJECTION_LIMITS.eventBytes) {
      const sourceRange = range(fields.sourceRange);
      for (const key of Object.keys(event)) if (!['schemaVersion', 'sessionId', 'projectionId', 'eventSeq', 'runId', 'receivedAt'].includes(key)) delete event[key];
      Object.assign(event, { kind: 'diagnostic', origin: 'host', code: 'PROJECTION_EVENT_TOO_LARGE',
        ...(sourceRange ? { sourceRange } : {}) });
    }
    this.onEvent(freeze(event));
  }
  state(input) {
    this.latest = input;
    if (!this.sessionId || !id(input.projectionId)) return;
    if (this.current?.id !== input.projectionId) {
      this.complete('switch', input.projectionId);
      this.current = { id: input.projectionId, seq: 0n, runId: null, codecId: id(input.codecId), completed: false,
        resources: [], firmwareMatch: 'unknown' };
    }
    const current = this.current;
    if (current.completed) return;
    if (id(input.runId)) current.runId = input.runId;
    if (input.prepared) {
      current.resources = resourceSummary(input.prepared, input.ready);
      current.adapterVersion = id(input.ready?.adapterVersion);
    }
    // Resource validation alone is not evidence of the running device's firmware identity.
    if ((input.firmwareMatch || input.ready?.firmwareMatch)?.status === 'mismatched') current.firmwareMatch = 'mismatched';
    if (!['ready', 'draining', 'failed', 'fallback', 'completed'].includes(input.state)) return;
    this.emit({ kind: 'codec-state', origin: 'host', state: input.state, codecId: current.codecId,
      ...(current.adapterVersion ? { adapterVersion: current.adapterVersion } : {}),
      resources: current.resources, firmwareMatch: { status: current.firmwareMatch } });
    if (input.state === 'completed') current.completed = true;
  }
  complete(reason, nextProjectionId) {
    if (!this.current || this.current.completed) return;
    this.emit({ kind: 'codec-state', origin: 'host', state: 'completed', reason,
      ...(id(nextProjectionId) ? { nextProjectionId } : {}) });
    this.current.completed = true;
  }
  accept(events) {
    for (const input of events) {
      if (!this.sessionId || !this.current || this.current.completed || input.projectionId !== this.current.id) continue;
      if (id(input.runId)) this.current.runId = input.runId;
      const sourceRange = range(input.sourceRange);
      const evidence = sourceRange ? { sourceRange } : {};
      if (input.sourceSessionId === this.sessionId && decimal(input.sourceSeqRange?.first) && decimal(input.sourceSeqRange?.last)
          && BigInt(input.sourceSeqRange.first) <= BigInt(input.sourceSeqRange.last)) evidence.sourceSeqRange = { first: input.sourceSeqRange.first, last: input.sourceSeqRange.last };
      const receivedAt = Number.isSafeInteger(input.receivedAt) && input.receivedAt >= 0 ? input.receivedAt : this.now();
      if (input.kind === 'raw' || input.kind === 'records') {
        if (input.sourceSessionId !== this.sessionId || !sourceRange || !evidence.sourceSeqRange) {
          this.emit({ kind: 'diagnostic', origin: 'host', code: 'PROJECTION_SOURCE_INVALID' }, receivedAt); continue;
        }
        if (input.kind === 'raw') this.emit({ kind: 'raw-span', origin: 'device', ...evidence,
          reason: input.reason === 'decode-fallback' || this.latest?.state === 'fallback' ? 'decode-fallback' : 'unrecognized' }, receivedAt);
        else if (input.records.length > PROJECTION_LIMITS.records) this.emit({ kind: 'diagnostic', origin: 'host',
          code: 'PROJECTION_EVENT_TOO_LARGE', ...evidence }, receivedAt);
        else this.emit({ kind: 'log', origin: 'device', ...evidence,
          records: input.records.map((record, index) => recordProjection(record, index, this.current.codecId)) }, receivedAt);
      } else if (input.kind === 'diagnostic') this.emit({ kind: 'diagnostic', origin: 'host', code: code(input.code) }, receivedAt);
      else if (['boundary', 'run-boundary'].includes(input.kind)) {
        this.emit({ kind: 'codec-boundary', origin: 'host', ...evidence,
          reason: input.kind === 'run-boundary' ? 'offset-limit' : input.reason === 'switch' ? 'switch' : 'disconnect',
          ...(id(input.previousRunId) ? { previousRunId: input.previousRunId } : {}),
          ...(id(input.nextRunId) ? { nextRunId: input.nextRunId } : {}),
          ...(id(input.nextProjectionId) ? { nextProjectionId: input.nextProjectionId } : {}) }, receivedAt);
        if (input.reason === 'switch') this.complete('switch', input.nextProjectionId);
        if (id(input.nextRunId)) this.current.runId = input.nextRunId;
      }
    }
  }
}
module.exports = { ProjectionStream, PROJECTION_LIMITS };
