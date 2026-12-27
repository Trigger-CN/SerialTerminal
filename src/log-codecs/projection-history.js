'use strict';

const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { apiError, integer } = require('../remote/api-contract');
const { PROJECTION_LIMITS } = require('./projection-stream');

const POLICY_VERSION = 1;
const HISTORY_LIMITS = Object.freeze({ projections: 128, projectionBytes: 2 * 1024 * 1024, projectionEvents: 8192,
  totalBytes: 16 * 1024 * 1024, totalEvents: 65536, retentionMs: 600000, closedRetentionMs: 600000,
  cursors: 256, cursorRetentionMs: 600000, pageEvents: 100, maxPageEvents: 256,
  resultBytes: 131072, minResultBytes: 1024, maxResultBytes: 1048576 });
const validId = value => typeof value === 'string' && /^[\w.-]{1,128}$/.test(value);
function freeze(value) {
  if (value && typeof value === 'object') { for (const item of Object.values(value)) freeze(item); Object.freeze(value); }
  return value;
}

// Receives only ProjectionStream's stable events, never plugin wire JSON or GUI output.
class ProjectionHistory {
  constructor({ limits = {}, now = () => performance.now() } = {}) {
    this.limits = { ...HISTORY_LIMITS, ...limits }; this.now = now;
    this.projections = new Map(); this.bytes = 0; this.events = 0; this.order = 0n;
    this.reader = new ProjectionReader(this); this.cursors = this.reader.cursors;
  }
  dropFirst(projection) {
    const entry = projection.entries.shift();
    if (entry) { projection.bytes -= entry.bytes; this.bytes -= entry.bytes; this.events--; }
  }
  remove(id) {
    const projection = this.projections.get(id);
    if (!projection) return;
    this.bytes -= projection.bytes; this.events -= projection.entries.length; this.projections.delete(id);
    for (const [key, cursor] of this.cursors) if (cursor.projectionId === id) this.cursors.delete(key);
  }
  prune() {
    const now = this.now();
    for (const [id, projection] of this.projections) {
      if (projection.closedAt !== null && now - projection.closedAt >= this.limits.closedRetentionMs) { this.remove(id); continue; }
      while (projection.entries.length && now - projection.entries[0].time >= this.limits.retentionMs) this.dropFirst(projection);
    }
    this.reader.prune();
  }
  append(input) {
    if (!input || input.schemaVersion !== 1 || !validId(input.sessionId) || !validId(input.projectionId)
        || typeof input.eventSeq !== 'string' || !/^[1-9]\d{0,99}$/.test(input.eventSeq)) throw apiError('INVALID_ARGUMENT', 'A stable projection event is required');
    const encoded = JSON.stringify(input), bytes = Buffer.byteLength(encoded);
    if (bytes > PROJECTION_LIMITS.eventBytes) throw apiError('PROJECTION_EVENT_TOO_LARGE', 'Stable event exceeds its budget', 413);
    this.prune();
    let projection = this.projections.get(input.projectionId);
    const seq = BigInt(input.eventSeq);
    if (projection && (projection.sessionId !== input.sessionId || seq <= projection.seq)) throw apiError('INVALID_ARGUMENT', 'Projection identity or event order changed');
    if (projection?.state === 'completed') return;
    if (!projection) {
      // Evicted/expired projections stay unavailable when their later events arrive.
      if (seq !== 1n) return;
      while (this.projections.size >= this.limits.projections) {
        const old = [...this.projections.values()].find(item => item.closedAt !== null) || this.projections.values().next().value;
        this.remove(old.id);
      }
      projection = { id: input.projectionId, sessionId: input.sessionId, seq: 0n, entries: [], bytes: 0,
        state: 'ready', closedAt: null, codecId: null, nextProjectionId: null };
      this.projections.set(projection.id, projection);
    }
    const event = freeze(JSON.parse(encoded));
    projection.seq = seq;
    if (event.kind === 'codec-state') {
      projection.state = event.state;
      if (event.codecId) projection.codecId = event.codecId;
      if (validId(event.nextProjectionId)) projection.nextProjectionId = event.nextProjectionId;
      if (['completed', 'failed'].includes(event.state)) projection.closedAt ??= this.now();
    }
    projection.entries.push({ event, seq, bytes, time: this.now(), order: ++this.order });
    projection.bytes += bytes; this.bytes += bytes; this.events++;
    while (projection.bytes > this.limits.projectionBytes || projection.entries.length > this.limits.projectionEvents) this.dropFirst(projection);
    while (this.bytes > this.limits.totalBytes || this.events > this.limits.totalEvents) {
      let oldest;
      for (const candidate of this.projections.values()) if (candidate.entries.length && (!oldest || candidate.entries[0].order < oldest.entries[0].order)) oldest = candidate;
      if (!oldest) break;
      this.dropFirst(oldest);
    }
  }
  get(sessionId, projectionId) {
    this.prune();
    const projection = this.projections.get(projectionId);
    if (!projection || projection.sessionId !== sessionId) throw apiError('PROJECTION_NOT_FOUND', 'Projection history is unavailable', 404);
    return projection;
  }
  describe(projection) {
    return { sessionId: projection.sessionId, projectionId: projection.id, policyVersion: POLICY_VERSION,
      codecId: projection.codecId, state: projection.state, eventSeq: String(projection.seq),
      earliestEventSeq: String(projection.entries[0]?.seq ?? projection.seq + 1n),
      ...(projection.nextProjectionId ? { nextProjectionId: projection.nextProjectionId } : {}) };
  }
  list(sessionId) {
    this.prune();
    return [...this.projections.values()].filter(item => item.sessionId === sessionId).map(item => this.describe(item));
  }
  checkpoint(projection, offset, key) { return this.reader.checkpoint(projection, offset, key); }
  clearCursors() { this.reader.clear(); }
  clear() { this.projections.clear(); this.reader.clear(); this.bytes = 0; this.events = 0; }
  read(sessionId, projectionId, input, meta) { return this.reader.read(sessionId, projectionId, input, meta); }
}

