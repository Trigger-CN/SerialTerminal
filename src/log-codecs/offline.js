'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { DecoderSource } = require('./decoder-source');
const { CodecTextOutput } = require('./output');
const { LIMITS, codecError } = require('./external-decoder');

const PREVIEW_LIMIT = 1024 * 1024;

async function decodeFile({ inputPath, outputPath, prepared, encoding = 'utf8', job, onProgress }) {
  if (outputPath && path.resolve(outputPath).toLowerCase() === path.resolve(inputPath).toLowerCase()) {
    throw codecError('SAME_FILE', 'The output must not overwrite the input log');
  }
  const input = await fs.promises.open(inputPath, 'r');
  let output;
  const text = new CodecTextOutput(encoding);
  let previewBytes = 0;
  let truncated = false;
  let degraded = false;
  let bytesRead = 0;
  let pending = [];
  const append = value => {
    if (!value) return;
    pending.push(value);
    if (previewBytes < PREVIEW_LIMIT) {
      // Bound preview independently of the streamed, full-size export.
      const chunk = Buffer.from(value);
      const remaining = PREVIEW_LIMIT - previewBytes;
      const bounded = chunk.subarray(0, remaining);
      let end = bounded.length;
      if (chunk.length > remaining) {
        let start = end - 1;
        while (start >= 0 && (bounded[start] & 0xc0) === 0x80) start--;
        if (start >= 0 && bounded[start] >= 0xc0) {
          const length = bounded[start] < 0xe0 ? 2 : bounded[start] < 0xf0 ? 3 : 4;
          if (end - start < length) end = start;
        }
      }
      const preview = bounded.subarray(0, end).toString('utf8');
      previewBytes += Math.min(chunk.length, remaining);
      onProgress({ text: preview });
      if (chunk.length > remaining) truncated = true;
    } else truncated = true;
  };
  const source = new DecoderSource({ kind: 'file',
    onEvents: events => {
      for (const event of events) {
        if (event.kind === 'diagnostic') { degraded = true; onProgress({ diagnostic: { code: event.code, message: event.message } }); }
        else append(text.accept(event));
      }
    },
    onState: state => { if (state.state === 'fallback') degraded = true; }
  });
  job.cancel = () => { job.cancelled = true; source.dispose(); };
  try {
    const stat = await input.stat();
    if (!stat.isFile()) throw codecError('INVALID_INPUT', 'Select a regular log file');
    await source.select(prepared);
    if (outputPath) {
      // Reject aliases/hard links, including links to any selected firmware resource.
      let destination;
      try { destination = await fs.promises.stat(outputPath); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      const protectedFiles = [stat];
      for (const resource of Object.values(prepared.resources || {})) protectedFiles.push(await fs.promises.stat(resource.path));
      if (destination && protectedFiles.some(item => item.dev === destination.dev && item.ino === destination.ino)) {
        throw codecError('SAME_FILE', 'The output must not overwrite input or firmware resources');
      }
      output = fs.createWriteStream(outputPath, { flags: 'wx' });
      // Register before writing so an open/write error cannot become unhandled.
      output.on('error', () => {});
      await once(output, 'open');
    }
    const flush = async () => {
      if (output) for (const value of pending) {
        if (output.errored) throw output.errored;
        if (!output.write(value, 'utf8')) {
          await new Promise((resolve, reject) => {
            const cleanup = () => { output.removeListener('drain', onDrain); output.removeListener('error', onError); };
            const onDrain = () => { cleanup(); resolve(); };
            const onError = error => { cleanup(); reject(error); };
            output.once('drain', onDrain);
            output.once('error', onError);
          });
        }
      }
      pending = [];
    };
    const buffer = Buffer.alloc(LIMITS.maxFeedBytes);
    while (!job.cancelled) {
      const result = await input.read(buffer, 0, buffer.length, null);
      if (!result.bytesRead) break;
      source.push(buffer.subarray(0, result.bytesRead), 0);
      await source.settled();
      await flush();
      bytesRead += result.bytesRead;
      onProgress({ bytesRead, totalBytes: stat.size });
    }
    if (job.cancelled) throw codecError('CANCELLED', 'Offline decoding cancelled');
    await source.finish('eof');
    append(text.end());
    await flush();
    if (output) { output.end(); await once(output, 'finish'); }
    return { bytesRead, totalBytes: stat.size, truncated, degraded, outputPath: outputPath || null };
  } finally {
    await source.dispose();
    output?.destroy();
    await input.close();
    job.cancel = null;
  }
}

module.exports = { decodeFile, PREVIEW_LIMIT };
