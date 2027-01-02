'use strict';

// Run against the staged application, never a vehicle connection.
const test = require('node:test');
const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');
const { headUnit } = require('./hu-stub');
const stage = path.resolve(__dirname, '../../dist/taro_passenger_seat');
const js = path.join(stage, 'source/javascript');
const { Diag } = require(path.join(js, 'kit/diag'));
const { connect, decode } = require(path.join(js, 'seat'));
const { controller, directions } = require(path.join(js, 'controller'));
const spec = require(path.join(js, 'kit/app-spec.json'));
const temporary = () => fs.mkdtempSync(path.join(path.dirname(stage), 'mock-passenger-'));
const flush = () => new Promise(resolve => setImmediate(resolve));

test('ID7 native MAIN: packaged startup, title, shared right preview, action wiring and no movement on entry', async t => {
    const dir = temporary();
    const app = new EventEmitter(), labels = {}, pictures = [];
    const hu = headUnit(stage, { dataDir: dir, fresh: true, image: (id, cv) => pictures.push(cv.png()) });
    hu.ctx.app = app;
    const rows = new Map();
    hu.ui.comp = id => {
        if (!rows.has(id)) rows.set(id, new EventEmitter());
        return rows.get(id);
    };
    hu.ui.onVisible = fn => app.on('visible', fn);
    hu.ui.image = async (name, png, cell) => {
        assert.equal(name, 'MAIN_PREVIEW');
        assert.equal(cell, 'Illustration');
        pictures.push(png);
    };
    hu.ui.text = (id, value) => { labels[id] = value; };
    const proto = Diag.prototype;
    const init = proto.init, physical = proto.physical;
    const services = [];
    proto.init = async function () { this.p = {}; };
    proto.physical = async (addr, sid) => {
        services.push(sid);
        return [0x62, 0xd7, 2, 128, 0, 128, 0, 128, 0];
    };
    t.after(() => {
        app.emit('shutdown');
        proto.init = init;
        proto.physical = physical;
        fs.rmSync(dir, { recursive: true, force: true });
    });
    hu.start();
    await flush();
    assert.deepEqual(services, [0x22]);
    const layout = require(path.join(stage, 'source/rhmiData/uiDescriptions/ID7/uiDescription.json'));
    const screens = Object.values(layout.containers);
    assert.equal(screens.length, 1);
    const names = Object.values(screens[0].components).map(c => c.name);
    for (const item of spec.screens[0].items) assert(names.includes(item[1]), item[1]);
    assert.equal(pictures.length, 0);
    assert.deepEqual(fs.readdirSync(dir).filter(s => ['saved.json', 'memory.json'].includes(s)), []);
    assert.equal(spec.screens[0].items.length, 12);
    const components = Object.values(screens[0].components);
    const pane = components.find(c => c.type === 'preview');
    assert.equal(pane.name, 'MAIN_PREVIEW');
    assert.deepEqual(pane.rows, [{}]);
    assert(!names.some(n => ['BTN_MAIN', 'SEAT_GFX'].includes(n)));
    assert(spec.screens[0].items.some(i => i[2] === 'Gentleman'));
    const files = ['forward', 'back', 'up', 'down', 'backrest_forward', 'backrest_back', 'memory_m1', 'memory_m2', 'memory_save'];
    const focus = id => hu.ui.comp(id).emit('focus', { value: true });
    app.emit('visible', 'MAIN', true);
    await flush();
    assert.equal(pictures.length, 1);
    let index = 0;
    for (const row of spec.screens[0].items) {
        if (row[0] !== 'button' && row[0] !== 'checkbox') continue;
        assert(hu.handlers[row[1]], row[1]);
        const id = components.find(c => c.name === row[1]).properties.Preview.value;
        assert.equal(screens[0].components[id].name, 'MAIN_PREVIEW');
        const file = 'taro_passenger_seat_' + files[index] + '.png';
        assert.equal(row[3].preview, file);
        focus(row[1]);
        focus(row[1]);
        hu.ui.comp(row[1]).emit('focus', { value: false });
        await flush();
        assert.equal(pictures.length, ++index, row[1]);
        const src = fs.readFileSync(path.resolve(__dirname, '../../apps/taro_passenger_seat/assets', file));
        assert(pictures[index - 1].equals(src), file);
    }
    assert.equal(index, files.length);
    app.emit('visible', 'MAIN', false);
    focus('BTN_MEM1');
    assert.equal(pictures.length, files.length);
    app.emit('visible', 'MAIN', true);
    assert.equal(pictures.length, files.length + 1);
    assert.deepEqual(services, [0x22], 'focus must not actuate the seat');
    app.emit('shutdown');
    focus('BTN_MEM2');
    assert.equal(pictures.length, files.length + 1);

});

