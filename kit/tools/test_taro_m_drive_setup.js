'use strict';

// Staged package, local Kit renderer and an in-memory provider only.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { headUnit } = require('./hu-stub');
const stage = path.resolve(__dirname, '../../dist/taro_m_drive_setup');
const js = path.join(stage, 'source/javascript');
const { create } = require(path.join(js, 'controller'));
const { rows, request, current } = require(path.join(js, 'setup'));
const w = require(path.join(js, 'wire'));
const spec = require(path.join(js, 'kit/app-spec.json'));
const proxies = require(path.join(stage, 'source/manifest.json')).proxies;
const flush = () => new Promise(resolve => setImmediate(resolve));
const sample = (key, v) => ({ [w.members[key]]: v });

function provider() {
    const peers = {}, handlers = {}, calls = [], gets = [], initial = {};
    const signals = {
        async proxy(iface, instance) {
            assert.equal(instance, '1');
            const id = Object.keys(w.services).find(k => w.services[k] === iface);
            assert(id && !peers[id]);
            return peers[id] = {
                id, closed: 0,
                getValue(field) {
                    gets.push(field);
                    return Promise.resolve(initial[field]);
                },
                shutdown() { this.closed++; }
            };
        },
        async on(p, field, cb) {
            assert(!handlers[field]);
            handlers[field] = cb;
        },
        async onAvailable(p, cb) { p.up = cb; cb(true); },
        async set(p, field, data, timeout) {
            calls.push({ id: p.id, field, data, timeout });
        }
    };
    return { peers, signals, calls, gets, initial, emit: (f, v) => handlers[w.fields[f]](v) };
}

test('Packaged service access: four live setters and no configuration or preset writes', () => {
    const writes = [];
    for (const name of Object.values(w.services)) {
        const proxy = proxies[name];
        assert.equal(proxy.instances, '1');
        for (const field of Object.keys(proxy.attributes)) {
            if (proxy.attributes[field].includes('w')) writes.push(field);
        }
    }
    assert.deepEqual(writes.sort(), Object.values(w.setters).sort());
    assert.equal(proxies[w.services.md].attributes[w.fields.gearbox], 's');
    assert.equal(proxies[w.services.vi].attributes[w.fields.position], 's');
});

test('Manual FES mode: six separate targets, startup preference unchanged; ACK is not feedback', async t => {
    const hu = provider();
    const app = create(hu.signals, () => {});
    t.after(() => app.stop());
    await app.start();
    await flush();
    assert.equal(hu.calls.length, 0);
    assert.equal(app.snapshot().values.mode, null);
    hu.emit('mode', sample('mode', 'COMFORT'));
    assert.equal(app.snapshot().values.mode, 4);
    for (const [i, value] of [7, 9, 4, 1, 2, 3].entries()) {
        const before = app.snapshot().values.mode;
        await app.press('mode', value);
        const op = hu.calls[i];
        assert.equal(op.id, 'fes');
        assert.equal(op.timeout, 4000);
        assert.equal(op.field, w.setters.mode);
        assert.equal(op.data[w.commands.mode], w.names.mode[value]);
        assert.equal(Object.keys(op.data).length, 3);
        assert(Object.values(op.data).includes(3));
        assert.equal(app.snapshot().values.mode, before);
        assert.equal(app.snapshot().last.observed, false);
        hu.emit('mode', sample('mode', value));
        assert.equal(app.snapshot().last.observed, true);
    }
    hu.emit('mode', sample('mode', 63));
    assert.equal(app.snapshot().values.mode, null);
    assert(!request('mode', 5));
});

test('Individual: 3/2/2 choices; each full request changes one member only', async t => {
    const hu = provider(), app = create(hu.signals, () => {});
    t.after(() => app.stop());
    await app.start();
    await flush();
    for (const key of ['engine', 'steering', 'suspension']) {
        const base = key === 'engine' ? w.engineBase : w.chassisBase;
        for (const [code] of rows[key]) {
            await app.press(key, code);
            const op = hu.calls[hu.calls.length - 1];
            assert.equal(op.field, key === 'engine' ? w.setters.engine : w.setters.chassis);
            assert.deepEqual(Object.keys(op.data).filter(k => op.data[k] !== base[k]), [w.commands[key]]);
            assert.equal(op.data[w.commands[key]], w.names[key][code]);
            hu.emit(key === 'engine' ? 'strategy' : 'dynamics', sample(key, w.names[key][code]));
            assert.equal(app.snapshot().values[key], code);
            assert.equal(app.snapshot().last.observed, true);
        }
    }
    assert.equal(hu.calls.length, 7);
    assert.equal(request('engine', 0), null);
});

