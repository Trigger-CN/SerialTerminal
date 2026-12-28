#!/usr/bin/env node
'use strict';

const { isSea } = require('node:sea');
const { basename } = require('node:path');
const { loadConfig, targetEntry, credentialFile, targetClient } = require('../src/remote/target-config');
const { readToken, saveCredential } = require('../src/remote/credentials');
const { apiError } = require('../src/remote/api-contract');
const { waitOperation } = require('../src/remote/operation-client');
const { readLogs } = require('../src/remote/logs-client');
const { setup } = require('../src/remote/setup-client');
const { capture } = require('../src/remote/capture-client');

const HELP = `SerialTerminal client (Node >= 22.12)
  node cli/st.js setup [--endpoint URL] [--target NAME] [--service-id ID] [--token-stdin]
  node cli/st.js --settoken TOKEN [--endpoint URL] [--target NAME] [--service-id ID]
  node cli/st.js check --json
  node cli/st.js --config FILE targets list --json
  node cli/st.js --config FILE --target NAME targets inspect --json
  node cli/st.js --config FILE --target NAME credentials set [--token-stdin] --json
  node cli/st.js --config FILE --target NAME --settoken TOKEN --json
  node cli/st.js --config FILE --target NAME check --token-stdin --json
  node cli/st.js --config FILE --target NAME sessions list --json
  node cli/st.js --config FILE --target NAME check [--session ID] --json
  node cli/st.js --config FILE --target NAME audit read --instance ID --start earliest --max-events 100 --json
  node cli/st.js --config FILE --target NAME logs read --session ID --projection ID --instance ID --start earliest --max-events 100 --max-result-bytes 131072 --json
  node cli/st.js --config FILE --target NAME output read --session ID --start earliest --view text --json
  node cli/st.js --config FILE --target NAME output follow --session ID --cursor CURSOR --view text --format ndjson
  node cli/st.js --config FILE --target NAME output follow --session ID --format text [--encoding utf8]
  node cli/st.js capture --session ID --instance ID --start now --duration-ms 20000 --max-bytes 65536 --json
  node cli/st.js --config FILE --target NAME control acquire --session ID --instance ID --request-id ID --controller NAME --ttl-ms 30000 --json
  node cli/st.js --config FILE --target NAME control renew --lease ID --instance ID --request-id ID --ttl-ms 30000 --json
  node cli/st.js --config FILE --target NAME control release --lease ID --instance ID --request-id ID --json
  node cli/st.js --config FILE --target NAME exchange --session ID --instance ID --lease ID --request-id ID --text AT --newline crlf --expect-text OK --wait --json
  node cli/st.js --config FILE --target NAME write --session ID --instance ID --lease ID --request-id ID --hex "00 0D" --json
  node cli/st.js --config FILE --target NAME wait-for --session ID --instance ID --request-id ID --cursor RAW_CURSOR --expect-text READY --wait --json
  node cli/st.js --config FILE --target NAME operation get --id ID --instance ID --json
  node cli/st.js --config FILE --target NAME operation find --request-id ID --instance ID --json
  node cli/st.js --config FILE --target NAME operation cancel --id ID --instance ID --request-id ID --json
  node cli/st.js --config FILE --target NAME mcp serve --stdio
Target config: {"targets":{"lab":{"endpoint":"http://127.0.0.1:17322/api/v1","expectedServiceId":"...","tokenEnv":"LAB_TOKEN"}}}
Credentials: exactly one tokenEnv or tokenFile per target. tokenFile is relative to the config file, contains version/target/serviceId/token JSON, and must be current-user-only.
Run without arguments in a terminal, or use setup, to verify access and create config/credentials automatically.
Default config: ./targets.json (or --config / SERIALTERMINAL_CONFIG). First target: lab; default endpoint: loopback port 17322.
setup / standalone --settoken validates online; first identity requires terminal confirmation or --service-id from B. Pinned identities never change silently.
credentials set is the advanced offline NEW tokenFile-only path; it does not change target configuration.
--token-stdin temporarily overrides the configured source for ordinary API commands; does not save.
WARNING: --settoken values can appear in shell history and process listings. Prefer hidden input or --token-stdin.
capture returns one compact JSON sample; duration/snapshot/limits are normal stops. Check stopReason, hasMore and nextCursor; no content filtering.
follow --format text emits decoded serial text only (no added newline); --json / --view raw conflict. Control sequences reach your terminal unchanged.
follow is read-only. Ctrl+C stops the local reader (exit 130), never sends serial input; diagnostics go to stderr.
MCP never prompts or consumes credential stdin. SSH tunnels are managed separately.
`;
function parse(args) {
  const options = {}, words = [];
  const flags = new Set(['json', 'help', 'wait', 'stdio', 'token-stdin']);
  const values = new Set(['config', 'target', 'endpoint', 'service-id', 'settoken', 'session', 'projection', 'start', 'cursor', 'view', 'encoding', 'duration-ms', 'max-bytes', 'max-events', 'max-result-bytes', 'timeout-ms', 'format', 'lease', 'instance', 'request-id', 'controller', 'ttl-ms', 'text', 'hex', 'base64', 'newline', 'expect-text', 'expect-hex', 'match-encoding', 'max-response-bytes', 'id']);
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith('--')) { words.push(args[i]); continue; }
    const key = args[i].slice(2);
    if (Object.hasOwn(options, key) || (!flags.has(key) && !values.has(key))) throw apiError('INVALID_ARGUMENT', 'Unknown or duplicate option; use --help');
    if (flags.has(key)) options[key] = true;
    else {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw apiError('INVALID_ARGUMENT', `Missing value for ${key}`);
      options[key] = args[++i];
    }
  }
  return { options, command: words.join(' ') };
}
async function followOutput(client, route, query, { stdout, signal, text }) {
  const controller = new AbortController();
  const cancel = () => controller.abort(apiError('CANCELLED', 'Output follow cancelled'));
  const failed = error => controller.abort(apiError('OUTPUT_ERROR', 'Client output failed; serial session was not modified', 500, { causeCode: error.code || 'WRITE_FAILED' }));
  const closed = () => controller.abort(apiError('OUTPUT_CLOSED', 'Client output closed; serial session was not modified'));
  const cleanup = () => { stdout.removeListener('error', failed); stdout.removeListener('close', closed); };
  stdout.on('error', failed); stdout.on('close', closed);
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  if (stdout.destroyed || stdout.writableEnded) closed();
  try {
    while (true) {
      controller.signal.throwIfAborted();
      const result = await client.request(route, { query, signal: controller.signal });
      const chunk = text ? result.data.text : JSON.stringify(result) + '\n';
      if (text && typeof chunk !== 'string') throw apiError('INVALID_RESPONSE', 'Text output is missing');
      controller.signal.throwIfAborted();
      if (chunk.length) await new Promise((resolve, reject) => {
        // One page at a time, including the final page, bounds slow-pipe buffering.
        const abort = () => { stdout.destroy(); reject(controller.signal.reason); };
        controller.signal.addEventListener('abort', abort, { once: true });
        const done = error => {
          controller.signal.removeEventListener('abort', abort);
          if (error) { failed(error); stdout.destroy(); reject(controller.signal.reason); }
          else resolve();
        };
        try { stdout.write(chunk, done); } catch (error) { done(error); }
      });
      if (result.data.completed) return;
      query.cursor = result.data.nextCursor; delete query.start;
    }
  } catch (error) {
    throw controller.signal.aborted ? controller.signal.reason : error;
  } finally {
    signal?.removeEventListener('abort', cancel);
    // A cancelled/failed pending write can still emit an asynchronous error.
    if (stdout.destroyed && !stdout.closed) stdout.once('close', cleanup);
    else cleanup();
  }
}
async function run(args, { env = process.env, stdout = process.stdout, stdin = process.stdin, stderr = process.stderr, signal } = {}) {
  const { options: o, command: requestedCommand } = parse(args);
  const settingToken = Object.hasOwn(o, 'settoken');
  if (settingToken && (o.help || o['token-stdin'] || (requestedCommand && !['credentials set', 'setup'].includes(requestedCommand)))) throw apiError('INVALID_ARGUMENT', '--settoken cannot be combined with another command, --help or --token-stdin');
  const command = (settingToken && requestedCommand !== 'credentials set') || requestedCommand === 'setup' || (!args.length && stdin.isTTY) ? 'setup' : requestedCommand;
  if (command === 'setup' && !o.help) {
    const allowed = new Set(['config', 'target', 'endpoint', 'service-id', 'settoken', 'token-stdin', 'json']);
    for (const key of Object.keys(o)) if (!allowed.has(key)) throw apiError('INVALID_ARGUMENT', 'Unsupported setup option; use --help');
    const data = await setup(o, { env, input: stdin, output: stderr, signal });
    stdout.write(JSON.stringify({ ok: true, data }) + '\n');
    return;
  }
  if (o.help || !command) {
    stdout.write(isSea() ? HELP.replace('SerialTerminal client (Node >= 22.12)', 'SerialTerminal standalone client (Node runtime included)').replaceAll('node cli/st.js', basename(process.execPath)) : HELP);
    return;
  }
  const common = ['config', 'target', 'json', ...(command === 'credentials set' ? ['settoken'] : [])];
  const outputOptions = ['session', 'start', 'cursor', 'view', 'encoding', 'max-bytes', 'timeout-ms', 'format'];
  const captureOptions = ['session', 'instance', 'view', 'encoding', 'projection', 'start', 'cursor', 'duration-ms', 'max-bytes', 'max-events'];
  const controlOptions = command === 'control acquire' ? ['session', 'instance', 'request-id', 'controller', 'ttl-ms']
    : command === 'control renew' ? ['lease', 'instance', 'request-id', 'ttl-ms'] : ['lease', 'instance', 'request-id'];
  const operationOptions = ['instance', 'request-id', 'id'];
  const submitOptions = ['session', 'instance', 'request-id', 'timeout-ms', 'wait', ...(command === 'wait-for' ? ['cursor'] : ['lease', 'text', 'hex', 'base64', 'encoding', 'newline']), ...(command === 'write' ? [] : ['expect-text', 'expect-hex', 'match-encoding', 'max-response-bytes'])];
  const allowed = new Set([...common, ...(!['mcp serve', 'targets list'].includes(command) ? ['token-stdin'] : []), ...(command === 'mcp serve' ? ['stdio'] : command === 'check' ? ['session'] : command === 'capture' ? captureOptions : command === 'logs read' ? ['session', 'projection', 'instance', 'start', 'cursor', 'max-events', 'max-result-bytes'] : command === 'audit read' ? ['instance', 'start', 'cursor', 'max-events'] : command.startsWith('output ') ? outputOptions : command.startsWith('control ') ? controlOptions : command.startsWith('operation ') ? operationOptions : ['write', 'wait-for', 'exchange'].includes(command) ? submitOptions : [])]);
  for (const key of Object.keys(o)) if (!allowed.has(key)) throw apiError('INVALID_ARGUMENT', `Option ${key} is not valid for this command`);
  const configFile = o.config || env.SERIALTERMINAL_CONFIG || 'targets.json';
  let config;
  try { config = loadConfig(configFile); }
  catch (error) {
    if (error.code === 'ENOENT') throw apiError('INVALID_CONFIG', 'No target configuration found. Run st setup first; no JSON editing is needed');
    throw error;
  }
  if (command === 'targets list') {
    stdout.write(JSON.stringify({ ok: true, data: Object.entries(config.targets).map(([target, value]) => ({ target, expectedServiceId: value?.expectedServiceId, default: config.defaultTarget === target })) }) + '\n');
    return;
  }
  const target = o.target || config.defaultTarget;
  if (command === 'mcp serve' && (!o.target || !o.stdio || o.json)) throw apiError('INVALID_ARGUMENT', 'MCP requires explicit --target and --stdio; stdout is protocol only');
  const entry = targetEntry(config, target);
  if (command === 'credentials set') {
    if (!o.target || !entry.tokenFile) throw apiError('INVALID_ARGUMENT', 'credentials set requires explicit --target configured with tokenFile');
    // Validate the route without reading an existing credential or making a request.
    targetClient(config, target, env, 'validation-only');
    stderr.write('Saving an unencrypted local credential with current-user-only permissions; existing files are never overwritten.\n');
    if (settingToken) stderr.write('Warning: --settoken can expose credentials through shell history and process listings; hidden input or --token-stdin is safer.\n');
    const token = settingToken ? o.settoken : await readToken({ input: stdin, prompt: stderr, fromStdin: !!o['token-stdin'], signal });
    if (signal?.aborted) throw apiError('CANCELLED', 'Credential setup cancelled');
    saveCredential(credentialFile(config, entry), target, entry.expectedServiceId, token);
    stdout.write(JSON.stringify({ ok: true, data: { target, saved: true, encrypted: false } }) + '\n');
    return;
  }
  const knownCommands = ['mcp serve', 'check', 'targets inspect', 'capabilities', 'sessions list', 'capture', 'logs read', 'audit read', 'output read', 'output follow', 'control acquire', 'control renew', 'control release', 'write', 'wait-for', 'exchange', 'operation get', 'operation find', 'operation cancel'];
  if (!knownCommands.includes(command)) throw apiError('INVALID_ARGUMENT', 'Unknown command; use --help');
  const token = o['token-stdin'] ? await readToken({ input: stdin, prompt: stderr, fromStdin: true, signal }) : undefined;
  const client = targetClient(config, target, env, token);
  if (command === 'mcp serve') {
    const { serveMcp } = require('../src/remote/mcp-server');
    const server = await serveMcp(client, { output: stdout });
    const stop = () => { void server.close(); };
    signal?.addEventListener('abort', stop, { once: true });
    process.once('SIGTERM', stop);
    if (signal?.aborted) stop();
    try { await server.done; }
    finally { signal?.removeEventListener('abort', stop); process.removeListener('SIGTERM', stop); }
    return;
  }
  let result;
  if (command === 'check') {
    if (o.session && !/^[\w-]+$/.test(o.session)) throw apiError('INVALID_ARGUMENT', 'Invalid --session');
    const capabilities = await client.request('capabilities', { signal });
    const sessions = await client.request('sessions', { signal });
    const data = { capabilities: capabilities.data, sessions: sessions.data };
    if (o.session) {
      data.output = (await client.request(`sessions/${o.session}/output`, { query: { start: 'earliest', view: 'text', encoding: 'utf8', maxBytes: 4096 }, signal })).data;
    }
    stdout.write(JSON.stringify({ ok: true, data, meta: sessions.meta }) + '\n');
    return;
  }
  if (command === 'targets inspect' || command === 'capabilities') result = await client.request('capabilities', { signal });
  else if (command === 'sessions list') result = await client.request('sessions', { signal });
  else if (command === 'capture') {
    if (!o.session || !o.instance) throw apiError('INVALID_ARGUMENT', '--session and --instance are required for capture');
    const capabilities = await client.request('capabilities', { signal });
    result = await capture(client, capabilities.data, { sessionId: o.session, serverInstanceId: o.instance,
      view: o.view, encoding: o.encoding, projectionId: o.projection, start: o.start, cursor: o.cursor,
      durationMs: o['duration-ms'], maxBytes: o['max-bytes'], maxEvents: o['max-events'] }, signal);
  }
  else if (command === 'logs read') {
    if (!o.instance || !o.session || !o.projection) throw apiError('INVALID_ARGUMENT', '--instance, --session and --projection are required for logs');
    const capabilities = await client.request('capabilities', { signal });
    result = await readLogs(client, capabilities.data, { sessionId: o.session, projectionId: o.projection, serverInstanceId: o.instance,
      start: o.start, cursor: o.cursor, maxEvents: o['max-events'], maxResultBytes: o['max-result-bytes'] }, { signal });
  }
  else if (command === 'audit read') {
    if (!o.instance) throw apiError('INVALID_ARGUMENT', '--instance is required for audit reads');
    await client.request('capabilities', { signal });
    if (client.instanceId !== o.instance) throw apiError('INSTANCE_CHANGED', 'Requested instance is no longer running');
    result = await client.request('audit', { signal, query: { start: o.start, cursor: o.cursor, maxEvents: o['max-events'] } });
  }
  else if (['control acquire', 'control renew', 'control release'].includes(command)) {
    if (!o.instance || !o['request-id'] || !/^[\w-]{1,100}$/.test(o['request-id'])) throw apiError('INVALID_ARGUMENT', '--instance and --request-id are required');
    const acquiring = command === 'control acquire', id = acquiring ? o.session : o.lease;
    if (!id || !/^[\w-]+$/.test(id)) throw apiError('INVALID_ARGUMENT', acquiring ? '--session is required' : '--lease is required');
    await client.request('capabilities', { signal });
    if (client.instanceId !== o.instance) throw apiError('INSTANCE_CHANGED', 'Requested instance is no longer running');
    const route = acquiring ? `sessions/${id}/leases` : `leases/${id}/${command.split(' ')[1]}`;
    const body = acquiring ? { controller: o.controller, ttlMs: o['ttl-ms'] } : command === 'control renew' ? { ttlMs: o['ttl-ms'] } : {};
    result = await client.request(route, { method: 'POST', body, requestId: o['request-id'], signal });
  }
  else if (['write', 'wait-for', 'exchange'].includes(command) || command.startsWith('operation ')) {
    if (!o.instance) throw apiError('INVALID_ARGUMENT', '--instance is required for operations');
    await client.request('capabilities', { signal });
    if (client.instanceId !== o.instance) throw apiError('INSTANCE_CHANGED', 'Requested instance is no longer running');
    const validId = value => typeof value === 'string' && /^[\w-]{1,100}$/.test(value);
    if (command.startsWith('operation ')) {
      if (command === 'operation find') {
        if (!validId(o['request-id']) || o.id) throw apiError('INVALID_ARGUMENT', 'find requires only --request-id');
        result = await client.request(`requests/${o['request-id']}`, { signal });
      } else {
        if (!validId(o.id)) throw apiError('INVALID_ARGUMENT', '--id is required');
        if (command === 'operation get') {
          if (o['request-id']) throw apiError('INVALID_ARGUMENT', 'get does not take request-id');
          result = await client.request(`operations/${o.id}`, { signal });
        } else if (command === 'operation cancel' && validId(o['request-id'])) result = await client.request(`operations/${o.id}/cancel`, { method: 'POST', body: {}, requestId: o['request-id'], signal });
        else throw apiError('INVALID_ARGUMENT', 'Unknown operation command or missing request-id');
      }
    } else {
      if (!validId(o.session) || !validId(o['request-id'])) throw apiError('INVALID_ARGUMENT', '--session and --request-id are required');
      const body = {};
      if (command !== 'wait-for') {
        if (!validId(o.lease)) throw apiError('INVALID_ARGUMENT', '--lease is required');
        if (['text', 'hex', 'base64'].filter(key => o[key] !== undefined).length !== 1) throw apiError('INVALID_ARGUMENT', 'Choose exactly one of --text/--hex/--base64');
        body.leaseId = o.lease;
        if (o.text !== undefined) body.payload = { type: 'text', text: o.text, encoding: o.encoding, newline: o.newline };
        else {
          if (o.encoding || o.newline) throw apiError('INVALID_ARGUMENT', 'Binary payloads do not accept encoding/newline');
          body.payload = o.hex !== undefined ? { type: 'hex', hex: o.hex } : { type: 'bytes', base64: o.base64 };
        }
      } else body.cursor = o.cursor;
      if (command === 'write') body.timeoutMs = o['timeout-ms'];
      else {
        if (['expect-text', 'expect-hex'].filter(key => o[key] !== undefined).length !== 1) throw apiError('INVALID_ARGUMENT', 'Choose --expect-text or --expect-hex');
        if (o['expect-hex'] !== undefined && o['match-encoding']) throw apiError('INVALID_ARGUMENT', 'bytesHex matcher has no encoding');
        body.waitFor = { type: o['expect-text'] !== undefined ? 'text' : 'bytesHex', value: o['expect-text'] ?? o['expect-hex'], encoding: o['match-encoding'], timeoutMs: o['timeout-ms'] };
        body.maxResponseBytes = o['max-response-bytes'];
      }
      try { result = await client.request(`sessions/${o.session}/${command}`, { method: 'POST', body, requestId: o['request-id'], signal }); }
      catch (error) { error.details = { ...error.details, requestId: o['request-id'], serverInstanceId: o.instance, sessionId: o.session }; throw error; }
      if (o.wait) result = await waitOperation(client, result, { leaseId: o.lease, signal });
    }
    if (o.wait && result.data.terminal && result.data.state !== 'succeeded') {
      const op = result.data;
      throw apiError(op.error?.code || 'OPERATION_FAILED', 'Operation ended: ' + op.state, op.completionReason === 'TIMEOUT' ? 408 : 409, { operation: op });
    }
  }
  else if (command === 'output read' || command === 'output follow') {
    if (!o.session || !/^[\w-]+$/.test(o.session)) throw apiError('INVALID_ARGUMENT', '--session is required');
    if (o.view && !['raw', 'text'].includes(o.view)) throw apiError('INVALID_ARGUMENT', 'output supports raw/text; use logs read for a fixed projection');
    const text = o.format === 'text';
    if (text && (command !== 'output follow' || o.json || (o.view && o.view !== 'text'))) throw apiError('INVALID_ARGUMENT', '--format text requires output follow without --json or --view raw');
    if (text && o.start && o.cursor) throw apiError('INVALID_ARGUMENT', '--start and --cursor are mutually exclusive');
    const query = { view: o.view || (text ? 'text' : 'raw'), encoding: o.encoding, start: o.start, cursor: o.cursor, maxBytes: o['max-bytes'], timeoutMs: o['timeout-ms'] };
    if (command === 'output follow') {
      if (!['ndjson', 'text'].includes(o.format)) throw apiError('INVALID_ARGUMENT', 'follow requires --format ndjson or text');
      if (query.timeoutMs === undefined) query.timeoutMs = 25000;
      if (Number(query.timeoutMs) === 0) throw apiError('INVALID_ARGUMENT', 'follow timeout must be positive');
      await followOutput(client, `sessions/${o.session}/output`, query, { stdout, signal, text });
      return;
    }
    result = await client.request(`sessions/${o.session}/output`, { query, signal });
  } else throw apiError('INVALID_ARGUMENT', 'Unknown command; use --help');
  stdout.write(JSON.stringify(result) + '\n');
}
function exitCode(error) {
  if (error.details?.operation?.executionUnknown) return 6;
  if (error.code === 'TIMEOUT') return 5;
  if (['UNAUTHENTICATED', 'FORBIDDEN', 'INVALID_CREDENTIAL'].includes(error.code) || error.code?.startsWith('CREDENTIAL_')) return 3;
  if (['SERVICE_ID_MISMATCH', 'INSTANCE_CHANGED', 'CURSOR_INVALID', 'HISTORY_GAP', 'AUDIT_GAP', 'PROJECTION_GAP'].includes(error.code)) return 4;
  if (error.code?.startsWith('INVALID') || error.code?.startsWith('TARGET') || error instanceof SyntaxError) return 2;
  return error.status >= 400 ? 7 : 6;
}
if (require.main === module) {
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  run(process.argv.slice(2), { signal: controller.signal }).catch(error => {
    if (controller.signal.aborted || error.code === 'CANCELLED') {
      process.stderr.write(JSON.stringify({ ok: false, error: { code: 'CANCELLED', message: 'Client cancelled; query retained operation/request before retrying', details: error.details || {} } }) + '\n');
      process.exitCode = 130; return;
    }
    process.stderr.write(JSON.stringify({ ok: false, error: { code: error.code || 'CLIENT_ERROR', message: error.message, details: error.details || {} } }) + '\n');
    process.exitCode = exitCode(error);
  });
}
module.exports = { run, parse, exitCode };
