#!/usr/bin/env python3
"""Local, offline SOME/IP catalog lookup. No vehicle calls."""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import tempfile
import sys

SOURCE = Path.home() / 'source/bmw-mgu/local-ref/oap/someip-interfaces.json'
KINDS = {'field': 'fields', 'method': 'methods', 'event': 'events'}
FORMAT = 1


def stamp(path):
    st = path.stat()
    return [st.st_size, st.st_mtime_ns, st.st_dev, st.st_ino]


def references(value):
    if isinstance(value, list):
        for item in value:
            yield from references(item)
    elif isinstance(value, dict):
        for key, item in value.items():
            if key in ('dataRef', 'elementDataRef', 'keyDataRef', 'valueDataRef', 'extends'):
                yield item
            elif key != 'items':
                yield from references(item)


def spans(raw):
    """Walk JSON object keys and record byte ranges, including non-ASCII documents."""
    source = raw.decode('utf-8-sig')
    decoder = json.JSONDecoder()
    offset = len(raw) - len(source.encode())
    pos = 0

    def skip():
        nonlocal pos
        while pos < len(source) and source[pos].isspace():
            pos += 1

    def pairs():
        nonlocal pos
        skip()
        if source[pos] != '{':
            raise ValueError('expected object')
        pos += 1
        skip()
        while source[pos] != '}':
            key, pos = decoder.raw_decode(source, pos)
            skip()
            if source[pos] != ':':
                raise ValueError('expected colon')
            pos += 1
            skip()
            yield key
            skip()
            if source[pos] == '}':
                break
            if source[pos] != ',':
                raise ValueError('expected comma')
            pos += 1
            skip()
        pos += 1

    last = 0
    for group in pairs():
        if group not in ('interfaces', 'datatypes', 'instanceIDs'):
            _, pos = decoder.raw_decode(source, pos)
            continue
        for name in pairs():
            offset += len(source[last:pos].encode())
            start = pos
            item, pos = decoder.raw_decode(source, pos)
            size = len(source[start:pos].encode())
            yield group, name, item, offset, size
            offset += size
            last = pos


def build(path, index):
    before = stamp(path)
    raw = path.read_bytes()
    data = json.loads(raw)
    stats = Counter()
    db = dict(format=FORMAT, stamp=before, sha256=hashlib.sha256(raw).hexdigest(),
              version=data['version'], interfaces={}, datatypes={}, instanceIDs={}, totals=stats)
    ids = data['instanceIDs']
    for group, name, obj, start, length in spans(raw):
        stats[group] += 1
        if group == 'instanceIDs':
            db[group][name] = [start, length]
            stats['instances'] += len(obj)
            continue
        if group == 'datatypes':
            db[group][name] = [start, length, obj['type'], sorted(set(references(obj)))]
            stats[obj['type']] += 1
            continue
        entry = dict(at=[start, length], serviceId=obj['serviceId'], version=obj['version'])
        for key in ('extends', 'manages'):
            if key in obj:
                entry[key] = obj[key]
        for kind, section in KINDS.items():
            members = {}
            for key, spec in obj[section].items():
                stats[section] += 1
                if kind == 'field':
                    flags = ''.join(flag for flag, attr in zip('rws', ('getter','setter','notifier'))
                                    if attr in spec and spec[attr].get('id') is not None)
                    stats['access:' + flags] += 1
                    members[key] = [flags, spec['dataRef']]
                else:
                    members[key] = [spec[kind + 'Id'], sorted(set(references(spec)))]
            if members:
                entry[section] = members
        db[group][name] = entry
    if before != stamp(path):
        raise ValueError('catalog changed during build')
    if set(ids) - set(data['interfaces']):
        raise ValueError('unexpected instance keys')
    verify(path, db)
    with tempfile.NamedTemporaryFile(dir=index.parent, delete=False) as tmp:
        try:
            tmp.write(json.dumps(db, ensure_ascii=False, separators=(',', ':')).encode())
            tmp.close()
            os.replace(tmp.name, index)
        finally:
            if os.path.exists(tmp.name):
                os.unlink(tmp.name)
    return db


def fetch(fp, span):
    fp.seek(span[0])
    return json.loads(fp.read(span[1]))


def verify(path, db):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != db['sha256']:
        raise ValueError('SHA256 mismatch: run build')
    original = json.loads(raw)
    if original['version'] != db['version']:
        raise ValueError('catalog version mismatch')
    with path.open('rb') as fp:
        for group in ('interfaces', 'datatypes', 'instanceIDs'):
            if original[group].keys() != db[group].keys():
                raise ValueError(group + ' incomplete')
            for key, spec in original[group].items():
                record = db[group][key]
                if fetch(fp, record['at'] if group == 'interfaces' else record) != spec:
                    raise ValueError('invalid range ' + key)


def summary(db):
    return {k: db[k] for k in ('version', 'sha256', 'totals')}


def definitions(db, fp, names, max_depth):
    pending = [(name, 0) for name in names]
    seen = set()
    while pending:
        key, depth = pending.pop(0)
        if key in seen:
            continue
        seen.add(key)
        rec = db['datatypes'].get(key)
        if not rec:
            yield {'ref':key, 'definition':None}
            continue
        yield {'ref':key, 'definition':fetch(fp, rec), 'refs':rec[3]}
        if depth < max_depth:
            pending.extend((child, depth+1) for child in rec[3])


