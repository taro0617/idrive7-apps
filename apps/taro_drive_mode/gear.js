'use strict';

const openPack = require('./binary');
const { gapDefaults } = require('./layout');

// All positions are MAP-local centre anchors. The three original steps
// form one stack, widest edge at the bottom. Change placement here only.
const geometry = {
    group: { x: 544, y: 190 },
    mode: { h: 76, baselineX: 2, baselineY: 5 },
    auto: { h: 42, dx: -4 },
    manual: { h: 64, dx: -6, dy: 4 },
    logic: { width: 48 },
    bar: { x: 544, y: 240, width: 470 },
};

// Measure visible, half-open bounds once at load. Exclude faint halos
// without altering the original texture or sampling rectangle.
function alphaBounds(rgba, width, height, threshold) {
    let left = width, top = height, right = 0, bottom = 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (rgba[(y * width + x) * 4 + 3] < threshold) continue;
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x + 1);
            bottom = y + 1;
        }
    }
    if (!right) throw new Error('Empty MAP sprite');
    return { left, top, right, bottom };
}

function sprites() {
    const read = openPack('gear');
    const sizes = JSON.parse(read('sizes.json').toString('utf8'));
    const images = {};
    Object.defineProperty(images, 'geometry', { value: {} });
    Object.keys(sizes).forEach((key) => {
        if (key.indexOf('shift_light_hud_') === 0) return;
        const size = sizes[key], rgba = read(key + '.rgba');
        if (key === 'exhaust' && (!size[0] || !size[1] || rgba.length !== size[0] * size[1] * 4)) return;
        if (rgba.length !== size[0] * size[1] * 4) throw new Error('Bad sprite: ' + key);
        const image = { iw: size[0], ih: size[1], rgba };
        images[key] = image;
        // Include the automatic digit's soft edge before applying 50% opacity.
        const threshold = key.indexOf('auto') === 0 ? 64 : 128;
        if (key !== 'bar' && key !== 'background' && key.indexOf('shift_light_') !== 0) image.ink = alphaBounds(rgba, image.iw, image.ih, threshold);
    });
    return images;
}

