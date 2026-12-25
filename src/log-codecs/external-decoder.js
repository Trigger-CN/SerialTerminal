'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const { normalizeReceiveCodec, plainObject, PIGWEED_CODEC_ID } = require('./config');

const LIMITS = Object.freeze({ maxFeedBytes: 65536, maxPendingBytes: 1048576, maxLineBytes: 8388608, maxQueueBytes: 8388608 });
const codecError = (code, message) => Object.assign(new Error(message), { code });
async function hashFile(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function readManifest(file) {
  const stat = await fs.promises.stat(file);
  if (!stat.isFile() || stat.size > 65536) throw codecError('INVALID_MANIFEST', 'Decoder manifest must be a JSON file no larger than 64 KiB');
  const data = JSON.parse(await fs.promises.readFile(file, 'utf8'));
  if (!plainObject(data) || data.manifestVersion !== 1 || data.protocolVersion !== 1 || !/^[\w.-]{1,128}$/.test(data.id || '')
      || typeof data.name !== 'string' || data.name.length > 256 || data.capabilities?.decode !== true || !plainObject(data.launch)) {
    throw codecError('INVALID_MANIFEST', 'Expected a version 1 decoder manifest with decode capability and launch settings');
  }
  if (!Array.isArray(data.launch.args) || data.launch.args.some(arg => typeof arg !== 'string' || arg.length > 32768)
      || data.launch.args.length > 64) throw codecError('INVALID_MANIFEST', 'Invalid decoder arguments');
  if (data.launch.executable !== undefined && typeof data.launch.executable !== 'string') throw codecError('INVALID_MANIFEST', 'Invalid decoder executable');
  const resources = data.resourceInputs || [];
  const settings = data.settings || [];
  if (!Array.isArray(resources) || resources.length > 16 || !Array.isArray(settings) || settings.length > 32) throw codecError('INVALID_MANIFEST', 'Too many decoder configuration fields');
  const keys = new Set();
  for (const field of [...resources, ...settings]) {
    if (!plainObject(field) || !/^[a-zA-Z][\w-]{0,63}$/.test(field.key || '') || keys.has(field.key)) throw codecError('INVALID_MANIFEST', 'Invalid or duplicate configuration key');
    keys.add(field.key);
  }
  for (const field of resources) {
    if (!Array.isArray(field.acceptedFormats) || !field.acceptedFormats.length || field.acceptedFormats.some(format => typeof format !== 'string')) throw codecError('INVALID_MANIFEST', 'Resource formats are required');
  }
  for (const field of settings) {
    if (!['file', 'directory', 'string', 'number', 'boolean', 'enum'].includes(field.type)
        || (field.type === 'enum' && (!Array.isArray(field.values) || field.values.some(value => typeof value !== 'string')))) throw codecError('INVALID_MANIFEST', 'Unsupported configuration field');
  }
  return { ...data, resourceInputs: resources, settings, manifestPath: path.resolve(file) };
}

async function prepareDecoder(value, builtinDirectory) {
  const config = normalizeReceiveCodec(value);
  if (config.codecId === 'plain') return { config, manifest: null };
  const builtin = config.codecId === PIGWEED_CODEC_ID;
  const manifestPath = builtin ? path.join(builtinDirectory, 'decoder.json') : config.manifestPath;
  const manifest = await readManifest(manifestPath);
  if (manifest.id !== config.codecId || (!builtin && ['plain', PIGWEED_CODEC_ID].includes(manifest.id))) throw codecError('INVALID_MANIFEST', 'Decoder ID does not match the selected manifest');
  const directory = path.dirname(manifest.manifestPath);
  const expand = text => {
    const expanded = text.replace(/\$\{adapterDir\}/g, directory);
    if (/\$\{/.test(expanded) || expanded.includes('\0')) throw codecError('INVALID_LAUNCH', 'Unsupported launch variable');
    return path.isAbsolute(expanded) ? path.normalize(expanded) : expanded;
  };
  const executable = config.executable || (manifest.launch.executable ? expand(manifest.launch.executable) : manifest.launch.runtime === 'python' ? 'python' : manifest.launch.runtime === 'node' ? 'node' : '');
  if (!executable || /\.(bat|cmd)$/i.test(executable)) throw codecError('INVALID_LAUNCH', 'Select a Python/Node executable or a native decoder program');
  const args = manifest.launch.args.map(expand);
  const resources = {};
  for (const field of manifest.resourceInputs) {
    const binding = config.resourceBindings[field.key];
    if (!binding?.path) {
      if (field.required) throw codecError('RESOURCE_REQUIRED', `Select ${field.label || field.key}`);
      continue;
    }
    if (!field.acceptedFormats.includes(binding.format)) throw codecError('INVALID_RESOURCE', `Unsupported format for ${field.key}`);
    const file = path.resolve(binding.path);
    if (!(await fs.promises.stat(file)).isFile()) throw codecError('INVALID_RESOURCE', `${field.key} is not a regular file`);
    resources[field.key] = { path: file, format: binding.format, sha256: await hashFile(file) };
  }
  const options = {};
  for (const field of manifest.settings) {
    const option = config.options[field.key] ?? field.default;
    if (option === undefined || option === '') {
      if (field.required) throw codecError('INVALID_OPTIONS', `Enter ${field.label || field.key}`);
      continue;
    }
    if ((field.type === 'boolean' && typeof option !== 'boolean')
        || (field.type === 'number' && (typeof option !== 'number' || !Number.isFinite(option) || option < (field.min ?? -Infinity) || option > (field.max ?? Infinity)))
        || (!['number', 'boolean'].includes(field.type) && typeof option !== 'string')
        || (field.type === 'enum' && !field.values.includes(option))) throw codecError('INVALID_OPTIONS', `Invalid ${field.key}`);
    if (['file', 'directory'].includes(field.type)) {
      const stat = await fs.promises.stat(option);
      if (field.type === 'file' ? !stat.isFile() : !stat.isDirectory()) throw codecError('INVALID_OPTIONS', `Invalid ${field.key} path`);
    }
    options[field.key] = option;
  }
  const fingerprint = crypto.createHash('sha256').update(JSON.stringify({ manifest, executable, args }));
  if (path.isAbsolute(executable)) fingerprint.update(await hashFile(executable));
  for (const argument of args) {
    if (path.isAbsolute(argument) && fs.existsSync(argument) && (await fs.promises.stat(argument)).isFile()) fingerprint.update(await hashFile(argument));
  }
  return { config, manifest, executable, args, directory, resources, options, builtin, fingerprint: fingerprint.digest('hex') };
}

function validateResult(result, previous, inputEnd, finishing = false) {
  if (!Number.isSafeInteger(result.committed) || result.committed < previous || result.committed > inputEnd
      || (finishing && result.committed !== inputEnd) || inputEnd - result.committed > LIMITS.maxPendingBytes
      || !Array.isArray(result.units) || result.units.length > 32768 || !Array.isArray(result.diagnostics) || result.diagnostics.length > 256) {
    throw codecError('INVALID_RESULT', 'Invalid decoder commit or output limits');
  }
  let recordCount = 0;
  let outputBytes = 0;
  let cursor = previous;
  for (const unit of result.units) {
    if (!plainObject(unit) || unit.start !== cursor || !Number.isSafeInteger(unit.end) || unit.end <= cursor || unit.end > result.committed) throw codecError('INVALID_RESULT', 'Decoder ranges must cover the committed prefix without gaps or overlap');
    cursor = unit.end;
    if (unit.kind === 'raw') continue;
    if (unit.kind !== 'records' || !Array.isArray(unit.records) || !unit.records.length || unit.records.length > 4096) throw codecError('INVALID_RESULT', 'Unknown or empty output unit');
    for (const record of unit.records) {
      if (++recordCount > 32768) throw codecError('OUTPUT_LIMIT', 'Too many records');
      if (!plainObject(record) || typeof record.message !== 'string' || !['none', 'lf', 'crlf'].includes(record.ending)) throw codecError('INVALID_RESULT', 'Invalid log record');
      for (const key of ['level', 'module', 'file']) if (record[key] !== undefined && typeof record[key] !== 'string') throw codecError('INVALID_RESULT', `Invalid record ${key}`);
      if (record.line !== undefined && (!Number.isSafeInteger(record.line) || record.line < 0)) throw codecError('INVALID_RESULT', 'Invalid source line');
      for (const key of ['level', 'module', 'file']) if (record[key]?.length > 4096) throw codecError('INVALID_RESULT', `Record ${key} is too long`);
      outputBytes += Buffer.byteLength(record.message, 'utf8') + ['level', 'module', 'file'].reduce((total, key) => total + Buffer.byteLength(record[key] || '', 'utf8'), 0);
      if (outputBytes > 2 * 1024 * 1024) throw codecError('OUTPUT_LIMIT', 'Too much decoded text in one response');
      if (record.attributes !== undefined) {
        if (!plainObject(record.attributes) || Buffer.byteLength(JSON.stringify(record.attributes)) > 65536) throw codecError('INVALID_RESULT', 'Record attributes exceed limits');
        const stack = [[record.attributes, 0]];
        let count = 0;
        while (stack.length) {
          const [value, depth] = stack.pop();
          if (++count > 2048 || depth > 8) throw codecError('INVALID_RESULT', 'Record attributes exceed nesting limits');
          if (value && typeof value === 'object') for (const item of Object.values(value)) stack.push([item, depth + 1]);
        }
      }
    }
  }
  if (cursor !== result.committed) throw codecError('INVALID_RESULT', 'Missing decoder output');
  for (const diagnostic of result.diagnostics) if (!plainObject(diagnostic) || typeof diagnostic.message !== 'string' || diagnostic.message.length > 16384 || (diagnostic.code !== undefined && (typeof diagnostic.code !== 'string' || diagnostic.code.length > 128))) throw codecError('INVALID_RESULT', 'Invalid diagnostic');
  if (result.firmwareMatch?.status === 'mismatched') throw codecError('FIRMWARE_MISMATCH', 'Decoder reported a firmware build mismatch');
  return result;
}

class ExternalDecoder extends EventEmitter {
  constructor(prepared, { requestTimeoutMs = 10000, initTimeoutMs = 30000 } = {}) {
    super();
    this.prepared = prepared;
    this.requestTimeoutMs = requestTimeoutMs;
    this.initTimeoutMs = initTimeoutMs;
    this.runId = crypto.randomUUID();
    this.id = 0;
    this.offset = 0;
    this.committed = 0;
    this.pending = null;
    this.buffer = Buffer.alloc(0);
    this.stderr = '';
    this.closed = false;
  }
  async start(kind = 'serial') {
    const { executable, args, directory, resources, options, manifest } = this.prepared;
    this.child = spawn(executable, args, { cwd: directory, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
    this.stopped = new Promise(resolve => this.child.once('close', resolve));
    this.child.on('error', error => this.fail(error));
    this.child.on('exit', (code, signal) => { if (!this.closed) this.fail(codecError('DECODER_EXITED', `Decoder exited (${code ?? signal})${this.stderr ? `: ${this.stderr.slice(-1000)}` : ''}`)); });
    this.child.stdin.on('error', error => this.fail(error));
    this.child.stdout.on('data', data => this.read(data));
    this.child.stderr.on('data', data => { this.stderr = (this.stderr + data.toString('utf8')).slice(-262144); });
    const ready = await this.request('init', { protocolVersion: 1, optionsVersion: manifest.optionsVersion || 1, options, resources, limits: LIMITS, source: { kind } }, 'ready', this.initTimeoutMs);
    if (ready.protocolVersion !== 1 || !Array.isArray(ready.resources) || ready.firmwareMatch?.status === 'mismatched') throw codecError('INVALID_READY', 'Decoder did not accept the protocol/resources');
    for (const [key, resource] of Object.entries(resources)) {
      const actual = ready.resources.find(item => item.key === key);
      if (!actual || actual.validation !== 'valid' || actual.sha256 !== resource.sha256) throw codecError('RESOURCE_MISMATCH', `Decoder did not validate ${key}`);
    }
    this.ready = ready;
    return this;
  }
  request(type, fields, expected = 'result', timeout = this.requestTimeoutMs) {
    if (this.closed) return Promise.reject(codecError('DECODER_CLOSED', 'Decoder is closed'));
    if (this.pending) return Promise.reject(codecError('DECODER_BUSY', 'Only one decoder request may be in flight'));
    const id = this.id++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.fail(codecError('DECODER_TIMEOUT', `${type} timed out`)), timeout);
      this.pending = { id, expected, resolve, reject, timer };
      this.child.stdin.write(JSON.stringify({ type, runId: this.runId, id, ...fields }) + '\n');
    });
  }
  read(data) {
    if (this.closed) return;
    this.buffer = Buffer.concat([this.buffer, data]);
    while (true) {
      const newline = this.buffer.indexOf(10);
      if (newline < 0) break;
      if (newline > LIMITS.maxLineBytes) return this.fail(codecError('OUTPUT_LIMIT', 'Decoder output line is too large'));
      const line = this.buffer.subarray(0, newline);
      this.buffer = this.buffer.subarray(newline + 1);
      try {
        const result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line));
        const pending = this.pending;
        if (!pending || result.runId !== this.runId || result.id !== pending.id) throw codecError('PROTOCOL_ERROR', 'Unexpected decoder response');
        if (result.type === 'error') throw codecError(result.code || 'DECODE_ERROR', result.message || 'Decoder error');
        if (result.type !== pending.expected) throw codecError('PROTOCOL_ERROR', 'Unexpected decoder message');
        clearTimeout(pending.timer);
        this.pending = null;
        pending.resolve(result);
      } catch (error) { this.fail(error); return; }
    }
    if (this.buffer.length > LIMITS.maxLineBytes) this.fail(codecError('OUTPUT_LIMIT', 'Unterminated decoder output is too large'));
  }
  async feed(bytes, reason) {
    const offset = this.offset;
    if (!Number.isSafeInteger(offset) || offset < 0 || bytes.length > Number.MAX_SAFE_INTEGER - offset) {
      throw codecError('OFFSET_LIMIT', 'Decoder run offset limit reached; showing original bytes until a new run is selected');
    }
    this.offset += bytes.length;
    const result = await this.request('feed', { offset, data: bytes.toString('base64'), ...(reason ? { reason } : {}) });
    validateResult(result, this.committed, this.offset);
    this.committed = result.committed;
    return result;
  }
  async finish(reason) {
    const result = await this.request('finish', { reason });
    validateResult(result, this.committed, this.offset, true);
    this.committed = result.committed;
    return result;
  }
  fail(error) {
    if (this.closed) return;
    this.closed = true;
    if (this.pending) { clearTimeout(this.pending.timer); this.pending.reject(error); this.pending = null; }
    this.child?.kill('SIGKILL');
    this.emit('failed', error);
  }
  async close() {
    if (this.closed) return this.stopped;
    try { await this.request('close', {}, 'closed', 1000); } catch { /* Terminate our own process if graceful shutdown fails. */ }
    await this.dispose();
  }
  dispose() {
    this.closed = true;
    if (this.pending) { clearTimeout(this.pending.timer); this.pending.reject(codecError('DECODER_CLOSED', 'Decoder closed')); this.pending = null; }
    this.child?.kill('SIGKILL');
    return this.stopped || Promise.resolve();
  }
}

module.exports = { LIMITS, hashFile, readManifest, prepareDecoder, validateResult, ExternalDecoder, codecError };
