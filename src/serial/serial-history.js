'use strict';

const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const iconv = require('iconv-lite');
const { LIMITS, apiError, readOptions } = require('../remote/api-contract');

// Keep only the unfinished character, never a full decoded transcript per reader.
function completePrefix(bytes, encoding, ended) {
  if (ended || encoding === 'ascii') return bytes.length;
  let index = 0;
  while (index < bytes.length) {
    const lead = bytes[index];
    let width = 1;
    if (encoding === 'gbk') {
      if (lead >= 0x81 && lead <= 0xfe) {
        if (index + 1 === bytes.length) return index;
        const trail = bytes[index + 1];
        if (trail >= 0x40 && trail <= 0xfe && trail !== 0x7f) width = 2;
      }
    } else {
      const expected = lead >= 0xc2 && lead <= 0xdf ? 2 : lead >= 0xe0 && lead <= 0xef ? 3 : lead >= 0xf0 && lead <= 0xf4 ? 4 : 1;
      if (expected > 1) {
        let valid = true;
        for (let j = 1; j < Math.min(expected, bytes.length - index); j++) {
          const b = bytes[index + j];
          if (b < 0x80 || b > 0xbf || (j === 1 && ((lead === 0xe0 && b < 0xa0) || (lead === 0xed && b > 0x9f) || (lead === 0xf0 && b < 0x90) || (lead === 0xf4 && b > 0x8f)))) valid = false;
        }
        if (valid && index + expected > bytes.length) return index;
        if (valid) width = expected;
      }
    }
    index += width;
  }
  return index;
}

