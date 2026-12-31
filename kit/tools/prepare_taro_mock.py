"""Prepare local Draft 02 mock art. Masks and transparent mock turns only, never vehicle photos."""
from pathlib import Path
import base64
import re
import hashlib
import json
import sys
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / 'apps/taro_drive_mode/tbt'


def arrow(size, direction, color):
    # Independent turn placeholders; do not package the local OEM references.
    if direction not in ('left', 'right'):
        raise ValueError('This fixture supports left and right turns')
    k = 6
    im = Image.new('RGBA', (size * k, size * k))
    pen = ImageDraw.Draw(im)
    scale = size * k / 68
    def points(values):
        return [(round(x * scale), round(y * scale)) for x, y in values]
    pen.polygon(points([(11, 22), (30, 10), (30, 18), (41, 18), (41, 27),
                        (30, 27), (30, 35)]), fill=color)
    pen.pieslice(points([(26, 18), (56, 48)]), 270, 360, fill=color)
    pen.pieslice(points([(35, 27), (47, 39)]), 270, 360, fill=(0, 0, 0, 0))
    pen.rectangle(points([(47, 33), (56, 57)]), fill=color)
    if direction == 'right':
        im = ImageOps.mirror(im)
    return im.resize((size, size), Image.Resampling.LANCZOS)


def branches(dirs):
    """Draft 02 branch slots. Keep the stem fixed across highlight changes."""
    forward = 'straight' in dirs
    stacked = next((side for side in ('left', 'right') if 'uturn_'+side in dirs and
                    all(d == 'straight' or d.endswith(side) for d in dirs)), None)
    ids = {}
    if len(dirs)==1:
        ids.update(straight=19, left=24, right=24, slight_left=25, slight_right=25, uturn_left=27, uturn_right=27)
    else:
        ids['straight'] = 23 if stacked else 4
        ids['stem'] = 20 if stacked else 3
        for side in ('left','right'):
            fork,hook = 'slight_'+side, 'uturn_'+side
            if side==stacked:
                ids[fork] = 34 if forward else 28
                ids[side] = 31 if fork in dirs or forward else 21
                ids[hook] = 22 if len(dirs)>2 else (44 if forward else 43)
            else:
                ids[fork] = 36 if forward else 6
                ids[side] = (8 if forward else 42) if fork in dirs else (5 if not forward and any('uturn' in d for d in dirs) else 35)
                ids[hook] = 7
    out = {}
    for name in sorted(dirs | ({'stem'} if len(dirs)>1 else set())):
        ident = ids[name]
        left, right = BOUNDS[ident]
        flip = name.endswith('left') or (name in ['stem','straight'] and stacked=='left')
        if flip:
            left,right = 65-right,65-left
        out[name] = left,right,ident,flip
    return out


def prepare_lanes(doc, draft):
    # Keep the mock lanes data driven. Prescale the branches once on the Mac.
    global BOUNDS
    base = draft / 'lanes'
    bounds = re.search(r'const laneBounds=([^;]+);', (draft/'lanes.js').read_text()).group(1)
    BOUNDS = {int(n):(int(lo),int(hi)) for n,lo,hi in re.findall(r'(\d+):\[(\d+),(\d+)\]', bounds)}
    planes = {}
    for n in (3,4,5,6,7,8,10,11,12,17,18,19,20,21,22,23,24,25,27,28,31,34,35,36,42,43,44):
        png, = base.glob(f'P{n:02d}_*.png')
        with Image.open(png) as src:
            planes[n] = src.convert('RGBA').getchannel('A').resize((64, 64), Image.Resampling.LANCZOS)
    # Bake route/off-route masks separately, aligned before any downsampling.
    result = {}
    def mask(name, parts, offset=0):
        layer = Image.new('L', (64, 64))
        for part, mirror in parts:
            data = planes[part]
            if mirror:
                data = ImageOps.mirror(data)
            shift = (1 if mirror else 0) + offset
            layer.paste(255, (shift, 0, shift+64, 64), data)
        result[name] = base64.b64encode(layer.tobytes()).decode('ascii')
    for key, part in [('ellipsis',12),('blocked',17),('solid',10),('dashed',11),('cut',18)]:
        mask(key, [(part,False)])
    # Live lane layouts share pre-scaled branch parts, even when their
    # direction sets were absent from the parked fixture.
    from itertools import combinations
    directions = ('straight','left','right','slight_left','slight_right','uturn_left','uturn_right')
    layouts = {}
    for size in range(1, len(directions)+1):
        for group in combinations(directions, size):
            parts = branches(set(group))
            start = min(item[0] for item in parts.values())
            end = max(item[1] for item in parts.values())
            shift = round((64-start-end)/2) if size > 1 else 0
            tiles = {}
            for name, (_, _, part, flip) in parts.items():
                key = str(part) + ('L' if flip else 'R')
                if key not in result:
                    mask(key, [(part, flip)])
                tiles[name] = key
            layouts['/'.join(sorted(group))] = [shift, tiles]
    result['layouts'] = layouts
    (TARGET / 'lanes.json').write_text(json.dumps(result, separators=(',', ':')))


def main(folder):
    preset = (folder / 'preview.json').read_bytes()
    doc = json.loads(preset)
    if doc['schema'] != 'taro.hud.tbt' or doc['version'] != 3:
        raise ValueError('Export Draft 02 JSON v3')
    data = {}
    def save(key, x, y, image):
        data[key] = dict(x=x, y=y, width=image.width, height=image.height,
                         pixels=base64.b64encode(image.tobytes()).decode('ascii'))
    prepare_lanes(doc, Path(sys.argv[2]))
    for key, turn in [('turnNow', 'current'), ('turnNext', 'next')]:
        block = doc['blocks'][key]
        dim = turn == 'next' and doc['styles']['nextGray']
        size = 126
        save(key, 0, 0,
             arrow(size, doc['sample'][turn], '#98a2a5' if dim else 'white'))
    # User-authored Draft 02 roads. Centre the non-transparent bounds
    # without resampling the source, including the anti-aliased edges.
    for name, rel in [('over', 'current/17_over.png'), ('under', 'current/18_under.png'),
                      ('tunnel', 'extra/tunnel.png')]:
        with Image.open(draft / rel) as src:
            pixels = src.convert('RGBA')
        bounds = pixels.getchannel('A').getbbox()
        if not bounds:
            raise ValueError('Empty TBT asset: ' + rel)
        tile = pixels.crop(bounds)
        if max(tile.size) > 126:
            raise ValueError('Oversize TBT asset: ' + rel)
        canvas = Image.new('RGBA', (126, 126))
        canvas.paste(tile, ((126 - tile.width) // 2, (126 - tile.height) // 2))
        save(name, 0, 0, canvas)
    (TARGET / 'mock.json').write_text(json.dumps(dict(hash=hashlib.sha256(json.dumps(doc, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest(), layers=data),
                                                  separators=(',', ':')))
    (TARGET / 'preview.json').write_bytes(preset)


if __name__ == '__main__':
    main(Path(sys.argv[1]))
