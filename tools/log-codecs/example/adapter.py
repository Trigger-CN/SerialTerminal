#!/usr/bin/env python3
"""Minimal JSONL v1 adapter: replace complete UTF-8 lines; preserve tails raw.

Copy this directory and replace the line conversion with your own decoder.
Declare required ELF/database files in decoder.json, validate their contents and
SHA256 in init, and report each validated resource in ready.resources.
"""
import base64
import json
import sys

sys.dont_write_bytecode = True
pending = bytearray()
received = committed = 0
run_id = None
finished = False

for line in sys.stdin.buffer:
    request = {}
    try:
        request = json.loads(line.decode('utf-8'))
        kind = request['type']
        if kind == 'init':
            if run_id is not None or request['protocolVersion'] != 1:
                raise ValueError('Expected one protocol v1 init')
            if request['resources']:
                raise ValueError('This example does not accept firmware resources')
            run_id = request['runId']
            limit = request['limits']['maxPendingBytes']
            response = dict(type='ready', protocolVersion=1, resources=[],
                            firmwareMatch={'status': 'unknown'})
        elif run_id != request['runId']:
            raise ValueError('Unexpected runId')
        elif kind in ('feed', 'finish'):
            if finished:
                raise ValueError('Input after finish')
            if kind == 'feed':
                if request['offset'] != received:
                    raise ValueError('Non-contiguous input')
                data = base64.b64decode(request['data'], validate=True)
                pending.extend(data)
                received += len(data)
            units = []
            while b'\n' in pending:
                length = pending.index(b'\n') + 1
                value = bytes(pending[:length])
                ending = 'crlf' if value.endswith(b'\r\n') else 'lf'
                body = value[:-2] if ending == 'crlf' else value[:-1]
                unit = dict(start=committed, end=committed + length, kind='raw')
                try:
                    unit.update(kind='records', records=[dict(message=body.decode('utf-8'), ending=ending)])
                except UnicodeDecodeError:
                    pass
                units.append(unit)
                committed += length
                del pending[:length]
            if kind == 'finish' or len(pending) > limit:
                if pending:
                    units.append(dict(start=committed, end=received, kind='raw'))
                    committed = received
                    pending.clear()
            finished = kind == 'finish'
            response = dict(type='result', committed=committed, units=units, diagnostics=[])
        elif kind == 'close':
            response = dict(type='closed')
        else:
            raise ValueError('Unexpected request')
        response.update(runId=request['runId'], id=request['id'])
    except Exception as error:
        response = dict(type='error', runId=request.get('runId'), id=request.get('id'),
                        code='EXAMPLE_ERROR', message=str(error))
    sys.stdout.write(json.dumps(response, ensure_ascii=True) + '\n')
    sys.stdout.flush()
    if response['type'] in ('closed', 'error'):
        break
