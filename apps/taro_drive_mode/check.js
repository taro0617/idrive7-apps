'use strict';

const { services } = require('./services');
const { program, logic, dummy, quality, mode, raw, staleMs } = require('./gearbox');
const bg = '#0a1019', ice = '#60d6ff', white = '#f3f5fc', muted = '#a2b9cb', gold = '#ffbd64';
const tabs = ['Summary', 'Signals', 'Exhaust', 'AppLogs', 'USB'];
const signals = ['Gearbox', 'Powertrain', 'MDrive', 'History', 'TRACE'];

function clock(ms) {
    if (ms === null) return '-';
    const d = new Date(ms);
    const pad = (n) => ('0' + n).slice(-2);
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join(':') + '.' + ('00' + d.getMilliseconds()).slice(-3);
}

function age(f, now) {
    return f.at === null ? 'No sample' : clock(f.at) + '  /  ' + Math.max(0, (now - f.at) / 1000).toFixed(1) + ' s';
}

function fresh(f, now) {
    return f.live && (f.held || now - f.at <= staleMs);
}

function status(f, now, field) {
    if (!f.live && f.at !== null) return 'Disconnected';
    if (f.at === null) return 'No sample';
    if (!f.held && now - f.at > staleMs) return 'Stale';
    return field ? quality(f.data[field]) : 'Received';
}

// An enum name can be verified by the installed schema. Never turn an ordinal
// into a DL step. A notification by itself proves transport, not semantics.
function dlStatus(md, now) {
    const v = md.data[logic], q = status(md, now, logic);
    if (q !== 'Received') return q;
    const step = require('./vehicle').step(v);
    if (step) return 'DL ' + step + ' (G02)';
    const names = md.enums && Object.keys(md.enums);
    const match = names && names.find((k) => k === v || md.enums[k] === v);
    if (!match) return 'Unknown';
    if (quality(match) !== 'Received') return quality(match);
    return 'Valid (enum only)';
}

function lines(view, tab, now, sources) {
    const pt = view.PT.fields[0], md = view.MD.fields[0], ctrl = view.MD.fields[1];
    const power = pt.data, drive = md.data;
    const result = [];
    const row = (key, value) => result.push([key, String(value)]);
    if (tab === 0) {
        const picked = sources ? sources.mode : mode(fresh(pt, now) ? power : {}, fresh(md, now) ? drive : {});
        row('Drive Mode  /  FES', view.fes || 'Unknown');
        row('Gearbox Mode', picked + '    VI ' + (sources && sources.position || '--') + '    PT pos ' + raw(power.dummy4) + '     PT ' + raw(power.dummy2) + '     MD ' + raw(drive[program]));
        row('Drivelogic Raw Value', raw(drive[logic]));
        row('Drivelogic Status', dlStatus(md, now) + '     MD ' + view.MD.availability + ' / ' + md.status);
        row('Last Changed', view.history.length ? '#' + view.count + '   ' + clock(view.history[0].time) + '   ' + view.history[0].source : '-');
        row('Last received  /  age', 'PT ' + age(pt, now) + '     MD ' + age(md, now));
        if (sources) sources.rows.forEach((pair) => row(pair[0], pair[1]));
    } else if (tab === 3) {
        if (!view.history.length) row('History', 'No changes');
        view.history.forEach((e) => {
            row('#' + e.seq + '   ' + clock(e.time) + '   ' + e.source,
                'FES ' + (e.fes || '-') + '    PT ' + raw(e.pt) + '    Position ' + raw(e.position) + (e.ptOld ? ' *' : ''));
            row('MD program   /   DL', raw(e.md) + '    /    ' + raw(e.dl) + (e.mdOld ? ' *' : ''));
        });
    } else {
        const def = services[tab - 1];
        if (!def) return [['Page', 'Waiting']];
        const svc = view[def.id];
        row('Availability   /   Subscription', svc.availability + '    ' + def.fields.map((key, i) => {
            const f = svc.fields[i], id = f.event;
            return (i ? 'CTRL' : def.id) + ' ' + f.status + (Number.isInteger(id) ? '  0x' + id.toString(16) : '  ID ?');
        }).join('     '));
        def.fields.forEach((key, i) => {
            const f = svc.fields[i];
            const name = i ? 'CTRL' : def.id;
            row(name + '   Initial sync', f.sync || '-');
            row(name + '   Events / Changes', f.count + ' / ' + f.changes + '        Last changed   ' + clock(f.last));
            row(name + '   Last received / age', age(f, now) + '       ' + status(f, now, tab === 1 ? 'dummy2' : i ? null : logic));
        });
        if (tab === 1) dummy.forEach((k) => row(k, raw(power[k])));
        else {
            row(program, raw(drive[program]));
            row(logic, raw(drive[logic]));
            row(services[1].fields[1], ctrl.data.control || '-');
        }
    }
    return result;
}

