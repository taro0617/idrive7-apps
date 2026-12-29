'use strict';

const mgu = require('./kit/mgu');
const { decode, iface, field, member } = require('./mode');
const { Hud } = require('./hud');
const { hudIndicator } = require('./gear');
const { normalize, coordinate, modeOffsets } = require('./layout');
const { Panel } = require('./panel');
const { diagnostics, attach, raw } = require('./gearbox');
const { definitions, readRpm, snapshot, leverGate, confirmedPosition } = require('./vehicle');

function background(ctx) {
    const settings = ctx.settings;
    const { UsbDebug } = require('./usb_debug');
    const debug = new UsbDebug();
    // Small, volatile CHECK trace. Keep this independent of the USB queue and
    // never forward SDK payloads, diagnostic packets or addresses to the UI.
    let firstFailure = '', feedback = '--', handBack = 'No return ACK this session';
    const history = { HUD: [], MAP: [], NAV: [], flap: [] };
    const issue = /NRC|TIMEOUT|INVALID SAMPLE|NO VALID|ERROR|UNAVAILABLE|CONFLICT|LOST|UNSUPPORTED|FAILED|BUSY|REFUSED/;
    const line = (topic, message) => {
        const rows = history[topic];
        if (!rows || (rows.length && rows[0].message === message)) return;
        rows.unshift({ at: Date.now(), message });
        if (rows.length > 12) rows.pop();
    };
    // Observe existing controller events even with the disk writer disabled.
    debug.observeExhaust = (topic, data) => {
        let note;
        if (topic === 'exhaust.request') note = 'request ' + data.operation;
        else if (topic === 'exhaust.response') note = data.operation + ' ' +
            (data.negativeCode !== undefined ? 'NRC ' + data.negativeCode : data.valid ? 'ACK' : 'NO VALID REPLY');
        else if (topic === 'exhaust.feedback') {
            const valid = Number.isFinite(data.percent) && data.percent >= 0 && data.percent <= 100;
            note = data.family + (valid ? ' sample ' + data.percent.toFixed(1) + '%' : ' INVALID SAMPLE');
        }
        else if (topic === 'exhaust.error') note = data.timeout ? 'TIMEOUT' : 'TRANSPORT ERROR';
        else note = data.stage || data.status || data.request || data.result;
        if (!note) return;
        if (topic === 'exhaust.feedback') feedback = note;
        if (data.operation === 'OEM' && topic === 'exhaust.request') handBack = 'Waiting for OEM reply';
        if (data.operation === 'OEM' && topic === 'exhaust.response') handBack = note;
        if (topic === 'exhaust.state' && data.status === 'OEM FAILED') handBack = 'OEM unconfirmed';
        if (topic === 'exhaust.state' && data.status === 'OFF' && handBack === 'Awaiting hand-back') handBack = 'No confirmed return';
        if (topic === 'exhaust.state' && data.state === 'OEM') handBack = 'OEM ACK (control only)';
        if (topic === 'exhaust.state' && data.status === 'LINK LOST') handBack = 'Link lost / unconfirmed';
        const rejected = topic === 'exhaust.state' && data.state === 'UNKNOWN' &&
            !['CHECKING', 'RETURNING', 'OFF'].includes(data.status);
        if (!firstFailure && (rejected || issue.test(note))) firstFailure = note;
        line('flap', note);
    };
    const events = require('./debug_events');
    debug.bind(settings, ctx.spec.settings);
    // Kit loads persisted Settings before background(), including autostart
    // without a CID. Never reset existing switches or read a second copy.
    // Position and size choices are Kit list rows, not static HU component strings.
    for (const item of ctx.spec.settings) {
        if (item.sheetSteps) item.steps = item.sheetSteps;
    }
    normalize(settings);
    const init = (message) => {
        if (!debug.enabled) ctx.log.info('[DriveInit] ' + Date.now() + ' ' + message);
        else if (debug.ready && /^Shift /.test(message)) debug.event('shift.status', { reason: lights.reason, rpm: lights.rpm });
    };
    const { ShiftLights } = require('./detail');
    function stopCalibration() {
        if (settings.get('hudModePreview') !== 'off') settings.set('hudModePreview', 'off', 'app');
        for (const key of ['clusterCameraPreview', 'hudCameraPreview', 'hudDriveLogicPreview', 'hudGearPreview']) {
            if (settings.get(key)) settings.set(key, false, 'app');
        }
    }
    stopCalibration();
    const lights = new ShiftLights(settings);
    const { Cameras, speedInput, names } = require('./camera');
    const cameras = new Cameras(settings, cluster, (message) => { if (!debug.enabled) init(message); });
    cameras.debug = debug;
    lights.cameras = cameras;
    const hud = new Hud(ctx.log, settings, lights);
    const panel = new Panel(ctx.log, settings, lights);
    hud.debug = hud.strip.debug = debug;
    panel.debug = panel.detail.debug = debug;
    hud.audit = panel.audit = line;
    const diag = diagnostics(Date.now);
    const model = diag.model;
    const active = new Map();
    const specs = definitions();
    const nav = specs.find((s) => s.id === 'NAV');
    const cameraDart = nav.fields.length;
    const combined = Object.assign({}, nav, { fields: nav.fields.concat(names.dart) });
    const validRoute = nav.usable;
    combined.usable = (v, i) => i === cameraDart ? !!v && typeof v === 'object' : validRoute(v);
    specs.push(speedInput);
    let withCamera = false;
    let state = null, listener, stopped = false, paused = false, checkVisible = false;
    let nativeRoute = 'Unknown';
    const nativeSignals = ctx.signals.hasNative && ctx.signals.hasNative();
    const liveSession = () => !stopped && !paused && !sleeping && !ignitionOff;
    const exhaustLive = () => liveSession() && !starting && (!nativeSignals || ignitionKnownOn);
    const enabled = (name) => settings.get(name) === true;
    // Supplied only by the local HUD BENCH adapter, never by the vehicle SDK.
    const benchSample = !nativeSignals && typeof ctx.signals.hudBenchSample === 'function' &&
        ctx.signals.hudBenchSample;
    const detail = () => enabled('cluster') && (enabled('clusterDetail') || enabled('clusterShiftPreview'));

    let sleeping = false, ignitionOff = false, starting = false;
    let ignitionKnownOn = false;
    const monitors = [];
    const { Exhaust, linkFor } = require('./exhaust');
    // A persisted switch is never authority to take control after restarts.
    if (settings.get('exhaustFlap')) settings.set('exhaustFlap', false, 'app');
    let flapLink = null;
    try { flapLink = linkFor(ctx, exhaustLive, debug); }
    catch (_) { firstFailure = 'ADAPTER INIT ERROR'; flapLink = null; }
    const linkIssue = !flapLink && (history.flap.length ? history.flap[0].message : firstFailure || 'NO NATIVE LINK');
    const exhaust = new Exhaust(flapLink, () => {
        debug.event('exhaust.state', {
            state: exhaust.confirmed, requested: exhaust.requested, owned: exhaust.owner, status: exhaust.message
        }, exhaust.confirmed === 'UNKNOWN' && exhaust.message !== 'OFF' ? 'error' : null);
        if (stopped) return;
        if (settings.get('exhaustFlap') !== exhaust.requested) settings.set('exhaustFlap', exhaust.requested, 'app');
        line('flap', 'switch ' + (settings.get('exhaustFlap') ? 'ON' : 'OFF') + ' / ' + exhaust.confirmed);
        if (exhaust.changeUI) exhaust.changeUI();
        cluster();
    });
    // Preview is separate from the confirmed control status and expires
    // even if the diagnostic screen stops refreshing.
    let preview = 0, expiry = null, readStatus = 'NOT READ', readSession = 0, reading = false;
    let testing = false;
    function testVisible(open) {
        testing = open;
        if (!open) clearTests();
        cluster();
    }
    function parkedForTest() {
        const fields = model.VI.fields;
        const actual = fields[0].live && fields[0].sample;
        const backup = fields[1].live && fields[1].sample;
        return testing && checkVisible && liveSession() && !starting &&
            (!nativeSignals || ignitionKnownOn) && actual && confirmedPosition(actual, backup) === 'P';
    }
    function endPreview() {
        clearTimeout(expiry);
        preview = 0;
    }
    function clearTests() {
        endPreview();
        readSession++;
        readStatus = 'NOT READ';
    }
    function previewIcon(alpha) {
        endPreview();
        if ((alpha === 1 || alpha === 0.5) && enabled('cluster') && parkedForTest() && !exhaust.pending && !exhaust.requested) {
            preview = alpha;
            expiry = setTimeout(() => { endPreview(); cluster(); }, 10000);
        }
        cluster();
    }
    async function readFlap() {
        if (reading || !parkedForTest() || exhaust.requested || exhaust.pending) return;
        endPreview();
        cluster();
        const session = ++readSession;
        const ready = () => session === readSession && !!parkedForTest();
        reading = true;
        readStatus = 'READING';
        try {
            const result = flapLink && flapLink.probe ? await flapLink.probe(ready) : 'NO NATIVE LINK';
            if (ready()) readStatus = result;
            debug.event('exhaust.check', { result });
        } catch (_) {
            if (ready()) readStatus = 'NO RESPONSE';
        } finally {
            reading = false;
        }
    }
    function outputReady(widget) {
        return liveSession() && (!starting || widget.hasImage());
    }
    let rawRpm, lastShiftReason, lastShiftLog = 0;
    function diagnoseShift() {
        const reason = lights.reason || 'active';
        const now = Date.now();
        if (reason === lastShiftReason || (lastShiftLog && now - lastShiftLog < 1500)) return;
        lastShiftReason = reason;
        lastShiftLog = now;
        init('Shift ' + reason + ' raw=' + rawRpm + ' rpm=' + lights.rpm + ' program=' + lights.mode +
            ' MAP=' + panel.value + ' HUD=' + enabled('hud'));
    }

    // Give native guidance the whole HUD, including camera/preview and
    // gear layers. Never acquire a surface just to await the first FES sample.
    function hudAllowed() {
        return enabled('hud') && outputReady(hud) && nativeRoute !== 'Active';
    }

    function hudLight() {
        return hudAllowed() ? lights.display('hud') : null;
    }

    let nextCheckSample = 0;
    function sampleSpeed(rpm) {
        const changed = lights.sample(rpm, lights.mode);
        if (debug.ready && changed) debug.event('shift.frame', {
            mode: lights.mode, reason: lights.reason, hud: hudLight(), map: lights.display('map')
        }, null, 'shiftFrame');
        if (lights.reason !== lastShiftReason) diagnoseShift();
        if (checkVisible && Date.now() >= nextCheckSample) {
            nextCheckSample = Date.now() + 1000;
            cluster();
            return;
        }
        if (!changed) return;
        if (!cameras.get('cluster')) panel.refreshLight();
        hud.setFrame(hudLight());
    }

    function paint() {
        const current = liveSession() ? state : null;
        const on = hudAllowed();
        const preview = settings.get('hudModePreview');
        const icon = !on ? null : preview && preview !== 'off' ? hud.modeSprite(preview) :
            current && current.quality === 'valid' ? hud.visual(current.name) : null;
        const frame = hudLight();
        if (hud.value && !on) line('HUD', 'release: ' + (!enabled('hud') ? 'master OFF' :
            !liveSession() ? 'session inactive' : nativeRoute === 'Active' ? 'BMW ACTIVE' : 'startup'));
        if (on) hud.render(icon, frame);
        else hud.render(null, null, null);
        if (debug.ready) debug.event('output.hud', { mode: icon, frame, reason: lights.reason }, null, 'hudFrame');
        if (active.has('FES') && checkVisible) diag.fes(current && current.value);
        if (listener) listener(current);
    }

    // Never enqueue an image in a timeout. Even a callback that was already
    // runnable must still own this exact transition (including N -> P -> N).
    const LETTER_HOLD_MS = 500;
    let candidate = null;
    function settleLetter(position) {
        const letter = /^[PRN]$/.test(position) ? position : null;
        if (candidate && candidate.letter === letter) return !candidate.ready;
        if (candidate && candidate.timer !== null) {
            clearTimeout(candidate.timer);
            debug.event('gear.cancel', { letter: candidate.letter, next: letter });
        }
        candidate = null;
        if (!letter) return false;

        const job = { letter, ready: false, timer: null };
        candidate = job;
        debug.event('gear.wait', { letter, delay: LETTER_HOLD_MS });
        const current = () => candidate === job && liveSession() && !starting;
        // Let pending signal callbacks run before committing the frame.
        job.timer = setTimeout(() => {
            if (!current()) return;
            job.timer = null;
            setImmediate(commitLetter);
        }, LETTER_HOLD_MS);
        function commitLetter() {
            if (!current()) return;
            job.ready = true;
            debug.event('gear.stable', { letter });
            cluster();
        }
        return true;
    }

    function cluster() {
        const view = snapshot(model, state);
        const changedRoute = nativeRoute !== view.guidance;
        nativeRoute = view.guidance;
        if (changedRoute) {
            line('NAV', 'BMW ' + nativeRoute);
            paint();
        }
        if (debug.ready) debug.event('gear.decoded', {
            position: view.position, selector: view.selector, gear: view.gear, mode: view.mode, shift: view.shift,
            dl: view.step, program: view.program, guidance: view.guidance
        }, null, 'gear');
        const showLetters = detail() || (enabled('hud') && enabled('hudGearEnabled'));
        view.letterPending = settleLetter(showLetters && liveSession() && !starting ? view.position : null);
        if (panel.view && panel.view.guidance !== view.guidance) {
            init('MAP guidance=' + view.guidance + ' VI=' + (view.position || '?') +
                ' gear=' + view.gear + ' program=' + view.mode + ' DL=' + (view.step || '-') +
                ' engine=' + view.engine + ' steering=' + view.steering + ' suspension=' + view.suspension);
        }
        if ((preview || reading || readStatus !== 'NOT READ') && !parkedForTest()) clearTests();
        if (preview && (!enabled('cluster') || exhaust.requested || exhaust.pending)) endPreview();
        view.flapPreview = preview;
        view.flap = exhaust.confirmed;
        const on = outputReady(panel) && enabled('cluster');
        const previous = panel.value;
        panel.render(on, state, view);
        if (debug.ready) debug.event('output.cluster', { layout: panel.value, on, mode: state && state.name,
            gear: view.gear, engine: view.engine, engineSource: view.engineLabel, steering: view.steering, suspension: view.suspension,
            visible: panel.hasImage() }, null, 'clusterFrame');
        if (previous !== panel.value) line('MAP', (panel.value || 'off') + ' / ' +
            (!on ? 'master or session off' : !detail() ? 'icon only' :
            nativeRoute === 'Active' ? 'guidance' : 'normal ' + nativeRoute));
        if (previous !== panel.value) init('MAP layout=' + panel.value + ' subscribed VI=' + active.has('VI') +
            ' MD=' + active.has('MD') + ' FES=' + active.has('FES'));
        diagnoseShift();
        const hudOn = hudAllowed();
        let mark = null;
        const letterPreview = enabled('hudGearPreview');
        const calibrating = letterPreview || enabled('hudDriveLogicPreview');
        if (!benchSample && view.position !== 'P' && calibrating) {
            for (const key of ['hudDriveLogicPreview', 'hudGearPreview']) {
                if (enabled(key)) settings.set(key, false, 'app');
            }
        }
        if (benchSample && calibrating && outputReady(hud) && !starting && nativeRoute !== 'Active') {
            mark = benchSample(letterPreview, view);
        } else if (hudOn && !starting) {
            // Only a confirmed P permits a calibration sample on a vehicle.
            if (view.position === 'P' && calibrating) mark = letterPreview ? 'P' : '3';
            else mark = hudIndicator(view, settings);
        }
        if (view.letterPending && !(calibrating && benchSample) && mark === view.position) {
            hud.preloadLetters();
            mark = null;
        }
        hud.setFrame(hudLight(), mark);
        if (nativeSignals && on && !state && !panel.value && (detail() || enabled('clusterIcon'))) panel.prepare();
        if (!checkVisible) return;
        const rows = [];
        rows.push(['Shift raw / RPM / program', [rawRpm, lights.rpm, lights.mode].map((v) => v == null ? '?' : String(v)).join(' / ')]);
        rows.push(['Shift / MAP / HUD', [lights.reason, panel.value, hudLight()].map((v) => v == null ? '-' : String(v)).join(' / ')]);
        rows.push(['Camera list / Dart', [cameras.reasons.list, cameras.reasons.dart].map((v) => v || '--').join(' / ')]);
        rows.push(['Limit / speed km/h / m', [cameras.live && cameras.live.limit, cameras.speed,
            cameras.live && cameras.live.distance].map((v) => v == null ? '--' : Math.round(v)).join(' / ')]);
        rows.push(['Guidance / BMW', view.guidance + '   ' + (view.native === undefined ? '?' : String(view.native))]);
        rows.push(['Gear   /   Program + DL', view.gear + '   /   ' + (view.shift || '--')]);
        const actual = model.VI.fields[0], backup = model.VI.fields[1];
        const vi = (f, key) => f.live && f.sample ? raw(f.sample[key]) : 'No sample';
        rows.push(['VI stage / gear / selection', [vi(actual, 'statusActualStageDrive'),
            vi(actual, 'statusActualGearDrive'), vi(backup, 'statusGearSelectionDrive')].join(' / ')]);
        rows.push(['Lever gate / display', (view.selector === undefined ? 'No field' : view.selector || '?') + ' / ' +
            (view.mode === 'Paddle' ? 'Paddle' : view.mode)]);
        rows.push([view.engineLabel + ' / STEERING / SUSPENSION',
            [view.engine, view.steering, view.suspension].join('   /   ')]);
        specs.forEach((def) => {
            const svc = model[def.id];
            const status = svc.fields.map((r) => r.status + ' / ' + (r.sync || '-')).join('    ');
            rows.push([def.id + '    ' + svc.availability, status]);
        });
        model.cluster = { mode: view.mode, position: view.position, rows };
    }

    function fes(payload, issue) {
        if (issue) debug.event('mode.error', { quality: issue }, 'error');
        const next = issue ? { value: null, quality: issue } :
            decode(payload && typeof payload === 'object' ? payload[member] : undefined);
        if (debug.ready && !nativeSignals) events.received(debug, 'FES', field, payload, 'mock', !issue);
        next.updatedAt = Date.now();
        const changed = !state || next.name !== state.name || next.quality !== state.quality;
        state = next;
        if (changed) {
            init('FES state=' + (next.name || next.quality));
            paint();
            cluster();
        }
    }

    // PT/MD retain their CHECK counters even while running for the cluster.
    // Gear updates can change the HUD strip, never the FES color bar.
    // Correlate raw VI events with renderer requests on the same USB clock.
    hud.traceLetter = (action, letter) => debug.event('hud.letter', { action, letter });

    const sink = {
        model, debug, log: init,
        data(id, index, payload) {
            if (id === 'SPEED') return cameras.input('speed', payload);
            if (id === 'NAV' && index === cameraDart) return cameras.input('dart', payload);
            if (id === 'RPM') {
                // Same raw counter and invalid sentinel as Kit Car's CDS rpm decoder.
                rawRpm = payload && payload.actualValueRPMEngineCrankshaft;
                return sampleSpeed(readRpm(payload));
            }
            if (id === 'FES') return fes(payload);
            const f = model[id].fields[index];
            if (id === 'NAV') {
                f.receivedAt = Date.now();
                f.lastValue = payload && typeof payload === 'object' ?
                    (payload.name === undefined ? payload.value : payload.name) : payload;
                line('NAV', f.sync + ' ' + String(f.lastValue).slice(0, 36));
            }
            if (id === 'MD' || id === 'PT') {
                const old = f.changes, wasLive = f.live;
                diag.data(id, index, payload);
                if (wasLive && old === f.changes) return;
            } else {
                const snapshotField = id === 'VI' || id === 'NAV';
                if (f.live && f.sample === payload && !snapshotField) return;
                if (id === 'VI' && f.live && f.sample && payload) {
                    const prev = f.sample;
                    const sameGate = leverGate(payload, f.schema) === leverGate(prev, f.schema);
                    if (sameGate && (index ? prev.statusGearSelectionDrive === payload.statusGearSelectionDrive :
                        prev.statusActualGearDrive === payload.statusActualGearDrive &&
                        prev.statusActualStageDrive === payload.statusActualStageDrive)) return;
                }
                if (id === 'VI') model.VI.selectionOlder = index === 0;
                // Keep an immutable comparison of the selector even when the
                // SDK reuses its struct object on the next notification.
                f.sample = snapshotField && payload && typeof payload === 'object' ? Object.assign({}, payload) : payload;
                f.live = true;
            }
            cluster();
        },
        availability(id, value) {
            if (id === 'NAV') line('NAV', value);
            debug.event('service', { id, value }, /Failed|Unsupported|Offline/.test(value) ? 'error' : null, id);
            if (id === 'SPEED') {
                if (value !== 'Online') cameras.input('speed', null);
                return;
            }
            if (id === 'NAV' && value !== 'Online') cameras.input('dart', null, 'offline');
            if (id === 'RPM') {
                init('RPM availability=' + value);
                if (value !== 'Online') { rawRpm = null; sampleSpeed(null); }
                return;
            }
            const svc = model[id];
            if (id === 'MD' || id === 'PT') diag.availability(id, value);
            else {
                svc.availability = value;
                if (value !== 'Online') svc.fields.forEach((f) => { f.live = false; f.sample = null; });
            }
            if (id === 'VI' && value !== 'Online') model.VI.selectionOlder = false;
            if (id === 'FES' && value === 'Closed') state = null;
            else if (id === 'FES' && value !== 'Online') fes(null, 'disconnected');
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
        const live = liveSession();
        const checking = live && checkVisible;
        const readCamera = (target) => enabled(target) && cameras.enabled(target);
        const needCamera = live && !starting && (readCamera('hud') || readCamera('cluster'));
        for (const key of ['hud', 'cluster']) {
            const calibration = enabled(key + 'CameraPreview');
            cameras.note(key, !live || starting ? 'suspended' : !enabled(key) ? 'master off' :
                calibration ? 'preview' : cameras.enabled(key) ? 'listening' : 'disabled');
        }
        cameras.start(ctx.signals, nativeSignals, live, needCamera);
        const expanded = live && detail();
        const hudRpm = live && enabled('hud') && enabled('hudShiftEnabled') && !enabled('hudShiftPreview');
        const hudLive = live && enabled('hud');
        if (!hudLive && (hud.client || hud.value)) {
            line('HUD', 'release: ' + (!live ? 'session inactive' : 'master OFF'));
            hud.render(null, null, null);
        }
        const canPreview = live && (benchSample || hudLive);
        const hudLogic = (hudLive && enabled('hudDriveLogicEnabled')) ||
            (canPreview && benchSample && enabled('hudDriveLogicPreview'));
        const hudPosition = (hudLive && enabled('hudGearEnabled')) ||
            (canPreview && (enabled('hudGearPreview') || enabled('hudDriveLogicPreview')));
        const mapRpm = expanded && enabled('clusterShiftEnabled') && !enabled('clusterShiftPreview');
        const needRpm = (mapRpm || hudRpm) &&
            (enabled('clusterShiftAuto') || enabled('clusterShiftManual') || enabled('clusterShiftP'));
        cameras.note('rpm subscription', needRpm ? 'requested' : 'outputs or mode gates off / preview');
        if (!checking) diag.resume();
        for (const def of specs) {
            const id = def.id;
            let wanted = checking || expanded;
            if (id === 'SPEED') wanted = needCamera;
            else if (id === 'NAV') wanted = live && (expanded || needCamera || hudLive);
            else if (id === 'RPM') wanted = needRpm;
            else if (id === 'MD') wanted = wanted || hudRpm || hudLogic;
            else if (id === 'VI') wanted = wanted || hudRpm || hudLogic || hudPosition;
            else if (id === 'PT') wanted = checking;
            else if (id === 'FES') wanted = checking || (live && (enabled('hud') || enabled('cluster')));
            // Route and dart share one Guidance proxy. Rebind only when the
            // requested field set changes, never when the route changes.
            const switchNav = def === nav && withCamera !== needCamera;
            if ((!wanted || switchNav) && active.has(id)) {
                const end = active.get(id);
                active.delete(id);
                end();
            }
            if (!wanted || active.has(id)) continue;
            if (def === nav) withCamera = needCamera;
            const source = def === nav && needCamera ? combined : def;
            const injected = id === 'FES' && !nativeSignals;
            debug.event('subscribe', { id, fields: source.fields });
            active.set(id, injected ? previewFes() : attach(ctx.signals, sink, source, source.instance));
        }
        paint();
        cluster();
    }

    function stop() {
        settleLetter(null);
        if (stopped) return;
        stopped = true;
        debug.stop();
        clearTests();
        exhaust.reset();
        for (const watch of monitors) {
            watch.then((sub) => sub && sub.shutdown()).catch((e) => ctx.log.warn(String(e)));
        }
        listener = null;
        process.removeListener('exit', stop);
        sync();
        hud.dispose();
        panel.dispose();
    }

    ctx.settings.onChange((key) => {
        // The switch mirrors the controller; direct settings edits cannot arm it.
        if (key === 'debugFolder' || key === 'debugLevel') return;
        if (key === 'exhaustFlap' && settings.get(key) !== exhaust.requested) {
            return settings.set(key, exhaust.requested, 'app');
        }
        if (!key || ['hud', 'cluster', 'clusterDetail', 'clusterIcon', 'clusterAuto'].includes(key)) return sync();
        if (key === 'hudModePreview' || key === 'hudComfortEnabled') return paint();
        if (key === 'hudModeOpacity') {
            if (hud.modeIcon && hud.modeOpacity()) return hud.updateModeOpacity();
            return paint();
        }
        if (key === 'hudDriveLogicOpacity') {
            if (hud.mark && /^[PRN]$/.test(hud.mark)) return;
            if (hud.mark && hud.logicOpacity()) return hud.moveIndicator();
            return cluster();
        }
        if (key.startsWith('hudGear') || key.startsWith('hudDriveLogic')) {
            if (key.endsWith('Preview') && enabled(key)) {
                const other = key === 'hudGearPreview' ? 'hudDriveLogicPreview' : 'hudGearPreview';
                if (enabled(other)) return settings.set(other, false, 'app');
            }
            if (key.endsWith('Enabled') || key.endsWith('Preview')) return sync();
            if (hud.mark && (key.startsWith('hudGear') === /^[PRN]$/.test(hud.mark))) hud.moveIndicator();
            return;
        }
        if (key.indexOf('Camera') >= 0) return sync();
        if (key.indexOf('clusterShift') === 0 || key.indexOf('hudShift') === 0) {
            if (/Shift(X|Y|Scale)$/.test(key)) {
                if (key.indexOf('hud') === 0) {
                    hud.placeLight();
                    if (hud.frame !== null) hud.present();
                } else panel.adjustLight();
                return;
            }
            lights.sample(lights.rpm, lights.mode);
            if (key === 'clusterShiftInterval' && hud.frame === 'flash') hud.present();
            return sync();
        }
        if (key === 'clusterBackgroundEnabled') return panel.reposition();
        const moveMode = modeOffsets.indexOf(key) >= 0;
        if (!moveMode && !['clusterX', 'clusterY', 'hudX', 'hudY'].includes(key)) return;
        const accepted = coordinate(settings, key);
        if (accepted !== settings.get(key)) return settings.set(key, accepted, 'app');
        if (moveMode) panel.reposition();
        else if (key.indexOf('hud') === 0) hud.place();
    });
    if (ctx.app) ctx.app.on('shutdown', stop);
    process.once('exit', stop);
    specs.forEach((s) => {
        if (!model[s.id]) model[s.id] = { availability: 'Unknown', fields: (s === nav ? combined : s).fields.map(() => ({ status: 'Waiting' })) };
    });
    function restart(reason) {
        line('HUD', 'session ' + reason);
        debug.event('session', { reason, live: liveSession(), sleeping, paused, ignitionOff, starting });
        if (!liveSession() || starting) {
            clearTests();
            exhaust.reset();
            if (!stopped) stopCalibration();
        }
        init(reason + ' cluster=' + enabled('cluster') + ' detail=' + detail() + ' hud=' + enabled('hud'));
        sync();
    }
    if (ctx.onPanic) ctx.onPanic((on) => {
        if (stopped || paused === on) return;
        paused = on;
        restart(on ? 'paused' : 'resumed');
    });
    // Keep only the Kit lifecycle watches during sleep; they must be
    // able to re-arm the outputs even when the CID was never opened.
    if (nativeSignals) {
        const { watchPower, watchCondition } = require('./kit/condition');
        monitors.push(watchPower(ctx.signals, ctx.log, (on, rawState, sleep) => {
            if (stopped || (!on && !sleep) || sleeping === sleep) return;
            sleeping = !!sleep;
            if (sleeping) { starting = false; ignitionKnownOn = false; }
            restart(sleeping ? 'sleep' : 'wake');
        }, { distinguishSleep: true }));
        // As in Redline: don't map a fresh layer across the cluster's
        // switch-off window. No condition sample is not evidence of OFF.
        monitors.push(watchCondition(ctx.signals, ctx.log, (n) => {
            if (stopped) return;
            if (n === undefined) {
                ignitionKnownOn = false;
                clearTests();
                exhaust.reset();
                cluster();
                return;
            }
            ignitionKnownOn = n === 7 || n === 10;
            if (!ignitionKnownOn && (preview || reading || readStatus !== 'NOT READ')) { clearTests(); cluster(); }
            if (!ignitionKnownOn && exhaust.requested) exhaust.reset();
            const off = n <= 5 || n === 12;
            const hold = n === 8;
            if (ignitionOff === off && starting === hold) return;
            ignitionOff = off;
            starting = hold;
            restart('vehicle=' + n);
        }, { strict: true }));
    }
    debug.snapshot = () => {
        debug.event('app.session', { live: liveSession(), mode: state && state.name,
            active: Array.from(active.keys()), hud: enabled('hud'), cluster: enabled('cluster') });
        debug.event('settings.snapshot', debug.settingsSnapshot());
        for (const id of active.keys()) {
            const service = model[id];
            if (!service) continue;
            debug.event('service.snapshot', { id, status: service.availability,
                fields: service.fields.map((f) => ({ name: f.name, eventId: f.event, status: f.status, sync: f.sync })) });
        }
        const current = snapshot(model, state);
        debug.event('gear.snapshot', { position: current.position, selector: current.selector, step: current.step,
            mode: current.mode, shift: current.shift, gear: current.gear, guidance: current.guidance });
        for (const id of ['FES', 'VI', 'NAV']) {
            if (!model[id] || !active.has(id)) continue;
            model[id].fields.forEach((f, i) => {
                if (f.live && f.sample != null) events.received(debug, id, f.name || String(i),
                    f.sample, 'snapshot', true);
            });
        }
    };
    restart('startup');
    function traceRows() {
        const navState = model.NAV, f = navState.fields[0];
        const time = (ms) => ms ? new Date(ms).toTimeString().slice(0, 8) : '--';
        const last = (name) => history[name].slice(0, 6).map((e) => [name + '   ' + time(e.at), e.message]);
        const service = (id) => active.has(id) ? 'watch' : 'off';
        const layout = (widget) => {
            const connection = !widget.client ? 'closed' : widget.blocked ? 'blocked' : widget.client.ready ? 'ready' : 'connecting';
            return [connection, widget.hasImage() ? 'layers' : 'empty', widget.value || '-'].join(' / ');
        };
        const reason = !enabled('hud') ? 'master OFF' : !liveSession() ? 'session inactive' :
            starting ? 'starting' : nativeRoute === 'Active' ? 'give way to guidance' :
            hud.client ? 'overlay requested' : 'no content';
        const result = [
            ['Guidance.guidanceState', navState.availability + ' / ' + (active.has('NAV') ? (f.sync || 'waiting') : 'unsubscribed')],
            ['Last raw / received', String(f.lastValue === undefined ? '--' : f.lastValue).slice(0, 36) + ' / ' + time(f.receivedAt) + ' / ' + (f.live ? 'live' : 'invalid')],
            ['BMW / CarPlay / AA', nativeRoute + ' / not queried / not queried'],
            ['HUD / ' + reason, layout(hud)],
            ['MAP / ' + (detail() ? 'detail requested' : 'detail off'), layout(panel)],
            ['Route / Camera / Flap', service('NAV') + ' / ' + (cameras.stopQuery ? 'list' : 'off') + ' / ' + exhaust.message],
        ];
        result.push(['TARO layers only', 'HUD ambient / MAP overlay / no OEM mode command']);
        for (const name of ['HUD', 'NAV', 'MAP']) {
            const rows = last(name);
            result.push(...rows);
        }
        return result;
    }
    return {
        stop, debug, traceRows, check: diag,
        flapHistory() {
            const rows = history.flap.map((e) => [new Date(e.at).toTimeString().slice(0, 8), e.message]);
            return [['Native / control link', (nativeSignals ? 'native' : 'mock') + ' / ' + (flapLink ? 'present' : 'unavailable')],
                ['Controller / reply', exhaust.message + ' / ' + exhaust.confirmed],
                ['Preconditions', 'ignition=' + (ignitionKnownOn ? 'on' : '?') + ' live=' + exhaustLive() + ' pending=' + exhaust.pending],
                ['Last sample / travel', feedback + ' / travel unverified'],
                ['Last return', handBack],
                ['First issue / tap', firstFailure || linkIssue || '--']].concat(rows);
        },
        cameraAxis(key) {
            const { cameraAxis, cameraFrame } = require('./map_camera');
            const anchor = panel.detail.lightLayout || require('./layout').mapShiftLayout(
                ctx.settings, { iw: 454, ih: 56 }, panel.client && panel.client.backend);
            return cameraAxis(cameraFrame(ctx.settings, anchor), key);
        },
        checking(visible) {
            checkVisible = visible;
            if (!visible) { testing = false; clearTests(); }
            debug.event('check.visible', { visible });
            sync();
        },
        exhaust,
        flapTest() {
            return {
                status: exhaust.message, requested: exhaust.requested,
                ready: !!parkedForTest(), preview, readStatus, cluster: enabled('cluster'),
                mode: !panel.value ? 'No MAP' : panel.value === 'detail' ? 'Detail' : 'Compact',
            };
        },
        previewIcon, readFlap, testVisible,
        toggleExhaust() {
            firstFailure = '';
            history.flap.length = 0;
            if (!exhaust.requested) feedback = '--';
            handBack = exhaust.requested ? 'Awaiting hand-back' : 'No return ACK for this tap';
            line('flap', 'MAIN: click');
            if (exhaust.pending && !exhaust.requested) {
                firstFailure = 'BUSY';
                line('flap', firstFailure);
            }
            debug.event('exhaust.user', { request: exhaust.requested ? 'OEM' : 'OPEN' });
            // Hand-back never needs a gear, screen or prior check-page visit.
            if (exhaust.requested) return exhaust.request(false);
            if (!flapLink) {
                firstFailure = linkIssue || 'NO NATIVE LINK';
                line('flap', firstFailure);
                if (nativeSignals) exhaust.publish('UNKNOWN', 'NO NATIVE LINK');
                return;
            }
            if (reading || !exhaustLive()) {
                firstFailure = reading ? 'READ IN PROGRESS' : 'IGNITION UNKNOWN';
                line('flap', firstFailure);
                return exhaust.publish('UNKNOWN', firstFailure);
            }
            endPreview();
            exhaust.request(true);
        },
        observe(fn) { listener = fn; fn(state); },
    };
}

mgu.run({
    background,
    start(ctx) {
        const drive = ctx.background || background(ctx);
        // Observe page presses only. False preserves Kit target handling and
        // controller presses still have their own target rectangle and ID.
        if (ctx.ui.onTouch) ctx.ui.onTouch((phase, x, y) => {
            if (phase === 1 && drive.debug.ready && ctx.ui.isVisible('CHECK')) {
                drive.debug.event('panel.touch', { x, y });
            }
            return false;
        });
        ctx.ui.onVisible((screen, shown) => drive.debug.event('screen', { screen, shown }));
        require('./menu')(ctx, drive);
    },
});
