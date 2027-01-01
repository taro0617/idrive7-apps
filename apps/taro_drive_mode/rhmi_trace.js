'use strict';

// Observe this TARO instance only. No status, entry or screen request originates
// here. Keep lifecycle milestones for the next recording, never raw SDK payloads.
module.exports = function rhmiTrace(ctx, debug) {
    const app = ctx.app;
    const boot = { version: ctx.spec.version, run: Date.now() - Math.round(process.uptime() * 1000),
        reason: tag(app && app.startReason), rhmi: !!(app && app.rhmiApplication) };
    const cleanup = [];
    let seq = 0, stopped = false, attached = false, prior = null;
    function tag(value) {
        const v = value && value.name || value;
        return typeof v === 'string' && /^[A-Z_]{1,40}$/.test(v) ? v :
            Number.isInteger(v) ? v : 'UNKNOWN';
    }
    function uptime() { return Math.round(process.uptime() * 1000); }
    function send(topic, fields, failed) {
        if (stopped || !debug.ready) return;
        try {
            debug.event(topic, Object.assign({ run: boot.run, upMs: uptime() }, fields), failed ? 'error' : null);
        } catch (_) { /* logging must never interfere with HMI calls */ }
    }
    function listen(source, key, fn) {
        if (!source || typeof source.on !== 'function') return;
        source.on(key, fn);
        cleanup.push(() => source.removeListener && source.removeListener(key, fn));
    }

    // Observe both the call and its settlement without changing the original
    // receiver, arguments, returned Promise, or rejection path. No SDK file edits.
    function traceCall(target, key, topic, action) {
        if (!target || typeof target[key] !== 'function') return;
        const original = target[key], own = Object.prototype.hasOwnProperty.call(target, key);
        function observed() {
            const init = key === 'initialized';
            if (stopped || (!debug.ready && !init)) return original.apply(this, arguments);
            const id = ++seq, start = uptime(), session = debug.session;
            const fields = { id, action };
            if (action === 'page') {
                const page = (ctx.spec.screens || []).find(s => s.name === arguments[0]);
                fields.screen = page ? page.name : 'OTHER';
            }
            if (topic === 'rhmi.report') {
                fields.stack = prior;
                fields.method = key;
            }
            if (init) boot.initAtMs = start;
            send(topic, Object.assign({ phase: 'request' }, fields));
            function finish(ok) {
                if (stopped) return;
                const ms = uptime();
                if (init) { boot.initEndMs = ms; boot.initialized = ok; }
                if (session === debug.session) send(topic, Object.assign({
                    phase: ok ? 'resolved' : 'failed', elapsedMs: ms - start
                }, fields), !ok);
            }
            try {
                const result = original.apply(this, arguments);
                if (result && typeof result.then === 'function') result.then(() => finish(true), () => finish(false));
                else finish(true);
                return result;
            } catch (err) {
                finish(false);
                throw err;
            }
        }
        try {
            target[key] = observed;
            cleanup.push(() => {
                if (target[key] !== observed) return;
                if (own) target[key] = original;
                else delete target[key];
            });
        } catch (_) { /* read-only SDK: retain passive stack events */ }
    }

    listen(app, 'appStatusProxyReady', () => send('app.statusReady', {}));
    listen(app, 'entryPointExecute', (uuid, reason) => send('rhmi.entry', { reason: tag(reason) }));
    listen(app, 'shutdown', event => send('app.shutdown', { reason: tag(event && event.reason) }));
    traceCall(app, 'initialized', 'app.lifecycle', 'initialized');
    traceCall(app, 'registerActive', 'app.lifecycle', 'active');
    traceCall(app, 'registerHmiVisible', 'rhmi.report', 'FOCUS');
    traceCall(app, 'unregisterHmiVisible', 'rhmi.report', 'DEFAULT');
    function attach(ui) {
        if (stopped || attached || !ui) return;
        attached = true;
        boot.uiAtMs = uptime();
        const rhmi = ui.rhmi;
        listen(rhmi, 'applicationStackChanged', stack => {
            const shown = !!stack && typeof stack === 'object' && 'ROOT_APP' in stack;
            const count = shown && Array.isArray(stack.ROOT_APP) ? stack.ROOT_APP.length : 0;
            const repeated = prior !== null && prior.shown === shown;
            prior = { shown, count, repeated, id: ++seq };
            send('rhmi.stack', prior);
        });
        traceCall(rhmi, 'openEntryState', 'rhmi.open', 'entry');
        traceCall(rhmi, 'openState', 'rhmi.open', 'page');
        if (ui.onFocus) ui.onFocus((screen, focus) => send('rhmi.focus', { screen, focus }));
    }
    return {
        attach,
        snapshot() { send('app.lifecycle', Object.assign({ action: 'snapshot', stack: prior }, boot)); },
        sample() {
            if (stopped || !debug.ready || debug.level === 'ERROR') return null;
            const id = ++seq, start = uptime(), session = debug.session;
            send('exhaust.auto', { id, phase: 'begin' });
            return (current, sample) => {
                if (session === debug.session) send('exhaust.auto', { id, phase: 'end',
                    elapsedMs: uptime() - start, current, valid: typeof sample === 'boolean' });
            };
        },
        stop() {
            stopped = true;
            cleanup.splice(0).forEach(fn => fn());
        }
    };
};
