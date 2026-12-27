'use strict';

const openPack = require('./binary');

// All positions are MAP-local centre anchors. The three original steps
// form one stack, widest edge at the bottom. Change placement here only.
const geometry = {
    group: { x: 544, y: 190, gap: 11 },
    mode: { h: 76 },
    auto: { y: 8, h: 33 },
    manual: { y: 0, h: 64 },
    logic: { y: 14, width: 42, gap: 1 },
    bar: { x: 544, y: 240, width: 470 },
};

function sprites() {
    const read = openPack('gear');
    const sizes = JSON.parse(read('sizes.json').toString('utf8'));
    const images = {};
    Object.keys(sizes).forEach((key) => {
        const size = sizes[key], rgba = read(key + '.rgba');
        if (rgba.length !== size[0] * size[1] * 4) throw new Error('Bad sprite: ' + key);
        images[key] = { iw: size[0], ih: size[1], rgba };
    });
    return images;
}

function plan(view, images, settings) {
    const spec = geometry;
    const offset = (part, axis) => settings.get('cluster' + part + axis) || 0;
    const dx = offset('GearGroup', 'X'), dy = offset('GearGroup', 'Y');
    const cx = spec.group.x + dx, cy = spec.group.y + dy;
    const mode = view.mode, parked = mode === 'P', auto = mode === 'D';
    const digit = /^[1-8]$/.test(view.gear) && (auto || mode === 'M');
    const dl = (auto || mode === 'M' || parked) && /^[123]$/.test(view.step) ? Number(view.step) : 0;
    const pieces = [];
    function size(key, box) {
        const src = images[key];
        const factor = box.width ? box.width / src.iw : box.h / src.ih;
        return { key, w: Math.round(src.iw * factor), h: Math.round(src.ih * factor) };
    }
    const number = auto ? spec.auto : spec.manual;
    if (digit) pieces.push(size((auto ? 'auto' : '') + view.gear, number));
    if (parked || mode === 'R' || mode === 'N' || auto) pieces.push(size(mode, spec.mode));
    const steps = dl ? ['dl3', 'dl2', 'dl1'].map((k) => size(k, spec.logic)) : [];
    if (dl) pieces.push({ key: 'stack', w: spec.logic.width });
    const width = pieces.reduce((w, item) => w + item.w, 0) + Math.max(0, pieces.length - 1) * spec.group.gap;
    const positions = new Map();
    function place(item, part, x, y, opacity) {
        positions.set(item.key, { x: x + offset(part, 'X'), y: y + offset(part, 'Y'), w: item.w, h: item.h, opacity });
    }
    let left = Math.round(cx - width / 2);
    for (const tile of pieces) {
        if (tile.key === 'stack') {
            const height = steps.reduce((h, item) => h + item.h, 0) + 2 * spec.logic.gap;
            let y = Math.round(cy + spec.logic.y - height / 2);
            steps.forEach((s, i) => {
                place(s, 'Drivelogic', left, y, dl >= 3 - i ? 1 : 0.5);
                y += s.h + spec.logic.gap;
            });
        } else if (digit && tile === pieces[0]) {
            place(tile, 'GearNumber', left, Math.round(cy + number.y - tile.h / 2), auto ? 0.5 : 1);
        } else {
            place(tile, 'GearMode', left, Math.round(cy - tile.h / 2), 1);
        }
        left += tile.w + spec.group.gap;
    }
    const bar = size('bar', spec.bar);
    place(bar, 'BottomBar', Math.round(spec.bar.x + dx - bar.w / 2), Math.round(spec.bar.y + dy - bar.h / 2), 1);
    return positions;
}

module.exports = { geometry, sprites, plan };
