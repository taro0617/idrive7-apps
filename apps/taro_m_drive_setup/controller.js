'use strict';

const { current, label, sources, request } = require('./setup');
const { connect } = require('./transport');

// Status always comes from the provider. A setter reply acknowledges the request only.
function create(signals, redraw) {
    const samples = {}, services = {};
    let selection = 0, last = null, stopped = false, reading = false, timer;
    let values = current(samples);
    function snapshot() {
        return { page: selection, values, services, last, reading };
    }
    function observe(field, sample, sequence) {
        samples[field] = sample;
        const next = current(samples);
        if (last && sequence > last.sent && sources[last.key] === field && !last.observed && sample &&
            next[last.key] === last.value && (!last.program || last.program === next.program)) {
            last.observed = true;
            clearTimeout(timer);
            redraw();
        }
        if (Object.keys(next).some(k => next[k] !== values[k])) {
            values = next;
            redraw();
        }
    }
    const transport = connect(signals, observe, (id, up, failure) => {
        if (failure) services[failure] = 'No events';
        else services[id] = up ? 'Online' : 'Offline';
        if (!failure && !up && last && (last.service === id || (id === 'vi' && last.key === 'logic'))) {
            clearTimeout(timer);
            last = null;
        }
        redraw();
    });

    async function press(key, value, program) {
        if (stopped || (last && last.pending)) return;
        const command = request(key, value, program, values);
        if (!command) return;
        clearTimeout(timer);
        const job = last = { key, value, program, service: command.service, sent: transport.sequence(),
            name: key === 'logic' ? program + value : key.toUpperCase() + '  /  ' + label(key, value),
            pending: true, observed: false, reply: 'Sending' };
        redraw();
        try {
            await transport.send(command);
            if (last !== job || stopped) return;
            job.reply = 'Accepted';
        } catch (err) {
            if (last !== job || stopped) return;
            job.reply = String(err && err.message || err).slice(0, 29);
            job.error = true;
        }
        job.pending = false;
        if (!job.observed) timer = setTimeout(() => {
            if (!stopped && last === job) { job.expired = true; redraw(); }
        }, 4000);
        redraw();
    }

    async function refresh() {
        if (reading || stopped) return;
        reading = true;
        redraw();
        try { await transport.refresh(); }
        finally { reading = false; if (!stopped) redraw(); }
    }
    function page(i) {
        if (i >= 0 && i < 3 && i !== selection) { selection = i; redraw(); }
    }
    function stop() {
        stopped = true;
        clearTimeout(timer);
        last = null;
        return transport.stop();
    }
    return { snapshot, press, refresh, page, start: transport.start, stop };
}

module.exports = { create };