function wrap(cv, items) {
    const rows = [];
    items.forEach(([key, value]) => {
        let part = '', label = key;
        for (const c of value) {
            if (cv.textWidth(part + c, 29, { literal: true }) > 995) {
                rows.push([label, part]);
                label = '...';
                part = '';
            }
            part += c;
        }
        rows.push([label, part]);
    });
    return rows;
}

module.exports = function checkPage(ctx, drive) {
    const diag = drive.check;
    const log = drive.debug;
    let section = 'Summary', tab = 0, page = 0, previous = '', due = 0;
    function select(name, index) {
        if (section === 'Exhaust' && tab === 2) drive.testVisible(false);
        if (section === 'AppLogs') log.appLog.hide();
        section = name;
        tab = index || 0;
        page = 0;
        if (name === 'Exhaust' && tab === 2) drive.testVisible(true);
    }
    let overlay = null;
    function backToMain() {
        if (overlay) return overlay.back();
        // Let the parent state repaint instead of queuing another CHECK frame.
        return ctx.ui.close('CHECK');
    }
    function refresh() {
        previous = '';
        due = 0;
        if (!overlay) loop.kick();
    }
    function draw(frame) {
        const present = (cv) => frame ? cv : ctx.ui.image('CHECK_GFX', cv);
        const time = Date.now();
        if (time < due) return;
        due = time + 500;
        const local = log.appLog;
        const status = (log.enabled ? (log.ready ? 'REC' : 'LOG !') : 'OFF') + '   /   ' + log.level;
        const view = diag.view();
        const frozen = section === 'Signals' && tab < 4 && view.time !== undefined;
        const test = section === 'Exhaust' && tab === 2 ? drive.flapTest() : null;
        let items;
        if (section === 'Summary') {
            const gear = view.cluster || {};
            const state = drive.overview();
            items = [
                ['Drive Mode', view.fes || 'Unknown', 'Signals'],
                ['Gear / Program / DL', [gear.position, gear.mode, gear.gear, gear.step].map(v => v || '--').join('   /   '), 'Signals'],
                ['HUD', state.hud, 'Signals', 4],
                ['MAP / Navigation', state.map, 'Signals', 4],
                ['Exhaust', drive.exhaust.message, 'Exhaust'],
                ['App Logs', local.status + '   /   ' + local.files.length + ' files', 'AppLogs'],
            ];
        } else if (section === 'Signals') {
            items = tab === 4 ? drive.traceRows() : lines(view, tab, frozen ? view.time : time, view.cluster);
        } else if (section === 'Exhaust') {
            items = test ? [
            ['Last control result', test.status],
            ['Read conditions', test.ready ? 'READY' : test.reason],
            ['MAP preview', !test.cluster ? 'Enable cluster' : test.reason || test.mode + '    /    ' +
                (test.preview ? 'TEST ' + (test.preview * 100) + '%' : 'Off')],
            ['READ DME #' + test.readTaps, test.readStatus],
            ['Control status', drive.exhaust.confirmed],
            ['Control', 'MAIN switch only. Keep Engine Config off.'],
            ] : drive.flapHistory().slice(0, tab ? undefined : 6);
        } else if (section === 'USB') {
            items = [['USB connection', log.access]];
        } else if (tab) {
            items = local.files.map(file => [file.name, file.size + ' bytes']);
            if (!items.length) items.push(['App Logs', 'No files']);
        }
        const cut = section === 'Signals' && tab === 4 && drive.navigationCut ? drive.navigationCut() : null;
        const signature = JSON.stringify([section, tab, page, frozen, items, test, status, log.access, cut,
            local.status, !!local.dir, !!local.pending, !!local.stream]);
        if (items && signature === previous) return;
        previous = signature;
        const cv = (frame ? frame.reset() : ctx.canvas(1600, 520)).clear(bg);
        function button(key, title, x, y, width, action, active, height = 71) {
            cv.roundRect(x, y, width, height, 12, active ? '#17394c' : '#162332');
            cv.text(title, x + width / 2, y + height / 2, 30, active ? ice : white, { align: 'center', literal: true });
            cv.target(x, y, width, height, () => {
                const debug = drive.debug;
                if (debug && debug.ready) debug.event('panel.click', { key, x, y, w: width, h: height, tab: section });
                try {
                    const result = action();
                    if (debug) debug.event('panel.action', { key, result: 'handled', tab });
                    if (action !== backToMain) refresh();
                    return result;
                } catch (err) {
                    if (debug) debug.event('panel.action', { key, result: 'failed' }, 'error');
                    throw err;
                }
            }, key, 10);
        }
        function header() {
            tabs.forEach((key, i) => button(key, key === 'AppLogs' ? 'App Logs' : key,
                48 + 303 * i, 8, 288, () => select(key), section === key, 64));
            cv.text('App Logs   /   ' + status, 56, 100, 24, log.enabled ? gold : ice, { literal: true });
            cv.text('USB   /   ' + log.access, 1540, 100, 24, muted, { align: 'right', literal: true });
        }
        if (!items) return require('./debug_ui').draw(cv, ctx.settings, log, refresh, backToMain,
            () => select('Summary'), present, header, () => select('AppLogs', 1));
        header();
        button('Back', 'Back', 48, 435, 165, backToMain);
        if (section === 'Summary') {
            items.forEach(([key, value, target, index], i) => {
                const x = 48 + i % 2 * 760, y = 127 + Math.floor(i / 2) * 99;
                cv.roundRect(x, y, 742, 89, 10, '#162332');
                cv.text(key, x + 20, y + 24, 23, muted, { literal: true });
                cv.text(String(value).slice(0, 42), x + 20, y + 61, 28, white, { literal: true });
                cv.target(x, y, 742, 89, () => { select(target, index); refresh(); }, 'Detail' + i, 10);
            });
            if (local.dir && !local.pending && (!local.stream || log.enabled)) {
                button('QuickRecord', log.enabled ? 'Stop recording' : 'Start recording', 1160, 435, 390, () => log.toggle(), log.enabled);
            }
            return present(cv);
        }
        const hasSub = section === 'Signals' || section === 'Exhaust';
        if (hasSub) {
            const keys = section === 'Signals' ? signals : ['FlapStatus', 'FlapLog', 'FlapTest'];
            keys.forEach((key, i) => button(key, section === 'Signals' ? key : ['Status', 'History', 'Test'][i],
                48 + 303 * i, 122, 288, () => select(section, i), tab === i, 58));
        }
        const all = wrap(cv, items);
        const count = hasSub ? 5 : 6;
        const pages = Math.max(1, Math.ceil(all.length / count));
        page = Math.min(Math.max(0, page), pages - 1);
        all.slice(page * count, page * count + count).forEach(([key, value], i) => {
            const y = (hasSub ? 207 : 156) + i * 48;
            cv.text(key, 59, y, 26, muted, { literal: true });
            cv.text(value, 551, y, 29, white, { literal: true });
            cv.line(53, y + 23, 1547, y + 23, 1, '#223344');
        });
        if (test) {
            button('FlapRead', 'READ DME', 226, 435, 260, drive.readFlap);
            button('FlapFull', 'TEST 100%', 508, 435, 260, () => drive.previewIcon(1), test.preview === 1);
            button('FlapHalf', 'TEST 50%', 790, 435, 260, () => drive.previewIcon(0.5), test.preview === 0.5);
            button('FlapHide', 'HIDE', 1072, 435, 190, () => drive.previewIcon(0));
            button('FlapExit', 'Exhaust', 1280, 435, 270, () => select('Exhaust'));
            return present(cv);
        }
        if (section === 'Signals') {
            if (tab === 4 && drive.navigationCut && drive.navigationCut() !== null) {
                const cut = drive.navigationCut();
                button('NavCompare', cut ? 'Restore NAV' : 'Cut NAV RX', 226, 435, 286, () => {
                    page = 0;
                    drive.toggleNavigation();
                }, cut);
            }
            if (tab < 4) {
                button('Clear', 'Clear', 226, 435, 181, () => { page = 0; diag.clear(); });
                button('Freeze', frozen ? 'Resume' : 'Freeze', 420, 435, 205, () => frozen ? diag.resume() : diag.freeze(), frozen);
                cv.text(frozen ? 'Frozen   ' + clock(view.time) : 'Live', 658, 473, 25, frozen ? gold : ice, { literal: true });
            }
        }
        if (section === 'AppLogs') button('AppReturn', 'App Logs', 228, 435, 260, () => select('AppLogs'));
        if (page) button('Prev', '< Prev', 1040, 435, 161, () => page--);
        if (pages > 1) cv.text((page + 1) + ' / ' + pages, 1289, 472, 30, white, { align: 'center', literal: true });
        if (page + 1 < pages) button('Next', 'Next >', 1385, 435, 165, () => page++);
        return present(cv);
    }
    const loop = ctx.loop('CHECK', 2, () => draw());
    ctx.ui.onVisible((screen, visible) => {
        if (screen !== 'CHECK') return;
        visibility(visible);
    });
    function visibility(visible) {
        if (!visible) select('Summary');
        log.page(visible);
        drive.checking(visible);
        if (visible) refresh();
    }
    ctx.onLayout(refresh);
    if (ctx.ui.isVisible('CHECK')) visibility(true);
    if (ctx.app) ctx.app.on('shutdown', loop.stop);

    // Use the same CHECK painter and actions on the Kit settings sheet.
    // Replay the recording between 2 Hz samples, including while frozen.
    return function openDiagnostics() {
        const { Recorder } = require('./kit/record');
        const frame = new Recorder(1600, 520);
        let focus = null, buttons = [], closed = false;
        select('Summary');
        page = 0;
        visibility(true);
        function close() {
            if (!closed) {
                closed = true;
                overlay = null;
                visibility(false);
            }
            return 'close';
        }
        function activate(item) {
            if (closed || !item) return;
            return item.run();
        }
        overlay = {
            draw(r) {
                if (Date.now() >= due) draw(frame);
                r.append(frame);
                buttons = frame.targets;
                const selected = buttons.find((b) => b.key === focus);
                if (selected) r.roundRect(selected.x, selected.y, selected.w, selected.h, 10, '#61dfff33');
                return buttons.map((b) => ({ key: b.key, x: b.x, y: b.y, w: b.w, h: b.h, act: () => activate(b) }));
            },
            move(delta) {
                const start = buttons.findIndex((b) => b.key === focus);
                const item = buttons[Math.max(0, Math.min(buttons.length - 1, start < 0 ? 0 : start + delta))];
                focus = item && item.key;
            },
            press() { return activate(buttons.find((b) => b.key === focus)); },
            back: close,
            onClose: close,
        };
        return overlay;
    };
};

module.exports.lines = lines;
module.exports.wrap = wrap;
module.exports.dlStatus = dlStatus;
