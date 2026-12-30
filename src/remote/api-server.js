'use strict';

const http = require('node:http');
const { timingSafeEqual, randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { LIMITS, apiError } = require('./api-contract');
const { OperationService, OP_LIMITS } = require('./operation-service');
const { AuditJournal } = require('./audit-journal');
const { ProjectionReader, POLICY_VERSION } = require('../log-codecs/projection-history');
const { ManagementService, MANAGE_LIMITS } = require('./management-service');

function sameSecret(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(actual), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
async function jsonBody(req, maxBytes = 4096) {
  if (req.headers['content-type'] !== 'application/json') throw apiError('INVALID_ARGUMENT', 'application/json is required');
  const parts = []; let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > maxBytes) throw apiError('PAYLOAD_TOO_LARGE', 'JSON request exceeds body budget', 413);
    parts.push(part);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw apiError('INVALID_ARGUMENT', 'Invalid JSON body'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw apiError('INVALID_ARGUMENT', 'JSON object required');
  return value;
}
function createApiServer({ history, serviceId, token, groups, control, controlGroups = [], writeGroups = [], allowedHosts = [], port = 17321, auditLimits,
  projectionHistory, logPublications = [], serialService, listPorts, manageGroups = [], managementConfig = [] }) {
  if (!Array.isArray(groups) || !groups.length || groups.some(id => typeof id !== 'string' || !id)) throw apiError('INVALID_ARGUMENT', 'At least one authorized group is required');
  if (typeof token !== 'string' || token.length < 32 || !serviceId) throw apiError('INVALID_ARGUMENT', 'Service identity and token are required');
  const instanceId = randomUUID();
  let requests = 0, rateStart = Date.now(), rateCount = 0, stopping = false, stopPromise;
  if (controlGroups.some(id => !groups.includes(id)) || (controlGroups.length && !control)) throw apiError('INVALID_ARGUMENT', 'Control requires a shared controller and readable groups');
  if (!Array.isArray(writeGroups) || writeGroups.some(id => !controlGroups.includes(id))) throw apiError('INVALID_ARGUMENT', 'Write groups must have control authorization');
  if (!Array.isArray(manageGroups) || manageGroups.some(id => !controlGroups.includes(id)) ||
    (manageGroups.length && (!serialService || typeof listPorts !== 'function'))) throw apiError('INVALID_ARGUMENT', 'Management requires explicit control groups and shared serial service');
  const managed = manageGroups.map(id => {
    const group = managementConfig.find(group => group.id === id);
    if (!group || typeof group.portPath !== 'string' || !group.portPath || group.portPath.length > 512 || /[\x00-\x1f\x7f]/.test(group.portPath)) throw apiError('INVALID_ARGUMENT', 'Configure each manageable group port locally first');
    return group;
  });
  if (!Array.isArray(logPublications) || logPublications.length > 128 || (logPublications.length && !projectionHistory))
    throw apiError('INVALID_ARGUMENT', 'Log publications require retained projection history');
  const publicationIds = new Set();
  const publications = logPublications.map(item => {
    if (!item || Object.keys(item).some(key => !['sessionId', 'projectionId', 'policyVersion'].includes(key))
        || typeof item.sessionId !== 'string' || typeof item.projectionId !== 'string' || item.policyVersion !== POLICY_VERSION
        || publicationIds.has(item.projectionId)) throw apiError('INVALID_ARGUMENT', 'Select distinct existing projections and their policy version');
    const session = history.get(item.sessionId);
    if (!groups.includes(session.groupId)) throw apiError('INVALID_ARGUMENT', 'Published projections require a readable group');
    projectionHistory.get(item.sessionId, item.projectionId); publicationIds.add(item.projectionId);
    return { sessionId: item.sessionId, projectionId: item.projectionId, policyVersion: POLICY_VERSION };
  });
  const logs = projectionHistory ? new ProjectionReader(projectionHistory, publications) : null;
  const audit = new AuditJournal({ limits: auditLimits });
  const unsubscribeAudit = control?.subscribe((groupId, reason, event) => {
    if (!groups.includes(groupId) || !event || (event.owner && event.owner !== instanceId)) return;
    audit.append('control', { principal: ['taken-local', 'automation-resumed'].includes(reason) ? 'local' : ['acquired', 'renewed', 'released'].includes(reason) ? 'shared-token' : 'system',
      action: reason, groupId, sessionId: event.sessionId, generation: event.generation,
      mode: event.mode, automationPaused: event.automationPaused });
  });
  const operations = new OperationService({ history, control, owner: instanceId, audit });
  const management = manageGroups.length ? new ManagementService({ serial: serialService, history, groups: managed, listPorts, owner: instanceId, audit }) : null;
  const getOperation = id => management?.operations.has(id) ? management.snapshot(management.get(id)) : operations.snapshot(operations.get(id));
  const receipts = new Map();
  const describe = session => ({ ...history.describe(session), ...(control ? { control: session.connected ? control.snapshot(session.groupId) : { mode: 'ended' } } : {}),
    ...(publications.length ? { projections: logs.list(session.id) } : {}) });
  const hosts = new Set(allowedHosts);
  const meta = () => ({ apiVersion: 'v1', serviceId, serverInstanceId: instanceId });
  const send = (res, status, value) => {
    if (res.destroyed) return;
    const body = JSON.stringify(value);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
  };
  const authorized = id => {
    const s = history.get(id);
    if (!groups.includes(s.groupId)) throw apiError('SESSION_NOT_FOUND', 'Session is unavailable', 404);
    return s;
  };
  const server = http.createServer(async (req, res) => {
    const controller = new AbortController();
    res.on('close', () => controller.abort());
    let requestAudit;
    requests++;
    try {
      if (stopping) throw apiError('SERVICE_STOPPING', 'Service is stopping', 503);
      if (requests > 32) throw apiError('CAPACITY_EXCEEDED', 'Too many requests', 429);
      if (Date.now() - rateStart >= 1000) { rateStart = Date.now(); rateCount = 0; }
      if (++rateCount > 100) throw apiError('RATE_LIMITED', 'Request rate exceeded', 429);
      if (!hosts.has(req.headers.host) || req.headers.origin !== undefined) throw apiError('FORBIDDEN', 'Host or Origin is not allowed', 403);
      if (!sameSecret(req.headers.authorization, `Bearer ${token}`)) throw apiError('UNAUTHENTICATED', 'API credentials required', 401);
      if (!['GET', 'POST'].includes(req.method)) throw apiError('METHOD_NOT_ALLOWED', 'Unsupported method', 405);
      if (req.method === 'GET' && (req.headers['transfer-encoding'] || (req.headers['content-length'] && req.headers['content-length'] !== '0'))) throw apiError('INVALID_ARGUMENT', 'GET body is not accepted');
      if (req.url.length > 4096) throw apiError('INVALID_ARGUMENT', 'URL is too long');
      const url = new URL(req.url, 'http://localhost');
      let data;
      if (req.method === 'POST') {
        const acquire = /^\/api\/v1\/sessions\/([\w-]+)\/leases$/.exec(url.pathname);
        const change = /^\/api\/v1\/leases\/([\w-]+)\/(renew|release)$/.exec(url.pathname);
        const action = /^\/api\/v1\/sessions\/([\w-]+)\/(write|wait-for|exchange)$/.exec(url.pathname);
        const cancel = /^\/api\/v1\/operations\/([\w-]+)\/cancel$/.exec(url.pathname);
        const manage = /^\/api\/v1\/groups\/([\w-]+)\/(open|close|configure)$/.exec(url.pathname);
        if (!acquire && !change && !action && !cancel && !manage) throw apiError('METHOD_NOT_ALLOWED', 'Unsupported mutation endpoint', 405);
        requestAudit = { principal: 'shared-token', action: acquire ? 'acquire' : change ? change[2] : action ? action[2] : manage ? manage[2] : 'cancel',
          requestId: req.headers['idempotency-key'], outcome: 'rejected' };
        if (manage && !management) throw apiError('FORBIDDEN', 'Serial management is not authorized locally', 403);
        if ((acquire || change) && (!control || !controlGroups.length)) throw apiError('FORBIDDEN', 'Remote control is not authorized locally', 403);
        if (action && action[2] !== 'wait-for' && !writeGroups.length) throw apiError('METHOD_NOT_ALLOWED', 'Remote writes are not authorized locally', 405);
        if (url.search) throw apiError('INVALID_ARGUMENT', 'Mutation queries are not accepted');
        if (req.headers['x-service-id'] !== serviceId || req.headers['x-server-instance-id'] !== instanceId) throw apiError('INSTANCE_CHANGED', 'Verify service and instance before changing control', 409);
        const key = req.headers['idempotency-key'];
        if (typeof key !== 'string' || !/^[\w-]{1,100}$/.test(key)) throw apiError('INVALID_ARGUMENT', 'Idempotency-Key is required');
        const body = await jsonBody(req, action ? 524288 : 4096);
        if (stopping || controller.signal.aborted) throw apiError('SERVICE_STOPPING', 'Request ended before acceptance', 503);
        management?.prune();
        if (!manage && management?.requests.has(key)) throw apiError('IDEMPOTENCY_CONFLICT', 'Request key already used for management', 409);
        if (manage) {
          if (receipts.has(key) || operations.requests.has(key)) throw apiError('IDEMPOTENCY_CONFLICT', 'Request key already used for another action', 409);
          requestAudit.groupId = manage[1];
          if (management.requests.has(key)) requestAudit.outcome = 'replayed';
          data = management.submit(manage[1], manage[2], body, key);
        } else {
        if (action) {
          if (receipts.has(key)) throw apiError('IDEMPOTENCY_CONFLICT', 'Request key already used for lease control', 409);
          const session = authorized(action[1]);
          if (action[2] !== 'wait-for' && !writeGroups.includes(session.groupId)) throw apiError('FORBIDDEN', 'Group has no write authorization', 403);
          requestAudit.groupId = session.groupId; requestAudit.sessionId = session.id;
          operations.prune();
          if (operations.requests.has(key)) requestAudit.outcome = 'replayed';
          data = operations.submit(session, action[2], body, key);
        } else {
        if (operations.requests.has(key)) throw apiError('IDEMPOTENCY_CONFLICT', 'Request key already used for an operation', 409);
        const allowed = cancel ? [] : acquire ? ['controller', 'ttlMs'] : change[2] === 'renew' ? ['ttlMs'] : [];
        if (Object.keys(body).some(key => !allowed.includes(key))) throw apiError('INVALID_ARGUMENT', 'Unknown lease field');
        const signature = JSON.stringify([url.pathname, Object.keys(body).sort().map(key => [key, body[key]])]);
        for (const [id, receipt] of receipts) if (performance.now() - receipt.time >= 600000) receipts.delete(id);
        const previous = receipts.get(key);
        if (previous) {
          if (previous.signature !== signature) throw apiError('IDEMPOTENCY_CONFLICT', 'Request key was used with different input', 409);
          requestAudit.outcome = 'replayed';
          data = previous.operationId ? getOperation(previous.operationId) : previous.data;
        } else {
          if (receipts.size >= 1000) throw apiError('CAPACITY_EXCEEDED', 'Lease receipt retention is full', 429);
          if (cancel) data = management?.operations.has(cancel[1]) ? management.cancel(cancel[1]) : operations.cancel(cancel[1]);
          else if (acquire) {
            const session = authorized(acquire[1]);
            requestAudit.groupId = session.groupId; requestAudit.sessionId = session.id;
            if (!controlGroups.includes(session.groupId)) throw apiError('FORBIDDEN', 'Group is read-only', 403);
            data = control.acquire(session.groupId, session.id, body, instanceId);
          } else {
            const entry = control.leases.get(change[1]);
            if (entry?.state.lease?.owner === instanceId && groups.includes(entry.session.groupId)) {
              requestAudit.groupId = entry.session.groupId; requestAudit.sessionId = entry.session.remoteSessionId;
            }
            data = change[2] === 'renew' ? control.renew(change[1], instanceId, body.ttlMs) : control.release(change[1], instanceId);
          }
          receipts.set(key, { signature, ...(cancel ? { operationId: data.operationId } : { data }), time: performance.now() });
        }
        }
        }
        if (requestAudit.outcome !== 'replayed') requestAudit.outcome = 'accepted';
        if (data.operationId) {
          const op = management?.operations.has(data.operationId) ? management.get(data.operationId) : operations.get(data.operationId);
          requestAudit.operationId = op.id; requestAudit.sessionId = op.sessionId; requestAudit.groupId = op.groupId;
        }
      } else if (url.pathname === '/api/v1/capabilities') {
        if (url.search) throw apiError('INVALID_ARGUMENT', 'Unknown query parameters');
        data = { serviceId, serverInstanceId: instanceId, apiVersion: 'v1',
          features: { read: true, control: controlGroups.length > 0, write: writeGroups.length > 0, operations: true, audit: true, manage: !!management, logs: publications.length > 0, mcp: false },
          controlGroups, writeGroups, auditLimits: audit.limits, operationLimits: OP_LIMITS, leaseLimits: { defaultTtlMs: 30000, maxTtlMs: 120000, receiptRetentionMs: 600000, receipts: 1000 },
          ...(management ? { manageGroups, manageLimits: MANAGE_LIMITS } : {}),
          ...(publications.length ? { logLimits: { ...logs.limits }, logPolicyVersion: POLICY_VERSION } : {}),
          views: ['raw', 'text', ...(publications.length ? ['logs'] : [])], encodings: ['utf8', 'ascii', 'gbk'], limits: { ...LIMITS, ...history.limits } };
      } else if (url.pathname === '/api/v1/groups' || url.pathname === '/api/v1/ports') {
        if (url.search) throw apiError('INVALID_ARGUMENT', 'Unknown management query parameters');
        if (!management) throw apiError('FORBIDDEN', 'Serial management is not authorized locally', 403);
        data = url.pathname.endsWith('/groups') ? management.list() : await management.ports();
      } else if (url.pathname === '/api/v1/audit') {
        const options = {};
        for (const [key, value] of url.searchParams) {
          if (Object.hasOwn(options, key)) throw apiError('INVALID_ARGUMENT', 'Duplicate audit parameter');
          Object.defineProperty(options, key, { value, enumerable: true });
        }
        data = audit.read(options);
      } else if (url.pathname === '/api/v1/sessions') {
        if (url.search) throw apiError('INVALID_ARGUMENT', 'Unknown query parameters');
        history.prune();
        data = [...history.sessions.values()].filter(s => groups.includes(s.groupId)).map(describe);
      } else {
        const operation = /^\/api\/v1\/operations\/([\w-]+)$/.exec(url.pathname);
        const request = /^\/api\/v1\/requests\/([\w-]+)$/.exec(url.pathname);
        if (operation || request) {
          if (url.search) throw apiError('INVALID_ARGUMENT', 'Unknown operation query parameters');
          if (operation) data = getOperation(operation[1]);
          else data = management?.requests.has(request[1]) ? management.byRequest(request[1]) : operations.byRequest(request[1]);
        } else {
        const match = /^\/api\/v1\/sessions\/([\w-]+)(\/output)?$/.exec(url.pathname);
        if (!match) throw apiError('NOT_FOUND', 'Unknown endpoint', 404);
        const session = authorized(match[1]);
        if (!match[2]) {
          if (url.search) throw apiError('INVALID_ARGUMENT', 'Unknown query parameters');
          data = describe(session);
        } else {
          const options = {};
          for (const [key, value] of url.searchParams) {
            if (Object.hasOwn(options, key)) throw apiError('INVALID_ARGUMENT', 'Duplicate query parameter');
            Object.defineProperty(options, key, { value, enumerable: true });
          }
          if (options.view === 'logs') {
            if (!publications.length) throw apiError('FORBIDDEN', 'Log publication is not authorized locally', 403);
            const { view, projectionId, ...readOptions } = options;
            if (!projectionId) throw apiError('INVALID_ARGUMENT', 'An explicit projectionId is required for logs');
            send(res, 200, logs.read(session.id, projectionId, readOptions, meta()));
            return;
          }
          if (options.cursor && !history.cursors.has(options.cursor)) throw apiError('CURSOR_INVALID', 'Cursor expired or belongs to a previous API instance');
          data = await history.read(session.id, options, controller.signal);
        }
        }
      }
      send(res, 200, { ok: true, data, meta: meta() });
    } catch (error) {
      if (requestAudit) { requestAudit.outcome = 'rejected'; requestAudit.code = error.status ? error.code : 'INTERNAL_ERROR'; }
      const status = error.status || 500;
      send(res, status, { ok: false, error: { code: error.code && error.status ? error.code : 'INTERNAL_ERROR',
        message: error.status ? error.message : 'Internal service error', retryable: false, details: error.status ? error.details : {} }, meta: meta() });
    } finally { if (requestAudit) audit.append('request', requestAudit); requests--; }
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 30000;
  server.maxHeadersCount = 32;
  return {
    async start() {
      history.cursors.clear();
      try {
        await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => { server.removeListener('error', reject); resolve(); }); });
      } catch (error) { operations.stop(); management?.stop(); unsubscribeAudit?.(); throw error; }
      const actualPort = server.address().port;
      hosts.add(`127.0.0.1:${actualPort}`); hosts.add(`localhost:${actualPort}`);
      audit.append('service', { principal: 'system', action: 'started' });
      return { endpoint: `http://127.0.0.1:${actualPort}/api/v1`, ...meta() };
    },
    allowForwardedPort(value) {
      if (stopping || !server.listening || !Number.isInteger(value) || value < 1 || value > 65535) throw apiError('INVALID_ARGUMENT', 'Invalid forwarded port');
      const added = [`127.0.0.1:${value}`, `localhost:${value}`].filter(host => !hosts.has(host));
      for (const host of added) hosts.add(host);
      return () => { for (const host of added) hosts.delete(host); };
    },
    stop() {
      if (stopPromise) return stopPromise;
      stopping = true; operations.stop(); management?.stop(); history.cancelReads(); control?.releaseOwner(instanceId);
      logs?.clear();
      audit.append('service', { principal: 'local', action: 'stopped' }); unsubscribeAudit?.();
      stopPromise = new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
      return stopPromise;
    },
    server, meta, operations, management, audit
  };
}
module.exports = { createApiServer };
