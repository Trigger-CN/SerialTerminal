'use strict';

const http = require('node:http');
const https = require('node:https');
const { apiError } = require('./api-contract');

const DISCOVER = Symbol('setup capability discovery');

class ApiClient {
  constructor({ target, endpoint, expectedServiceId, token }) {
    const url = new URL(endpoint);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || !expectedServiceId || !token) throw apiError('INVALID_TARGET', 'Endpoint, expectedServiceId and credentials are required');
    if (url.protocol === 'http:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw apiError('INVALID_TARGET', 'Plain HTTP is restricted to loopback endpoints');
    if (url.pathname.replace(/\/$/, '') !== '/api/v1') throw apiError('INVALID_TARGET', 'Endpoint path must be /api/v1');
    this.url = url; this.target = target; this.serviceId = expectedServiceId; this.token = token; this.instanceId = null;
  }
  request(route, { query = {}, signal, timeoutMs = 30000, method = 'GET', body, requestId } = {}) {
    if (this.serviceId === DISCOVER && (route !== 'capabilities' || method !== 'GET')) return Promise.reject(apiError('INVALID_ARGUMENT', 'Discovery is restricted to capabilities'));
    if (method === 'POST' && (!this.instanceId || !requestId)) return Promise.reject(apiError('INVALID_ARGUMENT', 'Probe capabilities and supply requestId before mutations'));
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const url = new URL(this.url.href);
    url.pathname = `${this.url.pathname.replace(/\/$/, '')}/${route}`;
    for (const [key, value] of Object.entries(query)) if (value !== undefined) url.searchParams.set(key, String(value));
    return new Promise((resolve, reject) => {
      const request = (url.protocol === 'http:' ? http : https).request(url, {
        method, headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/json',
          ...(method === 'POST' ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload || ''),
            'X-Service-Id': this.serviceId, 'X-Server-Instance-Id': this.instanceId, 'Idempotency-Key': requestId } : {}) }, signal, agent: false
      }, response => {
        const parts = []; let size = 0;
        response.on('data', chunk => {
          size += chunk.length;
          if (size > 2 * 1024 * 1024) { request.destroy(apiError('RESPONSE_TOO_LARGE', 'API response exceeds client budget')); return; }
          parts.push(chunk);
        });
        response.on('error', reject);
        response.on('end', () => {
          try {
            if (response.statusCode >= 300 && response.statusCode < 400) throw apiError('REDIRECT_REJECTED', 'API redirects are not followed');
            const value = JSON.parse(Buffer.concat(parts).toString('utf8'));
            if (this.serviceId === DISCOVER) {
              if (!value.ok || response.statusCode !== 200) throw apiError(response.statusCode === 401 ? 'UNAUTHENTICATED' : 'SETUP_PROBE_FAILED', 'Connection or credential verification failed', response.statusCode);
              if (typeof value.meta?.serviceId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value.meta.serviceId) || value.data?.serviceId !== value.meta.serviceId) throw apiError('INVALID_RESPONSE', 'Invalid service identity');
              this.serviceId = value.meta.serviceId;
            }
            if (value.meta?.serviceId !== this.serviceId) throw apiError('SERVICE_ID_MISMATCH', 'Connected service does not match target');
            if (typeof value.meta?.serverInstanceId !== 'string') throw apiError('INVALID_RESPONSE', 'Missing service instance identity');
            if (this.instanceId && this.instanceId !== value.meta.serverInstanceId) throw apiError('INSTANCE_CHANGED', 'Service restarted; refresh sessions and cursors');
            this.instanceId = value.meta.serverInstanceId;
            if (!value.ok || response.statusCode !== 200) throw apiError(value.error?.code || 'API_ERROR', value.error?.message || 'API request failed', response.statusCode, value.error?.details);
            resolve({ ...value, meta: { ...value.meta, target: this.target } });
          } catch (error) { reject(error); }
        });
      });
      request.end(payload);
      const timer = setTimeout(() => request.destroy(apiError('NETWORK_ERROR', 'API request timed out')), timeoutMs);
      request.on('close', () => clearTimeout(timer));
      request.on('error', reject);
    });
  }
}
async function discoverService(options, requestOptions) {
  const result = await new ApiClient({ ...options, expectedServiceId: DISCOVER }).request('capabilities', requestOptions);
  return { serviceId: result.meta.serviceId, serverInstanceId: result.meta.serverInstanceId };
}
module.exports = { ApiClient, discoverService };
