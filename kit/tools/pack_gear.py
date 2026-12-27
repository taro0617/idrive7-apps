"""Drive Mode MAP sprites. Split sheets once, preserving all source RGBA bytes."""
from pathlib import Path
import json
import os
import shutil
import struct
import subprocess
import tempfile

import pack_data


def mode_names():
    labels = ['efficient', 'efficient_individual', 'comfort', 'sport', 'sportplus', 'sport_individual']
    return ['engine', 'steering', 'suspension', 'block', 'block_red', 'block_blue'] + labels + [
        name + '_horizontal' for name in labels]


def compile_sprites(app, store=False):
    app = Path(app)
    root = app / 'assets/cluster/main'
    dest = app / 'gear.pack'
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        sizes = {}

        def save(key, width, height, rgba):
            if len(rgba) != width * height * 4:
                raise ValueError('Invalid RGBA size: ' + key)
            sizes[key] = [width, height]
            (folder / (key + '.rgba')).write_bytes(rgba)

        def read(file, columns=1):
            with file.open('rb') as stream:
                header = stream.read(29)
            if header[:8] != b'\x89PNG\r\n\x1a\n' or header[24:29] != bytes([8, 6, 0, 0, 0]):
                raise ValueError('Expected non-interlaced RGBA8: ' + file.name)
            w, h = struct.unpack('>II', header[16:24])
            if not w or w % columns or not h or w > 1920 or h > 720:
                raise ValueError('Invalid sprite dimensions: ' + file.name)
            # No resize, alpha operations, colorspace transform, or PNG rewrite.
            data = subprocess.check_output(['magick', str(file), '-depth', '8', 'rgba:-'])
            if len(data) != w * h * 4:
                raise ValueError('Bad PNG payload: ' + file.name)
            return w, h, data

        def split(file, keys):
            width, height, data = read(file, len(keys))
            stride = width * 4
            cell = stride // len(keys)
            for i, key in enumerate(keys):
                pixels = b''.join(data[y + i*cell:y + (i+1)*cell] for y in range(0, len(data), stride))
                save(key, cell // 4, height, pixels)

        if store:
            # Store stages contain only Kit typography, never private PNGs.
            for file in root.glob('*.rgba'):
                raw = file.read_bytes()
                save(file.stem, *struct.unpack('<II', raw[:8]), raw[8:])
        else:
            if not shutil.which('magick'):
                raise SystemExit('MAP sprites require ImageMagick 7 (brew install imagemagick)')
            split(root / 'gear_PRND.png', 'PRND')
            split(root / 'gear_ditgits.png', '0123456789-')
            for i in range(1, 9):
                save('auto' + str(i), *read(root / ('gear_%d.png' % i)))
            for i in range(1, 4):
                save('dl' + str(i), *read(root / ('gear_drive_logic_%d.png' % i)))
            save('bar', *read(root / 'bar.png'))
            save('exhaust', *read(root / 'exhaust.png'))
            background = read(root / 'cluster_background.png')
            if background[:2] != (1088, 480):
                raise ValueError('Expected a 1088x480 MAP background')
            save('background', *background)
            for stage in list(range(9)) + ['red']:
                key = 'shift_light_' + str(stage)
                sprite = read(root.parent / 'shift_light' / (key + '.png'))
                if sprite[:2] != (454, 56):
                    raise ValueError('Expected 454x56: ' + key)
                save(key, *sprite)
                hud = 'shift_light_hud_' + str(stage)
                strip = read(root.parent.parent / 'hud' / 'shift_light' / (hud + '.png'))
                if strip[:2] != (402, 35):
                    raise ValueError('Expected 402x35: ' + hud)
                save(hud, *strip)

            modes = root.parent / 'drive_mode'
            for key in mode_names():
                save('mode_' + key, *read(modes / (key + '.png')))

        expected = set('PRND0123456789-') | {'bar', 'exhaust'} | {'auto%d' % i for i in range(1, 9)} | {'dl1', 'dl2', 'dl3'}
        if not store:
            expected.add('background')
            expected.update('shift_light_hud_' + str(i) for i in list(range(9)) + ['red'])
            expected.update('shift_light_' + str(i) for i in list(range(9)) + ['red'])
        expected.update('mode_' + key for key in mode_names())
        if set(sizes) != expected:
            raise ValueError('Missing or extra MAP sprites')
        (folder / 'sizes.json').write_text(json.dumps(sizes, sort_keys=True))
        candidate = folder / 'gear.pack'
        pack_data.pack(temp, str(candidate))
        if not dest.exists() or dest.read_bytes() != candidate.read_bytes():
            with tempfile.NamedTemporaryFile(dir=app, delete=False) as out:
                out.write(candidate.read_bytes())
            os.replace(out.name, dest)