class SerialHistory {
  constructor({ limits = {}, now = () => performance.now() } = {}) {
    this.limits = { ...LIMITS, ...limits };
    this.now = now;
    this.sessions = new Map();
    this.cursors = new Map();
    this.waiters = new Set();
    this.totalBytes = 0;
    this.observers = new Set();
  }
  prune() {
    const now = this.now();
    for (const [id, s] of this.sessions) {
      if (!s.connected && now - s.closedAt >= this.limits.closedRetentionMs) this.remove(id);
    }
    for (const [id, c] of this.cursors) if (now - c.createdAt >= this.limits.readerRetentionMs || !this.sessions.has(c.sessionId)) this.cursors.delete(id);
  }
  remove(id) {
    this.publish({ type: 'removed', sessionId: id });
    const s = this.sessions.get(id);
    if (s) this.totalBytes -= s.bytes;
    this.sessions.delete(id);
    for (const [key, cursor] of this.cursors) if (cursor.sessionId === id) this.cursors.delete(key);
  }
  open({ groupId, portPath, serialOptions = {} }) {
    this.prune();
    if (this.sessions.size >= this.limits.sessions) {
      const old = [...this.sessions.values()].find(s => !s.connected);
      if (old) this.remove(old.id);
      else throw apiError('CAPACITY_EXCEEDED', 'Session history capacity reached', 429);
    }
    const id = randomUUID();
    this.sessions.set(id, { id, groupId, portPath, serialOptions, connected: true, records: [], bytes: 0, end: 0n, seq: 0n });
    return id;
  }
  get(id) {
    this.prune();
    const s = this.sessions.get(id);
    if (!s) throw apiError('SESSION_NOT_FOUND', 'Session history is unavailable', 404);
    return s;
  }
  describe(s) {
    return { sessionId: s.id, groupId: s.groupId, portPath: s.portPath, serialOptions: s.serialOptions,
      connected: s.connected, byteOffset: String(s.end), control: { mode: 'local' } };
  }
  list() { this.prune(); return [...this.sessions.values()].map(s => this.describe(s)); }
  close(id) {
    const s = this.sessions.get(id);
    if (!s || !s.connected) return;
    s.connected = false; s.closedAt = this.now(); this.notify(id);
    this.publish({ type: 'ended', sessionId: id });
  }
  push(id, input, receivedAt = Date.now()) {
    const s = this.sessions.get(id);
    if (!s?.connected || !input.length) return;
    const bytes = Buffer.from(input);
    const record = { seq: ++s.seq, start: s.end, end: s.end + BigInt(bytes.length), bytes, receivedAt };
    s.end = record.end; s.records.push(record); s.bytes += bytes.length; this.totalBytes += bytes.length;
    while (s.bytes > this.limits.sessionBytes || s.records.length > this.limits.sessionRecords) this.dropFirst(s);
    while (this.totalBytes > this.limits.totalBytes) {
      const oldest = [...this.sessions.values()].filter(item => item.records.length).sort((a, b) => a.records[0].receivedAt - b.records[0].receivedAt)[0];
      if (!oldest) break;
      this.dropFirst(oldest);
    }
    this.notify(id);
    this.publish({ type: 'rx', sessionId: id, record });
    return Object.freeze({ sessionId: id, seq: String(record.seq), byteOffset: String(record.start),
      byteLength: bytes.length, receivedAt });
  }
  dropFirst(s) {
    const record = s.records.shift();
    if (record) { s.bytes -= record.bytes.length; this.totalBytes -= record.bytes.length; }
  }
  subscribe(listener) { this.observers.add(listener); return () => this.observers.delete(listener); }
  publish(event) { for (const listener of [...this.observers]) listener(event); }
  notify(id) { for (const waiter of [...this.waiters]) if (waiter.id === id) waiter.done(); }
  cursor(state) {
    this.prune();
    while (this.cursors.size >= this.limits.readers) this.cursors.delete(this.cursors.keys().next().value);
    const key = randomUUID();
    this.cursors.set(key, { ...state, createdAt: this.now() });
    return key;
  }
  async read(id, input = {}, signal) {
    const options = readOptions(input);
    let s = this.get(id);
    const earliest = () => s.records[0]?.start ?? s.end;
    let state;
    if (options.cursor) {
      state = this.cursors.get(options.cursor);
      if (!state || state.sessionId !== id || state.view !== options.view || state.encoding !== options.encoding) throw apiError('CURSOR_INVALID', 'Cursor expired or belongs to another view/session');
    } else state = { sessionId: id, view: options.view, encoding: options.encoding, offset: options.start === 'earliest' ? earliest() : s.end, pending: Buffer.alloc(0) };
    const checkGap = () => {
      if (state.offset < earliest()) throw apiError('HISTORY_GAP', 'Requested bytes have been evicted', 410, {
        earliestCursor: this.cursor({ ...state, offset: earliest(), pending: Buffer.alloc(0) }), decoderReset: true
      });
    };
    checkGap();
    if (state.offset === s.end && s.connected && options.timeoutMs) {
      if (this.waiters.size >= 32) throw apiError('CAPACITY_EXCEEDED', 'Too many waiting reads', 429);
      await new Promise((resolve, reject) => {
        const waiter = { id, done: () => finish() };
        const abort = () => finish(apiError('CANCELLED', 'Read cancelled', 499));
        const timer = setTimeout(() => finish(), options.timeoutMs);
        const finish = error => { clearTimeout(timer); this.waiters.delete(waiter); signal?.removeEventListener('abort', abort); error ? reject(error) : resolve(); };
        this.waiters.add(waiter); signal?.addEventListener('abort', abort, { once: true });
        if (signal?.aborted) abort();
      });
      s = this.get(id); checkGap();
    }
    let offset = state.offset;
    const chunks = [], records = [];
    let budget = options.maxBytes;
    for (const r of s.records) {
      if (!budget || records.length >= 256) break;
      if (r.end <= offset) continue;
      const start = Math.max(0, Number(offset - r.start));
      const bytes = r.bytes.subarray(start, start + budget);
      chunks.push(bytes);
      records.push({ seq: String(r.seq), byteOffset: String(offset), byteLength: bytes.length, receivedAt: r.receivedAt,
        ...(options.view === 'raw' ? { base64: bytes.toString('base64') } : {}) });
      offset += BigInt(bytes.length); budget -= bytes.length;
    }
    const bytes = Buffer.concat(chunks);
    let pending = Buffer.alloc(0), text;
    if (options.view === 'text') {
      const combined = Buffer.concat([state.pending, bytes]);
      const length = completePrefix(combined, options.encoding, !s.connected && offset === s.end);
      text = iconv.decode(combined.subarray(0, length), options.encoding);
      pending = Buffer.from(combined.subarray(length));
    }
    return { sessionId: id, view: options.view, records, ...(text !== undefined ? { text, encoding: options.encoding, decodeWarning: text.includes('\ufffd') } : {}),
      nextCursor: this.cursor({ ...state, offset, pending }), truncated: offset < s.end, connected: s.connected,
      completed: !s.connected && offset === s.end && !pending.length };
  }
  cancelReads() { for (const waiter of [...this.waiters]) waiter.done(); }
}
module.exports = { SerialHistory, completePrefix };
