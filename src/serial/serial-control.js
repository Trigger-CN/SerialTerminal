'use strict';

const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { apiError, integer } = require('../remote/api-contract');

const AUTOMATIC_SOURCES = new Set(['auto-send', 'quick-send-trigger']);

// Owns send ordering and control, while the existing connection owner retains the port.
class SerialControl {
  constructor({ getSession, onChange = () => {}, now = () => performance.now() }) {
    this.getSession = getSession;
    this.onChange = onChange;
    this.now = now;
    this.states = new WeakMap();
    this.leases = new Map();
    this.listeners = new Set();
  }
  state(session) {
    let state = this.states.get(session);
    if (!state) {
      state = { generation: 0n, automationPaused: false, lease: null, pending: 0, bytes: 0, tail: Promise.resolve() };
      this.states.set(session, state);
    }
    return state;
  }
  current(groupId) {
    const session = this.getSession(groupId);
    if (!session?.port?.isOpen || session.cleanupComplete) throw apiError('SERIAL_NOT_OPEN', 'Serial port is not open', 409);
    return session;
  }
  expire(session, state) {
    if (state.lease && this.now() >= state.lease.deadline) this.revoke(session, state, 'expired');
  }
  snapshot(groupId) {
    const session = this.getSession(groupId);
    if (!session) return { mode: 'local', generation: '0', automationPaused: false };
    const state = this.state(session);
    this.expire(session, state);
    return this.describe(state);
  }
  describe(state) {
    return { mode: state.lease ? 'remote' : 'local', generation: String(state.generation),
      automationPaused: state.automationPaused,
      ...(state.lease ? { controller: state.lease.controller, expiresAt: state.lease.expiresAt } : {}) };
  }
  subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  changed(session, state, reason, lease = state.lease) {
    this.onChange({ groupId: session.groupId, sessionId: session.sessionId, reason, control: this.describe(state) });
    const event = { sessionId: session.remoteSessionId, owner: lease?.owner, ...this.describe(state) };
    for (const listener of [...this.listeners]) listener(session.groupId, reason, event);
  }
  revoke(session, state, reason) {
    const lease = state.lease;
    if (!lease) return;
    clearTimeout(lease.timer);
    this.leases.delete(lease.id);
    state.lease = null;
    state.generation++;
    this.changed(session, state, reason, lease);
  }
  arm(session, state) {
    const lease = state.lease;
    clearTimeout(lease.timer);
    lease.timer = setTimeout(() => {
      if (state.lease !== lease) return;
      this.expire(session, state);
      if (state.lease === lease) this.arm(session, state);
    }, Math.max(1, Math.ceil(lease.deadline - this.now())));
    lease.timer.unref?.();
  }
  acquire(groupId, sessionId, { controller = 'API client', ttlMs } = {}, owner) {
    if (typeof controller !== 'string' || !controller.trim() || controller.length > 80 || /[\x00-\x1f\x7f]/.test(controller)) throw apiError('INVALID_ARGUMENT', 'controller must be 1–80 printable characters');
    const duration = integer(ttlMs, 30000, 1000, 120000, 'ttlMs');
    const session = this.current(groupId), state = this.state(session);
    if (session.remoteSessionId !== sessionId) throw apiError('STALE_SESSION', 'Serial connection has changed', 409);
    this.expire(session, state);
    if (state.lease) throw apiError('LEASE_CONFLICT', 'Serial connection already has a remote controller', 409);
    if (state.pending) throw apiError('BUSY', 'Local writes are still pending', 409);
    state.generation++;
    state.automationPaused = true;
    const lease = { id: randomUUID(), owner, groupId, sessionId, connection: session.sessionId,
      controller, expiresAt: Date.now() + duration, deadline: this.now() + duration };
    state.lease = lease;
    this.leases.set(lease.id, { session, state });
    this.arm(session, state);
    this.changed(session, state, 'acquired');
    return { leaseId: lease.id, sessionId, ...this.describe(state) };
  }
  owned(leaseId, owner) {
    const entry = this.leases.get(leaseId);
    if (!entry || entry.state.lease.owner !== owner) throw apiError('LEASE_EXPIRED', 'Lease is unavailable or no longer owned', 409);
    const { session, state } = entry;
    this.expire(session, state);
    if (!state.lease) throw apiError('LEASE_EXPIRED', 'Lease expired', 409);
    if (!session.port?.isOpen || session.cleanupComplete || state.lease.connection !== session.sessionId || state.lease.sessionId !== session.remoteSessionId) {
      this.revoke(session, state, 'disconnected');
      throw apiError('STALE_SESSION', 'Serial connection has changed', 409);
    }
    return entry;
  }
  renew(leaseId, owner, ttlMs) {
    const duration = integer(ttlMs, 30000, 1000, 120000, 'ttlMs');
    const { session, state } = this.owned(leaseId, owner);
    state.lease.deadline = this.now() + duration;
    state.lease.expiresAt = Date.now() + duration;
    this.arm(session, state);
    this.changed(session, state, 'renewed');
    return { leaseId, sessionId: state.lease.sessionId, ...this.describe(state) };
  }
  release(leaseId, owner) {
    const { session, state } = this.owned(leaseId, owner);
    this.revoke(session, state, 'released');
    return this.describe(state);
  }
  pauseAutomation(groupId) {
    const session = this.getSession(groupId);
    if (!session) return;
    const state = this.state(session); state.automationPaused = true;
    this.changed(session, state, 'automation-paused');
  }
  takeLocal(groupId) {
    const session = this.getSession(groupId);
    if (!session) throw apiError('SERIAL_NOT_OPEN', 'Serial port is not open', 409);
    session.remoteManagement?.cancel();
    const state = this.state(session);
    this.revoke(session, state, 'taken-local');
    return this.describe(state);
  }
  resumeAutomation(groupId) {
    const session = this.current(groupId), state = this.state(session);
    this.expire(session, state);
    if (session.remoteManagement) throw apiError('BUSY', 'Wait for serial management to settle before resuming automation', 409);
    if (state.lease) throw apiError('CONTROL_REMOTE', 'Take local control before resuming automation', 409);
    state.automationPaused = false;
    this.changed(session, state, 'automation-resumed');
    return this.describe(state);
  }
  disconnect(groupId) {
    const session = this.getSession(groupId);
    if (!session) return;
    const state = this.state(session);
    this.revoke(session, state, 'disconnected');
    state.generation++;
    for (const listener of [...this.listeners]) listener(session.groupId, 'disconnected');
    for (const cancel of state.cancelWrites || []) cancel();
    state.writeBlocked = false;
  }
  releaseOwner(owner) {
    for (const { session, state } of [...this.leases.values()]) if (state.lease.owner === owner) this.revoke(session, state, 'service-stopped');
  }
  checkLocal(session, state, request) {
    this.expire(session, state);
    if (state.lease) throw apiError('CONTROL_REMOTE', 'Remote controller owns this connection', 409);
    if (request.controlGeneration !== undefined && request.controlGeneration !== String(state.generation)) throw apiError('CONTROL_CHANGED', 'Control changed before write submission', 409);
    if (request.controlGeneration === undefined && state.automationPaused) throw apiError('CONTROL_CHANGED', 'Refresh local control state before sending', 409);
    if (AUTOMATIC_SOURCES.has(request.source) && state.automationPaused) throw apiError('AUTOMATION_PAUSED', 'Automation remains paused; resume it locally', 409);
  }
  writeLocal(request, bytes) {
    return this.enqueue(request, bytes, (session, state) => this.checkLocal(session, state, request));
  }
  validateRemote(groupId, sessionId, leaseId, owner) {
    const entry = this.owned(leaseId, owner);
    if (entry.session.groupId !== groupId || entry.session.remoteSessionId !== sessionId) throw apiError('STALE_SESSION', 'Lease belongs to a different connection', 409);
    return entry;
  }
  writeRemote({ groupId, sessionId, leaseId, owner, signal, onStage }, bytes) {
    const entry = this.validateRemote(groupId, sessionId, leaseId, owner);
    return this.enqueue({ groupId, sessionId: entry.session.sessionId }, bytes, () => {
      if (signal?.aborted) throw apiError('CANCELLED', 'Operation ended before submission', 409);
      this.validateRemote(groupId, sessionId, leaseId, owner);
    }, { drain: true, onStage });
  }
  enqueue(request, bytes, check, { drain = false, onStage = () => {} } = {}) {
    let session, state;
    try {
      session = this.current(request.groupId); state = this.state(session); check(session, state);
      if (session.remoteManagement) throw apiError('BUSY', 'Serial management is changing this connection', 409);
      if (request.sessionId !== undefined && request.sessionId !== session.sessionId) throw apiError('STALE_SERIAL_SESSION', 'Serial connection has changed', 409);
      if (state.pending >= 128 || state.bytes + bytes.length > 1024 * 1024) throw apiError('BUSY', 'Serial write queue is full', 409);
    } catch (error) { return Promise.resolve({ ok: false, code: error.code, message: error.message }); }
    const port = session.port, connection = session.sessionId, generation = state.generation;
    state.pending++; state.bytes += bytes.length;
    const pending = state.tail.then(async () => {
      let submitted = false;
      try {
        if (session.port !== port || session.sessionId !== connection || session.cleanupComplete) throw apiError('STALE_SERIAL_SESSION', 'Serial connection has changed', 409);
        if (session.remoteManagement) throw apiError('BUSY', 'Serial management changed before write submission', 409);
        if (state.generation !== generation) throw apiError('CONTROL_CHANGED', 'Control changed before write submission', 409);
        check(session, state);
        await new Promise((resolve, reject) => {
          if (!state.cancelWrites) state.cancelWrites = new Set();
          let done = false;
          const finish = error => {
            if (done) return; done = true; clearTimeout(timer); state.cancelWrites.delete(cancel);
            if (error) reject(error); else resolve();
          };
          const cancel = () => finish(new Error('Serial disconnected after submission'));
          // A remote driver that never settles must not release the send slot onto unknown queued bytes.
          const timer = drain ? setTimeout(() => {
            state.writeBlocked = true; finish(new Error('Serial write/drain did not settle'));
          }, 60000) : undefined;
          state.cancelWrites.add(cancel);
          if (state.writeBlocked) { finish(apiError('BUSY', 'Reconnect serial after an unsettled write', 409)); return; }
          submitted = true; onStage('submitted');
          try { port.write(bytes, error => {
            if (done) return;
            if (error) { finish(error); return; }
            onStage('write_callback');
            if (!drain) { finish(); return; }
            try { port.drain(error => { if (done) return; if (!error) onStage('drained'); finish(error); }); } catch (error) { finish(error); }
          }); } catch (error) { finish(error); }
        });
        if (session.port !== port || session.sessionId !== connection || session.cleanupComplete) return { ok: false, code: 'STALE_SERIAL_SESSION', message: 'Connection changed after submission', executionUnknown: true };
        session.throughput.txCurrentBytes += bytes.length;
        return { ok: true, bytesWritten: bytes.length, sessionId: connection };
      } catch (error) { return { ok: false, code: error.status ? error.code : 'SERIAL_WRITE_FAILED', message: error.message, ...(submitted ? { executionUnknown: true } : {}) }; }
      finally { state.pending--; state.bytes -= bytes.length; }
    });
    state.tail = pending.then(() => undefined);
    return pending;
  }
}
module.exports = { SerialControl, AUTOMATIC_SOURCES };
