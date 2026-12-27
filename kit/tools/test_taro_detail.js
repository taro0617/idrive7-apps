'use strict';

// Offline only. No someip native binding, clocks in the renderer or vehicle process.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const js = path.join(root, 'dist/taro_drive_mode/source/javascript');
const { Panel } = require(path.join(js, 'panel'));
const { decode, member } = require(path.join(js, 'mode'));
const { step, gearInfo, leverGate, route, snapshot, setup, sources, definitions } = require(path.join(js, 'vehicle'));
const { Detail, blocks } = require(path.join(js, 'detail'));
const { diagnostics, attach, program, logic, services } = require(path.join(js, 'gearbox'));
const { layout } = require(path.join(js, 'layout'));
const { dlStatus } = require(path.join(js, 'check'));
const app = require(path.join(root, 'apps/taro_drive_mode/app.json'));
const eq = assert.strictEqual;
const wait = () => new Promise((resolve) => setImmediate(resolve));
const sleep = (n) => new Promise((resolve) => setTimeout(resolve, n));
const blank = 'DUNKELSCHALTUNG', invalid = 'SIGNAL_UNGUELTIG', manual = 'M_MINUS_PROGRAMM';
const programState = (p, d) => ({ [program]: p, [logic]: d });
const vi = (stage, number) => ({ statusActualStageDrive: stage, statusActualGearDrive: number });
const out = process.env.DRIVE_MODE_FRAMES;

