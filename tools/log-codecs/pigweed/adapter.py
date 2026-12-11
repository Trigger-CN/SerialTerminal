#!/usr/bin/env python3
"""SerialTerminal JSONL v1 adapter for the local metadata + Pigweed UART format."""
from __future__ import annotations

import base64
import hashlib
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent / 'python'))
from pw_log_tokenized import FormatStringWithMetadata, Metadata
from pw_tokenizer import detokenize

FRAME = re.compile(rb'\$([A-Za-z0-9+/_=-]+)(\r?\n)')
PARTIAL = re.compile(rb'\$[A-Za-z0-9+/_=-]*\r?')
LEVELS = {1: 'DEBUG', 2: 'INFO', 3: 'WARN', 4: 'ERROR', 5: 'CRITICAL'}


def digest(path: Path) -> str:
    result = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            result.update(chunk)
    return result.hexdigest()


class Decoder:
    def __init__(self, request):
        self.pending = bytearray()
        self.offset = 0
        self.received = 0
        self.limit = min(request['limits']['maxPendingBytes'], 1024 * 1024)
        self.fields = dict(log_bits=3, line_bits=11, flag_bits=2, module_bits=16)
        resources = request['resources']
        firmware = resources['firmware']
        path = Path(firmware['path'])
        self.resources = []
        for key, resource in resources.items():
            actual = digest(Path(resource['path']))
            if actual != resource['sha256']:
                raise ValueError(f'{key} changed while loading')
            self.resources.append(dict(key=key, format=resource['format'], validation='valid', sha256=actual))
        manifest_path = Path(resources['manifest']['path']) if 'manifest' in resources else None
        if manifest_path is not None:
            if manifest_path.stat().st_size > 1024 * 1024:
                raise ValueError('Firmware manifest is too large')
            manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
            for key in self.fields:
                value = manifest.get('metadata', {}).get(key, self.fields[key])
                if not isinstance(value, int) or value < 0 or value > 32:
                    raise ValueError('Invalid metadata bit layout')
                self.fields[key] = value
            if sum(self.fields.values()) != 32:
                raise ValueError('Metadata layout must occupy 32 bits')
            expected = manifest.get('elf_sha256') if firmware['format'] == 'elf' else manifest.get('csv_sha256')
            if expected and expected != firmware['sha256']:
                raise ValueError('Firmware resource does not match manifest hash')
        self.detokenizer = detokenize.Detokenizer(str(path), show_errors=True)
        if not self.detokenizer.database:
            raise ValueError('No Pigweed tokens found; select the matching ELF with token sections or token CSV')

    def record(self, match):
        encoded, newline = match.groups()
        if len(encoded) < 12 or len(encoded) % 4:
            return None, None
        try:
            binary = base64.b64decode(encoded, altchars=b'-_', validate=True)
            if len(binary) < 8:
                raise ValueError('frame shorter than metadata and token')
            metadata = Metadata(int.from_bytes(binary[:4], 'little'), **self.fields)
            result = self.detokenizer.detokenize(binary[4:])
            if not result.ok():
                return None, f'Pigweed: {result.error_message()}'
            fields = FormatStringWithMetadata(str(result))
            best = result.best_result()
            truncated = best is not None and any(arg.status & 2 for arg in best.args)
            message = fields.message + (' [truncated argument; increase encoding buffer]' if truncated else '')
            record = dict(message=message, ending='crlf' if newline == b'\r\n' else 'lf',
                          level='USER' if metadata.flags == 1 else LEVELS.get(metadata.log_level, f'LVL{metadata.log_level}'),
                          module=fields.module or f'token:{metadata.module_token:04x}', file=fields.file,
                          line=metadata.line,
                          attributes={'pigweed': {'flags': metadata.flags, 'token': binary[4:8].hex()}})
            return record, 'Pigweed argument was truncated' if truncated else None
        except (ValueError, TypeError) as error:
            return None, f'Invalid Pigweed frame: {error}'

    def process(self, request, final=False):
        if request['type'] == 'feed':
            if request['offset'] != self.received:
                raise ValueError('Non-contiguous input offset')
            data = base64.b64decode(request['data'], validate=True)
            self.pending.extend(data)
            self.received += len(data)
        units, diagnostics = [], []

        def consume(length, record=None):
            if length <= 0:
                return
            unit = dict(start=self.offset, end=self.offset + length, kind='records' if record else 'raw')
            if record:
                unit['records'] = [record]
            if units and unit['kind'] == 'raw' and units[-1]['kind'] == 'raw':
                units[-1]['end'] = unit['end']
            else:
                units.append(unit)
            self.offset += length
            del self.pending[:length]

        while self.pending:
            match = FRAME.search(self.pending)
            if match:
                start, end = match.span()
                record, warning = self.record(match)
                consume(start)
                consume(end - start, record)
                if warning and len(diagnostics) < 32:
                    diagnostics.append(dict(code='PW_DECODE_WARNING', message=warning, severity='warning'))
                continue
            dollar = self.pending.rfind(b'$')
            if not final and request.get('reason') != 'idle' and dollar >= 0 and PARTIAL.fullmatch(bytes(self.pending[dollar:])):
                consume(dollar)
                if len(self.pending) > self.limit:
                    diagnostics.append(dict(code='PW_FRAME_LIMIT', message='Unterminated frame exceeded pending limit; original bytes preserved'))
                    consume(len(self.pending))
                break
            consume(len(self.pending))
        return dict(committed=self.offset, units=units, diagnostics=diagnostics)


def main():
    decoder = None
    run_id = None
    for line in sys.stdin.buffer:
        request = {}
        try:
            request = json.loads(line.decode('utf-8'))
            if request['type'] == 'init':
                if request['protocolVersion'] != 1 or decoder is not None:
                    raise ValueError('Expected protocol v1 initialization')
                run_id = request['runId']
                decoder = Decoder(request)
                response = dict(type='ready', protocolVersion=1, adapterVersion='1.0.0', resources=decoder.resources,
                                firmwareMatch={'status': 'unknown', 'reason': 'Device build identity has not been verified'})
            elif request['runId'] != run_id or decoder is None:
                raise ValueError('Invalid decoder run')
            elif request['type'] in ('feed', 'finish'):
                response = dict(type='result', **decoder.process(request, final=request['type'] == 'finish'))
            elif request['type'] == 'close':
                response = dict(type='closed')
            else:
                raise ValueError('Unknown decoder request')
            response.update(runId=request['runId'], id=request['id'])
        except Exception as error:
            response = dict(type='error', runId=request.get('runId'), id=request.get('id'), code='PW_DECODE_ERROR', message=str(error))
        sys.stdout.buffer.write(json.dumps(response, ensure_ascii=True).encode('utf-8') + b'\n')
        sys.stdout.buffer.flush()
        if response['type'] in ('closed', 'error'):
            return 0 if response['type'] == 'closed' else 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
