'use strict';

// Run after kit/tools/build.py taro_drive_mode. No BMW SDK or renderer process is loaded.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');
const EventEmitter = require('events');
const { headUnit } = require('./hu-stub');

const base = path.resolve(__dirname, '../..');
const stage = path.join(base, 'dist/taro_drive_mode');
const js = path.join(stage, 'source/javascript');
const { decode, iface, field, member } = require(path.join(js, 'mode'));
const { layout, coordinate, normalize } = require(path.join(js, 'layout'));
const { Hud } = require(path.join(js, 'hud'));
const { Panel, icons, loadIcons } = require(path.join(js, 'panel'));
const tiles = loadIcons();
const panelFrames = [];
const hudFrames = [];
const readGear = require(path.join(js, 'binary'))('gear');
const modePixels = key => readGear('hud_mode_' + key + '.rgba').toString('hex');
const creates = [];
const moves = [];
const unit = require(path.join(base, 'apps/taro_drive_mode/app.json'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taro-mode-'));
process.env.HUD_CLUSTER_SOCKET = path.join(tmp, 'render.sock');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function enums() {
    const labels = {
        1: 'SPORT', 2: 'SPORT+', 3: 'SPORT INDIVIDUAL', 4: 'COMFORT', 5: 'COMFORT+', 6: 'COMFORT INDIVIDUAL',
        7: 'ECO PRO', 8: 'ECO PRO+', 9: 'ECO PRO INDIVIDUAL', 10: 'ADAPTIVE',
        15: 'PHEV SPORT', 16: 'PHEV SPORT INDIVIDUAL', 17: 'HYBRID', 18: 'HYBRID ECO', 19: 'HYBRID COMFORT',
        20: 'ELECTRIC', 21: 'ELECTRIC INDIVIDUAL', 22: 'BATTERY CONTROL', 23: 'PHEV SPORT+', 28: 'BOOST',
    };
    Object.keys(labels).forEach((code) => {
        [Number(code), code].forEach((v) => {
            assert.strictEqual(decode(v).value, labels[code]);
            assert.strictEqual(decode(v).raw, v);
            assert.strictEqual(decode(v).code, Number(code));
            assert.strictEqual(decode(decode(v).name).value, labels[code]);
        });
    });
    const strings = require(path.join(base, 'apps/live_data/signals')).ITEMS.mode;
    const known = Object.keys(strings.e).filter((s) => /^[A-Z]/.test(s));
    assert.strictEqual(known.length, 3);
    known.forEach((s) => assert.strictEqual(decode(s).value, strings.e[s].toUpperCase().replace(' PLUS', '+')));
    ['SPORT_INDIVIDUAL', 'ECO_PRO_INDIVIDUAL', 'ADAPTIVE', 'SPORT+', 'COMFORT'].forEach((v) => {
        assert.strictEqual(decode(v).value, v.replace(/_/g, ' '));
    });
    [undefined, null, false, {}, [], [4], 0, 61, 62, 63, 11, 2.1, NaN, Infinity, '', 'SPORT_OTHER', 'BOOSTED', 'toString'].forEach((x) => {
        assert.strictEqual(decode(x).value, null);
    });
    const probes = require(path.join(js, 'drive_probe')).sources;
    const fes = { [field]: 'rs' };
    probes.find(s => s.id === 'FES').fields.forEach(k => { fes[k] = 'rs'; });
    assert.deepStrictEqual(unit.signals[iface], fes);
    for (const spec of probes) {
        for (const name of spec.fields) assert(['rs', 's'].includes(unit.signals[spec.iface][name]));
    }
    for (const def of require(path.join(js, 'services')).services) {
        const spec = unit.signals[def.iface];
        assert(spec._optional);
        const keys = def.id === 'MD' ? def.fields.concat('statusActivationMIKO', 'operationModeButtons', probes.find(s => s.id === 'MD').fields) : def.fields;
        assert.deepStrictEqual(Object.keys(spec).filter((k) => !k.startsWith('_')), keys);
        assert.deepStrictEqual(keys.map((k) => spec[k]), def.id === 'PT' ? ['s'] : ['s', 'rs', 'rs', 's', 'rs', 'rs', 'rs']);
    }
    console.log('enum, raw, malformed, read-only FES and gearbox bindings OK');
}

const connections = new Set();
let frames = 0;
const layers = new Map();
let advertised = 'panel:1920x720,map:1088x480,hud:800x480';
const server = net.createServer((sock) => {
    connections.add(sock);
    let buf = Buffer.alloc(0);
    let current;
    const refs = new Map();
    sock.on('error', () => {});
    sock.on('close', () => {
        connections.delete(sock);
        if (layers.get(current) === sock) layers.delete(current);
    });
    sock.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 5 && buf.length >= buf.readUInt32LE(0) + 4) {
            const len = buf.readUInt32LE(0) + 4;
            const packet = buf.slice(5, len);
            const type = buf[4];
            buf = buf.slice(len);
            if (type === 0x46) {
                frames++;
                assert(current);
                assert(packet.length > 14);
                if (current === 'map') {
                    const src = refs.get(packet.readUInt32LE(0));
                    assert.strictEqual(packet.length, 14 + 4 * src.iw * src.ih);
                    panelFrames.push(packet.slice(14));
                } else {
                    assert.strictEqual(packet.length, 14 + 36 * 4 * 4);
                    hudFrames.push(packet.slice(14).toString('hex'));
                }
                continue;
            }
            const m = JSON.parse(packet.toString('utf8'));
            if (m.op === 'hello') {
                const body = Buffer.from(JSON.stringify({ ev: 'hello', proto: 1, backend: 'id7',
                    targets: advertised }));
                const prefix = Buffer.alloc(5);
                prefix.writeUInt32LE(body.length + 1, 0);
                prefix[4] = 0x4a;
                sock.write(Buffer.concat([prefix, body]));
            } else if (m.op === 'layer') {
                assert(!current || current === m.target);
                assert(!refs.has(m.ref));
                refs.set(m.ref, m);
                if (m.target === 'map') sock.mapRefs = refs;
                assert(['hud', 'map'].includes(m.target));
                assert.strictEqual(m.kind, 'image');
                assert(m.w * m.h < 15000);
                creates.push(m);
                const exhaustIcon = m.target === 'map' && m.iw === 84 && m.ih === 72;
                if (exhaustIcon) {
                    assert.deepStrictEqual([m.x, m.y, m.w, m.h, m.opacity], [690, 395, 84, 72, 0.5]);
                } else if (m.target === 'map') {
                    assert(m.x >= 309 && m.x + m.w <= 631 && m.y >= 403 && m.y + m.h <= 460);
                } else {
                    assert.deepStrictEqual([m.w, m.iw, m.ih], [36, 36, 4]);
                    assert(m.x >= 0 && m.y >= 0 && m.h === 4);
                }
                const klass = m.target === 'hud' ? 'ambient' : 'overlay';
                assert.deepStrictEqual([m.class, m.z, m.opacity], [klass, m.target === 'map' ? -999 : -1000, exhaustIcon || (m.iw === 86 && m.opacity === 0.5) ? 0.5 : 1]);
                assert.strictEqual(m.exclusive, 0);
                assert.strictEqual(m.contend, 0);
                assert(!('own' in m) && !m.preload && !m.prewarm && !m.canvas);
                assert(m.yield && !m.guide_hold);
                current = m.target;
                layers.set(current, sock);
            } else if (m.op === 'set') {
                if (current === 'map') Object.assign(refs.get(m.ref), m);
                moves.push({ target: current, ...m });
            } else if (m.op === 'drop') {
                assert(refs.delete(m.ref));
                if (refs.size) continue;
                layers.delete(current);
                current = null;
            }
        }
    });
});