function decoding() {
    const all = definitions();
    eq(all.length, 7);
    for (const svc of all) {
        const binding = app.signals[svc.iface];
        assert(binding, svc.iface);
        eq(binding._instances || '1', svc.instance || '1');
        svc.fields.forEach((f) => assert(['s', 'rs'].includes(binding[f]), f));
    }
    for (const key of ['P', 'N', 'R']) {
        const view = gearInfo(vi(key, 'G3'), null, programState(manual, '_3'));
        eq(view.gear, key);
        eq(view.shift, '');
    }
    for (const raw of [null, 0, 1, 2, 3, '1', '_0', '_4', '_10', blank, invalid, undefined]) {
        eq(step(raw), '');
    }
    for (const selected of ['P', 'R', 'N', 'NP']) {
        eq(gearInfo(vi('D', 'G4'), { statusGearSelectionDrive: selected }, programState(manual, '_3')).shift, '');
    }
    const mockGate = { e: [{ n: 'testLever', t: 'Enum', e: { D: 40, MS: 41 } }] };
    eq(leverGate({ testLever: 40 }, mockGate), 'D');
    eq(leverGate({ testLever: 'MS' }, mockGate), 'MS');
    eq(leverGate({ testLever: 4 }, mockGate), null);
    eq(leverGate({ testLever: 'S' }, mockGate), null);
    eq(leverGate({ statusActualStageDrive: 'D' }, mockGate), null);
    eq(leverGate({ testLever: 'D' }, null), undefined);
    eq(leverGate({ statusActualStageDrive: 'D' }, { e: [{ n: 'statusActualStageDrive', t: 'Enum',
        e: { D: 4, S: 5 } }] }), undefined);
    const otherGate = { e: [{ n: 'testLever', t: 'Enum', e: { D: 10, S: 11 } }] };
    eq(leverGate({ testLever: 11 }, otherGate), 'MS');
    eq(leverGate({ testLever: 'D' }, { e: [{ n: 'paddleLever', t: 'Enum', e: { D: 1, MS: 2 } }] }), undefined);
    const manualFrame = programState(manual, '_2');
    const stateFor = (selector, msg) => gearInfo(vi('D', 'G4'), null, msg, selector);
    eq(stateFor('D', manualFrame).mode, 'Paddle');
    eq(stateFor('MS', manualFrame).mode, 'M');
    eq(stateFor(undefined, manualFrame).mode, 'M'); // legacy M display, no selector attribution
    eq(stateFor('D', manualFrame).step, stateFor('MS', manualFrame).step);
    eq(stateFor('D', programState(manual, invalid)).mode, 'Paddle');
    eq(stateFor('D', programState(manual, invalid)).step, '');
    eq(stateFor('MS', programState('S_MINUS_PROGRAMM', '_2')).mode, 'S');
    eq(stateFor('D', programState('S_MINUS_PROGRAMM', '_2')).mode, 'S');
    eq(stateFor('D', programState(blank, '_2')).mode, 'D');
    eq(stateFor('D', programState(invalid, '_2')).mode, 'Unknown');
    eq(stateFor(null, manualFrame).mode, 'Unknown');
    eq(gearInfo(null, null, manualFrame, 'D').mode, 'Unknown');
    for (const key of ['P', 'R', 'N']) eq(gearInfo(vi(key, 'G3'), null, manualFrame, 'D').mode, key);
    const on = [];
    for (const [pos, p, dl] of [['D', blank, '_1'], ['D', blank, '_2'], ['D', blank, '_3'],
        ['D', manual, '_3'], ['D', manual, '_2'], ['D', manual, '_1'], ['D', blank, '_1']]) {
        const view = gearInfo(vi(pos, 'G4'), null, programState(p, dl));
        on.push(view.shift);
        eq(view.gear, '4');
    }
    assert.deepStrictEqual(on, ['D1', 'D2', 'D3', 'M3', 'M2', 'M1', 'D1']);
    eq(gearInfo(vi('D', 'G2'), null, programState(manual, invalid)).shift, 'M');
    eq(gearInfo(null, null, programState(blank, '_2')).shift, '');
    eq(gearInfo(vi('D', 'G2'), null, programState(invalid, '_2')).shift, '');
    eq(gearInfo(null, { statusGearSelectionDrive: '_4' }, programState(manual, '_2')).gear, '4');
    eq(gearInfo(vi('D', 'G2'), null, programState('S_MINUS_PROGRAMM', '_2')).shift, 'S');
    eq(gearInfo(vi('D', 'G3'), null, null).gear, '3');
    eq(gearInfo(null, null, null).gear, '--');
    eq(route('INACTIVE', false, false), 'Idle');
    eq(route('INACTIVE', true, false), 'Active');
    eq(route('ACTIVE', false, false), 'Active');
    eq(route(2, false, false), 'Active');
    eq(route('INACTIVE', false, true), 'Active');
    eq(route('INACTIVE', undefined, false), 'Unknown');
    eq(route(undefined, false, false), 'Unknown');
    eq(route('UNKNOWN', false, false), 'Unknown');
    eq(setup({ controlDisplayEngineMode: 3 }).engine, 'SPORT+');
    eq(setup({ controlDisplayEngineMode: invalid }).engine, '--');
    eq(setup({ controlDisplaySteeringMode: 2 }).steering, '--');
    eq(setup({ controlDisplaySuspensionMode: 1 }).suspension, '--');
    console.log('PASS bindings, actual stages, D1 D2 D3 M3 M2 M1 D, unknown/invalid, sources and active projection');
}

