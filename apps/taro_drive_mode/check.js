'use strict';

const { services, program, logic, dummy, quality, mode, raw, staleMs } = require('./gearbox');
const bg = '#0a1019', ice = '#60d6ff', white = '#f3f5fc', muted = '#a2b9cb', gold = '#ffbd64';
const tabs = ['Summary', 'Powertrain', 'MDrive', 'History', 'TRACE'];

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
        const def = services[tab - 1], svc = view[def.id];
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
    let usbPage = false;
    let tab = 0, page = 0, previous = '', due = 0;
    function backToMain() {
        // CHECK is the only HU state here. DEBUG and the tabs share its canvas.
        // Let the parent state repaint instead of queuing another CHECK frame.
        return ctx.ui.close('CHECK');
    }
    function refresh() {
        previous = '';
        due = 0;
        loop.kick();
    }
    function draw() {
        const time = Date.now();
        if (time < due) return;
        due = time + 500;
        if (usbPage) return require('./debug_ui').draw(ctx, drive.debug, refresh, backToMain, () => {
            usbPage = false;
            drive.debug.page(false);
        });
        const view = diag.view(), frozen = tab < 5 && view.time !== undefined;
        if (frozen && previous) return;
        const test = tab === 4 ? drive.flapTest() : null;
        const items = tab === 5 ? drive.traceRows() : tab === 6 ? drive.flapHistory() : test ? [
            ['Exhaust Flap', test.status],
            ['Preview', test.ready ? 'P confirmed' : 'Select P for preview'],
            ['MAP preview', !test.cluster ? 'Enable cluster' : test.mode + '    /    ' +
                (test.preview ? 'TEST ' + (test.preview * 100) + '%' : 'Off')],
            ['DME index / type / %', test.readStatus],
            ['Control status', drive.exhaust.confirmed],
            ['Control', 'MAIN switch only. Keep Engine Config off.'],
        ] : lines(view, tab, frozen ? view.time : time, view.cluster);
        const signature = JSON.stringify([tab, page, frozen, items, test]);
        if (signature === previous) return;
        previous = signature;
        const cv = ctx.canvas(1600, 520).clear(bg);
        const all = wrap(cv, items);
        const pages = Math.ceil(all.length / 6);
        page = Math.min(Math.max(0, page), pages - 1);
        function button(key, title, x, y, width, action, active) {
            cv.roundRect(x, y, width, 71, 12, active ? '#17394c' : '#162332');
            cv.text(title, x + width / 2, y + 37, 30, active ? ice : white, { align: 'center', literal: true });
            cv.target(x, y, width, 71, () => {
                const debug = drive.debug;
                if (debug && debug.ready) debug.event('panel.click', { key, x, y, w: width, h: 71, tab });
                try {
                    action();
                    if (debug) debug.event('panel.action', { key, result: 'handled', tab });
                } catch (err) {
                    if (debug) debug.event('panel.action', { key, result: 'failed' }, 'error');
                    throw err;
                }
                if (action !== backToMain) refresh();
            }, key, 10);
        }
        tabs.forEach((name, n) => button(name, name, 48 + 303 * n, 9, 288,
            () => { if (tab === 4) drive.testVisible(false); page = 0; tab = n === 4 ? 5 : n; }, n === 4 ? tab >= 5 : tab === n));
        all.slice(page * 6, page * 6 + 6).forEach(([key, value], i) => {
            const y = 119 + i * 53;
            cv.text(key, 59, y, 27, muted, { literal: true });
            cv.text(value, 551, y, 29, white, { literal: true });
            cv.line(53, y + 26, 1547, y + 26, 1, '#223344');
        });
        button('Back', 'Back', 48, 435, 165, backToMain);
        if (test) {
            button('FlapRead', 'READ DME', 226, 435, 260, drive.readFlap);
            button('FlapFull', 'TEST 100%', 508, 435, 260, () => drive.previewIcon(1), test.preview === 1);
            button('FlapHalf', 'TEST 50%', 790, 435, 260, () => drive.previewIcon(0.5), test.preview === 0.5);
            button('FlapHide', 'HIDE', 1072, 435, 190, () => drive.previewIcon(0));
            button('FlapExit', 'SUMMARY', 1280, 435, 270, () => { drive.testVisible(false); tab = 0; });
            return ctx.ui.image('CHECK_GFX', cv);
        }
        if (tab >= 5) {
            button('FlapLog', tab === 5 ? 'FLAP LOG' : 'TRACE', 799, 435, 226, () => { tab = tab === 5 ? 6 : 5; page = 0; });
        } else if (!frozen) button('FlapTest', 'FLAP TEST', 799, 435, 226, () => { drive.testVisible(true); tab = 4; page = 0; });
        if (tab < 5) button('Clear', 'CLEAR', 226, 435, 181, () => { page = 0; diag.clear(); });
        if (tab < 5) button('Freeze', frozen ? 'RESUME' : 'FREEZE', 420, 435, 205, () => frozen ? diag.resume() : diag.freeze(), frozen);
        if (drive.debug) button('UsbDebug', drive.debug.enabled ? (drive.debug.ready ? 'REC' : 'USB !') : 'DEBUG', 633, 435, 151, () => {
            usbPage = true;
            drive.debug.page(true);
        });
        const note = frozen ? 'FROZEN   ' + clock(view.time) : tab === 3 ? '*  Missing / stale' : 'LIVE';
        if (tab < 5 && drive.debug) {
            cv.text(note, 910, 473, 19, frozen ? gold : ice, { align: 'center', literal: true });
        } else if (tab < 5) cv.text(note, 658, 473, 28, frozen ? gold : ice, { literal: true });
        if (page) button('Prev', '< Prev', 1040, 435, 161, () => page--);
        cv.text((page + 1) + ' / ' + pages, 1289, 472, 30, white, { align: 'center', literal: true });
        if (page + 1 < pages) button('Next', 'Next >', 1385, 435, 165, () => page++);
        return ctx.ui.image('CHECK_GFX', cv);
    }
    const loop = ctx.loop('CHECK', 2, draw);
    ctx.ui.onVisible((screen, visible) => {
        if (screen !== 'CHECK') return;
        if (!visible && usbPage) { usbPage = false; drive.debug.page(false); }
        if (!visible) tab = page = 0;
        drive.checking(visible);
        if (visible) refresh();
    });
    ctx.onLayout(refresh);
    if (ctx.ui.isVisible('CHECK')) drive.checking(true);
    if (ctx.app) ctx.app.on('shutdown', loop.stop);
};

module.exports.lines = lines;
module.exports.wrap = wrap;
module.exports.dlStatus = dlStatus;