test('DL: no P/R/N inference, no preset, no program switch, wire 1/2/4 vs display 1/2/3', async t => {
    const hu = provider(), app = create(hu.signals, () => {});
    t.after(() => app.stop());
    await app.start();
    await flush();
    const show = (program, level) => hu.emit('gearbox', Object.assign(sample('program', program), sample('logic', level)));
    show(0, '_1');
    for (const gear of [undefined, 'P', 2, 'N', 7]) {
        hu.emit('position', sample('position', gear));
        assert.equal(app.snapshot().values.program, '');
        await app.press('logic', 1, 'D');
    }
    assert.equal(hu.calls.length, 0);
    hu.emit('position', sample('position', 'D'));
    for (const [program, code] of [['D', 0], ['S', 1]]) {
        show(w.names.program[code], '_1');
        for (const level of [1, 2, 3]) {
            const count = hu.calls.length;
            await app.press('logic', level, program === 'D' ? 'S' : 'D');
            assert.equal(hu.calls.length, count);
            await app.press('logic', level, program);
            const op = hu.calls[count];
            assert.equal(op.field, w.setters.logic);
            assert.equal(op.id, 'md');
            assert.equal(op.data[w.commands.logic], w.programs[level]);
            assert.deepEqual(Object.keys(op.data).filter(k => op.data[k] !== w.logicBase[k]), [w.commands.logic]);
            assert.equal(Object.keys(op.data).length, 16);
            show(code, level);
            assert.equal(app.snapshot().last.observed, true);
        }
    }
    assert.equal(hu.calls.length, 6);
    assert.equal(current({control: sample('control', 4)}).control, 3);
    assert.equal(current({control: sample('control', 4)}).logic, null);
    show(2, 15);
    assert.equal(app.snapshot().values.program, 'M');
    assert.equal(app.snapshot().values.logic, null);
    assert(!Object.keys(require('../../apps/taro_m_drive_setup/app.json').signals[w.services.md])
        .some(field => /Configuration/.test(field)));
});

test('Notifiers win over late getters, no duplicate requests, errors, disconnect and shutdown', async () => {
    const hu = provider(), app = create(hu.signals, () => {});
    let finish;
    hu.initial[w.fields.mode] = new Promise(resolve => { finish = resolve; });
    await app.start();
    hu.emit('mode', sample('mode', 3));
    finish(sample('mode', 4));
    await flush();
    assert.equal(app.snapshot().values.mode, 3);
    assert.equal(hu.gets.length, 4);
    assert(!hu.gets.includes(w.fields.position) && !hu.gets.includes(w.fields.gearbox));
    let reject;
    hu.signals.set = () => new Promise((resolve, r) => { reject = r; });
    const pending = app.press('mode', 4);
    await app.press('mode', 2);
    assert.equal(app.snapshot().last.value, 4);
    reject(new Error('Denied'));
    await pending;
    assert(app.snapshot().last.error);
    assert.equal(app.snapshot().values.mode, 3);
    hu.peers.fes.up(false);
    assert.equal(app.snapshot().values.mode, null);
    hu.peers.fes.up(true);
    await flush();
    assert.equal(app.snapshot().values.mode, 4);
    await app.stop();
    hu.emit('mode', sample('mode', 2));
    assert.equal(app.snapshot().values.mode, 4);
    for (const p of Object.values(hu.peers)) assert.equal(p.closed, 1);
});

