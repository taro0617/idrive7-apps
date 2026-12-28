'use strict';

// No native proxies. Exercise time, response correlation and ownership in memory.
const assert = require('assert');
const path = require('path');
const js = path.resolve(__dirname, '../../dist/taro_drive_mode/source/javascript');
const { Exhaust, vehicleLink, linkFor } = require(path.join(js, 'exhaust'));
const { Diag } = require(path.join(js, 'kit/diag'));
const turn = () => new Promise((resolve) => setImmediate(resolve));

function mock() {
    return {
        calls: [],
        onLoss(cb) { this.offline = cb; },
        async compatible() { this.calls.push('detect'); return true; },
        async open() { this.calls.push('open'); return true; },
        async oem() { this.calls.push('oem'); return true; },
    };
}

async function test() {
    const noTransport = linkFor({ signals: { hasNative: () => false } });
    assert.strictEqual(noTransport, null);
    const blocked = new Exhaust(null, () => {});
    blocked.request(true);
    assert(!blocked.requested && blocked.confirmed === 'UNKNOWN');
    const seen = [];
    const peer = mock();
    const state = new Exhaust(peer, () => seen.push(state.confirmed));
    state.request('CLOSE');
    assert.deepStrictEqual(peer.calls, []);
    assert.strictEqual(state.confirmed, 'UNKNOWN');
    state.request(true);
    state.request(true);
    await turn();
    assert.strictEqual(state.confirmed, 'OPEN');
    assert.deepStrictEqual(peer.calls, ['detect', 'open']);
    const tick = state.timer;
    clearTimeout(tick);
    await state.run();
    assert.deepStrictEqual(peer.calls, ['detect', 'open', 'open']);
    assert.strictEqual(seen.filter((v) => v === 'OPEN').length, 1);
    state.request(false);
    assert.strictEqual(state.confirmed, 'UNKNOWN');
    await turn();
    assert.strictEqual(state.confirmed, 'OEM');
    assert.strictEqual(peer.calls.pop(), 'oem');
    state.reset();
    assert.strictEqual(state.confirmed, 'UNKNOWN');
    console.log('PASS startup, gated HU, duplicate ON, hold, release and restart');

    const delayed = mock();
    let done;
    delayed.open = () => new Promise((resolve) => { done = resolve; });
    const race = new Exhaust(delayed, () => {});
    race.request(true);
    await turn();
    race.request(false);
    assert(!race.requested);
    done(true);
    await turn();
    assert.strictEqual(race.confirmed, 'OEM');
    assert.deepStrictEqual(delayed.calls, ['detect', 'oem']);
    race.request(true);
    await turn();
    delayed.offline();
    done(true);
    await turn();
    assert.strictEqual(race.confirmed, 'UNKNOWN');
    assert(!race.requested);
    console.log('PASS OFF during OPEN, ignored stale success on disconnect');

    for (const fault of ['unsupported', 'readback', 'timeout', 'release', 'renewal']) {
        const link = mock();
        if (fault === 'unsupported') link.compatible = async () => false;
        if (fault === 'readback') link.open = async () => false;
        if (fault === 'timeout') link.open = async () => { throw new Error('timeout'); };
        const session = new Exhaust(link, () => {});
        session.request(true);
        await turn();
        if (fault === 'release') {
            link.oem = async () => false;
            session.request(false);
            await turn();
        } else if (fault === 'renewal') {
            link.open = async () => false;
            clearTimeout(session.timer);
            await session.run();
        }
        assert(!session.requested);
        assert.strictEqual(session.confirmed, 'UNKNOWN', fault);
        assert.strictEqual(link.calls.filter((x) => x === 'oem').length,
            ['timeout', 'readback', 'renewal'].includes(fault) ? 1 : 0);
    }
    console.log('PASS unsupported DME, mismatch, timeout, failed OEM and failed renewal');

    // Intercept before any Kit transport, using a synthetic unit identity only.
    let writes = 0, wrongEcho = false, feedback = 4000;
    Diag.prototype.init = async function () { this.available = true; };
    Diag.prototype.physical = async function (addr, sid, data, ms, accepts, opts) {
        assert.strictEqual(opts.maxRetries, 0);
        if (sid === 0x22) {
            const id = data[0] * 256 + data[1];
            const sample = id === 0xF150 ? [1, 2, 3] : id === 0xF195 ? [4, 5] : [feedback >> 8, feedback & 255];
            return [0x62].concat(data, sample);
        }
        assert.strictEqual(sid, 0x2F);
        writes++;
        assert(!accepts([0x6F, 0, 0, 0]));
        assert([3, 0].includes(data[2]));
        if (data[2] === 3) assert.deepStrictEqual(data.slice(3), [3, 232]);
        if (data[2] === 3 && feedback === 4000) feedback = 1000;
        return [0x6F, data[0], data[1], wrongEcho ? 7 : data[2]];
    };
    const ctx = { signals: { hasNative: () => true }, log: { info() {} } };
    let awake = true;
    assert.strictEqual(linkFor(ctx, () => awake), null, 'fixed OFF does not bind a native control link');
    const link = vehicleLink(ctx, () => awake);
    assert(!await link.open());
    assert(!await link.oem());
    assert.strictEqual(writes, 0);
    const result = await link.probe(() => true);
    assert.strictEqual(result, '010203 / SW OK / 0FA0');
    assert(!await link.open(), 'read-only test cannot actuate');
    assert.strictEqual(writes, 0);
    awake = false;
    await assert.rejects(link.compatible(), /LINK UNAVAILABLE/);
    awake = true;
    assert(await link.compatible());
    feedback = 1000;
    assert(await link.open());
    feedback = 9000;
    assert.strictEqual(await link.open(), false);
    wrongEcho = true;
    assert.strictEqual(await link.oem(), false);
    wrongEcho = false;
    feedback = 4000;
    assert(await link.compatible());
    feedback = 1000;
    assert(await link.open());
    assert(await link.oem());
    assert(!await link.open(), 'return revokes previous authority');
    // Another owner is using the diagnostic service between commands.
    const init = Diag.prototype.init;
    let bus;
    Diag.prototype.init = async function () { bus = this; await init.call(this); };
    const peer2 = vehicleLink(ctx, () => true);
    feedback = 4000;
    await peer2.probe(() => true);
    const other = new Exhaust(peer2, () => {});
    other.request(true);
    await turn();
    assert.strictEqual(other.confirmed, 'OPEN');
    const beforeLoss = writes;
    bus.emit('frame', { ecu: 0x12, uds: [0x6F, 1, 2, 0] });
    assert.strictEqual(other.confirmed, 'UNKNOWN');
    other.request(true);
    await turn();
    assert.strictEqual(writes, beforeLoss);
    assert.strictEqual(other.confirmed, 'UNKNOWN');
    console.log('PASS competing positive control reply, no further refresh or hand-back');

    console.log('PASS mock kit identity, echo and commanded-value readback, OEM response');
}

test().catch((error) => { console.error(error.stack); process.exitCode = 1; });
