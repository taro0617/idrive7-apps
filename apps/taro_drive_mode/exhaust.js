'use strict';

// One stock electric-flap owner per ignition session. Never restore a
// diagnostic override from saved settings. OPEN/OEM describe control only.
const UNKNOWN = 'UNKNOWN';
const HOLD_MS = 15000;
const CHECK_MS = 2000;
const EXTENDED = 3;
const DRIVE_COMMAND = 0x62FD;

// Capability is selected by a read, never by trying different control writes.
// Drive output (DME8) and position (DME9) are not interchangeable.
const driveOutput = { name: 'DME8', feedback: 0x64FD, control: 0x60FD, open: [3, 232] };
const positionSensor = { name: 'DME9', feedback: 0xEBA0, control: 0xE693, open: [0, 0] };
const identifier = (id) => [id >> 8, id & 255];

class Exhaust {
    constructor(link, change) {
        this.link = link;
        this.change = change;
        this.confirmed = UNKNOWN;
        this.message = 'OFF';
        this.requested = false;
        this.owner = false;
        this.epoch = 0;
        this.hidden = false;
        this.pending = false;
        this.timer = null;
        this.expiry = null;
        this.renewAt = 0;
        if (link) link.onLoss(() => this.lost());
    }

    publish(mode, message) {
        if (mode === this.confirmed && message === this.message) return;
        this.confirmed = mode;
        this.message = message;
        this.change();
    }

    lost() {
        clearTimeout(this.timer);
        clearTimeout(this.expiry);
        this.requested = false;
        this.owner = false;
        this.epoch = this.epoch + 1;
        this.publish(UNKNOWN, 'LINK LOST');
    }

    request(on) {
        // OFF can supersede an OPEN in flight. Require a fresh tap after release.
        if (typeof on !== 'boolean' || on === this.requested || (this.pending && on)) return;
        clearTimeout(this.timer);
        clearTimeout(this.expiry);
        this.requested = on;
        this.renewAt = 0;
        if (!this.link) {
            this.requested = false;
            return this.publish(UNKNOWN, 'UNVERIFIED');
        }
        this.hidden = false;
        this.publish(UNKNOWN, on ? 'CHECKING' : 'RETURNING');
        if (!this.pending) this.run();
    }

    async run() {
        const epoch = this.epoch;
        const current = () => this.epoch === epoch;
        this.pending = true;
        try {
            if (this.requested && !this.owner) {
                if (!await this.link.compatible(() => current() && this.requested)) throw new Error('UNSUPPORTED');
            }
            if (!current()) return;
            if (this.requested) {
                // A missing reply does not prove that the request was ignored.
                this.owner = true;
                const renew = !this.link.verify || Date.now() >= this.renewAt;
                const ok = renew ? await this.link.open(() => current() && this.requested) :
                    await this.link.verify();
                if (!current()) return;
                if (this.link.claimed === false) this.owner = false;
                if (!ok && (this.requested || this.owner)) throw new Error('OPEN FAILED');
                if (this.requested) {
                    if (renew) this.renewAt = Date.now() + HOLD_MS;
                    this.publish('OPEN', this.link.status || 'OPEN');
                    clearTimeout(this.expiry);
                    // Never keep a stale OPEN indication if a renewal hangs.
                    this.expiry = setTimeout(() => this.request(false), this.link.verify ? 7500 : HOLD_MS + 4000);
                    this.timer = setTimeout(() => this.run(), this.link.verify ? CHECK_MS : HOLD_MS);
                    return;
                }
            }
            if (this.owner) {
                const released = await this.link.oem();
                if (!current()) return;
                this.owner = false;
                if (!released) throw new Error('OEM FAILED');
                if (!this.hidden) this.publish('OEM', 'OEM');
            } else {
                this.publish(UNKNOWN, 'OFF');
            }
        } catch (err) {
            if (!current()) return;
            if (this.link.claimed === false) this.owner = false;
            const cancelled = !this.requested && !this.owner && err.message === 'CANCELLED';
            clearTimeout(this.expiry);
            this.requested = false;
            const known = ['UNSUPPORTED', 'LINK UNAVAILABLE', 'ID NOT RECEIVED', 'SW NOT RECEIVED',
                'DUAL DME UNSUPPORTED', 'OEM FAILED', 'OTHER OWNER?', 'BUSY', 'CANCELLED',
                'NO DME REPLY', 'SESSION UNKNOWN', 'SESSION REFUSED', 'LINK LOST', 'DME REFUSED'];
            const reason = known.includes(err.message) ? err.message : 'NO CONFIRMATION';
            this.publish(UNKNOWN, cancelled ? 'OFF' : reason);
            if (this.owner) {
                this.owner = false;
                try {
                    const returned = await this.link.oem();
                    if (current()) this.publish(UNKNOWN, returned ? 'OPEN FAILED / RELEASED' : 'OEM FAILED');
                } catch (_) {
                    if (current()) this.publish(UNKNOWN, 'OEM FAILED');
                }
            }
        } finally {
            this.pending = false;
        }
    }

