'use strict';

function interval(metres) {
    if (!Number.isFinite(metres) || metres < 0) return 400;
    return metres <= 100 ? 200 : metres <= 300 ? 300 : 400;
}

// Event-driven trailing coalescing. No heartbeat or frame queue.
// The caller reports an upload through commit(), not a signalled input.
class TbtClock {
    constructor(clock) {
        this.clock = clock || { now: Date.now, later: setTimeout, cancel: clearTimeout };
        this.epoch = 0;
        this.handle = null;
        this.last = null;
    }
    commit() { this.last = this.clock.now(); }
    stop() {
        this.epoch++;
        if (this.handle !== null) this.clock.cancel(this.handle);
        this.handle = this.last = null;
    }
    request(metres, refresh) {
        const now = this.clock.now(), limit = interval(metres);
        const due = this.last === null ? now : Math.min(now + limit, this.last + limit);
        if (this.handle !== null && this.due === due) return;
        if (this.handle !== null) this.clock.cancel(this.handle);
        const epoch = ++this.epoch;
        this.handle = null;
        if (due <= now) return refresh();
        this.due = due;
        this.handle = this.clock.later(() => {
            if (epoch !== this.epoch) return;
            this.handle = null;
            refresh();
        }, due - now);
    }
}

module.exports = { interval, TbtClock };
