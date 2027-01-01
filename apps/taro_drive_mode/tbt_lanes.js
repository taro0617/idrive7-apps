'use strict';

// Ellipsis cells count toward the cap. Keep real road order and focus the
// highest-ranked route first. Never copy a lane to invent a missing direction.
function laneWindow(lanes, limit) {
    const n = lanes.length;
    if (n <= limit) return lanes.map((lane, i) => i);
    const focus = [];
    let rank = 0;
    lanes.forEach((lane, i) => {
        const score = lane.kind === 'best' ? 3 : lane.kind === 'priority' ? 2 : lane.follow.length ? 1 : 0;
        if (score > rank) { rank = score; focus.length = 0; }
        if (score === rank) focus.push(i);
    });
    const mid = (focus[0] + focus[focus.length - 1]) / 2;
    let start = Math.round(mid - (limit - 3) / 2);
    let end = start + limit - 2;
    if (start <= 1) { start = 0; end = limit - 1; }
    else if (end >= n - 1) { start = n - limit + 1; end = n; }
    const visible = [];
    if (start) visible.push(null);
    for (let i = start; i < end; i++) visible.push(i);
    if (end < n) visible.push(null);
    return visible;
}

// Only the parked fixture extends its two edges. It never edits the bench JSON.
function mockRow(row, count) {
    if (!count) return row;
    const lanes = row.lanes.slice(0, count);
    const extra = count - lanes.length;
    const side = { kind: 'normal', follow: [], others: ['straight'] };
    for (let i = 0; i < extra; i++) {
        if (i % 2) lanes.unshift(side);
        else lanes.push(side);
    }
    const offset = Math.floor(extra / 2);
    const lines = lanes.map((lane, i) => i ? row.lines[i - offset] || 'dashed' : 'solid');
    lines.push('solid');
    return { lanes, lines };
}

function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
}

const white = [255, 255, 255], divider = [149, 155, 163];

class LaneRows {
    constructor(data) {
        this.data = data;
        this.masks = new Map();
    }

    // Preview tiles and live parts use the same 64px alpha planes. Combine
    // only a new lane shape, never a full HUD frame or a new asset per RX.
    mask(key) {
        if (this.masks.has(key)) return this.masks.get(key);
        const raw = this.data[key];
        let mask;
        if (raw) {
            mask = Buffer.from(raw, 'base64');
            if (mask.length !== 4096) throw Error('Invalid lane tile');
        } else {
            const pair = key.split(':');
            const layout = this.data.layouts && this.data.layouts[pair[0]];
            if (!layout) return null;
            const offset = layout[0], parts = layout[1];
            const names = pair[1].split('/');
            if (parts.stem && pair[2] === 'stem') names.push('stem');
            mask = Buffer.alloc(4096);
            for (const name of names) {
                if (!parts[name]) return null;
                const part = this.mask(parts[name]);
                if (!part) return null;
                for (let i = 0; i < 4096; i++) {
                    const x = (i % 64) + offset;
                    if (x >= 0 && x < 64 && mask[i + offset] < part[i]) mask[i + offset] = part[i];
                }
            }
        }
        // 96 tiles x 4 KiB per HUD session, including shared primitives.
        if (this.masks.size >= 96) this.masks.delete(this.masks.keys().next().value);
        this.masks.set(key, mask);
        return mask;
    }

    draw(source, box, options, upperRule) {
        const row = mockRow(source, Number(options.Count));
        const ids = laneWindow(row.lanes, options.Limit);
        if (!ids.length) return null;
        const iw = box.width, ih = box.height;
        const rgba = Buffer.alloc(iw * ih * 4);
        const step = Math.min(ih, iw / ids.length);
        const left = (iw - step * ids.length) / 2, top = (ih - step) / 2;
        // Keep arrow and divider geometry independent of the backdrop.
        // Trim 1px at the bottom, then lift the remaining gradient by 1px.
        const bottom = top + step - 2;
        const fadeHeight = step * .953125 * .6 - 1;
        const fill = rgb(options.Fill), ink = rgb(options.Ink);
        function paint(x, y, color, a) {
            if (x < 0 || y < 0 || x >= iw || y >= ih || a <= 0) return;
            const at = (y * iw + x) * 4;
            const behind = rgba[at + 3] * (1 - a / 255);
            for (let c = 0; c < 3; c++) {
                rgba[at + c] = Math.round((color[c] * a + rgba[at + c] * behind) / (a + behind));
            }
            rgba[at + 3] = Math.round(a + behind);
        }
        const icon = (key, x, color, opacity, stem) => {
            const mask = this.mask(stem && !this.data[key] ? key + ':stem' : key);
            if (!mask) return;
            const side = Math.max(1, Math.round(step));
            for (let j = 0; j < side; j++) {
                const offset = Math.floor((j + .5) * 64 / side) * 64;
                for (let i = 0; i < side; i++) {
                    const a = mask[offset + Math.floor((i + .5) * 64 / side)];
                    if (a) paint(x + i, Math.round(top) + j, color, a * opacity);
                }
            }
        };
        const line = (index, x) => {
            const style = row.lines[index];
            if (style && style !== 'none') icon(style === 'dashed' ? 'dashed' : 'solid', Math.round(x - step / 2), white, .36);
        };
        ids.forEach((id, col) => {
            const x = Math.round(left + col * step);
            if (id === null) return icon('ellipsis', x, white, .5);
            const lane = row.lanes[id];
            if (lane.kind === 'priority' || lane.kind === 'best') {
                for (let j = 0; j < ih; j++) {
                    const t = (bottom - j - .5) * .6 / fadeHeight;
                    if (fadeHeight <= 0 || t < 0 || t >= .6) continue;
                    const coverage = t < .23 ? 1 - .58 * t / .23 : .42 * (.6 - t) / .37;
                    for (let i = x; i < Math.round(left + (col + 1) * step); i++)
                        paint(i, j, fill, 255 * coverage * options.FillAlpha / 100);
                }
            }
            if (lane.kind === 'blocked' || lane.kind === 'ellipsis') icon(lane.kind, x, white, .5);
            else {
                const key = lane.follow.concat(lane.others).sort().join('/') + ':';
                if (lane.others.length) icon(key + lane.others.slice().sort().join('/'), x, white, .5, !lane.follow.length);
                if (lane.follow.length) {
                    const best = lane.kind === 'best';
                    const alpha = best ? options.InkAlpha :
                        lane.kind === 'priority' && options.PriorityAlpha !== undefined ? options.PriorityAlpha : 100;
                    icon(key + lane.follow.slice().sort().join('/'), x, best ? ink : white, alpha / 100, true);
                }
            }
            line(id, x);
            if (id === row.lanes.length - 1) line(id + 1, Math.round(x + step));
        });
        if (upperRule) {
            const start = Math.round(top) + 1;
            for (let y = start; y < start + 2; y++) {
                for (let x = Math.floor(left) - 1; x < iw - left + 1; x++) paint(x, y, divider, 255 * .3);
            }
        }
        return { iw, ih, rgba };
    }
}

module.exports = { LaneRows, laneWindow, mockRow };
