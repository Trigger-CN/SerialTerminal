'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DecoderSource } = require('./decoder-source');
const { normalizeReceiveCodec, PIGWEED_CODEC_ID } = require('./config');
const { prepareDecoder, readManifest, codecError } = require('./external-decoder');
const { decodeFile } = require('./offline');
const { ProjectionStream } = require('./projection-stream');
const { ProjectionHistory } = require('./projection-history');

async function assertExportTarget(outputPath, protectedPaths) {
  const outputKey = path.resolve(outputPath).toLowerCase();
  let destination = null;
  try { destination = await fs.promises.stat(outputPath); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  for (const file of protectedPaths) {
    if (path.resolve(file).toLowerCase() === outputKey) throw codecError('SAME_FILE', 'Cannot overwrite the input or firmware resource');
    const stat = await fs.promises.stat(file);
    if (destination && stat.dev === destination.dev && stat.ino === destination.ino) throw codecError('SAME_FILE', 'Cannot overwrite the input or firmware resource');
  }
  if (destination) throw codecError('OUTPUT_EXISTS', 'Output file already exists; choose another path');
}
async function commitTemporaryOutput(temporaryPath, outputPath) {
  try {
    await fs.promises.link(temporaryPath, outputPath);
  } catch (error) {
    if (error.code === 'EEXIST') throw codecError('OUTPUT_EXISTS', 'Output file already exists; choose another path');
    throw error;
  }
  await fs.promises.unlink(temporaryPath);
}
function createLogCodecService({ ipcMain, dialog, getWindow, builtinDirectory, getGroupConfig, saveGroupConfig, onProjectionError = () => {} }) {
  const connections = new Map(), projectionListeners = new Set();
  const projectionHistory = new ProjectionHistory();
  const publish = event => {
    projectionHistory.append(event);
    for (const listener of [...projectionListeners]) {
      try { listener(event); } catch (error) { onProjectionError(error); }
    }
  };
  const approvals = new Set();
  const selections = new Map();
  const acknowledgements = new Map();
  const offlineJobs = new Map();
  const emit = (channel, payload) => {
    const window = getWindow();
    if (window && !window.isDestroyed()) window.webContents.send(channel, payload);
  };
  async function prepare(config, confirm = true) {
    const prepared = await prepareDecoder(config, builtinDirectory);
    if (!prepared.manifest || prepared.builtin || approvals.has(prepared.fingerprint)) return prepared;
    if (!confirm) throw codecError('APPROVAL_REQUIRED', 'Enable this external decoder locally before connecting');
    const result = await dialog.showMessageBox(getWindow(), {
      type: 'warning', title: 'External log decoder / 外部日志解码器',
      message: 'This decoder runs local code with your user permissions.\n此解码器将以当前用户权限执行本地代码。',
      detail: `${prepared.manifest.name}\n${prepared.executable}\n${prepared.args.join('\n')}\n${prepared.directory}`,
      buttons: ['Cancel / 取消', 'Run / 运行'], defaultId: 0, cancelId: 0
    });
    if (result.response !== 1) throw codecError('APPROVAL_REQUIRED', 'Decoder execution was not approved');
    approvals.add(prepared.fingerprint);
    return prepared;
  }
  function createConnection(groupId, sessionId) {
    const connection = { groupId, sessionId, state: { state: 'ready', codecId: 'plain' } };
    connection.projection = new ProjectionStream({ onEvent: publish });
    connection.source = new DecoderSource({
      onEvents: events => { connection.projection.accept(events); emit('serial-decoded-output', { groupId, sessionId, events }); },
      onState: state => {
        if (state.projectionId !== connection.state.projectionId) connection.state = {};
        connection.state = { ...connection.state, ...state };
        connection.projection.state({ ...connection.state, prepared: connection.source.prepared });
        emit('serial-decoder-state', { groupId, sessionId, ...connection.state });
      }
    });
    connections.set(groupId, connection);
    return connection;
  }
  async function start(groupId, sessionId, config, requestId) {
    const connection = createConnection(groupId, sessionId);
    emit('serial-decoder-started', { groupId, sessionId, requestId });
    try {
      const normalized = normalizeReceiveCodec(config);
      const prepared = await prepare(normalized.enabled ? normalized : { codecId: 'plain' });
      await connection.source.select(prepared);
    } catch (error) { connection.source.fallback(error); }
    return connection;
  }
  function finish(groupId, sessionId) {
    const connection = connections.get(groupId);
    if (!connection || connection.sessionId !== sessionId) return Promise.resolve();
    if (connection.finishPromise) return connection.finishPromise;
    connection.finishPromise = (async () => {
      await connection.source.finish('disconnect');
      const window = getWindow();
      if (window && !window.isDestroyed()) {
        await new Promise(resolve => {
          const key = `${groupId}:${sessionId}`;
          const timer = setTimeout(() => { acknowledgements.delete(key); resolve(); }, 1500);
          acknowledgements.set(key, () => { clearTimeout(timer); acknowledgements.delete(key); resolve(); });
          emit('serial-decoder-ended', { groupId, sessionId });
        });
      }
      if (connections.get(groupId) === connection) connections.delete(groupId);
    })();
    return connection.finishPromise;
  }
  ipcMain.on('serial-decoder-ack', (event, payload = {}) => acknowledgements.get(`${payload.groupId}:${payload.sessionId}`)?.());
  ipcMain.handle('log-codec-describe', async (event, config) => {
    const normalized = normalizeReceiveCodec(config);
    const manifest = await readManifest(normalized.codecId === PIGWEED_CODEC_ID ? path.join(builtinDirectory, 'decoder.json') : normalized.manifestPath);
    return manifest;
  });
  ipcMain.handle('log-codec-select-file', async (event, kind) => {
    const result = await dialog.showOpenDialog(getWindow(), {
      title: kind === 'manifest' ? 'Select decoder.json' : kind === 'firmware' ? 'Select firmware ELF / token CSV' : 'Select decoder resource / executable',
      properties: [kind === 'directory' ? 'openDirectory' : 'openFile'],
      ...(kind === 'manifest' ? { filters: [{ name: 'JSON', extensions: ['json'] }] } : {}),
      ...(kind === 'firmware' ? { filters: [{ name: 'Firmware ELF / token CSV', extensions: ['elf', 'csv'] }] } : {})
    });
    return result.canceled ? null : result.filePaths[0];
  });
  ipcMain.handle('log-codec-apply', async (event, request = {}) => {
    const groupId = request.groupId;
    if (!getGroupConfig(groupId)) throw codecError('UNKNOWN_GROUP', 'Serial group no longer exists');
    if (selections.has(groupId)) throw codecError('DECODER_BUSY', 'A decoder change is already in progress');
    selections.set(groupId, true);
    try {
      const config = normalizeReceiveCodec(request.config);
      const runtimeConfig = config.enabled ? config : { codecId: 'plain' };
      const prepared = await prepare(runtimeConfig);
      const connection = connections.get(groupId);
      if (connection) await connection.source.select(prepared);
      else if (config.enabled && prepared.manifest) {
        const probe = new DecoderSource({ onEvents: () => {} });
        try { await probe.select(prepared); await probe.finish('probe'); } finally { await probe.dispose(); }
      }
      if (!getGroupConfig(groupId) || (connection && connections.get(groupId) !== connection)) throw codecError('SOURCE_CLOSED', 'Serial source changed while applying decoder');
      saveGroupConfig(groupId, config);
      return { config, state: connection?.state || { codecId: runtimeConfig.codecId, state: 'configured' } };
    } finally { selections.delete(groupId); }
  });
  ipcMain.handle('log-codec-status', (event, groupId) => connections.get(groupId)?.state || null);
  ipcMain.handle('log-codec-offline', async (event, request = {}) => {
    if (typeof request.jobId !== 'string' || !/^[\w-]{1,80}$/.test(request.jobId) || offlineJobs.size) throw codecError('DECODER_BUSY', 'Another offline decoder is running');
    const job = { cancelled: false };
    offlineJobs.set(request.jobId, job);
    let temporaryOutput = null;
    try {
      const prepared = await prepare(request.config);
      const input = await dialog.showOpenDialog(getWindow(), { title: 'Open log / 打开日志', properties: ['openFile'] });
      if (input.canceled || job.cancelled) return { cancelled: true };
      const inputPath = input.filePaths[0];
      let outputPath = null;
      if (request.export) {
        const output = await dialog.showSaveDialog(getWindow(), { title: 'Export decoded log / 导出解码日志', defaultPath: `${inputPath}.decoded.txt` });
        if (output.canceled || job.cancelled) return { cancelled: true };
        outputPath = output.filePath;
        const protectedPaths = [inputPath, ...Object.values(prepared.resources || {}).map(resource => resource.path)];
        await assertExportTarget(outputPath, protectedPaths);
        temporaryOutput = path.join(path.dirname(outputPath), `.serial-decoded-${require('node:crypto').randomUUID()}.tmp`);
      }
      const result = await decodeFile({ inputPath, outputPath: temporaryOutput, prepared, encoding: request.encoding, job,
        onProgress: progress => emit('log-codec-offline-progress', { jobId: request.jobId, ...progress }) });
      if (job.cancelled) return { cancelled: true };
      if (outputPath) {
        const protectedPaths = [inputPath, ...Object.values(prepared.resources || {}).map(resource => resource.path)];
        await assertExportTarget(outputPath, protectedPaths);
        await commitTemporaryOutput(temporaryOutput, outputPath);
        temporaryOutput = null;
      }
      return { ...result, outputPath };
    } catch (error) {
      if (job.cancelled) return { cancelled: true };
      throw error;
    } finally {
      if (temporaryOutput) await fs.promises.unlink(temporaryOutput).catch(() => {});
      offlineJobs.delete(request.jobId);
    }
  });
  ipcMain.on('log-codec-offline-cancel', (_event, jobId) => {
    const job = offlineJobs.get(jobId);
    if (job) { job.cancelled = true; job.cancel?.(); }
  });
  return {
    start, finish, prepare, projectionHistory,
    bindSession(groupId, sessionId, remoteSessionId) {
      const connection = connections.get(groupId);
      if (connection?.sessionId === sessionId) connection.projection.bind(remoteSessionId);
    },
    subscribeProjections(listener) { projectionListeners.add(listener); return () => projectionListeners.delete(listener); },
    async drain() {
      await Promise.all(Array.from(connections.values(), connection => finish(connection.groupId, connection.sessionId)));
    },
    push(groupId, sessionId, bytes, receivedAt, sourceRecord) {
      const connection = connections.get(groupId);
      if (connection?.sessionId === sessionId) connection.source.push(bytes, receivedAt, sourceRecord);
    },
    dispose() {
      for (const job of offlineJobs.values()) { job.cancelled = true; job.cancel?.(); }
      for (const connection of connections.values()) connection.source.dispose();
      connections.clear();
      projectionListeners.clear();
      projectionHistory.clear();
      for (const resolve of acknowledgements.values()) resolve();
    }
  };
}
module.exports = { createLogCodecService, assertExportTarget, commitTemporaryOutput };
