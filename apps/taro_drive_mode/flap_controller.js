'use strict';

const UNKNOWN = 'UNKNOWN';
const HOLD_MS = 15000;
const CHECK_MS = 2000;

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


module.exports = { Exhaust };
