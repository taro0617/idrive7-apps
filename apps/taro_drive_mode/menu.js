'use strict';

const fonts = require('./kit/fonts');
const bg = '#0a1019';
const ice = '#60d6ff';
const white = '#f3f5fc';

// Original single-stroke Hangul for the two fixed labels in the default
// emulator package. A Korean Kit build can typeset the full string directly.
const strokes = {
    드: [[[30, 4], [6, 4], [6, 24], [30, 24]], [[1, 33], [35, 33]]],
    라: [[[2, 4], [18, 4], [18, 16], [2, 16], [2, 29], [20, 28]], [[28, 1], [28, 36]], [[28, 15], [36, 15]]],
    이: [[[30, 1], [30, 36]]],
    브: [[[6, 2], [6, 24], [30, 24], [30, 2]], [[6, 13], [30, 13]], [[1, 33], [35, 33]]],
    모: [[[6, 3], [30, 3], [30, 21], [6, 21], [6, 3]], [[18, 21], [18, 33]], [[1, 33], [35, 33]]],
    계: [[[1, 5], [13, 5], [12, 15], [9, 22], [2, 29]], [[22, 2], [22, 35]], [[31, 1], [31, 36]],
        [[13, 12], [22, 12]], [[12, 21], [22, 21]]],
    기: [[[2, 5], [19, 5], [18, 16], [14, 23], [5, 30]], [[31, 1], [31, 36]]],
    판: [[[1, 4], [21, 4]], [[5, 4], [6, 20]], [[17, 4], [16, 20]], [[1, 20], [21, 20]],
        [[28, 1], [28, 26]], [[28, 12], [36, 12]], [[7, 26], [7, 35], [30, 35]]],
};

function drawLabel(cv, text, x, y) {
    if (fonts.has && fonts.has('korean')) {
        cv.text(text, x, y + 16, 43, white, { literal: true });
        return;
    }
    for (const ch of text) {
        if (ch === ' ') { x += 17; continue; }
        if (!strokes[ch]) {
            x += cv.text(ch, x, y + 16, 46, white, { literal: true });
            continue;
        }
        for (const path of strokes[ch]) {
            cv.polyline(path.map(([a, b]) => [x + a, y + b - 18]), 3.6, white);
        }
        if (ch === '이') cv.arc(x + 11, y - 1, 8, 11.5, 0, 360, white);
        x += 45;
    }
}

function symbol(cv, key, x, y, color) {
    if (key === 'hud') {
        cv.polyline([[x - 37, y + 12], [x - 25, y - 21], [x + 25, y - 21],
            [x + 37, y + 12], [x - 37, y + 12]], 3, color);
        cv.line(x - 16, y - 4, x + 16, y - 4, 4, color);
        cv.line(x - 16, y + 23, x + 16, y + 23, 4, color);
    } else {
        cv.arc(x, y + 7, 30, 34, -110, 110, color);
        cv.line(x, y + 7, x + 16, y - 10, 4, color);
        cv.circle(x, y + 7, 6, color);
        cv.line(x - 29, y + 22, x + 29, y + 22, 3, color);
    }
}

module.exports = function menu(ctx, drive) {
    const { listSheet } = require('./kit/sheet');
    const rows = ctx.spec.settings.filter((s) => s.type === 'bool');
    const axes = ctx.spec.settings.filter((s) => s.key === 'clusterX' || s.key === 'clusterY');
    function resetPosition() {
        axes.forEach((s) => {
            if (ctx.settings.get(s.key) !== s.default) ctx.settings.set(s.key, s.default, 'user');
        });
    }
    ctx.ui.onClick('RESET_POSITION', resetPosition);

    function openPosition() {
        // Same Settings source for the renderer sheet and native RHMI drop-downs.
        const settings = Object.create(ctx.settings);
        settings.schema = axes;
        const sheet = listSheet(settings, 'Cluster Icon Position', {
            extra: () => [{ label: 'Reset Position', open: resetPosition }],
        });
        if (!ctx.sheet || !ctx.sheet(sheet)) return ctx.ui.open('POSITION');
    }
    let mode = null;
    let dirty = true;
    function draw() {
        if (!dirty) return;
        dirty = false;
        const cv = ctx.canvas(1600, 520).clear(bg);
        cv.line(66, 201, 805, 201, 2, '#273443');
        rows.forEach((item, i) => {
            const y = 123 + i * 156;
            const on = ctx.settings.get(item.key);
            symbol(cv, item.key, 119, y, on ? ice : '#94a8bb');
            drawLabel(cv, item.label, 203, y);
            cv.roundRect(713, y - 26, 52, 52, 9, on ? ice : '#94a8bb');
            if (on) cv.polyline([[724, y], [735, y + 11], [754, y - 11]], 6, bg);
            else cv.roundRect(717, y - 22, 44, 44, 6, bg);
            cv.target(55, y - 73, 760, 146, () => ctx.settings.cycle(item.key, 'user'), item.key, 10);
        });

        cv.line(66, 357, 805, 357, 2, '#273443');
        cv.text('Cluster Icon Position', 85, 446, 40, white, { literal: true });
        const point = axes.map((s) => s.key.slice(-1) + ' ' + ctx.settings.get(s.key)).join('    ');
        cv.text(point, 690, 445, 32, ice, { align: 'right', literal: true });
        cv.polyline([[733, 414], [749, 433], [733, 452]], 4, ice);
        cv.target(55, 361, 760, 146, openPosition, 'position', 10);

        // The dial indicates reception only. Enum numbers have no physical scale.
        const color = mode ? ice : '#52687e';
        cv.arc(1190, 278, 208, 211, -122, 122, '#354c60');
        for (let angle = -120; angle <= 120; angle += 6) {
            cv.arc(1190, 278, angle % 30 ? 187 : 174, 199, angle - 0.5, angle + 0.5, color);
        }
        cv.arc(1190, 278, 205, 213, -9, 9, color);
        const label = mode || '-';
        const opts = { font: 'bold', literal: true, align: 'center' };
        const size = Math.min(62, Math.floor(306 * 62 / cv.textWidth(label, 62, opts)));
        cv.text(label, 1190, 270 + size * 0.34, size, mode ? '#f3f7fc' : color, opts);
        if (mode) cv.line(1146, 335, 1234, 335, 4, color);
        return ctx.ui.image('MAIN_GFX', cv);
    }

    const loop = ctx.loop('MAIN', 4, draw);
    if (ctx.app) ctx.app.on('shutdown', loop.stop);
    function refresh() {
        dirty = true;
        loop.kick();
    }
    ctx.ui.onVisible((name, shown) => { if (name === 'MAIN' && shown) refresh(); });
    ctx.onLayout(refresh);
    ctx.settings.onChange(refresh);
    drive.observe((state) => {
        const next = state && state.value;
        if (next !== mode) { mode = next; refresh(); }
    });
};
