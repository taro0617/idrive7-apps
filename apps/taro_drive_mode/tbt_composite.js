'use strict';

function composite(dst, source, x, y, percent) {
    const alpha = percent / 100;
    const src = source.rgba, out = dst.rgba;
    for (let j = Math.max(0, -y); j < Math.min(source.ih, dst.ih - y); j++) {
        for (let i = Math.max(0, -x); i < Math.min(source.iw, dst.iw - x); i++) {
            const from = (j * source.iw + i) * 4;
            const front = src[from + 3] * alpha;
            if (!front) continue;
            const to = ((y + j) * dst.iw + x + i) * 4;
            const back = out[to + 3] * (1 - front / 255);
            for (let c = 0; c < 3; c++) {
                out[to + c] = Math.round((src[from + c] * front + out[to + c] * back) / (front + back));
            }
            out[to + 3] = Math.round(front + back);
        }
    }
}

function flatten(box, plan, render) {
    const frame = { iw: box.width, ih: box.height, rgba: Buffer.alloc(box.width * box.height * 4) };
    for (const part of plan) {
        const block = part.rect;
        const tile = render(part);
        if (!tile) continue;
        composite(frame, tile, block.x + (tile.x || 0), block.y + (tile.y || 0), block.opacity);
    }
    return frame;
}

module.exports = { flatten };
