'use strict';

// One optional read-only proxy. A request is never queued behind another
// camera read. The timer is armed only while one of the targets is enabled.
function poll(signals, receive, debug, contract) {
    const { names, query, nearest } = contract;
    let nextRead = 0, tracking = false;
    function wake() {
        if (closed || busy || online === false || timer || Date.now() < nextRead) return;
        // A series of failed reads must not disable cameras for the trip.
        // Only new vehicle movement may reopen the list after cooldown.
        if (failures >= 3) failures = 0;
        ask();
    }
    let closed = false, proxy = null, timer, busy = false, epoch = 0, online = null, failures = 0;
    function cancel(p) {
        if (contract.links) return contract.links.release(p);
        if (p && p.shutdown) Promise.resolve().then(() => p.shutdown()).catch(() => {});
    }
    function schedule(ms) {
        clearTimeout(timer);
        if (!closed) timer = setTimeout(() => { timer = null; ask(); }, ms);
    }
    function availability(p, up) {
        if (closed || proxy !== p || online === up) return;
        online = up;
        epoch++;
        if (!up) {
            clearTimeout(timer);
            timer = null;
            receive(null, 'offline');
        } else {
            failures = 0;
            if (!busy) schedule(0);
        }
    }
    async function ask() {
        if (closed || busy || online === false) return;
        busy = true;
        let delay = 1000;
        try {
            if (!proxy) {
                const open = () => signals.proxy(names.list, names.instance);
                const p = await (contract.links ? contract.links.acquire(open) : open());
                if (closed) return cancel(p);
                proxy = p;
                if (signals.onAvailable) await signals.onAvailable(p, (up) => availability(p, !!up));
                if (closed) return;
                if (online === null && p.isAvailable && p.isAvailable()) availability(p, true);
                if (online === false) return;
            }
            const revision = epoch, began = Date.now();
            const reply = await signals.call(proxy, names.query, query(), 900);
            if (closed || revision !== epoch) return;
            failures = 0;
            delay = Math.max(0, 1000 - (Date.now() - began));
            let reason = 'no camera in view';
            const value = nearest(reply, (why) => { reason = why; });
            if (debug && debug.ready) {
                try { require('./debug_events').queryResult(debug, reply, value, reason); }
                catch (_) { debug.event('camera.debug.failed', {}, 'error'); }
            }
            const late = Date.now() - began > 1000;
            if (debug && late) debug.event('camera.timeout', { method: names.query, ms: Date.now() - began }, 'error');
            tracking = !late && !!value;
            receive(tracking ? value : null, late ? 'late reply' : tracking ? 'query' : reason);
        } catch (_) {
            if (closed) return;
            if (debug) debug.event('camera.query.failed', { method: names.query }, 'error');
            receive(null, 'failed');
            tracking = false;
            if (++failures >= 3) {
                delay = 30000;
                const stale = proxy;
                proxy = null;
                online = null;
                epoch++;
                cancel(stale);
                receive(null, 'retry limit');
            } else delay = 2000;
        } finally {
            busy = false;
            nextRead = Date.now() + delay;
            if (!closed && online !== false && (tracking || (failures > 0 && failures < 3))) schedule(delay);
        }
    }
    ask();
    const stop = () => {
        closed = true;
        clearTimeout(timer);
        const current = proxy;
        proxy = null;
        cancel(current);
    };
    stop.wake = wake;
    return stop;
}


module.exports = { poll };
