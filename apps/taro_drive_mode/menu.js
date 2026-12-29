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
    require('./check')(ctx, drive);
    function target(cv, x, y, w, h, run, key, radius) {
        cv.target(x, y, w, h, () => {
            const debug = drive.debug;
            if (debug && debug.ready) debug.event('panel.click', { key, x, y, w, h, screen: 'MAIN' });
            let result;
            try { result = run(); }
            catch (err) {
                if (debug) debug.event('panel.action', { key, result: 'failed' }, 'error');
                throw err;
            }
            if (debug && debug.ready) debug.event('panel.action', { key, result: 'handled',
                applied: key === 'exhaustFlap' ? drive.exhaust.message : undefined });
            return result;
        }, key, radius);
    }
    const { listSheet } = require('./kit/sheet');
    const rows = ctx.spec.settings.filter((s) => s.key === 'hud' || s.key === 'cluster');
    const panels = [
        { id: 'cluster', title: 'Cluster Settings', reset: 'RESET_CLUSTER' },
        { id: 'hud', title: 'HUD Settings', reset: 'RESET_HUD' },
    ];
    const positionActions = [
        { id: 'RESET_MODE_SPACING', group: 'Drive Mode Spacing' },
    ];
    for (const action of positionActions) {
        const fields = ctx.spec.settings.filter((f) => f.group === action.group);
        action.open = () => {
            for (const f of fields) {
                if (ctx.settings.get(f.key) !== f.default) ctx.settings.set(f.key, f.default, 'user');
            }
        };
        ctx.ui.onClick(action.id, action.open);
    }
    for (const group of panels) {
        group.fields = ctx.spec.settings.filter((s) => {
            if (s.group === 'Speed Camera') {
                if (group.id === 'cluster') return s.key.startsWith('clusterCamera') && !s.key.endsWith('Height');
                return s.key.startsWith(group.id);
            }
            if (s.group === 'Drive Logic' || s.group === 'Gear Display') return group.id === 'hud';
            if (s.key === 'hudX' || s.key === 'hudY') return group.id === 'hud';
            if (s.hidden || s.key === group.id) return false;
            if (['clusterShiftTest', 'clusterShiftAuto', 'clusterShiftManual', 'clusterShiftP', 'clusterShiftStart',
                'clusterShiftRed', 'clusterShiftFlash', 'clusterShiftInterval'].includes(s.key)) return true;
            if (s.group === 'Drive Mode Spacing') return group.id === 'cluster';
            return s.key.indexOf(group.id) === 0;
        });
        // The legacy panel axes are stored but have no visible MAP controls.
        // Include them only when the user explicitly resets Cluster Settings.
        const resetFields = group.id === 'cluster' ? group.fields.concat(
            ctx.spec.settings.filter((s) => s.hidden && (s.key === 'clusterX' || s.key === 'clusterY'))
        ) : group.fields;
        group.resetDefaults = () => {
            for (const s of resetFields) {
                if (ctx.settings.get(s.key) !== s.default) ctx.settings.set(s.key, s.default, 'user');
            }
        };
        ctx.ui.onClick(group.reset, group.resetDefaults);
    }

    function openSettings(group) {
        const settings = Object.create(ctx.settings);
        settings.schema = group.fields.map((s) => s.sheetSteps ?
            Object.assign({}, s, { hidden: false }) : s);
        const sheet = listSheet(settings, group.title, {
            extra: () => {
                const actions = [{ label: 'Reset to Default', open: group.resetDefaults }];
                if (group.id === 'cluster') {
                    return positionActions.map((a) => ({ label: 'Reset ' + a.group, open: a.open })).concat(actions);
                }
                return actions;
            },
        });
        const move = sheet.move;
        sheet.move = function (delta) {
            const fine = this.open && (this.open.group === 'Gear X Offset' ||
                /^(?:clusterCamera|hud(?:Camera|DriveLogic|Gear)?)[XY]$/.test(this.open.key));
            return move.call(this, fine ? Math.sign(delta) : delta);
        };
        if (group.id === 'cluster') {
            // Start at the visible pixel even when the stored zero follows Shift Light.
            const choose = sheet.choose;
            const axis = () => sheet.open && (sheet.open.key === 'clusterCameraX' || sheet.open.key === 'clusterCameraY');
            sheet.choose = function () {
                const result = choose.call(this);
                if (axis()) {
                    const axis = drive.cameraAxis(this.open.key);
                    this.open.steps = [0];
                    for (let i = axis.min; i <= axis.max; i++) this.open.steps.push(i);
                    this.sub = axis.current - axis.min + 1;
                }
                return result;
            };
        }
        if (ctx.sheet && ctx.sheet(sheet)) return;
        // Kit has a single native settings container. Reuse its wired rows.
        positionActions.forEach((a) => ctx.ui.visible(a.id, group.id === 'cluster'));
        for (const item of panels) {
            ctx.ui.visible(item.reset, item === group);
        }
        // RPM and mode controls belong to both groups. Set each wired row once.
        ctx.spec.settings.filter((s) => !s.hidden && (s.group === 'Shift Light' || s.group === 'Speed Camera')).forEach((s) => {
            ctx.ui.visible('SET_' + s.key.toUpperCase(), group.fields.includes(s));
        });
        for (const item of panels) {
            item.fields.filter((s) => !s.hidden && s.group !== 'Shift Light' && s.group !== 'Speed Camera').forEach((s) =>
                ctx.ui.visible('SET_' + s.key.toUpperCase(), item === group));
        }
        rows.forEach((s) => ctx.ui.visible('SET_' + s.key.toUpperCase(), false));
        ctx.spec.settings.filter((s) => s.hidden).forEach((s) => ctx.ui.visible('SET_' + s.key.toUpperCase(), false));
        return ctx.ui.open('POSITION');
    }
    let mode = null;
    let dirty = true;
    function draw() {
        if (!dirty) return;
        dirty = false;
        const cv = ctx.canvas(1600, 520).clear(bg);
        cv.line(65, 200, 802, 200, 2, '#273443');
        cv.line(850, 200, 1550, 200, 2, '#273443');
        rows.forEach((item, i) => {
            const y = 119 + i * 162;
            const on = ctx.settings.get(item.key);
            symbol(cv, item.key, 119, y, on ? ice : '#94a8bb');
            drawLabel(cv, item.label, 203, y);
            cv.roundRect(713, y - 26, 52, 52, 9, on ? ice : '#94a8bb');
            if (on) cv.polyline([[724, y], [735, y + 11], [754, y - 11]], 6, bg);
            else cv.roundRect(717, y - 22, 44, 44, 6, bg);
            target(cv, 55, y - 73, 750, 146, () => ctx.settings.cycle(item.key, 'user'), item.key, 10);
            const group = panels.find((p) => p.id === item.key);
            cv.text(group.title, 882, y - 1, 41, white, { literal: true });
            const detail = item.key === 'cluster' && ctx.settings.get('clusterDetail') === true;
            const compact = ctx.settings.get('clusterIcon') === true;
            const variant = detail ? 'MAP   /   Detail' : compact ? 'MAP   /   Engine' : 'MAP   /   Off';
            const values = item.key === 'cluster' ? variant : group.fields.filter((s) => s.type === 'number' && s.group !== 'Shift Light' && s.group !== 'Speed Camera').map((s) => {
                const axis = s.key.slice(-1);
                return axis + '  ' + ctx.settings.get(s.key);
            }).join('      ');
            cv.text(values, 883, y + 48, 29, ice, { literal: true });
            cv.polyline([[1488, y - 16], [1503, y], [1488, y + 16]], 4, ice);
            target(cv, 851, y - 73, 700, 146, () => openSettings(group), item.key + 'Settings', 10);
        });
        cv.line(66, 370, 1550, 370, 2, '#273443');
        const armed = drive.exhaust.requested;
        cv.text('Exhaust Flap', 77, 448, 36, white, { literal: true });
        cv.roundRect(377, 417, 130, 61, 12, armed ? ice : '#273443');
        cv.text(armed ? 'ON' : 'OFF', 442, 448, 34, armed ? bg : white, { align: 'center', literal: true });
        if (drive.exhaust.message !== 'OFF') {
            cv.text(drive.exhaust.message, 538, 448, 22, ice, { literal: true });
        }
        target(cv, 55, 383, 742, 124, () => drive.toggleExhaust(), 'exhaustFlap', 10);
        cv.roundRect(1290, 398, 260, 96, 18, '#173448');
        cv.text('CHECK', 1420, 447, 36, ice, { align: 'center', literal: true });
        target(cv, 1270, 380, 300, 132, () => ctx.ui.open('CHECK'), 'check', 10);
        cv.text(mode || '-', 1035, 449, 35, mode ? ice : '#52687e',
            { align: 'center', font: 'bold', literal: true });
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
    drive.exhaust.changeUI = refresh;
    drive.observe((state) => {
        const next = state && state.value;
        if (next !== mode) { mode = next; refresh(); }
    });
};
