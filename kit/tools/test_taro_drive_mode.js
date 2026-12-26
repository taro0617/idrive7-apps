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
                assert(!m.contend && !m.exclusive && m.yield && !m.guide_hold);
                current = m.target;
                layers.set(current, sock);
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

const watches = [];
function start() {
    const host = headUnit(stage, { dataDir: tmp, live: true, image: () => Promise.resolve() });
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
    await new Promise((resolve) => server.listen(process.env.HUD_CLUSTER_SOCKET, resolve));
    let hu = start();
    const press = async (id) => { hu.ui.comp('SET_' + id).emit('action', {}); await delay(45); };
    await delay(100);
    assert.deepStrictEqual(hu.stack, ['MAIN']);
    assert.strictEqual(hu.settings.get('hud'), false);
    assert.strictEqual(hu.settings.get('cluster'), false);
    assert.strictEqual(watches.length, 0);
    const built = path.join(stage, 'source/rhmiData/uiDescriptions/ID7');
    const xml = fs.readFileSync(path.join(built, 'application.xml'), 'utf8');
    const screens = JSON.parse(fs.readFileSync(path.join(built, 'uiDescription.json'))).containers;
    assert.strictEqual(Object.keys(screens).length, 1);
    const rows = Object.values(screens[Object.keys(screens)[0]].components).filter((c) => c.type !== 'title');
    assert.deepStrictEqual(rows.map((c) => [c.type, c.name]), [['checkBox', 'SET_HUD'], ['checkBox', 'SET_CLUSTER']]);
    assert.strictEqual((xml.match(/LT_CheckBox_1Row/g) || []).length, 2);
    assert.deepStrictEqual(unit.settings.map((s) => s.label), ['HUD 드라이브 모드', '계기판 드라이브 모드']);
    await press('HUD');
    const sub = watches[0];
    const emit = (v) => sub.send({ [member]: v });
    await expect('');
    emit(4);
    await expect('hud');
    await press('CLUSTER');
    await expect('hud,panel');
    assert.strictEqual(watches.length, 1);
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
    watches[1].send({ [member]: 'ADAPTIVE' });
    await expect('hud,panel');
    await press('CLUSTER');
    await expect('hud');
    await press('HUD');
    await expect('');
    watches[1].send({ [member]: 1 });
    assert.strictEqual(watches[1].stops, 1);
    await expect('');
    hu.ctx.app.emit('shutdown');
    console.log('native events, persisted switches, FES loss, independent outputs, renderer retry and shutdown OK');
}

run().then(() => {
    server.close();
    fs.rmSync(tmp, { force: true, recursive: true });
}).catch((err) => { console.error(err.stack); process.exit(1); });
