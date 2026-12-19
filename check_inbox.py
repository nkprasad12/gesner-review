"""Inspect demo answers at a Git commit without checking out or applying anything."""

import argparse
import json
from pathlib import Path
import subprocess
import sys
from uuid import UUID

ROOT = Path(__file__).resolve().parent


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def validate(packet, name, raw):
    data = json.loads(raw.decode('utf-8'))
    if not isinstance(data, dict) or set(data) != {'packet', 'submission', 'answers'}:
        raise ValueError('unexpected envelope')
    uid = data['submission']
    if not isinstance(uid, str) or str(UUID(uid)) != uid:
        raise ValueError('bad submission ID')
    if data['packet'] != packet['id'] or name != f"inbox/{packet['id']}-{uid}.json":
        raise ValueError('packet or filename mismatch')
    answers = data['answers']
    if not isinstance(answers, list) or len(answers) != len(packet['cards']):
        raise ValueError('incomplete answers')
    for card, answer in zip(packet['cards'], answers):
        if not isinstance(answer, dict) or set(answer) != {'id', 'choice'}:
            raise ValueError('invalid answer shape')
        if answer['id'] != card['id'] or answer['choice'] not in list(card['options']):
            raise ValueError('unexpected ID or choice')
    return [answer['choice'] for answer in answers]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fetch', action='store_true', help='inspect origin/main instead of HEAD')
    args = parser.parse_args()
    packet = json.loads((ROOT / 'docs/packets/demo-v1/packet.json').read_text(encoding='utf8'))
    if args.fetch:
        subprocess.run(['git', 'fetch', '--no-tags', 'origin', 'refs/heads/main'], cwd=ROOT, check=True)
    commit = git('rev-parse', 'FETCH_HEAD' if args.fetch else 'HEAD').strip().decode()
    print('Inspecting', commit)
    results = []
    for entry in git('ls-tree', '-z', commit, 'inbox/').split(b'\0'):
        if not entry.endswith(b'.json'):
            continue
        meta, path = entry.split(b'\t', 1)
        mode, _, oid = meta.split()
        if mode != b'100644' or int(git('cat-file', '-s', oid)) > 16384:
            raise ValueError('expected small regular JSON file')
        results.append(validate(packet, path.decode(), git('cat-file', 'blob', oid)))
        print('VALID', repr(path.decode()), results[-1])
    if len(results) != 1:
        raise ValueError(f'expected exactly one demo submission; saw {len(results)}')
    print('Demo only. No production data modified.')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, RecursionError) as error:
        sys.exit(f'Inbox rejected: {error}')
