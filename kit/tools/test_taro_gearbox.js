'use strict';

// Software-only event injection. Values tagged MOCK have no vehicle interpretation.
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const EventEmitter = require('events');
const { headUnit } = require('./hu-stub');
const fixture = require('./bench_taro_gearbox');
const base = path.resolve(__dirname, '../..');
const stage = path.join(base, 'dist/taro_drive_mode');
const js = path.join(stage, 'source/javascript');
const { diagnostics, logic, program, raw, mode, quality } = require(path.join(js, 'gearbox'));
const { services } = require(path.join(js, 'services'));
const { attach } = require(path.join(js, 'subscription'));
const { lines, dlStatus } = require(path.join(js, 'check'));
const { field, iface, member } = require(path.join(js, 'mode'));
const assertEqual = assert.strictEqual;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const [pt, md] = services, [secure] = pt.fields, [gear, ctrl] = md.fields;
const blank = 'DUNKELSCHALTUNG', invalid = 'SIGNAL_UNGUELTIG';
const out = process.env.DRIVE_MODE_FRAMES;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taro-check-'));

function power(programme, position) {
    return { dummy1: blank, dummy2: programme, dummy3: 'NICHT_BLINKEN', dummy4: position,
        dummy5: invalid, dummy6: invalid, dummy7: blank, dummy8: invalid };
}
function mdrive(p, dl) { return { [program]: p, [logic]: dl }; }

async function benchNavigation() {
    // Run the actual page adapter for each independent target. Changing
    // an unrelated slider must never generate a cross-target route event.
    const template = '<div id="sliders"></div>function pushSignals() { values: values() } m.schema.forEach((s) => {';
    const { createStore } = require(path.join(js, 'state'));
    const simulated = createStore(require(path.join(js, 'services')).definitions(), false, Date.now);
    const modules = require(path.join(js, 'services')).sources;
    for (const target of ['map', 'hud']) {
        const page = fixture.mapPage(template, target);
        const map = target === 'map';
        assert.strictEqual(page.includes('id="taro-route"'), map);
        assert.strictEqual(page.includes('id="taro-hud-tbt"'), !map);
        const parts = Array.from(page.matchAll(/id="(taro-[^"]+)"/g), (match) => match[1]);
        const project = require('../../apps/taro_drive_mode/menu_sections');
        const spec = require('../../apps/taro_drive_mode/app.json');
        const targetKey = map ? 'cluster' : 'hud';
        const panels = project(spec.settings, targetKey);
        assert.strictEqual(panels[0].fields[0].key, targetKey);
        const settingKeys = [];
        for (const panel of panels) {
            if (panel.title) assert(panel.title.startsWith(map ? '[C] ' : '[H] '));
            for (const entry of panel.fields) settingKeys.push(entry.key);
        }
        assert.strictEqual(new Set(settingKeys).size, settingKeys.length);
        assert.strictEqual(settingKeys.includes('hudTbtEnabled'), !map);
        if (!map) assert.deepStrictEqual(panels[1].fields.slice(0, 2).map(f => f.key),
            ['hudTbtEnabled', 'hudBoxTbtPreview']);
        const fields = {};
        for (const name of parts) fields[name] = { value: '', dataset: {}, style: {} };
        fields.drive = { style: {} };
        fields['taro-grid'] = {};
        fields['taro-fixtures'].closest = () => ({ parentElement: { prepend() {} } });
        const savedLayout = {};
        for (const item of spec.settings) savedLayout[item.key] = item.default;
        const resets = {};
        const { frame, settings: populate } = require('vm').runInNewContext('(' + fixture.driveControls.toString() + ')(project, target)', {
            document: { getElementById: (name) => fields[name] }, project, target, settingVals: savedLayout,
            fetch: async (url, opts) => {
                assert.strictEqual(url, '/setting');
                const change = JSON.parse(opts.body);
                resets[change.key] = change.value;
                return { ok: true };
            }
        });
        const laneDefaults = {
            hudTbtLane1Fill: '#98a2a5', hudTbtLane2Fill: '#98a2a5',
            hudTbtLane1Ink: '#00ffb0', hudTbtLane2Ink: '#00ffb0',
        };
        for (const key of Object.keys(laneDefaults)) savedLayout[key] = '#ffffff';
        populate(spec.settings);
        await fields['taro-reset'].onclick();
        assert.deepStrictEqual(resets, map ? {} : laneDefaults);
        const route = fields[map ? 'taro-route' : 'taro-hud-tbt'];
        const id = 'NAV';
        const service = modules.find((s) => s.id === id);
        const signals = {};
        const bench = fixture({ ctx: { signals } });
        const events = [];
        const emit = (value) => {
            route.value = value;
            const sample = frame({ gear: 3 }).gearbox;
            if (!map) {
                assert(!sample.NAV, 'HUD sample is visual only');
                return;
            }
            assert.strictEqual(sample[id][service.routeState], value || null);
            assert.strictEqual(sample.CP.projectedGuidanceActive, value ? false : null);
            assert.strictEqual(sample.AA.projectedGuidanceActive, value ? false : null);
            bench.inject(sample);
        };
        const connect = async () => {
            const sub = await signals.proxy(service.iface, service.instance || '1');
            await signals.on(sub, service.routeState, (val) => {
                events.push(val);
                simulated.receive(id, 0, val, true);
            });
            return sub;
        };
        emit('INACTIVE');
        if (!map) continue;
        for (const selected of ['CP', 'AA']) {
            route.value = selected;
            const packet = frame({ gear: 3 }).gearbox;
            assert.strictEqual(packet.NAV.guidanceState, 'INACTIVE');
            for (const id of ['CP', 'AA']) {
                assert.strictEqual(packet[id].projectedGuidanceActive, id === selected);
            }
        }
        const session = await connect();
        emit('ACTIVE');
        assert.strictEqual(simulated.model.navigation.routeStatus === 'Active', map);
        session.shutdown();
        const resumed = await connect();
        emit('');
        emit('INACTIVE');
        assert.deepStrictEqual(events, ['INACTIVE', 'ACTIVE', 'ACTIVE', null, 'INACTIVE']);
        resumed.shutdown();
        simulated.disconnect(id);
    }
    console.log('PASS independent MAP guidance and OEM HUD TBT controls / rebind / unknown / cancel');
}

