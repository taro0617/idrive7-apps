'use strict';

// One pending turn. Outputs are never called from a SOME/IP callback.
// Each effect reads the latest store, including intervening invalidations.
function outputs(log, draw) {
    const dirty = new Set();
    let ticket = null;
    let closed = false;
    function flush() {
        if (ticket !== null) clearImmediate(ticket);
        ticket = null;
        if (closed || !dirty.size) return;
        const work = Array.from(dirty);
        dirty.clear();
        for (const key of work) {
            try { draw[key](); }
            catch (error) { log.warn(key + ' output: ' + error.message); }
        }
    }
    function request(key) {
        if (closed) return;
        dirty.add(key);
        if (ticket === null) ticket = setImmediate(flush);
    }
    function cancel() {
        if (ticket !== null) clearImmediate(ticket);
        dirty.clear();
        ticket = null;
    }
    return { request, flush, cancel, stop() { closed = true; cancel(); } };
}

function isolated(name, log, run, reset) {
    try { return run(); }
    catch (error) {
        if (reset) {
            try { reset(); } catch (_) { /* target already gone */ }
        }
        log.warn(name + ' output: ' + error.message);
    }
}

module.exports = { isolated, outputs };
