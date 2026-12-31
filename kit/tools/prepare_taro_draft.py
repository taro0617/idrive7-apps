"""Prepare the user's personal Draft 02 PNGs for local HUD tests only.

Usage: python3 kit/tools/prepare_taro_draft.py ../resource/tbt/draft_02
No reference library, photos, HTML or remote assets are included.
"""
import argparse
import base64
import json
from pathlib import Path

from PIL import Image, ImageOps

APP = Path(__file__).resolve().parents[2] / 'apps/taro_drive_mode'
TARGET = APP / 'tbt/draft02.json'
TURNS = ['STRAIGHT_ON', 'LEFT', 'RIGHT', 'SLIGHT_LEFT', 'SLIGHT_RIGHT',
         'HARD_LEFT', 'HARD_RIGHT', 'UTURN_LEFT', 'UTURN_RIGHT',
         'FORK_LEFT', 'FORK_RIGHT', 'BRANCH_LEFT', 'BRANCH_RIGHT',
         'TRIPLE_FORK_LEFT', 'TRIPLE_FORK_RIGHT', 'TRIPLE_FORK_STRAIGHT',
         'over', 'under']
EXTRA = ['highway_in_left', 'highway_in_right', 'highway_in_straight',
         'highway_out_left', 'highway_out_right', 'highway_out_straight',
         'arrival_left', 'arrival_center', 'arrival_right', 'change_left', 'change_right',
         'keep_left', 'keep_right', 'stay_left', 'stay_right', 'exit_left', 'exit_right',
         'exit_left_fork_left', 'exit_left_fork_right', 'exit_right_fork_left', 'exit_right_fork_right',
         'tunnel']


def bake(draft):
    doc = json.loads((APP / 'tbt/preview.json').read_text())
    result = {}
    for folder, role, block in [('current', 'A', 'turnNow'), ('next', 'B', 'turnNext')]:
        rect = doc['blocks'][block]
        size = min(rect['width'], rect['height'])
        def add(path, name):
            if not path or not path.is_file():
                return
            with Image.open(path) as original:
                if original.format != 'PNG' or original.width != original.height or original.width > 512:
                    raise ValueError(path.name)
                image = original.convert('RGBA')
            alpha = image.getchannel('A')
            if alpha.getextrema()[1] == 0:
                return
            if alpha.getextrema()[0] > 0:
                raise ValueError('Missing transparency: ' + path.name)
            if name.startswith('CIRCLE_LEFT_'):
                image = ImageOps.mirror(image)
            # Keep the full transparent canvas. Two native HUD sizes, no upscaling.
            side = min(size, image.width)
            rgba = image.resize((side,side), Image.Resampling.LANCZOS).tobytes()
            result[role + ':' + name] = [side, base64.b64encode(rgba).decode('ascii')]
        root = draft / folder
        for i, symbol in enumerate(TURNS, 1):
            add(next(root.glob(f'{i:02d}_*.png'), None), symbol)
        for name in EXTRA:
            key = name if name == 'tunnel' else name.upper()
            add(draft / 'extra' / (name + '.png'), key)
        # These are the editor's counter-clockwise (right-hand traffic)
        # exits. Horizontal reflection reverses both the angle and flow.
        for path in sorted(root.glob('*_rb_*.png')):
            angle = int(path.stem.rsplit('_',1)[1])
            add(path, 'CIRCLE_RIGHT_' + str(angle))
            add(path, 'CIRCLE_LEFT_' + str((-angle) % 360))
    TARGET.write_text(json.dumps(result, separators=(',', ':')))
    print('Draft 02:', len(result), 'local glyphs', TARGET.stat().st_size, 'bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('draft', type=Path)
    args = parser.parse_args()
    if not (args.draft / 'lanes.js').is_file():
        parser.error('Select the Draft 02 folder')
    bake(args.draft)
