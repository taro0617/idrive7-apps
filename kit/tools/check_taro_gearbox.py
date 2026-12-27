"""Check only taro_drive_mode's two diagnostic interfaces, never dump vehicle data."""
import argparse
import json
from pathlib import Path
import tarfile

import build

APP = 'taro_drive_mode'
ROOT = Path(build.ROOT)
SPEC = json.loads((ROOT / 'apps' / APP / 'app.json').read_bytes())
PT = 'de.bmw.powertrain.Powertrain'
MD = 'de.bmw.infotainment.misc.MDrive'
FIELDS = {
    PT: {'dataDisplayGearboxSecure': 's'},
    MD: {'dataDisplayGearbox': 's', 'controlDisplayMSystems': 'rs'},
}
CANDIDATES = {'dataDisplayGearboxSecure': 0x8007, 'dataDisplayGearbox': 0x8041}


def check_proxies(manifest):
    for iface, access in FIELDS.items():
        entry = manifest['proxies'][iface]
        assert entry == {'instances': '1', 'attributes': access}, iface
        assert SPEC['signals'][iface]['_optional']
        print('PASS', iface, entry['instances'], access)


def check_artifacts():
    folder = ROOT / 'dist'
    name = APP + '@' + SPEC['version']
    manifest = json.loads((folder / APP / 'source/manifest.json').read_bytes())
    check_proxies(manifest)
    for suffix, prefix in [('mgu', 'source/'), ('tgz', 'package/')]:
        with tarfile.open(folder / (name + '.' + suffix), 'r:gz') as archive:
            files = archive.getnames()
            assert json.loads(archive.extractfile(prefix + 'manifest.json').read()) == manifest
            assert json.loads(archive.extractfile(prefix + 'package.json').read())['version'] == SPEC['version']
            for key in ('permissions.json', 'javascript/check.js', 'javascript/gearbox.js', 'javascript/kit/signals.js'):
                assert prefix + key in files, key
            if suffix == 'mgu':
                assert 'oapgen/gen.js' in files
            print('PASS', suffix, 'manifest and CHECK files. Static ACL:', any(x.endswith('/acl.json') for x in files))


def check_optional():
    # Test the real field filtering with a synthetic catalog, no vehicle data or IDs.
    import tempfile
    with tempfile.TemporaryDirectory() as work:
        file = Path(work) / 'catalog.json'
        fes = next(name for name in SPEC['signals'] if name.endswith('.FES'))
        field = next(iter(SPEC['signals'][fes]))
        md, ctrl = FIELDS[MD]
        db = {'interfaces': {
            fes: {'fields': {field: {'getter': True, 'notifier': True}}},
            MD: {'fields': {md: {'notifier': True}, ctrl: {'notifier': True}}},
        }}
        file.write_text(json.dumps(db))
        m = build.manifest_for(json.loads(json.dumps(SPEC)))
        build.fit_to_unit(m, SPEC, str(file))
        assert PT not in m['proxies']
        assert m['proxies'][MD]['attributes'] == {md: 's', ctrl: 's'}
        assert m['proxies'][fes]['attributes'] == {field: 'rs'}
        print('PASS synthetic fit_to_unit: Powertrain missing, CTRL notifier only, FES unchanged')


def check_definitions(folder):
    for iface, fields in FIELDS.items():
        file = folder / (iface.replace('.', '_') + '.json')
        if not file.is_file():
            print('BLOCKED: missing generated interface', iface)
            continue
        config = json.loads(file.read_bytes())
        for name in fields:
            event = config.get('fields', {}).get(name, {}).get('event', {})
            actual = event.get('id')
            if actual is None:
                print('BLOCKED: missing notifier ID', name)
                continue
            expected = CANDIDATES.get(name)
            print(name, 'installed', actual, 'reference', expected,
                  'no reference' if expected is None else 'match' if actual == expected else 'MISMATCH')
    acl = folder / 'acl.json'
    print('ACL:', 'inspect generated requests against the unit catalog' if acl.is_file() else 'BLOCKED: missing ACL')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--interfaces', type=Path, help='authorized generated app interfaces on this development host')
    args = parser.parse_args()
    check_artifacts()
    check_optional()
    if args.interfaces:
        check_definitions(args.interfaces)
    else:
        print('NOT RUN: generated fields and vehicle ACL require the actual installation environment.')
