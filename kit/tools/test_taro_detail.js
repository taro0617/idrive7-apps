'use strict';

// Offline only. No someip native binding, clocks in the renderer or vehicle process.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const js = path.join(root, 'dist/taro_drive_mode/source/javascript');
const { Panel } = require(path.join(js, 'panel'));
const { decode, member } = require(path.join(js, 'mode'));
const { displaySample, step, gearInfo, leverGate, confirmedPosition, route, snapshot, setup } = require(path.join(js, 'vehicle'));
const { sources, definitions } = require(path.join(js, 'services'));
const { Detail, blocks } = require(path.join(js, 'detail'));
const { diagnostics, program, logic } = require(path.join(js, 'gearbox'));
const { services } = require(path.join(js, 'services'));
const { attach } = require(path.join(js, 'subscription'));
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
    const table = { e: [
        { t: 'Enum', n: program, e: { [blank]: 0, [manual]: 2 } },
        { t: 'Enum', n: logic, e: { _2: 2 } },
    ] };
    const wire = programState(0, 2);
    const decoded = displaySample(wire, table);
    eq(gearInfo(vi('D', 'G4'), null, decoded).shift, 'D2');
    eq(wire[program], 0);
    eq(displaySample(wire, null), wire);
    const named = displaySample(programState({ name: blank }, { name: '_2' }), null);
    eq(gearInfo(vi(4, 5), null, named).shift, 'D2');
    const partial = gearInfo(vi(4, 5), null, { [logic]: '_3' });
    eq(partial.mode, 'Unknown');
    eq(partial.step, '3');
    eq(partial.gear, '3');
    eq(gearInfo(vi(4, null), null, programState(blank, '_2')).gear, '--');
    const all = definitions();
    eq(all.length, 9);
    const laneOwner = all.find(unit => unit.id === 'LANES');
    const laneMember = require(path.join(js, 'services')).lanes;
    eq(laneOwner.fields[0], laneMember);
    eq(app.signals[laneOwner.iface][laneMember], 'rs');
    eq(app.signals[all.find(item => item.id === 'NAV').iface][laneMember], 'rs');
    assert(!JSON.stringify(app.signals).includes('NavigationStatus'));
    for (const id of ['CP', 'AA']) {
        const source = all.find((s) => s.id === id);
        const binding = app.signals[source.iface];
        eq(source.routeState, 'projectedGuidanceActive');
        eq(binding.projectedGuidanceActive, 'rs');
        eq(Object.keys(binding).filter((f) => !f.startsWith('_')).join(), 'projectedGuidanceActive');
        assert(source.usable(true) && source.usable(false) && !source.usable('false') && !source.usable(1));
    }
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
    // The catalog assigns D=4 to the actual stage, NP=4 to the selection.
    const selected = (v) => ({ statusGearSelectionDrive: v });
    for (const [n, key] of [[1, 'P'], [2, 'R'], [3, 'N'], [4, 'D']]) {
        eq(confirmedPosition(vi(n, null), null), key);
        eq(confirmedPosition(vi(key, null), null), key);
    }
    for (const [v, key] of [[1, 'N'], [2, 'R'], [3, 'P'], ['P', 'P'], ['R', 'R'], ['N', 'N']]) {
        eq(confirmedPosition(null, selected(v)), key);
    }
    for (const x of [null, undefined, 0, 5, 6, 7, '1', '4', 'NP', 'G1', 'SIGNAL_UNBEFUELLT', ['D'], {}]) {
        eq(confirmedPosition(vi(x, 'G1'), null), undefined);
    }
    for (const x of [4, 'NP', 0, 15, 'D']) {
        eq(confirmedPosition(null, selected(x)), undefined);
        eq(gearInfo(null, selected(x), programState(blank, '_1')).mode, 'Unknown');
    }
    for (let i = 1; i <= 8; i++) {
        const forward = gearInfo(null, selected('_' + i), programState(blank, '_1'));
        eq(confirmedPosition(null, selected('_' + i)), undefined);
        eq(gearInfo(null, selected(i + 4), programState(blank, '_1')).mode, 'D');
        const actualOnly = gearInfo({ statusActualGearDrive: 'G' + i }, null, programState(blank, '_1'));
        eq(actualOnly.gear, String(i));
        eq(actualOnly.mode, 'D');
        eq(forward.gear, String(i));
        eq(forward.mode, 'D');
        eq(forward.shift, 'D1');
        eq(forward.step, '1');
    }
    eq(gearInfo({ statusActualGearDrive: 'G2' }, selected('N'), programState(blank, '_1')).gear, '--');
    eq(gearInfo({ statusActualGearDrive: 'G2' }, selected('_3'), programState(blank, '_1')).mode, 'Unknown');
    eq(gearInfo(null, selected('_3'), null).mode, 'Unknown');
    eq(gearInfo(null, selected('_3'), programState('S_MINUS_PROGRAMM', '_2')).mode, 'S');
    eq(gearInfo(null, selected('_3'), programState(invalid, '_1')).step, '');
    eq(gearInfo(vi('D', 'G1'), selected('R'), programState(blank, '_1')).step, '');
    eq(gearInfo(null, null, programState(blank, '_1')).step, '');
    eq(gearInfo(null, selected('_9'), programState(blank, '_1')).step, '');
    eq(confirmedPosition(vi('P', null), selected('R')), undefined);
    eq(confirmedPosition(vi('D', 'G1'), selected('P')), undefined);
    eq(confirmedPosition(vi('D', null), selected('P')), undefined);
    eq(confirmedPosition(vi(4, 3), selected('NP')), undefined);
    eq(gearInfo(vi(null, 'G2'), null, null).gear, '--');
    eq(confirmedPosition(vi('D', 'G1'), selected('_1')), 'D');
    eq(confirmedPosition(vi('N', null), selected('NP')), 'N');
    console.log('PASS explicit PRND only, no guessed position on missing, ambiguous or conflicting samples');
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
    eq(gearInfo(null, { statusGearSelectionDrive: '_4' }, programState(manual, '_2')).mode, 'M');
    eq(gearInfo(vi('D', 'G2'), null, programState('S_MINUS_PROGRAMM', '_2')).shift, 'S');
    eq(gearInfo(vi('D', 'G3'), null, null).gear, '3');
    eq(gearInfo(null, null, null).gear, '--');
    eq(route('INACTIVE'), 'Idle');
    eq(route(0), 'Idle');
    eq(route('ACTIVE'), 'Active');
    eq(route(2), 'Active');
    eq(route('CALCULATING_ROUTE'), 'Unknown');
    eq(route(undefined), 'Unknown');
    eq(route('UNKNOWN'), 'Unknown');
    eq(setup({ controlDisplayEngineMode: 3 }).engine, 'SPORT+');
    eq(setup({ controlDisplayEngineMode: invalid }).engine, '--');
    eq(setup({ controlDisplaySteeringMode: 2 }).steering, '--');
    eq(setup({ controlDisplaySuspensionMode: 1 }).suspension, '--');
    console.log('PASS bindings, actual stages, D1 D2 D3 M3 M2 M1 D, unknown/invalid, native-only guidance');
}

