'use strict';

// The real Kit settings loader, app entry point and decoders, with controlled
// provider edges and renderer hellos. No SDK binding or vehicle is required.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const EventEmitter = require('events');
const { headUnit } = require('./hu-stub');
const stage = path.resolve(__dirname, '../../dist/taro_drive_mode');
const js = path.join(stage, 'source/javascript');
const { definitions } = require(path.join(js, 'services'));
const { field, member } = require(path.join(js, 'mode'));
const { program, logic } = require(path.join(js, 'gearbox'));
const { IFACE } = require(path.join(js, 'kit/condition'));
const spec = require('../../apps/taro_drive_mode/app.json');
const services = definitions();
let background;
const settle = () => new Promise((ok) => setImmediate(ok));
const delay = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taro-start-'));
const frames = [], logs = [], peers = [], watches = [], clients = [];
const log = { info(s) { if (String(s).includes('DriveInit')) logs.push(s); }, warn: console.warn, error: console.error };
const mode = (n) => ({ [member]: n });

const letterRequests = [];
function recordLetter(box) {
    if (box.target === 'hud' && box.iw === 98 && box.visible !== false) letterRequests.push(box);
}

class Renderer extends EventEmitter {
    constructor() {
        super();
        this.ready = false;
        this.targets = 'map:1088x480,hud:800x480';
        this.layers = new Map();
        this.sequence = 0;
    }
    connect() { clients.push(this); }
    hello() { this.ready = true; this.emit('ready'); }
    disconnect() { this.ready = false; this.emit('disconnected'); }
    close() { this.ready = false; this.closed = true; }
    image(box) {
        assert(this.ready && !this.closed);
        this.layers.set(++this.sequence, box);
        return this.sequence;
    }
    pixels(key, rect, rgba) {
        assert(this.layers.has(key) && rgba.length);
        const item = this.layers.get(key);
        item.writes = (item.writes || 0) + 1;
        if (item.target === 'hud' && item.iw > 300) {
            if (!rect) item.outline = Buffer.from(rgba);
            else {
                let offset = 0;
                for (const r of rect) {
                    for (let y = 0; y < r.h; y++) {
                        rgba.copy(item.outline, ((r.y + y) * item.iw + r.x) * 4, offset, offset + r.w * 4);
                        offset += r.w * 4;
                    }
                }
                assert.strictEqual(offset, rgba.length);
            }
        }
        if (item.target === 'hud' && item.iw === 98) item.sprite = rgba;
        recordLetter(item);
        frames.push(item.target);
        return true;
    }
    set(key, props) {
        const box = this.layers.get(key);
        Object.assign(box, props);
        if (props.visible === true) recordLetter(box);
    }
    drop(key) { this.layers.delete(key); }
}
require(path.join(js, 'cluster_render_client')).ClusterRender = Renderer;

function createApp() {
    const hu = headUnit(stage, { live: true, closed: true, dataDir: dir, log });
    hu.ctx.app = new EventEmitter();
    const names = require(path.join(js, 'camera')).names;
    const service = (iface) => services.find((s) => s.iface === iface);
    Object.assign(hu.ctx.signals, {
        hasNative: () => true,
        hudBenchSample: () => { throw new Error('native sessions must ignore BENCH samples'); },
        watch: async (iface, instance, handlers) => {
            const sub = { iface, instance, handlers, shutdown() { this.closed = true; } };
            watches.push(sub);
            return sub;
        },
        loadConfig(iface) {
            const def = service(iface);
            const fields = {};
            for (const key of def.id === 'NAV' ? Object.keys(spec.signals[iface]).filter(k => k[0] !== '_') : def.fields) {
                fields[key] = { event: { id: 32769 } };
                if (spec.signals[iface][key].includes('r')) fields[key].getter = { id: 1 };
            }
            return { fields };
        },
        async proxy(iface) {
            const unit = service(iface);
            const peer = {
                id: unit.id, handlers: {}, reads: [], count: 0, ready: true,
                isAvailable() { return this.ready; },
                getValue(name, timeout) {
                    assert(this.handlers[name], 'read before registration');
                    assert(spec.signals[iface][name].includes('r'), name + ' notifier only');
                    assert.strictEqual(timeout, 3000);
                    this.reads.push(name);
                    if (this.id === 'FES') return new Promise((resolve) => { this.reply = resolve; });
                    if (this.id === 'NAV') {
                        if (this.deferRoute) return new Promise((resolve) => { this.late = resolve; });
                        return Promise.resolve('INACTIVE');
                    }
                    if (name === 'statusActivationMIKO') return Promise.resolve({ statusFunctionButton9MIKO: 3 });
                    if (this.id === 'MD') return Promise.resolve({ controlDisplayEngineMode: 'SPORT' });
                    return Promise.resolve(false);
                },
                shutdown() { this.closed = true; },
            };
            peers.push(peer);
            return peer;
        },
        async on(p, name, handler) {
            assert(!p.handlers[name], 'duplicate ' + name);
            p.count++;
            p.handlers[name] = (value) => { handler(value); if (background) background.flush(); };
            if (p.id === 'VI' && current('VI')[0] === p && peers.filter((q) => q.id === 'VI').length >= 3) {
                const token = p.count;
                if (!p.tokens) p.tokens = new Map();
                p.tokens.set(token, name);
                p.unsubscribe = async (n) => {
                    assert(p.tokens.has(n));
                    delete p.handlers[p.tokens.get(n)];
                    p.tokens.delete(n);
                };
                return token;
            }
            // Native first delivery can run inline, before the subscription resolves.
            if (p.id === 'VI' && name === 'statusGearboxDrive' && peers.filter((q) => q.id === 'VI').length === 1) {
                handler({ statusActualStageDrive: 'P' });
            }
        },
        async onAvailable(p, fn) { p.available = (value) => { fn(value); if (background) background.flush(); }; fn(true); fn(true); },
    });
    delete require.cache[path.join(js, 'app.js')];
    hu.start();
    return hu;
}
const current = (id) => peers.filter((q) => q.id === id && !q.closed);
const count = (output) => frames.filter((t) => t === output).length;

async function contracts() {
    const { registry } = require(path.join(js, 'services'));
    const { createStore } = require(path.join(js, 'state'));
    const { outputs } = require(path.join(js, 'outputs'));
    let reads = 0, releases = 0;
    const owner = registry(services, { id: 'SPEED', iface: 'mock.speed', fields: ['speed'] },
        'cameraEvent', () => { reads++; return () => { releases++; }; }, () => {});
    const demand = { NAV: true, CP: true, AA: true };
    owner.reconcile(demand);
    owner.reconcile(demand);
    assert.strictEqual(reads, 3);
    const state = createStore(owner.list, true, Date.now);
    const { demandFor } = require(path.join(js, 'features'));
    const routes = (opts) => Object.keys(demandFor(opts)).filter((id) => demandFor(opts)[id] && demand[id]);
    assert.deepStrictEqual(routes({ route: true }), ['NAV', 'CP', 'AA']);
    assert.deepStrictEqual(routes({ camera: true }), ['NAV']);
    assert.deepStrictEqual(routes({}), []);
    const mode = () => state.model.navigation.routeStatus;
    assert.strictEqual(mode(), 'Unknown');
    state.receive('NAV', 0, 2, true);
    assert.strictEqual(mode(), 'Active');
    state.receive('NAV', 0, 0, true);
    assert.strictEqual(mode(), 'Unknown');
    state.receive('CP', 0, false, true);
    state.receive('AA', 0, false, true);
    for (const id of ['CP', 'AA']) {
        state.receive(id, 0, true, true);
        state.receive('NAV', 0, 0, true);
        assert.strictEqual(mode(), 'Active');
        state.receive(id, 0, false, true);
        assert.strictEqual(mode(), 'Idle');
        state.receive(id, 0, true, true);
        state.disconnect(id);
        assert.strictEqual(mode(), 'Unknown');
        state.receive(id, 0, 'true', true);
        assert.strictEqual(mode(), 'Unknown');
        state.receive(id, 0, false, true);
    }
    assert.strictEqual(mode(), 'Idle');
    state.disconnect('NAV');
    assert.strictEqual(mode(), 'Unknown');
    owner.reconcile({});
    owner.dispose();
    owner.reconcile(demand);
    assert.strictEqual(releases, 3);
    assert.strictEqual(owner.active.size, 0);
    const calibration = require(path.join(js, 'calibration'));
    const layout = require(path.join(js, 'layout'));
    const memory = { hudX: 175, hudY: 320, clusterBackgroundX: -191, hudGearX: -27 };
    const open = () => {
        const schema = JSON.parse(JSON.stringify(spec.settings));
        const config = {
            get(key) { return key in memory ? memory[key] : this.item(key) && this.item(key).default; },
            set(key, value) { memory[key] = value; },
            item(key) { return schema.find((f) => f.key === key); }
        };
        for (const item of schema) if (item.sheetSteps) item.steps = item.sheetSteps;
        if (!config.get(calibration.marker)) layout.normalize(config, true);
        calibration.install(config, schema, () => ({ current: 82 }));
        layout.normalize(config);
        return config;
    };
    const first = open();
    assert.strictEqual(first.item('clusterBackgroundX').default, -191);
    assert.strictEqual(first.item('hudGearX').default, -27);
    assert.strictEqual(first.item('hudX').default, 55);
    assert.strictEqual(first.get('clusterBackgroundImage'), 'V2');
    assert.strictEqual(first.get('clusterBackgroundV2X'), 354);
    assert.strictEqual(first.get('clusterBackgroundV2Opacity'), 90);
    first.set('clusterBackgroundImage', 'V1');
    assert.strictEqual(open().get('clusterBackgroundImage'), 'V1');
    first.set('clusterBackgroundImage', 'V2');
    first.set('clusterBackgroundV2X', 360);
    const yKey = 'clusterBackgroundV2Y';
    const fixedY = Array.from({ length: 101 }, (_, i) => i + 200);
    assert.strictEqual(layout.coordinate(first, yKey), 249);
    assert.deepStrictEqual(first.item(yKey).steps, fixedY);
    first.set(yKey, 201);
    assert.strictEqual(open().get(yKey), 201);
    first.set(yKey, 300);
    first.set('clusterBackgroundV2Width', 399);
    first.set('clusterBackgroundV2Height', 42);
    first.set('clusterBackgroundV2Opacity', 85);
    first.set('hudGearX', -71);
    first.set('hudY', 267);
    const reboot = open();
    assert.strictEqual(reboot.get('clusterBackgroundImage'), 'V2');
    assert.strictEqual(reboot.item('clusterBackgroundV2X').default, 354);
    assert.deepStrictEqual(['X', 'Y', 'Width', 'Height', 'Opacity'].map(field =>
        reboot.get('clusterBackgroundV2' + field)), [360, 300, 399, 42, 85]);
    assert.deepStrictEqual(reboot.item(yKey).steps, fixedY);
    reboot.set(yKey, 200);
    const lowest = open();
    assert.strictEqual(lowest.get(yKey), 200);
    assert.strictEqual(lowest.item(yKey).default, 249);
    assert.deepStrictEqual(lowest.item(yKey).steps, fixedY);
    reboot.set('clusterBackgroundImage', 'V1');
    assert.strictEqual(reboot.get('clusterBackgroundX'), -191);
    assert.strictEqual(reboot.item('hudGearX').steps[0], -77);
    assert.strictEqual(reboot.item('hudGearX').steps[100], 23);
    assert.strictEqual(reboot.get('hudGearX'), -71);
    assert.strictEqual(reboot.item('hudY').default, 220);
    assert.strictEqual(reboot.get('hudY'), 267);
    console.log('PASS legacy absolute, saved offset outside factory window, signed calibration and no drift');
    const work = [];
    const render = outputs({ warn: () => {} }, {
        map() { work.push('map'); throw new Error('fixture'); },
        hud() { work.push('hud'); }
    });
    for (let i = 0; i < 10000; i++) render.request('map');
    render.request('hud');
    await settle();
    render.request('map');
    render.stop();
    await settle();
    assert.deepStrictEqual(work, ['map', 'hud']);
    console.log('PASS stable shared owner, invalidation, 10k bounded dispatch, fault isolation and shutdown');
}

