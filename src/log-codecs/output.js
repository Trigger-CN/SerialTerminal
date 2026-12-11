'use strict';

const path = require('node:path');
const iconv = require('iconv-lite');

function safeText(value) {
  return String(value ?? '').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, character => `\\x${character.charCodeAt(0).toString(16).padStart(2, '0')}`);
}
function formatRecord(record) {
  const prefix = [record.level, record.module].filter(Boolean).map(value => `[${safeText(value)}]`).join('');
  const file = record.file ? path.win32.basename(path.posix.basename(record.file)) : '';
  const location = file ? `${safeText(file)}${record.line ? `:${record.line}` : ''}` : record.line ? `line:${record.line}` : '';
  return `${[prefix, location].filter(Boolean).join(' ')}${prefix || location ? ' ' : ''}${safeText(record.message)}${record.ending === 'crlf' ? '\r\n' : record.ending === 'lf' ? '\n' : ''}`;
}

class CodecTextOutput {
  constructor(encoding = 'utf8') { this.encoding = encoding; this.decoder = null; }
  end() {
    const text = this.decoder?.end() || '';
    this.decoder = null;
    return text;
  }
  accept(event) {
    if (event.kind === 'raw') {
      if (!this.decoder) this.decoder = iconv.getDecoder(this.encoding);
      return this.decoder.write(Buffer.from(event.bytes));
    }
    if (event.kind === 'records') return this.end() + event.records.map(formatRecord).join('');
    if (event.kind === 'diagnostic') return '';
    if (event.kind === 'boundary') return this.end();
    return '';
  }
}
module.exports = { safeText, formatRecord, CodecTextOutput };
