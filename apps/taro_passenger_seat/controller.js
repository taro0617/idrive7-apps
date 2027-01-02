'use strict';

const { FORWARD, BACKWARD } = require('./seat');
const { move, recall, SLIDE, HEIGHT, REST, MANUAL } = require('./movement');
const { positions, check } = require('./memory');

const directions = {
    BTN_FWD: [SLIDE, FORWARD], BTN_BACK: [SLIDE, BACKWARD],
    BTN_UP: [HEIGHT, FORWARD], BTN_DOWN: [HEIGHT, BACKWARD],
    BTN_RFWD: [REST, FORWARD], BTN_RBACK: [REST, BACKWARD]
};

const slots = { BTN_MEM1: 1, BTN_MEM2: 2 };

function controller(ctx, seat, moving, draw) {
    const store = positions(ctx.dataDir);
    let saveTimer;
    let active, queued, polling, delay, interval, expiry;
    let status = 'Checking passenger seat', ready = false, closed = false, panic = false;
    function show() {
        if (!closed) draw({ active, status, picking: !!saveTimer });
    }
    function message(text) {
        clearTimeout(expiry);
        status = text;
        expiry = null;
        if (text && !closed) expiry = setTimeout(() => { status = ''; show(); }, 6000);
    }
    function disarm() {
        clearTimeout(saveTimer);
        saveTimer = null;
    }
    function abort(reason) {
        disarm();
        queued = null;
        if (active) active.reason = reason;
    }
    async function poll() {
        if (closed || panic || active || polling) return;
        polling = true;
        try {
            const counts = await seat.position();
            if (counts) ready = true;
            if (!ready) status = 'Passenger seat not responding';
            else if (!expiry) status = '';
        } catch (e) {
            if (!ready) status = e.message;
        } finally {
            polling = false;
            show();
            if (queued) runPending();
        }
    }
    async function execute(job) {
        if (job.slot) {
            const index = job.slot - 1;
            const target = job.save ? null : store.get(index);
            if (target) return recall(seat, job, target);
            const pos = check(await seat.position());
            if (!job.cancelled()) store.save(index, pos);
            return;
        }
        const pair = directions[job.key];
        await move(seat, job, pair[0], pair[1], MANUAL);
    }
    async function runPending() {
        if (active || polling || !queued || closed || panic) return;
        const job = queued;
        queued = null;
        if (!ready || moving()) {
            message(!ready ? 'Seat module not responding' : 'Only while parked');
            return show();
        }
        job.cancelled = () => {
            if (moving()) job.reason = 'Vehicle not parked';
            return !!job.reason;
        };
        active = job;
        message('');
        show();
        try {
            await execute(job);
        } catch (e) {
            if (e.message !== 'Stop') message(e.message);
            if (e.message !== job.reason) queued = null;
        } finally {
            active = null;
            show();
            if (queued) runPending();
        }
    }
    function click(key) {
        if (closed || panic) return;
        if (key === 'BTN_MEMSAVE') {
            if (active || queued) return;
            if (saveTimer) disarm();
            else saveTimer = setTimeout(() => { disarm(); show(); }, 10000);
            return show();
        }
        const slot = slots[key];
        if (!slot && !directions[key]) return;
        if (active && (slot || active.slot || key === active.key)) return abort('Stop');
        if (queued && (slot || queued.slot)) return abort('Stop');
        const save = !!saveTimer;
        disarm();
        if (active) abort('Stop');
        queued = { key, slot, save };
        return runPending();
    }
    function visible(name, shown) {
        if (name !== 'MAIN') return;
        clearTimeout(delay);
        if (!shown) {
            disarm();
            if ((active && active.slot) || (queued && queued.slot)) abort('Stop');
            show();
        }
        if (!shown) delay = setTimeout(() => {
            if (!ctx.ui.isVisible('MAIN')) abort('Screen closed');
        }, 600);
    }
    function shutdown() {
        closed = true;
        abort('Shutdown');
        clearInterval(interval);
        [delay, expiry].forEach(clearTimeout);
    }
    if (ctx.onPanic) ctx.onPanic(on => {
        panic = on;
        if (on) abort('Stop all');
    });
    ctx.ui.onVisible(visible);
    if (ctx.app) ctx.app.on('shutdown', shutdown);
    show();
    interval = setInterval(poll, 2000);
    poll();
    return { click, shutdown };
}
module.exports = { controller, directions };