async function expect(targets) {
    for (let i = 0; i < 160; i++) {
        if (Array.from(layers.keys()).sort().join(',') === targets && connections.size === layers.size) return;
        await delay(25);
    }
    assert.fail('wanted [' + targets + '], got [' + Array.from(layers.keys()) + '], sockets ' + connections.size);
}

// The stub has no MGU daemon. Disable its recurring socket search.
process.env.MGU_RENDERER = 'software';
const watches = [];
function start(dir = tmp) {
    const host = headUnit(stage, { dataDir: dir, live: true, image: async (name, cv) => {
        if (name === 'MAIN_GFX') host.frame = cv;
    } });
    host.ctx.app = new EventEmitter();
    host.ctx.signals.watch = async (i, instance, fields) => {
        assert.strictEqual(i, iface);
        assert.strictEqual(instance, '1');
        assert.deepStrictEqual(Object.keys(fields), [field]);
        const sub = { available: true, send: fields[field], stops: 0, shutdown() { this.stops++; } };
        watches.push(sub);
        return sub;
    };
    delete require.cache[path.join(js, 'app.js')];
    host.ctx.ui.onVisible((name, visible) => {
        if (name === 'ROOT' && visible && !host.enteredDeveloper) {
            host.enteredDeveloper = true;
            host.ui.comp('MD_DEVELOPER').emit('action', {});
        }
    });
    host.start();
    return host;
}

