#!/usr/bin/env python3
"""Build or verify the reviewed, donor-free Drive Mode Store package."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile

import build
import node22

APP = 'taro_drive_mode'
TOOLS = Path(__file__).resolve().parent
SOURCE = Path(build.APPS) / APP
LOCK = TOOLS / 'taro_drive_mode.release.json'
MODULES = ('main', 'camera', 'map_camera', 'binary', 'gear', 'drive_mode', 'check', 'detail', 'gearbox', 'exhaust', 'vehicle', 'subscription', 'cluster_render_client', 'hud', 'layout', 'menu', 'native_menu', 'rhmi_trace', 'mode', 'panel', 'widget',
           'services', 'receiver', 'features', 'state', 'navigation', 'outputs', 'camera_query', 'presentation', 'usb_storage', 'flap_controller', 'hud_camera', 'trace', 'calibration', 'preview_fes', 'summary_view', 'tbt_preview', 'tbt_text', 'tbt_lanes',
           'tbt_clock', 'tbt_policy', 'tbt_source', 'tbt_guidance', 'tbt_lane_input', 'tbt_view', 'tbt_state', 'tbt_cache', 'tbt_composite', 'tbt_output')


def stage(root):
    app = root / APP
    assets = app / 'assets'
    assets.mkdir(parents=True)
    for name in ['app.json', 'LICENSE', 'NOTICE', 'icon.png'] + [m + '.js' for m in MODULES]:
        shutil.copyfile(SOURCE / name, app / name)
    shutil.copytree(SOURCE / 'tbt', app / 'tbt', ignore=shutil.ignore_patterns('draft02.json'))
    shutil.copytree(SOURCE / 'assets/rhmi_right', assets / 'rhmi_right')
    spec = json.loads((app / 'app.json').read_bytes())
    if spec['id'] != APP or spec.get('assets') or spec.get('startWidget'):
        raise ValueError('Review release inputs for this manifest')
    # A Store candidate must not declare the private diagnostic proxy or a
    # stock-unit authorization. Keep the local and Store manifests separate.
    spec['signals'] = {k: v for k, v in spec['signals'].items() if not k.endswith('.InternalTasu')}
    (app / 'app.json').write_text(json.dumps(spec, indent=2, ensure_ascii=False) + '\n')
    (assets / '.packignore').write_text('*.webp\ncluster/main/*.rgba\ncluster/drive_mode/*.rgba\n')
    subprocess.run([node22.resolve(), TOOLS / 'release_icons.js', assets], check=True)
    src = Path(build.build(APP, store_stage=str(root)))
    kit = src / 'javascript/kit'
    shutil.copyfile(Path(build.ROOT) / 'LICENSE', kit / 'LICENSE')
    shutil.copyfile(TOOLS / 'UFL-Ubuntu.txt', kit / 'fonts/UFL-Ubuntu.txt')
    with (src / 'javascript/NOTICE').open('a', encoding='utf8') as notice:
        notice.write('\nMGU App Kit: see kit/LICENSE. Ubuntu font: Copyright Canonical Ltd., '
                     'see kit/fonts/UFL-Ubuntu.txt. Noto Sans SC: see kit/fonts/OFL-NotoSansSC.txt.\n')
    return src


def check_js(name, data):
    # The Store skips Browserify bundles. Also reject other bundler/SDK markers.
    if re.search(rb'__webpack_require__|webpackBootstrap|node_modules[/\\]oap-sdk|libjoynr-deps|__browserify__'
                 rb'|function r\(e,n,t\)\{|\[function\(require,module,exports\)', data):
        raise ValueError('Possible embedded SDK: ' + name)
    if name == 'package/javascript/kit/mgu.js':
        if b"require('oap-sdk')" not in data:
            raise ValueError('Missing external SDK import')
        if data != (TOOLS.parent / 'runtime/mgu.js').read_bytes():
            raise ValueError('Expected the external SDK adapter from the Kit')



def inspect_package(path):
    """Read the actual npm tar, never extract it. Pin even opaque packs and inline JS."""
    hashes = {}
    seen = set()
    directories = set()
    with tarfile.open(path, 'r:gz') as archive:
        for entry in archive:
            name = entry.name
            parts = name.split('/')
            if (parts[0] != 'package' or any(p in ('', '.', '..', 'node_modules') for p in parts)
                    or name in seen or not (entry.isfile() or entry.isdir())):
                raise ValueError('Forbidden package entry: ' + name)
            seen.add(name)
            if entry.isdir():
                directories.add(name)
                continue
            data = archive.extractfile(entry).read()
            if name.endswith('.js'):
                check_js(name, data)
            if name == 'package/package.json':
                pkg = json.loads(data)
                if (pkg['name'] != APP or pkg['version'] != version() or pkg['main'] != 'javascript/app.js'
                        or pkg.get('mguHmi') != ['ID7']):
                    raise ValueError('Unexpected Store metadata')
            hashes[name] = hashlib.sha256(data).hexdigest()
    for folder in directories:
        if not any(key.startswith(folder + '/') for key in hashes):
            raise ValueError('Unexpected empty directory: ' + folder)
    return hashes


def version():
    value = json.loads((SOURCE / 'app.json').read_bytes())['version']
    if not re.fullmatch(r'(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}', value):
        raise ValueError('Stable major.minor.patch required')
    return value


def verify(path):
    approved = json.loads(LOCK.read_bytes())
    actual = inspect_package(path)
    changed = sorted(key for key in actual.keys() | approved.keys() if actual.get(key) != approved.get(key))
    if changed:
        raise ValueError('Unreviewed package content: ' + ', '.join(changed))
    if path.name != f'{APP}@{version()}.tgz':
        raise ValueError('Store filename must match the app id and version')
    print('PASS: external oap-sdk, no node_modules, %d reviewed files' % len(actual))
    print('SHA-256:', hashlib.sha256(path.read_bytes()).hexdigest())


def review():
    node22.resolve()
    # A candidate inventory is never a release and never updates the trusted lock.
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        candidate = root / 'review.tgz'
        build.pack_npm(stage(root), candidate, public=True)
        approved = json.loads(LOCK.read_bytes())
        files = inspect_package(candidate)
        for key in sorted(files.keys() | approved.keys()):
            if files.get(key) != approved.get(key):
                print(key, files.get(key, 'REMOVED'))


def release():
    node22.resolve()
    dest = Path(build.DIST) / 'release'
    if dest.is_symlink() or dest.parent.is_symlink():
        raise ValueError('Release path must be a local directory')
    dest.mkdir(parents=True, exist_ok=True)
    output = dest / f'{APP}@{version()}.tgz'
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        root = Path(tmp)
        src = stage(root)
        candidate = root / output.name
        build.pack_npm(src, candidate, public=True)
        verify(candidate)
        os.replace(candidate, output)
    print('Release:', output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('app', nargs='?', choices=[APP], default=APP)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--review', action='store_true', help='show changed hashes without publishing a file')
    mode.add_argument('--verify', type=Path, help='check a built archive without rebuilding')
    args = parser.parse_args()
    try:
        if args.review:
            review()
        elif args.verify:
            verify(args.verify)
        else:
            release()
    except (ValueError, OSError, tarfile.TarError, subprocess.CalledProcessError) as error:
        parser.error(str(error))