    reset() {
        this.request(false);
        this.hidden = true;
        this.publish(UNKNOWN, 'OFF');
    }
}

// G02 stock single-unit adapter. Only a deliberate switch request
// starts capability checks. No vehicle trace, permanent job or cached profile.
function vehicleLink(ctx, sessionLive, debug) {
    if (typeof sessionLive !== 'function' || !ctx.signals.hasNative || !ctx.signals.hasNative()) return null;
    const { Diag, replyTo } = require('./kit/diag');
    const target = 0x12;
    let diag, lost, conflict = false, waiting = null;
    let claimed = false, matched = false, profile = null, generation = 0;
    let unsupportedRead = false;
    const live = () => !!diag && diag.available && !diag.parked() && !conflict;
    function forget() {
        generation++;
        profile = null;
        claimed = matched = false;
        if (lost) lost();
    }
    function valid() {
        return sessionLive() && live();
    }
    async function exchange(sid, bytes) {
        if (waiting || !live()) return null;
        const epoch = generation;
        const accept = replyTo(sid, bytes);
        waiting = accept;
        try {
            const operation = sid === 0x2F ? (bytes[2] === 3 ? 'OPEN' : 'OEM') : sid === 0x22 ? 'read' : 'session';
            if (debug) debug.event('exhaust.request', { operation, sid });
            const reply = await diag.physical(target, sid, bytes, 1800, accept,
                { hardTimeoutMs: 3000, callTimeoutMs: 2000, maxRetries: 0 });
            const accepted = epoch === generation && live() && reply && accept(reply);
            if (debug) debug.event('exhaust.response', { operation, valid: !!accepted,
                negativeCode: accepted && reply[0] === 0x7F ? reply[2] : undefined },
                !accepted || reply[0] === 0x7F ? 'error' : null);
            if (!accepted) return null;
            if (reply[0] === 0x7F) {
                // Only an explicit out-of-range read permits an alternate DID.
                unsupportedRead = sid === 0x22 && reply[2] === 0x31;
                if (sid === 0x2F && bytes[2] === 3) {
                    claimed = false;
                    throw new Error('DME REFUSED');
                }
                return null;
            }
            if (reply[0] !== sid + 64) return null;
            return reply;
        } catch (err) {
            if (debug) debug.event('exhaust.error', { sid, timeout: /timed? ?out/i.test(String(err)) }, 'error');
            throw err;
        } finally {
            waiting = null;
        }
    }
    async function read(id) {
        unsupportedRead = false;
        const reply = await exchange(0x22, identifier(id));
        return reply && reply.length > 3 ? Buffer.from(reply.slice(3)) : null;
    }
    async function feedback(family) {
        const payload = await read(family.feedback);
        if (!payload || payload.length !== 2) return null;
        const value = family === driveOutput ? payload.readInt16BE(0) / 100 : payload.readUInt16BE(0) / 163.84;
        if (debug) debug.event('exhaust.feedback', { family: family.name, percent: value });
        return value >= 0 && value <= 100 ? value : null;
    }
    async function verify() {
        if (!claimed || !valid() || !profile) return false;
        const family = profile;
        if (debug) debug.event('exhaust.stage', { stage: 'VERIFY SAMPLE' });
        const value = await feedback(family);
        if (!valid() || !claimed || profile !== family || value === null) return false;
        // The newer sensor has no calibrated open threshold on this car.
        // A valid sample plus the matching ACK establishes control only.
        if (family === positionSensor) return true;
        if (Math.abs(value - 10) > 5) return false;
        const demand = await read(DRIVE_COMMAND);
        return !!(valid() && claimed && demand && demand.length === 2 && demand.readUInt16BE(0) === 1000);
    }
    async function session(allowed) {
        const active = await read(0xF186);
        if (!allowed() || !valid()) throw new Error('CANCELLED');
        if (!active || active.length !== 1) throw new Error('SESSION UNKNOWN');
        if (active[0] === EXTENDED) return;
        if (active[0] !== 1) throw new Error('BUSY');
        const ack = await exchange(0x10, [EXTENDED]);
        if (!ack || ack[1] !== EXTENDED) throw new Error('SESSION REFUSED');
    }
    return {
        get claimed() { return claimed; },
        get status() { return profile === positionSensor ? 'OPEN ACK' : 'OPEN'; },
        verify,
        onLoss(fn) { lost = fn; },
        async connect() {
            if (debug) debug.event('exhaust.stage', { stage: 'LINK CHECK' });
            if (!diag) {
                // Flap feedback lives in the CID model only. Do not forward
                // request payloads or fault history to the app logger.
                diag = new Diag(ctx.signals, { info() {}, warn() {}, error() {}, debug() {} });
                diag.quiet = true;
                diag.on('available', (ok) => {
                    if (!ok && (waiting || matched || claimed)) forget();
                });
                diag.on('frame', (f) => {
                    if (f.ecu !== target || f.uds[0] !== 0x6F) return;
                    if (!waiting || !waiting(f.uds)) {
                        conflict = true;
                        forget();
                    }
                });
                await diag.init();
                if (diag.p && !diag.available) {
                    await new Promise((resolve) => {
                        const finish = () => {
                            clearTimeout(timer);
                            diag.removeListener('available', finish);
                            resolve();
                        };
                        const timer = setTimeout(finish, 1500);
                        diag.once('available', finish);
                    });
                }
            }
            if (debug) debug.event('exhaust.stage', { stage: conflict ? 'SESSION CONFLICT' :
                diag.available ? 'LINK AVAILABLE' : 'LINK UNAVAILABLE' });
            return diag.available && !conflict;
        },
        async probe(ready, forControl) {
            if (claimed || waiting) return 'BUSY';
            if (conflict) return 'OTHER OWNER?';
            matched = false;
            profile = null;
            const epoch = generation;
            const allowed = () => epoch === generation && ready() && sessionLive() && !claimed;
            if (!allowed() || !await this.connect() || !allowed()) return 'LINK UNAVAILABLE';
            if (debug) debug.event('exhaust.stage', { stage: 'DME ID' });
            const id = await read(0xF150);
            if (!allowed() || !id || id.length !== 3 || id.every(v => !v) || id.every(v => v === 255)) return 'ID NOT RECEIVED';
            const index = id.toString('hex').toUpperCase();
            if (require('./kit/twin_dme').TWIN.includes(index)) return 'DUAL DME UNSUPPORTED';
            if (debug) debug.event('exhaust.stage', { stage: 'DME SOFTWARE' });
            const sw = await read(0xF195);
            if (!allowed() || !sw || sw.length > 32 || sw.every(v => !v) || sw.every(v => v === 255)) return 'SW NOT RECEIVED';
            let family = driveOutput;
            if (debug) debug.event('exhaust.stage', { stage: 'SAMPLE BEFORE CONTROL' });
            let value = await feedback(family);
            if (value === null && unsupportedRead && allowed()) {
                family = positionSensor;
                value = await feedback(family);
            }
            if (!allowed() || !live()) return 'CANCELLED';
            if (value === null) return unsupportedRead ? 'UNSUPPORTED' : 'NO DME REPLY';
            if (!forControl) return index + ' / ' + family.name + ' / ' + value.toFixed(1) + '%';
            if (family === driveOutput) {
                const demand = await read(DRIVE_COMMAND);
                if (!allowed() || !live()) return 'CANCELLED';
                if (!demand || demand.length !== 2 || demand.readUInt16BE(0) > 10000) return 'UNSUPPORTED';
                if (demand.readUInt16BE(0) === 1000) return 'OTHER OWNER?';
            }
            profile = family;
            matched = true;
            return true;
        },
        async compatible(current) {
            const result = await this.probe(current || sessionLive, true);
            if (result !== true) throw new Error(result);
            return true;
        },
        async open(ready) {
            if (!matched || !valid() || !profile) return false;
            const allowed = ready || sessionLive;
            if (!allowed()) return false;
            const initial = !claimed;
            if (initial) await session(allowed);
            if (!allowed() || !matched || !valid()) return false;
            claimed = true;
            const bytes = identifier(profile.control).concat(3, profile.open);
            let ack;
            try {
                ack = await exchange(0x2F, bytes);
            } catch (err) {
                // A refused renewal does not cancel our earlier ownership.
                if (!initial && matched && profile) claimed = true;
                throw err;
            }
            if (!ack) return false;
            // OFF may have overtaken the positive reply. The controller now
            // goes directly to hand-back, without another read or OPEN frame.
            if (!allowed()) return true;
            return verify();
        },
        async oem() {
            if (!claimed || !profile) return false;
            claimed = matched = false;
            // A matching returnControlToECU acknowledgement confirms hand-back.
            // Neither commanded percentage nor physical travel proves OEM.
            return !!await exchange(0x2F, identifier(profile.control).concat(0));
        },
    };
}

// The public stage strips the diagnostic proxy. Neither a saved setting
// nor a BENCH control can grant a transport that the package does not have.
function linkFor(ctx, sessionLive, debug) {
    function blocked(stage) {
        if (debug) debug.event('exhaust.stage', { stage });
        return null;
    }
    if (!ctx.signals.hasNative || !ctx.signals.hasNative()) return blocked('NO NATIVE SDK');
    const file = require('path').join(__dirname, '..', 'manifest.json');
    let manifest;
    try { manifest = JSON.parse(require('fs').readFileSync(file, 'utf8')); }
    catch (_) { return blocked('MANIFEST UNAVAILABLE'); }
    if (!manifest.proxies || !manifest.proxies['com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu']) return blocked('PROXY UNAVAILABLE');
    return vehicleLink(ctx, sessionLive, debug);
}

module.exports = { Exhaust, vehicleLink, linkFor };
