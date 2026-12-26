'use strict';

const mgu = require('./kit/mgu');
const { decode, iface, field, member } = require('./mode');
const { Widget } = require('./widget');
const { Panel } = require('./panel');

function background(ctx) {
    const hud = new Widget('hud', ctx.log);
    const panel = new Panel(ctx.log, ctx.settings);
    let subscription = null;
    let state = null;
    let stopped = false;
    let paused = false;

    let listener;

    function paint() {
        const current = stopped || paused ? null : state;
        hud.show(ctx.settings.get('hud') === true && current ? current.value : null);
        panel.update(ctx.settings, ctx.settings.get('cluster') === true ? current : null);
        if (listener) listener(state);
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
        function failed(sub) {
            if (sub.error) return 'error';
            return sub.available ? null : 'disconnected';
        }
        function receive(payload) {
            if (subscription !== session) return;
            const issue = session.sub && failed(session.sub);
            if (issue) {
                if (state.value) invalidate(issue);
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
                const issue = failed(sub);
                if (issue && state.value) invalidate(issue);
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
        listener = null;
        process.removeListener('exit', stop);
        release();
        panel.dispose();
    }

    ctx.settings.onChange(sync);
    if (ctx.app) ctx.app.on('shutdown', stop);
    if (ctx.onPanic) ctx.onPanic((on) => { paused = on; sync(); });
    process.once('exit', stop);
    sync();
    return { stop, observe(fn) { listener = fn; fn(state); } };
}

mgu.run({
    background,
    start(ctx) {
        const drive = ctx.background || background(ctx);
        require('./menu')(ctx, drive);
    },
});
