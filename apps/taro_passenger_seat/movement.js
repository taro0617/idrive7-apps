'use strict';

const { FORWARD, BACKWARD, valid } = require('./seat');
const { check } = require('./memory');
const SLIDE = 0, HEIGHT = 1, REST = 2;
const MANUAL = 20000;

const TOLERANCE = 40;
async function move(seat, job, axis, direction, duration, target) {
    const started = Date.now();
    const deadline = started + duration;
    const cancelled = () => job.cancelled() || Date.now() >= deadline;
    const history = [];
    let resend = 0;
    const restoring = target !== undefined;
    try {
        while (!cancelled()) {
            if (Date.now() >= resend) {
                await seat.command(axis, direction, cancelled);
                resend = Date.now() + 800;
            }
            if (cancelled()) break;
            await new Promise(resolve => setTimeout(resolve, 250));
            if (cancelled()) break;
            const counts = await seat.position();
            const now = Date.now();
            // A missing position must never extend the manual limit.
            if (cancelled()) break;
            if (restoring && (!counts || !valid(counts[axis]))) throw new Error('Seat position lost');
            if (!counts) continue;
            const value = counts[axis];
            if (restoring) {
                const delta = target - value;
                if (Math.abs(delta) <= TOLERANCE || (delta > 0) !== (direction === FORWARD)) return;
            }
            history.push({ time: now, value });
            while (now - history[0].time > 950) history.shift();
            if (now - history[0].time >= 700 && Math.abs(value - history[0].value) < 15) {
                if (restoring) throw new Error('Seat movement stalled');
                return;
            }
        }
        if (job.cancelled()) throw new Error(job.reason);
        if (restoring) throw new Error('Seat recall timed out');
    } finally {
        await seat.stop(axis);
    }
}

async function recall(seat, job, target) {
    check(target);
    for (const axis of [REST, SLIDE, HEIGHT]) {
        if (job.cancelled()) return;
        const current = check(await seat.position());
        if (job.cancelled()) return;
        const delta = target[axis] - current[axis];
        if (Math.abs(delta) <= TOLERANCE) continue;
        await move(seat, job, axis, delta > 0 ? FORWARD : BACKWARD, 25000, target[axis]);
        if (job.cancelled()) return;
        const stopped = check(await seat.position());
        if (Math.abs(stopped[axis] - target[axis]) > TOLERANCE) throw new Error('Seat target missed');
    }
}

module.exports = { move, recall, SLIDE, HEIGHT, REST, MANUAL };