async function test() {
    await contracts();
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({
        cluster: true, clusterIcon: true, clusterDetail: false, hud: true, hudX: 67, hudThickness: 4,
    }));
    // Substitute a JS-only control link before loading the staged app.
    const flap = require(path.join(js, 'exhaust'));
    const menu = require(path.join(js, 'menu'));
    require.cache[require.resolve(path.join(js, 'menu'))].exports = (ctx, driver) => {
        background = driver;
        menu(ctx, driver);
    };
    const sent = [];
    let observations = 0, holdSample = null, invalidations = 0;
    flap.linkFor = (ctx, guard) => ({
        onLoss() {},
        clearIdentification() { invalidations++; },
        async probe(ready, forControl, sample) {
            assert.strictEqual(forControl, false, 'ignition may only read');
            assert(ready());
            observations++;
            if (holdSample) await holdSample;
            sample(observations === 1);
            return 'SIMULATED';
        },
        async compatible() { return guard(); },
        async open() { sent.push('OPEN'); return true; },
        async oem() { sent.push('OEM'); return true; },
    });
    const file = path.join(dir, 'settings.json');
    const original = fs.readFileSync(file);
    fs.writeFileSync(file, JSON.stringify({ hud: false, cluster: false, clusterDetail: true, hudCameraEnabled: true }));
    const cold = createApp();
    await delay(75);
    assert(!clients.length && !current('NAV').length, 'saved OFF must not initialize the renderer or Guidance');
    background.checking(true);
    await settle();
    assert(!clients.length && !current('NAV').length, 'opening CHECK must not start guidance');
    background.checking(false);
    cold.ctx.app.emit('shutdown');
    await settle();
    assert(peers.every((p) => p.closed));
    peers.length = watches.length = 0;
    fs.writeFileSync(file, original);
    console.log('PASS persisted OFF cold autostart and CHECK without any renderer or guidance proxy');
    const hu = createApp();
    await delay(75);
    assert.strictEqual(hu.settings.get('clusterDetail'), false, 'preserve saved Detail OFF');
    const ctrl = watches.find((f) => f.handlers.powerStateDetailed);
    const car = watches.find((f) => f.iface === IFACE);
    assert(ctrl && car);
    const power = (v) => ctrl.handlers.powerStateDetailed({ powerStateDetailed: v });
    const condition = (v) => car.handlers.VehicleCondition({ statusConditionVehicle: v });
    const only = (id) => { assert.strictEqual(current(id).length, 1); return current(id)[0]; };
    const fes = only('FES');
    assert.strictEqual(fes.count, 1);
    assert.deepStrictEqual(fes.reads, [field]);
    assert.strictEqual(clients.length, 1, 'only MAP may warm up');
    const map = clients[0];
    assert.strictEqual(frames.length, 0, 'no overlay until data');
    fes.reply(mode(1));
    await settle();
    await settle();
    let hud = clients[1];
    hud.hello();
    assert.deepStrictEqual(frames, ['hud']);
    assert.strictEqual(hud.layers.get(1).x, 187);
    assert.strictEqual(hud.layers.get(1).h, 4);
    map.hello();
    assert.strictEqual(count('map'), 6);
    const off = Array.from(map.layers.values()).find((l) => l.iw === 84 && l.ih === 72);
    assert(off && off.opacity === 0.5, 'default UNKNOWN shows the fixed OFF icon');
    map.hello();
    hud.hello();
    fes.handlers[field](mode(1));
    assert.strictEqual(frames.length, 7);
    console.log('PASS closed UI, stored settings, HUD ready first, MAP data first, no state change required');

    const before = frames.length;
    for (const socket of clients) {
        socket.disconnect();
        socket.hello();
    }
    assert.strictEqual(frames.length - before, 7);
    const resumed = frames.length;
    hud.emit('target', 'hud', 'unavailable');
    assert.strictEqual(hud.layers.size, 0);
    hud.emit('target', 'hud', 'idle');
    hud.emit('target', 'hud', 'shown');
    assert.strictEqual(frames.length, resumed + 1);
    assert.strictEqual(fes.count, 1);
    console.log('PASS socket and target recovery from cache, no duplicate reads or frames');

    hu.settings.set('clusterDetail', true);
    await delay(540);
    const vi = only('VI'), md = only('MD');
    assert.deepStrictEqual(vi.reads, []);
    assert.deepStrictEqual(md.reads, ['controlDisplayMSystems', 'statusActivationMIKO']);
    const has = (width, height) => Array.from(map.layers.values()).some((l) =>
        l.visible !== false && l.iw === width && l.ih === height);
    assert(has(98, 78), 'real initial P notification not retained');
    assert(!has(48, 21));
    const overlay = (width) => Array.from(hud.layers.values()).filter((l) => l.visible !== false && l.iw === width);

    assert(!overlay(98).length && !overlay(34).length);
    hu.settings.set('hudGearPreview', true);
    assert(!hu.settings.get('hudGearPreview'), 'disabled gear must reject preview');
    hu.settings.set('hudGearEnabled', true);
    hu.settings.set('hudDriveLogicEnabled', true);
    hu.settings.set('hudGearPreview', true);
    assert.strictEqual(overlay(98).length, 1);
    hu.settings.set('hudDriveLogicPreview', true);
    assert(!hu.settings.get('hudGearPreview'));
    assert.strictEqual(overlay(98).length, 0);
    assert.strictEqual(overlay(34).length, 3);
    const beforeAlpha = count('hud');
    hu.settings.set('hudModeOpacity', 75);
    hu.settings.set('hudDriveLogicOpacity', 60);
    assert.strictEqual(overlay(36)[0].opacity, 0.75);
    assert.deepStrictEqual(overlay(34).map((v) => v.opacity).sort(), [0.6, 0.6, 0.6]);
    assert.strictEqual(count('hud'), beforeAlpha, 'alpha-only changes must not upload new pixels');
    hu.settings.set('hudModeOpacity', 0);
    assert(!overlay(36).length && overlay(34).length === 3);
    hu.settings.set('hudModeOpacity', 100);
    hu.settings.set('hudDriveLogicOpacity', 0);
    assert(!overlay(34).length && overlay(36).length === 1, 'zero DL must hide just the stack');
    hu.settings.set('hudDriveLogicOpacity', 100);
    hu.settings.set('hudDriveLogicPreview', false);
    hu.settings.set('hudGearEnabled', true);
    hu.settings.set('hudDriveLogicEnabled', true);
    await delay(520);
    const letter = overlay(98)[0];
    assert(letter && !overlay(34).length);
    hu.settings.set('hudDriveLogicOpacity', 0);
    assert.strictEqual(letter.opacity, 1);
    hu.settings.set('hudDriveLogicOpacity', 100);
    assert.deepStrictEqual([letter.x, letter.y], [238, 274]);
    const hudSent = count('hud');
    hu.settings.set('hudGearX', -65);
    hu.settings.set('hudGearY', 5);
    assert.deepStrictEqual([letter.x, letter.y], [288, 254]);
    assert.strictEqual(count('hud'), hudSent);
    const stableLetters = {};
    for (const pos of ['R', 'N', 'P']) {
        vi.handlers.statusGearboxDrive({ statusActualStageDrive: pos });
        assert.strictEqual(overlay(98).length, 0);
        assert(!has(98, 78), 'MAP and HUD letters share the hold');
        await delay(320);
        assert(!has(98, 78) && !overlay(98).length);
        vi.handlers.statusGearboxDrive({ statusActualStageDrive: pos });
        await delay(220);
        assert(has(98, 78), 'repeat must not extend the hold');
        const letters = overlay(98);
        assert.strictEqual(letters.length, 1);
        assert.deepStrictEqual([letters[0].x, letters[0].y], [letter.x, letter.y]);
        stableLetters[pos] = letters[0];
        if (pos === 'P') assert.strictEqual(letters[0], letter);
        assert(!overlay(34).length);
    }
    assert.strictEqual(count('hud'), hudSent + 2, 'only first R and N require pixel uploads');
    hud.emit('target', 'hud', 'parked');
    vi.handlers.statusGearboxDrive({ statusActualStageDrive: 'N' });
    assert(!overlay(98).length, 'parked HUD must invalidate the previous P');
    vi.handlers.statusGearboxDrive({ statusActualStageDrive: 'P' });
    hud.emit('target', 'hud', 'active');
    assert(!overlay(98).length, 'release must not replay the old P');
    await delay(530);
    assert.strictEqual(overlay(98)[0], letter);
    hu.settings.set('hudGearX', -115);
    hu.settings.set('hudGearY', 0);
    const rpm = only('RPM');
    const hudLight = () => Array.from(hud.layers.values()).find((l) => l.visible !== false && l.iw === 402 && l.ih === 35);
    const oldLine = hud.layers.get(1);
    assert(hu.settings.get('clusterShiftP'));
    assert(hu.settings.get('clusterShiftEnabled'));
    assert(hu.settings.get('clusterCameraEnabled'));
    hu.settings.set('clusterShiftP', false);
    assert(!hu.settings.get('clusterShiftAuto'));
    assert(hu.settings.get('clusterShiftManual'));
    const speed = (raw) => rpm.handlers.statusEngineSpeed2({ actualValueRPMEngineCrankshaft: raw });
    speed(9999);
    assert(!has(454, 56));
    speed(10000);
    assert(!has(454, 56), 'P disabled by user');
    assert(!hudLight());
    hu.settings.set('hudShiftPreview', true);
    assert(hudLight(), 'HUD preview ignores P gate and RPM');
    assert(!has(454, 56));
    hu.settings.set('hudShiftPreview', false);
    assert(!hudLight());
    hu.settings.set('clusterShiftPreview', true);
    assert(has(454, 56) && !hudLight());
    hu.settings.set('clusterShiftPreview', false);
    await delay(30);
    hu.settings.set('clusterShiftP', true);
    only('RPM').handlers.statusEngineSpeed2({ actualValueRPMEngineCrankshaft: 10000 });
    assert(has(454, 56) && hudLight(), 'confirmed P with explicit opt-in');
    only('RPM').handlers.statusEngineSpeed2({ actualValueRPMEngineCrankshaft: 3200 });
    assert(!has(454, 56) && !hudLight());
    hu.settings.set('clusterShiftTest', true);
    assert(has(454, 56) && hudLight(), 'test mode must re-evaluate cached 800 RPM');
    hu.settings.set('clusterShiftTest', false);
    assert(!has(454, 56) && !hudLight(), 'normal thresholds restored at the same RPM');
    only('RPM').handlers.statusEngineSpeed2({ actualValueRPMEngineCrankshaft: 10000 });
    console.log('PASS P opt-in Test Mode ON/OFF on a single 800 RPM sample');
    assert.deepStrictEqual([hudLight().x, hudLight().y, hudLight().w, hudLight().h], [278, 100, 402, 35]);
    assert.strictEqual(hud.layers.get(1), oldLine);
    hu.settings.set('clusterShiftP', false);
    vi.available(false);
    assert(!has(454, 56), 'no inferred P after position loss');
    assert(!overlay(98).length && !overlay(34).length);
    assert(!has(98, 78));
    vi.available(true);
    // Replay the two independent VI event groups in the order that
    // previously blanked both outputs until a second selector movement.
    const primary = vi.handlers.statusGearboxDrive;
    const selection = vi.handlers.DataPowerTrain2;
    md.handlers.dataDisplayGearbox({ [program]: 'DUNKELSCHALTUNG', [logic]: '_1' });
    assert(!overlay(34).length && !has(98, 78), 'MD alone cannot prove a forward gear');
    selection({ statusGearSelectionDrive: '_3' });
    assert(has(48, 21) && overlay(34).length === 3 && has(98, 78), 'selection + MD without PT restores D + DL');
    vi.available(false);
    assert(!has(48, 21) && !overlay(34).length);
    vi.available(true);
    await delay(40);
    selection({ statusGearSelectionDrive: 'P' });
    primary({ statusActualStageDrive: 'D', statusActualGearDrive: 'G3' });
    md.handlers.dataDisplayGearbox({ [program]: 'DUNKELSCHALTUNG', [logic]: '_2' });
    assert(has(98, 78) && has(48, 21));
    assert(!overlay(98).length);
    assert.strictEqual(overlay(34).length, 3);
    let route = only('NAV').handlers.guidanceState;
    assert.strictEqual(only('NAV').reads.filter((key) => key === 'guidanceState').length, 1);
    for (const id of ['CP', 'AA']) assert.deepStrictEqual(only(id).reads, ['projectedGuidanceActive']);
    const navProxy = only('NAV');
    navProxy.deferRoute = true;
    navProxy.available(false);
    navProxy.available(true);
    await settle();
    assert(!hud.closed, 'route disconnect does not own the HUD');
    assert(has(98, 78), 'no initial route value must keep detail');
    route('INACTIVE');
    navProxy.late('ACTIVE');
    await settle();
    assert(has(98, 78) && !hud.closed, 'cancel notification takes precedence over late ACTIVE getter');
    navProxy.deferRoute = false;
    console.log('PASS idle startup, reconnect getter race, stale active suppressed');
    const beforeRoute = clients.length;
    const bound = [vi.count, md.count];
    const hudRequests = () => clients.filter((r) => !r.closed && r !== map);
    const cp = only('CP').handlers.projectedGuidanceActive;
    const aa = only('AA').handlers.projectedGuidanceActive;
    for (const handler of [cp, aa]) {
        handler(true);
        assert(!has(98, 78), 'phone route can be active with native INACTIVE');
        route('INACTIVE');
        assert(!has(98, 78), 'BMW idle does not cancel projected guidance');
        assert.strictEqual(hudRequests()[0], hud);
        handler(false);
        assert(has(98, 78), 'ending guidance restores gear without another gear event');
    }
    cp(true);
    aa(true);
    cp(false);
    assert(!has(98, 78), 'remaining active source keeps MAP compact');
    aa(false);
    assert.strictEqual(clients.length, beforeRoute);
    const cpOwner = only('CP');
    cp(true);
    cpOwner.available(false);
    assert(has(98, 78), 'an offline phone cannot keep the compact icon latched');
    cpOwner.available(true);
    await settle();
    assert.strictEqual(only('CP'), cpOwner);
    assert.strictEqual(cpOwner.reads.length, 2, 'one initial getter per session');
    assert(has(98, 78));
    route('ACTIVE');
    assert(!has(98, 78) && !has(48, 21), 'active route releases detail');
    assert.strictEqual(hudRequests()[0], hud);
    assert.strictEqual(clients.length, beforeRoute);
    assert.strictEqual(overlay(34).length, 3);
    route('INACTIVE');
    assert(has(98, 78));
    hu.settings.set('hud', false);
    await settle();
    assert(hud.closed);
    assert.strictEqual(only('NAV'), navProxy);
    route('ACTIVE');
    assert(!has(98, 78) && !hudRequests().length);
    route('INACTIVE');
    assert(has(98, 78));
    route('ACTIVE');
    route('CALCULATING_ROUTE');
    assert(has(98, 78), 'a non-active state must not latch Compact');
    route('ACTIVE');
    // A single persisted choice controls all TARO outputs. Keep the
    // simulated route active for the whole comparison, no live ECU.
    hu.settings.set('hud', true);
    await settle();
    hud = hudRequests()[0];
    assert(hud && !hud.closed, 'ON can coexist with active guidance');
    hud.hello();
    assert(hud.layers.size && overlay(34).length === 3, 'ON includes every enabled logic segment');
    assert(!has(98, 78), 'ON does not override MAP compact');
    const frozenHud = hud;
    const beforeDuplicate = frames.length;
    route('ACTIVE');
    assert.strictEqual(frames.length, beforeDuplicate, 'duplicate active keeps layers unchanged');
    const countBeforeTest = clients.length;
    background.checking(true);
    assert.strictEqual(background.navigationCut(), null, 'disabled developer mode');
    hu.settings.set('developerMode', true);
    assert.strictEqual(background.navigationCut(), false);
    background.toggleNavigation();
    await settle();
    await settle();
    assert(background.navigationCut());
    for (const id of ['NAV', 'CP', 'AA']) assert.strictEqual(current(id).length, 0);
    cp(true);
    aa(true);
    assert.strictEqual(background.traceRows()[3][1].split(' / ')[0], 'Unknown');
    assert(background.traceRows()[6][1].includes('no local handles'));
    assert.strictEqual(hudRequests()[0], frozenHud);
    assert.strictEqual(clients.length, countBeforeTest);
    assert.strictEqual(overlay(34).length, 3);
    route('ACTIVE');
    assert(has(98, 78), 'orphan route cannot restore compact');
    background.checking(false);
    assert.strictEqual(current('NAV').length, 0, 'visibility alone cannot resume a cut');
    background.checking(true);
    background.toggleNavigation();
    await settle();
    await settle();
    assert(!background.navigationCut());
    assert.strictEqual(hudRequests()[0], frozenHud);
    assert.strictEqual(clients.length, countBeforeTest);
    const resumedNav = only('NAV');
    route = resumedNav.handlers.guidanceState;
    route('ACTIVE');
    assert(!has(98, 78));
    console.log('PASS live A/B, zero route proxies, late event ignored, same HUD session and logic');
    const connected = clients.length;
    route('INACTIVE');
    route('ACTIVE');
    assert.strictEqual(clients.length, connected);
    assert.strictEqual(hudRequests()[0], hud);
    assert.strictEqual(overlay(34).length, 3);
    console.log('PASS BASIC retains the TARO HUD and logic across MAP transitions without new clients');
    hu.settings.set('hud', true);
    await settle();
    await settle();
    assert.strictEqual(hudRequests()[0], frozenHud);
    assert.strictEqual(only('NAV'), resumedNav);
    assert(background.traceRows()[3][1].includes('Active'));
    for (const sample of ['INACTIVE', 'ACTIVE', 2, 'INACTIVE']) {
        route(sample);
        assert.strictEqual(hudRequests()[0], frozenHud);
        assert.strictEqual(overlay(34).length, 3);
    }
    console.log('PASS MAP follows Guidance with HUD OFF/ON; active guidance retains ambient HUD');
    assert.strictEqual(overlay(34).length, 3);
    assert(has(98, 78) && has(48, 21), 'restore detail with no extra VI/MD event');
    assert.deepStrictEqual([vi.count, md.count], bound);
    selection({ statusGearSelectionDrive: 'N' });
    assert(!overlay(34).length, 'fresh conflict must not assert D');
    selection({ statusGearSelectionDrive: '_3' });
    assert(overlay(34).length);
    // Simulate a timer that fired before a queued VI update was dispatched.
    const schedule = global.setTimeout;
    let deadline;
    try {
        global.setTimeout = (fn, ms) => {
            if (ms !== 500) return schedule(fn, ms);
            deadline = fn;
            return null;
        };
        primary({ statusActualStageDrive: 'N' });
        selection({ statusGearSelectionDrive: 'N' });
    } finally {
        global.setTimeout = schedule;
    }
    const queued = letterRequests.length;
    deadline();
    primary({ statusActualStageDrive: 'D', statusActualGearDrive: 'G3' });
    selection({ statusGearSelectionDrive: '_3' });
    await settle();
    assert.strictEqual(letterRequests.length, queued, 'queued N must be cancelled before submission');
    const startTransition = letterRequests.length;
    primary({ statusActualStageDrive: 'N' });
    selection({ statusGearSelectionDrive: 'N' });
    await delay(60);
    assert(!overlay(98).length && !overlay(34).length);
    primary({ statusActualStageDrive: 'P' });
    selection({ statusGearSelectionDrive: 'P' });
    await delay(465);
    assert.strictEqual(letterRequests.length, startTransition, 'no transient HUD upload or show at old deadline');
    assert(!overlay(98).length, 'no late N after N -> P');
    assert(!has(98, 78));
    await delay(80);
    assert.strictEqual(overlay(98).length, 1);
    assert.strictEqual(letterRequests.length, startTransition + 1);
    assert(overlay(98)[0].sprite.equals(stableLetters.P.sprite), 'only the P pixels may be submitted');
    assert(has(98, 78));
    primary({ statusActualStageDrive: 'D', statusActualGearDrive: 'G3' });
    assert(!overlay(98).length && overlay(34).length, 'D clears P immediately');
    selection({ statusGearSelectionDrive: '_3' });
    primary({ statusActualStageDrive: 'N' });
    selection({ statusGearSelectionDrive: 'N' });
    await delay(100);
    primary({ statusActualStageDrive: 'D', statusActualGearDrive: 'G3' });
    selection({ statusGearSelectionDrive: '_3' });
    assert(has(98, 78) && has(48, 21) && !overlay(98).length && overlay(34).length);
    await delay(430);
    assert(has(98, 78) && !overlay(98).length && overlay(34).length, 'cancel transient N');
    assert.deepStrictEqual([vi.count, md.count], bound);
    console.log('PASS VI/MD without PT, secondary-only forward gear, stale P, conflict, D-N-P, D-N-D, navigation restore');
    fes.handlers[field](mode(1));
    fes.handlers[field](mode(4));
    assert.strictEqual(overlay(36).length, 1);
    hu.settings.set('hudComfortEnabled', false);
    assert(!overlay(36).length && overlay(34).length === 3);
    hu.settings.set('hudModePreview', 'comfort');
    assert.strictEqual(overlay(36).length, 1);
    hu.settings.set('hudModePreview', 'off');
    assert(!overlay(36).length);
    fes.handlers[field](mode(1));
    assert.strictEqual(overlay(36).length, 1);
    hu.settings.set('hudComfortEnabled', true);
    console.log('PASS HUD mode 36x4, Comfort toggle, preview, independent mode and DL opacity without uploads');
    hu.settings.set('hudDriveLogicOpacity', 60);
    const beforeStep = count('hud');
    md.handlers.dataDisplayGearbox({ [program]: 'DUNKELSCHALTUNG', [logic]: '_1' });
    assert.deepStrictEqual(overlay(34).map((v) => v.opacity).sort(), [0.3, 0.3, 0.6]);
    assert.strictEqual(count('hud'), beforeStep);
    hu.settings.set('hudDriveLogicOpacity', 100);
    md.handlers.dataDisplayGearbox({ [program]: 'DUNKELSCHALTUNG', [logic]: '_2' });
    const stableMode = count('hud');
    for (const code of [1, 2, 3, 7, 8, 9, 18, 15, 23, 16, 1]) {
        fes.handlers[field](mode(code));
        assert.strictEqual(overlay(36).length, 1, 'HUD mode ' + code);
        assert.strictEqual(overlay(34).length, 3);
    }
    // Plus, Individual, Eco, PHEV Sport, PHEV Plus, Individual, Sport.
    assert.strictEqual(count('hud') - stableMode, 7);
    for (const code of [4, 5, 6, 19]) {
        fes.handlers[field](mode(code));
        assert.strictEqual(overlay(36).length, 1);
        assert.strictEqual(overlay(34).length, 3);
    }
    assert.strictEqual(count('hud') - stableMode, 8, 'one upload across COMFORT variants');
    fes.handlers[field](mode({ name: 'SPORT_DYNAMIC' }));
    assert.strictEqual(overlay(36).length, 1);
    console.log('PASS rapid FES switch, all ECO, COMFORT, SPORT variants with live DL');
    const beforeReplay = count('hud');
    hud.emit('target', 'hud', 'unavailable');
    assert.strictEqual(hud.layers.size, 0);
    hud.emit('target', 'hud', 'shown');
    assert.strictEqual(overlay(34).length, 3);
    assert.strictEqual(count('hud'), beforeReplay + 4, 'bar and three DL tiles restored once');
    const stackUploads = () => Array.from(hud.layers.values()).filter((tile) => tile.iw === 34).map((tile) => tile.writes);
    const uploads = stackUploads();
    assert.deepStrictEqual(uploads, [1, 1, 1]);
    const changeProgram = (code, stage) => md.handlers.dataDisplayGearbox({ [program]: code, [logic]: stage });
    for (const mode of ['DUNKELSCHALTUNG', 'S_MINUS_PROGRAMM', 'M_MINUS_PROGRAMM']) {
        for (const level of [1, 2, 3]) {
            changeProgram(mode, '_' + level);
            const steps = overlay(34).sort((a, b) => a.y - b.y);
            assert.deepStrictEqual(steps.map((s) => [s.x, s.y, s.iw, s.ih, s.w, s.h]), [
                [287, 290, 34, 16, 34, 16],
                [287, 300, 34, 13, 34, 13],
                [287, 309, 34, 7, 34, 7],
            ]);
            assert.deepStrictEqual(steps.map((s) => s.opacity), [level === 3 ? 1 : 0.5, level >= 2 ? 1 : 0.5, 1]);
            assert.strictEqual(overlay(98).length, 0);
            assert(has(48, 21));
        }
    }
    const top = overlay(34).find((ref) => ref.ih === 16);
    hu.settings.set('hudDriveLogicX', -190);
    assert.deepStrictEqual(overlay(34).map((ref) => ref.x), [237, 237, 237]);
    assert.deepStrictEqual(stackUploads(), uploads);
    hu.settings.set('hudDriveLogicX', -91);
    hu.settings.set('hudDriveLogicY', -7);
    assert.deepStrictEqual([top.x, top.y], [336, 257]);
    assert.deepStrictEqual(stackUploads(), uploads);
    changeProgram('DUNKELSCHALTUNG', 'SIGNAL_UNGUELTIG');
    assert(!overlay(34).length);
    changeProgram('DUNKELSCHALTUNG', '_2');
    assert(overlay(34).length === 3);
    md.available(false);
    assert(!overlay(34).length);
    assert(!has(98, 78) && has(54, 45), 'confirmed actual G3 survives missing MD, with no fabricated D');
    md.available(true);
    md.handlers.dataDisplayGearbox({ [logic]: '_2' });
    assert(!has(98, 78) && has(48, 21) && overlay(34).length === 3, 'DL survives a missing program');
    md.handlers.dataDisplayGearbox({ [program]: { name: 'DUNKELSCHALTUNG' }, [logic]: { name: '_2' } });
    assert(has(98, 78) && overlay(34).length === 3);
    changeProgram('DUNKELSCHALTUNG', '_2');
    assert.strictEqual(vi.count, 2);
    assert.strictEqual(md.count, 4);
    hu.settings.set('hudDriveLogicX', -140);
    hu.settings.set('hudDriveLogicY', 0);
    hu.settings.set('hudCameraEnabled', true);
    hu.settings.set('hudCameraPreview', true);
    assert.strictEqual(overlay(34).length, 3);
    assert.strictEqual(overlay(51).length, 1);
    hu.settings.set('hudCameraX', 52);
    hu.settings.set('hudCameraY', 203);
    assert.deepStrictEqual([overlay(51)[0].x, overlay(51)[0].y], [171, 277]);
    assert.strictEqual(overlay(34).length, 3, 'independent rectangles keep DL visible');
    assert.strictEqual(overlay(51).length, 1);
    hu.settings.set('hudCameraEnabled', false);
    assert(!hu.settings.get('hudCameraPreview'));
    const retained = (width) => Array.from(hud.layers.values()).filter((l) => l.iw === width);
    assert(!retained(51).length, 'camera OFF must drop both phases');
    assert.strictEqual(overlay(34).length, 3);
    const activeLogic = overlay(34).map((l) => l);
    hu.settings.set('hudModeEnabled', false);
    hu.settings.set('hudModePreview', 'sport');
    assert(!retained(36).length && !hud.closed);
    assert.deepStrictEqual(overlay(34), activeLogic);
    hu.settings.set('hudModeEnabled', true);
    assert(overlay(36).length === 1);
    hu.settings.set('hudCameraX', 1);
    hu.settings.set('hudCameraY', 203);
    hu.settings.set('hudDriveLogicEnabled', false);
    hu.settings.set('hudGearEnabled', false);
    assert(!retained(34).length && !retained(98).length, 'no hidden PRN or DL layers');
    hu.settings.set('hudShiftEnabled', false);
    assert(background.traceRows().some((row) => row[0].includes('Mode refs=1')));
    assert.strictEqual(hud.layers.size, 1, 'only the drive mode ref remains');
    hu.settings.set('hudModeEnabled', false);
    assert(hud.closed && !hud.layers.size, 'last HUD feature closes connection with master still ON');
    assert(background.traceRows().some((row) => row[1].includes('closed / empty')));
    hu.settings.set('hudModeEnabled', true);
    hud = clients[clients.length - 1];
    hud.hello();
    assert.strictEqual(overlay(36).length, 1);
    hu.settings.set('hudShiftEnabled', true);
    hu.settings.set('hudCameraEnabled', true);
    console.log('PASS hard HUD release for camera, mode, DL, PRN and last consumer');
    condition(undefined); // Restore unknown ignition before the control fixture.
    console.log('PASS HUD P/R/N, D/S/M 1..3, preview switching, signed movement, stage-only alpha and disconnect');
    speed(10000);
    assert(!has(454, 56) && !hudLight(), 'Auto D must remain dark');
    hu.settings.set('clusterShiftAuto', true);
    assert(has(454, 56) && hudLight());
    hu.settings.set('clusterShiftAuto', false);
    assert(!has(454, 56) && !hudLight());
    md.handlers.dataDisplayGearbox({ [program]: 'M_MINUS_PROGRAMM', [logic]: '_2' });
    assert(has(454, 56), 'cached 2500 RPM must illuminate at manual entry');
    assert(hudLight());
    for (const target of ['hud', 'cluster']) {
        hu.settings.set(target + 'CameraPreview', true);
        const ring = () => Array.from((target === 'hud' ? hud : map).layers.values()).some((l) =>
            l.visible !== false && (target === 'hud' ? l.iw === 51 && l.ih === 53 && l.z === -1000 :
                    l.iw === 300 && l.ih === 62 && l.z === -997));
        assert(ring(), target + ' camera missing over shift');
        speed(22000);
        assert(ring() && hudLight(), 'HUD Shift Light must stay visible for both camera targets');
        assert.strictEqual(has(454, 56), target === 'hud', 'MAP camera alone suppresses the MAP shift strip');
        speed(10000);
        hu.settings.set(target + 'CameraPreview', false);
        assert(!ring() && hudLight() && has(454, 56), target + ' release must restore both shift lights');
    }
    hu.settings.set('hudCameraEnabled', false);
    await settle();
    console.log('PASS HUD camera and live Shift Light coexist, MAP priority and latest RPM restored');
    md.handlers.dataDisplayGearbox({ [program]: 'DUNKELSCHALTUNG', [logic]: '_2' });
    // Cluster OFF may have released the previous NAV subscription.
    const guidance = value => only('NAV').handlers[services.find(s => s.id === 'NAV').fields[0]](value);
    const subscriptions = [vi.count, md.count, fes.count];
    const recovered = () => has(98, 78) && has(48, 21);
    guidance('ACTIVE');
    assert(!recovered());
    guidance('INACTIVE');
    assert(recovered(), 'route exit without a new gear event: ' + logs.slice(-6) + ' ' + map.layers.size);
    const damaged = Array.from(map.layers).find((pair) => pair[1].iw === 48 && pair[1].ih === 21);
    map.emit('layer', damaged[0], 'error');
    await settle();
    assert(recovered(), 'missing layer must be replayed from live data');
    assert.deepStrictEqual([vi.count, md.count, fes.count], subscriptions);
    console.log('PASS active -> idle, layer error replay without a new sample or subscription');
    md.handlers.dataDisplayGearbox({ [program]: 'M_MINUS_PROGRAMM', [logic]: '_2' });
    const afterStart = frames.length;
    speed(10500);
    assert.strictEqual(frames.length, afterStart);
    speed(65535);
    assert(!has(454, 56));
    speed(20000);
    assert(has(454, 56));
    rpm.available(false);
    assert(!has(454, 56));
    rpm.available(true);
    assert(!has(454, 56));
    speed(20800);
    assert(has(454, 56));
    map.emit('target', 'map', 'parked');
    assert(!has(454, 56));
    map.emit('target', 'map', 'shown');
    assert(has(454, 56));
    assert(hudLight());
    hu.settings.set('hudShiftEnabled', false);
    assert(!hudLight() && has(454, 56));
    hu.settings.set('clusterShiftEnabled', false);
    await delay(30);
    assert(!has(454, 56));
    hu.settings.set('clusterShiftEnabled', true);
    hu.settings.set('hudShiftEnabled', true);
    await delay(40);
    assert(!has(454, 56), 'an old RPM must not reappear');
    only('RPM').handlers.statusEngineSpeed2({ actualValueRPMEngineCrankshaft: 20800 });
    assert(has(454, 56));
    md.available(false);
    assert(!has(454, 56));
    assert(!hudLight());
    console.log('PASS P/Auto opt-in, per-target previews and shared RPM on HUD and MAP');
    console.log('PASS CDS quarter-RPM, invalid raw, auto to manual, RPM/DL service loss');
    assert(!has(48, 21) && !has(98, 78));
    md.available(true);
    assert(!has(48, 21));
    assert.strictEqual(vi.count, 2);
    console.log('PASS synchronous notifier before subscribe resolves, event-only fields, no cached P/D or DL');

    fes.available(false);
    fes.available(true);
    await settle();
    const old = fes.reply;
    assert.deepStrictEqual(sent, []);
    background.toggleExhaust();
    assert(background.flapHistory()[5][1].includes('IGNITION'));
    assert.deepStrictEqual(sent, [], 'missing ignition is visible before any transport work');
    assert.strictEqual(observations, 0);
    // Drive the OEM polling timer without sleeping or contacting a vehicle.
    const timers = new Set(), cancelTimer = global.clearTimeout;
    try {
        global.setTimeout = (fn, ms, ...args) => {
            if (ms !== 2000 || fn.toString().indexOf('observeFlap') < 0) return schedule(fn, ms, ...args);
            timers.add(fn);
            return fn;
        };
        global.clearTimeout = handle => { if (!timers.delete(handle)) cancelTimer(handle); };
        async function tick() {
            assert.strictEqual(timers.size, 1);
            const next = timers.values().next().value;
            timers.delete(next);
            next();
            await settle();
        }
        condition(10);
        condition(10);
        await settle();
        assert.strictEqual(observations, 1);
        assert.strictEqual(background.exhaust.lastDrive, true);
        assert.strictEqual(background.check.model.vehicle.flap, 'UNKNOWN', 'cold-start OEM opening stays grey');
        assert.strictEqual(background.exhaust.requested, false);
        assert.deepStrictEqual(sent, [], 'a positive sample does not send OPEN');
        const ui = background.exhaust.changeUI;
        let refreshes = 0;
        background.exhaust.changeUI = () => { refreshes++; };
        await tick();
        assert.strictEqual(observations, 2);
        assert.strictEqual(background.exhaust.lastDrive, false, 'OEM cold-start closure');
        assert.strictEqual(refreshes, 0, 'a changed OEM sample must not wake CID menus');
        await tick();
        background.exhaust.changeUI = ui;
        assert.strictEqual(refreshes, 0, 'unchanged feedback skips display work');
        assert.strictEqual(observations, 3);
        assert.deepStrictEqual(sent, []);
        hu.settings.set('exhaustEnabled', false);
        await settle();
        assert.strictEqual(timers.size, 0);
        assert.strictEqual(background.check.model.vehicle.flap, 'DISABLED');
        background.toggleExhaust();
        background.testVisible(true);
        await background.readFlap();
        background.previewIcon(1);
        assert.strictEqual(background.flapTest().preview, 0);
        background.testVisible(false);
        assert.strictEqual(observations, 3);
        assert.deepStrictEqual(sent, []);
        let release;
        holdSample = new Promise(resolve => { release = resolve; });
        hu.settings.set('exhaustEnabled', true);
        await settle();
        condition(10);
        assert.strictEqual(observations, 4);
        await tick();
        await tick();
        assert.strictEqual(observations, 4, 'skip both busy slots, no second probe');
        assert.strictEqual(timers.size, 1, 'keep only the next slot');
        release();
        await settle();
        assert.strictEqual(observations, 4, 'no catch-up when the slow read returns');
        holdSample = new Promise(resolve => { release = resolve; });
        await tick();
        assert.strictEqual(observations, 5, 'next free slot resumes exactly once');
        hu.settings.set('exhaustEnabled', false);
        release();
        await settle();
        holdSample = null;
        assert(invalidations > 0, 'session cleanup clears identification');
        assert.strictEqual(background.exhaust.lastDrive, null, 'ignore late result after OFF');
        assert.strictEqual(timers.size, 0);
        hu.settings.set('exhaustEnabled', true);
        await settle();
        assert.strictEqual(observations, 6);
        assert.strictEqual(timers.size, 1);
        const stale = timers.values().next().value;
        hu.settings.set('cluster', false);
        assert.strictEqual(timers.size, 0);
        stale();
        assert.strictEqual(observations, 6);
        hu.settings.set('cluster', true);
        await settle();
        assert.strictEqual(observations, 7);
        assert.strictEqual(timers.size, 1);
        console.log('PASS OEM 2 s observation, busy slots skipped, cold-start closure, no writes, cluster OFF and restart');
    } finally {
        global.setTimeout = schedule;
        global.clearTimeout = cancelTimer;
    }
    // Use the existing VI fixture, independently of the other HUD tiles.
    selection({ statusGearSelectionDrive: 'P' });
    vi.handlers.statusGearboxDrive({ statusActualStageDrive: 'P' });
    // Calibration must be the only extra HUD image, and is valid only in P.
    const hudBox = () => Array.from(hud.layers.values()).find((l) => l.iw === l.w && l.ih === l.h && l.w > 300);
    assert.strictEqual(hu.settings.get('hudBoxPreview'), false);
    hu.settings.set('hudBoxPreview', true);
    await settle();
    hud = clients[clients.length - 1];
    assert(!hud.closed);
    if (!hud.ready) hud.hello();
    assert.deepStrictEqual(['X', 'Y', 'Width', 'Height'].map(k => hu.settings.get('hudBox' + k)),
        [230, 123, 330, 170]);
    const box = hudBox();
    assert(box && box.visible !== false && box.exclusive === false);
    assert.deepStrictEqual([box.x, box.y, box.w, box.h], [350, 210, 330, 170]);
    assert(box.yield && !box.contend && !box.guide_hold);
    assert.strictEqual(box.outline.length, 330 * 170 * 4);
    assert.strictEqual(box.outline.readUInt32LE(0), 0xffffffff);
    assert.strictEqual(box.outline.readUInt32LE(4 * (330 + 1)), 0, 'interior must be transparent');
    assert.strictEqual(box.outline.readUInt32LE(box.outline.length - 4), 0xffffffff);
    const countBefore = count('hud');
    hu.settings.set('hudBoxX', 34);
    hu.settings.set('hudBoxY', 80);
    assert.strictEqual(hudBox(), box);
    assert.deepStrictEqual([box.x, box.y], [154, 180]);
    assert.strictEqual(count('hud'), countBefore);
    hu.settings.set('hudBoxWidth', 560);
    hu.settings.set('hudBoxHeight', 280);
    assert.deepStrictEqual([hudBox().x, hudBox().y, hudBox().w, hudBox().h], [120, 100, 560, 280]);
    assert.strictEqual(overlay(560).length, 1);
    assert.strictEqual(count('hud'), countBefore + 2);
    hu.settings.set('hudBoxPreview', false);
    assert(!hudBox(), 'OFF must release the preview');
    assert.strictEqual(hu.settings.get('hudBoxTbtPreview'), false);
    hu.settings.set('hudBoxTbtPreview', true);
    await settle();
    hud = clients[clients.length - 1];
    if (!hud.ready) hud.hello();
    const mock = hudBox();
    assert(mock && mock.yield && !mock.exclusive && !mock.guide_hold && !mock.contend);
    assert.deepStrictEqual([mock.x, mock.y, mock.w, mock.h], [120, 100, 560, 280]);
    assert.strictEqual(mock.outline.length, 560 * 280 * 4);
    assert.strictEqual(mock.outline[3], 0);
    hu.settings.set('hudBoxWidth', 330);
    hu.settings.set('hudBoxHeight', 157);
    hu.settings.set('hudBoxX', 23);
    hu.settings.set('hudBoxY', 123);
    const positioned = hudBox();
    assert.deepStrictEqual([positioned.x, positioned.y, positioned.w, positioned.h], [143, 223, 330, 157]);
    assert.strictEqual(positioned.outline.length, 330 * 157 * 4);
    const initialFrame = count('hud');
    vi.handlers.statusGearboxDrive({ statusActualStageDrive: 'P' });
    assert.strictEqual(count('hud'), initialFrame, 'same parked state never uploads twice');
    hu.settings.set('hudBoxDin', '500');
    hu.settings.set('hudBoxStreet', 'kr700');
    hu.settings.set('hudBoxHangul', true);
    await delay(480);
    assert.strictEqual(hudBox(), positioned, 'font changes reuse the same image layer');
    assert.strictEqual(positioned.writes, 2, 'burst of changes uploads one frame');
    assert(positioned.outline.some((b, i) => i < 22 * 330 * 4 && i % 4 === 3 && b > 0));
    // Inspect only the next icon, excluding any overlapping distance pixels.
    const arrowAlpha = () => {
        let peak = 0;
        const x0 = hu.settings.get('hudTbtArrowX'), y0 = hu.settings.get('hudTbtArrowY');
        const right = Math.min(x0 + hu.settings.get('hudTbtArrowW'), hu.settings.get('hudTbtNextDistX'));
        for (let y = y0; y < y0 + hu.settings.get('hudTbtArrowH'); y++) {
            for (let x = x0; x < right; x++) peak = Math.max(peak, hudBox().outline[(y * 330 + x) * 4 + 3]);
        }
        return peak;
    };
    for (const percent of [100, 40, 0, 65]) {
        hu.settings.set('hudTbtArrowOpacity', percent);
        assert.strictEqual(arrowAlpha(), Math.round(255 * percent / 100), 'next turn opacity ' + percent);
    }
    const beforeTemplate = Buffer.from(hudBox().outline);
    hu.settings.set('hudTbtTemplate', 'km');
    await delay(450);
    assert.strictEqual(hudBox(), positioned);
    assert(!beforeTemplate.equals(hudBox().outline));
    const kmFrame = Buffer.from(hudBox().outline);
    hu.settings.set('hudTbtTemplate', 'm');
    await delay(450);
    assert(!kmFrame.equals(hudBox().outline));
    hu.settings.set('hudTbtTemplate', 'json');
    await delay(450);
    assert(beforeTemplate.equals(hudBox().outline));
    console.log('PASS HUD preview selects both templates in place and restores the original');
    hu.settings.set('hudTbtCount', '20');
    guidance('ACTIVE');
    assert(!hu.settings.get('hudBoxTbtPreview') && !hudBox(), 'guidance preempts scheduled mock');
    guidance('INACTIVE');
    await delay(430);
    assert(!hudBox(), 'route end cannot replay the mock');
    hu.settings.set('hudTbtEnabled', true);
    await settle();
    const liveNav = only('NAV');
    const names = require(path.join(js, 'camera')).names;
    const routeName = services.find(s => s.id === 'NAV').fields[0];
    const activeRoute = liveNav.handlers[routeName];
    const notify = liveNav.handlers[names.dart];
    const instruction = (direction, m) => ({ [names.cell]: { intersection: {
        direction, formattedDistance: { unit: 'METER', distance: String(m) },
        description: { elements: [{ text: '한강대로' }] }
    } } });
    assert(notify && activeRoute, 'HUD only shares the Guidance owner');
    activeRoute('INACTIVE');
    notify(instruction('LEFT', 120));
    assert(!hudBox());
    activeRoute('ACTIVE');
    assert(!hudBox(), 'no template on guidance state alone');
    notify(instruction('LEFT', 120));
    await settle();
    hud = clients[clients.length - 1];
    if (!hud.ready) hud.hello();
    let liveTurn = hudBox();
    assert.deepStrictEqual([liveTurn.x, liveTurn.y, liveTurn.w, liveTurn.h], [143, 223, 330, 157]);
    assert(liveTurn && liveTurn.yield && !liveTurn.exclusive, 'live native turn after BMW notification');
    if (process.env.DRIVE_MODE_FRAMES) {
        fs.writeFileSync(path.join(process.env.DRIVE_MODE_FRAMES, 'tbt-live-left.rgba'), liveTurn.outline);
    }
    const { lanes, provider } = require(path.join(js, 'services'));
    const road = liveNav.handlers[lanes];
    const projected = only('LANES').handlers[lanes];
    assert(road && projected && liveNav.handlers[provider]);
    const row = { lanes: [
        { otherDirections: ['LEFT'] },
        { directionsToFollow: ['STRAIGHT_ON', 'SLIGHT_LEFT'], isHighlighted: true },
        { directionsToFollow: ['UTURN_RIGHT'], otherDirections: ['RIGHT'], isHighlighted: true }
    ], laneMarkers: [1, 2, 2, 1], recommendedCarPositionLaneIndex: 1 };
    const laneSample = { rows: [row, {
        lanes: [
            {otherDirections:['LEFT']},
            {directionsToFollow:['LEFT', 'UTURN_LEFT'], isHighlighted:true},
            {directionsToFollow:['STRAIGHT_ON'], isHighlighted:true},
            {otherDirections:['RIGHT','STRAIGHT_ON']}
        ], laneMarkers:[1, 2, 2, 2, 1], recommendedCarPositionLaneIndex:1
    }] };
    const blankRoad = Buffer.from(liveTurn.outline);
    const writes = liveTurn.writes;
    liveNav.handlers[provider]('NONE');
    projected(laneSample);
    road(laneSample);
    await delay(450);
    assert.strictEqual(liveTurn.writes, writes + 1, 'live lane-only RX produces one new HUD frame');
    assert(!blankRoad.equals(liveTurn.outline));
    if (process.env.DRIVE_MODE_FRAMES) {
        fs.writeFileSync(path.join(process.env.DRIVE_MODE_FRAMES, 'tbt-live-lanes.rgba'), liveTurn.outline);
    }
    road(laneSample);
    await delay(450);
    assert.strictEqual(liveTurn.writes, writes + 1, 'same rows keep the previous HUD texture');
    road({ rows: [] });
    await delay(450);
    assert(blankRoad.equals(liveTurn.outline), 'explicit empty lanes preserve the live maneuver');
    console.log('PASS actual HUD subscription -> two lane tiles -> same turn no upload -> empty rows');
    const appRoute = only('CP').handlers[services.find(x => x.id === 'CP').fields[0]];
    activeRoute('INACTIVE');
    assert(!hudBox());
    liveNav.handlers[provider]('CAR_PLAY');
    appRoute(true);
    notify(instruction('LEFT', 120));
    await settle();
    hud = clients[clients.length - 1];
    if (!hud.ready) hud.hello();
    const projectedTurn = hudBox();
    assert(projectedTurn, 'an explicit CarPlay route and real instruction activate Live');
    road(laneSample);
    await delay(430);
    assert(blankRoad.equals(projectedTurn.outline), 'native rows must not leak onto a projected route');
    projected(laneSample);
    await delay(430);
    assert(!blankRoad.equals(projectedTurn.outline), 'projected lanes reach HUD');
    appRoute(false);
    assert(!hudBox(), 'provider alone cannot retain the turn');
    projected(laneSample);
    liveNav.handlers[provider]('NONE');
    activeRoute('ACTIVE');
    notify(instruction('LEFT', 120));
    await settle();
    hud = clients[clients.length - 1];
    if (!hud.ready) hud.hello();
    liveTurn = hudBox();
    assert(blankRoad.equals(liveTurn.outline));
    console.log('PASS CP guidance while native idle, mixed-source rejection, return to native without stale rows');
    const firstCount = liveTurn.writes;
    notify(instruction('LEFT', 120));
    await delay(430);
    assert.strictEqual(liveTurn.writes, firstCount);
    notify(instruction('RIGHT', 45));
    await delay(430);
    assert.strictEqual(hudBox(), liveTurn);
    assert.strictEqual(liveTurn.writes, firstCount + 1);
    if (process.env.DRIVE_MODE_FRAMES) {
        fs.writeFileSync(path.join(process.env.DRIVE_MODE_FRAMES, 'tbt-live-right.rgba'), liveTurn.outline);
    }
    notify(instruction('NONE', 30));
    await delay(280);
    assert.strictEqual(liveTurn.writes, firstCount + 2);
    if (process.env.DRIVE_MODE_FRAMES) {
        fs.writeFileSync(path.join(process.env.DRIVE_MODE_FRAMES, 'tbt-live-fallback.rgba'), liveTurn.outline);
    }
    activeRoute('INACTIVE');
    assert(!hudBox(), 'release live turn on route end');
    notify(instruction('LEFT', 99));
    await delay(230);
    assert(!hudBox(), 'late turn cannot restore retired route');
    activeRoute('ACTIVE');
    notify(instruction('STRAIGHT_ON', 85));
    await settle();
    hud = clients[clients.length - 1];
    if (!hud.ready) hud.hello();
    assert(hudBox());
    activeRoute('INACTIVE');
    assert(!hudBox(), 'route cannot outlive navigation');
    activeRoute('ACTIVE');
    notify(instruction('LEFT', 75));
    await settle();
    hud = clients[clients.length - 1];
    if (!hud.ready) hud.hello();
    assert(hudBox());
    notify(instruction('LEFT', 74));
    hu.settings.set('hudTbtEnabled', false);
    assert(!hudBox(), 'Live OFF clears the pending frame');
    await delay(440);
    assert(!hudBox(), 'stopped scheduler cannot resurrect HUD');
    only('NAV').handlers[routeName]('INACTIVE');
    await settle();
    console.log('PASS Live HUD Guidance + Dart, changes, fallback, cancel and late callback');
    hu.settings.set('hudBoxTbtPreview', true);
    await settle();
    hud = clients[clients.length - 1];
    if (!hud.ready) hud.hello();
    assert(hudBox(), 'explicit P re-arm');
    const priorMode = hu.settings.get('hud');
    hu.settings.set('hudTbtLane1X', 3);
    hu.settings.set('hud', false);
    assert(!hu.settings.get('hudBoxTbtPreview') && !hudBox(), 'HUD OFF clears TBT immediately');
    await settle();
    assert(hud.closed, 'HUD OFF returns the connection while preview was active');
    {
        // M-only follows the BMW selector, even when the CID is not visible.
        const selection = require(path.join(js, 'hud_view'));
        hu.settings.set('hudMOnly', true);
        hu.settings.set('hud', true);
        await flushView();
        hu.settings.set('hudModePreview', 'sport');
        const view = only('VIEW');
        const select = (code) => view.handlers.statusHUDSelection({ [selection.member]: code });
        assert.deepStrictEqual(view.reads, ['statusHUDSelection']);
        async function flushView() {
            await settle();
            for (const client of clients) {
                if (!client.closed && !client.ready) client.hello();
            }
            await settle();
        }
        const content = () => clients.filter(c => !c.closed && Array.from(c.layers.values()).some(x => x.target === 'hud'));
        assert.strictEqual(content().length, 0, 'unknown selection cannot own HUD');
        select({ name: 'BEDIENUNG_RADIOBUTTON_M_ANSICHT' });
        await flushView();
        const mClient = content()[0];
        assert(mClient && !mClient.closed, 'M view opens HUD');
        select(6);
        select(3);
        await flushView();
        assert.deepStrictEqual(content(), [mClient]);
        select(1);
        await flushView();
        assert(mClient.closed && !content().length, 'BMW standard view releases HUD');
        select(3);
        await flushView();
        assert.strictEqual(content().length, 1);
        view.available(false);
        await flushView();
        assert(!content().length, 'lost selection releases HUD');
        view.available(true);
        await flushView();
        assert(!content().length, 'never replay a previous session');
        select(3);
        await flushView();
        assert.strictEqual(content().length, 1);
        hu.settings.set('hud', false);
        await flushView();
        assert(!content().length, 'master OFF wins over M');
        assert.strictEqual(hu.settings.get('hudMOnly'), true);
        select(1);
        select(3);
        await flushView();
        assert(!content().length, 'late M view cannot reactivate HUD while master is OFF');
        hu.settings.set('hudModePreview', 'off');
        hu.settings.set('hudMOnly', false);
        await flushView();
        console.log('PASS M-only HUD selection, disconnect, session validity and master OFF');
    }
    hu.settings.set('hud', priorMode);
    await delay(450);
    assert(!hudBox(), 'HUD ON cannot replay a scheduled frame from before OFF');
    hu.settings.set('hudTbtLane1X', 0);
    hu.settings.set('hudBoxTbtPreview', true);
    await settle();
    hud = clients[clients.length - 1];
    if (!hud.ready) hud.hello();
    assert(hudBox(), 'fresh preview after master ON');
    console.log('PASS route change and HUD OFF release TBT and cancel pending uploads');
    hu.settings.set('hudBoxHangul', false);
    vi.handlers.statusGearboxDrive({ statusActualStageDrive: 'R' });
    assert(!hu.settings.get('hudBoxTbtPreview') && !hudBox(), 'cancel mock on leaving P');
    hu.settings.set('hudBoxTbtPreview', true);
    assert(!hu.settings.get('hudBoxTbtPreview') && !hudBox(), 'no mock in R');
    vi.handlers.statusGearboxDrive({ statusActualStageDrive: 'P' });
    assert(!hudBox(), 'no implicit re-arm on P');
    console.log('PASS TBT mock in P: geometry, upload deduplication, text, P loss and R denial');

    hu.settings.set('hudBoxPreview', true);
    hud = clients[clients.length - 1];
    assert(!hud.closed);
    if (!hud.ready) hud.hello();
    assert(hudBox());
    vi.handlers.statusGearboxDrive({ statusActualStageDrive: 'R' });
    assert(!hu.settings.get('hudBoxPreview') && !hudBox(), 'leaving P cancels the box');
    hu.settings.set('hudBoxPreview', true);
    assert(!hu.settings.get('hudBoxPreview') && !hudBox(), 'R cannot arm a preview');
    console.log('PASS HUD box P activation, move without upload, bounds, resize and independent OFF');
    // A direct tap must not require any diagnostic page, P or a stored grant.
    vi.handlers.statusGearboxDrive({ statusActualStageDrive: 'D', statusActualGearDrive: 'G2' });
    background.toggleExhaust();
    await settle();
    assert.strictEqual(background.exhaust.confirmed, 'OPEN');
    assert.strictEqual(background.check.model.vehicle.flap, 'OPEN', 'verified override is white');
    assert.deepStrictEqual(sent, ['OPEN']);
    assert(background.flapHistory().some((row) => row[1].includes('switch ON')));
    background.toggleExhaust();
    assert.strictEqual(background.check.model.vehicle.flap, 'UNKNOWN', 'grey before OEM reply');
    await settle();
    assert.strictEqual(background.exhaust.confirmed, 'OEM');
    assert.strictEqual(background.check.model.vehicle.flap, 'UNKNOWN', 'OEM stays grey');
    assert(background.flapHistory()[4][1].includes('OEM ACK'));
    assert.deepStrictEqual(sent.splice(0), ['OPEN', 'OEM']);
    console.log('PASS OEM hand-back in D without selector movement');
    background.toggleExhaust();
    await settle();
    hu.settings.set('exhaustEnabled', false);
    await settle();
    assert.strictEqual(background.check.model.vehicle.flap, 'DISABLED');
    assert.strictEqual(hu.settings.get('exhaustFlap'), false);
    hu.settings.set('exhaustEnabled', true);
    await settle();
    assert.deepStrictEqual(sent.splice(0), ['OPEN', 'OEM'], 'disabling hands back once, enabling cannot reopen');
    background.toggleExhaust();
    await settle();
    console.log('PASS direct ON, D OPEN and OEM, repeated toggle without a test session');
    assert.strictEqual(hu.settings.get('exhaustFlap'), true);
    assert.strictEqual(background.exhaust.confirmed, 'OPEN');
    power(0);
    power(0);
    await settle();
    assert.deepStrictEqual(sent, ['OPEN', 'OEM']);
    assert.strictEqual(hu.settings.get('exhaustFlap'), false);
    assert.strictEqual(background.exhaust.confirmed, 'UNKNOWN');
    assert.strictEqual(background.check.model.vehicle.flap, 'UNKNOWN', 'no white icon after ignition loss');
    assert(clients.every((r) => r.closed && !r.layers.size));
    assert(peers.every((p) => p.closed));
    power(99);
    power(100);
    await delay(65);
    const restored = only('FES');
    assert.deepStrictEqual(sent, ['OPEN', 'OEM']);
    assert.strictEqual(background.exhaust.confirmed, 'UNKNOWN');
    assert.notStrictEqual(restored, fes);
    assert.strictEqual(restored.count, 1);
    assert.strictEqual(watches.length, 2);
    let fresh = clients.filter((r) => !r.closed);
    assert.strictEqual(fresh.length, 1);
    fresh.forEach((r) => r.hello());
    const checkpoint = frames.length;
    old(mode(1));
    fes.handlers[field](mode(1));
    await settle();
    assert.strictEqual(frames.length, checkpoint);
    assert(!Array.from(fresh[0].layers.values()).some((l) => l.iw === 98));
    restored.reply(mode(7));
    await settle();
    await settle();
    fresh = clients.filter((r) => !r.closed);
    fresh[1].hello();
    assert.strictEqual(count('hud') > 1, true);
    assert.strictEqual(fresh[1].layers.size, 1);
    assert(fresh[0].layers.size > 0);
    assert.strictEqual(frames.slice(checkpoint).filter((t) => t === 'hud').length, 1);
    console.log('PASS sleep -> wake, stale getter and callback discarded; new getter without driving input');

    const priorReads = observations;
    condition(12);
    assert.strictEqual(background.exhaust.lastDrive, null);
    condition(5);
    await settle();
    assert(!current('FES').length);
    condition(8);
    await delay(50);
    const awake = only('FES');
    awake.reply(mode(1));
    await settle();
    assert.strictEqual(clients.filter((c) => !c.closed).length, 0);
    condition(10);
    condition(10);
    await delay(50);
    assert.strictEqual(observations, priorReads + 1, 'one read despite repeated ready notifications');
    assert.strictEqual(background.exhaust.lastDrive, false);
    assert.strictEqual(background.exhaust.requested, false);
    console.log('PASS ignition sample restored without taking over, reset on OFF, deduped restart');
    const outputs = clients.filter((c) => !c.closed);

    assert.strictEqual(outputs.length, 2);
    outputs.forEach((r) => r.hello());
    assert.strictEqual(awake.reads.length, 1);
    assert.strictEqual(awake.count, 1);
    const hudOutput = outputs.find((c) => Array.from(c.layers.values()).some((box) => box.target === 'hud'));
    assert(hudOutput && hudOutput.layers.size === 1);
    assert(outputs.every((r) => r.layers.size > 0));
    // A silent notifier can be refreshed once, only with an exact token.
    const silent = only('VI');
    const key = 'statusGearboxDrive';
    const replaced = silent.handlers[key];
    await delay(3150);
    assert.strictEqual(silent.count, 4);
    assert.strictEqual(silent.reads.length, 0);
    assert.notStrictEqual(silent.handlers[key], replaced);
    const beforeRecovery = frames.length;
    replaced({ statusActualStageDrive: 'P' });
    assert.strictEqual(frames.length, beforeRecovery);
    silent.handlers[key]({ statusActualStageDrive: 'R' });
    assert(!Array.from(hudOutput.layers.values()).some((v) => v.iw === 98 && v.visible !== false));
    const afterMap = frames.length;
    await delay(530);
    assert(frames.length > afterMap);
    console.log('PASS bounded silent notifier recovery, old token discarded, no synthetic position');
    assert.deepStrictEqual([hu.settings.get('cluster'), hu.settings.get('hud'), hu.settings.get('hudX')], [true, true, 67]);
    console.log('PASS ignition end -> starting -> ready, no new overlay during switch-on, settings intact');
    // HUD-only, no MAP, no RPM gate, no diagnostic page.
    hu.settings.set('hudShiftEnabled', false);
    hu.settings.set('cluster', false);
    await delay(40);
    hu.settings.set('hudGearEnabled', true);
    await delay(55);
    const positionOnly = only('VI');
    assert(!current('MD').length && !current('RPM').length);
    positionOnly.handlers.statusGearboxDrive({ statusActualStageDrive: 'R' });
    const carHud = clients.filter((r) => !r.closed && Array.from(r.layers.values()).some((v) => v.target === 'hud'));
    assert.strictEqual(carHud.length, 1);
    const output = carHud[0];
    if (!output.ready) output.hello();
    const hasHudImage = (w) => Array.from(output.layers.values()).some((v) => v.visible !== false && v.iw === w);
    await delay(520);
    assert(hasHudImage(98), 'HUD-only R without FES colour or shift light');
    hu.settings.set('hudDriveLogicEnabled', true);
    await delay(50);
    assert.strictEqual(only('VI'), positionOnly);
    const programOnly = only('MD');
    const stageOnly = () => programOnly.handlers.dataDisplayGearbox({ [program]: 'DUNKELSCHALTUNG', [logic]: '_1' });
    stageOnly();
    assert(hasHudImage(98) && !hasHudImage(34), 'R overrides MD');
    positionOnly.handlers.statusGearboxDrive({ statusActualStageDrive: 'D', statusActualGearDrive: 'G2' });
    assert(!hasHudImage(98) && hasHudImage(34));
    positionOnly.handlers.statusGearboxDrive({ statusActualStageDrive: 'DUNKELSCHALTUNG' });
    assert(!hasHudImage(98) && !hasHudImage(34), 'no fabricated stage');
    positionOnly.handlers.statusGearboxDrive({ statusActualStageDrive: 'P' });
    hu.settings.set('hudDriveLogicPreview', true);
    assert(hasHudImage(34));
    positionOnly.handlers.statusGearboxDrive({ statusActualStageDrive: 'N' });
    assert(!hasHudImage(98));
    await delay(520);
    assert(!hu.settings.get('hudDriveLogicPreview') && hasHudImage(98) && !hasHudImage(34));
    for (const flag of ['hudGearPreview', 'hudDriveLogicPreview']) {
        hu.settings.set(flag, true);
        assert.strictEqual(hu.settings.get(flag), false, 'native N must reject a calibration request');
        assert(hasHudImage(98) && !hasHudImage(34), 'actual N only');
    }
    assert.strictEqual(current('VI').length, 1);
    assert.strictEqual(current('MD').length, 1);
    console.log('PASS HUD-only VI/MD, no extra RPM, position precedence, session cleanup');
    assert.strictEqual(current('NAV').length, 0, 'HUD alone needs no route reader');
    hu.settings.set('hud', false);
    await settle();
    assert(!current('NAV').length && clients.every((r) => r.closed));
    assert(!background.traceRows()[6][1].includes('list'));
    assert(background.traceRows().some((row) => row[1].includes('release')));
    const beforeLate = clients.length;
    output.hello();
    await settle();
    assert.strictEqual(clients.length, beforeLate);
    assert(!output.layers.size);
    assert(background.traceRows()[4][0].includes('OFF'));
    console.log('PASS master OFF releases HUD, late renderer callbacks are inert');
    hu.ctx.app.emit('shutdown');
    await settle();
    assert(watches.every((w) => w.closed));
    assert(peers.every((p) => p.closed));
    assert(logs.some((s) => s.includes('first=getter')));
    assert(logs.some((s) => s.includes('first=notification')));
    assert(logs.some((s) => s.includes('first frame queued')));
    if (process.env.DRIVE_MODE_FRAMES) {
        fs.writeFileSync(path.join(process.env.DRIVE_MODE_FRAMES, 'startup.log'), logs.join('\n') + '\n');
    }
}
test().then(() => process.exit(0), (e) => { console.error(e.stack); process.exit(1); });
