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
const { layout, placement, texture } = require(path.join(js, 'layout'));
const { Panel, icons, loadIcons, position } = require(path.join(js, 'panel'));
const tiles = loadIcons();
const panelFrames = [];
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
    assert.deepStrictEqual(unit.signals, { [iface]: { [field]: 'rs' } });
    console.log('enum, raw, malformed, read-only manifest OK');
}

const connections = new Set();
let frames = 0;
const layers = new Map();
const server = net.createServer((sock) => {
    connections.add(sock);
    let buf = Buffer.alloc(0);
    let current;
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
                if (current === 'panel') {
                    assert.strictEqual(packet.length, 14 + 9996);
                    panelFrames.push(packet.slice(14));
                }
                continue;
            }
            const m = JSON.parse(packet.toString('utf8'));
            if (m.op === 'hello') {
                const body = Buffer.from(JSON.stringify({ ev: 'hello', proto: 1, backend: 'id7',
                    targets: 'panel:1920x720,hud:800x480' }));
                const prefix = Buffer.alloc(5);
                prefix.writeUInt32LE(body.length + 1, 0);
                prefix[4] = 0x4a;
                sock.write(Buffer.concat([prefix, body]));
            } else if (m.op === 'layer') {
                assert(!current && !layers.has(m.target));
                assert(['hud', 'panel'].includes(m.target));
                assert.strictEqual(m.kind, 'image');
                assert(m.w * m.h < 15000);
                const box = m.target === 'panel' ? { x: m.x, y: m.y, w: 51, h: 49,
                    atlas: { width: 51, height: 49 }, layer: 'ambient', z: -1000, opacity: 1 } : placement(layout[m.target]);
                assert.deepStrictEqual([m.x, m.y, m.w, m.h, m.iw, m.ih, m.class, m.z, m.opacity],
                    [box.x, box.y, box.w, box.h, box.atlas.width, box.atlas.height, box.layer, box.z, box.opacity]);
                assert(!m.contend && !m.exclusive && m.yield && !m.guide_hold);
                current = m.target;
                layers.set(current, sock);
            } else if (m.op === 'set') {
                assert.strictEqual(current, 'panel');
                moves.push(m);
            } else if (m.op === 'drop') {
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
function start() {
    const host = headUnit(stage, { dataDir: tmp, live: true, image: async (name, cv) => {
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
    host.start();
    return host;
}

async function run() {
    enums();
    const blocked = new Panel({ warn() {} }, { get: () => undefined });
    blocked.client = {
        targets: 'panel:800x480', backend: 'id7',
        image() { assert.fail('must not draw on an unconfirmed panel size'); },
        close() {}, removeAllListeners() {},
    };
    blocked.draw();
    blocked.dispose();
    assert.strictEqual(blocked.cache.size, 0);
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
    for (const v of [-1, 1.5, 1920, Infinity, '100', null]) {
        assert.deepStrictEqual(position({ get: () => v }), { x: 829, y: 122 });
    }
    // Coordinates offered by the HMI must also be accepted by the renderer.
    for (const axis of ['X', 'Y']) {
        const schema = unit.settings.find((s) => s.key === 'cluster' + axis);
        const k = axis.toLowerCase();
        const i = k === 'x' ? 0 : 1;
        const limit = layout.panel.bounds[i + 2] - (i ? 49 : 51);
        assert.strictEqual(schema.default, layout.panel[k]);
        assert.strictEqual(schema.steps[0], layout.panel.bounds[i]);
        assert.strictEqual(schema.steps[schema.steps.length - 1], limit);
        schema.steps.forEach((value, n) => {
            assert.strictEqual(value, layout.panel.bounds[i] + n);
            assert.strictEqual(position({ get: () => value })[k], value);
        });
    }
    {
        const box = layout.hud;
        const b = placement(box);
        assert(b);
        const pixels = texture({ tile: box.tile, atlas: { x: 0, y: 0, width: box.tile.width, height: box.tile.height } }, 'SPORT');
        assert.strictEqual(pixels.length, box.tile.width * box.tile.height * 4);
        assert.strictEqual(pixels[3], 0);
        assert(pixels.some((v, i) => i % 4 === 3 && v > 0));
        const crop = { x: 5, y: 2, width: 100, height: 25 };
        const tuned = placement({ ...box, atlas: crop, scale: 0.75, opacity: 0.6 });
        assert.strictEqual(tuned.w, Math.round(box.width * 0.75));
        assert.strictEqual(tuned.opacity, 0.6);
        const tile = texture(tuned, 'SPORT');
        for (let i = 0; i < crop.height; i++) {
            const offset = 4 * ((i + crop.y) * box.tile.width + crop.x);
            assert(pixels.slice(offset, offset + 400).equals(tile.slice(i * 400, i * 400 + 400)));
        }
        for (const invalid of [{ x: -1 }, { y: 0 }, { layer: 'alert' }, { opacity: 2 }, { scale: 10 }, { visible: false },
            { atlas: { ...crop, x: box.tile.width } }]) assert.strictEqual(placement({ ...box, ...invalid }), null);
    }
    console.log('transparent pixels, atlas crop, scale, opacity and placement limits OK');
    await new Promise((resolve) => server.listen(process.env.HUD_CLUSTER_SOCKET, resolve));
    let hu = start();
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
        assert.deepStrictEqual(targets.map((t) => t.key), ['hud', 'cluster', 'position']);
        const key = id.toLowerCase();
        const before = hu.settings.get(key);
        await targets.find((t) => t.key === key).run();
        await delay(50);
        assert.strictEqual(hu.settings.get(key), !before);
    }
    await delay(100);
    assert.deepStrictEqual(hu.stack, ['MAIN']);
    assert.strictEqual(hu.settings.get('hud'), false);
    assert.strictEqual(hu.settings.get('cluster'), false);
    assert.strictEqual(watches.length, 0);
    const built = path.join(stage, 'source/rhmiData/uiDescriptions/ID7');
    const xml = fs.readFileSync(path.join(built, 'application.xml'), 'utf8');
    const screens = JSON.parse(fs.readFileSync(path.join(built, 'uiDescription.json'))).containers;
    assert(xml.includes('dropDownMenu'));
    assert.strictEqual(Object.keys(screens).length, 2);
    const native = Object.values(Object.values(screens)[1].components);
    assert(native.some((c) => c.name === 'RESET_POSITION'));
    for (const axis of ['X', 'Y']) {
        const component = native.find((c) => c.name === 'SET_CLUSTER' + axis);
        assert.strictEqual(component.type, 'dropDownMenu');
        const schema = unit.settings.find((s) => s.key === 'cluster' + axis);
        assert.strictEqual(component.rows.length, schema.steps.length);
    }
    const rows = Object.values(screens[Object.keys(screens)[0]].components).filter((c) => c.type !== 'title');
    assert.deepStrictEqual(rows.map((c) => c.name), ['MAIN_GFX']);
    assert.deepStrictEqual(unit.settings.slice(0, 2).map((s) => s.label), ['HUD 드라이브 모드', '계기판 드라이브 모드']);
    await press('HUD');
    const sub = watches[0];
    const emit = (v) => sub.send({ [member]: v });
    await expect('');
    emit(4);
    await expect('hud');
    const comfort = await capture('comfort');
    await press('CLUSTER');
    await expect('hud,panel');
    await delay(100);
    const first = layers.get('panel');
    const count = panelFrames.length;
    assert(panelFrames[0].equals(tiles.get('comfort')));
    for (const v of [4, 'COMFORT', 5, 6, 'COMFORT_INDIVIDUAL']) emit(v);
    await delay(120);
    assert.strictEqual(panelFrames.length, count);
    const select = (axis, value) => {
        const s = unit.settings.find((e) => e.key === 'cluster' + axis);
        hu.ui.comp('SET_CLUSTER' + axis).emit('action', { row: s.steps.indexOf(value) });
    };
    select('X', 850);
    select('Y', 135);
    await delay(120);
    assert.strictEqual(hu.settings.get('clusterX'), 850);
    assert.strictEqual(hu.settings.get('clusterY'), 135);
    assert.deepStrictEqual(moves.map((m) => [m.x, m.y]), [[850, 122], [850, 135]]);
    assert.strictEqual(panelFrames.length, count);
    assert.strictEqual(layers.get('panel'), first);
    console.log('native X/Y actions, position-only set, shared comfort pixels OK');
    for (const raw of [1, 2, 3, 4, 7, 9, 10, 61]) {
        emit(raw);
        await expect(raw === 61 ? '' : raw === 10 ? 'hud' : 'hud,panel');
        const image = await capture(String(raw));
        assert(!image.equals(comfort));
        if (icons[decode(raw).name]) assert(panelFrames[panelFrames.length - 1].equals(tiles.get(icons[decode(raw).name])));
    }
    emit(4);
    await expect('hud,panel');
    assert.strictEqual(watches.length, 1);
    await delay(130);
    await hu.ui.close('MAIN');
    await expect('hud,panel');
    const startFrames = frames;
    emit(4);
    await delay(80);
    assert.strictEqual(frames, startFrames);
    emit(1);
    await delay(100);
    emit('2');
    await delay(100);
    assert.strictEqual(frames, startFrames + 4);
    await press('HUD');
    await expect('panel');
    await press('HUD');
    await expect('hud,panel');
    const n = panelFrames.length;
    layers.get('panel').destroy();
    await delay(120);
    await expect('hud,panel');
    await delay(100);
    assert.strictEqual(panelFrames.length, n + 1);
    assert(panelFrames[n].equals(tiles.get('sport_plus')));
    const previousPanel = layers.get('panel');
    layers.get('hud').destroy();
    await delay(120);
    assert(!layers.has('hud'));
    await expect('hud,panel');
    assert.strictEqual(previousPanel, layers.get('panel'));
    emit(61);
    await expect('');
    emit(3);
    await expect('hud,panel');
    sub.error = 'timeout';
    await expect('');
    sub.error = null;
    await delay(300);
    await expect('');
    emit(4);
    await expect('hud,panel');
    sub.available = false;
    await expect('');
    sub.available = true;
    await delay(350);
    await expect('');
    emit(7);
    await expect('hud,panel');
    sub.send({});
    await expect('');
    emit(9);
    await expect('hud,panel');
    await hu.ui.close('MAIN');
    hu.ctx.app.emit('shutdown');
    await expect('');
    assert.strictEqual(sub.stops, 1);
    hu = start();
    await delay(120);
    assert(hu.settings.get('hud') && hu.settings.get('cluster'));
    await expect('');
    // A late read from the pre-shutdown view must not revive a layer.
    sub.send({ [member]: 4 });
    await delay(100);
    await expect('');
    assert.strictEqual(hu.settings.get('clusterX'), 850);
    assert.strictEqual(hu.settings.get('clusterY'), 135);
    hu.ui.comp('RESET_POSITION').emit('action', {});
    await delay(80);
    assert.deepStrictEqual(position(hu.settings), { x: 829, y: 122 });
    watches[1].send({ [member]: 'COMFORT' });
    await expect('hud,panel');
    await press('CLUSTER');
    await expect('hud');
    await press('HUD');
    await expect('');
    watches[1].send({ [member]: 1 });
    assert.strictEqual(watches[1].stops, 1);
    await expect('');
    hu.ctx.app.emit('shutdown');
    await hu.ui.close('MAIN');
    console.log('Canvas targets, persisted switches, FES loss, independent outputs, renderer retry and shutdown OK');
}

run().then(() => {
    server.close();
    fs.rmSync(tmp, { force: true, recursive: true });
}).catch((err) => { console.error(err.stack); process.exit(1); });
