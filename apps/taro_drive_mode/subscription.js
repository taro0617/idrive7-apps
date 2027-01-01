'use strict';

// Use Kit's serialized native calls. A notification wins over any older getter.
// Keep the availability callback for the life of the proxy, not one per reconnect.
function attach(signals, diag, definition, instance) {
    const { id, iface, fields } = definition;
    const records = diag.model[id].fields;
    let probes = null;
    let closed = false, proxy = null, retry = null, epoch = 0, online = null;
    let startup = null, previouslyOnline = false;
    const report = (message) => {
        if (diag.debug && diag.debug.enabled) {
            const failed = /failed|timeout|unavailable|missing|unsupported|no installed/i.test(message);
            diag.debug.event('subscription', { id, message }, failed ? 'error' : null);
        } else if (diag.log) diag.log(id + ' ' + message);
    };
    const schedule = [350, 1200, 3000, 5000];
    function supported(method) {
        return !!method && (typeof method !== 'object' || method.id !== 0);
    }
    const events = require('./debug_events');
    const tasks = fields.map(() => ({ revision: 0, timer: null, installed: false, handler: 0 }));

    function later(fn, attempt) {
        if (closed || attempt >= schedule.length) return;
        retry = setTimeout(() => {
            retry = null;
            fn(attempt + 1);
        }, schedule[attempt]);
    }
    const links = definition.routeState && diag.navLinks;
    function down(p) {
        if (probes && p === proxy) { probes.detach(); probes = null; }
        if (links) return links.release(p);
        if (p && p.shutdown) Promise.resolve().then(() => p.shutdown()).catch(() => {});
    }
    function cancelReads() {
        clearTimeout(startup);
        epoch++;
        tasks.forEach((job) => {
            job.attempt = 0;
            clearTimeout(job.timer);
            job.timer = null;
        });
    }
    // One deadline per missing field, including the gap between cycles.
    // A healthy event-only field has no age limit and no scheduled work.
    // Each route source uses snapshot + event. The Guidance camera
    // sibling and the drivetrain keep their existing recovery policy.
    const isRoute = (i) => definition.routeState === fields[i] || (id === 'NAV' && fields[i] === 'guidanceState');
    function recover(i) {
        const job = tasks[i], f = records[i], p = proxy, session = epoch;
        if (isRoute(i) || tasks[i].probe) return;
        if (closed || !online || !job.installed || job.timer || job.seen === session || job.busy || job.pending === session) return;
        const attempt = job.attempt || 0;
        if (attempt >= 9) {
            f.sync = 'Retry limit';
            if (diag.debug) diag.debug.event('service.retry.limit', { id, field: fields[i] }, 'error');
            return;
        }
        if (!f.getter && !job.tracked && attempt) return;
        const wait = !job.tracked ? 2500 : attempt && attempt % 3 === 0 ? 180000 : 3000;
        job.timer = setTimeout(async () => {
            job.timer = null;
            if (closed || !online || session !== epoch || p !== proxy || job.seen === session) return;
            job.attempt = attempt + 1;
            report(fields[i] + ' missing cycle=' + (1 + Math.floor(attempt / 3)) + ' retry=' + (1 + attempt % 3));
            if (f.getter) return read(i, attempt + 1);
            if (typeof p.unsubscribe !== 'function' || !Number.isInteger(job.token) || job.token < 0) {
                f.sync = 'Waiting (no token)';
                report(fields[i] + ' no safe unsubscribe token; keeping handler');
                return;
            }
            job.busy = true;
            try {
                await p.unsubscribe(job.token);
            } catch (e) {
                job.busy = false;
                if (!closed && p === proxy) recover(i);
                return;
            }
            if (closed || p !== proxy) return;
            // A provider reset can occur while unsubscribe is in flight.
            // Restore exactly this registration even if a late sample arrived.
            job.busy = false;
            job.handler++;
            job.installed = false;
            job.token = null;
            f.status = 'Resubscribing';
            subscribe(0, i);
        }, wait);
    }

    function deliver(i, value) {
        const job = tasks[i], f = records[i];
        if (job.probe) {
            // No powertrain validation, retry loop, render or vehicle action for button samples.
            job.seen = epoch;
            f.live = true;
            f.sample = value;
            f.rxAt = Date.now();
            if (diag.debug && diag.debug.ready) {
                events.received(diag.debug, id, fields[i], value, f.sync, true, f.event, iface, f.rxAt);
            }
            return;
        }
        const valid = !job.tracked || (definition.validSample || definition.usable)(value, i, f.schema);
        if (diag.debug && diag.debug.ready) {
            events.received(diag.debug, id, fields[i], value, f.sync, valid, f.event, iface);
        }
        if (valid) {
            clearTimeout(job.timer);
            job.timer = null;
            job.seen = epoch;
            job.attempt = 0;
        } else {
            job.seen = null;
            recover(i);
        }
        diag.data(id, i, value, valid);
    }
    function read(i, attempt) {
        const job = tasks[i], f = records[i], p = proxy;
        if (closed || !online || job.pending === epoch || !f.getter || job.timer || job.seen === epoch) return;
        if (!job.installed && f.status !== 'Failed') return;
        if (!attempt && job.started === epoch) return;
        job.started = epoch;
        const session = epoch, revision = job.revision;
        function current() {
            return !closed && p === proxy && session === epoch && job.seen !== session && revision === job.revision;
        }
        job.pending = session;
        f.sync = 'Reading ' + (attempt + 1);
        report(fields[i] + ' getter request ' + (attempt + 1));
        Promise.resolve().then(() => current() && p.getValue(fields[i], 3000)).then((v) => {
            if (job.pending === session) job.pending = null;
            if (!current()) {
                recover(i);
                if (!closed) report(fields[i] + ' ignored superseded getter');
                return;
            }
            if (v === undefined || v === null || (definition.usable && !definition.usable(v, i))) {
                throw new Error('No usable initial value');
            }
            report(fields[i] + ' first=getter attempt=' + (attempt + 1));
            f.sync = 'Getter';
            deliver(i, v);
        }).catch((err) => {
            if (job.pending === session) job.pending = null;
            if (!current()) return recover(i);
            if (diag.debug) diag.debug.event('getter.failed', { id, field: fields[i], attempt: attempt + 1,
                timeout: /timed? ?out/i.test(String(err)) }, 'error');
            if (isRoute(i) || job.probe) {
                f.sync = 'Getter failed / await notification';
                report(fields[i] + ' initial read failed; wait for event');
                return;
            }
            report(fields[i] + ' getter failed attempt=' + (attempt + 1));
            if (job.tracked) {
                f.sync = job.attempt >= 9 ? 'Read failed' : 'Retry';
                return recover(i);
            }
            if (attempt >= 2) { f.sync = 'Read failed'; return; }
            f.sync = 'Retry';
            job.timer = setTimeout(() => {
                job.timer = null;
                read(i, attempt + 1);
            }, [350, 1200][attempt]);
        });
    }
    function available(up) {
        if (closed || online === up) return;
        online = up;
        if (probes) probes.available(up);
        if (up) previouslyOnline = true;
        report(up ? 'online' : 'offline');
        cancelReads();
        records.forEach((f, i) => {
            f.sync = up ? (f.getter ? 'Pending' : 'Await event') : 'Offline';
            if (f.status === 'Unsupported') f.sync = '-';
        });
        diag.availability(id, up ? 'Online' : 'Offline');
        if (up) fields.forEach((key, i) => {
            if (records[i].notify && !records[i].getter) report(key + ' waiting for initial notification');
            if (records[i].getter) read(i, 0);
            else recover(i);
        });
    }
    // Older bindings may not report the first availability edge. Check
    // the local proxy flag during startup only. Never poll vehicle fields.
    function confirmAvailability(p, attempt) {
        if (closed || p !== proxy || online === true) return;
        if (!p.isAvailable) {
            // A binding with neither an initial edge nor a local flag can
            // still complete a bounded startup read after subscription.
            if (online === null) available(true);
            return;
        }
        try {
            if (p.isAvailable()) return available(true);
        } catch (err) { /* Keep waiting for the availability event. */ }
        if (diag.debug) diag.debug.event('availability.timeout', { id, attempt }, 'error');
        if (attempt < schedule.length) {
            startup = setTimeout(() => confirmAvailability(p, attempt + 1), schedule[attempt]);
        }
    }
    async function subscribe(attempt, only) {
        let failed = false;
        for (let i = 0; i < fields.length; i++) {
            const job = tasks[i], f = records[i], p = proxy;
            if (only !== undefined && only !== i) continue;
            if (closed || job.busy || job.installed || f.status === 'Connecting field' || f.status === 'Unsupported') continue;
            f.status = 'Connecting field';
            try {
                if (f.notify) {
                    const handler = ++job.handler;
                    job.token = await signals.on(p, fields[i], (v) => {
                        if (closed || p !== proxy || handler !== job.handler) return;
                        // A first notification can precede the provider-up
                        // callback. Do not revive a previously lost service.
                        if (online === false && previouslyOnline) return;
                        job.revision++;
                        if (online !== true) available(true);
                        if (job.firstEvent !== epoch) {
                            job.firstEvent = epoch;
                            report(fields[i] + ' first=notification');
                        }
                        f.sync = 'Notification';
                        deliver(i, v);
                    });
                }
                if (closed) return;
                job.installed = true;
                f.status = f.notify ? 'Subscribed' : 'Getter only';
                if (f.getter && job.started !== epoch) read(i, 0);
                else recover(i);
            } catch (err) {
                if (closed) return;
                if (diag.debug) diag.debug.event('subscription.failed', { id, field: fields[i] }, 'error');
                f.status = 'Failed';
                // A failed notifier must not prevent a supported startup read.
                if (f.getter) read(i, 0);
                failed = true;
            }
        }
        if (failed && !retry) later(subscribe, attempt);
        else if (!failed && !attempt) report('handlers installed');
    }
    async function connect(attempt) {
        let cfg;
        try { cfg = signals.loadConfig(iface); }
        catch (err) {
            report('no installed interface');
            diag.availability(id, 'Unsupported');
            fields.forEach((key, i) => { records[i].status = 'Unsupported'; });
            return;
        }
        fields.forEach((name, i) => {
            const f = cfg.fields && cfg.fields[name], record = records[i];
            const event = (f && f.event) || (cfg.events && cfg.events[name]);
            tasks[i].probe = !!events.buttonFields(id, name);
            record.iface = iface;
            record.name = name;
            record.event = event && event.id;
            record.notify = supported(event);
            record.getter = supported(f && f.getter);
            report(name + ' getter=' + (record.getter ? 'yes' : 'no') + ' notify=' + (record.notify ? 'yes' : 'no'));
            record.schema = f && f.schema;
            tasks[i].tracked = !!definition.validSample || id === 'FES';
            record.status = record.notify || record.getter ? 'Connecting' : 'Unsupported';
            record.sync = record.notify || record.getter ? 'Waiting' : '-';
            if (id === 'MD' && !i && f && f.schema && Array.isArray(f.schema.e)) {
                const dl = f.schema.e.find((e) => e.n === 'displayDriveLogicGearbox');
                record.enums = dl && dl.t === 'Enum' ? dl.e : null;
            }
        });
        if (fields.every((key, i) => records[i].status === 'Unsupported')) return diag.availability(id, 'Unsupported');
        try {
            const open = () => signals.proxy(iface, instance || '1');
            const p = await (links ? links.acquire(open) : open());
            if (closed) return down(p);
            proxy = p;
            // Register onReceive in the native subscription itself. A provider
            // may publish its initial field value before subscribe resolves.
            await subscribe(0);
            if (closed) return;
            if (diag.debug && diag.debug.probes) probes = diag.debug.probes.bind(id, p, cfg, online);
            try {
                await signals.onAvailable(p, (up) => { if (proxy === p) available(up); });
            } catch (err) {
                report('availability callback unavailable; checking local flag');
            }
            if (closed) return;
            confirmAvailability(p, 0);
        } catch (err) {
            if (closed) return;
            down(proxy);
            proxy = null;
            online = null;
            previouslyOnline = false;
            tasks.forEach((job) => { job.installed = false; });
            cancelReads();
            diag.availability(id, 'Failed');
            records.forEach((f) => { if (f.status !== 'Unsupported') f.status = 'Failed'; });
            later(connect, attempt);
        }
    }
    connect(0);
    return () => {
        if (closed) return;
        closed = true;
        clearTimeout(retry);
        cancelReads();
        down(proxy);
        diag.availability(id, 'Closed');
        records.forEach((f) => { f.status = 'Closed'; f.sync = '-'; });
    };
}

module.exports = { attach };