test('Seat transport: response echo, session reuse and a single recheck on session loss', async () => {
    const sent = [];
    let deny = true;
    const diag = { async physical(ecu, sid, bytes, ms, accept) {
        assert.equal(ecu, 0x6e);
        if (sid === 0x22) return [0x62, 0xf1, 0x86, 3];
        assert.equal(sid, 0x2e);
        assert(!accept([0x6e, 0xd7, 7]));
        sent.push(bytes.slice());
        if (deny) { deny = false; return [0x7f, sid, 0x7e]; }
        return [0x6e, 0xd7, 8];
    }};
    const seat = connect(diag, console);
    await seat.command(0, 1);
    await seat.stop(0);
    assert.deepEqual(sent, [[215, 8, 0, 1, 100], [215, 8, 0, 1, 100], [215, 8, 0, 0, 0]]);
    assert.equal(decode([0x62, 0xd7, 2]), null);
    assert.deepEqual(decode([0x62, 0xd7, 2, 100, 1, 120, 2, 128, 0]), [25601, 30722, 32768]);
});

test('Local slots: save, restart, recall in order, stop on second tap and reject unknown position', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 100000 });
    const dir = temporary(), file = path.join(dir, 'memory.json');
    const calls = [];
    let pos = [32000, 30000, 31000], last, state, moving = false, run;
    const seat = {
        async command(axis, dir) { calls.push([axis, dir]); last = [axis, dir]; },
        async stop(axis) { calls.push([axis, 0]); last = null; },
        async position() {
            if (!pos) return null;
            if (last) pos[last[0]] += last[1] === 1 ? 100 : -100;
            return pos.slice();
        }
    };
    const open = async () => {
        run = controller({ dataDir: dir, ui: { onVisible() {} } }, seat, () => moving,
            s => { state = s; });
        await flush();
    };
    t.after(() => { run.shutdown(); fs.rmSync(dir, { force: true, recursive: true }); });
    const tick = async () => { t.mock.timers.tick(250); await flush(); };
    await open();
    // No gear input or exact-zero speed sample is needed to use the slots.
    assert(!require('../../apps/taro_passenger_seat/app.json').signals['de.bmw.infrastructure.VehicleInformation']);
    await run.click('BTN_MEM1');
    assert.equal(state.status, '');
    const first = pos.slice();
    pos = [32100, 29900, 31100];
    await run.click('BTN_MEM2');
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), [first, pos]);
    assert(!calls.length);
    run.shutdown();
    await open();
    const pending = run.click('BTN_MEM1');
    await flush();
    for (let i = 0; i < 3; i++) await tick();
    await pending;
    assert.deepEqual(pos, first);
    assert.deepEqual(calls, [[2, 2], [2, 0], [0, 2], [0, 0], [1, 1], [1, 0]]);
    assert.equal(state.status, '');
    run.click('BTN_MEMSAVE');
    assert(state.picking);
    await run.click('BTN_MEM2');
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), [first, first]);
    pos[0] += 500;
    run.click('BTN_MEM1');
    await flush();
    run.click('BTN_MEM1');
    await tick();
    assert(!last && !state.active);
    run.click('BTN_MEM2');
    await flush();
    moving = true;
    await tick();
    assert(!last && !state.active);
    moving = false;
    run.click('BTN_MEM1');
    await flush();
    pos = null;
    await tick();
    assert(!last && !state.active);
    assert.match(state.status, /lost/);
    const count = calls.length;
    fs.writeFileSync(file, '[[0,1,2],null]');
    await run.click('BTN_MEM1');
    assert.equal(calls.length, count);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), [[0,1,2],null]);
});

test('Passenger controls with simulated position, clock and ECU', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 100000 });
    const dir = temporary(), app = new EventEmitter(), commands = [];
    let state, moving = false, hidden, pos = [32000, 30000, 31000], last = null;
    const seat = {
        async command(axis, dir) { commands.push([axis, dir]); last = [axis, dir]; },
        async stop(axis) { commands.push([axis, 0]); last = null; },
        async position() {
            if (!pos) return null;
            if (last) pos[last[0]] += last[1] === 1 ? 100 : -100;
            return pos.slice();
        }
    };
    const ctx = { dataDir: dir, app, ui: { onVisible(f) { hidden = f; }, isVisible: () => false } };
    const run = controller(ctx, seat, () => moving, s => { state = s; });
    t.after(() => { run.shutdown(); fs.rmSync(dir, { force: true, recursive: true }); });
    const advance = async n => {
        for (let i = 0; i < n; i++) { t.mock.timers.tick(250); await flush(); }
    };
    await flush();
    for (const key of Object.keys(directions)) {
        run.click(key);
        await flush();
        assert.deepEqual(last, directions[key]);
        run.click(key);
        await advance(1);
        assert(!state.active && !last);
    }
    moving = true;
    run.click('BTN_FWD');
    assert(!last);
    moving = false;
    run.click('BTN_UP');
    await flush();
    moving = true;
    await advance(1);
    assert(!last && !state.active, 'vehicle moving stops current adjustment');
    moving = false;
    run.click('BTN_UP');
    hidden('MAIN', false);
    await advance(4);
    assert(!last);
    run.click('BTN_DOWN');
    await flush();
    run.click('BTN_BACK');
    await advance(1);
    assert.deepEqual(commands.slice(-2), [[1, 0], [0, 2]]);
    run.click('BTN_BACK');
    await advance(1);
    assert(!last);
    pos = [32000, 30000, 31000];
    run.click('BTN_UP');
    await flush();
    pos = null;
    await advance(84);
    assert(!last && !state.active, 'manual time limit even on missing position');
    assert.equal(commands[commands.length - 1][1], 0);
    assert.deepEqual(fs.readdirSync(dir), []);
});
