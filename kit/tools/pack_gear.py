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
    # Explicit whitelist: the reference sheet and unrelated files stay local.
    speed = {
        'speed_background': ((300, 62), ('white', 'red')),
        'speed_bar': ((239, 36), ('white', 'red')),
        'speed_camera': ((28, 20), ('black', 'white')),
        'speed_number': ((148, 22), ('black', 'white')),
        'speed_meter_number_small': ((100, 17), ('black', 'white')),
        'speed_meter_m': ((15, 12), ('black', 'white')),
    }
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
            formats = (2, 6) if file.name in ('cluster_background_v3.png', 'bar_v4.png') else (6,)
            if header[:8] != b'\x89PNG\r\n\x1a\n' or header[24:29] not in [bytes([8, c, 0, 0, 0]) for c in formats]:
                raise ValueError('Unsupported PNG format: ' + file.name)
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
            for stem, (size, colours) in speed.items():
                for colour in colours:
                    key = stem + '_' + colour
                    sprite = read(root.parent / 'speed_limit' / (key + '.png'))
                    if sprite[:2] != size:
                        raise ValueError('Expected %s: %s' % (size, key))
                    save(key, *sprite)
            marker = read(root.parent / 'speed_limit' / 'cluster_blinker.png')
            if marker[:2] != (28, 12):
                raise ValueError('Expected 28x12 cluster_blinker.png')
            save('cluster_blinker', *marker)
            split(root / 'gear_PRND.png', 'PRND')
            split(root / 'gear_ditgits.png', '0123456789-')
            for i in range(1, 9):
                save('auto' + str(i), *read(root / ('gear_%d.png' % i)))
            for i in range(1, 4):
                save('dl' + str(i), *read(root / ('gear_drive_logic_%d.png' % i)))
            save('bar', *read(root / 'bar_v4.png'))
            save('exhaust', *read(root / 'exhaust.png'))
            for stage, height in ((1, 7), (2, 13), (3, 16)):
                file = root.parent.parent / 'hud' / 'drive_logic' / ('drive_logic_%d_hud.png' % stage)
                tile = read(file)
                if tile[:2] != (34, height):
                    raise ValueError('Unexpected HUD Drive Logic size: ' + file.name)
                save('hud_dl%d' % stage, *tile)
            hud_modes = ('comfort', 'eco', 'sport', 'sport_plus', 'sport_individual')
            for mode in hud_modes:
                file = root.parent.parent / 'hud/drive_mode' / ('drive_mode_%s_hud.png' % mode)
                tile = read(file)
                if tile[:2] != (36, 4):
                    raise ValueError('Unexpected HUD Drive Mode size: ' + file.name)
                save('hud_mode_' + mode, *tile)
            hud = root.parent.parent / 'speed_limit' / 'hud'
            if not hud.is_dir():
                hud = root.parent.parent / 'speedlimit' / 'hud'
            coords = json.loads((hud / 'speed_number_hud_coords.json').read_text())['labels']
            cells = []
            for limit in range(5, 161, 5):
                cell = coords[str(limit)]['cell']
                x, y = cell['x'], cell['y']
                if (cell['w'], cell['h']) != (42, 42) or not (0 <= x <= 462 and 0 <= y <= 84):
                    raise ValueError('Invalid HUD speed cell: %d' % limit)
                cells.append((x, y))
            (folder / 'hud_cells.json').write_text(json.dumps(cells))

            def hud_image(name, size):
                # Local exports may be WebP or RGBA PNG. The atlas filename is metadata only.
                file = hud / (name + '.webp')
                if file.exists():
                    dims = subprocess.check_output(['magick', 'identify', '-format', '%w %h', str(file)])
                    if tuple(map(int, dims.split())) != size:
                        raise ValueError('Unexpected HUD dimensions: ' + name)
                    pixels = subprocess.check_output(['magick', str(file), '-depth', '8', 'rgba:-'])
                else:
                    w, h, pixels = read(hud / (name + '.png'))
                    if (w, h) != size:
                        raise ValueError('Unexpected HUD dimensions: ' + name)
                save('camera_' + name, *size, pixels)

            for colour in ('black', 'red'):
                hud_image('speed_background_hud_' + colour, (51, 53))
                hud_image('speed_background_hud_blinker_' + colour, (51, 53))
            for colour in ('black', 'white'):
                hud_image('speed_number_hud_' + colour, (504, 126))
            hud_image('speed_meter_number_hud_black', (78, 11))
            hud_image('speed_meter_m_hud_black', (10, 8))

            background = read(root / 'cluster_background.png')
            if background[:2] != (1088, 480):
                raise ValueError('Expected a 1088x480 MAP background')
            save('background', *background)
            background = read(root / 'cluster_background_v3.png')
            if background[:2] != (380, 62):
                raise ValueError('Expected a 380x62 MAP background')
            save('background_v2', *background)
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
            expected.update(('background', 'background_v2'))
            expected.update('hud_mode_' + mode for mode in hud_modes)
            expected.update(('hud_dl1', 'hud_dl2', 'hud_dl3'))
            expected.update(stem + '_' + colour for stem, (_, colours) in speed.items() for colour in colours)
            expected.add('cluster_blinker')
            expected.update(('camera_speed_background_hud_blinker_black', 'camera_speed_background_hud_blinker_red'))
            expected.update('camera_' + name for name in (
                'speed_background_hud_black', 'speed_background_hud_red',
                'speed_number_hud_black', 'speed_number_hud_white',
                'speed_meter_number_hud_black', 'speed_meter_m_hud_black'))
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