async function recoveryBudget() {
    const clock = new Map(), waits = [], samples = [];
    const real = global.setTimeout, cancel = global.clearTimeout;
    const flush = () => new Promise((done) => setImmediate(done));
    let send, reads = 0, close;
    try {
        global.setTimeout = (fn, ms) => { clock.set(fn, ms); return fn; };
        global.clearTimeout = (fn) => clock.delete(fn);
        const p = {
            getValue() { reads++; return Promise.reject(new Error('mock unavailable')); },
            shutdown() {},
        };
        const signals = {
            loadConfig: () => ({fields:{mode:{getter:{id: 1},event:{id:32769}}}}),
            proxy: async () => p,
            on: async (proxy, field, fn) => { send = fn; return 42; },
            onAvailable: async (proxy, fn) => { p.edge = fn; fn(true); },
        };
        const meta = { model:{ test:{ fields:[{}] } }, availability() {}, data(id, i, v) { samples.push(v); } };
        close = attach(signals, meta, { id:'test', iface:'mock', fields:['mode'], validSample: (v) => v === 'ok' });
        await flush();
        for (let n = 0; n < 9; n++) {
            eq(clock.size, 1);
            const [fn, delay] = clock.entries().next().value;
            clock.delete(fn);
            waits.push(delay);
            await fn();
            await flush();
        }
        eq(reads, 10);
        eq(clock.size, 0);
        assert.deepStrictEqual(waits, [3000,3000,3000,180000,3000,3000,180000,3000,3000]);
        send('ok');
        send(null);
        send(null);
        eq(clock.size, 1);
        send('ok');
        eq(clock.size, 0);
        p.edge(false);
        p.edge(true);
        await flush();
        eq(clock.size, 1);
        close();
        eq(clock.size, 0);
        assert.deepStrictEqual(samples, ['ok', null, null, 'ok']);
        console.log('PASS bounded 3x3 recovery, invalid burst, immediate cancellation, reconnect and shutdown');
    } finally {
        if (close) close();
        global.setTimeout = real;
        global.clearTimeout = cancel;
    }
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
    await sleep(3150);
    eq(current(fes).length, 3);
    current(fes)[2].ok({ [member]: 4 });
    await wait();
    assert(records.some((r) => r[0] === 'FES' && r[2][member] === 4));
    engine.available(false);
    engine.available(true);
    await wait();
    current(fes)[3].ok({});
    await sleep(3100);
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
        const safe = m.iw === 454 && m.ih === 56 ? { x: 0, y: 0, width: 1088, height: 156 } :
            m.z === -1000 ? { x: 0, y: 0, width: 1088, height: 480 } : widget.value === 'compact' && ![56, 84].includes(m.iw) ? { x: 258, y: 360, width: 420, height: 120 } : [56, 84].includes(m.iw) && m.y >= 360 ? { x: 286, y: 360, width: 504, height: 120 } : layout.map.safe;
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
    eq(total, Object.keys(blocks).length + 5 + 6 + 1 + 1); // background and idle flap
    const initialBox = refs.get(widget.detail.layers.get('background').ref);
    assert.deepStrictEqual([initialBox.x, initialBox.y, initialBox.w, initialBox.h, initialBox.opacity], [354, 249, 380, 62, 0.9]);
    assert(Array.from(refs.values()).every((m) => m === initialBox || m.z > initialBox.z));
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
    delete prefs.clusterGearNumberX;
    delete prefs.clusterGearNumberY;
    draw({});
    console.log('PASS Auto/Paddle/Manual, warmed paddle-only transitions = 1 opacity edit, 0 uploads');
    const applyBackground = (values) => {
        Object.assign(prefs, values);
        widget.reposition();
    };
    applyBackground({ clusterBackgroundImage: 'V1' });
    const bg = widget.detail.layers.get('background').ref;
    const bgBox = refs.get(bg);
    const uploads = calls.length;
    applyBackground({ clusterBackgroundEnabled: false });
    eq(bgBox.visible, false);
    for (const [x, y, w, h] of [[-200, -100, 544, 240], [200, 100, 1632, 720], [8, 3, 952, 420]]) {
        const values = { clusterBackgroundX: x, clusterBackgroundY: y, clusterBackgroundWidth: w,
            clusterBackgroundHeight: h, clusterBackgroundOpacity: 75 };
        // Include legacy positions outside the new factory window. They
        // have their own persisted centres on upgrade.
        for (const key of Object.keys(values)) {
            const field = app.settings.find((s) => s.key === key);
            if (field.stepRange) assert.strictEqual(field.stepRange[1] - field.stepRange[0], 100);
            else assert(field.steps.includes(values[key]));
        }
        applyBackground(Object.assign({ clusterBackgroundEnabled: true }, values));
        assert.deepStrictEqual([bgBox.visible, bgBox.x, bgBox.y, bgBox.w, bgBox.h, bgBox.opacity], [true, x, y, w, h, 0.75]);
    }
    applyBackground({ clusterBackgroundOpacity: 0 });
    eq(bgBox.visible, false);
    applyBackground({ ...Object.fromEntries(app.settings.filter((s) => s.group === 'Background').map((s) => [s.key, s.default])), clusterBackgroundImage: 'V1' });
    eq(bgBox.visible, true);
    assert.deepStrictEqual([bgBox.x, bgBox.y, bgBox.w, bgBox.h, bgBox.opacity], [60, 10, 1020, 450, 0.35]);
    eq(calls.length, uploads);
    // Switch while preserving both sets of user edits. One live background
    // texture at a time, no foreground transfers or repeated uploads.
    const layersBeforeSwitch = refs.size;
    const currentBox = () => refs.get(widget.detail.layers.get('background').ref);
    const bounds = () => {
        const m = currentBox();
        return [m.x, m.y, m.w, m.h, m.opacity];
    };
    applyBackground({ clusterBackgroundX: 64, clusterBackgroundY: 11, clusterBackgroundWidth: 952,
        clusterBackgroundHeight: 420, clusterBackgroundOpacity: 75 });
    applyBackground({ clusterBackgroundImage: 'V2' });
    assert(!refs.has(bg));
    eq(refs.size, layersBeforeSwitch);
    assert.deepStrictEqual(bounds(), [354, 249, 380, 62, 0.9]);
    eq(calls.length, uploads + 1);
    eq(calls[uploads][3], 380 * 62 * 4);
    applyBackground({ clusterBackgroundV2X: 357, clusterBackgroundV2Y: 300,
        clusterBackgroundV2Width: 361, clusterBackgroundV2Height: 38, clusterBackgroundV2Opacity: 80 });
    assert.deepStrictEqual(bounds(), [357, 300, 233, 38, 0.8]);
    draw({});
    eq(calls.length, uploads + 1);
    applyBackground({ clusterBackgroundImage: 'V1' });
    assert.deepStrictEqual(bounds(), [64, 11, 952, 420, 0.75]);
    applyBackground({ clusterBackgroundEnabled: false, clusterBackgroundImage: 'V2' });
    eq(currentBox().visible, false);
    eq(calls.length, uploads + 2);
    applyBackground({ clusterBackgroundEnabled: true });
    assert.deepStrictEqual(bounds(), [357, 300, 233, 38, 0.8]);
    eq(refs.size, layersBeforeSwitch);
    applyBackground(Object.fromEntries(app.settings.filter(s => s.group === 'Background').map(s => [s.key, s.default])));
    assert.deepStrictEqual(bounds(), [354, 249, 380, 62, 0.9]);
    eq(calls.length, uploads + 3);
    console.log('PASS MAP backgrounds V1/V2, independent position/size/opacity, one texture and no redundant uploads');
    const before = seq;
    // Drop all detail refs before entering compact mode.
    const image = cr.image;
    cr.image = (m) => {
        if (!refs.size) assert.deepStrictEqual([m.x, m.y], [309, 403]);
        if (m.iw === 84) assert.deepStrictEqual([m.x, m.y, m.opacity], [690, 395, 0.5]);
        else assert(m.y >= 403 && m.y + m.h <= 460);
        refs.set(++seq, m);
        return seq;
    };
    draw({ guidance: 'Active' });
    eq(refs.size, 6);
    const compact = calls.length;
    draw({ guidance: 'Active', gear: '6' });
    eq(calls.length, compact);
    cr.image = image;
    draw({ guidance: 'Unknown', shift: 'M1' });
    eq(widget.value, 'detail');
    draw({});
    eq(refs.size, total);
    const lost = widget.detail.active.values().next().value;
    cr.drop(widget.detail.layers.get(lost).ref);
    widget.detail.layers.delete(lost);
    const cached = calls.length;
    draw({});
    eq(refs.size, total);
    eq(calls.length, cached + 1);
    draw({});
    eq(calls.length, cached + 1);
    widget.drop();
    eq(refs.size, 0);
    widget.draw();
    eq(refs.size, total);
    prefs.clusterAuto = false;
    draw({ guidance: 'Active' });
    eq(refs.size, 0);
    prefs.clusterIcon = false;
    widget.client = cr;
    draw({ guidance: 'Unknown' });
    eq(refs.size, total);
    draw({});
    eq(refs.size, total);
    const { plan } = require(path.join(js, 'gear'));
    // Exercise live position changes using the same frame and renderer refs.
    programView('D', '4');
    const at = (key) => refs.get(widget.detail.layers.get(key).ref);
    const slots = ['auto4', 'D', 'dl1', 'dl2', 'dl3', 'bar'];
    const saved = slots.map((key) => Object.assign({}, at(key)));
    const untrimmed = plan({ mode: 'D', gear: '4', step: '2' }, widget.detail.sprites);
    const factory = [-3, -5, 0, 0, 0, 0];
    slots.forEach((id, i) => eq(saved[i].x, untrimmed.get(id).x + factory[i]));
    const baseline = calls.length;
    const tweak = (key, n, offset) => {
        prefs[key] = n;
        widget.reposition();
        slots.forEach((id, i) => assert.deepStrictEqual(at(id), Object.assign({}, saved[i], { x: untrimmed.get(id).x + offset[i] })));
        eq(calls.length, baseline, 'X trim must reuse uploaded textures');
    };
    tweak('clusterGearNumberOffsetX', -12, [-12, -5, 0, 0, 0, 0]);
    tweak('clusterGearModeOffsetX', 3, [-12, 3, 0, 0, 0, 0]);
    tweak('clusterLogicOffsetX', 11, [-12, 3, 11, 11, 11, 0]);
    const config = { get: (key) => prefs[key] };
    for (const mode of ['P', 'R', 'N', 'M', 'D', 'Paddle']) {
        const sample = { mode, gear: '4', step: '3' };
        const original = plan(sample, widget.detail.sprites);
        const moved = plan(sample, widget.detail.sprites, config);
        for (const [id, tile] of original) {
            const dx = id === 'bar' ? 0 : id === 'auto4' ? -12 : id.startsWith('dl') ? 11 : 3;
            assert.deepStrictEqual(moved.get(id), Object.assign({}, tile, { x: tile.x + dx }));
        }
    }
    tweak('clusterGearNumberOffsetX', 0, [0, 3, 11, 11, 11, 0]);
    tweak('clusterGearModeOffsetX', 0, [0, 0, 11, 11, 11, 0]);
    tweak('clusterLogicOffsetX', 0, [0, 0, 0, 0, 0, 0]);
    tweak('clusterGearNumberOffsetX', -3, [-3, 0, 0, 0, 0, 0]);
    tweak('clusterGearModeOffsetX', -5, factory);
    console.log('PASS independent gear X offsets, fixed bar and Y, no pixel uploads');
    draw({});
    const fixed = plan({ mode: 'D', gear: '8', step: '2' }, widget.detail.sprites);
    for (const [id, x, y, w, h] of [
        ['D',509,157,95,76], ['auto8',448,183,50,42], ['dl3',596,189,48,21],
        ['dl2',596,203,48,16], ['dl1',596,216,48,9], ['bar',309,241,470,9],
    ]) {
        const layer = fixed.get(id);
        assert.deepStrictEqual([layer.x, layer.y, layer.w, layer.h], [x, y, w, h]);
    }
    // Measure the complete number quad, including its transparent padding.
    // The only permitted per-gear motion is inside the automatic slot.
    {
        const height = 42;
        const grid = (mode, gear, step) => plan({ mode, gear: String(gear), step: String(step) }, widget.detail.sprites);
        const firstD = grid('D', 8, 1), anchor = firstD.get('D'), bar = firstD.get('bar');
        // Use the white D's ink edges, excluding transparent atlas margins.
        const d = widget.detail.sprites.D;
        const edge = (x) => anchor.x + Math.round(x * anchor.w / d.iw);
        const right = edge(d.ink.left) - 12;
        const centre = (edge(d.ink.left) + edge(d.ink.right)) / 2;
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
                        assert(Math.abs(digit.x + digit.w / 2 + 2 - centre) <= 0.5);
                        eq(digit.y + digit.h / 2, anchor.y + anchor.h / 2 + 4);
                        eq(group.get('dl1').x - digit.x - digit.w, 4);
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
        eq(widest, 58);
        assert.deepStrictEqual(grid('D', '--', '').get('D'), anchor);
    }
    console.log('PASS fixed automatic slot, D/M 1..8 x DL1..3');
    const shifted = (mode, gear) => plan({ mode, gear, step: '2' }, widget.detail.sprites);
    const origin = shifted('D', '1');
    for (const name of ['D', 'M']) {
        for (const number of ['1', '4', '8', '--']) {
            const set = shifted(name, number);
            for (const id of ['dl1', 'dl2', 'dl3', 'bar']) assert.deepStrictEqual(set.get(id), origin.get(id));
            if (name === 'M' && number !== '--') {
                const d = origin.get('D'), m = set.get(number);
                eq(m.x + m.w / 2, 549);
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
            const layers = plan({ mode, gear: '4', step }, widget.detail.sprites);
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
    // Obsolete saved values must not move fixed artwork or trigger an upload.
    const beforeFixed = edits.length;
    Object.assign(prefs, { clusterLogicWidth: 42, clusterLogic1Y: -4, clusterAutoDigitHeight: 35 });
    widget.reposition();
    assert.deepStrictEqual(stack().map((l) => l.y), originalSteps);
    eq(edits.length, beforeFixed);
    const bar = Array.from(refs.values()).find((l) => l.iw === 510);
    const stage = Array.from(refs.values()).find((l) => l.visible !== false && l.iw === 98);
    const x = stage.x, y = stage.y, bx = bar.x, by = bar.y;
    prefs.clusterGearGroupX = 50;
    prefs.clusterGearGroupY = -50;
    widget.reposition();
    assert.deepStrictEqual([stage.x, stage.y, bar.x, bar.y], [x, y, bx, by]);
    eq(calls.length, afterCycle);
    console.log('PASS legacy gear settings ignored, warmed D1..8/M1..8');
    prefs.clusterAuto = true;
    prefs.clusterIcon = true;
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
        const engine = widget.detail.sprites.mode_engine;
        eq(icon.w, engine.iw);
        eq(icon.h, engine.ih);
        eq(icon.y + Math.round((engine.ink.top + engine.ink.bottom) / 2), 432);
        eq(rect(key).x + widget.detail.sprites['mode_' + mode].ink.left - icon.x - engine.ink.right, 10);
        assert([icon.x, icon.y, rect(key).x, rect(key).y].every(Number.isInteger));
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
                eq(edits.length - begin, compact ? 5 : 0);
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
    widget.client = cr;
    const flap = (state, guidance) => widget.render(true, decode(1), Object.assign({}, view, {
        guidance: guidance || 'Active', flap: state,
    }));
    eq(prefs.clusterExhaustWidth, 84);
    eq(prefs.clusterExhaustY, 395);
    prefs.clusterExhaustX = 690;
    prefs.clusterExhaustY = 395;
    prefs.clusterExhaustWidth = 84;
    const priorUploads = calls.length;
    flap('UNKNOWN');
    assert(widget.detail.active.has('exhaust'));
    eq(rect('exhaust').opacity, 0.5);
    const afterExhaust = calls.length;
    flap('DISABLED');
    assert(!widget.detail.active.has('exhaust') && !widget.detail.active.has('flapTest'));
    flap('UNKNOWN');
    assert(widget.detail.active.has('exhaust'));
    eq(calls.slice(priorUploads).filter(([, x, y, size]) => x === 690 && y === 395 && size === 84 * 72 * 4).length, 1);
    flap('OPEN');
    assert(widget.detail.active.has('exhaust'), JSON.stringify([widget.value, widget.detail.flap, !!widget.detail.sprites.exhaust, Array.from(widget.detail.active).map((k) => [k, rect(k).x, rect(k).w])]));
    const tail = rect('exhaust');
    assert.deepStrictEqual([tail.x, tail.y, tail.w, tail.h, tail.opacity], [690, 395, 84, 72, 1]);
    eq(calls.length, afterExhaust);
    const editCount = edits.length;
    flap('OPEN');
    eq(edits.length, editCount);
    flap('OEM');
    eq(edits.length, editCount + 1);
    eq(tail.opacity, 0.5);
    prefs.clusterExhaustX = 633;
    prefs.clusterExhaustY = 398;
    prefs.clusterExhaustWidth = 63;
    widget.reposition();
    assert.deepStrictEqual([tail.x, tail.y, tail.w, tail.h], [633, 398, 63, 54]);
    eq(calls.length, afterExhaust);
    const moved = edits.length;
    flap('UNKNOWN');
    assert(widget.detail.active.has('exhaust'));
    eq(rect('exhaust'), tail);
    eq(tail.opacity, 0.5);
    eq(edits.length, moved);
    eq(calls.length, afterExhaust);
    for (const state of ['CLOSE', 'CLOSED', 'OPEN ACK', 'OFF', undefined]) {
        flap(state);
        assert(widget.detail.active.has('exhaust'));
        eq(rect('exhaust').opacity, 0.5);
    }
    flap('OPEN', 'Idle');
    assert(widget.detail.active.has('exhaust'));
    const full = rect('exhaust');
    const prior = calls.length;
    flap('OEM', 'Idle');
    eq(full.opacity, 0.5);
    eq(calls.length, prior);
    flap('UNKNOWN', 'Idle');
    assert(widget.detail.active.has('exhaust'));
    eq(rect('exhaust').opacity, 0.5);
    eq(calls.length, prior);
    draw({ flapPreview: 1, flap: 'UNKNOWN' });
    assert(widget.detail.active.has('flapTest') && widget.detail.active.has('exhaust'));
    draw({ flapPreview: 0.5 });
    eq(rect('exhaust').opacity, 0.5);
    draw({ flapPreview: 0, flap: 'UNKNOWN' });
    assert(widget.detail.active.has('exhaust') && !widget.detail.active.has('flapTest'));
    eq(rect('exhaust').opacity, 0.5);
    console.log('PASS UNKNOWN uses OFF opacity, OPEN/OEM one upload, settings only edit geometry, both layouts and test tag');
    console.log('PASS 6 modes x 2 layouts, fixed previews, alpha, offsets, invalid FES');
    // The light is independent of gear and mode sprites, including during flashing.
    widget.drop();
    draw({ mode: 'M' });
    const light = widget.detail;
    const { Hud } = require(path.join(js, 'hud'));
    const hud = new Hud({ info() {}, warn() {} }, widget.settings, widget.lights);
    const hudRefs = new Map();
    let uploadedHud = 0;
    hud.client = {
        ready: true, targets: 'hud:800x480',
        image(box) {
            eq(box.target, 'hud');
            eq(box.opacity, 1);
            assert(box.y + box.h <= 235 && box.y >= 100 && box.x >= 120 && box.x + box.w <= 680);
            hudRefs.set(++seq, box);
            return seq;
        },
        pixels(ref, rect, payload) {
            assert(hudRefs.has(ref));
            eq(payload.length, 402 * 35 * 4);
            uploadedHud++;
            return true;
        },
        set(ref, props) { Object.assign(hudRefs.get(ref), props); },
        drop(ref) { hudRefs.delete(ref); },
        close() {}, removeAllListeners() {},
    };
    const redrawHud = () => hud.setFrame(widget.lights.output('hud'));
    const checkLight = (rpm, expected) => {
        widget.setRpm(rpm);
        eq(light.light, expected === null ? null : 'shift_light_' + expected);
    };
    const uploaded = calls.length;
    checkLight(2499, null);
    const mapAxis = (axis) => app.settings.find((s) => s.key === 'clusterShift' + axis);
    eq(mapAxis('Scale').default, 100);
    eq(mapAxis('Scale').steps.slice(-1)[0], 200);
    assert.deepStrictEqual(mapAxis('Y').stepRange, [30, 130]);
    const pixels = (field) => Array.from({ length: 101 }, (_, i) => field.default - 50 + i);
    for (let i = 0; i < 9; i++) {
        const first = 2500 + Math.ceil(i * 2500 / 9);
        checkLight(first, i);
        const count = edits.length;
        checkLight(2500 + Math.ceil((i + 1) * 2500 / 9) - 1, i);
        eq(edits.length, count);
    }
    const defaults = rect(light.light);
    assert.deepStrictEqual([defaults.x, defaults.y, defaults.w, defaults.h], [317, 52, 454, 56]);
    for (const backend of ['bench', 'id7', 'id8', '']) {
        cr.backend = backend;
        for (const factor of mapAxis('Scale').steps) {
            prefs.clusterShiftScale = factor;
            const actual = backend === 'id7' || backend === 'id8';
            const scale = Math.min(factor / (actual ? 65 : 100), 1088 / 454);
            for (const x of pixels(mapAxis('X')).concat([504, 584])) {
                prefs.clusterShiftX = x;
                for (let cy = 0; cy <= 156; cy++) {
                    prefs.clusterShiftY = cy;
                    widget.adjustLight();
                    const box = rect(light.light);
                    eq(box.w, Math.round(454 * scale));
                    eq(box.h, Math.round(56 * scale));
                    assert(box.x >= 0 && box.x + box.w <= 1088);
                    assert(box.y >= 0 && box.y + box.h <= 156);
                    eq(light.layers.get('logo').visible, box.y >= 116 || box.y + box.h <= 72);
                }
            }
        }
    }
    for (const field of ['X', 'Y', 'Scale']) prefs['clusterShift' + field] = mapAxis(field).default;
    widget.adjustLight();
    checkLight(5000, 'red');
    checkLight(5199, 'red');
    eq(calls.length, uploaded + 10);
    console.log('PASS MAP Shift Light 40–200%, Y 0–156, fixed gear and cached layers');
    checkLight(2500, 0);
    checkLight(4999, 8);
    checkLight(2600, 0);
    const clock = global.setInterval, cancel = global.clearInterval;
    let tick, period;
    try {
        global.setInterval = (fn, ms) => { assert(!tick); tick = fn; period = ms; return fn; };
        global.clearInterval = (fn) => { eq(fn, tick); tick = null; };
        prefs.clusterShiftTest = true;
        checkLight(499, null);
        checkLight(500, 0);
        checkLight(999, 8);
        checkLight(1000, 'red');
        checkLight(1199, 'red');
        checkLight(1200, 'red');
        redrawHud();
        eq(widget.lights.clients.size, 2);
        tick();
        eq(hud.strip.light, 'shift_light_hud_0');
        eq(light.light, 'shift_light_0');
        checkLight(1199, 'red');
        redrawHud();
        eq(tick, null);
        prefs.clusterShiftTest = false;
        checkLight(1200, null);
        console.log('PASS Shift Light Test Mode: 500/1000/1200, synchronized MAP/HUD and restore');
        checkLight(5200, 'red');
        eq(period, 100);
        redrawHud();
        eq(widget.lights.clients.size, 2);
        eq(hud.strip.light, 'shift_light_hud_red');
        tick();
        eq(hud.strip.light, 'shift_light_hud_0');
        checkLight(6000, 0);
        tick();
        eq(light.light, 'shift_light_red');
        eq(hud.strip.light, 'shift_light_hud_red');
        prefs.hudShiftPreview = true;
        redrawHud();
        eq(hud.strip.light, 'shift_light_hud_0');
        tick();
        tick();
        eq(hud.strip.light, 'shift_light_hud_0');
        eq(light.light, 'shift_light_red');
        prefs.hudShiftPreview = false;
        redrawHud();
        eq(hud.strip.light, 'shift_light_hud_red');
        const axis = (name) => app.settings.find((s) => s.key === 'hudShift' + name);
        assert.deepStrictEqual([axis('X').default, axis('Y').default], [370, 7]);
        const xs = pixels(axis('X')), ys = pixels(axis('Y'));
        assert.deepStrictEqual([xs[0], xs[xs.length - 1], ys[0], ys[ys.length - 1]], [320, 420, -43, 57]);
        eq(axis('Scale').default, 100);
        eq(axis('Scale').steps.slice(-1)[0], 100);
        for (const factor of axis('Scale').steps) {
            prefs.hudShiftScale = factor;
            for (const x of xs.concat([81, 480])) for (const y of ys.concat([7, 263])) {
                prefs.hudShiftX = x;
                prefs.hudShiftY = y;
                hud.placeLight();
                const rect = hud.strip.lightLayout;
                eq(rect.w, Math.round(402 * factor / 100));
                eq(rect.h, Math.round(35 * factor / 100));
                assert(rect.x >= 120 && rect.x + rect.w <= 680);
                assert(rect.y >= 100 && rect.y + rect.h <= 380);
                assert(rect.x >= 350 || rect.y + rect.h <= 235);
            }
        }
        hud.present();
        const stripBox = hudRefs.get(hud.strip.layers.get(hud.strip.light).ref);
        assert.deepStrictEqual([stripBox.x, stripBox.y, stripBox.w, stripBox.h], [278, 200, 402, 35]);
        prefs.hudShiftScale = 40;
        hud.placeLight();
        hud.present();
        assert.deepStrictEqual([stripBox.x, stripBox.y, stripBox.w, stripBox.h], [519, 356, 161, 14]);
        for (const field of ['X', 'Y', 'Scale']) prefs['hudShift' + field] = axis(field).default;
        hud.placeLight();
        hud.present();
        assert.deepStrictEqual([stripBox.x, stripBox.y, stripBox.w, stripBox.h], [278, 100, 402, 35]);
        console.log('PASS HUD Shift Light viewport and reserved region, all ' +
            (xs.length + 2) * (ys.length + 2) * axis('Scale').steps.length + ' combinations, reset and zero reuploads');
        eq(uploadedHud, 2);
        checkLight(5199, 'red');
        assert(tick, 'clock still has HUD until it also leaves flashing');
        hud.dispose();
        eq(hudRefs.size, 0);
        eq(tick, null);
        checkLight(5400, 'red');
        draw({ mode: 'Paddle' });
        assert(tick);
        draw({ mode: 'D' });
        eq(light.light, null);
        eq(tick, null);
        assert.strictEqual(prefs.clusterShiftP, true);
        prefs.clusterShiftP = false;
        draw({ mode: 'P', gear: 'P', step: '' });
        eq(tick, null);
        eq(light.light, null);
        prefs.clusterShiftP = true;
        draw({ mode: 'P', gear: 'P', step: '' });
        assert(tick);
        checkLight(2499, null);
        eq(tick, null);
        checkLight(2500, 0);
        checkLight(5000, 'red');
        checkLight(5200, 'red');
        assert(tick);
        for (const mode of ['R', 'N', 'S', 'Unknown']) {
            draw({ mode });
            eq(light.light, null);
        }
        draw({ mode: 'Paddle' });
        assert(tick);
        checkLight(null, null);
        eq(tick, null);
        checkLight(4000, 5);
        prefs.clusterShiftStart = 4000;
        prefs.clusterShiftX = 534;
        prefs.clusterShiftY = 130;
        prefs.clusterShiftScale = 50;
        prefs.clusterShiftInterval = 200;
        widget.adjustLight();
        eq(light.light, 'shift_light_0');
        const frame = rect(light.light);
        eq(frame.w, 227);
        eq(frame.h, 28);
        eq(frame.y, 116);
        eq(frame.x, 534 - 114);
        prefs.clusterShiftEnabled = false;
        draw({});
        eq(light.light, null);
        prefs.clusterShiftEnabled = true;
        draw({});
        eq(light.light, 'shift_light_0');
        eq(calls.slice(uploaded).filter((c) => c[3] === 454 * 56 * 4).length, 10);
        checkLight(5200, 'red');
        eq(period, 200);
        draw({ guidance: 'Active' });
        eq(tick, null);
        eq(light.light, null);
        draw({});
        assert(tick);
        widget.dispose();
        eq(tick, null);
    } finally {
        global.setInterval = clock;
        global.clearInterval = cancel;
    }
    console.log('PASS Shift Light 0-8, red, blink, Auto/M/Paddle, invalid, settings, transitions and teardown');
    eq(refs.size, 0);
    eq(widget.detail.logo, null);
    console.log('PASS DETAIL ' + total + ' layers, ' + first + ' bytes, unchanged x1000=0, DL-only=1 set, warmed gear-only=0 pixels, COMPACT and reconnect');
    if (out) fs.writeFileSync(path.join(out, 'updates.json'), JSON.stringify({ total, first, calls }, null, 2));
}

async function run() {
    decoding();
    render();
    await recoveryBudget();
    await sessions();
}
run().catch((e) => { console.error(e.stack); process.exitCode = 1; });
