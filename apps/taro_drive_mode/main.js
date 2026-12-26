'use strict';

const mgu = require('./kit/mgu');
const { decode, iface, field, member } = require('./mode');
const { Widget } = require('./widget');

function background(ctx) {
    const widgets = { hud: new Widget('hud', ctx.log), cluster: new Widget('panel', ctx.log) };
    let subscription = null;
    let state = null;
    let stopped = false;
    let paused = false;

    function paint() {
        Object.keys(widgets).forEach((key) => {
            const enabled = !stopped && !paused && ctx.settings.get(key) === true;
            widgets[key].show(enabled && state ? state.value : null);
        });
    }

    function invalidate(quality) {
        state = { value: null, quality, updatedAt: Date.now() };
        paint();
    }

    function release() {
        const old = subscription;
        subscription = null;
        invalidate('disconnected');
        if (!old) return;
        clearInterval(old.timer);
        // A watch may still be starting when the second switch goes off.
        old.pending.then((sub) => sub.shutdown()).catch((err) => ctx.log.warn(String(err)));
    }

    function subscribe() {
        const session = {};
        subscription = session;
        invalidate('unknown');
        function receive(payload) {
            if (subscription !== session) return;
            if (session.sub && !session.sub.available) {
                if (state.value) invalidate('disconnected');
                return;
            }
            const next = decode(payload && typeof payload === 'object' ? payload[member] : undefined);
            next.updatedAt = Date.now();
            state = next;
            paint();
        }
        session.pending = ctx.signals.watch(iface, '1', { [field]: receive }, ctx.log);
        session.pending.then((sub) => {
            if (subscription !== session) return;
            session.sub = sub;
            if (sub.error) {
                ctx.log.warn('FES: ' + sub.error);
                invalidate('unsupported');
                return;
            }
            // Availability is local proxy state. A quiet on-change field is not a timeout.
            session.timer = setInterval(() => {
                if (!sub.available && state.value) invalidate('disconnected');
            }, 250);
        }).catch((err) => {
            if (session === subscription) {
                ctx.log.warn('FES watch: ' + err);
                invalidate('unknown');
            }
        });
    }

    function sync() {
        const on = !paused && !stopped && (ctx.settings.get('hud') === true || ctx.settings.get('cluster') === true);
        if (!on) release();
        else if (!subscription) subscribe();
        else paint();
    }

    function stop() {
        if (stopped) return;
        stopped = true;
        process.removeListener('exit', stop);
        release();
    }

    ctx.settings.onChange(sync);
    if (ctx.app) ctx.app.on('shutdown', stop);
    if (ctx.onPanic) ctx.onPanic((on) => { paused = on; sync(); });
    process.once('exit', stop);
    sync();
    return { stop };
}

mgu.run({
    background,
    start(ctx) {
        // The kit wires SET_HUD and SET_CLUSTER and keeps their saved values.
        // A foreground-only host can start without a background session.
        if (!ctx.background) background(ctx);
    },
});