async function run() {
    enums();
    const idle = new Hud({ warn() {} }, {});
    for (const n of [10, 61, null]) idle.update(decode(n));
    assert.strictEqual(idle.cache.size, 0);
    assert.strictEqual(idle.client, null);
    assert.strictEqual(idle.ref, 0);
    idle.dispose();
    const blocked = new Panel({ warn() {} }, { get: () => undefined });
    blocked.client = {
        targets: 'panel:800x480', backend: 'id7',
        image() { assert.fail('must not draw on an unconfirmed panel size'); },
        close() {}, removeAllListeners() {},
    };
    blocked.draw();
    blocked.client.targets = 'panel:1920x720,map:874x749';
    blocked.target = 'map';
    blocked.viewport = layout.map.size;
    blocked.draw();
    assert.strictEqual(blocked.ref, 0);
    blocked.dispose();
    assert.strictEqual(blocked.detail.sprites, null);
    const expected = { 1: 'sport', 2: 'sport_plus', 3: 'sport_individual', 4: 'comfort', 5: 'comfort', 6: 'comfort',
        7: 'eco', 8: 'eco', 9: 'eco', 15: 'sport', 16: 'sport_individual', 18: 'eco', 19: 'comfort', 23: 'sport_plus' };
    for (let n = 0; n < 64; n++) {
        assert.strictEqual(icons[decode(n).name], expected[n]);
        assert.strictEqual(icons[decode(decode(n).name).name], expected[n]);
    }
    assert.strictEqual(tiles.size, 5);
    for (const tile of tiles.values()) {
        assert.strictEqual(tile.length, 9996);
        assert(tile.some((v, i) => i % 4 === 3 && v === 0));
        assert(tile.some((v, i) => i % 4 === 3 && v > 0));
    }
    const axes = {
        clusterX: [703, 700, 750], clusterY: [672, 625, 675],
        hudX: [58, -120, 149], hudY: [228, -97, 280],
    };
    const compact = unit.settings.filter((s) => s.group === 'Drive Mode Position');
    assert.deepStrictEqual(compact.map((s) => s.key), ['clusterCompactModeX', 'clusterCompactModeY']);
    const trims = unit.settings.filter((s) => s.group === 'Gear X Offset');
    assert.deepStrictEqual(trims.map(s => s.key), ['clusterGearNumberOffsetX', 'clusterGearModeOffsetX', 'clusterLogicOffsetX']);
    assert.deepStrictEqual(trims.map(s => s.default), [-3, -5, 0]);
    for (const field of compact.concat(trims)) axes[field.key] = [field.default, field.default - 50, field.default + 50];
    assert(!unit.settings.some((s) => s.group === 'Gear Position' || s.group === 'Gear Spacing'));
    const tuning = unit.settings.filter((s) => s.group === 'Drive Mode Spacing');
    assert.strictEqual(tuning.length, 7);
    for (const item of tuning) axes[item.key] = [item.default].concat(item.stepRange);
    assert.strictEqual(Object.keys(axes).length, 16);
    for (const spec of unit.settings) if (spec.sheetSteps) spec.steps = spec.sheetSteps;
    const saved = { hud: true, cluster: false, clusterX: 829, clusterY: 112, demo: 'on' };
    const settings = {
        get: (key) => saved[key], set: (key, value) => { saved[key] = value; },
        item: (key) => unit.settings.find((s) => s.key === key),
    };
    const confirmed = {
        clusterX: 703, clusterY: 672, clusterIconTextGap: 16,
        clusterBlockOverlap: 5, clusterBlockWidth: 86, clusterCompactTextX: 2,
        clusterCompactTextY: -4, hudX: 58, hudY: 228,
        hudDriveLogicX: -140, hudDriveLogicY: 26, hudCameraX: 2, hudCameraY: 253,
    };
    for (const key of Object.keys(confirmed)) {
        assert.strictEqual(unit.settings.filter((s) => s.key === key).length, 1);
        assert.strictEqual(settings.item(key).default, confirmed[key]);
    }
    const original = { clusterX: 725, clusterY: 650, clusterGearModeY: 0, clusterBottomBarY: 0, clusterGearNumberY: 0, clusterDrivelogicY: 0,
        clusterAutoDigitHeight: 33, autoGearDigitGap: 4, clusterIconTextGap: 4, clusterCompactTextX: 0,
        clusterCompactTextY: 0, hudX: 56, hudY: 228, hudThickness: 5 };
    Object.assign(original, { hudDriveLogicX: -130, hudDriveLogicY: 0, hudCameraX: 3, hudCameraY: 253 });
    const preserved = Object.assign({}, original);
    normalize(Object.assign({}, settings, {
        get: (key) => preserved[key], set: (key, value) => { preserved[key] = value; },
    }));
    for (const k of Object.keys(original)) assert.strictEqual(preserved[k], original[k], k);
    const assertFactory = (host) => {
        for (const k of Object.keys(confirmed)) assert.strictEqual(host.settings.get(k), confirmed[k], k);
    };
    normalize(settings);
    assert.deepStrictEqual([saved.hud, saved.cluster, saved.clusterX, saved.clusterY, saved.demo],
        [true, false, 703, 672, 'on']);
    for (const key of Object.keys(axes)) {
        const [origin, min, max] = axes[key];
        const spec = settings.item(key);
        assert.strictEqual(spec.default, origin);
        assert.deepStrictEqual(spec.steps, Array.from({ length: max - min + 1 }, (v, i) => min + i));
        for (const value of spec.steps) {
            saved[key] = value;
            assert.strictEqual(coordinate(settings, key), value);
        }
        for (const bad of [min - 1, max + (key === "hudX" ? 52 : 1), min + 0.5, NaN, Infinity, String(min), null]) {
            saved[key] = bad;
            normalize(settings);
            assert.strictEqual(saved[key], origin);
        }
    }
    const viewport = layout.hud.window;
    assert.deepStrictEqual(viewport, { x: 120, y: 100, width: 560, height: 280 });
    assert.strictEqual(layout.hud.width, 36);
    assert(!unit.settings.some((s) => s.key === 'hudWidth'));
    let writes = 0;
    settings.set = (k, v) => { writes++; saved[k] = v; };
    for (let x = 30; x <= 80; x++) {
        for (let y = 200; y <= 250; y++) {
            saved.hudX = x + 120;
            saved.hudY = y + 100;
            normalize(settings);
            assert.strictEqual(saved.hudX, x);
            assert.strictEqual(saved.hudY, y);
            const first = writes;
            normalize(settings);
            assert.strictEqual(writes, first);
            assert(x + 36 <= viewport.width && y <= viewport.height);
        }
    }
    for (const [x, y, dx, dy] of [[175, 227, 55, 227], [55, 327, 55, 227], [149, 351, 149, 228],
        [201, 299, 58, 228], ['176', 325.5, 58, 228], [undefined, undefined, 58, 228]]) {
        Object.assign(saved, { hudX: x, hudY: y, clusterX: 746, clusterY: 665, hudThickness: 4 });
        normalize(settings);
        assert.deepStrictEqual([saved.hudX, saved.hudY, saved.hudThickness, saved.clusterX, saved.clusterY],
            [dx, dy, 4, 746, 665]);
    }
    console.log('HUD visible window: 2601 absolute pairs migrated once, mixed and malformed axes OK');
    for (const key of ['eco', 'sport']) {
        const rgba = tiles.get(key);
        const colors = new Map();
        for (let i = 0; i < rgba.length; i += 4) {
            if (rgba[i + 3] !== 255) continue;
            const color = rgba.toString('hex', i, i + 4);
            colors.set(color, (colors.get(color) || 0) + 1);
        }
        assert.strictEqual(Array.from(colors).sort((a, b) => b[1] - a[1])[0][0],
            key === 'eco' ? '00a6e8ff' : 'd51000ff');
    }
    console.log('legacy settings, numeric ranges, invalid values and original icon colors OK');
    await new Promise((resolve) => server.listen(process.env.HUD_CLUSTER_SOCKET, resolve));
    const oldFile = path.join(tmp, 'legacy');
    fs.mkdirSync(oldFile);
    const file = path.join(oldFile, 'settings.json');
    fs.writeFileSync(file, JSON.stringify({
        hud: false, cluster: false, hudX: 175, hudY: 327, hudThickness: 4, clusterX: 749, clusterY: 670,
    }));
    for (let pass = 0; pass < 2; pass++) {
        const host = start(oldFile);
        await delay(130);
        const persisted = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.deepStrictEqual([persisted.hudX, persisted.hudY, persisted.hudThickness, persisted.clusterX, persisted.clusterY],
            [55, 227, 4, 749, 670]);
        assert(!host.settings.get('hud') && !host.settings.get('cluster'));
        await host.ui.close('MAIN');
        host.ctx.app.emit('shutdown');
    }
    console.log('0.1.3 settings.json -> 55,227 persisted on disk and unchanged after restart');
    let hu = start();
    assertFactory(hu);
    // Exercise the new defaults before selecting the compact-only fixture.
    function useCompact() {
        assert.strictEqual(hu.settings.get('clusterDetail'), true);
        assert.strictEqual(hu.settings.get('clusterCameraEnabled'), true);
        hu.settings.set('clusterDetail', false, 'user');
    }
    useCompact();
    async function capture(name) {
        await delay(300);
        assert(hu.frame, 'expected MAIN_GFX');
        const image = hu.frame.png();
        if (process.env.DRIVE_MODE_FRAMES) {
            fs.writeFileSync(path.join(process.env.DRIVE_MODE_FRAMES, 'fixture-' + name + '.png'), image);
        }
        return image;
    }
    async function press(id) {
        if (!hu.ui.isVisible('MAIN')) await hu.ui.open('MAIN');
        for (let n = 0; n < 40 && !(hu.display.pageTargets || []).length; n++) await delay(25);
        const targets = hu.display.pageTargets;
        assert.deepStrictEqual(targets.map((t) => t.key), ['hud', 'hudSettings', 'cluster', 'clusterSettings', 'exhaustFlap', 'check']);
        const key = id.toLowerCase();
        const before = hu.settings.get(key);
        if (key === 'hud') {
            assert.strictEqual(hu.settings.item(key).type, 'bool');
        }
        await targets.find((t) => t.key === key).run();
        await delay(50);
        const next = !before;
        assert.strictEqual(hu.settings.get(key), next);
    }
    await delay(100);
    assert.deepStrictEqual(hu.stack, ['ROOT', 'MAIN']);
    assert.strictEqual(hu.settings.get('hud'), false);
    assert.strictEqual(hu.settings.get('cluster'), false);
    assert.strictEqual(watches.length, 0);
    const built = path.join(stage, 'source/rhmiData/uiDescriptions/ID7');
    const xml = fs.readFileSync(path.join(built, 'application.xml'), 'utf8');
    const screens = JSON.parse(fs.readFileSync(path.join(built, 'uiDescription.json'))).containers;
    assert(xml.includes('dropDownMenu'));
    assert.strictEqual(Object.keys(screens).length, unit.screens.length);
    const native = Object.values(Object.values(screens).find(s => s.name === 'POSITION').components);
    for (const id of ['RESET_HUD', 'RESET_CLUSTER']) assert(native.some((c) => c.name === id));
    for (const key of Object.keys(axes)) {
        if (settings.item(key).hidden) continue;
        const component = native.find((c) => c.name === 'SET_' + key.toUpperCase());
        assert.strictEqual(component.type, 'dropDownMenu');
        assert.strictEqual(component.rows.length, settings.item(key).steps.length);
    }
    const rows = Object.values(Object.values(screens).find(s => s.name === 'MAIN').components).filter((c) => c.type !== 'title');
    assert.deepStrictEqual(rows.map((c) => c.name), ['MAIN_GFX']);
    assert.deepStrictEqual(unit.settings.slice(0, 2).map((s) => s.label), ['HUD Display Mode', 'Cluster Drive Mode']);
    function select(key, value) {
        if (settings.item(key).hidden) return hu.settings.set(key, value, 'app');
        const row = hu.settings.item(key).steps.indexOf(value);
        assert(row >= 0);
        hu.ui.comp('SET_' + key.toUpperCase()).emit('action', { row });
    }
    async function reset(group) {
        hu.ui.comp('RESET_' + group).emit('action', {});
        if (group === 'CLUSTER') {            await delay(10);            useCompact();        }
        await delay(100);
    }
    hu.settings.set('exhaustFlap', true, 'user');
    assert.strictEqual(hu.settings.get('exhaustFlap'), false, 'a settings write cannot enable a fixed-OFF build');
    const offScreen = await capture('exhaust-off');
    const toggle = () => hu.display.pageTargets.find((t) => t.key === 'exhaustFlap').run();
    await toggle();
    await delay(75);
    assert.strictEqual(hu.settings.get('exhaustFlap'), false);
    assert.strictEqual(watches.length, 0);
    assert(offScreen.equals(await capture('exhaust-fixed-off')), 'tap cannot leave fixed OFF');
    // Separate HU fixture for the positive CID states. No native code.
    const modulePath = path.join(js, 'menu');
    const menu = require(modulePath);
    let session;
    require.cache[require.resolve(modulePath)].exports = (ctx, drive) => {
        session = drive;
        menu(ctx, drive);
    };
    const preview = start(path.join(tmp, 'exhaust-preview'));
    await delay(100);
    require.cache[require.resolve(modulePath)].exports = menu;
    const savedHU = hu;
    hu = preview;
    session.exhaust.link = {
        async compatible() { return true; },
        async open() { return true; },
        async oem() { return true; },
    };
    // Simulate only the controller's response path in this off-car HU.
    session.toggleExhaust = () => session.exhaust.request(!session.exhaust.requested);
    await toggle();
    await delay(60);
    assert.strictEqual(session.exhaust.confirmed, 'OPEN');
    assert.strictEqual(hu.settings.get('exhaustFlap'), true);
    await capture('exhaust-open-mock');
    await toggle();
    await delay(60);
    assert.strictEqual(session.exhaust.confirmed, 'OEM');
    assert.strictEqual(hu.settings.get('exhaustFlap'), false);
    await capture('exhaust-oem-mock');
    hu.ctx.app.emit('shutdown');
    await hu.ui.close('MAIN');
    hu = savedHU;
    await press('HUD');
    const sub = watches[0];
    const emit = (v) => sub.send({ [member]: v });
    await expect('');
    emit(4);
    await delay(120);
    await expect('hud');
    const comfort = await capture('comfort');
    select('hudX', 30);
    select('hudY', 250);
    await delay(100);
    assert.strictEqual(creates.length, 1);
    assert.strictEqual(frames, 1);
    assert.deepStrictEqual(moves.map((m) => [m.x, m.y]), [[150, undefined], [undefined, 346]]);
    assert.strictEqual(hudFrames[0], modePixels('comfort'));
    await press('CLUSTER');
    await expect('hud,map');
    await delay(120);
    hu.settings.set('clusterY', 676, 'app');
    assert.strictEqual(hu.settings.get('clusterY'), 672);
    await delay(90);
    const first = layers.get('map');
    assert.deepStrictEqual([creates.find(m => m.target === 'map').x, creates.find(m => m.target === 'map').y], [309, 403]);
    assert.strictEqual(panelFrames[0].length, 62 * 57 * 4);
    for (const v of [4, 'COMFORT', 5, 6, 'COMFORT_INDIVIDUAL', 19]) emit(v);
    await delay(120);
    assert.strictEqual(frames, 7);
    select('clusterX', 750);
    select('clusterY', 675);
    await delay(100);
    assert.strictEqual(layers.get('map'), first);
    assert.strictEqual(moves.length, 2);
    assert.strictEqual(frames, 7);
    for (const raw of [1, 2, 3, 4, 7, 9, 10, 61]) {
        emit(raw);
        await expect(raw === 61 || raw === 10 ? '' : 'hud,map');
        const image = await capture(String(raw));
        assert(!image.equals(comfort));
        if (icons[decode(raw).name]) {
            const widths = { 1: 89, 2: 149, 3: 220, 4: 126, 7: 124, 9: 253 };
            const shown = Array.from(layers.get('map').mapRefs.values()).filter((m) => m.visible !== 0 && m.visible !== false);
            assert(shown.some((m) => m.iw === widths[raw] && m.ih === 36));
        }
    }
    assert.deepStrictEqual(hudFrames, ['comfort', 'sport', 'sport_plus', 'sport_individual', 'comfort', 'eco'].map(modePixels));
    assert.deepStrictEqual(creates.filter((m) => m.target === 'hud').map((m) => [m.x, m.y, m.w, m.h]),
        [[178, 324, 36, 4]]);
    emit(7);
    await expect('hud,map');
    await delay(100);
    const previous = layers.get('hud');
    const count = frames;
    for (const raw of [7, 8, 18, 'ECO PRO']) emit(raw);
    await delay(90);
    assert.strictEqual(frames, count);
    select('hudX', 80);
    select('hudY', 200);
    await delay(100);
    assert.strictEqual(frames, count);
    assert.deepStrictEqual(moves.filter((m) => m.target === 'hud').map((m) => [m.x, m.y]), [
        [150, undefined], [undefined, 346], [200, undefined], [undefined, 296]]);
    emit(1);
    await delay(100);
    emit('2');
    await delay(100);
    emit('SPORT_INDIVIDUAL');
    await delay(100);
    assert.strictEqual(frames, count + 9);
    assert.strictEqual(layers.get('hud'), previous);
    assert.strictEqual(hudFrames[hudFrames.length - 1], modePixels('sport_individual'));
    assert(panelFrames.slice(-5).some((f) => f.length === 220 * 36 * 4));
    assert.strictEqual(watches.length, 1);
    // CHECK is usable even with both optional configs absent. The subscription,
    // overlay sockets and renderer frame count must survive all diagnostic actions.
    const layerCount = frames, oldPanel = layers.get('map'), oldHud = layers.get('hud');
    await hu.ui.open('CHECK');
    for (const key of ['Signals', 'Freeze', 'Clear', 'Back']) {
        await delay(200);
        const target = hu.display.pageTargets.find((t) => t.key === key);
        assert(target, key);
        await target.run();
    }
    await delay(120);
    assert.strictEqual(frames, layerCount);
    assert.strictEqual(layers.get('map'), oldPanel);
    assert.strictEqual(layers.get('hud'), oldHud);
    assert.strictEqual(watches.length, 1);
    assert.strictEqual(sub.stops, 0);
    console.log('CHECK controls preserve HUD, cluster and the shared FES watch');
    await hu.ui.close('MAIN');
    await press('HUD');
    await expect('map');
    await press('HUD');
    await expect('hud,map');
    const n = panelFrames.length;
    layers.get('map').destroy();
    await delay(110);
    await expect('hud,map');
    await delay(100);
    assert.strictEqual(panelFrames.length, n + 6);
    assert(panelFrames.slice(-5).some((f) => f.length === 220 * 36 * 4));
    assert.deepStrictEqual([creates[creates.length - 6].x, creates[creates.length - 6].y], [309, 403]);
    // Toggle the native setting with both outputs active and the same drive mode.
    const originalHud = layers.get('hud');
    const tile = panelFrames.slice(-6).find((frame) => frame.length === 220 * 36 * 4);
    assert(tile);
    const toggleMap = () => hu.ui.comp('SET_CLUSTERICON').emit('action', {});
    assert.strictEqual(hu.settings.get('clusterIcon'), true);
    toggleMap();
    await expect('hud');
    toggleMap();
    await expect('hud,map');
    await capture('map');
    assert.strictEqual(layers.get('hud'), originalHud);
    assert(panelFrames.slice(-6).some((frame) => frame.equals(tile)));
    const mapFrames = frames;
    const mapMoves = moves.length;
    select('clusterX', 700);
    select('clusterY', 625);
    await delay(120);
    assert.strictEqual(frames, mapFrames);
    assert.strictEqual(moves.length, mapMoves);
    // A reconnect may advertise another layout or no map. Do not acquire
    // panel as a fallback. Only a later, supported hello may restore the tile.
    const supported = advertised;
    advertised = 'panel:1920x720,hud:800x480';
    layers.get('map').destroy();
    await delay(600);
    assert.deepStrictEqual(Array.from(layers.keys()), ['hud']);
    assert.strictEqual(frames, mapFrames);
    assert.strictEqual(connections.size, 2);
    advertised = supported;
    for (const socket of connections) if (socket !== originalHud) socket.destroy();
    await delay(110);
    await expect('hud,map');
    await delay(100);
    assert.strictEqual(frames, mapFrames + 6);
    assert.strictEqual(layers.get('hud'), originalHud);
    toggleMap();
    await expect('hud');
    toggleMap();
    await expect('hud,map');
    assert.deepStrictEqual([creates[creates.length - 6].x, creates[creates.length - 6].y], [309, 403]);
    assert.strictEqual(layers.get('hud'), originalHud);
    assert.strictEqual(watches.length, 1);
    select('clusterX', 750);
    select('clusterY', 675);
    await delay(100);
    console.log('MAP only, same tile, fixed coordinates, reconnect, no panel fallback and HUD OK');
    const previousPanel = layers.get('map');
    layers.get('hud').destroy();
    await delay(120);
    assert(!layers.has('hud'));
    await expect('hud,map');
    assert.strictEqual(previousPanel, layers.get('map'));
    assert.deepStrictEqual([creates[creates.length - 1].x, creates[creates.length - 1].y, creates[creates.length - 1].h],
        [200, 296, 4]);
    emit(61);
    await expect('');
    emit(3);
    await expect('hud,map');
    sub.error = 'timeout';
    await expect('');
    sub.error = null;
    await delay(300);
    await expect('');
    emit(4);
    await expect('hud,map');
    sub.available = false;
    await expect('');
    sub.available = true;
    await delay(350);
    await expect('');
    emit(7);
    await expect('hud,map');
    sub.send({});
    await expect('');
    toggleMap();
    await expect('');
    emit(9);
    await expect('hud');
    await hu.ui.close('MAIN');
    hu.ctx.app.emit('shutdown');
    await expect('');
    assert.strictEqual(sub.stops, 1);
    hu = start();
    await delay(120);
    assert(hu.settings.get('hud') && hu.settings.get('cluster'));
    await expect('');
    assert.strictEqual(hu.settings.get('clusterIcon'), false);
    // A late read from the pre-shutdown view must not revive a layer.
    sub.send({ [member]: 4 });
    await delay(100);
    await expect('');
    const values = () => Object.keys(axes).slice(0, 4).map((key) => hu.settings.get(key));
    assert.deepStrictEqual(values(), [750, 675, 80, 200]);
    const keys = compact.concat(trims).map((s) => s.key);
    const centres = keys.map((key) => hu.settings.item(key).default);
    const activeSpec = JSON.parse(fs.readFileSync(path.join(js, 'kit/app-spec.json'), 'utf8'));
    for (const k of keys) {
        const steps = activeSpec.settings.find((s) => s.key === k).steps;
        assert.deepStrictEqual(steps, Array.from({ length: 101 }, (v, i) => i - 50 + settings.item(k).default));
    }
    // Drive the existing Kit numeric sheet and the emulated native fallback separately.
    const openPage = hu.ctx.sheet;
    let sheet;
    hu.ctx.sheet = (sh) => { sheet = sh; return true; };
    await hu.display.pageTargets.find((t) => t.key === 'clusterSettings').run();
    assert(sheet);
    const { Recorder, play } = require(path.join(js, 'kit/record'));
    const { Canvas } = require(path.join(js, 'kit/canvas'));
    function shot(key) {
        const recorder = new Recorder(1600, 520);
        sheet.draw(recorder, hu.display.theme());
        const canvas = new Canvas(1600, 520);
        play(recorder.words(), canvas);
        if (process.env.DRIVE_MODE_FRAMES) {
            fs.writeFileSync(path.join(process.env.DRIVE_MODE_FRAMES, 'settings-' + key + '.png'), canvas.png());
        }
    }
    shot('cluster');
    await hu.display.pageTargets.find((t) => t.key === 'hudSettings').run();
    function feature(name) {
        sheet.focus = sheet.rows().findIndex(row => row.label === name);
        assert(sheet.focus >= 0, name);
        sheet.choose();
    }
    const shortLabel = field => field.label.replace(/^(HUD|Cluster|MAP) /, '');
    shot('hud');
    const mRow = sheet.rows().findIndex(row => row.label === 'M View Only');
    assert.strictEqual(mRow, sheet.rows().findIndex(row => row.label === '[H] Display Mode') + 1);
    assert.strictEqual(sheet.rows()[mRow - 1].kind, 'toggle');
    assert.strictEqual(sheet.rows()[mRow].kind, 'toggle');
    const savedM = hu.settings.get('hudMOnly');
    assert.strictEqual(savedM, false);
    sheet.focus = mRow;
    sheet.choose();
    assert.strictEqual(hu.settings.get('hudMOnly'), true);
    assert.strictEqual(sheet.rows()[mRow].on, true);
    shot('hud-m-only');
    sheet.choose();
    assert.strictEqual(hu.settings.get('hudMOnly'), savedM);
    feature('[H] Drive Mode');
    assert.strictEqual(sheet.rows()[0].label, shortLabel(settings.item('hudModeEnabled')));
    shot('hud-mode-opacity');
    for (const [key, value] of [['hudX', 8], ['hudY', 178], ['hudModePreview', 'sport'], ['hudModePreview', 'off']]) {
        const item = settings.item(key);
        sheet.focus = sheet.rows().findIndex((row) => row.label === shortLabel(item));
        assert(sheet.focus >= 0, key);
        sheet.choose();
        const steps = item.options ? item.options.map((row) => row[0]) : sheet.open.steps;
        sheet.sub = steps.indexOf(value);
        assert(sheet.sub >= 0);
        if (value === 'sport') shot('hud-mode-preview');
        sheet.choose();
        assert.strictEqual(hu.settings.get(key), value);
    }
    hu.settings.set('hudX', 80, 'app');
    hu.settings.set('hudY', 200, 'app');
    await hu.display.pageTargets.find((t) => t.key === 'hudSettings').run();
    assert(!sheet.rows().some(r => r.label === '[H] Gear Display'));
    // Hidden calibration keys still work through the settings store.
    hu.settings.set('hudGearX', -165, 'app');
    hu.settings.set('hudGearY', 17, 'app');
    {
        const prefix = 'hudDriveLogic';
        feature('[H] Drive Logic');
        shot(prefix);
        assert.strictEqual(sheet.rows().length, 5);
        for (const [axis, value] of [['X', -23], ['Y', 17]]) {
            const id = prefix + axis;
            const spec = activeSpec.settings.find((s) => s.key === id);
            sheet.focus = sheet.rows().findIndex((r) => r.label === shortLabel(spec));
            assert(sheet.focus >= 0);
            sheet.choose();
            const initial = axis === 'Y' ? 26 : -140;
            assert.strictEqual(sheet.open.steps[sheet.sub], initial);
            sheet.move(9);
            assert.strictEqual(sheet.open.steps[sheet.sub], initial + 1);
            if (id === 'hudDriveLogicX') {
                assert.strictEqual(sheet.open.steps[0], initial - 50);
                assert.strictEqual(sheet.open.steps[sheet.open.steps.length - 1], initial + 50);
                sheet.sub = 0;
                shot('hud-logic-left');
            }
            const selected = axis === 'X' ? initial - 50 : value;
            sheet.sub = sheet.open.steps.indexOf(selected);
            sheet.choose();
            assert.strictEqual(hu.settings.get(id), selected);
        }
    }
    for (const target of ['hud', 'cluster']) {
        await hu.display.pageTargets.find((t) => t.key === target + 'Settings').run();
        sheet.focus = sheet.rows().findIndex((r) => r.label === (target === 'hud' ? '[H] ' : '[C] ') + 'Shift Light');
        assert(sheet.focus >= 0, target);
        sheet.choose();
        const labels = sheet.rows().map((r) => r.label);
        for (const label of ['Auto Mode Enabled', 'Manual Mode Enabled', 'P Mode Enabled',
            'Start RPM', 'Red RPM', 'Flash RPM', 'Flash Interval']) {
            assert.strictEqual(labels.filter((v) => v === label).length, 1, label);
        }
        const screen = target === 'hud' ? 'HUD' : 'MAP';
        assert(labels.includes('Shift Light'));
        assert(labels.includes('Shift Light Position Preview'));
        assert(!labels.includes((screen === 'MAP' ? 'HUD' : 'MAP') + ' Shift Light Position Preview'));
        sheet.focus = labels.indexOf('Test Mode (500 / 1000 / 1200 RPM)');
        assert(sheet.focus >= 0);
        assert.strictEqual(hu.settings.get('clusterShiftTest'), false);
        sheet.choose();
        assert.strictEqual(hu.settings.get('clusterShiftTest'), true);
        shot(target + '-light-test');
        sheet.choose();
        assert.strictEqual(hu.settings.get('clusterShiftTest'), false);
        sheet.focus = labels.indexOf('P Mode Enabled');
        assert.strictEqual(hu.settings.get('clusterShiftP'), true);
        sheet.choose();
        assert.strictEqual(hu.settings.get('clusterShiftP'), false);
        sheet.choose();
        assert.strictEqual(hu.settings.get('clusterShiftP'), true);
        sheet.focus = 0;
        shot(target + '-light');
        for (const axis of ['X', 'Y', 'Scale']) {
            const key = target + 'Shift' + axis;
            assert(!labels.includes(shortLabel(settings.item(key))), key);
            assert.strictEqual(hu.settings.get(key), settings.item(key).default);
        }
    }
    console.log('PASS MAP/HUD shared Shift Light menu, independent preview, P switch default off');
    await hu.display.pageTargets.find((t) => t.key === 'clusterSettings').run();
    sheet.focus = sheet.rows().findIndex((r) => r.label === '[C] Exhaust Icon');
    assert(sheet.focus >= 0);
    sheet.choose();
    shot('exhaust');
    for (const [key, val] of [['clusterExhaustX', 660], ['clusterExhaustY', 392], ['clusterExhaustWidth', 49]]) {
        const row = sheet.rows().findIndex((r) => r.label === shortLabel(settings.item(key)));
        assert(row >= 0);
        sheet.focus = row;
        sheet.choose();
        sheet.sub = sheet.open.steps.indexOf(val);
        sheet.choose();
        assert.strictEqual(hu.settings.get(key), val);
    }
    await hu.display.pageTargets.find((t) => t.key === 'clusterSettings').run();
    const position = sheet.rows().map((r) => r.label);
    for (const label of ['Gear Position', 'Gear Spacing', 'Reset Gear Position', 'Reset Gear Spacing', 'Reset Drive Mode Position']) {
        assert(!position.includes(label), label);
    }
    for (const title of ['[C] Drive Mode Position', '[C] Gear X Offset', '[C] Drive Mode Spacing', 'Reset Drive Mode Spacing'])
        assert(!position.includes(title), title);
    assert(!native.some(c => c.name === 'RESET_MODE_SPACING'));
    const parked = compact.concat(trims, tuning, unit.settings.filter(s =>
        s.group === 'Gear Display' || /^(cluster|hud)Shift(X|Y|Scale)$/.test(s.key)));
    assert.strictEqual(parked.length, 22);
    for (const field of parked) {
        assert(settings.item(field.key).hidden, field.key);
        assert(!native.some(c => c.name === 'SET_' + field.key.toUpperCase()), field.key);
    }
    for (const target of ['hud', 'cluster']) {
        await hu.display.pageTargets.find((t) => t.key === target + 'Settings').run();
        if (target === 'hud') {
            sheet.focus = sheet.rows().findIndex(r => r.label === '[H] TBT');
            assert(sheet.focus >= 0);
            sheet.choose();
            const layout = sheet.child;
            assert(layout);
            const chooseRow = label => {
                layout.focus = layout.rows().findIndex(r => r.label === label);
                assert(layout.focus >= 0, label);
                layout.choose();
            };
            assert.strictEqual(layout.rows()[0].label, 'TBT ON / OFF (Live)');
            assert.strictEqual(layout.rows()[1].label, 'Mock Preview (P)');
            shot('tbt');
            chooseRow('Mock Preview (P)');
            assert.strictEqual(hu.settings.get('hudBoxTbtPreview'), true);
            shot('tbt-on');
            chooseRow('Mock Preview (P)');
            assert.strictEqual(hu.settings.get('hudBoxTbtPreview'), false);
            chooseRow('[H] Lane Row 1');
            chooseRow('X (offset if centered)');
            layout.move(-9);
            layout.choose();
            assert.strictEqual(hu.settings.get('hudTbtLane1X'), -1);
            layout.back();
            chooseRow('Reset TBT Layout');
            assert.strictEqual(hu.settings.get('hudTbtLane1X'), 0);
            await sheet.back();
            assert(!sheet.child);
            console.log('PASS Kit HUD settings: TBT submenu, signed offset, reset, Back');
        }
        sheet.focus = sheet.rows().findIndex((r) => r.label === (target === 'hud' ? '[H] ' : '[C] ') + 'Speed Camera');
        assert(sheet.focus >= 0);
        sheet.choose();
        const rows = sheet.rows();
        assert.strictEqual(rows.length, target === 'hud' ? 4 : 14);
        shot(target + '-camera');
        for (let [key, value, end] of [['X', target === 'hud' ? 3 : 731, target === 'hud' ? 504 : 790],
            ['Y', target === 'hud' ? 252 : 110, target === 'hud' ? 351 : 440]]) {
            const axis = target + 'Camera' + key;
            const item = activeSpec.settings.find((s) => s.key === axis);
            sheet.focus = sheet.rows().findIndex((r) => r.label === shortLabel(item));
            assert(sheet.focus >= 0);
            sheet.choose();
            const pixels = sheet.open.steps.filter((x) => target === 'hud' || x !== 0);
            assert.strictEqual(pixels.length, 101);
            assert.strictEqual(pixels[100] - pixels[0], 100);
            const current = sheet.open.steps[sheet.sub];
            if (axis === 'clusterCameraY') value = current + 1;
            const step = axis === 'hudCameraX' ? 1 : -1;
            sheet.move(10 * step);
            assert.strictEqual(sheet.open.steps[sheet.sub], current + step);
            sheet.sub = sheet.open.steps.indexOf(value);
            sheet.choose();
            assert.strictEqual(hu.settings.get(axis), value);
        }
    }
    hu.ctx.sheet = openPage;
    for (const item of tuning) select(item.key, hu.settings.item(item.key).steps.slice(-1)[0]);
    for (const k of keys) select(k, centres[keys.indexOf(k)] + 50);
    await delay(100);
    for (const k of keys) assert.strictEqual(hu.settings.get(k), centres[keys.indexOf(k)] + 50);
    for (const k of keys) select(k, centres[keys.indexOf(k)] - 50);
    await delay(100);
    for (const [i, k] of keys.entries()) assert.strictEqual(hu.settings.get(k), centres[i] - 50);
    await hu.ui.close('MAIN');
    hu.ctx.app.emit('shutdown');
    hu = start();
    await delay(120);
    for (const prefix of ['hudGear', 'hudDriveLogic']) {
        assert.strictEqual(hu.settings.get(prefix + 'X'), prefix === 'hudDriveLogic' ? -190 : -165);
        assert.strictEqual(hu.settings.get(prefix + 'Y'), 17);
    }
    assert.strictEqual(watches[1].stops, 1);
    for (const [i, k] of keys.entries()) assert.strictEqual(hu.settings.get(k), centres[i] - 50);
    for (const item of tuning) assert.strictEqual(hu.settings.get(item.key), hu.settings.item(item.key).steps.slice(-1)[0]);
    assert.strictEqual(hu.settings.get('clusterIcon'), false);
    assert.deepStrictEqual(values(), [750, 675, 80, 200]);
    const stored = parked.map(s => hu.settings.get(s.key));
    await reset('CLUSTER');
    assert.deepStrictEqual(parked.map(s => hu.settings.get(s.key)), stored);
    assert.strictEqual(hu.settings.get('clusterIcon'), true);
    assert.deepStrictEqual(values(), [703, 672, 80, 200]);
    select('clusterX', 700);
    select('clusterY', 625);
    await reset('HUD');
    assert.deepStrictEqual(parked.map(s => hu.settings.get(s.key)), stored);
    console.log('PASS 22 parked settings persist across restart and panel resets, no native rows');
    assert.deepStrictEqual(values(), [700, 625, 58, 228]);
    for (const key of ['hudDriveLogicX', 'hudDriveLogicY', 'hudCameraX', 'hudCameraY']) {
        assert.strictEqual(hu.settings.get(key), confirmed[key], 'HUD reset ' + key);
    }
    console.log('PASS HUD defaults and reset: mode (58,228), DL (-140,26), camera (2,253)');
    // This renderer fixture checks factory bounds. Panel resets leave the
    // parked tuning intact, so restore the test inputs explicitly.
    for (const field of parked) hu.settings.set(field.key, field.default, 'app');
    assert(hu.settings.get('hud') && hu.settings.get('cluster'));
    watches[2].send({ [member]: 'COMFORT' });
    await expect('hud,map');
    // Clear FES before restoring Detail ON: this fake renderer only accepts compact tiles.
    watches[2].send({});
    await expect('');
    await reset('CLUSTER');
    assert.deepStrictEqual(values(), [703, 672, 58, 228]);
    watches[2].send({ [member]: 8 });
    await expect('hud,map');
    assertFactory(hu);
    assert.strictEqual(hu.settings.get("hudX"), 58);
    assert.strictEqual(hu.settings.get("hudY"), 228);
    const line = creates.filter((m) => m.target === 'hud').pop();
    assert.deepStrictEqual([line.target, line.x, line.y, line.w, line.h], ['hud', 178, 324, 36, 4]);
    watches[2].send({ [member]: 4 });
    await expect('hud,map');
    watches[2].send({ [member]: 1 });
    await expect('hud,map');
    await delay(90);
    assert.strictEqual(hudFrames[hudFrames.length - 1], modePixels('sport'));
    const sent = hudFrames.length;
    hu.settings.set('hudModePreview', 'sport', 'user');
    await delay(80);
    assert.strictEqual(hudFrames.length, sent);
    const previews = ['eco', 'sport_plus', 'sport_individual', 'comfort', 'off'];
    for (const [index, key] of previews.entries()) {
        hu.settings.set('hudModePreview', key, 'user');
        await expect('hud,map');
        await delay(80);
        assert.strictEqual(hudFrames[sent + index], modePixels(key === 'off' ? 'sport' : key));
    }
    console.log('HUD mode sprites, preview, geometry-only updates, independent resets, reconnect and HUD release OK');
    await press('CLUSTER');
    await expect('hud');
    await press('HUD');
    await expect('');
    watches[2].send({ [member]: 1 });
    assert.strictEqual(watches[2].stops, 1);
    await expect('');
    hu.ctx.app.emit('shutdown');
    await hu.ui.close('MAIN');
    const savedFile = path.join(tmp, 'saved-hud');
    fs.mkdirSync(savedFile);
    fs.writeFileSync(path.join(savedFile, 'settings.json'), JSON.stringify({ hud: 'basic', hudMOnly: true }));
    hu = start(savedFile);
    await delay(150);
    assert.strictEqual(hu.settings.get('hud'), true, 'saved Normal loads as ON');
    assert.strictEqual(hu.settings.get('hudMOnly'), true);
    await press('hud');
    // The saved mode must be legible even before the first BMW view sample.
    const buttonFrames = [];
    for (const mOnly of [false, true]) {
        hu.settings.set('hudMOnly', mOnly, 'user');
        for (const label of ['ON', 'OFF']) {
            await press('hud');
            const frame = await capture('hud-' + label + (mOnly ? '-m-only' : '-manual'));
            if (mOnly) assert(frame.equals(buttonFrames.shift()), 'M View Only changed the saved ' + label + ' button');
            else {
                assert(!buttonFrames.some(previous => previous.equals(frame)), 'distinct HUD mode ' + label);
                buttonFrames.push(frame);
            }
        }
    }
    hu.settings.set('hudMOnly', false, 'user');
    hu.ctx.app.emit('shutdown');
    await hu.ui.close('MAIN');
    console.log('PASS HUD OFF/ON x M View Only and legacy Normal');
    console.log('Canvas targets, persisted switches, FES loss, independent outputs, renderer retry and shutdown OK');
}

run().then(() => {
    server.close();
    fs.rmSync(tmp, { force: true, recursive: true });
}).catch((err) => { console.error(err.stack); process.exit(1); });
