'use strict';

const bg = '#0a1019';
const ice = '#60d6ff';
const white = '#f3f5fc';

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
    const diagnostics = require('./check')(ctx, drive);
    function target(cv, x, y, w, h, run, key, radius) {
        cv.target(x, y, w, h, () => {
            const debug = drive.debug;
            if (debug && debug.ready) debug.event('panel.click', { key, x, y, w, h, screen: ctx.ui.isVisible('GENERAL') ? 'GENERAL' : 'MAIN' });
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
    const { order, adjustable, labels } = require('./calibration');
    const rows = ctx.spec.settings.filter((s) => s.key === 'hud' || s.key === 'cluster');
    const panels = [
        { id: 'cluster', title: '[C] Settings', reset: 'RESET_CLUSTER' },
        { id: 'hud', title: '[H] Settings', reset: 'RESET_HUD' },
    ];
    const positionActions = [
        { id: 'RESET_MODE_SPACING', group: 'Drive Mode Spacing' },
    ].filter(action => ctx.spec.screens.some(screen =>
        screen.items && screen.items.some(row => row[1] === action.id)));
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
        group.fields = order(ctx.spec.settings.filter((s) => {
            if (s.group === 'Speed Camera') {
                if (group.id === 'cluster') return s.key.startsWith('clusterCamera') && !s.key.endsWith('Height');
                return s.key.startsWith(group.id);
            }
            if (s.group === 'Gear Display') return group.id === 'hud' && !ctx.settings.item('hudGearEnabled').hidden;
            if (s.group === 'Drive Logic' || s.group === 'HUD Box') return group.id === 'hud';
            if (s.key === 'hudX' || s.key === 'hudY') return group.id === 'hud';
            if (s.hidden || s.key === group.id) return false;
            if (['clusterShiftTest', 'clusterShiftAuto', 'clusterShiftManual', 'clusterShiftP', 'clusterShiftStart',
                'clusterShiftRed', 'clusterShiftFlash', 'clusterShiftInterval'].includes(s.key)) return true;
            if (s.group === 'Drive Mode Spacing') return group.id === 'cluster';
            return s.key.indexOf(group.id) === 0;
        }));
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

    let currentGroup, updating = false;
    ctx.ui.onVisible((screen, shown) => {
        if (screen !== 'POSITION' || !shown || !currentGroup || updating) return;
        updating = true;
        const group = currentGroup;
        labels(ctx.ui, group.fields).then(() => { updating = false; }, () => { updating = false; });
    });
    // Expand pixel ranges only inside the TBT menu. No new RHMI resources or stock UI edits.
    function tbtSheet(fields) {
        const view = Object.create(ctx.settings);
        const ranges = new Map();
        view.schema = fields.filter(s => s.key !== 'hudTbtTurnVisible' && s.key !== 'hudTbtNowVisible').map(s => {
            const item = Object.assign({}, s, { hidden: false });
            if (s.key === 'hudBoxTbtPreview' || s.key === 'hudTbtEnabled') item.group = null;
            else if (s.group === 'TBT - Display') item.group = '[H] Display Options';
            else item.group = '[H] ' + s.group.replace(/^TBT - /, '');
            if (s.tbtRange) {
                const [lo, hi] = s.tbtRange;
                const token = lo + ':' + hi;
                if (!ranges.has(token)) ranges.set(token, Array.from({ length: hi - lo + 1 }, (_, i) => lo + i));
                item.steps = ranges.get(token);
            }
            return item;
        });
        const sheet = listSheet(view, '[H] TBT', {
            extra: () => [{ label: 'Reset TBT Layout', open: () => {
                for (const s of view.schema) {
                    if (s.key !== 'hudTbtEnabled' && view.get(s.key) !== s.default) ctx.settings.set(s.key, s.default, 'user');
                }
            } }]
        });
        const rows = sheet.rows;
        sheet.rows = function () {
            const items = rows.call(this);
            if (!this.open && !this.group && items.length >= 2) {
                items[0].value = drive.liveTbtStatus();
                items[1].value = drive.tbtStatus();
            }
            return items;
        };
        const move = sheet.move;
        sheet.move = function (delta) {
            return move.call(this, this.open && this.open.type === 'number' ? Math.sign(delta) : delta);
        };
        return sheet;
    }
    function groupSheet(group) {
        const settings = Object.create(ctx.settings);
        const sections = require('./menu_sections')(ctx.spec.settings, group.id);
        const master = Object.assign({}, ctx.settings.item(group.id), {
            label: group.id === 'hud' ? '[H] Display Mode' : '[C] Drive Mode Enable'
        });
        settings.schema = [master];
        if (group.id === 'hud') settings.schema.push(Object.assign({}, ctx.settings.item('hudMOnly'), { hidden: false, group: null }));
        for (const section of sections) {
            if (section.title === '[H] Display' || !section.title || section.title === '[H] TBT') continue;
            for (const field of section.fields) {
                settings.schema.push(Object.assign({}, field, { hidden: false, group: section.title,
                    label: field.label.replace(/^(HUD|Cluster|MAP) /, '') }));
            }
        }
        const sheet = listSheet(settings, group.title, {
            first: () => group.id === 'hud' ? [{
                label: '[H] TBT', value: () => ctx.settings.get('hudBoxTbtPreview') ? drive.tbtStatus() : drive.liveTbtStatus(),
                open: () => tbtSheet(sections.find(section => section.title === '[H] TBT').fields)
            }] : [],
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
            const fine = this.open && (adjustable(this.open) || this.open.key === 'clusterBackgroundV2Y' || this.open.group === '[H] Box (P)' || this.open.group === '[C] Gear X Offset' ||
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
                    const row = this.open.steps.indexOf(axis.current);
                    if (row >= 0 && !ctx.settings.get(this.open.key)) this.sub = row;
                }
                return result;
            };
        }
        return sheet;
    }
    function openSettings(group) {
        if (ctx.sheet && ctx.sheet(groupSheet(group))) return;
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
        rows.forEach((s) => ctx.ui.visible('SET_' + s.key.toUpperCase(), s.key === group.id));
        ctx.spec.settings.filter((s) => s.hidden).forEach((s) => ctx.ui.visible('SET_' + s.key.toUpperCase(), false));
        currentGroup = group;
        return ctx.ui.open('POSITION');
    }
    const capture = () => ctx.settings.get('signalCapture') === true;
    const developer = () => ctx.settings.get('developerMode') === true;
    function generalSettings() {
        // Kit owns touch and the controller only on its first canvas. Keep
        // the native HU state on MAIN while the list and its children are up.
        const settings = Object.create(ctx.settings);
        settings.schema = ['exhaustEnabled', 'developerMode', 'signalCapture'].map((key) =>
            Object.assign({}, ctx.settings.item(key), { hidden: false, group: null }));
        const actions = panels.map((group) => ({ label: group.title, open: () => groupSheet(group) }));
        const sheet = listSheet(settings, 'TARO Settings', {
            first: () => actions,
            extra: () => [
                { label: 'Debug UI / Logs', open: diagnostics },
            ],
        });
        sheet.onClose = () => { if (sheet.child && sheet.child.onClose) sheet.child.onClose(); };
        if (ctx.sheet && ctx.sheet(sheet)) return;
        return ctx.ui.open('GENERAL');
    }
    // Software fallback when the renderer cannot own a Kit sheet.
    let settingsDirty = true;
    function refreshSettings() {
        settingsDirty = true;
        settingsLoop.kick();
    }
    function drawSettings() {
        if (!settingsDirty) return;
        settingsDirty = false;
        const cv = ctx.canvas(1600, 520).clear(bg);
        function row(index, label, key, action, value) {
            const top = 8 + index * 84;
            cv.text(label, 80, top + 40, 36, white, { literal: true });
            cv.text(value || '>', 1500, top + 40, 34, ice, { align: 'right', literal: true });
            cv.line(65, top + 80, 1535, top + 80, 2, '#273443');
            target(cv, 55, top, 1490, 80, action, key, 10);
        }
        row(0, '[C] Settings', 'TARO_MAP', () => openSettings(panels.find((g) => g.id === 'cluster')));
        row(1, '[H] Settings', 'TARO_HUD', () => openSettings(panels.find((g) => g.id === 'hud')));
        row(2, 'Exhaust Flap Enabled', 'TARO_FLAP_ENABLE',
            () => ctx.settings.set('exhaustEnabled', !ctx.settings.get('exhaustEnabled'), 'user'),
            ctx.settings.get('exhaustEnabled') ? 'ON' : 'OFF');
        row(3, 'Gearbox Signal Capture', 'TARO_CAPTURE',
            () => ctx.settings.set('signalCapture', !capture(), 'user'), capture() ? 'ON' : 'OFF');
        row(4, 'Developer Mode', 'TARO_DEV',
            () => ctx.settings.set('developerMode', !developer(), 'user'), developer() ? 'ON' : 'OFF');
        row(5, 'Debug UI / Logs', 'TARO_DEBUG', () => ctx.ui.open('CHECK'));
        return ctx.ui.image('GENERAL_GFX', cv);
    }
    const settingsLoop = ctx.loop('GENERAL', 4, drawSettings);
    ctx.ui.onVisible((page, shown) => { if (page === 'GENERAL' && shown) refreshSettings(); });
    ctx.settings.onChange((key) => { if (key === 'developerMode' || key === 'signalCapture' || key === 'exhaustEnabled') refreshSettings(); });
    ctx.onLayout(refreshSettings);
    if (ctx.app) ctx.app.on('shutdown', settingsLoop.stop);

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
            const isHud = item.key === 'hud';
            // Show the saved selection even when M View Only suspends HUD output.
            const on = ctx.settings.get(item.key) === true;
            symbol(cv, item.key, 119, y, on ? ice : '#8e99a2');
            cv.text(item.label, 203, y, 39, white, { literal: true });
            if (isHud) {
                cv.roundRect(565, y - 37, 220, 74, 12, '#263644');
                const label = on ? 'ON' : 'OFF';
                cv.text(label, 675, y, 36, on ? ice : white, { align: 'center', literal: true });
            } else {
                cv.roundRect(713, y - 26, 52, 52, 9, on ? ice : '#94a8bb');
                if (on) cv.polyline([[724, y], [735, y + 11], [754, y - 11]], 6, bg);
                else cv.roundRect(717, y - 22, 44, 44, 6, bg);
            }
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
        const flapEnabled = ctx.settings.get('exhaustEnabled') === true;
        const armed = flapEnabled && drive.exhaust.requested;
        cv.text('Exhaust Flap', 77, 448, 36, flapEnabled ? white : '#8e99a2', { literal: true });
        cv.roundRect(377, 417, 130, 61, 12, armed ? ice : '#273443');
        const observed = drive.exhaust.lastDrive;
        const automatic = !armed && (drive.exhaust.message === 'OFF' || drive.exhaust.sampling);
        const status = !flapEnabled ? 'DISABLED' : drive.exhaust.sampling ? 'READING' : automatic ?
            (observed === true ? 'LAST: OPEN DRIVE' : observed === false ? 'LAST: CLOSE DRIVE' : 'UNKNOWN') :
            drive.exhaust.message;
        cv.text(armed ? 'ON' : flapEnabled ? 'AUTO' : 'OFF', 442, 448, 34, armed ? bg : white, { align: 'center', literal: true });
        cv.text(status, 538, 448, 22, ice, { literal: true });
        if (flapEnabled) target(cv, 55, 383, 742, 124, () => drive.toggleExhaust(), 'exhaustFlap', 10);
        cv.roundRect(1290, 398, 260, 96, 18, '#173448');
        cv.text('Settings', 1420, 447, 36, ice, { align: 'center', literal: true });
        target(cv, 1270, 380, 300, 132, generalSettings, 'check', 10);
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
    drive.exhaust.changeUI = () => {
        if (ctx.ui.isVisible('MAIN')) refresh();
    };
    drive.observe((state) => {
        const next = state && state.value;
        if (next !== mode) { mode = next; refresh(); }
    });
};
