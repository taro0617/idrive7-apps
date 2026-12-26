'use strict';

const mgu = require('./kit/mgu');
const { decode, iface, field, member } = require('./mode');
const { Hud } = require('./hud');
const { normalize, coordinate } = require('./layout');
const { Panel } = require('./panel');

function background(ctx) {
    normalize(ctx.settings);
    const hud = new Hud(ctx.log, ctx.settings);
    const panel = new Panel(ctx.log, ctx.settings);
    let subscription = null;
    let state = null;
    let stopped = false;
    let paused = false;

    let listener;

    function paint() {
        const current = stopped || paused ? null : state;
        hud.update(ctx.settings.get('hud') === true ? current : null);
        panel.update(ctx.settings.get('cluster') === true ? current : null);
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
        hud.dispose();
        panel.dispose();
    }

    const geometry = { clusterX: panel, clusterY: panel, hudX: hud, hudY: hud, hudThickness: hud };
    ctx.settings.onChange((key) => {
        if (key === 'hud' || key === 'cluster' || !key) return sync();
        const output = geometry[key];
        if (!output) return;
        const accepted = coordinate(ctx.settings, key);
        if (accepted !== ctx.settings.get(key)) return ctx.settings.set(key, accepted, 'app');
        output.place();
    });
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