function plan(view, images, settings) {
    const spec = geometry;
    const offset = (part, axis) => {
        const value = settings.get('cluster' + part + axis);
        if (Number.isInteger(value)) return value;
        if (axis === 'X') {
            if (part === 'GearMode') return spec.mode.baselineX;
            if (part === 'GearNumber') return -2;
            if (part === 'Drivelogic') return -4;
            return 0;
        }
        if (part === 'GearMode') return spec.mode.baselineY;
        if (part === 'BottomBar') return 5;
        return part === 'GearNumber' || part === 'Drivelogic' ? -5 : 0;
    };
    const dx = offset('GearGroup', 'X'), dy = offset('GearGroup', 'Y');
    const cx = spec.group.x + dx, cy = spec.group.y + dy;
    const mode = view.mode, auto = mode === 'D' || mode === 'Paddle';
    const digit = /^[1-8]$/.test(view.gear) && (auto || mode === 'M');
    const dl = (auto || mode === 'M') && /^[123]$/.test(view.step) ? Number(view.step) : 0;
    function size(key, box) {
        const src = images[key];
        const factor = box.width ? box.width / src.iw : box.h / src.ih;
        return { key, w: Math.round(src.iw * factor), h: Math.round(src.ih * factor) };
    }
    // These measurements refer to the visible silhouette. Keep the complete
    // RGBA rectangle for the layer, including any transparent atlas padding.
    function measure(key, box) {
        const src = images[key], tile = size(key, box);
        const ink = src.ink;
        tile.left = Math.round(ink.left * tile.w / src.iw);
        tile.top = Math.round(ink.top * tile.h / src.ih);
        tile.width = Math.round(ink.right * tile.w / src.iw) - tile.left;
        tile.height = Math.round(ink.bottom * tile.h / src.ih) - tile.top;
        return tile;
    }
    function gap(key) {
        const value = settings.get(key);
        return Number.isInteger(value) ? value : gapDefaults[key];
    }

    const positions = new Map();
    function place(item, part, x, y, opacity) {
        positions.set(item.key, { x: x + offset(part, 'X'), y: y + offset(part, 'Y'), w: item.w, h: item.h, opacity });
    }
    // The D reference is derived from a complete automatic layout. The
    // current digit, program and DL activation never contribute to its width.
    const digitHeight = settings.get('clusterAutoDigitHeight') || spec.auto.h;
    const box = { width: settings.get('clusterLogicWidth') || spec.logic.width };
    const digitGap = gap('autoGearDigitGap');
    const autoGap = gap('autoDriveLogicGap');
    const cache = images.geometry;
    if (!cache.slot || cache.slot.h !== digitHeight) {
        const digits = {};
        let width = 0;
        for (let i = 1; i <= 8; i++) {
            const tile = measure('auto' + i, { h: digitHeight });
            digits[i] = tile;
            width = Math.max(width, tile.w);
        }
        cache.slot = { digits, width, h: digitHeight };
    }
    if (!cache.frame || cache.frame.slot !== cache.slot ||
        cache.frame.logicWidth !== box.width || cache.frame.digitGap !== digitGap || cache.frame.autoGap !== autoGap) {
        const letter = measure('D', spec.mode);
        const stack = ['dl3', 'dl2', 'dl1'].map((key) => measure(key, box));
        const logicWidth = Math.max(...stack.map((s) => s.width));
        const width = cache.slot.width + digitGap + letter.width + autoGap + logicWidth;
        // Same integer origin as an automatic group, including its unused
        // slot when the first actual-gear sample is still pending.
        const mainX = cache.slot.width + digitGap - Math.floor(width / 2);
        cache.frame = { slot: cache.slot, letter, stack, logicWidth, digitGap, autoGap, mainX };
    }

    if (!cache.manual) {
        cache.manual = {};
        for (let i = 1; i <= 8; i++) cache.manual[i] = measure(String(i), spec.manual);
    }
    const frame = cache.frame;
    let left, bottom;
    if (auto || mode === 'M') {
        // Reserve all three slots even when a sample is absent. Only the
        // automatic digit takes GearNumber and AutoDigit corrections.
        const letter = frame.letter;
        const x = cx + frame.mainX;
        const y = Math.round(cy - letter.h / 2);
        // Digit and DL use the nominal D baseline, never the user's letter trim.
        bottom = y + letter.top + letter.height + spec.mode.baselineY;
        left = x + letter.width + frame.autoGap;
        if (auto) {
            // Trim only the D glyph from the shared +2 anchor to -2.
            place(letter, 'GearMode', x - letter.left + spec.auto.dx, y, 1);
            if (digit) {
                const num = frame.slot.digits[view.gear];
                const nx = x - digitGap - num.w + offset('AutoDigit', 'X');
                const ny = bottom - num.top - num.height + offset('AutoDigit', 'Y');
                place(num, 'GearNumber', nx, ny, mode === 'Paddle' ? 1 : 0.5);
            }
        } else if (digit) {
            // Use the D's projected ink centre on both axes, including
            // transparent margins and the same Gear Mode corrections as D.
            const num = cache.manual[view.gear];
            const nx = x + Math.round((letter.width - num.width) / 2) - num.left;
            const ny = y + letter.top + Math.round((letter.height - num.height) / 2) - num.top;
            place(num, 'GearMode', nx + spec.manual.dx, ny + spec.manual.dy, 1);
        }
    } else if (mode === 'P' || mode === 'R' || mode === 'N') {
        const tile = measure(mode, spec.mode);
        const px = Math.round(cx - tile.width / 2);
        place(tile, 'GearMode', px - tile.left, Math.round(cy - tile.h / 2), 1);
    }
    if (dl) {
        // Source canvas origins, not gaps between rectangular layers. The
        // sloping edges nest inside the transparent area of the next layer.
        const scale = box.width / images.dl3.iw;
        const steps = frame.stack;
        const trim = gap('driveLogicSegmentGap') - gapDefaults.driveLogicSegmentGap;
        const scaled = (px) => Math.round(px * scale);
        const origins = [0, scaled(14) + trim, scaled(27) + 2 * trim];
        const last = steps[2];
        const y = bottom - origins[2] - last.top - last.height;
        steps.forEach((step, i) => {
            step.y = y + origins[i] + offset('Logic' + (3 - i), 'Y');
        });
        // Keep the three solids apart even if individual adjustments cross.
        steps[1].y = Math.min(steps[1].y, last.y - scaled(12));
        steps[0].y = Math.min(steps[0].y, steps[1].y - scaled(13));
        steps.forEach((step, i) => {
            place(step, 'Drivelogic', left - step.left, step.y, dl >= 3 - i ? 1 : 0.5);
        });
    }
    const bar = size('bar', spec.bar);
    place(bar, 'BottomBar', Math.round(spec.bar.x + dx - bar.w / 2), Math.round(spec.bar.y + dy - bar.h / 2), 1);
    return positions;
}

module.exports = { geometry, sprites, plan };