test('Read button does not set fields; request feedback can arrive before the reply', async t => {
    const hu = provider(), app = create(hu.signals, () => {});
    t.after(() => app.stop());
    await app.start();
    await flush();
    hu.initial[w.fields.strategy] = sample('engine', 1);
    await app.refresh();
    assert.equal(app.snapshot().values.engine, 1);
    assert.equal(hu.calls.length, 0);
    assert.equal(hu.gets.length, 8);
    let ack;
    hu.signals.set = () => new Promise(resolve => { ack = resolve; });
    const send = app.press('engine', 3);
    hu.emit('strategy', sample('engine', 3));
    ack();
    await send;
    assert(app.snapshot().last.observed);
    assert.equal(app.snapshot().values.engine, 3);
    hu.emit('strategy', sample('engine', 2));
    assert.equal(app.snapshot().values.engine, 2);
    assert.equal(app.snapshot().values.mode, null);
});

test('A read started before a press cannot confirm that press; reconnect does not replay it', async t => {
    const hu = provider(), app = create(hu.signals, () => {});
    t.after(() => app.stop());
    let resolveRead;
    hu.initial[w.fields.mode] = new Promise(r => { resolveRead = r; });
    await app.start();
    await app.press('mode', 7);
    resolveRead(sample('mode', 7));
    await flush();
    assert.equal(app.snapshot().last.observed, false);
    assert.equal(app.snapshot().values.mode, 7);
    await app.refresh();
    assert.equal(app.snapshot().last.observed, true);
    hu.peers.fes.up(false);
    hu.peers.fes.up(true);
    await flush();
    assert.equal(hu.calls.length, 1);
    assert.equal(app.snapshot().last, null);
    assert.equal(current({position: sample('position', 4), gearbox: 0}).program, '');
});

test('Kit CID: real packaged MAIN, three custom pages, touch/controller targets and image output', async t => {
    const dataDir = fs.mkdtempSync(path.join(path.dirname(stage), 'mock-setup-'));
    const mock = provider(), frames = [];
    const prior = process.env.MGU_RENDERER;
    process.env.MGU_RENDERER = 'software';
    t.after(() => { if (prior === undefined) delete process.env.MGU_RENDERER; else process.env.MGU_RENDERER = prior; });
    const hu = headUnit(stage, { dataDir, fresh: true, image: (name, cv) => frames.push(cv.png()) });
    const ctx = hu.ctx;
    ctx.app = new (require('events').EventEmitter)();
    ctx.signals = mock.signals;
    const nativeCanvas = ctx.canvas;
    let cv;
    ctx.canvas = (w, h) => { cv = nativeCanvas(w, h); return cv; };
    hu.start();
    t.after(() => { if (ctx.app) ctx.app.emit('shutdown'); fs.rmSync(dataDir, { force: true, recursive: true }); });
    await flush();
    assert.equal(spec.screens[0].kind, 'canvas');
    mock.emit('mode', sample('mode', 4));
    mock.emit('dynamics', Object.assign(sample('suspension', 2), sample('steering', 1)));
    mock.emit('strategy', sample('engine', 2));
    mock.emit('position', sample('position', 4));
    mock.emit('gearbox', Object.assign(sample('program', 0), sample('logic', '_2')));
    const click = key => cv.targets.find(t => t.key === key).run();
    for (const [index, count] of [6, 7, 3].entries()) {
        if (index) click('page-' + index);
        await hu.loopFn();
        assert.equal(cv.targets.length, count + 4);
        assert.equal(frames.length, index + 1);
        assert(frames[index].length > 1000);
        for (const b of cv.targets) assert(b.x >= 0 && b.y >= 38 && b.x+b.w <= 1600 && b.y+b.h <= 520);
        await hu.loopFn();
        assert.equal(frames.length, index + 1);
        if (process.env.SETUP_FRAMES) fs.writeFileSync(path.join(process.env.SETUP_FRAMES, 'page-' + index + '.png'), frames[index]);
    }
    assert.equal(mock.calls.length, 0);
    await click('D-3');
    assert.equal(mock.calls.length, 1);
    assert.equal(mock.calls[0].data[w.commands.logic], w.programs[3]);
    mock.emit('gearbox', Object.assign(sample('program', 0), sample('logic', '_3')));
    await hu.loopFn();
    assert.equal(frames.length, 4);
});
