'use strict';

// Use Kit's serialized native calls. A notification wins over any older getter.
// Keep the availability callback for the life of the proxy, not one per reconnect.
function attach(signals, diag, definition, instance) {
    const { id, iface, fields } = definition;
    const records = diag.model[id].fields;
    let closed = false, proxy = null, retry = null, epoch = 0, online = null;
    let startup = null, previouslyOnline = false;
    const report = (message) => {
        if (diag.log) diag.log(id + ' ' + message);
    };
    const schedule = [350, 1200, 3000, 5000];
    function supported(method) {
        return !!method && (typeof method !== 'object' || method.id !== 0);
    }
    const tasks = fields.map(() => ({ revision: 0, timer: null, installed: false, handler: 0 }));

    function later(fn, attempt) {
        if (closed || attempt >= schedule.length) return;
        retry = setTimeout(() => {
            retry = null;
            fn(attempt + 1);
        }, schedule[attempt]);
    }
    function down(p) {
        if (p && p.shutdown) Promise.resolve().then(() => p.shutdown()).catch(() => {});
    }
    function cancelReads() {
        clearTimeout(startup);
        epoch++;
        tasks.forEach((job) => {
            clearTimeout(job.timer);
            job.timer = null;
        });
    }
    // Initial delivery is provider-dependent. Never call a getter for an
    // event-only field. One fresh subscription, only when no sample arrived
    // and the native binding can release the exact existing registration.
    function awaitFirst(i) {
        const job = tasks[i], f = records[i], p = proxy, session = epoch;
        if (closed || !online || !job.installed || f.getter || !f.notify ||
            job.seen === session || job.armed === session) return;
        job.armed = session;
        job.timer = setTimeout(async () => {
            job.timer = null;
            if (closed || !online || p !== proxy || session !== epoch || job.seen === session) return;
            report(fields[i] + ' no initial notification');
            if (typeof p.unsubscribe !== 'function' || !Number.isInteger(job.token) || job.token < 0) return;
            try {
                await p.unsubscribe(job.token);
            } catch (e) {
                if (!closed && p === proxy) report(fields[i] + ' retain existing subscription');
                return;
            }
            if (closed || p !== proxy) return;
            job.handler++;
            job.installed = false;
            job.token = null;
            f.status = 'Resubscribing';
            report(fields[i] + ' resubscribe after silence');
            subscribe(0);
        }, 2500);
    }
    function read(i, attempt) {
        const job = tasks[i], f = records[i], p = proxy;
        if (closed || !online || !f.getter || job.timer || job.seen === epoch) return;
        if (!job.installed && f.status !== 'Failed') return;
        if (!attempt && job.started === epoch) return;
        job.started = epoch;
        const session = epoch, revision = job.revision;
        function current() {
            return !closed && p === proxy && session === epoch && job.seen !== session && revision === job.revision;
        }
        f.sync = 'Reading ' + (attempt + 1);
        report(fields[i] + ' getter request ' + (attempt + 1));
        Promise.resolve().then(() => current() && p.getValue(fields[i], 3000)).then((v) => {
            if (!current()) {
                if (!closed) report(fields[i] + ' ignored superseded getter');
                return;
            }
            if (v === undefined || v === null || (definition.usable && !definition.usable(v, i))) {
                throw new Error('No usable initial value');
            }
            report(fields[i] + ' first=getter attempt=' + (attempt + 1));
            f.sync = 'Getter';
            job.seen = session;
            diag.data(id, i, v);
        }).catch(() => {
            if (!current()) return;
            report(fields[i] + ' getter failed attempt=' + (attempt + 1));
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
            awaitFirst(i);
            read(i, 0);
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
        if (attempt < schedule.length) {
            startup = setTimeout(() => confirmAvailability(p, attempt + 1), schedule[attempt]);
        }
    }
    async function subscribe(attempt) {
        let failed = false;
        for (let i = 0; i < fields.length; i++) {
            const job = tasks[i], f = records[i], p = proxy;
            if (closed || job.installed || f.status === 'Connecting field' || f.status === 'Unsupported') continue;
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
                        if (job.seen !== epoch) report(fields[i] + ' first=notification');
                        job.seen = epoch;
                        clearTimeout(job.timer);
                        job.timer = null;
                        f.sync = 'Notification';
                        diag.data(id, i, v);
                    });
                }
                if (closed) return;
                job.installed = true;
                f.status = f.notify ? 'Subscribed' : 'Getter only';
                awaitFirst(i);
                read(i, 0);
            } catch (err) {
                if (closed) return;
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
            record.event = event && event.id;
            record.notify = supported(event);
            record.getter = supported(f && f.getter);
            report(name + ' getter=' + (record.getter ? 'yes' : 'no') + ' notify=' + (record.notify ? 'yes' : 'no'));
            record.schema = f && f.schema;
            record.status = record.notify || record.getter ? 'Connecting' : 'Unsupported';
            record.sync = record.notify || record.getter ? 'Waiting' : '-';
            if (id === 'MD' && !i && f && f.schema && Array.isArray(f.schema.e)) {
                const dl = f.schema.e.find((e) => e.n === 'displayDriveLogicGearbox');
                record.enums = dl && dl.t === 'Enum' ? dl.e : null;
            }
        });
        if (fields.every((key, i) => records[i].status === 'Unsupported')) return diag.availability(id, 'Unsupported');
        try {
            const p = await signals.proxy(iface, instance || '1');
            if (closed) return down(p);
            proxy = p;
            // Register onReceive in the native subscription itself. A provider
            // may publish its initial field value before subscribe resolves.
            await subscribe(0);
            if (closed) return;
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
