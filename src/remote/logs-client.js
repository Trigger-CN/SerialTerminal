'use strict';

const { apiError, integer } = require('./api-contract');
const LOG_OUTPUT_BYTES = 1024 * 1024;
const MCP_LOG_PAGE_BYTES = 256 * 1024;

function logReadLimits(capabilities) {
  if (!capabilities?.features?.logs) throw apiError('FORBIDDEN', 'Log publication is not enabled on this service', 403);
  if (!Array.isArray(capabilities.views) || !capabilities.views.includes('logs') || capabilities.logPolicyVersion !== 1) throw apiError('INVALID_RESPONSE', 'Unsupported log view or publication policy');
  const limits = capabilities.logLimits;
  if (!limits || !['pageEvents', 'maxPageEvents', 'resultBytes', 'minResultBytes', 'maxResultBytes'].every(key => Number.isSafeInteger(limits[key]))
      || limits.pageEvents < 1 || limits.pageEvents > limits.maxPageEvents || limits.maxPageEvents > 256
      || limits.minResultBytes < 1024 || limits.minResultBytes > limits.resultBytes || limits.resultBytes > limits.maxResultBytes
      || limits.maxResultBytes > LOG_OUTPUT_BYTES) throw apiError('INVALID_RESPONSE', 'Unsupported log read limits');
  return limits;
}

async function readLogs(client, capabilities, input, { signal, pageBytes = LOG_OUTPUT_BYTES } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
      || Object.keys(input).some(key => !['sessionId', 'projectionId', 'serverInstanceId', 'start', 'cursor', 'maxEvents', 'maxResultBytes'].includes(key))
      || typeof input.sessionId !== 'string' || !/^[\w-]{1,100}$/.test(input.sessionId)
      || typeof input.projectionId !== 'string' || !/^[\w.-]{1,128}$/.test(input.projectionId)
      || typeof input.serverInstanceId !== 'string' || !input.serverInstanceId
      || (input.start !== undefined && !['now', 'earliest'].includes(input.start))
      || (input.cursor !== undefined && (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > 100 || input.start !== undefined)))
    throw apiError('INVALID_ARGUMENT', 'Logs require explicit session, projection, instance and a valid start or cursor');
  if (client.instanceId !== input.serverInstanceId) throw apiError('INSTANCE_CHANGED', 'Requested instance is no longer running');
  const limits = logReadLimits(capabilities);
  // ApiClient adds target to meta; reserve that exact overhead and the CLI newline before requesting a whole page.
  const targetBytes = client.target === undefined ? 0 : Buffer.byteLength(JSON.stringify({ target: client.target })) - 1;
  const maximum = Math.min(limits.maxResultBytes, pageBytes, LOG_OUTPUT_BYTES - targetBytes - 1);
  if (maximum < limits.minResultBytes) throw apiError('RESULT_TOO_LARGE', 'Target metadata leaves no room for a log page', 413);
  const maxEvents = integer(input.maxEvents, limits.pageEvents, 1, limits.maxPageEvents, 'maxEvents');
  const maxResultBytes = integer(input.maxResultBytes, Math.min(limits.resultBytes, maximum), limits.minResultBytes, maximum, 'maxResultBytes');
  const result = await client.request(`sessions/${input.sessionId}/output`, { signal, query: {
    view: 'logs', projectionId: input.projectionId, start: input.start, cursor: input.cursor, maxEvents, maxResultBytes
  } });
  const data = result.data;
  if (data?.sessionId !== input.sessionId || data.projectionId !== input.projectionId || data.policyVersion !== 1 || data.view !== 'logs'
      || !Array.isArray(data.events) || data.events.length > maxEvents || typeof data.nextCursor !== 'string' || !data.nextCursor
      || typeof data.truncated !== 'boolean' || typeof data.completed !== 'boolean'
      || data.projectionState?.sessionId !== input.sessionId || data.projectionState.projectionId !== input.projectionId
      || data.projectionState.policyVersion !== 1
      || data.events.some(event => !event || event.schemaVersion !== 1 || event.sessionId !== input.sessionId || event.projectionId !== input.projectionId))
    throw apiError('INVALID_RESPONSE', 'Log page does not match the requested projection or policy');
  if (Buffer.byteLength(JSON.stringify(result)) > maxResultBytes + targetBytes)
    throw apiError('RESPONSE_TOO_LARGE', 'Log page exceeds the requested result budget', 413);
  return result;
}

module.exports = { readLogs, logReadLimits, LOG_OUTPUT_BYTES, MCP_LOG_PAGE_BYTES };
