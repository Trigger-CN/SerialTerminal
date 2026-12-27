'use strict';

const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { apiError, integer } = require('./api-contract');

const AUDIT_LIMITS = Object.freeze({ events: 4096, totalBytes: 2 * 1024 * 1024, eventBytes: 4096,
  retentionMs: 600000, cursors: 256, cursorRetentionMs: 600000, pageEvents: 100, maxPageEvents: 256, pageBytes: 65536 });
const TYPES = new Set(['service', 'request', 'control', 'operation', 'write', 'management']);
const ACTIONS = new Set(['started', 'stopped', 'acquire', 'renew', 'release', 'cancel', 'write', 'wait-for', 'exchange', 'open', 'close', 'configure',
  'acquired', 'renewed', 'released', 'expired', 'taken-local', 'automation-paused', 'automation-resumed', 'disconnected', 'service-stopped']);
const TEXT = { requestId: /^[\w-]{1,100}$/, operationId: /^[\w-]{1,100}$/, sessionId: /^[\w-]{1,100}$/,
  groupId: /^[^\x00-\x1f\x7f]{1,256}$/, generation: /^\d{1,100}$/, payloadSha256: /^[a-f0-9]{64}$/,
  code: /^[A-Z][A-Z0-9_]{0,63}$/ };
const ENUMS = { principal: ['shared-token', 'local', 'system'], state: ['accepted', 'running', 'succeeded', 'failed', 'cancelled', 'indeterminate'],
  writeStage: ['not_submitted', 'submitted', 'write_callback', 'drained'], outcome: ['accepted', 'replayed', 'rejected', 'settled'], mode: ['local', 'remote'] };

class AuditJournal {
  constructor({ limits = {}, now = () => performance.now(), wallNow = () => Date.now() } = {}) {
    this.limits = { ...AUDIT_LIMITS, ...limits }; this.now = now; this.wallNow = wallNow;
    this.events = []; this.cursors = new Map(); this.bytes = 0; this.seq = 0n;
  }
  prune() {
    const now = this.now();
    while (this.events.length && (now - this.events[0].time >= this.limits.retentionMs ||
      this.events.length > this.limits.events || this.bytes > this.limits.totalBytes)) this.bytes -= this.events.shift().bytes;
    for (const [key, cursor] of this.cursors) if (now - cursor.time >= this.limits.cursorRetentionMs) this.cursors.delete(key);
  }
  append(type, input = {}) {
    if (!TYPES.has(type)) return;
    // Copy an explicit scalar allowlist. Never retain bodies, RX, lease secrets or arbitrary error messages.
    const event = { seq: String(this.seq + 1n), receivedAt: this.wallNow(), type };
    if (ACTIONS.has(input.action)) event.action = input.action;
    for (const [key, pattern] of Object.entries(TEXT)) if (typeof input[key] === 'string' && pattern.test(input[key])) event[key] = input[key];
    for (const [key, values] of Object.entries(ENUMS)) if (values.includes(input[key])) event[key] = input[key];
    for (const key of ['payloadBytes', 'bytesWritten', 'responseBytes']) {
      if (Number.isSafeInteger(input[key]) && input[key] >= 0) event[key] = input[key];
      else if (key === 'bytesWritten' && input[key] === null) event[key] = null;
    }
    for (const key of ['executionUnknown', 'automationPaused', 'operationTerminal']) if (typeof input[key] === 'boolean') event[key] = input[key];
    const bytes = Buffer.byteLength(JSON.stringify(event));
    if (bytes > this.limits.eventBytes) return;
    this.seq++;
    this.events.push({ event: Object.freeze(event), seq: this.seq, bytes, time: this.now() }); this.bytes += bytes; this.prune();
  }
  checkpoint(offset) {
    this.prune();
    while (this.cursors.size >= this.limits.cursors) this.cursors.delete(this.cursors.keys().next().value);
    const key = randomUUID(); this.cursors.set(key, { offset, time: this.now() }); return key;
  }
  read(input = {}) {
    if (Object.keys(input).some(key => !['start', 'cursor', 'maxEvents'].includes(key)) ||
      (input.start !== undefined && !['now', 'earliest'].includes(input.start)) ||
      (input.cursor !== undefined && (typeof input.cursor !== 'string' || !input.cursor || input.start !== undefined))) throw apiError('INVALID_ARGUMENT', 'Invalid audit read parameters');
    const maxEvents = integer(input.maxEvents, this.limits.pageEvents, 1, this.limits.maxPageEvents, 'maxEvents');
    this.prune();
    const first = this.events[0]?.seq ?? this.seq + 1n;
    let offset = input.start === 'earliest' ? first - 1n : this.seq;
    if (input.cursor !== undefined) {
      const cursor = this.cursors.get(input.cursor);
      if (!cursor) throw apiError('CURSOR_INVALID', 'Audit cursor expired or belongs to another API instance');
      offset = cursor.offset;
      if (offset < first - 1n) throw apiError('AUDIT_GAP', 'Audit events were evicted', 410, { earliestCursor: this.checkpoint(first - 1n) });
    }
    const result = { events: [], nextCursor: '', truncated: false };
    // Reserve bounded envelope/checkpoint space before adding complete events.
    let size = 256;
    for (const entry of this.events) {
      if (entry.seq <= offset) continue;
      if (result.events.length >= maxEvents || size + entry.bytes + 1 > this.limits.pageBytes) break;
      result.events.push(entry.event); size += entry.bytes + 1; offset = entry.seq;
    }
    result.nextCursor = this.checkpoint(offset); result.truncated = offset < this.seq;
    return result;
  }
}
module.exports = { AuditJournal, AUDIT_LIMITS };
