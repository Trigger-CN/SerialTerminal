'use strict';

const { randomUUID, createHash } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const iconv = require('iconv-lite');
const { buildSerialWriteBuffer, parseHexInput } = require('../serial/serial-codec');
const { apiError, integer, ENCODINGS } = require('./api-contract');

const OP_LIMITS = Object.freeze({ operations: 1000, retentionMs: 600000, maxPayloadBytes: 65536,
  maxResponseBytes: 65536, totalResponseBytes: 8 * 1024 * 1024, maxTimeoutMs: 60000, active: 32 });
function fields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key))) throw apiError('INVALID_ARGUMENT', 'Unexpected operation fields');
}
function payloadBytes(payload) {
  fields(payload, ['type', 'text', 'encoding', 'newline', 'hex', 'base64']);
  let built;
  if (payload.type === 'text') {
    fields(payload, ['type', 'text', 'encoding', 'newline']);
    if (!['none', 'cr', 'lf', 'crlf'].includes(payload.newline || 'none') || !ENCODINGS.has(payload.encoding || 'utf8') || typeof payload.text !== 'string') throw apiError('INVALID_ARGUMENT', 'Invalid text payload');
    const suffix = { none: '', cr: '\r', lf: '\n', crlf: '\r\n' }[payload.newline || 'none'];
    // No GUI defaults or terminal-enter rewriting on this path.
    built = buildSerialWriteBuffer({ mode: 'text', content: payload.text + suffix, encoding: payload.encoding || 'utf8' }, { maxBytes: OP_LIMITS.maxPayloadBytes });
  } else if (payload.type === 'hex') {
    fields(payload, ['type', 'hex']);
    built = parseHexInput(payload.hex, { maxBytes: OP_LIMITS.maxPayloadBytes });
  } else if (payload.type === 'bytes') {
    fields(payload, ['type', 'base64']);
    if (typeof payload.base64 !== 'string' || !payload.base64 || payload.base64.length > 87384 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(payload.base64)) throw apiError('INVALID_ARGUMENT', 'Canonical base64 required');
    const bytes = Buffer.from(payload.base64, 'base64');
    if (bytes.toString('base64') !== payload.base64) throw apiError('INVALID_ARGUMENT', 'Canonical base64 required');
    built = { ok: true, bytes };
  } else throw apiError('INVALID_ARGUMENT', 'Payload type must be text, hex or bytes');
  if (!built.ok) throw apiError(built.code, built.message, built.code === 'PAYLOAD_TOO_LARGE' ? 413 : 400);
  if (!built.bytes.length || built.bytes.length > OP_LIMITS.maxPayloadBytes) throw apiError('PAYLOAD_TOO_LARGE', 'Payload must contain 1–65536 bytes', 413);
  return built.bytes;
}
function normalize(kind, body) {
  fields(body, kind === 'write' ? ['leaseId', 'payload', 'timeoutMs'] : kind === 'exchange' ? ['leaseId', 'payload', 'waitFor', 'maxResponseBytes'] : ['cursor', 'waitFor', 'maxResponseBytes']);
  const bytes = kind === 'wait-for' ? null : payloadBytes(body.payload);
  if (bytes && (typeof body.leaseId !== 'string' || !/^[\w-]+$/.test(body.leaseId))) throw apiError('INVALID_ARGUMENT', 'leaseId is required');
  let match;
  if (kind !== 'write') {
    fields(body.waitFor, ['type', 'value', 'encoding', 'timeoutMs']);
    const w = body.waitFor;
    if (typeof w.value !== 'string' || !w.value || Buffer.byteLength(w.value) > 4096) throw apiError('INVALID_ARGUMENT', 'Match value must contain 1–4096 bytes');
    if (w.type === 'text') {
      if (!ENCODINGS.has(w.encoding || 'utf8')) throw apiError('INVALID_ARGUMENT', 'Unsupported match encoding');
      match = { type: 'text', value: w.value, encoding: w.encoding || 'utf8' };
    } else if (w.type === 'bytesHex' && w.encoding === undefined) {
      const parsed = parseHexInput(w.value, { maxBytes: 4096 });
      if (!parsed.ok) throw apiError('INVALID_ARGUMENT', 'Invalid bytesHex matcher');
      match = { type: 'bytesHex', value: parsed.bytes.toString('hex') };
    } else throw apiError('INVALID_ARGUMENT', 'Supported match types: text, bytesHex');
  }
  if (kind === 'wait-for' && (typeof body.cursor !== 'string' || !body.cursor)) throw apiError('INVALID_ARGUMENT', 'wait-for requires an explicit raw cursor');
  return { kind, leaseId: body.leaseId, bytes, match, cursor: body.cursor,
    timeoutMs: integer(kind === 'write' ? body.timeoutMs : body.waitFor.timeoutMs, 5000, 1, OP_LIMITS.maxTimeoutMs, 'timeoutMs'),
    maxResponseBytes: kind === 'write' ? 0 : integer(body.maxResponseBytes, 65536, 1, OP_LIMITS.maxResponseBytes, 'maxResponseBytes') };
}
class OperationService {
  constructor({ history, control, owner, audit, limits = {}, now = () => performance.now() }) {
    this.history = history; this.control = control; this.owner = owner; this.audit = audit; this.now = now;
    this.limits = { ...OP_LIMITS, ...limits }; this.operations = new Map(); this.requests = new Map(); this.active = new Map(); this.reserved = 0;
    this.unsubscribeRX = history.subscribe(event => this.receive(event));
    this.unsubscribeControl = control?.subscribe(groupId => {
      for (const op of [...this.active.values()]) if (op.groupId === groupId && op.input.leaseId) {
        try { control.validateRemote(groupId, op.sessionId, op.input.leaseId, owner); }
        catch { this.finish(op, op.writeStage === 'not_submitted' ? 'failed' : 'indeterminate', 'CONTROL_LOST'); }
      }
    });
  }
  prune() {
    for (const [id, op] of this.operations) if (op.terminal && this.now() - op.finishedAt >= this.limits.retentionMs) {
      this.operations.delete(id); this.requests.delete(op.requestId); this.reserved -= op.input.maxResponseBytes;
    }
  }
  get(id) {
    this.prune();
    const op = this.operations.get(id);
    if (!op) throw apiError('OPERATION_NOT_FOUND', 'Operation unavailable; execution must not be assumed absent', 404);
    return op;
  }
  byRequest(id) {
    this.prune();
    const opId = this.requests.get(id);
    if (!opId) throw apiError('RESULT_EXPIRED', 'No retained request result; do not replay automatically', 410);
    return this.snapshot(this.get(opId));
  }
  snapshot(op) {
    return { operationId: op.id, requestId: op.requestId, sessionId: op.sessionId, kind: op.input.kind, state: op.state,
      terminal: op.terminal, writeStage: op.writeStage, bytesWritten: op.bytesWritten, payloadBytes: op.input.bytes?.length || 0,
      payloadSha256: op.digest, createdAt: op.createdAt, ...(op.completedAt ? { completedAt: op.completedAt } : {}),
      completionReason: op.reason || null, executionUnknown: op.writeStage !== 'not_submitted' && op.state !== 'succeeded',
      response: { base64: op.response.subarray(0, op.responseBytes).toString('base64'), byteLength: op.responseBytes, truncated: op.reason === 'OUTPUT_LIMIT' },
      startCursor: op.startCursor, endCursor: op.endCursor || null, matched: op.matched,
      ...(op.reason && op.state !== 'succeeded' ? { error: { code: op.reason, message: 'Operation ended: ' + op.reason } } : {}) };
  }
  record(op, type = 'operation', evidence = {}) {
    this.audit?.append(type, { principal: 'shared-token', groupId: op.groupId, sessionId: op.sessionId,
      requestId: op.requestId, operationId: op.id, action: op.input.kind, state: op.state,
      writeStage: op.writeStage, bytesWritten: op.bytesWritten, payloadBytes: op.input.bytes?.length || 0,
      payloadSha256: op.digest, responseBytes: op.responseBytes, operationTerminal: op.terminal,
      executionUnknown: op.writeStage !== 'not_submitted' && op.state !== 'succeeded', ...evidence });
  }
  submit(session, kind, body, requestId) {
    this.prune();
    const input = normalize(kind, body);
    const digest = input.bytes ? createHash('sha256').update(input.bytes).digest('hex') : null;
    const signature = JSON.stringify([session.id, kind, input.leaseId, digest, input.match, input.cursor, input.timeoutMs, input.maxResponseBytes]);
    const prior = this.requests.get(requestId);
    if (prior) {
      const op = this.get(prior);
      if (op.signature !== signature) throw apiError('IDEMPOTENCY_CONFLICT', 'Request key has different operation input', 409);
      return this.snapshot(op);
    }
    if (!session.connected) throw apiError('STALE_SESSION', 'Cannot create operations on an ended connection', 409);
    if (this.active.has(session.id)) throw apiError('BUSY', 'Session has an active operation', 409);
    if (this.operations.size >= this.limits.operations || this.active.size >= this.limits.active || this.reserved + input.maxResponseBytes > this.limits.totalResponseBytes) throw apiError('CAPACITY_EXCEEDED', 'Operation retention budget is full', 429);
    if (input.leaseId) this.control.validateRemote(session.groupId, session.id, input.leaseId, this.owner);
    let offset = session.end;
    if (kind === 'wait-for') {
      const cursor = this.history.cursors.get(input.cursor);
      if (!cursor || cursor.sessionId !== session.id || cursor.view !== 'raw') throw apiError('CURSOR_INVALID', 'wait-for requires a retained raw cursor for this session');
      offset = cursor.offset;
      if (offset < (session.records[0]?.start ?? session.end)) throw apiError('HISTORY_GAP', 'Wait start was evicted', 410);
    }
    const op = { id: randomUUID(), requestId, sessionId: session.id, groupId: session.groupId, signature, input, digest,
      createdAt: Date.now(), state: 'accepted', terminal: false, writeStage: 'not_submitted', bytesWritten: null,
      response: Buffer.alloc(input.maxResponseBytes), responseBytes: 0, offset, matched: false, tail: input.match?.type === 'bytesHex' ? Buffer.alloc(0) : '',
      decoder: input.match?.type === 'text' ? iconv.getDecoder(input.match.encoding) : null, controller: new AbortController() };
    op.startCursor = this.history.cursor({ sessionId: session.id, view: 'raw', encoding: 'utf8', offset, pending: Buffer.alloc(0) });
    this.operations.set(op.id, op); this.requests.set(requestId, op.id); this.active.set(session.id, op); this.reserved += input.maxResponseBytes;
    this.record(op);
    op.timer = setTimeout(() => this.finish(op, 'failed', 'TIMEOUT'), input.timeoutMs);
    // Registering active precedes both history replay and TX, including synchronous RX from port.write.
    queueMicrotask(() => this.run(op));
    return this.snapshot(op);
  }
  run(op) {
    if (op.terminal) return;
    op.state = 'running';
    this.record(op);
    try {
      const session = this.history.get(op.sessionId);
      if (!session.connected) { this.finish(op, 'failed', 'SESSION_ENDED'); return; }
      if (op.input.match) {
        if (op.offset < (session.records[0]?.start ?? session.end)) { this.finish(op, 'failed', 'HISTORY_GAP'); return; }
        for (const record of session.records) { if (op.terminal) break; this.consume(op, record); }
        if (op.terminal || op.input.kind === 'wait-for') return;
      }
      let writeStage = 'not_submitted', bytesWritten = null;
      this.control.writeRemote({ groupId: op.groupId, sessionId: op.sessionId, leaseId: op.input.leaseId, owner: this.owner,
        signal: op.controller.signal, onStage: stage => {
          writeStage = stage;
          if (stage !== 'submitted') bytesWritten = op.input.bytes.length;
          this.record(op, 'write', { writeStage, bytesWritten, executionUnknown: true });
          if (op.terminal) return;
          op.writeStage = stage;
          if (stage === 'write_callback' || stage === 'drained') op.bytesWritten = op.input.bytes.length;
        } }, op.input.bytes).then(result => {
        this.record(op, 'write', { outcome: 'settled', writeStage, bytesWritten,
          ...(result.ok ? {} : { code: result.code }), executionUnknown: Boolean(result.executionUnknown) });
        if (op.terminal) return;
        if (!result.ok) this.finish(op, result.executionUnknown ? 'indeterminate' : 'failed', result.code);
        else { op.writeDone = true; if (op.input.kind === 'write' || op.matched) this.finish(op, 'succeeded', op.matched ? 'matched' : 'drained'); }
      }).catch(() => this.finish(op, op.writeStage === 'not_submitted' ? 'failed' : 'indeterminate', 'SERIAL_WRITE_FAILED'));
    } catch (error) { this.finish(op, 'failed', error.code || 'INTERNAL_ERROR'); }
  }
  receive(event) {
    const op = this.active.get(event.sessionId);
    if (!op || op.terminal) return;
    if (event.type === 'rx') { if (op.state !== 'accepted') this.consume(op, event.record); }
    else this.finish(op, op.writeStage === 'not_submitted' ? 'failed' : 'indeterminate', 'SESSION_ENDED');
  }
  consume(op, record) {
    if (!op.input.match || op.matched || op.terminal || record.end <= op.offset) return;
    if (record.start > op.offset) { this.finish(op, 'failed', 'HISTORY_GAP'); return; }
    const available = op.input.maxResponseBytes - op.responseBytes;
    const bytes = record.bytes.subarray(Number(op.offset - record.start), Number(op.offset - record.start) + available);
    bytes.copy(op.response, op.responseBytes); op.responseBytes += bytes.length; op.offset += BigInt(bytes.length);
    if (op.decoder) {
      const text = op.tail + op.decoder.write(bytes); op.matched = text.includes(op.input.match.value);
      op.tail = op.input.match.value.length > 1 ? text.slice(-(op.input.match.value.length - 1)) : '';
    } else {
      const needle = Buffer.from(op.input.match.value, 'hex'), combined = Buffer.concat([op.tail, bytes]);
      op.matched = combined.includes(needle); op.tail = Buffer.from(combined.subarray(Math.max(0, combined.length - needle.length + 1)));
    }
    if (op.matched && (op.input.kind === 'wait-for' || op.writeDone)) this.finish(op, 'succeeded', 'matched');
    else if (!op.matched && op.responseBytes >= op.input.maxResponseBytes) this.finish(op, 'failed', 'OUTPUT_LIMIT');
  }
  finish(op, state, reason) {
    if (op.terminal) return;
    op.state = state; op.reason = reason; op.terminal = true; op.finishedAt = this.now(); op.completedAt = Date.now();
    clearTimeout(op.timer); op.controller.abort(); this.active.delete(op.sessionId);
    op.endCursor = this.history.cursor({ sessionId: op.sessionId, view: 'raw', encoding: 'utf8', offset: op.offset, pending: Buffer.alloc(0) });
    this.record(op, 'operation', { code: state === 'succeeded' ? undefined : reason });
    // Retain only response evidence and request digest, never transmitted payload or decoder state.
    op.input.bytes = op.input.bytes ? { length: op.input.bytes.length } : null; op.tail = null; op.decoder = null;
  }
  cancel(id) {
    const op = this.get(id); this.finish(op, 'cancelled', 'CANCELLED'); return this.snapshot(op);
  }
  stop() {
    for (const op of [...this.active.values()]) this.finish(op, op.writeStage === 'not_submitted' ? 'failed' : 'indeterminate', 'SERVICE_STOPPING');
    this.unsubscribeRX(); this.unsubscribeControl?.();
  }
}
module.exports = { OperationService, OP_LIMITS, normalize, payloadBytes };
