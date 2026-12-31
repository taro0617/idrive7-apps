"""Bake original TARO manoeuvre glyphs. Only the live layer loads these masks."""
import base64
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

TARGET = Path(__file__).resolve().parents[2] / 'apps/taro_drive_mode/tbt/live.json'


def symbol(name):
    scale = 3
    canvas = Image.new('RGBA', (80 * scale, 80 * scale))
    pen = ImageDraw.Draw(canvas)

    def pts(coords):
        return [(x * scale, y * scale) for x, y in coords]

    def stroke(coords):
        pen.line(pts(coords), fill='white', width=9 * scale, joint='curve')

    def tip(coords):
        pen.polygon(pts(coords), fill='white')

    if name.startswith(('BRANCH_', 'HIGHWAY_', 'FORK_', 'TRIPLE_FORK_')):
        # Original, intentionally neutral secondary paths. Mirror once below.
        def dim(points):
            pen.line(pts(points), fill='#969fa5', width=5*scale, joint='curve')
        if name.startswith('HIGHWAY_IN_'):
            if name.endswith('STRAIGHT'):
                dim([(10, 73), (40, 38), (70, 73)])
                stroke([(40, 74), (40, 22)])
                tip([(40, 5), (24, 29), (56, 29)])
            else:
                dim([(60, 73), (60, 7)])
                stroke([(18, 74), (18, 56), (42, 32), (42, 23)])
                tip([(42, 5), (28, 26), (56, 26)])
        elif name.endswith('STRAIGHT'):
            stroke([(40, 74), (40, 24)])
            tip([(40, 5), (23, 28), (57, 28)])
            dim([(40, 49), (71, 18)])
            if name.startswith('TRIPLE_'):
                dim([(40, 49), (9, 18)])
        else:
            if not name.startswith('FORK_'):
                dim([(40, 48), (40, 7)])
            if name.startswith(('FORK_', 'TRIPLE_')):
                dim([(40, 48), (70, 18)])
            stroke([(40, 74), (40, 48), (20, 28)])
            tip([(6, 14), (12, 42), (34, 20)])
    elif name == 'FOLLOW':
        pen.ellipse((18*scale, 18*scale, 62*scale, 62*scale), outline='white', width=4*scale)
        pen.ellipse((32*scale, 32*scale, 48*scale, 48*scale), fill='white')
    elif name in ('STRAIGHT_ON', 'over', 'under'):
        stroke([(40, 74), (40, 24)])
        tip([(40, 5), (21, 30), (59, 30)])
    elif name == 'DESTINATION':
        stroke([(20, 74), (20, 9)])
        tip([(20, 9), (68, 9), (58, 23), (68, 37), (20, 37)])
    elif name.startswith('UTURN'):
        stroke([(58, 74), (58, 31), (56, 22), (51, 16), (45, 13), (35, 13), (28, 16), (22, 23), (21, 31), (21, 45)])
        tip([(21, 64), (5, 40), (37, 40)])
    elif name.startswith('SLIGHT'):
        stroke([(55, 74), (55, 51), (54, 46), (50, 40), (31, 21)])
        tip([(15, 6), (21, 38), (47, 12)])
    elif name.startswith('HARD'):
        stroke([(61, 74), (61, 28), (58, 21), (52, 17), (44, 17), (37, 20), (25, 32)])
        tip([(10, 48), (17, 16), (42, 41)])
    else:
        stroke([(61, 74), (61, 39), (59, 32), (54, 27), (48, 25), (25, 25)])
        tip([(5, 25), (31, 6), (31, 44)])
    if name in ('over', 'under'):
        for y, x in [(42, 18), (48, 15)]:
            pen.line(pts([(6, y), (x, y)]), fill='#90999e', width=3*scale)
            pen.line(pts([(80-x, y), (74, y)]), fill='#90999e', width=3*scale)
        if name == 'under':
            pen.rectangle((4*scale, 39*scale, 76*scale, 50*scale), fill='#90999e')
    if name.endswith('RIGHT'):
        canvas = ImageOps.mirror(canvas)
    return canvas.resize((80, 80), Image.Resampling.LANCZOS)


def rotary(clockwise, angle):
    # Zero points ahead. Draw a new path for each side in the build only.
    from math import cos, sin, radians
    size = 4
    layer = Image.new('RGBA', (80 * size, 80 * size))
    pen = ImageDraw.Draw(layer)
    def point(radius, deg):
        return (round(size * (40 + radius * sin(radians(deg)))),
                round(size * (37 - radius * cos(radians(deg)))))
    pen.ellipse((22*size,19*size,58*size,55*size), outline='#81878d', width=7*size)
    sign = -1 if clockwise else 1
    sweep = ((angle - 180) * sign) % 360 or 360
    path = [(40*size,76*size)] + [point(14.5,180+sign*i) for i in range(sweep+1)]
    pen.line(path+[point(27,angle)], fill='white', width=7*size, joint='curve')
    x,y = point(23,angle)
    dx,dy = round(10*size*cos(radians(angle))),round(10*size*sin(radians(angle)))
    pen.polygon([point(36,angle),(x+dx,y+dy),(x-dx,y-dy)],fill='white')
    return layer.resize((80,80),Image.Resampling.LANCZOS)


def add_circles(icons):
    import zlib
    for flow in ('LEFT', 'RIGHT'):
        for angle in range(0,360,15):
            key = 'CIRCLE_%s_%s' % (flow, angle)
            rgba = rotary(flow == 'LEFT', angle).tobytes()
            icons[key] = dict(x=0, y=0, width=80, height=80,
                              zipped=base64.b64encode(zlib.compress(rgba, 9)).decode('ascii'))


if __name__ == '__main__':
    icons = {}
    from itertools import product
    forks = [a + '_' + b for a, b in product(('BRANCH', 'HIGHWAY_IN', 'HIGHWAY_OUT', 'FORK', 'TRIPLE_FORK'),
             ('LEFT', 'RIGHT', 'STRAIGHT')) if b != 'STRAIGHT' or a not in ('BRANCH', 'FORK')]
    for key in forks + ['over', 'under', 'FOLLOW', 'STRAIGHT_ON', 'LEFT', 'RIGHT', 'HARD_LEFT', 'HARD_RIGHT',
                'SLIGHT_LEFT', 'SLIGHT_RIGHT', 'UTURN_LEFT', 'UTURN_RIGHT', 'DESTINATION']:
        art = symbol(key)
        icons[key] = dict(x=0, y=0, width=80, height=80, pixels=base64.b64encode(art.tobytes()).decode('ascii'))
    add_circles(icons)
    TARGET.write_text(json.dumps(icons, separators=(',', ':')))
