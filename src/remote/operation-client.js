'use strict';

const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { performance } = require('node:perf_hooks');
const { apiError } = require('./api-contract');

async function waitOperation(client, initial, { leaseId, signal, timeoutMs = 65000 } = {}) {
  let result = initial, renewAt = 0;
  const deadline = performance.now() + timeoutMs;
  try {
    while (!result.data.terminal) {
      if (performance.now() >= deadline) throw apiError('NETWORK_ERROR', 'Client wait ended; query the retained operation');
      if (leaseId && performance.now() >= renewAt) {
        await client.request(`leases/${leaseId}/renew`, { method: 'POST', body: { ttlMs: 30000 }, requestId: randomUUID(), signal });
        renewAt = performance.now() + 10000;
      }
      await delay(500, undefined, { signal });
      result = await client.request(`operations/${initial.data.operationId}`, { signal });
    }
    return result;
  } catch (error) {
    if (signal?.aborted) {
      try { await client.request(`operations/${initial.data.operationId}/cancel`, { method: 'POST', body: {}, requestId: randomUUID(), timeoutMs: 2000 }); } catch { /* The retained result remains queryable if cancellation could not be confirmed. */ }
    }
    error.details = { ...error.details, operationId: initial.data.operationId, requestId: initial.data.requestId, serverInstanceId: client.instanceId };
    throw error;
  }
}
module.exports = { waitOperation };