def query(args, db, fp):
    term = args.keyword.casefold()
    def matches(name):
        return term in name.casefold() and (not args.exact or term == name.casefold())

    if args.command == 'refs' and not (args.kind or args.interface or args.access or args.service is not None):
        for name, record in db['datatypes'].items():
            if args.keyword in record[3]:
                yield dict(name=name, kind=record[2])
    if args.command == 'type':
        for name, record in db['datatypes'].items():
            if matches(name):
                yield dict(name=name, kind=record[2], refs=record[3])
        return
    if args.command == 'show':
        name = args.keyword
        if name in db['datatypes']:
            if args.member:
                raise ValueError('select an interface to look up a member')
            yield from definitions(db, fp, [name], args.depth)
            return
        rec = db['interfaces'][name]
        obj = fetch(fp, rec['at'])
        info = dict(interface=name, **{k: v for k, v in obj.items() if k not in KINDS.values()})
        instances = fetch(fp, db['instanceIDs'][name]) if name in db['instanceIDs'] else {}
        info['instanceCount'] = len(instances)
        if args.instances or len(instances) <= 8:
            info['instances'] = instances
        if args.member:
            for group in KINDS.values():
                if args.member in obj[group]:
                    info[group] = {args.member:obj[group][args.member]}
            if not any(g in info for g in KINDS.values()):
                raise ValueError('member missing')
        else:
            info['counts'] = {g:len(obj[g]) for g in KINDS.values()}
        yield info
        if args.depth and args.member:
            roots = {ref for section in KINDS.values() if section in info
                     for ref in references(info[section][args.member])}
            yield from definitions(db, fp, sorted(roots), args.depth - 1)
        return
    for name, item in db['interfaces'].items():
        if args.service is not None and args.service != item['serviceId']:
            continue
        if args.interface and args.interface.casefold() not in name.casefold():
            continue
        prefix = dict(interface=name, serviceId=item['serviceId'], version=item['version'])
        if args.command == 'list' or (args.command != 'refs' and not args.kind and not args.access and matches(name)):
            yield prefix
            if args.command == 'list' or not term or args.exact:
                continue
        for kind, section in KINDS.items():
            if args.kind and args.kind != kind:
                continue
            for key, (code, refs) in item.get(section, {}).items():
                refs = [refs] if kind == 'field' else refs
                if args.command == 'refs' and args.keyword not in refs:
                    continue
                if args.command != 'refs' and not matches(key) and (args.exact or not any(matches(r) for r in refs)):
                    continue
                if args.access and (kind != 'field' or not access(code, args.access)):
                    continue
                yield dict(prefix, kind=kind, name=key, refs=refs,
                           **({'access':code} if kind == 'field' else {'id':code}))


def access(code, key):
    return {'read':'r' in code, 'notify':'s' in code, 'write':'w' in code,
            'readonly':bool(code) and 'w' not in code, 'notify-only':code=='s'}[key]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('command', choices=['build','check','list','find','type','show','refs'])
    cli.add_argument('keyword', nargs='?', default='')
    cli.add_argument('member', nargs='?')
    cli.add_argument('--source', type=Path, default=SOURCE)
    cli.add_argument('--interface')
    cli.add_argument('--instances', action='store_true')
    cli.add_argument('--service', type=lambda v:int(v, 0))
    cli.add_argument('--kind', choices=KINDS)
    cli.add_argument('--access', choices=['read','notify','write','readonly','notify-only'])
    cli.add_argument('--exact', action='store_true')
    cli.add_argument('--depth', type=int, default=0, help='reference levels for show')
    cli.add_argument('--limit', type=int, default=12, help='0 = all')
    args = cli.parse_args()
    if args.limit < 0 or args.depth < 0:
        cli.error('negative limit/depth')
    if args.command in ('refs','show') and not args.keyword:
        cli.error('fully qualified name required')
    if args.command == 'refs' and args.exact:
        cli.error('refs already uses exact names')
    if args.member and args.command != 'show':
        cli.error('member is only supported with show')
    src = args.source.expanduser()
    idx = src.with_name('someip-index.json')
    try:
        if args.command == 'build':
            if src.resolve() == idx.resolve() or idx.is_symlink():
                raise ValueError('unsafe index path')
            db = build(src, idx)
        else:
            db = json.loads(idx.read_bytes())
            if db['format'] != FORMAT or db['stamp'] != stamp(src):
                raise ValueError('stale index: run build')
        if args.command == 'check':
            verify(src, db)
        if args.command in ('check','build'):
            print(json.dumps(summary(db)))
            return
        with src.open('rb') as fp:
            for i, row in enumerate(query(args, db, fp)):
                if args.command != 'list' and args.limit and i >= args.limit:
                    print('More matches: adjust --limit or use --limit 0', file=sys.stderr)
                    break
                print(json.dumps(row, ensure_ascii=False))
    except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError) as err:
        cli.error(str(err))


if __name__ == '__main__':
    main()