async function test() {
    let time = 10000;
    const diag = diagnostics(() => time);
    const state = diag.model, a = state.PT.fields[0], b = state.MD.fields[0];
    assertEqual(dlStatus(b, time), 'No sample');
    const simulated = Object.assign({}, b, { live: true, at: time, enums: { MOCK_LAB: 401 }, data: { [logic]: 401 } });
    assertEqual(dlStatus(simulated, time), 'Valid (enum only)');
    assertEqual(simulated.data[logic], 401);
    assertEqual(mode(power(blank, 'D'), {}), 'D (position)');
    assertEqual(mode(power(blank, 'P'), {}), 'Unknown');
    assertEqual(mode(power(blank), {}), 'Unknown');
    assertEqual(mode(power(1, 'D'), {}), 'Unknown');
    assertEqual(mode({}, mdrive([2])), 'Unknown');
    assertEqual(mode(power('2', 'D'), {}), 'Unknown');
    assertEqual(mode(power('S_MINUS_PROGRAMM', 'D'), mdrive(1)), 'S');
    assertEqual(mode(power(2, 'D'), mdrive('M_MINUS_PROGRAMM')), 'M');
    assertEqual(mode(power('M_MINUS_PROGRAMM', 'D'), mdrive(1)), 'S'); // MDrive wins over the optional PT fallback
    assertEqual(quality('SIGNAL_UNBEFUELLT'), 'Invalid');
    assert.notStrictEqual(raw(2), raw('2'));
    const nested = diagnostics(() => time);
    nested.data('MD', 1, { flag: false, cRC_Control: 1, sub: { aLIV_Control: 2 } });
    nested.data('MD', 1, { sub: { aLIV_Control: 3 }, cRC_Control: 9, flag: false });
    assertEqual(nested.model.MD.fields[1].count, 2);
    assertEqual(nested.model.count, 1);
    assert(nested.model.MD.fields[1].data.control.includes('": 9'));
    assertEqual(mode(power('M_MINUS_PROGRAMM', 'R'), {}), 'Unknown');
    assertEqual(mode(power('S_MINUS_PROGRAMM', 'P'), {}), 'Unknown');
    diag.fes('COMFORT');
    for (let i = 0; i < 44; i++) {
        diag.data('PT', 0, Object.assign(power(blank, 'D'), { cRC_DataDisplayGearbox: i, aLIV_DataDisplayGearbox: i % 16 }));
        time += 100;
    }
    assert.deepStrictEqual([a.count, a.changes, state.history.length], [44, 1, 2]);
    diag.data('MD', 0, mdrive(blank, invalid));
    assertEqual(dlStatus(b, time), 'Invalid');
    diag.data('MD', 0, mdrive(blank, 'SIGNAL_UNBEFUELLT'));
    assertEqual(dlStatus(b, time), 'Invalid');
    diag.data('MD', 0, mdrive('2', 0));
    assertEqual(dlStatus(b, time), 'Unknown');
    assertEqual(state.history[0].dl, 0);
    assertEqual(state.history[0].position, 'D');
    assertEqual(state.history[0].fes, 'COMFORT');
    diag.freeze();
    const frozen = JSON.stringify(diag.view());
    for (let n = 0; n < 27; n++) {
        time += 100;
        diag.data('MD', 0, mdrive(2, 'MOCK_' + n));
    }
    assertEqual(frozen, JSON.stringify(diag.view()));
    diag.resume();
    assertEqual(state.history.length, 20);
    assertEqual(state.history[19].dl, 'MOCK_7');
    assertEqual(state.history[0].dl, 'MOCK_26');
    assertEqual(state.history[0].seq, state.count);
    time += 2000;
    assertEqual(dlStatus(b, time), 'Unknown'); // MD is held until disconnect
    diag.data('MD', 0, mdrive('M_MINUS_PROGRAMM', '_3'));
    time += 600000;
    assertEqual(dlStatus(b, time), 'DL 3 (G02)');
    assertEqual(state.history[0].mdOld, false);
    diag.data('MD', 0, mdrive(2, 'MOCK_26'));
    diag.clear();
    assert.deepStrictEqual([state.count, state.history.length, a.count, b.changes], [0, 0, 0, 0]);
    diag.data('MD', 0, mdrive(2, 'MOCK_26'));
    assert.deepStrictEqual([state.count, b.count], [0, 1]);
    console.log('PASS 44 counter-only frames, modes, raw types, invalid, stale, ring, freeze and clear');


    const signals = {};
    const problems = fixture({ ctx: { signals } });
    const nav = require(path.join(js, 'services')).sources.find((s) => s.id === 'NAV');
    const routeKey = nav.fields[0];
    const states = [];
    problems.inject({ NAV: { [routeKey]: 'ACTIVE' } });
    const session = await signals.proxy(nav.iface, nav.instance);
    await signals.on(session, routeKey, (v) => states.push(v));
    problems.inject({ NAV: { [routeKey]: 'INACTIVE' } });
    session.shutdown();
    const next = await signals.proxy(nav.iface, nav.instance);
    await signals.on(next, routeKey, (v) => states.push(v));
    next.shutdown();
    assert.deepStrictEqual(states, ['ACTIVE', 'INACTIVE', 'INACTIVE']);
    console.log('PASS BENCH BMW guidance before subscription and after rebind');
    problems.absent.add('PT');
    problems.refused.add(ctrl);
    const ends = services.map((s) => attach(signals, diag, s));
    await pause(25);
    assertEqual(state.PT.availability, 'Unsupported');
    assertEqual(state.MD.fields[1].status, 'Failed');
    assertEqual(b.status, 'Subscribed');
    ends.forEach((end) => end());
    await pause(20);
    assertEqual(problems.peers.size, 0);
    problems.failed.add('MD');
    const end = attach(signals, diag, md);
    await pause(25);
    assertEqual(state.MD.availability, 'Failed');
    end();
    let resolve;
    const late = new Promise((done) => { resolve = done; });
    let shutdowns = 0;
    signals.proxy = () => late;
    const cancel = attach(signals, diag, md);
    cancel();
    resolve({ shutdown() { shutdowns++; } });
    await pause(20);
    assertEqual(shutdowns, 1);
    console.log('PASS missing interface, partial failure, rejected proxy and late shutdown');

    process.env.MGU_RENDERER = 'software';
    let latest;
    let draws = 0;
    const hu = headUnit(stage, { live: true, dataDir: dir, image: async (name, cv) => {
        if (name === 'CHECK_GFX') draws++;
        latest = cv;
    } });
    hu.ctx.app = new EventEmitter();
    const trace = [];
    const info = hu.ctx.log.info;
    hu.ctx.log.info = (line) => {
        if (typeof line === 'string' && line.indexOf('[GearTrace]') === 0) trace.push(line);
        else info.call(hu.ctx.log, line);
    };
    const bench = fixture(hu);
    let watch = 0, release = 0;
    const liveWatch = hu.ctx.signals.watch;
    hu.ctx.signals.watch = async (service, instance, fields) => {
        assertEqual(service, iface);
        watch++;
        const sub = await liveWatch(service, instance, fields);
        sub.shutdown = () => { release++; return Promise.resolve(); };
        return sub;
    };
    const gearbox = require(path.join(js, 'gearbox'));
    let model;
    gearbox.diagnostics = (now) => {
        const diag = diagnostics(now);
        model = diag.model;
        return diag;
    };
    // Use the production recorder and CHECK page with a memory-only stick.
    const { UsbDebug } = require(path.join(js, 'usb_debug'));
    const bind = UsbDebug.prototype.bind;
    let recorder;
    const samples = [];
    UsbDebug.prototype.bind = function (settings, spec) {
        recorder = this;
        this.io = {
            detect: async () => ({ root: '/media/usb0', id: '52', writable: true }),
            verifyAccess: async () => {},
            list: async () => ({ rows: [{ name: recorder.filename, size: recorder.size },
                { name: 'taro_debug_20261220_010203.jsonl', size: 1280721 }], page: 0, pages: 1 }),
            create: async () => 13, close: async () => {},
            write: async (fd, buf) => samples.push(...buf.toString().trim().split('\n').map(JSON.parse)),
        };
        bind.call(this, settings, spec);
    };
    const checkFile = require.resolve(path.join(js, 'check'));
    const checkPage = require(checkFile);
    let drive;
    require.cache[checkFile].exports = Object.assign((ctx, api) => {
        drive = api;
        return checkPage(ctx, api);
    }, checkPage);
    try {
        hu.start();
        for (let i = 0; !drive && i < 50; i++) await pause(20);
        assert(drive, 'CHECK page registered');
    } finally { require.cache[checkFile].exports = checkPage; }
    gearbox.diagnostics = diagnostics;
    async function shot(name) {
        await pause(600);
        assert(latest, name);
        if (out) fs.writeFileSync(path.join(out, 'check-' + name + '.png'), latest.png());
    }
    async function hit(key) {
        const t = hu.display.pageTargets.find((v) => v.key === key);
        assert(t, 'missing ' + key);
        await t.run();
        await pause(130);
    }
    try {
        await shot('entry');
        UsbDebug.prototype.bind = bind;
        // Exercise Kit's real parent/child sheet dispatch. A second HU
        // canvas can paint in software without any of its targets being live.
        const savedSheet = hu.ctx.sheet;
        let panel;
        hu.ctx.sheet = (sheet) => { panel = sheet; return true; };
        await hit('check');
        assert.deepStrictEqual(hu.stack, ['MAIN']);
        assert(!panel.rows().some((item) => item.label.includes('Debug UI')));
        const { Recorder } = require(path.join(js, 'kit/record'));
        const surface = new Recorder(1600, 520);
        const renderPanel = () => panel.draw(surface.reset(), hu.display.theme());
        const select = async (label) => {
            panel.focus = panel.rows().findIndex((item) => item.label === label);
            assert(panel.focus >= 0, label);
            await panel.press();
            renderPanel();
        };
        await select('Developer Mode');
        assert.strictEqual(hu.settings.get('developerMode'), true);
        assert(!hu.settings.get('signalCapture'));
        await select('Debug UI / Logs');
        assert(panel.child && panel.child !== panel);
        assert(!recorder.enabled, 'reading TRACE must not enable USB writes');
        async function tapControl(key) {
            const hitbox = renderPanel().find((item) => item.key === key);
            assert(hitbox, 'Kit sheet touch target ' + key);
            await hitbox.act();
        }
        await tapControl('UsbDebug');
        assert(recorder.visible);
        await tapControl('DebugFiles');
        assert(recorder.files, 'Files opens even with recording off');
        await tapControl('FilesDebug');
        assert(!recorder.files);
        await tapControl('DebugCheck');
        await tapControl('UsbDebug');
        await tapControl('DebugBack');
        assert(!panel.child && !recorder.visible);
        await select('Debug UI / Logs');
        await panel.back();
        assert(!panel.child && !recorder.visible);
        await select('Debug UI / Logs');
        panel.onClose();
        assert(!recorder.visible && !recorder.enabled);
        assert.strictEqual(bench.subscriptions.length, 0);
        await hit('check');
        await select('Developer Mode');
        assert.strictEqual(hu.settings.get('developerMode'), false);
        hu.ctx.sheet = savedSheet;
        console.log('PASS Kit MAIN settings, Developer switch, TRACE, USB, touch Back, controller Back, dismiss');
        await hit('check');
        assert.strictEqual(hu.stack[hu.stack.length - 1], 'GENERAL');
        assert.strictEqual(hu.settings.get('developerMode'), false);
        await shot('settings');
        assert(!hu.display.pageTargets.some((v) => v.key === 'TARO_DEBUG'));
        await hit('TARO_DEV');
        await shot('developer');
        assert.strictEqual(hu.settings.get('developerMode'), true);
        await hit('TARO_DEBUG');
        await pause(160);
        assert.strictEqual(hu.stack[hu.stack.length - 1], 'CHECK');
        assertEqual(watch, 0);
        assert.strictEqual(hu.settings.get('hud'), false);
        assert.strictEqual(hu.settings.get('cluster'), false);
        assert.strictEqual(bench.subscriptions.length, 0, 'CHECK is passive');
        hu.settings.set('signalCapture', true);
        await pause(120);
        const extras = require(path.join(js, 'services')).sources.slice(1).filter((s) => s.id === 'VI' || s.id === 'VIEW');
        const expected = extras.reduce((all, s) => all.concat(s.fields), [secure, gear, ctrl]);
        assert.deepStrictEqual(bench.subscriptions.slice().sort(), expected.sort());
        await shot('waiting');
        assert(!bench.subscriptions.includes('guidanceState'));
        await hit('TRACE');
        await shot('trace');
        await hit('Next');
        await shot('trace-events');
        await hit('FlapLog');
        await shot('flap-log');
        await hit('Summary');
        assert.deepStrictEqual(bench.subscriptions.slice().sort(), expected.sort());
        await hit('UsbDebug');
        await shot('usb-off');
        assert.equal(recorder.access, 'Writable');
        assert(!recorder.ready && !recorder.enabled && !samples.length);
        await hit('DebugLevel');
        await hit('DebugPath');
        await hit('DebugPower');
        await shot('usb-on');
        assert(recorder.ready, recorder.state);
        assert.equal(recorder.access, 'Writable');
        await hit('DebugFiles');
        await shot('usb-files');
        assert.strictEqual(recorder.files.rows.length, 2);
        await hit('FilesDebug');
        const selector = require(path.join(js, 'hud_view')).member;
        bench.inject({ VIEW: { statusHUDSelection: { [selector]: 1 } } });
        hu.feed(iface, field, { [member]: 1 });
        bench.inject({ VIEW: { statusHUDSelection: { [selector]: 3 } } });
        hu.feed(iface, field, { [member]: 3 });
        bench.inject({ MD: { [gear]: mdrive('M_MINUS_PROGRAMM', '_1') } });
        bench.inject({ MD: { [gear]: mdrive('M_MINUS_PROGRAMM', '_2') } });
        await recorder.tick();
        assert(samples.some(r => r.topic === 'drive.mode' && r.data.code === 3 && r.data.from && r.data.from !== r.data.to));
        assert(samples.some(r => r.topic === 'drive.logic' && r.data.from === '_1' && r.data.to === '_2'));
        assert(samples.some(r => r.topic === 'hud.view' && r.data.before === 'Standard' && r.data.view === 'M'));
        assert(samples.some((r) => r.topic === 'signal' && r.data.id === 'MD' && r.data.dl === '_2'));
        assert(samples.some((r) => r.topic === 'service.snapshot'));
        assert(!samples.some((r) => r.topic === 'snapshot.error'));
        assert(!samples.some((r) => /exhaust.request/.test(r.topic)));
        assert.strictEqual(hu.settings.get('debugLevel'), 'RAW');
        assert.strictEqual(hu.settings.get('debugFolder'), 'TARO/debug/gear');
        assert.strictEqual(watch, 1);
        await hit('DebugPower');
        assert(!recorder.ready);
        await hit('DebugFiles');
        await shot('usb-files-off');
        await hit('FilesRefresh');
        assert(!recorder.ready);
        await hit('FilesDebug');
        await hit('DebugCheck');
        await shot('usb-return');
        await hit('FlapTest');
        await shot('flap-no-park');
        assert.strictEqual(drive.flapTest().preview, 0);
        assert.strictEqual(drive.flapTest().readTaps, 0);
        await hit('FlapRead');
        assert.strictEqual(drive.flapTest().readTaps, 1);
        assert.strictEqual(drive.flapTest().preview, 0);
        assert.strictEqual(drive.flapTest().readStatus, 'NO NATIVE LINK', 'read is independent of P');
        bench.inject({ VI: { statusGearboxDrive: { statusActualStageDrive: 'P' } } });
        await shot('flap-park');
        await hit('FlapRead');
        assert.strictEqual(drive.flapTest().readTaps, 2);
        assert.strictEqual(drive.flapTest().readStatus, 'NO NATIVE LINK');
        bench.inject({ VI: { statusGearboxDrive: { statusActualStageDrive: 'N' } } });
        await pause(160);
        assert.strictEqual(drive.flapTest().readStatus, 'NO NATIVE LINK', 'selector change keeps result');
        await hit('FlapRead');
        assert.strictEqual(drive.flapTest().readTaps, 3);
        assert.strictEqual(drive.flapTest().readStatus, 'NO NATIVE LINK', 'D permits a read-only check');
        console.log('PASS READ DME independent of gear');
        await shot('flap-read');
        await hit('FlapExit');
        bench.inject({
            VI: { statusGearboxDrive: { statusActualStageDrive: 'D', statusActualGearDrive: 'G4' } },
            MD: { [gear]: mdrive('M_MINUS_PROGRAMM', '_2') },
            NAV: { guidanceState: 'INACTIVE' },
        });
        const changeGate = (gate, counter) => bench.inject({ VI: { statusGearboxDrive: {
            statusActualStageDrive: 'D', statusActualGearDrive: 'G4', mockLever: gate, alive: counter,
        } } });
        const summary = () => { return model.cluster; };
        changeGate('D', 1);
        await pause(15);
        await pause(20);
        assertEqual(summary().mode, 'Paddle');
        await hit('UsbDebug');
        await hit('DebugPower');
        await pause(250);
        await hit('DebugCheck');
        assert(recorder.ready);
        const latestGate = () => samples
            .filter((e) => e.topic === 'signal' && e.data.id === 'VI' && e.data.raw && e.data.raw.mockLever);
        changeGate('D', 2);
        assertEqual(trace.length, 0);
        changeGate('MS', 3);
        await pause(15);
        await pause(20);
        assertEqual(summary().mode, 'M');
        await recorder.tick();
        const gates = latestGate();
        assert(gates.some((e) => e.data.raw.mockLever === 'D'));
        assert(gates.some((e) => e.data.raw.mockLever === 'MS'));
        assertEqual(trace.length, 0, 'no detailed signal copy in system log');
        await hit('UsbDebug');
        await hit('DebugPower');
        await hit('DebugCheck');
        changeGate('D', 4);
        await pause(15);
        await pause(20);
        assertEqual(summary().mode, 'Paddle');
        bench.inject({ VI: { online: false } });
        await pause(15);
        await pause(20);
        assertEqual(summary().mode, 'Unknown');
        bench.inject({ VI: { online: true } });
        await pause(15);
        await pause(20);
        assertEqual(summary().mode, 'Unknown');
        changeGate('MS', 5);
        await pause(15);
        await pause(20);
        assertEqual(summary().mode, 'M');
        await shot('detail-summary');
        await hit('Next');
        await shot('detail-sync');
        await hit('Next');
        await shot('detail-route');
        await hit('Summary');
        await hit('Clear');
        hu.feed(iface, field, { [member]: 4 });
        bench.inject({ PT: { [secure]: power(blank, 'D') }, MD: { [gear]: mdrive(blank, invalid) } });
        await shot('invalid');
        const sport = power('S_MINUS_PROGRAMM', 'D');
        sport.dummy1 = '_1_P_GANG';
        const first = { PT: { [secure]: sport }, MD: { [gear]: mdrive(1, 'MOCK_A'), [ctrl]: { rawFlag: 0, words: [1, '2'] } } };
        bench.inject(first);
        await shot('summary');
        await hit('Powertrain');
        bench.inject(first);
        await shot('powertrain');
        await hit('Next');
        await shot('dummy');
        await hit('MDrive');
        bench.inject(first);
        await shot('mdrive');
        await hit('Next');
        await shot('control');
        await hit('Summary');
        await hit('Freeze');
        await shot('frozen');
        const before = draws;
        const pixels = latest.png();
        for (let i = 0; i < 12; i++) {
            bench.inject({ MD: { [gear]: mdrive(2, 'MOCK_' + i) } });
            await pause(100);
        }
        assertEqual(before, draws);
        assert(pixels.equals(latest.png()));
        await hit('History');
        await shot('held-history');
        await hit('Freeze');
        await shot('live-history');
        await hit('Summary');
        await shot('stale');
        await hit('MDrive');
        bench.inject({ MD: { online: false } });
        await shot('offline');
        bench.inject({ MD: { online: true, [gear]: mdrive('M_MINUS_PROGRAMM', 7) } });
        await shot('reconnect');
        assertEqual(bench.subscriptions.length, expected.length);
        await hit('Clear');
        await shot('clear');
        await hit('Back');
        assertEqual(hu.stack[hu.stack.length - 1], 'GENERAL');
        await hu.ui.close('GENERAL');
        await pause(180);
        await hit('check');
        assert(hu.display.pageTargets.some((v) => v.key === 'TARO_DEBUG'));
        await hu.ui.close('GENERAL');
        await pause(160);
        assertEqual(hu.stack[hu.stack.length - 1], 'MAIN');
        assert.strictEqual(bench.peers.size, 2 + extras.length, 'capture must survive page navigation');
        assertEqual(release, 0);
        await hu.ui.open('CHECK');
        await pause(140);
        assert.strictEqual(bench.peers.size, 2 + extras.length, 'capture must survive page navigation');
        assertEqual(watch, 1);
        const groups = ['TRACE', 'Summary', 'Powertrain', 'MDrive', 'History', 'FlapTest', 'UsbDebug'];
        for (const group of groups) {
            await hit(group);
            if (group === 'Powertrain' || group === 'MDrive') {
                await hit('Next');
                await hit('Freeze');
            }
            if (group === 'UsbDebug') await hit('DebugPower');
            await shot('back-' + group);
            await hit(group === 'UsbDebug' ? 'DebugBack' : 'Back');
            assert.deepStrictEqual(hu.stack, ['MAIN'], group + ' Back -> MAIN');
            assert(!hu.ctx.ui.isVisible('CHECK'));
            assert.strictEqual(bench.peers.size, 2 + extras.length, 'capture must survive page navigation');
            assert(!recorder.visible);
            if (group === 'UsbDebug') assert(recorder.enabled);
            console.log('PASS Back -> MAIN / ' + group);
            await hu.ui.open('CHECK');
            await pause(150);
            assert(hu.display.pageTargets.some((t) => t.key === 'FlapTest'), 'live summary on re-entry');
            assert(!hu.display.pageTargets.some((t) => t.key === 'Prev'), 'first page on re-entry');
        }
        await shot('reopen-summary');
        await hit('UsbDebug');
        await hit('DebugFiles');
        await hit('FilesBack');
        assert.deepStrictEqual(hu.stack, ['MAIN']);
        assert(!recorder.files && !recorder.visible && recorder.enabled);
        assert.strictEqual(bench.peers.size, 2 + extras.length, 'capture must survive page navigation');
        console.log('PASS Back -> MAIN / USB Files while recording');
        hu.settings.set('signalCapture', false);
        await pause(90);
        assert.strictEqual(bench.peers.size, 0, 'close after explicit stop');
        await hu.ui.open('CHECK');
        await pause(180);
        await hit('TRACE');
        assert(!hu.display.pageTargets.some((target) => target.key === 'NavCompare'));
        hu.settings.set('clusterDetail', true);
        hu.settings.set('cluster', true);
        hu.settings.set('hud', 'basic');
        // Exercise MAP previews only after MAP is enabled. Keep the earlier
        // CHECK-only subscription and reconnect assertions independent.
        await hit('Summary');
        await hit('FlapTest');
        await hit('FlapFull');
        assert.strictEqual(drive.flapTest().preview, 1, '100% without a P sample');
        await shot('flap-preview');
        await hit('FlapHalf');
        assert.strictEqual(drive.flapTest().preview, 0.5, '50% without a P sample');
        bench.inject({ VI: { statusGearboxDrive: { statusActualStageDrive: 'N' } } });
        await pause(160);
        await hit('FlapFull');
        assert.strictEqual(drive.flapTest().preview, 1, '100% in N');
        await hit('FlapHalf');
        assert.strictEqual(drive.flapTest().preview, 0.5, '50% in N');
        bench.inject({ VI: { statusGearboxDrive: { statusActualStageDrive: 'D' } } });
        await pause(160);
        assert.strictEqual(drive.flapTest().preview, 0.5, 'selector change keeps preview');
        await hit('FlapHide');
        assert.strictEqual(drive.flapTest().preview, 0);
        await hit('FlapFull');
        await hit('FlapExit');
        assert.strictEqual(drive.flapTest().preview, 0);
        await hit('TRACE');
        console.log('PASS both MAP preview intensities without P, selector change, hide and exit');
        await shot('nav-a');
        for (const id of ['NAV', 'CP', 'AA']) assert(bench.peers.has(id));
        await hit('NavCompare');
        await shot('nav-b');
        for (const id of ['NAV', 'CP', 'AA', 'SPEED']) assert(!bench.peers.has(id));
        assert(bench.peers.has('VI') && bench.peers.has('MD'));
        assert.strictEqual(hu.settings.get('hud'), 'basic');
        await hit('NavCompare');
        await shot('nav-a2');
        for (const id of ['NAV', 'CP', 'AA']) assert(bench.peers.has(id));
        await hit('NavCompare');
        hu.settings.set('hud', true);
        await pause(110);
        assert(bench.peers.has('NAV'), 'leaving Basic clears the session cut');
        hu.settings.set('hud', false);
        hu.settings.set('cluster', false);
        await pause(130);
        for (const id of ['NAV', 'CP', 'AA']) assert(!bench.peers.has(id));
        console.log('PASS CHECK TRACE A/B/OFF, unaffected gear feeds and no implicit USB capture');
        await hu.ui.close('CHECK');
        hu.ctx.app.emit('shutdown');
        await pause(80);
        assert.strictEqual(bench.peers.size, 0, 'close after explicit stop');
        assertEqual(release, watch);
        console.log('PASS native developer entry, CHECK observer, explicit capture and cleanup');
    } finally {
        await hu.ui.close('CHECK');
        await hu.ui.close('MAIN');
        hu.ctx.app.emit('shutdown');
    }
}

test().then(benchNavigation).then(() => process.exit(0), (e) => { console.error(e.stack); process.exit(1); });