async function sessions() {
    // Use a fresh promise per read. Resolve older getters in the wrong epoch deliberately.
    const records = [], peers = new Map(), reads = [];
    const diag = diagnostics(Date.now);
    const md = services[1], fes = sources[0];
    const signals = {
        loadConfig(iface) {
            const svc = definitions().find((s) => s.iface === iface);
            const fields = {};
            for (const k of svc.fields) fields[k] = { event: {}, getter: {} };
            return { fields };
        },
        async proxy(iface) {
            const p = { subscribers: {}, connected: true, isAvailable() { return this.connected; },
                getValue(key) {
                    return new Promise((ok, fail) => reads.push({ iface, key, ok, fail }));
                },
                shutdown() { peers.delete(iface); },
            };
            peers.set(iface, p);
            return p;
        },
        async onAvailable(p, fn) { p.available = fn; if (p === peers.get(fes.iface)) {
                p.connected = false;
                fn(false);
                setTimeout(() => { p.connected = true; }, 20);
            } else fn(true); },
        async on(p, k, fn) { p.subscribers[k] = fn; },
    };
    const record = (d) => d.fields.map(() => ({ status: 'Waiting', live: false }));
    for (const def of definitions()) {
        if (!diag.model[def.id]) diag.model[def.id] = { availability: 'Unknown', fields: record(def) };
    }
    const sink = {
        model: diag.model,
        data(id, i, data) {
            const f = this.model[id].fields[i];
            f.live = true;
            f.sample = data;
            records.push([id, i, data]);
        },
        availability(id, state) {
            if (state !== 'Online') this.model[id].fields.forEach((f) => { f.live = false; });
        },
    };
    const ends = definitions().map((s) => attach(signals, sink, s, s.instance));
    await sleep(430);
    const current = (d) => reads.filter((r) => r.iface === d.iface && r.key === d.fields[0]);
    const engine = peers.get(fes.iface), proxy = peers.get(md.iface);
    eq(current(fes).length, 1);
    eq(current(md).length, 1);
    engine.subscribers[fes.fields[0]]('newer');
    current(fes)[0].ok('old');
    current(md)[0].ok(programState(manual, '_3'));
    await wait();
    assert(!records.some((r) => r[2] === 'old'));
    const held = diag.model.MD.fields[0];
    assert.strictEqual(held.live, true);
    let view = snapshot(diag.model);
    eq(view.guidance, 'Unknown');
    const car = peers.get(sources[1].iface);
    car.subscribers[sources[1].fields[0]](vi('D', 'G4'));
    eq(snapshot(diag.model).shift, 'M3');
    proxy.available(false);
    eq(snapshot(diag.model).shift, '');
    proxy.available(true);
    await wait();
    eq(current(md).length, 2);
    proxy.available(false);
    proxy.available(true);
    await wait();
    current(md)[1].ok(programState(blank, '_3'));
    await wait();
    eq(snapshot(diag.model).shift, '');
    proxy.subscribers[md.fields[0]](programState(manual, '_2'));
    current(md)[2].ok(programState(manual, '_1'));
    await wait();
    eq(snapshot(diag.model).shift, 'M2');
    engine.available(false);
    engine.available(true);
    await wait();
    current(fes)[1].fail(new Error('startup'));
    await sleep(450);
    eq(current(fes).length, 3);
    current(fes)[2].ok({ [member]: 4 });
    await wait();
    assert(records.some((r) => r[0] === 'FES' && r[2][member] === 4));
    engine.available(false);
    engine.available(true);
    await wait();
    current(fes)[3].ok({});
    await sleep(425);
    eq(current(fes).length, 5);
    current(fes)[4].ok({ [member]: 1 });
    await wait();
    assert(records.some((r) => r[0] === 'FES' && r[2][member] === 1));
    ends.forEach((fn) => fn());
    await wait();
    eq(peers.size, 0);
    console.log('PASS initial read, event/getter race, retry, disconnect, reconnect, superseded reply, cancellation');
}

