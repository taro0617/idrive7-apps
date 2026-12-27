'use strict';

const mgu = require('./kit/mgu');
const { decode, iface, field, member } = require('./mode');
const { Hud } = require('./hud');
const { normalize, coordinate, offsets, modeOffsets } = require('./layout');
const { Panel } = require('./panel');
const { diagnostics, attach, raw } = require('./gearbox');
const { definitions, snapshot, leverGate } = require('./vehicle');

function background(ctx) {
    const settings = ctx.settings;
    normalize(settings);
    const hud = new Hud(ctx.log, settings);
    const panel = new Panel(ctx.log, settings);
    const diag = diagnostics(Date.now);
    const model = diag.model;
    const active = new Map();
    const specs = definitions();
    let state = null, listener, stopped = false, paused = false, checkVisible = false;
    const enabled = (name) => settings.get(name) === true;
    const detail = () => enabled('cluster') && enabled('clusterDetail');

    function paint() {
        const current = stopped || paused ? null : state;
        hud.update(enabled('hud') ? current : null);
        if (active.has('FES') && checkVisible) diag.fes(current && current.value);
        if (listener) listener(state);
    }

    function cluster() {
        const view = snapshot(model, state);
        panel.render(!stopped && !paused && enabled('cluster'), state, view);
        if (!checkVisible) return;
        const rows = [];
        rows.push(['Guidance / BMW, CarPlay, AA', view.guidance + '   ' +
            [view.native, view.carplay, view.android].map((v) => v === undefined ? '?' : String(v)).join('   /   ')]);
        rows.push(['Gear   /   Program + DL', view.gear + '   /   ' + (view.shift || '--')]);
        rows.push(['Lever gate / display', (view.selector === undefined ? 'No field' : view.selector || '?') + ' / ' +
            (view.mode === 'Paddle' ? 'Paddle' : view.mode)]);
        rows.push([view.engineLabel + ' / STEERING / SUSPENSION',
            [view.engine, view.steering, view.suspension].join('   /   ')]);
        specs.forEach((def) => {
            const svc = model[def.id];
            const status = svc.fields.map((r) => r.status + ' / ' + (r.sync || '-')).join('    ');
            rows.push([def.id + '    ' + svc.availability, status]);
        });
        model.cluster = { mode: view.mode, rows };
    }

    function fes(payload, issue) {
        const next = issue ? { value: null, quality: issue } :
            decode(payload && typeof payload === 'object' ? payload[member] : undefined);
        next.updatedAt = Date.now();
        const changed = !state || next.name !== state.name || next.quality !== state.quality;
        state = next;
        if (changed) { paint(); cluster(); }
    }

    // PT/MD retain their CHECK counters even while running for the cluster.
    // No gear or route callback touches HUD, drives a signal or calls a setter.
    // CHECK-only comparison trace. Read existing notifications, including
    // selector candidates that the display decoder intentionally ignores.
    const observed = new Map();
    function trace(id, index, payload) {
        if (!checkVisible || paused || stopped || !payload) return;
        if (id !== 'VI' && id !== 'PT' && id !== 'MD') return;
        if (id === 'MD' && index) return;
        const name = model[id].fields[index];
        let value = payload;
        if (id === 'VI' && index) {
            value = {};
            for (const key of Object.keys(payload)) {
                if (/gear|shift|stage|program|lever|selector|paddle|schalt|wahlhebel/i.test(key)) {
                    value[key] = payload[key];
                }
            }
        }
        const text = raw(value, true);
        if (observed.get(name) === text) return;
        observed.set(name, text);
        ctx.log.info('[GearTrace] ' + Date.now() + ' ' + id + '/' + index + ' ' + text);
    }

    const sink = {
        model,
        data(id, index, payload) {
            if (id === 'FES') return fes(payload);
            trace(id, index, payload);
            const f = model[id].fields[index];
            if (id === 'MD' || id === 'PT') {
                const old = f.changes, wasLive = f.live;
                diag.data(id, index, payload);
                if (wasLive && old === f.changes) return;
            } else {
                if (f.live && f.sample === payload && id !== 'VI') return;
                if (id === 'VI' && f.live && f.sample && payload) {
                    const prev = f.sample;
                    const sameGate = leverGate(payload, f.schema) === leverGate(prev, f.schema);
                    if (sameGate && (index ? prev.statusGearSelectionDrive === payload.statusGearSelectionDrive :
                        prev.statusActualGearDrive === payload.statusActualGearDrive &&
                        prev.statusActualStageDrive === payload.statusActualStageDrive)) return;
                }
                f.sample = payload;
                f.live = true;
            }
            cluster();
        },
        availability(id, value) {
            const svc = model[id];
            if (checkVisible && (id === 'VI' || id === 'MD' || id === 'PT') && value !== svc.availability) {
                ctx.log.info('[GearTrace] ' + Date.now() + ' ' + id + ' ' + value);
                if (value !== 'Online') svc.fields.forEach((f) => observed.delete(f));
            }
            if (id === 'MD' || id === 'PT') diag.availability(id, value);
            else {
                svc.availability = value;
                if (value !== 'Online') svc.fields.forEach((f) => { f.live = false; f.sample = null; });
            }
            if (id === 'FES' && value !== 'Online') fes(null, 'disconnected');
            cluster();
        },
    };

    // Kit's software HU and BENCH supply watch/feed only for FES.
    function previewFes() {
        let ended = false, watch, timer;
        const pending = ctx.signals.watch(iface, '1', {
            [field]: (v) => { if (!ended && (!watch || watch.available && !watch.error)) fes(v); },
        }, ctx.log);
        pending.then((sub) => {
            if (ended) return;
            watch = sub;
            if (sub.error) return fes(null, 'unsupported');
            timer = setInterval(() => {
                if ((sub.error || !sub.available) && state && state.value) fes(null, 'disconnected');
            }, 250);
        }).catch(() => { if (!ended) fes(null, 'unknown'); });
        return () => {
            ended = true;
            clearInterval(timer);
            pending.then((sub) => sub.shutdown()).catch((err) => ctx.log.warn(String(err)));
            fes(null, 'disconnected');
        };
    }

    function sync() {
        const live = !stopped && !paused;
        const checking = live && checkVisible;
        const expanded = live && detail();
        if (!checking) diag.resume();
        for (const def of specs) {
            const id = def.id;
            const wanted = checking || (id === 'FES' ? live && (enabled('hud') || enabled('cluster')) :
                id === 'PT' ? false : expanded);
            if (!wanted && active.has(id)) {
                const end = active.get(id);
                active.delete(id);
                end();
            }
            if (!wanted || active.has(id)) continue;
            const injected = id === 'FES' && (!ctx.signals.hasNative || !ctx.signals.hasNative());
            active.set(id, injected ? previewFes() : attach(ctx.signals, sink, def, def.instance));
        }
        if (checking) diag.fes(state && state.value);
        paint();
        cluster();
    }

    function stop() {
        if (stopped) return;
        stopped = true;
        listener = null;
        process.removeListener('exit', stop);
        sync();
        hud.dispose();
        panel.dispose();
    }

    ctx.settings.onChange((key) => {
        if (!key || ['hud', 'cluster', 'clusterDetail', 'clusterIcon', 'clusterAuto'].includes(key)) return sync();
        const moveGear = offsets.indexOf(key) >= 0;
        const moveMode = modeOffsets.indexOf(key) >= 0;
        if (!moveGear && !moveMode && !['clusterX', 'clusterY', 'hudX', 'hudY', 'hudThickness'].includes(key)) return;
        const accepted = coordinate(settings, key);
        if (accepted !== settings.get(key)) return settings.set(key, accepted, 'app');
        if (moveGear || moveMode) panel.reposition();
        else if (key.indexOf('hud') === 0) hud.place();
    });
    if (ctx.app) ctx.app.on('shutdown', stop);
    if (ctx.onPanic) ctx.onPanic((on) => { paused = on; sync(); });
    process.once('exit', stop);
    specs.forEach((s) => {
        if (!model[s.id]) model[s.id] = { availability: 'Unknown', fields: s.fields.map(() => ({ status: 'Waiting' })) };
    });
    sync();
    return {
        stop, check: diag,
        checking(visible) {
            checkVisible = visible;
            observed.clear();
            if (visible) ctx.log.info('[GearTrace] ' + Date.now() + ' CHECK start (latest samples follow)');
            sync();
            if (visible) {
                const vi = model.VI.fields[0].schema;
                if (vi && Array.isArray(vi.e)) {
                    const fields = vi.e.filter((e) => e && e.n).map((e) => e.n);
                    ctx.log.info('[GearTrace] VI/0 fields ' + fields.join(','));
                }
                for (const id of ['VI', 'MD', 'PT']) {
                    model[id].fields.forEach((f, i) => { if (f.live) trace(id, i, f.sample); });
                }
            }
        },
        observe(fn) { listener = fn; fn(state); },
    };
}

mgu.run({
    background,
    start(ctx) {
        const drive = ctx.background || background(ctx);
        require('./menu')(ctx, drive);
    },
});
