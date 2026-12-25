'use strict';

const { randomUUID } = require('node:crypto');
const { ExternalDecoder, LIMITS, codecError } = require('./external-decoder');

class DecoderSource {
  constructor({ onEvents, onState = () => {}, createDecoder = prepared => new ExternalDecoder(prepared), kind = 'serial', runByteLimit = Number.MAX_SAFE_INTEGER - LIMITS.maxFeedBytes }) {
    if (!Number.isSafeInteger(runByteLimit) || runByteLimit < 1 || runByteLimit > Number.MAX_SAFE_INTEGER - LIMITS.maxFeedBytes) throw new RangeError('Invalid decoder run byte limit');
    Object.assign(this, { onEvents, onState, createDecoder, kind, runByteLimit });
    this.runBytes = 0;
    this.prepared = null;
    this.queue = [];
    this.queueBytes = 0;
    this.retained = [];
    this.received = 0n;
    this.committed = 0n;
    this.base = 0n;
    this.eventSeq = 0n;
    this.projectionId = randomUUID();
    this.worker = null;
    this.preloading = new Set();
    this.stopping = new Set();
    this.workerStops = new WeakMap();
    this.codecId = 'plain';
    this.state = 'ready';
    this.closed = false;
    this.disposed = false;
    this.busy = false;
    this.scheduled = false;
    this.idleTimer = null;
  }
  push(bytes, receivedAt = Date.now(), sourceRecord) {
    if (this.closed || !bytes.length) return;
    const copy = Buffer.from(bytes);
    const entry = { start: this.received, end: this.received + BigInt(copy.length), bytes: copy, receivedAt, sourceRecord };
    this.received = entry.end;
    this.retained.push({ ...entry });
    this.queue.push({ type: 'data', entry });
    this.queueBytes += copy.length;
    if (this.received - this.committed > LIMITS.maxQueueBytes) this.fallback(codecError('QUEUE_LIMIT', 'Decoder queue limit reached; showing original bytes'));
    this.schedule();
  }
  schedule() {
    if (this.busy || this.scheduled || this.disposed) return;
    this.scheduled = true;
    queueMicrotask(() => { this.scheduled = false; this.drain().catch(error => this.fallback(error)); });
  }
  async drain() {
    if (this.busy || this.disposed) return;
    this.busy = true;
    try {
      while (this.queue.length && !this.disposed) {
        const task = this.queue.shift();
        if (task.type === 'data') {
          this.queueBytes -= task.entry.bytes.length;
          if (task.entry.end <= this.committed) continue;
          try { await this.feedEntry(task.entry); }
          catch (error) { if (!this.disposed) this.fallback(error); }
        } else if (task.type === 'switch') {
          try {
            if (this.closed || task.next?.closed) {
              const code = this.closed ? 'SOURCE_CLOSED' : 'DECODER_CLOSED';
              const message = this.closed ? 'Serial source has ended' : 'Target decoder exited before activation';
              throw codecError(code, message);
            }
            this.state = 'draining'; this.report();
            this.switchBoundary = task.boundary;
            try { await this.finishWorker('switch'); }
            finally { this.switchBoundary = null; }
            if (this.disposed || this.closed || task.next?.closed) {
              const code = this.closed ? 'SOURCE_CLOSED' : 'DECODER_CLOSED';
              const message = this.closed ? 'Serial source has ended' : 'Target decoder exited during activation';
              if (!this.disposed && !this.closed) this.fallback(codecError(code, message));
              throw codecError(code, message);
            }
            const nextProjectionId = randomUUID();
            this.emit([{ kind: 'boundary', reason: 'switch', nextProjectionId, receivedAt: Date.now(), sourceRange: { start: String(this.committed), end: String(this.committed) } }]);
            this.worker = task.next;
            this.preloading.delete(task.next);
            this.codecId = task.prepared.config.codecId;
            this.prepared = task.prepared;
            this.runBytes = 0;
            this.base = this.committed;
            this.projectionId = nextProjectionId;
            this.eventSeq = 0n;
            if (this.worker) this.worker.on('failed', error => { if (this.worker === task.next) this.fallback(error); });
            this.state = 'ready';
            this.report({ ready: task.next?.ready || null });
            task.resolve();
          } catch (error) {
            try { await this.stopWorker(task.next); }
            catch (stopError) { error = stopError; }
            if (this.stopError && !this.disposed) { this.state = 'failed'; this.report(); }
            task.reject(error);
          }
        } else if (task.type === 'idle') {
          const worker = this.worker;
          if (worker) {
            try { const result = await worker.feed(Buffer.alloc(0), 'idle'); if (this.worker === worker) this.accept(result); }
            catch (error) { if (this.worker === worker) this.fallback(error); }
          }
        } else if (task.type === 'finish') {
          try {
            await this.finishWorker(task.reason);
            if (!this.disposed) {
              this.commitRaw(this.received);
              this.emit([{ kind: 'boundary', receivedAt: Date.now() }]);
              this.state = 'completed';
              this.report();
            }
            task.resolve();
          } catch (error) { if (!this.disposed) { this.state = 'failed'; this.report(); } task.reject(error); }
        } else if (task.type === 'barrier') task.resolve();
      }
    } finally {
      this.busy = false;
      if (this.queue.length) this.schedule();
    }
  }
  async feedEntry(entry) {
    let offset = 0;
    while (offset < entry.bytes.length && !this.disposed) {
      if (!this.worker) { this.commitRaw(entry.end); return; }
      if (this.runBytes === this.runByteLimit) {
        await this.rotateRun();
        continue;
      }
      const worker = this.worker;
      const length = Math.min(LIMITS.maxFeedBytes, this.runByteLimit - this.runBytes, entry.bytes.length - offset);
      this.runBytes += length;
      const result = await worker.feed(entry.bytes.subarray(offset, offset + length));
      if (this.worker !== worker || this.disposed) return;
      this.accept(result);
      offset += length;
    }
  }
  async rotateRun() {
    if (this.closed) throw codecError('OFFSET_LIMIT', 'Source ended at decoder run limit; showing remaining original bytes');
    const previous = this.worker, boundary = this.base + BigInt(this.runBytes);
    const next = this.createDecoder(this.prepared);
    this.preloading.add(next);
    try {
      await next.start(this.kind);
      if (this.disposed || this.closed || this.worker !== previous || next.closed) throw codecError('RUN_ROTATION_STOPPED', 'Decoder run rotation interrupted');
      const savedBoundary = this.switchBoundary;
      this.switchBoundary = boundary;
      this.state = 'draining'; this.report();
      try { await this.finishWorker('offset-limit'); }
      finally { this.switchBoundary = savedBoundary; }
      if (this.disposed || this.closed || next.closed || this.state === 'fallback' || this.committed !== boundary) throw codecError('RUN_ROTATION_STOPPED', 'Decoder run could not finish at its input boundary');
      this.emit([{ kind: 'run-boundary', reason: 'offset-limit', previousRunId: previous.runId || null, nextRunId: next.runId || null,
        receivedAt: Date.now(), sourceRange: { start: String(boundary), end: String(boundary) } }]);
      this.worker = next; this.base = boundary; this.runBytes = 0;
      next.on('failed', error => { if (this.worker === next) this.fallback(error); });
      this.state = 'ready'; this.report({ ready: next.ready || null });
    } finally {
      this.preloading.delete(next);
      if (this.worker !== next) await this.stopWorker(next);
    }
  }
  async select(prepared) {
    if (this.closed) throw codecError('SOURCE_CLOSED', 'Serial source has ended');
    let next = null;
    try {
      if (prepared.manifest) {
        if (this.kind === 'serial' && !prepared.manifest.capabilities.live) throw codecError('UNSUPPORTED_SOURCE', 'Decoder does not support live serial input');
        if (this.kind === 'file' && !prepared.manifest.capabilities.file) throw codecError('UNSUPPORTED_SOURCE', 'Decoder does not support file input');
        next = this.createDecoder(prepared);
        this.preloading.add(next);
        await next.start(this.kind);
      }
      if (this.closed) throw codecError('SOURCE_CLOSED', 'Serial source has ended');
      clearInterval(this.idleTimer);
      this.idleTimer = null;
      await new Promise((resolve, reject) => { this.queue.push({ type: 'switch', boundary: this.received, next, prepared, resolve, reject }); this.schedule(); });
      if (next && this.kind === 'serial' && !this.closed) {
        const interval = prepared.manifest.idleIntervalMs;
        if (Number.isInteger(interval) && interval >= 100 && interval <= 10000) this.idleTimer = setInterval(() => {
          if (!this.closed && !this.busy && !this.queue.length) { this.queue.push({ type: 'idle' }); this.schedule(); }
        }, interval);
      }
    } catch (error) {
      await this.stopWorker(next);
      throw error;
    } finally { this.preloading.delete(next); }
  }
  stopWorker(worker, graceful = false) {
    if (!worker) return Promise.resolve();
    const existing = this.workerStops.get(worker);
    if (existing) return existing;
    const stopping = Promise.resolve().then(async () => {
      if (graceful) {
        try { await worker.close(); return; }
        catch (error) { if (!this.disposed) this.fallback(error); }
      }
      await worker.dispose();
    });
    this.workerStops.set(worker, stopping);
    this.stopping.add(stopping);
    stopping.then(() => this.stopping.delete(stopping), error => {
      this.stopError ||= error;
      this.stopping.delete(stopping);
    });
    return stopping;
  }
  async waitForStops() {
    // Fallback detaches the worker immediately, but disconnect must still await its process exit.
    while (this.stopping.size) await Promise.allSettled([...this.stopping]);
    if (this.stopError) throw this.stopError;
  }
  async finishWorker(reason) {
    const worker = this.worker;
    if (worker) {
      try { const result = await worker.finish(reason); if (this.worker === worker && !this.disposed) this.accept(result); }
      catch (error) { if (this.worker === worker) this.fallback(error); }
      this.worker = null;
      // Report a stop failure only after all other retiring workers have settled.
      await this.stopWorker(worker, true).catch(() => {});
    }
    await this.waitForStops();
  }
  sourceEvidence(start, end) {
    const entries = this.retained.filter(entry => entry.end > start && entry.start < end);
    const first = entries[0]?.sourceRecord, last = entries[entries.length - 1]?.sourceRecord;
    if (!first || !last || entries.some(entry => !entry.sourceRecord || entry.sourceRecord.sessionId !== first.sessionId)) return {};
    return { sourceSessionId: first.sessionId, sourceSeqRange: { first: first.seq, last: last.seq } };
  }
  rawEvents(start, end) {
    return this.retained.filter(entry => entry.end > start && entry.start < end).map(entry => {
      const from = start > entry.start ? start : entry.start, to = end < entry.end ? end : entry.end;
      return { kind: 'raw', bytes: entry.bytes.subarray(Number(from - entry.start), Number(to - entry.start)),
        receivedAt: entry.receivedAt, sourceRange: { start: String(from), end: String(to) },
        ...(entry.sourceRecord ? { sourceSessionId: entry.sourceRecord.sessionId,
          sourceSeqRange: { first: entry.sourceRecord.seq, last: entry.sourceRecord.seq } } : {}) };
    });
  }
  accept(result) {
    const end = this.base + BigInt(result.committed);
    const events = result.units.flatMap(unit => {
      const start = this.base + BigInt(unit.start);
      const stop = this.base + BigInt(unit.end);
      if (unit.kind === 'raw') return this.rawEvents(start, stop);
      const receivedAt = this.retained.find(entry => entry.start <= start && entry.end > start)?.receivedAt ?? Date.now();
      return [{ kind: 'records', sourceRange: { start: String(start), end: String(stop) }, receivedAt,
        ...this.sourceEvidence(start, stop), records: unit.records }];
    });
    for (const diagnostic of result.diagnostics) events.push({ kind: 'diagnostic', message: diagnostic.message, code: diagnostic.code || 'DECODE_WARNING', receivedAt: Date.now() });
    this.emit(events);
    this.release(end);
    if (result.firmwareMatch) this.report({ firmwareMatch: result.firmwareMatch });
  }
  release(end) {
    this.committed = end;
    this.retained = this.retained.filter(entry => entry.end > end);
    const first = this.retained[0];
    if (first && first.start < end) {
      first.bytes = first.bytes.subarray(Number(end - first.start));
      first.start = end;
    }
  }
  commitRaw(end, reason) {
    if (end <= this.committed) return;
    this.emit(this.rawEvents(this.committed, end).map(event => reason ? { ...event, reason } : event));
    this.release(end);
  }
  emit(events) {
    if (!events.length || this.disposed) return;
    this.onEvents(events.map(event => ({ ...event, projectionId: this.projectionId, runId: this.worker?.runId || null, eventSeq: String(++this.eventSeq), codecId: this.codecId })));
  }
  report(extra = {}) { this.onState({ codecId: this.codecId, state: this.state, projectionId: this.projectionId, runId: this.worker?.runId || null, ...extra }); }
  fallback(error) {
    if (this.disposed) return;
    this.stopWorker(this.worker);
    this.worker = null;
    clearInterval(this.idleTimer);
    this.idleTimer = null;
    this.emit([{ kind: 'diagnostic', code: error.code || 'DECODE_FAILED', message: error.message, receivedAt: Date.now() }]);
    // Do not recover bytes past a queued switch into the old projection.
    const end = this.switchBoundary ?? this.queue.find(task => task.type === 'switch')?.boundary ?? this.received;
    this.queue = this.queue.filter(task => task.type !== 'idle' && (task.type !== 'data' || task.entry.end > end));
    this.queueBytes = this.queue.reduce((total, task) => total + (task.type === 'data' ? task.entry.bytes.length : 0), 0);
    this.commitRaw(end, 'decode-fallback');
    this.state = 'fallback';
    this.report({ error: error.message });
  }
  settled() {
    if (this.disposed) return Promise.resolve();
    return new Promise(resolve => { this.queue.push({ type: 'barrier', resolve }); this.schedule(); });
  }
  finish(reason = 'disconnect') {
    if (this.finishPromise) return this.finishPromise;
    if (this.disposed) return this.disposePromise || Promise.resolve();
    this.closed = true;
    this.state = 'draining'; this.report();
    clearInterval(this.idleTimer);
    const preloading = Array.from(this.preloading);
    this.finishPromise = (async () => {
      await Promise.allSettled(preloading.map(worker => this.stopWorker(worker)));
      if (this.disposed) return this.disposePromise;
      await new Promise((resolve, reject) => {
        this.queue.push({ type: 'finish', reason, resolve, reject });
        this.schedule();
      });
      await this.waitForStops();
    })();
    return this.finishPromise;
  }
  dispose() {
    if (this.disposePromise) return this.disposePromise;
    this.closed = true;
    this.disposed = true;
    clearInterval(this.idleTimer);
    this.stopWorker(this.worker);
    this.worker = null;
    for (const worker of this.preloading) this.stopWorker(worker);
    this.preloading.clear();
    for (const task of this.queue) {
      if (task.type === 'switch') { this.stopWorker(task.next); task.reject(codecError('SOURCE_CLOSED', 'Decoder source closed')); }
      else task.resolve?.();
    }
    this.queue = [];
    this.retained = [];
    // Exit/cancel callers use best-effort disposal; finish remains the completion/error boundary.
    this.disposePromise = this.waitForStops().catch(() => {});
    return this.disposePromise;
  }
}

module.exports = { DecoderSource };