function render() {
    const calls = [], edits = [], refs = new Map();
    let seq = 0, bytes = 0;
    const cr = { ready: true, targets: 'map:1088x480', image(m) {
        eq(m.target, 'map');
        assert(!m.exclusive && !m.contend && m.yield && !m.guide_hold);
        const safe = widget.value === 'compact' ? { x: 258, y: 360, width: 420, height: 120 } : layout.map.safe;
        assert(m.x >= safe.x && m.y >= safe.y && m.x + m.w <= safe.x + safe.width && m.y + m.h <= safe.y + safe.height);
        assert(refs.size < 30);
        refs.set(++seq, m);
        return seq;
    }, pixels(ref, rect, px) {
        const m = refs.get(ref);
        assert(px.length === m.iw * m.ih * 4);
        calls.push([ref, m.x, m.y, px.length]);
        bytes += px.length;
        return true;
    }, set(ref, changes) {
        assert(refs.has(ref));
        edits.push([ref, changes]);
        Object.assign(refs.get(ref), changes);
    }, drop(ref) { refs.delete(ref); }, close() {}, removeAllListeners() {} };
    const prefs = {};
    app.settings.forEach((s) => { prefs[s.key] = s.default; });
    Object.assign(prefs, { clusterDetail: true, clusterIcon: true, clusterAuto: true });
    const widget = new Panel({ info() {}, warn() {} }, { get: (k) => prefs[k] });
    widget.client = cr;
    const fes = decode(1);
    const view = { mode: 'M', step: '3', gear: '4', shift: 'M3', engineLabel: 'ENGINE', engine: 'SPORT+', steering: '--', suspension: '--', guidance: 'Idle' };
    const draw = (changes) => widget.render(true, fes, Object.assign({}, view, changes));
    draw({});
    const total = calls.length, first = bytes;
    eq(total, Object.keys(blocks).length + 5 + 6);
    for (let i = 0; i < 1000; i++) draw({});
    eq(calls.length, total);
    eq(edits.length, 0);
    draw({ step: '2' });
    eq(calls.length, total);
    eq(edits.length, 1);
    assert.deepStrictEqual(edits[0][1], { opacity: 0.5 });
    draw({ gear: '5', step: '2' });
    eq(calls.length, total + 1);
    draw({ step: '2' });
    eq(calls.length, total + 1);
    eq(seq, total + 1);
    // Same gear, DL and non-default offsets. Only opacity may change.
    prefs.clusterGearNumberX = 9;
    prefs.clusterGearNumberY = -11;
    const programView = (mode, gear) => draw({ mode, gear, step: '2' });
    programView('D', '4');
    const number = widget.detail.layers.get('auto4').ref;
    const original = Object.assign({}, refs.get(number));
    eq(original.opacity, 0.5);
    for (const mode of ['Paddle', 'D', 'Paddle']) {
        const start = edits.length, pixels = calls.length, created = seq;
        programView(mode, '4');
        const opacity = mode === 'D' ? 0.5 : 1;
        assert.deepStrictEqual(edits.slice(start), [[number, { opacity }]]);
        assert.deepStrictEqual(refs.get(number), Object.assign({}, original, { opacity }));
        eq(seq, created);
        eq(calls.length, pixels);
    }
    programView('Paddle', '5');
    eq(refs.get(widget.detail.layers.get('auto5').ref).opacity, 1);
    programView('D', '5');
    eq(refs.get(widget.detail.layers.get('auto5').ref).opacity, 0.5);
    programView('M', '5');
    assert(!widget.detail.active.has('D') && !widget.detail.active.has('auto5'));
    eq(refs.get(widget.detail.layers.get('5').ref).opacity, 1);
    programView('D', '5');
    assert(widget.detail.active.has('D') && widget.detail.active.has('auto5'));
    prefs.clusterGearNumberX = app.settings.find((s) => s.key === 'clusterGearNumberX').default;
    prefs.clusterGearNumberY = app.settings.find((s) => s.key === 'clusterGearNumberY').default;
    draw({});
    console.log('PASS Auto/Paddle/Manual, warmed paddle-only transitions = 1 opacity edit, 0 uploads');
    const before = seq;
    // Drop all detail refs before entering compact mode.
    const image = cr.image;
    cr.image = (m) => {
        if (!refs.size) assert.deepStrictEqual([m.x, m.y], [309, 409]);
        assert(m.y >= 405 && m.y + m.h <= 460);
        refs.set(++seq, m);
        return seq;
    };
    draw({ guidance: 'Active' });
    eq(refs.size, 5);
    const compact = calls.length;
    draw({ guidance: 'Active', gear: '6' });
    draw({ guidance: 'Unknown', shift: 'M1' });
    eq(calls.length, compact);
    cr.image = image;
    draw({});
    eq(refs.size, total);
    widget.drop();
    eq(refs.size, 0);
    widget.draw();
    eq(refs.size, total);
    prefs.clusterAuto = false;
    draw({ guidance: 'Active' });
    eq(refs.size, 0);
    prefs.clusterIcon = false;
    draw({ guidance: 'Unknown' });
    eq(refs.size, 0);
    widget.client = cr;
    draw({});
    eq(refs.size, total);
    const { plan } = require(path.join(js, 'gear'));
    for (const mode of ['D', 'M']) {
        for (let gear = 1; gear <= 8; gear++) {
            for (const space of [0, 2, 20]) {
                const prefs = { clusterGearModeX: 0, clusterGearNumberX: 0, clusterDrivelogicX: 0, driveLogicSegmentGap: space, autoGearDigitGap: 5,
                    manualDriveLogicGap: 3, autoDriveLogicGap: 7 };
                const items = plan({ mode, gear: String(gear), step: '2' }, widget.detail.sprites, { get: (k) => prefs[k] });
                const digit = items.get(mode === 'D' ? 'auto' + gear : String(gear));
                const main = mode === 'D' ? items.get('D') : digit;
                eq(digit.opacity, mode === 'D' ? 0.5 : 1);
                eq(items.has('D'), mode === 'D');
                if (mode === 'D') eq(main.x - (digit.x + digit.w), 1);
                const bottom = items.get('dl1');
                eq(bottom.x - main.x - main.w, mode === 'D' ? 11 : 17);
                eq(bottom.y + bottom.h - 1, main.y + main.h + (mode === 'D' ? -5 : -3));
                if (mode === 'D') eq(digit.y + digit.h - 1, main.y + main.h - 5);
                const anchor = plan({ mode: 'D', gear: '8', step: '1' }, widget.detail.sprites, { get: (k) => prefs[k] }).get('D');
                assert(Math.abs(main.x + main.w / 2 + (mode === 'M' ? 2 : 0) - anchor.x - anchor.w / 2) <= 0.5);
                eq(main.y + main.h / 2, anchor.y + anchor.h / 2 + (mode === 'M' ? 4 : 0));
                const top = items.get('dl3'), mid = items.get('dl2');
                eq(mid.y - top.y, Math.max(13, 14 + space - 2));
                eq(bottom.y - mid.y, Math.max(12, 13 + space - 2));
                eq(top.x, mid.x);
                eq(mid.x, bottom.x);
                assert.deepStrictEqual([top.w, top.h, mid.w, mid.h, bottom.w, bottom.h], [48, 21, 48, 16, 48, 9]);
            }
        }
    }
    // Measure the complete number quad, including its transparent padding.
    // The only permitted per-gear motion is inside the automatic slot.
    for (let height = 24; height <= 42; height++) {
        const tuning = { clusterAutoDigitHeight: height, clusterGearModeX: 0, clusterGearNumberX: 0, clusterDrivelogicX: 0 };
        const spec = { get: (k) => tuning[k] };
        const grid = (mode, gear, step) => plan({ mode, gear: String(gear), step: String(step) }, widget.detail.sprites, spec);
        const firstD = grid('D', 8, 1), anchor = firstD.get('D'), bar = firstD.get('bar');
        const right = anchor.x + 4 - 12;
        let widest = 0;
        const reference = {};
        for (const mode of ['D', 'M']) {
            for (let n = 1; n <= 8; n++) {
                for (let dl = 1; dl <= 3; dl++) {
                    const group = grid(mode, n, dl);
                    const digit = group.get((mode === 'D' ? 'auto' : '') + n);
                    assert.deepStrictEqual(group.get('bar'), bar);
                    eq(group.has('D'), mode === 'D');
                    eq(group.size, mode === 'D' ? 6 : 5);
                    if (mode === 'D') {
                        assert.deepStrictEqual(group.get('D'), anchor);
                        eq(digit.h, height);
                        eq(digit.x + digit.w, right);
                        const sprite = widget.detail.sprites['auto' + n];
                        eq(digit.w, Math.round(height * sprite.iw / sprite.ih));
                        widest = Math.max(widest, digit.w);
                    } else {
                        assert(Math.abs(digit.x + digit.w / 2 + 2 - anchor.x - anchor.w / 2) <= 0.5);
                        eq(digit.y + digit.h / 2, anchor.y + anchor.h / 2 + 4);
                        eq(group.get('dl1').x - digit.x - digit.w, 16);
                        assert(!group.has('auto' + n));
                    }
                    const refs = ['dl1', 'dl2', 'dl3'].map((key) => {
                        const box = group.get(key);
                        return [box.x, box.y, box.w, box.h];
                    });
                    if (!reference.stack) reference.stack = refs;
                    assert.deepStrictEqual(refs, reference.stack);
                    if (!reference.bar) reference.bar = group.get('bar');
                    assert.deepStrictEqual(group.get('bar'), reference.bar);
                }
            }
        }
        assert(Math.abs(right - widest + firstD.get('dl1').x + firstD.get('dl1').w - 1 - 1088) <= 1);
        if (height === 42) eq(widest, 58);
        assert.deepStrictEqual(grid('D', '--', '').get('D'), anchor);
    }
    console.log('PASS 19 digit heights x D/M 1..8 x DL1..3, unmoving slot and main anchor');
    // Deliberately different offsets and a legacy saved gap must not
    // displace the main slot on program changes, even without a digit.
    const custom = { clusterGearModeY: 11, clusterGearModeX: -8, clusterGearNumberX: 17,
        clusterGearNumberY: -13, clusterDrivelogicX: 18, clusterDrivelogicY: 7,
        clusterGearGroupX: 3, clusterGearGroupY: 4, manualDriveLogicGap: 20 };
    const shifted = (mode, gear) => plan({ mode, gear, step: '2' }, widget.detail.sprites, { get: (k) => custom[k] });
    const origin = shifted('D', '1');
    for (const mode of ['D', 'M', 'P']) {
        const initial = shifted(mode, '1');
        custom.clusterGearModeY++;
        const moved = shifted(mode, '1');
        custom.clusterGearModeY--;
        const mainKey = mode === 'M' ? '1' : mode;
        initial.forEach((layer, key) => {
            const dy = key === mainKey ? 1 : 0;
            assert.deepStrictEqual(moved.get(key), Object.assign({}, layer, { y: layer.y + dy }));
        });
    }
    for (const name of ['D', 'M']) {
        for (const number of ['1', '4', '8', '--']) {
            const set = shifted(name, number);
            for (const id of ['dl1', 'dl2', 'dl3', 'bar']) assert.deepStrictEqual(set.get(id), origin.get(id));
            if (name === 'M' && number !== '--') {
                const d = origin.get('D'), m = set.get(number);
                eq(Math.round(d.x + d.w / 2) - 2, m.x + m.w / 2);
                eq(d.y + d.h / 2 + 4, m.y + m.h / 2);
            }
        }
    }
    const stack = () => Array.from(refs.values()).filter((l) => l.visible !== false && l.iw === 48)
        .sort((a, b) => a.y - b.y);
    const cases = [];
    for (const mode of ['D', 'M']) {
        for (let n = 1; n <= 8; n++) cases.push({ mode, gear: String(n) });
    }
    for (const mode of ['P', 'N', 'R']) {
        for (const step of ['', '1', '2', '3']) {
            const items = shifted(mode, '4');
            const layers = plan({ mode, gear: '4', step }, widget.detail.sprites, { get: (k) => custom[k] });
            assert.deepStrictEqual(Array.from(layers.keys()), [mode, 'bar']);
            assert.deepStrictEqual(layers.get(mode), items.get(mode));
        }
        cases.push({ mode, step: '3' });
    }
    cases.forEach(draw);
    const warmed = calls.length;
    assert(refs.size <= 30);
    cases.forEach(draw);
    // 31 distinct sprites compete for 30 refs across all selectors.
    assert(calls.length - warmed <= cases.length);
    cases.slice(0, 16).forEach(draw);
    const cycle = calls.length;
    cases.slice(0, 16).forEach(draw);
    eq(calls.length, cycle);
    assert(refs.size <= 30);
    draw({ mode: 'D', gear: '4', step: '2' });
    const afterCycle = calls.length;
    const originalSteps = stack().map((l) => l.y);
    eq(originalSteps[1] - originalSteps[0], 14);
    eq(originalSteps[2] - originalSteps[0], 27);
    for (const [key, value, reset] of [
        ['driveLogicSegmentGap', 6, 2], ['clusterLogicWidth', 42, 48],
        ['clusterLogic3Y', -1, 0], ['clusterLogic2Y', 1, 0], ['clusterLogic1Y', 2, 0],
        ['clusterAutoDigitHeight', 37, 42], ['clusterAutoDigitX', 4, 0], ['clusterAutoDigitY', -1, 0],
    ]) {
        const beforeEdit = edits.length;
        prefs[key] = value;
        widget.reposition();
        assert(edits.length > beforeEdit, key);
        if (key === 'clusterLogicWidth') {
            assert.deepStrictEqual(stack().map((l) => l.w), [42, 42, 42]);
            eq(stack()[1].y - stack()[0].y, 12);
            eq(stack()[2].y - stack()[0].y, 24);
        }
        prefs[key] = reset;
        widget.reposition();
        eq(calls.length, afterCycle);
        assert.deepStrictEqual(stack().map((l) => l.y), originalSteps);
    }
    const bar = Array.from(refs.values()).find((l) => l.iw === 510);
    const stage = Array.from(refs.values()).find((l) => l.visible !== false && l.iw === 98);
    const x = stage.x, y = stage.y, bx = bar.x, by = bar.y;
    prefs.clusterGearGroupX = 50;
    prefs.clusterGearGroupY = -50;
    widget.reposition();
    assert.deepStrictEqual([stage.x, stage.y, bar.x, bar.y], [x + 50, y - 50, bx + 50, by - 50]);
    prefs.clusterGearModeY = 50;
    prefs.clusterBottomBarX = -50;
    widget.reposition();
    assert.deepStrictEqual([stage.x, stage.y, bar.x, bar.y], [x + 50, y - 5, bx, by - 50]);
    eq(calls.length, afterCycle);
    console.log('PASS bounded PRN cache, warmed D1..8/M1..8; offset-only=0 pixels');
    // Exercise all 6 label cells and verify that no signal from MDrive
    // can override the two fixed preview columns.
    prefs.clusterAuto = true;
    prefs.clusterIcon = true;
    prefs.clusterGearGroupX = prefs.clusterGearGroupY = 0;
    prefs.clusterBottomBarX = 0;
    prefs.clusterGearModeY = 5;
    widget.reposition();
    const drawMode = (n, guidance) => widget.render(true, decode(n), Object.assign({}, view, { guidance }));
    const active = () => Array.from(widget.detail.active).filter((id) => id.includes(':mode_'));
    const rect = (key) => refs.get(widget.detail.layers.get(key).ref);
    function verify(part, mode, level, color) {
        const key = part + ':label:mode_' + mode;
        assert(active().includes(key));
        if (part !== 'CompactMode') {
            const icon = rect(part + ':icon:mode_' + part.toLowerCase());
            const mid = { Engine: 427, Suspension: 544, Steering: 667 }[part];
            const src = widget.detail.sprites['mode_' + part.toLowerCase()];
            const image = widget.detail.sprites['mode_' + mode];
            const label = rect(key);
            for (const [box, asset] of [[icon, src], [label, image]]) {
                eq(box.w, asset.iw);
                eq(box.h, asset.ih);
                assert(Number.isInteger(box.x) && Number.isInteger(box.y));
                assert(Math.abs(box.x + (asset.ink.left + asset.ink.right) / 2 - mid) <= 0.5);
            }
            const labelTop = label.y + image.ink.top;
            eq(labelTop, 327);
            const iconBottom = icon.y + src.ink.bottom;
            eq(labelTop - iconBottom, 16);
            return;
        }
        const icon = rect(part + ':icon:mode_engine');
        eq(icon.h, 46);
        eq(rect(key).w, widget.detail.sprites['mode_' + mode].iw);
        eq(rect(key).h, widget.detail.sprites['mode_' + mode].ih);
        eq(rect(key).y + widget.detail.sprites['mode_' + mode].ink.top, 417);
        for (let i = 0; i < 3; i++) {
            const block = part + ':' + i + ':mode_block' + (i < level ? '_' + color : '');
            assert(active().includes(block));
            eq(rect(block).opacity, i < level ? 1 : 0.5);
            eq(rect(block).x + 8, rect(key).x + widget.detail.sprites['mode_' + mode].ink.left + i * 81);
            eq(rect(block).w, 86);
            eq(rect(block).h, 8);
        }
    }
    const modes = [[1, 'sport', 2], [2, 'sportplus', 3], [3, 'sport_individual', 3],
        [4, 'comfort', 1], [7, 'efficient', 1], [9, 'efficient_individual', 2]];
    for (const guidance of ['Idle', 'Active']) {
        const compact = guidance === 'Active';
        for (const [code, mode, level] of modes) {
            drawMode(code, guidance);
            eq(active().length, compact ? 5 : 6);
            verify(compact ? 'CompactMode' : 'Engine', mode + (compact ? '_horizontal' : ''), level, code >= 7 ? 'blue' : 'red');
            if (!compact) {
                verify('Steering', 'comfort', 1, 'red');
                verify('Suspension', 'sport', 2, 'red');
            }
        }
        const start = calls.length;
        const initialEdits = edits.length;
        drawMode(9, guidance);
        eq(edits.length, initialEdits);
        for (const part of compact ? ['CompactMode'] : ['ModeGroup', 'Engine', 'Steering', 'Suspension']) {
            for (const axis of ['X', 'Y']) {
                const key = 'cluster' + part + axis;
                const begin = edits.length;
                prefs[key] = -1;
                widget.reposition();
                eq(edits.length - begin, compact ? 5 : part === 'ModeGroup' ? 6 : 2);
                prefs[key] = 0;
                widget.reposition();
                eq(calls.length, start);
            }
        }
        for (const [key, value, reset, count] of compact ? [
            ['clusterCompactTextX', 3, 2, 1], ['clusterCompactBlockX', 2, 0, 3],
            ['clusterBlockWidth', 65, 86, 4], ['clusterBlockOverlap', 4, 5, 2],
        ] : [['clusterIconTextGap', 5, 16, 3]]) {
            const begin = edits.length;
            prefs[key] = value;
            widget.reposition();
            eq(edits.length - begin, count);
            prefs[key] = reset;
            widget.reposition();
            eq(calls.length, start);
        }
        drawMode(61, guidance);
        eq(active().length, 0);
        if (compact) eq(refs.size, 0);
    }
    console.log('PASS 6 modes x 2 layouts, fixed previews, alpha, offsets, invalid FES');
    widget.dispose();
    eq(refs.size, 0);
    eq(widget.detail.logo, null);
    console.log('PASS DETAIL ' + total + ' layers, ' + first + ' bytes, unchanged x1000=0, DL-only=1 set, warmed gear-only=0 pixels, COMPACT and reconnect');
    if (out) fs.writeFileSync(path.join(out, 'updates.json'), JSON.stringify({ total, first, calls }, null, 2));
}

async function run() {
    decoding();
    render();
    await sessions();
}
run().catch((e) => { console.error(e.stack); process.exitCode = 1; });
