'use strict';

// Use Kit's serialized native calls. A notification wins over any older getter.
// Keep the availability callback for the life of the proxy, not one per reconnect.
function attach(signals, diag, definition, instance) {
    const { id, iface, fields } = definition;
    const records = diag.model[id].fields;
    let closed = false, proxy = null, retry = null, epoch = 0, online = null;
    let startup = null;
    const tasks = fields.map(() => ({ revision: 0, timer: null, installed: false }));

    function later(fn) {
        if (!closed) retry = setTimeout(fn, 5000);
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
    function read(i, attempt) {
        const job = tasks[i], f = records[i], p = proxy;
        if (closed || !online || !f.getter || job.timer || job.seen === epoch) return;
        if (!job.installed && f.status !== 'Failed') return;
        if (!attempt && job.started === epoch) return;
        job.started = epoch;
        const session = epoch, revision = job.revision;
        function current() {
            return !closed && p === proxy && session === epoch && revision === job.revision;
        }
        f.sync = 'Reading ' + (attempt + 1);
        Promise.resolve().then(() => current() && p.getValue(fields[i], 3000)).then((v) => {
            if (!current()) return;
            if (v === undefined || v === null || (definition.usable && !definition.usable(v))) {
                throw new Error('No usable initial value');
            }
            f.sync = 'Getter';
            job.seen = session;
            diag.data(id, i, v);
        }).catch(() => {
            if (!current()) return;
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
        cancelReads();
        records.forEach((f, i) => {
            f.sync = up ? (f.getter ? 'Pending' : 'Await event') : 'Offline';
            if (f.status === 'Unsupported') f.sync = '-';
        });
        diag.availability(id, up ? 'Online' : 'Offline');
        if (up) fields.forEach((key, i) => read(i, 0));
    }
    // Older bindings may not report the first availability edge. Check
    // the local proxy flag during startup only. Never poll vehicle fields.
    function confirmAvailability(p, attempt) {
        if (closed || p !== proxy || online === true || !p.isAvailable) return;
        try {
            if (p.isAvailable()) return available(true);
        } catch (err) { /* Keep waiting for the availability event. */ }
        if (attempt < 3) {
            startup = setTimeout(() => confirmAvailability(p, attempt + 1), [350, 1200, 3000][attempt]);
        }
    }
    async function subscribe() {
        let failed = false;
        for (let i = 0; i < fields.length; i++) {
            const job = tasks[i], f = records[i], p = proxy;
            if (closed || job.installed || f.status === 'Unsupported') continue;
            f.status = 'Connecting';
            try {
                if (f.notify) {
                    await signals.on(p, fields[i], (v) => {
                        if (closed || p !== proxy || online === false) return;
                        job.revision++;
                        if (online === null) available(true);
                        job.seen = epoch;
                        clearTimeout(job.timer);
                        f.sync = 'Notification';
                        diag.data(id, i, v);
                    });
                }
                if (closed) return;
                job.installed = true;
                f.status = f.notify ? 'Subscribed' : 'Getter only';
                read(i, 0);
            } catch (err) {
                if (closed) return;
                f.status = 'Failed';
                // A failed notifier must not prevent a supported startup read.
                if (f.getter) read(i, 0);
                failed = true;
            }
        }
        if (failed) later(subscribe);
    }
    async function connect() {
        let cfg;
        try { cfg = signals.loadConfig(iface); }
        catch (err) {
            diag.availability(id, 'Unsupported');
            fields.forEach((key, i) => { records[i].status = 'Unsupported'; });
            return;
        }
        fields.forEach((name, i) => {
            const f = cfg.fields && cfg.fields[name], record = records[i];
            const event = (f && f.event) || (cfg.events && cfg.events[name]);
            record.event = event && event.id;
            record.notify = !!event;
            record.getter = !!(f && f.getter);
            record.schema = f && f.schema;
            record.status = event || record.getter ? 'Connecting' : 'Unsupported';
            record.sync = event || record.getter ? 'Waiting' : '-';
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
            await signals.onAvailable(p, (up) => { if (proxy === p) available(up); });
            if (closed) return;
            if (online === null && p.isAvailable) available(!!p.isAvailable());
            await subscribe();
            confirmAvailability(p, 0);
        } catch (err) {
            if (closed) return;
            down(proxy);
            proxy = null;
            online = null;
            cancelReads();
            diag.availability(id, 'Failed');
            records.forEach((f) => { if (f.status !== 'Unsupported') f.status = 'Failed'; });
            later(connect);
        }
    }
    connect();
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
