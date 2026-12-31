'use strict';

// One optional read-only proxy. A request is never queued behind another
// read. Only a running route needs periodic refresh without movement.
function poll(signals, receive, debug, contract) {
    const { names, query, nearest } = contract;
    let nextRead = 0, tracking = false;
    // A valid camera-only contract can coexist with a HU that rejects
    // a mixed request. Downgrade only on an explicit list error.
    let cameraOnly = false, cameraEpoch = 0;
    let camera = contract.camera !== false, turns = contract.turns || null;
    const fallback = require('./tbt_view').viewReader(signals, contract.links);
    let generation = turns && turns.revision;
    function emit(value, issue, reply) {
        if (camera) receive(value, issue, !!reply);
    }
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
        cameraOnly = false;
        epoch++;
        if (!up) {
            fallback.reset();
            if (turns) turns.list(null, generation);
            clearTimeout(timer);
            timer = null;
            emit(null, 'offline');
        } else {
            failures = 0;
            if (!busy) schedule(0);
        }
    }
    async function ask() {
        if (closed || busy || online === false) return;
        busy = true;
        const attempt = cameraEpoch;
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
            const reader = turns, route = generation, useCamera = camera;
            const requestTurns = !!reader && !(cameraOnly && useCamera);
            const reply = await signals.call(proxy, names.query, query(useCamera, requestTurns), 900);
            if (closed || revision !== epoch) return;
            const liveCamera = useCamera && camera && attempt === cameraEpoch;
            failures = 0;
            delay = Math.max(0, 1000 - (Date.now() - began));
            let reason = 'no camera in view';
            const late = Date.now() - began > 1000;
            const value = liveCamera && nearest(reply, (why) => { reason = why; });
            const rejected = reason.indexOf('query error') === 0;
            if (!late && rejected && liveCamera && reader && reader === turns && requestTurns) {
                cameraOnly = true;
                if (debug && debug.ready) debug.event('camera.filter', { mode:'camera only', reason }, 'error');
            }
            if (liveCamera && debug && debug.ready) {
                try { require('./debug_events').queryResult(debug, reply, late ? null : value, late ? 'late reply' : reason); }
                catch (_) { debug.event('camera.debug.failed', {}, 'error'); }
            }
            if (debug && late && liveCamera) debug.event('camera.timeout', { method: names.query, ms: Date.now() - began }, 'error');
            tracking = !late && !!value;
            if (!late && reader && reader === turns && route === generation) {
                reader.list(requestTurns ? reply : null, route);
                if (reader.needsView && reader.needsView()) fallback.read(reader, route);
            }
            if (liveCamera) emit(tracking ? value : null, late ? 'late reply' : tracking ? 'query' : reason, reply);
        } catch (_) {
            if (closed || online === false) return;
            if (debug && camera && attempt === cameraEpoch) debug.event('camera.query.failed', { method: names.query }, 'error');
            if (attempt === cameraEpoch) emit(null, 'failed');
            tracking = false;
            if (++failures >= 3) {
                delay = 30000;
                const stale = proxy;
                proxy = null;
                online = null;
                epoch++;
                cancel(stale);
                if (attempt === cameraEpoch) emit(null, 'retry limit');
            } else delay = 2000;
        } finally {
            busy = false;
            nextRead = Date.now() + delay;
            if (!closed && online !== false && (turns || tracking || (failures > 0 && failures < 3))) schedule(delay);
        }
    }
    ask();
    const stop = () => {
        closed = true;
        fallback.stop();
        clearTimeout(timer);
        const current = proxy;
        proxy = null;
        cancel(current);
    };
    stop.configure = (enabled, next) => {
        if (closed || (camera === enabled && turns === next && generation === (next && next.revision))) return;
        if (camera !== enabled) { cameraEpoch++; cameraOnly = false; }
        camera = enabled;
        if (turns !== next || generation !== (next && next.revision)) {
            fallback.reset();
            cameraOnly = false;
        }
        turns = next;
        generation = turns && turns.revision;
        if (!camera) tracking = false;
        if (!busy && online !== false && failures < 3) schedule(Math.max(0, nextRead - Date.now()));
    };
    stop.wake = wake;
    return stop;
}


module.exports = { poll };
