'use strict';

// Simulate Kit's stack listener with no SDK, ECU, network or renderer.
const assert = require('assert');
const Emitter = require('events');
const observe = require('../../dist/taro_drive_mode/source/javascript/rhmi_trace');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function test() {
    const app = new Emitter(), rhmi = app.rhmiApplication = new Emitter();
    const records = [], calls = [];
    const debug = {
        session: 0, ready: false, level: 'NORMAL',
        event(topic, data) { records.push({ topic, data }); }
    };
    const topic = key => records.filter(r => r.topic === key).map(r => r.data);
    const reply = Promise.resolve(7);
    function visible() { assert.strictEqual(this, app); calls.push('visible'); return reply; }
    app.registerHmiVisible = visible;
    app.unregisterHmiVisible = () => { calls.push('hidden'); return reply; };
    app.startReason = 'ENTRY_POINT';
    app.initialized = () => reply;
    rhmi.openEntryState = () => { calls.push('entry'); return reply; };
    const err = new Error('private content');
    rhmi.openState = () => Promise.reject(err);
    const trace = observe({ app, spec: { version: 'mock', screens: [{ name: 'ROOT' }] } }, debug);
    rhmi.on('applicationStackChanged', stack => {
        Promise.resolve().then(() => 'ROOT_APP' in stack ? app.registerHmiVisible() : app.unregisterHmiVisible());
    });
    const ui = { rhmi, onFocus(fn) { this.focus = fn; } };
    trace.attach(ui);
    trace.attach(ui);
    assert.strictEqual(await app.initialized(), 7);
    assert.strictEqual(trace.sample(), null);
    assert(!records.length);
    debug.ready = true;
    debug.session++;
    trace.snapshot();
    assert.strictEqual(topic('app.lifecycle')[0].initialized, true);
    const end = trace.sample();
    end(true, false);
    assert.strictEqual(topic('rhmi.report').length, 0);
    assert.deepStrictEqual(calls, []);
    assert.deepStrictEqual(topic('exhaust.auto').map(e => e.phase), ['begin', 'end']);
    for (const stack of [{ OTHER: [281] }, {}, { ROOT_APP: [1] }, { ROOT_APP: [1,102] }, {}]) {
        rhmi.emit('applicationStackChanged', stack);
        await tick();
    }
    assert.deepStrictEqual(calls, ['hidden', 'hidden', 'visible', 'visible', 'hidden']);
    const reports = topic('rhmi.report').filter(e => e.phase === 'request');
    assert.deepStrictEqual(reports.map(r => r.stack.repeated), [false,true,false,true,false]);
    assert.deepStrictEqual(reports.map(r => r.stack.id), topic('rhmi.stack').map(s => s.id));
    assert.strictEqual(app.registerHmiVisible(), reply);
    app.emit('entryPointExecute', 'private-id', 'BOOKMARK', 'private-name');
    app.emit('appStatusProxyReady');
    assert.strictEqual(calls.length, 6);
    assert.strictEqual(rhmi.openEntryState('private-id'), reply);
    await assert.rejects(rhmi.openState('ROOT'), e => e === err);
    assert.strictEqual(topic('rhmi.entry')[0].reason, 'BOOKMARK');
    assert.strictEqual(topic('rhmi.open').pop().phase, 'failed');
    ui.focus('ROOT', false);
    app.emit('shutdown', { reason: { name: 'STOP_REQUEST' } });
    assert.strictEqual(topic('app.shutdown')[0].reason, 'STOP_REQUEST');
    assert(!JSON.stringify(records).includes('private'));
    assert(!JSON.stringify(records).includes('OTHER'));
    trace.stop();
    const count = records.length;
    assert.strictEqual(app.registerHmiVisible, visible);
    app.emit('entryPointExecute');
    ui.focus('ROOT', true);
    assert.strictEqual(count, records.length);
    console.log('PASS AUTO emits no HMI call, stack vs reports, repeated flags, lifecycle, entry, failure, privacy, teardown');
}
test().catch(e => { console.error(e); process.exitCode = 1; });