// Each API instance has its own checkpoints and a fixed set of locally approved projections.
class ProjectionReader {
  constructor(history, publications) {
    this.history = history; this.limits = history.limits; this.cursors = new Map();
    this.publications = publications === undefined ? null : new Map(publications.map(item => [item.projectionId, item.sessionId]));
  }
  allowed(sessionId, projectionId) { return this.publications === null || this.publications.get(projectionId) === sessionId; }
  prune() {
    for (const [key, cursor] of this.cursors) if (!this.history.projections.has(cursor.projectionId)
        || this.history.now() - cursor.time >= this.limits.cursorRetentionMs) this.cursors.delete(key);
  }
  clear() { this.cursors.clear(); }
  project(value, sessionId) {
    if (!value.nextProjectionId || this.allowed(sessionId, value.nextProjectionId)) return value;
    const { nextProjectionId, ...safe } = value;
    return freeze(safe);
  }
  describe(projection) { return this.project(this.history.describe(projection), projection.sessionId); }
  list(sessionId) {
    return this.history.list(sessionId).filter(item => this.allowed(sessionId, item.projectionId)).map(item => this.project(item, sessionId));
  }
  get(sessionId, projectionId) {
    if (!this.allowed(sessionId, projectionId)) throw apiError('PROJECTION_NOT_FOUND', 'Projection history is unavailable', 404);
    return this.history.get(sessionId, projectionId);
  }
  checkpoint(projection, offset, key = randomUUID()) {
    this.prune();
    while (this.cursors.size >= this.limits.cursors) this.cursors.delete(this.cursors.keys().next().value);
    this.cursors.set(key, { sessionId: projection.sessionId, projectionId: projection.id, policyVersion: POLICY_VERSION, offset, time: this.history.now() });
    return key;
  }
  read(sessionId, projectionId, input = {}, meta = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['start', 'cursor', 'maxEvents', 'maxResultBytes'].includes(key))
        || (input.start !== undefined && !['now', 'earliest'].includes(input.start))
        || (input.cursor !== undefined && (typeof input.cursor !== 'string' || !input.cursor || input.start !== undefined))) throw apiError('INVALID_ARGUMENT', 'Invalid projection read parameters');
    const maxEvents = integer(input.maxEvents, this.limits.pageEvents, 1, this.limits.maxPageEvents, 'maxEvents');
    const maxResultBytes = integer(input.maxResultBytes, this.limits.resultBytes, this.limits.minResultBytes, this.limits.maxResultBytes, 'maxResultBytes');
    this.history.prune(); this.prune();
    const projection = this.get(sessionId, projectionId), first = projection.entries[0]?.seq ?? projection.seq + 1n;
    let offset = input.start === 'earliest' ? first - 1n : projection.seq;
    if (input.cursor !== undefined) {
      const cursor = this.cursors.get(input.cursor);
      if (!cursor || cursor.sessionId !== sessionId || cursor.projectionId !== projectionId || cursor.policyVersion !== POLICY_VERSION) throw apiError('CURSOR_INVALID', 'Projection cursor expired or belongs to another session/projection/policy');
      offset = cursor.offset;
      if (offset < first - 1n) throw apiError('PROJECTION_GAP', 'Projection events were evicted', 410, { earliestCursor: this.checkpoint(projection, first - 1n) });
    }
    const key = randomUUID();
    const data = { sessionId, projectionId, policyVersion: POLICY_VERSION, view: 'logs', events: [],
      projectionState: this.describe(projection), nextCursor: key, truncated: false, completed: false };
    const result = { ok: true, data, meta };
    const baseSize = Buffer.byteLength(JSON.stringify(result));
    let eventBytes = 0;
    for (const entry of projection.entries) {
      if (entry.seq <= offset) continue;
      if (data.events.length >= maxEvents) break;
      if (entry.event.kind === 'diagnostic' && entry.event.code === 'PROJECTION_EVENT_TOO_LARGE') {
        if (data.events.length) break;
        throw apiError('PROJECTION_EVENT_TOO_LARGE', 'A decoded unit exceeded the stable event budget', 413, {
          eventSeq: entry.event.eventSeq, ...(entry.event.sourceRange ? { sourceRange: entry.event.sourceRange } : {}),
          nextCursor: this.checkpoint(projection, entry.seq) });
      }
      const event = this.project(entry.event, sessionId);
      const addedBytes = (event === entry.event ? entry.bytes : Buffer.byteLength(JSON.stringify(event))) + (data.events.length ? 1 : 0);
      // JSON true is one byte shorter than false; account for the final page flags.
      const nextSize = baseSize + eventBytes + addedBytes - Number(entry.seq < projection.seq)
        - Number(projection.state === 'completed' && entry.seq === projection.seq);
      if (nextSize > maxResultBytes) {
        if (!data.events.length) throw apiError('RESULT_TOO_LARGE', 'A complete projection event does not fit maxResultBytes', 413,
          { eventSeq: entry.event.eventSeq, ...(entry.event.sourceRange ? { sourceRange: entry.event.sourceRange } : {}) });
        break;
      }
      data.events.push(event); eventBytes += addedBytes; offset = entry.seq;
    }
    data.truncated = offset < projection.seq; data.completed = projection.state === 'completed' && offset === projection.seq;
    if (baseSize + eventBytes - Number(data.truncated) - Number(data.completed) > maxResultBytes)
      throw apiError('RESULT_TOO_LARGE', 'Projection response metadata exceeds maxResultBytes', 413);
    this.checkpoint(projection, offset, key);
    return result;
  }
}
module.exports = { ProjectionHistory, ProjectionReader, HISTORY_LIMITS, POLICY_VERSION };
