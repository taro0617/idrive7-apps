'use strict';

const openPack = require('./binary');

// MAP layout uses local centre anchors. The three original steps
// form one stack, widest edge at the bottom. Change placement here only.
const geometry = {
    group: { x: 544, y: 190 },
    mode: { h: 76, baselineX: 2, baselineY: 5 },
    auto: { h: 42, dx: -4, digitX: -2, digitY: -5 },
    manual: { h: 64, dx: -6, dy: 4 },
    logic: { width: 48, dx: -4, dy: -5 },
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

// Share the P/R/N letters. Each display loads only its own DL textures.
const stackKeys = ['dl3', 'dl2', 'dl1'];
const hudStack = ['hud_dl3', 'hud_dl2', 'hud_dl1'];
const hudOrigins = [0, 10, 19];
const letters = ['P', 'R', 'N'];
const hudKeys = letters.concat(hudStack);
const common = Object.create(null);
function sprites(hudOnly) {
    if (hudOnly && hudKeys.every((key) => common[key])) return common;
    const read = openPack('gear');
    const sizes = JSON.parse(read('sizes.json').toString('utf8'));
    const images = {};
    Object.defineProperty(images, 'geometry', { value: {} });
    (hudOnly ? hudKeys : Object.keys(sizes)).forEach((key) => {
        if (!hudOnly && key.startsWith('hud_')) return;
        if (common[key]) {
            images[key] = common[key];
            return;
        }
        if (key.indexOf('shift_light_hud_') === 0 || key.indexOf('camera_') === 0 || key.indexOf('speed_') === 0) return;
        const size = sizes[key], rgba = read(key + '.rgba');
        if (key === 'exhaust' && (!size[0] || !size[1] || rgba.length !== size[0] * size[1] * 4)) return;
        if (rgba.length !== size[0] * size[1] * 4) throw new Error('Bad sprite: ' + key);
        const image = { iw: size[0], ih: size[1], rgba };
        images[key] = image;
        // Include the automatic digit's soft edge before applying 50% opacity.
        const threshold = key.indexOf('auto') === 0 ? 64 : 128;
        if (key !== 'bar' && key !== 'background' && key !== 'background_v2' && key.indexOf('shift_light_') !== 0) image.ink = alphaBounds(rgba, image.iw, image.ih, threshold);
    });
    for (const key of hudOnly ? hudKeys : letters) common[key] = images[key];
    return hudOnly ? common : images;
}

const origins = [0, 14, 27];
function intensity(level, index) {
    return level >= 3 - index ? 1 : 0.5;
}

function levelOf(step) {
    return typeof step === 'string' && /^[123]$/.test(step) ? step : null;
}

function hudIndicator(view, settings) {
    if (view.position === 'P' || view.position === 'R' || view.position === 'N') {
        return settings.get('hudGearEnabled') ? view.position : null;
    }
    // driveLogic has already been qualified by the shared VI/MD decoder.
    if (!settings.get('hudDriveLogicEnabled') || (view.position !== 'D' && !/^[1-8]$/.test(view.gear))) return null;
    return levelOf(view.driveLogic);
}

// HUD centres in the 560x280 window. These are calibration anchors, not
// OEM coordinates; use the settings offsets for each calibrated windshield.
function hudTiles(symbol, images, settings, visit) {
    const digit = Number(symbol);
    const key = digit ? 'hudDriveLogic' : 'hudGear';
    const x = (digit ? 324 : 260) + settings.get(key + 'X');
    const y = (digit ? 177 : 170) + settings.get(key + 'Y');
    if (!digit) {
        const tile = images[symbol], h = 42, w = Math.round(tile.iw * h / tile.ih);
        visit(symbol, x - Math.round(w / 2), y - Math.round(h / 2), w, h, 1);
        return;
    }
    // Anchor the full transparent canvas, even with only the bottom step lit.
    const left = x - 17, top = y - 13;
    hudStack.forEach((name, i) => {
        const src = images[name];
        visit(name, left, top + hudOrigins[i], src.iw, src.ih, intensity(digit, i));
    });
}

function plan(view, images, settings) {
    // Apply trim after slot alignment so a change never re-centres its neighbours.
    const digitX = settings ? settings.get('clusterGearNumberOffsetX') : 0;
    const modeX = settings ? settings.get('clusterGearModeOffsetX') : 0;
    const logicX = settings ? settings.get('clusterLogicOffsetX') : 0;
    const spec = geometry;
    const cx = spec.group.x, cy = spec.group.y;
    const mode = view.mode, auto = mode === 'D' || mode === 'Paddle';
    // The actual gear remains useful even when MD has not supplied a
    // program. Leave the program slot empty rather than inventing a D.
    const numberOnly = mode === 'S' || (mode === 'Unknown' && (view.position === 'D' || /^[1-8]$/.test(view.gear)));
    const digit = /^[1-8]$/.test(view.gear) && (auto || numberOnly || mode === 'M');
    const dl = (auto || numberOnly || mode === 'M') ? Number(levelOf(view.step)) : 0;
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
    const positions = new Map();
    function place(item, x, y, opacity) {
        positions.set(item.key, { x, y, w: item.w, h: item.h, opacity });
    }
    // The D reference is derived from a complete automatic layout. The
    // current digit, program and DL activation never contribute to its width.
    const digitHeight = spec.auto.h, box = spec.logic;
    const digitGap = 12, autoGap = 6;
    const cache = images.geometry;
    if (!cache.slot) {
        const digits = {};
        let width = 0;
        for (let i = 1; i <= 8; i++) {
            const tile = measure('auto' + i, { h: digitHeight });
            digits[i] = tile;
            width = Math.max(width, tile.w);
        }
        cache.slot = { digits, width, h: digitHeight };
    }
    if (!cache.frame) {
        const letter = measure('D', spec.mode);
        const stack = stackKeys.map((key) => measure(key, box));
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
    if (auto || numberOnly || mode === 'M') {
        // The empty automatic slot remains reserved in manual mode.
        const letter = frame.letter;
        const x = cx + frame.mainX;
        const y = Math.round(cy - letter.h / 2);
        bottom = y + letter.top + letter.height + spec.mode.baselineY;
        left = x + letter.width + frame.autoGap;
        if (auto || numberOnly) {
            if (auto) place(letter, x - letter.left + spec.mode.baselineX + spec.auto.dx + modeX, y + spec.mode.baselineY, 1);
            if (digit) {
                const num = frame.slot.digits[view.gear];
                const nx = x - digitGap - num.w + spec.auto.digitX;
                const ny = bottom - num.top - num.height + spec.auto.digitY;
                place(num, nx + digitX, ny, mode === 'Paddle' ? 1 : 0.5);
            }
        } else if (digit) {
            // Use the D's projected ink centre on both axes, including
            // transparent margins and the same Gear Mode corrections as D.
            const num = cache.manual[view.gear];
            const nx = x + Math.round((letter.width - num.width) / 2) - num.left;
            const ny = y + letter.top + Math.round((letter.height - num.height) / 2) - num.top;
            place(num, nx + spec.mode.baselineX + spec.manual.dx + modeX, ny + spec.mode.baselineY + spec.manual.dy, 1);
        }
    } else if (!view.letterPending && (mode === 'P' || mode === 'R' || mode === 'N')) {
        const tile = measure(mode, spec.mode);
        const px = Math.round(cx - tile.width / 2);
        place(tile, px - tile.left + spec.mode.baselineX + modeX, Math.round(cy - tile.h / 2) + spec.mode.baselineY, 1);
    }
    if (dl) {
        // Source canvas origins, not gaps between rectangular layers. The
        // sloping edges nest inside the transparent area of the next layer.
        const last = frame.stack[2];
        const y = bottom - origins[2] - last.top - last.height;
        frame.stack.forEach((step, i) => {
            place(step, left - step.left + spec.logic.dx + logicX, y + origins[i] + spec.logic.dy, intensity(dl, i));
        });
    }
    const bar = size('bar', spec.bar);
    place(bar, Math.round(spec.bar.x - bar.w / 2), Math.round(spec.bar.y - bar.h / 2) + spec.mode.baselineY, 1);
    return positions;
}

module.exports = { geometry, sprites, plan, hudIndicator, hudTiles };
