'use strict';

const { SerialPortClaimTable, normalizePortKey } = require('./serial-port-claims');
const { SerialControl } = require('./serial-control');
const { SUPPORTED_TEXT_ENCODINGS } = require('./serial-codec');

class SerialSessionService {
  constructor({ createPort, history, decoder, getReceiveCodec = () => undefined,
    onCreateSession = () => {}, beforeConnect = () => {}, onConnected = () => {},
    onData = () => {}, onError = () => {}, onDisconnected = () => {}, onDrained = () => {},
    onWarning = () => {}, onControlChange = () => {}, onRemoteState = () => {}, now = () => Date.now() }) {
    Object.assign(this, { createPort, history, decoder, getReceiveCodec, onCreateSession, beforeConnect,
      onConnected, onData, onError, onDisconnected, onDrained, onWarning, onRemoteState, now });
    this.sessions = new Map();
    this.claims = new SerialPortClaimTable();
    this.control = new SerialControl({ getSession: groupId => this.get(groupId), onChange: onControlChange });
  }
  normalizeGroupId(value) {
    return (typeof value === 'string' ? value.trim() : '') || 'default';
  }
  get(groupId) { return this.sessions.get(this.normalizeGroupId(groupId)) || null; }
  getOrCreate(groupId, portPath) {
    const id = this.normalizeGroupId(groupId);
    let session = this.sessions.get(id);
    if (!session) {
      session = { groupId: id, portPath: typeof portPath === 'string' ? portPath : '', port: null,
        sessionId: 0, sendEncoding: 'utf8', newlineMode: 'crlf', cleanupComplete: true,
        connectInProgress: false, claimToken: null, cancelConnect: false, remoteSessionId: null,
        throughput: { rxCurrentBytes: 0, txCurrentBytes: 0 } };
      this.onCreateSession(session);
      this.sessions.set(id, session);
    } else if (typeof portPath === 'string' && portPath) session.portPath = portPath;
    return session;
  }
  cleanup(message, port, groupId) {
    const session = this.get(groupId);
    // A late event from an old port must not clean up this group's newer connection.
    if (!session || (port && port !== session.port)) return;
    if (session.cleanupComplete) return session.decoderDrain;
    session.cleanupComplete = true;
    this.control.disconnect(session.groupId);
    if (session.remoteSessionId) this.history.close(session.remoteSessionId);
    session.sessionId++;
    this.claims.releasePort(session.groupId, session.portPath, session.claimToken);
    session.claimToken = null;
    session.port = null;
    this.onDisconnected(session, message);
    const connectionSessionId = session.connectionSessionId;
    session.decoderDrain = (async () => {
      await this.decoder.finish(session.groupId, connectionSessionId);
      await this.onDrained(session, message || 'Serial port disconnected');
    })();
    // Port events do not await cleanup; retain the rejection to fence reconnects and report it locally.
    session.decoderDrain.catch(error => this.onError(session, error, connectionSessionId));
    return session.decoderDrain;
  }
  async closeManaged(groupId, token) {
    const session = this.get(groupId);
    if (!session || session.remoteManagement !== token || session.connectInProgress) throw new Error('Serial management ownership changed');
    const state = this.control.state(session);
    if (state.pending || state.writeBlocked) throw new Error('Serial writes are still unsettled');
    const port = session.port;
    if (port?.isOpen) {
      await new Promise((resolve, reject) => port.close(error => error ? reject(error) : resolve()));
      await this.cleanup(null, port, groupId);
    }
    if (session.decoderDrain) await session.decoderDrain;
  }
  disconnect(groupId) {
    const id = this.normalizeGroupId(groupId), session = this.get(id);
    if (!session) { this.claims.releaseGroup(id); return; }
    session.remoteManagement?.cancel();
    if (session.connectInProgress) session.cancelConnect = true;
    session.sessionId++;
    if (session.port?.isOpen) session.port.close();
    else if (!session.connectInProgress) this.cleanup(null, null, id);
  }
  async connect(options = {}) {
    const { path, baudRate, dataBits, stopBits, parity, encoding, sendEncoding, newlineMode } = options;
    const groupId = this.normalizeGroupId(options.groupId), session = this.getOrCreate(groupId);
    if (session.remoteManagement && options.managementToken !== session.remoteManagement) throw new Error('Remote serial management is still unsettled');
    if (session.connectInProgress) throw new Error('A serial connection attempt is already in progress');
    // Reserve the target before closing a working connection in this group.
    const claim = this.claims.claim(groupId, path, { retainExisting: true });
    if (!claim.ok) {
      // Keep the fixed token and readable detail used by the renderer's localized error.
      if (claim.reason === 'port-in-use') throw new Error(`SERIAL_PORT_IN_USE|${normalizePortKey(path)}|${claim.ownerGroupId}|Port ${normalizePortKey(path)} is already opened by serial group \`${claim.ownerGroupId}\``);
      throw new Error('No serial port selected');
    }
    session.connectInProgress = true;
    session.cancelConnect = false;
    try {
      if (session.port?.isOpen) {
        const oldPort = session.port;
        await new Promise((resolve, reject) => oldPort.close(error => error ? reject(error) : resolve()));
        await this.cleanup(null, oldPort, groupId);
      } else if (session.port && !session.cleanupComplete) throw new Error('A serial port is still opening');
      if (session.decoderDrain) await session.decoderDrain;
      if (session.cancelConnect) throw new Error('Serial connection cancelled');
      await this.beforeConnect(session);
      if (session.cancelConnect) throw new Error('Serial connection cancelled');
      const selectedEncoding = sendEncoding || encoding;
      session.sendEncoding = options.remote ? session.sendEncoding : SUPPORTED_TEXT_ENCODINGS.has(selectedEncoding) ? selectedEncoding : 'utf8';
      session.newlineMode = options.remote ? session.newlineMode : newlineMode || 'crlf';
      session.cleanupComplete = false;
      session.remoteSessionId = null;
      session.throughput.rxCurrentBytes = 0;
      session.throughput.txCurrentBytes = 0;
      const connectionSessionId = ++session.sessionId;
      session.connectionSessionId = connectionSessionId;
      session.rendererRequestId = options.requestId;
      session.claimToken = claim.token;
      if (options.remote) this.onRemoteState(session, 'connecting', options);
      await this.decoder.start(groupId, connectionSessionId, options.receiveCodec || this.getReceiveCodec(groupId), options.requestId);
      if (session.cancelConnect) throw new Error('Serial connection cancelled');
      return await new Promise((resolve, reject) => {
        const serialOptions = { path, baudRate: parseInt(baudRate), dataBits: parseInt(dataBits || 8),
          stopBits: parseFloat(stopBits || 1), parity: parity || 'none', autoOpen: false };
        const port = this.createPort(serialOptions);
        session.port = port;
        session.portPath = path || session.portPath;
        port.on('data', data => {
          if (session.port !== port || session.cleanupComplete || session.sessionId !== connectionSessionId || !data.length) return;
          const receivedAt = this.now();
          session.throughput.rxCurrentBytes += data.length;
          // Capture once before display batching or dropping, and pass the same evidence to every consumer.
          const sourceRecord = session.remoteSessionId ? this.history.push(session.remoteSessionId, data, receivedAt) : undefined;
          this.decoder.push(groupId, connectionSessionId, data, receivedAt, sourceRecord);
          this.onData(session, data, connectionSessionId, receivedAt, sourceRecord);
        });
        port.on('error', error => {
          if (session.port !== port || session.cleanupComplete) return;
          this.onError(session, error, connectionSessionId);
        });
        port.on('close', () => {
          if (session.port !== port || session.cleanupComplete) return;
          this.cleanup('Serial port disconnected', port, groupId);
        });
        port.open(error => {
          if (error) {
            this.claims.releasePort(groupId, path, claim.token);
            this.cleanup(null, port, groupId);
            reject(error);
            return;
          }
          if (session.cancelConnect || session.port !== port || session.sessionId !== connectionSessionId) {
            port.close(closeError => {
              if (closeError) { reject(closeError); return; }
              this.cleanup(null, port, groupId);
              reject(new Error('Serial connection cancelled'));
            });
            return;
          }
          try {
            session.remoteSessionId = this.history.open({ groupId, portPath: path,
              serialOptions: { baudRate: Number(baudRate), dataBits: Number(dataBits || 8), stopBits: Number(stopBits || 1), parity: parity || 'none' } });
          } catch (historyError) {
            this.onWarning(historyError);
          }
          if (session.remoteSessionId) this.decoder.bindSession?.(groupId, connectionSessionId, session.remoteSessionId);
          this.onConnected(session, options);
          if (options.remote) this.onRemoteState(session, 'connected', options);
          resolve({ ok: true, sessionId: connectionSessionId, groupId });
        });
      });
    } catch (error) {
      if (options.remote) this.onRemoteState(session, 'failed', options);
      this.claims.releasePort(groupId, path, claim.token);
      if (session.port?.isOpen && normalizePortKey(session.portPath) === claim.portKey) {
        session.claimToken = this.claims.claim(groupId, session.portPath, { retainExisting: true }).token;
      }
      if (session.claimToken === claim.token && !session.port?.isOpen) await this.cleanup(null, session.port, groupId);
      throw error;
    } finally {
      session.connectInProgress = false;
    }
  }
}

module.exports = { SerialSessionService };
