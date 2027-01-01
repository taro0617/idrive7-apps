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

    // Step the local controller clock without a transport or real waiting.
    const clockPeer = mock();
    clockPeer.verify = async () => { clockPeer.calls.push('verify'); return true; };
    clockPeer.status = 'OPEN';
    const held = new Exhaust(clockPeer, () => {});
    const originalNow = Date.now;
    let ms = 100000;
    try {
        Date.now = () => ms;
        held.request(true);
        await turn();
        for (let second = 2; second <= 16; second += 2) {
            ms = 100000 + second * 1000;
            clearTimeout(held.timer);
            await held.run();
            assert.strictEqual(held.confirmed, 'OPEN');
            assert.strictEqual(clockPeer.calls.filter(name => name === 'open').length, second < 15 ? 1 : 2);
        }
        assert.strictEqual(clockPeer.calls.filter(name => name === 'verify').length, 7);
        held.request(false);
        await turn();
        assert.strictEqual(held.confirmed, 'OEM');
        assert.strictEqual(held.requested, false);
    } finally {
        Date.now = originalNow;
        clearTimeout(held.timer);
        clearTimeout(held.expiry);
    }
    console.log('PASS continuous verified OPEN, 2s checks, renewal at first check after 15s and OEM');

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
    const reads = [];
    let writes = 0, wrongEcho = false, feedback = 4000;
    Diag.prototype.init = async function () { this.available = true; };
    Diag.prototype.physical = async function (addr, sid, data, ms, accepts, opts) {
        assert.strictEqual(opts.maxRetries, 0);
        if (sid === 0x22) {
            const id = data[0] * 256 + data[1];
            reads.push(id);
            assert.notStrictEqual(id, 0xF195, 'software metadata is not a capability check');
            if (id === 0xF186) return [0x62].concat(data, 3);
            const sample = id === 0xF150 ? [1, 2, 3] : [feedback >> 8, feedback & 255];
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
    assert(linkFor(ctx, () => awake), 'local kit includes the optional native proxy');
    const link = vehicleLink(ctx, () => awake);
    assert(!await link.open());
    assert(!await link.oem());
    assert.strictEqual(writes, 0);
    const observed = [];
    const sampleFlap = () => link.probe(() => true, false, value => observed.push(value));
    const result = await sampleFlap();
    assert.strictEqual(result, '010203 / DME8 / 40.0%');
    assert(!await link.open(), 'read-only test cannot actuate');
    assert.strictEqual(writes, 0);
    assert.deepStrictEqual(reads, [0xF150, 0x64FD]);
    reads.length = 0;
    feedback = 9000;
    assert.strictEqual(await sampleFlap(), '010203 / DME8 / 90.0%');
    assert.strictEqual(writes, 0);
    assert(!await link.open(), 'read-only feedback cannot arm control');
    feedback = 4000;
    reads.length = 0;
    feedback = 1000;
    await sampleFlap();
    assert.deepStrictEqual(reads, [0x64FD], 'live feedback only, no repeated identity read');
    assert.deepStrictEqual(observed, [null, false, true], '40%, 90%, 10% drive output');
    feedback = 4000;
    reads.length = 0;
    link.clearIdentification();
    await sampleFlap();
    assert.deepStrictEqual(reads, [0xF150, 0x64FD], 'new ignition epoch identifies again');
    reads.length = 0;
    await link.probe(() => true, false);
    assert.deepStrictEqual(reads, [0x64FD], 'manual read shares identification but reads fresh feedback');
    reads.length = 0;
    await sampleFlap();
    reads.length = 0;
    feedback = 12000;
    assert.strictEqual(await sampleFlap(), 'NO DME REPLY');
    assert.deepStrictEqual(reads, [0x64FD]);
    feedback = 4000;
    reads.length = 0;
    await sampleFlap();
    assert.deepStrictEqual(reads, [0xF150, 0x64FD], 'invalid sample evicts identification');
    assert.strictEqual(writes, 0);
    reads.length = 0;
    console.log('PASS DME8 AUTO: cold start, live feedback, ignition epoch, manual and invalidation');
    awake = false;
    await assert.rejects(link.compatible(), /LINK UNAVAILABLE/);
    awake = true;
    // Reproduce the vehicle trace: both drive and demand already at 10%.
    feedback = 1000;
    assert(await link.compatible());
    assert.deepStrictEqual(reads, [0xF150, 0x64FD, 0x62FD], 'validate feedback and demand before control');
    assert.strictEqual(writes, 0);
    assert(await link.open());
    assert.strictEqual(writes, 1);
    console.log('PASS initial 10% drive and demand permit one OPEN with verified response');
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
    const auto = () => peer2.probe(() => true, false, null);
    await auto();
    reads.length = 0;
    bus.available = false;
    bus.emit('available', false);
    bus.available = true;
    bus.emit('available', true);
    await auto();
    assert.deepStrictEqual(reads, [0xF150, 0x64FD], 'idle link loss invalidates cached DME');
    reads.length = 0;
    const other = new Exhaust(peer2, () => {});
    other.request(true);
    await turn();
    assert.strictEqual(other.confirmed, 'OPEN');
    assert.deepStrictEqual(reads.slice(0, 3), [0x64FD, 0x62FD, 0xF186], 'OPEN checks live feedback, demand and session');
    const beforeLoss = writes;
    bus.emit('frame', { ecu: 0x12, uds: [0x6F, 1, 2, 0] });
    assert.strictEqual(other.confirmed, 'UNKNOWN');
    other.request(true);
    await turn();
    assert.strictEqual(writes, beforeLoss);
    assert.strictEqual(other.confirmed, 'UNKNOWN');
    console.log('PASS competing positive control reply, no further refresh or hand-back');

    // Simulated TASU responses. Select a family only on explicit read evidence.
    const calls = [];
    let refuse = false, position = [32, 0], rejectSession = false, active = 1;
    let duringSession, duringOpen, rejectOpen = false;
    Diag.prototype.physical = async function (ecu, sid, data, timeout, accepts, opts) {
        assert.strictEqual(ecu, 0x12);
        assert.strictEqual(opts.maxRetries, 0);
        calls.push([sid].concat(data));
        if (sid === 0x22) {
            const did = data[0] * 256 + data[1];
            if (did === 0x64FD) return refuse ? [0x7F, sid, 0x31] : null;
            const values = { 0xF150: [1, 2, 3], 0xF186: [active], 0xEBA0: position };
            assert(values[did], 'unexpected identifier');
            return [0x62].concat(data, values[did]);
        }
        if (sid === 0x10) {
            assert.deepStrictEqual(data, [3]);
            if (duringSession) duringSession();
            return rejectSession ? [0x7F, sid, 0x22] : [0x50, 3];
        }
        assert.strictEqual(sid, 0x2F);
        assert.deepStrictEqual(data, data[2] === 3 ? [0xE6, 0x93, 3, 0, 0] : [0xE6, 0x93, 0]);
        if (data[2] === 3 && rejectOpen) return [0x7F, sid, 0x22];
        if (data[2] === 3 && duringOpen) duringOpen();
        return [0x6F].concat(data.slice(0, 3));
    };
    const targetLink = linkFor(ctx, () => awake);
    await assert.rejects(targetLink.compatible(), /NO DME REPLY/);
    assert(!calls.some(r => r[0] !== 0x22 || r[1] === 0xEB), 'silence never selects another control');
    refuse = true;
    const samplePosition = () => targetLink.probe(() => true, false, null);
    assert.strictEqual(await samplePosition(), '010203 / DME9 / 50.0%');
    const previousCalls = calls.length;
    assert.strictEqual(await samplePosition(), '010203 / DME9 / 50.0%');
    assert.deepStrictEqual(calls.slice(previousCalls), [[0x22, 0xEB, 0xA0]], 'reuse only the proven second feedback format');
    assert(!calls.some(r => r[0] !== 0x22), 'read does not enter a session');
    assert(await targetLink.compatible());
    rejectSession = true;
    await assert.rejects(targetLink.open(), /SESSION REFUSED/);
    assert(!calls.some(r => r[0] === 0x2F), 'no control after a session refusal');
    rejectSession = false;
    const flap = new Exhaust(targetLink, () => {});
    const settle = async () => {
        for (let i = 0; i < 30 && flap.pending; i++) await turn();
        assert(!flap.pending);
    };
    try {
        duringSession = () => flap.request(false);
        flap.request(true);
        await settle();
        assert(!calls.some(r => r[0] === 0x2F), 'OFF while preparing the session cancels the write');
        assert.strictEqual(flap.message, 'OFF');
        duringSession = null;
        rejectOpen = true;
        flap.request(true);
        await settle();
        assert.strictEqual(flap.message, 'DME REFUSED');
        assert(!calls.some(r => r[0] === 0x2F && r[3] === 0), 'do not release a rejected override');
        rejectOpen = false;
        duringOpen = () => flap.request(false);
        flap.request(true);
        await settle();
        assert.strictEqual(flap.confirmed, 'OEM', 'OFF overtaking an accepted request must return ownership');
        duringOpen = null;
        flap.request(true);
        await settle();
        assert.strictEqual(flap.message, 'OPEN ACK');
        const count = calls.length;
        clearTimeout(flap.timer);
        await flap.run();
        assert.deepStrictEqual(calls.slice(count), [[0x22, 0xEB, 0xA0]]);
        flap.request(false);
        await settle();
        assert.strictEqual(flap.confirmed, 'OEM');
        assert.deepStrictEqual(calls[calls.length - 1], [0x2F, 0xE6, 0x93, 0]);
        active = 3;
        flap.request(true);
        await settle();
        assert.strictEqual(flap.message, 'OPEN ACK');
        position = [255, 255];
        clearTimeout(flap.timer);
        await flap.run();
        assert.strictEqual(flap.confirmed, 'UNKNOWN');
        assert(!flap.requested && !flap.pending);
        assert.strictEqual(calls.filter(r => r[0] === 0x10).length, 5);
    } finally {
        flap.reset();
    }
    console.log('PASS OFF before control, negative reply without release, OFF during accepted OPEN');
    console.log('PASS DME9, no alternate write on silence, session refusal, OPEN ACK, feedback only, OEM and sensor loss');
    console.log('PASS mock kit identity, echo and commanded-value readback, OEM response');
}

test().catch((error) => { console.error(error.stack); process.exitCode = 1; });
