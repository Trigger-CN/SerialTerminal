'use strict';

const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { apiError } = require('./api-contract');
const { normalizePortKey } = require('../serial/serial-port-claims');
const { isSupportedBaudRate } = require('../serial/baud-rates');

const MANAGE_LIMITS = Object.freeze({ operations: 256, active: 8, retentionMs: 600000, timeoutMs: 60000 });
const fields = (value, allowed) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key))) throw apiError('INVALID_ARGUMENT', 'Unexpected management fields');
};
function serialOptions(input, base = {}) {
  fields(input, ['baudRate', 'dataBits', 'stopBits', 'parity']);
  const value = { baudRate: 115200, dataBits: 8, stopBits: 1, parity: 'none', ...base, ...input };
  if (!Number.isSafeInteger(value.baudRate) || !isSupportedBaudRate(value.baudRate) || value.baudRate > 4000000 ||
      ![5, 6, 7, 8].includes(value.dataBits) || ![1, 1.5, 2].includes(value.stopBits) || !['none', 'even', 'odd', 'mark', 'space'].includes(value.parity)) throw apiError('INVALID_ARGUMENT', 'Invalid serial parameters');
  return value;
}
class ManagementService {
  constructor({ serial, history, groups, listPorts, owner, audit, now = () => performance.now() }) {
    Object.assign(this, { serial, history, listPorts, owner, audit, now });
    this.groups = new Map(groups.map(group => [group.id, { id: group.id, name: group.name || group.title || group.id,
      path: group.portPath, serialOptions: serialOptions({}, { baudRate: Number(group.serialOptions?.baudRate || 115200),
        dataBits: Number(group.serialOptions?.dataBits || 8), stopBits: Number(group.serialOptions?.stopBits || 1), parity: group.serialOptions?.parity || 'none' }) }]));
    this.tokens = new Map(); this.operations = new Map(); this.requests = new Map(); this.stopped = false;
  }
  group(id) { const group = this.groups.get(id); if (!group) throw apiError('GROUP_NOT_FOUND', 'Manageable group is unavailable', 404); return group; }
  describe(id) {
    const group = this.group(id), session = this.serial.get(id);
    const fingerprint = JSON.stringify([session?.sessionId || 0, session?.connectInProgress || false, session?.cleanupComplete !== false,
      session?.remoteSessionId, session?.port?.isOpen || false, !!session?.remoteManagement]);
    let token = this.tokens.get(id);
    if (!token || token.fingerprint !== fingerprint) { token = { fingerprint, value: randomUUID() }; this.tokens.set(id, token); }
    const connected = !!session?.port?.isOpen && !session.cleanupComplete;
    return { groupId: id, name: group.name, allowedPortPath: group.path, configuredOptions: group.serialOptions,
      state: session?.remoteManagement ? 'managing' : session?.connectInProgress ? 'connecting' : connected ? 'open' : 'closed',
      stateToken: token.value, sessionId: connected ? session.remoteSessionId : null,
      ...(connected ? { portPath: session.portPath, serialOptions: this.history.sessions.get(session.remoteSessionId)?.serialOptions || group.serialOptions } : {}),
      control: this.serial.control.snapshot(id) };
  }
  list() { return [...this.groups.keys()].map(id => this.describe(id)); }
  async ports() {
    const ports = await this.listPorts();
    return [...this.groups.values()].map(group => {
      const port = ports.find(port => normalizePortKey(port.path) === normalizePortKey(group.path));
      const owner = this.serial.claims.ownerOf(group.path);
      return { groupId: group.id, portPath: group.path, present: !!port, busy: !!owner,
        ...(port ? Object.fromEntries(['manufacturer', 'vendorId', 'productId'].filter(key => typeof port[key] === 'string').map(key => [key, port[key].slice(0, 256)])) : {}) };
    });
  }
  prune() {
    for (const [id, op] of this.operations) if (op.physicalSettled && this.now() - op.finishedAt >= MANAGE_LIMITS.retentionMs) {
      this.operations.delete(id); this.requests.delete(op.requestId);
    }
  }
  get(id) { this.prune(); const op = this.operations.get(id); if (!op) throw apiError('OPERATION_NOT_FOUND', 'Management operation unavailable; do not assume nonexecution', 404); return op; }
  byRequest(id) { this.prune(); const op = this.requests.get(id); if (!op) throw apiError('RESULT_EXPIRED', 'No retained management result; never replay automatically', 410); return this.snapshot(this.get(op)); }
  snapshot(op) {
    return { operationId: op.id, requestId: op.requestId, kind: op.kind, groupId: op.groupId, sessionId: op.sessionId || null,
      state: op.state, terminal: op.terminal, physicalSettled: op.physicalSettled, executionUnknown: op.started && op.state !== 'succeeded',
      createdAt: op.createdAt, ...(op.result ? { result: op.result } : {}), ...(op.error ? { error: op.error } : {}) };
  }
  record(op) { this.audit?.append('management', { principal: 'shared-token', groupId: op.groupId, sessionId: op.sessionId,
    operationId: op.id, requestId: op.requestId, action: op.kind, state: op.state, operationTerminal: op.terminal,
    executionUnknown: op.started && op.state !== 'succeeded' }); }
  submit(groupId, action, body, requestId) {
    this.prune(); this.group(groupId);
    fields(body, action === 'open' ? ['stateToken', 'serialOptions'] : action === 'close' ? ['stateToken', 'sessionId', 'leaseId'] : ['stateToken', 'sessionId', 'leaseId', 'serialOptions']);
    if (typeof body.stateToken !== 'string' || !body.stateToken) throw apiError('INVALID_ARGUMENT', 'stateToken from serial_list_groups is required');
    if (action !== 'open' && (typeof body.sessionId !== 'string' || typeof body.leaseId !== 'string')) throw apiError('INVALID_ARGUMENT', 'Current session and control lease are required');
    const current = this.describe(groupId), group = this.group(groupId);
    if (body.serialOptions !== undefined) fields(body.serialOptions, ['baudRate', 'dataBits', 'stopBits', 'parity']);
    const signature = JSON.stringify([groupId, action, body.stateToken, body.sessionId, body.leaseId,
      body.serialOptions === undefined ? null : Object.keys(body.serialOptions).sort().map(key => [key, body.serialOptions[key]])]);
    const previous = this.requests.get(requestId);
    if (previous) {
      const op = this.get(previous); if (op.signature !== signature) throw apiError('IDEMPOTENCY_CONFLICT', 'Management request has different input', 409);
      return this.snapshot(op);
    }
    const options = action === 'close' ? null : serialOptions(body.serialOptions || {}, action === 'configure' ? current.serialOptions : group.serialOptions);
    if (this.stopped) throw apiError('SERVICE_STOPPING', 'Management is stopping', 503);
    if (current.stateToken !== body.stateToken) throw apiError('GROUP_STATE_CHANGED', 'Refresh group state before managing serial', 409);
    if (action === 'open' && this.serial.claims.ownerOf(group.path)) throw apiError('PORT_IN_USE', 'Approved port is already claimed; select another locally configured group', 409);
    if (['connecting', 'managing'].includes(current.state)) throw apiError('BUSY', 'Group has an unsettled connection change', 409);
    if (action === 'open' ? current.state !== 'closed' : current.state !== 'open') throw apiError('GROUP_STATE_CHANGED', 'Action requires a different connection state', 409);
    if (action !== 'open') this.serial.control.validateRemote(groupId, body.sessionId, body.leaseId, this.owner);
    if (action !== 'open' && normalizePortKey(current.portPath) !== normalizePortKey(group.path)) throw apiError('FORBIDDEN', 'Current port is outside this management approval', 403);
    if (this.operations.size >= MANAGE_LIMITS.operations || [...this.operations.values()].filter(op => !op.physicalSettled).length >= MANAGE_LIMITS.active) throw apiError('CAPACITY_EXCEEDED', 'Management operation budget is full', 429);
    const session = this.serial.getOrCreate(groupId);
    if (session.connectInProgress || session.remoteManagement) throw apiError('BUSY', 'Connection is changing', 409);
    const op = { id: randomUUID(), requestId, groupId, sessionId: body.sessionId, kind: action, signature,
      state: 'accepted', terminal: false, physicalSettled: false, started: false, createdAt: Date.now(), cancelled: false };
    op.cancel = () => { op.cancelled = true; if (session.remoteManagement === op && session.connectInProgress) session.cancelConnect = true; };
    session.remoteManagement = op;
    this.tokens.delete(groupId);
    this.operations.set(op.id, op); this.requests.set(requestId, op.id); this.record(op);
    op.timer = setTimeout(() => this.cancel(op.id, 'TIMEOUT'), MANAGE_LIMITS.timeoutMs); op.timer.unref?.();
    queueMicrotask(() => { void this.run(op, body, options, group, session); });
    return this.snapshot(op);
  }
  async run(op, body, options, group, session) {
    try {
      if (op.cancelled || this.stopped) throw apiError('CANCELLED', 'Management cancelled before execution', 409);
      if (op.kind !== 'open') this.serial.control.validateRemote(op.groupId, body.sessionId, body.leaseId, this.owner);
      if (op.kind !== 'open') {
        const state = this.serial.control.state(session);
        if (state.pending || state.writeBlocked) throw apiError('BUSY', 'Serial writes must settle before management', 409);
      }
      op.state = 'running'; op.started = true; this.record(op);
      this.serial.control.pauseAutomation(op.groupId);
      if (op.kind !== 'open') await this.serial.closeManaged(op.groupId, op);
      if (op.cancelled || this.stopped) throw apiError('CANCELLED', 'Management stopped before opening', 409);
      if (op.kind !== 'close') {
        await this.serial.connect({ groupId: op.groupId, path: group.path, ...options, requestId: `remote-${op.id}`, managementToken: op, remote: true });
        if (!session.remoteSessionId) throw apiError('HISTORY_UNAVAILABLE', 'Port opened but no readable history was created', 409);
      }
      op.result = { groupId: op.groupId, sessionId: op.kind === 'close' ? null : session.remoteSessionId, connected: op.kind !== 'close',
        ...(op.kind !== 'close' ? { serialOptions: options } : {}) };
      if (!op.terminal) op.state = 'succeeded';
    } catch (error) {
      op.error = { code: error.status ? error.code : 'SERIAL_MANAGEMENT_FAILED', message: error.status ? error.message : 'Serial connection change failed; inspect group state locally' };
      if (!op.terminal) op.state = op.cancelled ? 'cancelled' : 'failed';
    } finally {
      clearTimeout(op.timer); op.terminal = true; op.physicalSettled = true; op.finishedAt = this.now();
      if (session.remoteManagement === op) session.remoteManagement = null;
      this.record(op);
    }
  }
  cancel(id, code = 'CANCELLED') {
    const op = this.get(id);
    if (!op.terminal) { op.cancel(); op.state = op.started ? 'indeterminate' : 'cancelled'; op.terminal = true; op.error = { code, message: 'Cancellation cannot undo a physical change; inspect physicalSettled and group state' }; this.record(op); }
    return this.snapshot(op);
  }
  stop() { this.stopped = true; for (const op of this.operations.values()) if (!op.terminal) this.cancel(op.id, 'SERVICE_STOPPING'); }
}
module.exports = { ManagementService, MANAGE_LIMITS, serialOptions };
