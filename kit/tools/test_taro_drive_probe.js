'use strict';

// Read-only Kit proxy contract. No vehicle or renderer required.
const assert = require('assert');
const probe = require('../../dist/taro_drive_mode/source/javascript/drive_probe');
const { received } = require('../../dist/taro_drive_mode/source/javascript/debug_events');
const { field, member } = require('../../dist/taro_drive_mode/source/javascript/mode');
const signals = require('../../apps/taro_drive_mode/app.json').signals;
const tick = () => new Promise(resolve => setImmediate(resolve));

async function test() {
    const rows = [], peers = [], hooks = new Map();
    const log = { ready: true, level: 'RAW', lost: 0, event: (topic, data) => rows.push({ topic, data }) };
    const records = topic => rows.filter(r => r.topic === topic).map(r => r.data);
    const fes = probe.sources[0];
    const key = fes.fields[0];
    const config = iface => {
        const fields = {};
        for (const k of Object.keys(signals[iface])) {
            if (k.startsWith('_')) continue;
            assert(['rs', 's'].includes(signals[iface][k]));
            fields[k] = { event: { id: 32790 }, getter: { id: signals[iface][k] === 'rs' ? 2 : 0 } };
        }
        return { fields };
    };
    let resolveRead;
    const shared = {
        getValue: k => k === key ? new Promise(resolve => { resolveRead = resolve; }) : Promise.resolve({}),
        unsubscribe: token => hooks.delete(token)
    };
    const sdk = {
        loadConfig: config,
        proxy: async iface => {
            assert(!probe.sources.find(s => s.iface === iface).shared);
            const peer = { shutdown() { this.closed = true; }, getValue: async () => 1 };
            peers.push(peer);
            return peer;
        },
        onAvailable: (peer, cb) => cb(true),
        on: async (peer, name, cb) => {
            if (peer !== shared) return 0;
            assert(!Array.from(hooks.values()).some(h => h.name === name));
            hooks.set(hooks.size, { name, cb });
            return hooks.size - 1;
        }
    };
    const capture = log.probes = probe.capture(sdk, log, received);
    const link = capture.bind('FES', shared, config(fes.iface), true);
    assert(!hooks.size && !peers.length);
    capture.enable(true);
    capture.enable(true);
    await tick();
    assert.strictEqual(hooks.size, fes.fields.length);
    assert.strictEqual(peers.length, probe.sources.filter(s => !s.shared).length);
    assert.strictEqual(records('probe.route')[0].requestObserved, false);
    const fire = hooks.get(0).cb;
    fire({ secret: 12 });
    resolveRead({ secret: 21 });
    await tick();
    const display = () => records('signal').filter(r => r.field === key);
    assert.strictEqual(display().length, 1);
    assert.deepStrictEqual(display()[0].raw, {});
    for (const code of [1, 10, 10]) {
        received(log, 'FES', field, { [member]: code, vin: 'secret' }, 'Notification', true, 32770, fes.iface, Date.now());
    }
    const events = records('signal').filter(r => r.field === field);
    assert.deepStrictEqual(events.map(r => r.raw[member]), [1, 10, 10]);
    assert(events.every(r => r.sequence && !r.raw.vin));
    link.available(false);
    fire({});
    assert.strictEqual(display().length, 1);
    link.available(true);
    await tick();
    capture.enable(false);
    resolveRead({});
    fire({});
    await tick();
    assert.strictEqual(display().length, 1);
    assert(!hooks.size && peers.every(p => p.closed));
    const stat = records('probe.summary').find(r => r.field === field);
    assert.strictEqual(stat.events, 3);
    assert.strictEqual(stat.changes, 1);
    capture.enable(true);
    await tick();
    fire({});
    assert.strictEqual(display().length, 1);
    hooks.get(0).cb({});
    assert.strictEqual(display().length, 2);
    link.detach();
    capture.enable(false);
    await tick();
    assert(peers.every(p => p.closed));
    console.log('PASS RAW shared proxies, repeated events, allowlist, late reads, disconnect, stop and restart');
}
test().catch(err => { console.error(err); process.exitCode = 1; });
