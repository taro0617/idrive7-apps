'use strict';

// Offline only. No someip native binding, clocks in the renderer or vehicle process.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const js = path.join(root, 'dist/taro_drive_mode/source/javascript');
const { Panel } = require(path.join(js, 'panel'));
const { decode, member } = require(path.join(js, 'mode'));
const { step, gearInfo, route, snapshot, setup, sources, definitions } = require(path.join(js, 'vehicle'));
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
        const safe = layout.map.safe;
        assert(m.x >= safe.x && m.y >= safe.y && m.x + m.w <= safe.x + safe.width && m.y + m.h <= safe.y + safe.height);
        assert(refs.size < 28);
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
    const prefs = { clusterDetail: true, clusterIcon: true, clusterAuto: true };
    const widget = new Panel({ info() {}, warn() {} }, { get: (k) => prefs[k] });
    widget.client = cr;
    const fes = decode(1);
    const view = { mode: 'M', step: '3', gear: '4', shift: 'M3', engineLabel: 'ENGINE', engine: 'SPORT+', steering: '--', suspension: '--', guidance: 'Idle' };
    const draw = (changes) => widget.render(true, fes, Object.assign({}, view, changes));
    draw({});
    const total = calls.length, first = bytes;
    eq(total, Object.keys(blocks).length + 5);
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
    const before = seq;
    // On idle -> active the old content is gone before the icon is sent.
    const image = cr.image;
    cr.image = (m) => {
        assert.strictEqual(refs.size, 0);
        assert.deepStrictEqual([m.x, m.y, m.w, m.h], [309, 411, 51, 49]);
        refs.set(++seq, m);
        return seq;
    };
    draw({ guidance: 'Active' });
    eq(refs.size, 1);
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
    const warm = calls.length;
    const cases = [];
    for (const mode of ['D', 'M']) {
        for (let n = 1; n <= 8; n++) cases.push({ mode, gear: String(n) });
    }
    for (const mode of ['P', 'N', 'R']) cases.push({ mode, step: '' });
    cases.forEach(draw);
    const warmed = calls.length;
    eq(warmed, 28 + warm - total);
    cases.forEach(draw);
    eq(calls.length, warmed);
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
    assert.deepStrictEqual([stage.x, stage.y, bar.x, bar.y], [x + 50, y, bx, by - 50]);
    eq(calls.length, warmed);
    console.log('PASS cached cycle: 28 refs, no further uploads across D1..8/M1..8/PRN; offset-only=0 pixels');
    widget.dispose();
    eq(refs.size, 0);
    eq(widget.detail.textures.size, 0);
    console.log('PASS DETAIL ' + total + ' layers, ' + first + ' bytes, unchanged x1000=0, DL-only=1 set, warmed gear-only=0 pixels, COMPACT and reconnect');
    if (out) fs.writeFileSync(path.join(out, 'updates.json'), JSON.stringify({ total, first, calls }, null, 2));
}

async function run() {
    decoding();
    render();
    await sessions();
}
run().catch((e) => { console.error(e.stack); process.exitCode = 1; });
