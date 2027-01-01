"""Bake HUD coverage masks offline. Requires Pillow with FreeType and the OFL fonts."""
import argparse
import base64
import struct
import zlib
import hashlib
import json
from pathlib import Path

from PIL import ImageFont

TARGET = Path(__file__).resolve().parents[2] / 'apps/taro_drive_mode/tbt'
DIN = {300: 'Light', 400: 'Regular', 500: 'Medium'}
KOREAN = (400, 500, 700)


def bake(path, weight, name, codes, size):
    # DIN is paged by native pixel size, Hangul by Unicode high byte.
    # One distance needs only the requested digits and its smaller unit.
    pages = {}
    sizes = range(6, 31) if name == 'din' else [size]
    for px in sizes:
        font = ImageFont.truetype(str(path), px, layout_engine=ImageFont.Layout.BASIC)
        if name == 'kr':
            font.set_variation_by_axes([weight])
        for code in codes:
            char = chr(code)
            glyph, (left, top) = font.getmask2(char, mode='L', anchor='ls')
            width, height = glyph.size
            data = pages.setdefault(px if name == 'din' else code // 256, bytearray())
            data.extend(struct.pack('<HBBbbH', code, width, height, left, top,
                                    round(font.getlength(char) * 64)))
            data.extend(bytes(glyph))
    # Kit splits large JSON tables on the first two key characters.
    packed = {f'{page:02X}': base64.b64encode(zlib.compress(pixels, 9)).decode('ascii')
              for page, pixels in pages.items()}
    (TARGET / f'{name}{weight}.json').write_text(json.dumps(packed, separators=(',', ':')))
    return dict(size=size, source=path.name if name == 'din' else 'NotoSansKR[wght].ttf', sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                count=len(codes), pages=len(pages))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('din', type=Path, help='D-DIN-PRO OTF/Normal directory')
    parser.add_argument('kr', type=Path, help='NotoSansKR[wght].ttf')
    args = parser.parse_args()
    faces = {}
    for weight, style in DIN.items():
        src = args.din / f'D-DIN-PRO-{weight}-{style}.otf'
        faces['din'+str(weight)] = bake(src, weight, 'din', list(map(ord, '0123456789.mk')), 25)
    codes = list(range(32, 127)) + list(map(ord, '·–…→ㆍ')) + list(range(0x3131, 0x318f)) + list(range(0xac00, 0xd7a4))
    for weight in KOREAN:
        faces['kr'+str(weight)] = bake(args.kr, weight, 'kr', codes, 21)
    (TARGET / 'faces.json').write_text(json.dumps(faces, indent=2)+'\n')
    print('Baked:', ', '.join(faces), '·', len(codes), 'Korean/Latin symbols per weight')


if __name__ == '__main__':
    main()
