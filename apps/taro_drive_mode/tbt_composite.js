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

function dirtyRects(previous, plan, box) {
    const regions = [];
    function include(r) {
        const x = Math.max(0, r.x), y = Math.max(0, r.y);
        const w = Math.min(box.width, r.x + r.width) - x;
        const h = Math.min(box.height, r.y + r.height) - y;
        if (w <= 0 || h <= 0) return;
        if (!regions.some(a => a.x === x && a.y === y && a.w === w && a.h === h))
            regions.push({ x, y, w, h });
    }
    const old = new Map(previous.map(part => [part.id, part]));
    for (const part of plan) {
        const prior = old.get(part.id);
        old.delete(part.id);
        if (prior && prior.token === part.token && prior.rect.x === part.rect.x &&
            prior.rect.y === part.rect.y && prior.rect.opacity === part.rect.opacity) continue;
        if (prior) include(prior.rect);
        include(part.rect);
    }
    for (const removed of old.values()) include(removed.rect);
    return regions;
}

// The scene owns one mutable full frame for reconnects. Rebuild each patch
// from transparent in paint order so overlapping blocks and removals are safe.
function flatten(box, plan, render, previous) {
    const iw = box.width, ih = box.height;
    const rects = previous && dirtyRects(previous.plan, plan, box);
    const bytes = rects && rects.reduce((n, r) => n + r.w * r.h * 4, 0);
    const rgba = previous ? previous.rgba : Buffer.alloc(iw * ih * 4);
    const frame = { iw, ih, rgba, plan, revision: {} };
    const partial = bytes > 0 && bytes < rgba.length;
    const areas = partial ? rects : [{ x: 0, y: 0, w: iw, h: ih }];
    const data = partial ? Buffer.alloc(bytes) : rgba;
    if (partial) frame.patch = { base: previous.revision, rects, data };
    else if (previous) rgba.fill(0);
    let offset = 0;
    for (const r of areas) {
        const end = offset + r.w * r.h * 4;
        const dst = { iw: r.w, ih: r.h, rgba: data.slice(offset, end) };
        for (const part of plan) {
            const b = part.rect;
            if (b.x >= r.x + r.w || b.y >= r.y + r.h ||
                b.x + b.width <= r.x || b.y + b.height <= r.y) continue;
            const tile = render(part);
            if (tile) composite(dst, tile, b.x + (tile.x || 0) - r.x, b.y + (tile.y || 0) - r.y, b.opacity);
        }
        if (partial) {
            for (let i = 0; i < r.h; i++) {
                const start = i * r.w * 4;
                dst.rgba.copy(rgba, ((r.y + i) * iw + r.x) * 4, start, start + r.w * 4);
            }
        }
        offset = end;
    }
    return frame;
}

module.exports = { flatten };
