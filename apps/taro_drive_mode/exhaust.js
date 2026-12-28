'use strict';

// One stock electric-flap owner per ignition session. Never restore a
// diagnostic override from saved settings. OPEN/OEM describe control only.
const UNKNOWN = 'UNKNOWN';
const HOLD_MS = 15000;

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
                const ok = await this.link.open();
                if (!current()) return;
                if (!ok) throw new Error('OPEN FAILED');
                if (this.requested) {
                    this.publish('OPEN', 'OPEN');
                    clearTimeout(this.expiry);
                    // Never keep a stale OPEN indication if a renewal hangs.
                    this.expiry = setTimeout(() => this.request(false), HOLD_MS + 4000);
                    this.timer = setTimeout(() => this.run(), HOLD_MS);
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
            const cancelled = !this.requested && !this.owner && err.message === 'CANCELLED';
            clearTimeout(this.expiry);
            this.requested = false;
            const known = ['UNSUPPORTED', 'LINK UNAVAILABLE', 'ID NOT RECEIVED', 'SW NOT RECEIVED',
                'DUAL DME UNSUPPORTED', 'OEM FAILED', 'OTHER OWNER?', 'BUSY', 'CANCELLED'];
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
function vehicleLink(ctx, sessionLive) {
    if (typeof sessionLive !== 'function' || !ctx.signals.hasNative || !ctx.signals.hasNative()) return null;
    const { Diag, replyTo } = require('./kit/diag');
    const target = 0x12;
    let diag, lost, conflict = false, waiting = null;
    let claimed = false, matched = false;
    const live = () => !!diag && diag.available && !diag.parked() && !conflict;
    function forget() {
        claimed = matched = false;
        if (lost) lost();
    }
    function valid() {
        return sessionLive() && live();
    }
    async function exchange(sid, bytes) {
        if (waiting || !live()) return null;
        const accept = replyTo(sid, bytes);
        waiting = accept;
        try {
            const reply = await diag.physical(target, sid, bytes, 1800, accept,
                { hardTimeoutMs: 3000, callTimeoutMs: 2000, maxRetries: 0 });
            if (!diag.available || conflict || !reply || !accept(reply) || reply[0] !== sid + 64) return null;
            return reply;
        } finally {
            waiting = null;
        }
    }
    async function read(id) {
        const reply = await exchange(0x22, [id >> 8, id & 255]);
        return reply && reply.length > 3 ? Buffer.from(reply.slice(3)) : null;
    }
    return {
        onLoss(fn) { lost = fn; },
        async connect() {
            if (!diag) {
                // Flap feedback lives in the CID model only. Do not forward
                // request payloads or fault history to the app logger.
                diag = new Diag(ctx.signals, { info() {}, warn() {}, error() {}, debug() {} });
                diag.quiet = true;
                diag.on('available', (ok) => { if (!ok) forget(); });
                diag.on('frame', (f) => {
                    if (f.ecu !== target || f.uds[0] !== 0x6F) return;
                    if (!waiting || !waiting(f.uds)) {
                        conflict = true;
                        forget();
                    }
                });
                await diag.init();
            }
            return diag.available && !conflict;
        },
        async probe(ready, forControl) {
            if (claimed || waiting) return 'BUSY';
            matched = false;
            const allowed = () => ready() && sessionLive() && !claimed;
            if (!allowed() || !await this.connect() || !allowed()) return 'LINK UNAVAILABLE';
            const id = await read(0xF150);
            if (!allowed() || !id || id.length !== 3 || id.every(v => !v) || id.every(v => v === 255)) return 'ID NOT RECEIVED';
            const index = id.toString('hex').toUpperCase();
            if (require('./kit/twin_dme').TWIN.includes(index)) return 'DUAL DME UNSUPPORTED';
            const sw = await read(0xF195);
            if (!allowed() || !sw || sw.length > 32 || sw.every(v => !v) || sw.every(v => v === 255)) return 'SW NOT RECEIVED';
            const sample = await read(0x62FD);
            if (!allowed() || !live()) return 'CANCELLED';
            if (!sample || sample.length !== 2 || sample.readUInt16BE(0) > 10000) return 'UNSUPPORTED';
            if (!forControl) return index + ' / SW OK / ' + sample.toString('hex').toUpperCase();
            if (sample.readUInt16BE(0) === 1000) return 'OTHER OWNER?';
            matched = true;
            return true;
        },
        async compatible(current) {
            const result = await this.probe(current || sessionLive, true);
            if (result !== true) throw new Error(result);
            return true;
        },
        async open() {
            if (!matched || !valid()) return false;
            claimed = true;
            const ack = await exchange(0x2F, [0x60, 0xFD, 3, 3, 232]);
            if (!ack || !valid()) return false;
            const sample = await read(0x62FD);
            return !!(valid() && sample && sample.length === 2 && sample.readUInt16BE(0) === 1000);
        },
        async oem() {
            if (!claimed) return false;
            claimed = matched = false;
            // A matching returnControlToECU acknowledgement confirms hand-back.
            // Neither commanded percentage nor physical travel proves OEM.
            return !!await exchange(0x2F, [0x60, 0xFD, 0]);
        },
    };
}

// Display-only build. Keep the adapter available for isolated mock tests.
const EXHAUST_CONTROL_ENABLED = false;
function linkFor(ctx, sessionLive) {
    return EXHAUST_CONTROL_ENABLED ? vehicleLink(ctx, sessionLive) : null;
}

module.exports = { Exhaust, vehicleLink, linkFor };
