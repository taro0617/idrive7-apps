'use strict';

const mgu = require('./kit/mgu');
const { Hud } = require('./hud');
const { hudView } = require('./presentation');
const { hudIndicator } = require('./gear');
const { normalize, coordinate, modeOffsets } = require('./layout');
const { Panel } = require('./panel');
const { registry, definitions } = require('./services');
const { attach } = require('./subscription');
const { createStore } = require('./state');
const { requirements, hudOutput } = require('./features');
const { snapshot } = require('./vehicle');

function background(ctx) {
    const settings = ctx.settings;
    // Validate saved layout numbers before sizing a typed array. No rewriting in-range settings.
    for (const field of ctx.spec.settings) {
        if (!field.key.startsWith('hudTbt')) continue;
        const v = settings.get(field.key);
        if (field.tbtRange && (!Number.isInteger(v) || v < field.tbtRange[0] || v > field.tbtRange[1]) ||
            field.options && !field.options.some(opt => opt[0] === v)) settings.set(field.key, field.default, 'app');
    }
    const { UsbDebug, USB_LOGGING } = require('./usb_debug');
    const debug = new UsbDebug();
    const hmiTrace = require('./rhmi_trace')(ctx, debug);
    const { AppLog } = require('./app_log');
    debug.appLog = new AppLog(ctx.dataDir, ctx.spec.id, ctx.signals);
    debug.appMode = !USB_LOGGING;
    const trace = require('./trace').observe(debug, () => model);
    const { line, history } = trace;
    const events = require('./debug_events');
    debug.bind(settings, ctx.spec.settings);
    // Kit loads persisted Settings before background(), including autostart
    // without a CID. Never reset existing switches or read a second copy.
    // Position and size choices are Kit list rows, not static HU component strings.
    for (const item of ctx.spec.settings) {
        if (item.sheetSteps) item.steps = item.sheetSteps;
    }
    const calibration = require('./calibration');
    if (!settings.get(calibration.marker)) normalize(settings, true);
    const init = (message) => {
        if (!debug.enabled) ctx.log.info('[DriveInit] ' + Date.now() + ' ' + message);
        else if (debug.ready && /^Shift /.test(message)) debug.event('shift.status', { reason: lights.reason, rpm: lights.rpm });
    };
    const { ShiftLights } = require('./detail');
    function stopCalibration() {
        if (settings.get('hudModePreview') !== 'off') settings.set('hudModePreview', 'off', 'app');
        for (const key of ['hudBoxPreview', 'hudBoxTbtPreview', 'clusterCameraPreview', 'hudCameraPreview', 'hudDriveLogicPreview', 'hudGearPreview']) {
            if (settings.get(key)) settings.set(key, false, 'app');
        }
    }
    stopCalibration();
    const { isolated } = require('./outputs');
    const output = require('./outputs').outputs(ctx.log, {
        vehicle: cluster, mode: paint, rpm: () => sampleSpeed(model.rpm)
    });
    const lights = new ShiftLights(settings);
    const { Cameras, speedInput, names } = require('./camera');
    const cameras = new Cameras(settings, () => output.request('vehicle'), (message) => { if (!debug.enabled) init(message); });
    const navLinks = require('./services').navigationLinks();
    cameras.navLinks = navLinks;
    cameras.debug = debug;
    lights.cameras = cameras;
    const hud = new Hud(ctx.log, settings, lights);
    const panel = new Panel(ctx.log, settings, lights);
    hud.debug = hud.strip.debug = debug;
    panel.debug = panel.detail.debug = debug;
    hud.audit = panel.audit = line;
    debug.probes = require('./drive_probe').capture(ctx.signals, debug, events.received);
    const specs = definitions();
    const registryOwner = registry(specs, speedInput, names.dart, (source) =>
        source.id === 'FES' && !nativeSignals ? require('./preview_fes').previewFes(ctx, model, fes) :
            attach(ctx.signals, sink, source, source.instance),
        (id, fields) => debug.event('subscribe', { id, fields }));
    function cameraAxis(key) {
        const { cameraAxis: resolveAxis, cameraFrame } = require('./map_camera');
        const anchor = panel.detail.lightLayout || require('./layout').mapShiftLayout(
                ctx.settings, { iw: 454, ih: 56 }, panel.client && panel.client.backend);
        return resolveAxis(cameraFrame(ctx.settings, anchor), key);
    }
    calibration.install(settings, ctx.spec.settings, cameraAxis);
    normalize(settings);
    const { active, cameraIndex } = registryOwner;
    let listener, stopped = false, paused = false, checkVisible = false;
    let mapRoute = 'Unknown';
    const nativeSignals = ctx.signals.hasNative && ctx.signals.hasNative();
    const store = createStore(registryOwner.list, nativeSignals, Date.now);
    const { model, diag } = store;
    model.driveMode = null;
    model.debug = { visible: false };
    model.settings = settings;
    const liveSession = () => !stopped && !paused && !sleeping && !ignitionOff;
    const exhaustLive = () => liveSession() && !starting && (!nativeSignals || ignitionKnownOn);
    const hudMode = () => hudOutput(settings, model.hudView);
    const hudOffReason = () => settings.get('hud') === false ? 'master OFF' :
        settings.get('hudMOnly') ? 'BMW view ' + (model.hudView || 'Unknown') : 'master OFF';
    const enabled = (name) => name === 'hud' ? hudMode() !== 'off' : settings.get(name) === true;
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
    catch (_) { trace.firstFailure = 'ADAPTER INIT ERROR'; flapLink = null; }
    const linkIssue = !flapLink && (history.flap.length ? history.flap[0].message : trace.firstFailure || 'NO NATIVE LINK');
    const OEM_SAMPLE_MS = 2000;
    let observationTimer = null, ignitionEpoch = 0;
    const exhaust = new Exhaust(flapLink, () => {
        exhaust.lastDrive = null;
        model.exhaust.requested = exhaust.requested;
        model.exhaust.ownership = exhaust.confirmed;
        model.exhaust.status = exhaust.message;
        debug.event('exhaust.state', {
            state: exhaust.confirmed, requested: exhaust.requested, owned: exhaust.owner, status: exhaust.message
        }, exhaust.confirmed === 'UNKNOWN' && exhaust.message !== 'OFF' ? 'error' : null);
        if (stopped) return;
        if (exhaust.requested || exhaust.owner) cancelObservation();
        else scheduleObservation();
        if (settings.get('exhaustFlap') !== exhaust.requested) settings.set('exhaustFlap', exhaust.requested, 'app');
        line('flap', 'switch ' + (settings.get('exhaustFlap') ? 'ON' : 'OFF') + ' / ' + exhaust.confirmed);
        cluster();
    });
    exhaust.lastDrive = null;
    function cancelObservation() {
        clearTimeout(observationTimer);
        observationTimer = null;
        ignitionEpoch++;
    }
    function forgetObservation() {
        cancelObservation();
        if (flapLink && flapLink.clearIdentification) flapLink.clearIdentification();
        exhaust.lastDrive = null;
    }
    function displayObservation(value) {
        const next = typeof value === 'boolean' ? value : null;
        if (next === exhaust.lastDrive) return;
        exhaust.lastDrive = next;
        if (exhaust.changeUI) exhaust.changeUI();
    }
    function canObserve() {
        return enabled('exhaustEnabled') && nativeSignals && flapLink && flapLink.probe && exhaustLive() && enabled('cluster') &&
            !exhaust.requested && !exhaust.owner && !flapLink.claimed;
    }
    function scheduleObservation() {
        if (!canObserve() || observationTimer !== null) return;
        const epoch = ignitionEpoch;
        observationTimer = setTimeout(() => {
            if (epoch !== ignitionEpoch) return;
            observationTimer = null;
            observeFlap();
        }, OEM_SAMPLE_MS);
    }
    async function observeFlap() {
        if (!canObserve() || observationTimer !== null) return;
        // Arm the next slot before awaiting I/O. Missed slots are never replayed.
        scheduleObservation();
        if (reading || exhaust.pending || preview) return;
        const epoch = ignitionEpoch;
        const ready = () => epoch === ignitionEpoch && canObserve() && !exhaust.pending;
        reading = true;
        const cycle = hmiTrace.sample();
        let sample = null;
        try {
            await flapLink.probe(ready, false, value => { sample = value; });
        } catch (_) {
            sample = null;
        } finally {
            reading = false;
            if (cycle) cycle(ready(), sample);
            // Periodic OEM feedback is a cached observation, not a CID action.
            // MAIN reads it on entry. Explicit reads and command results still notify the UI.
            if (ready()) exhaust.lastDrive = typeof sample === 'boolean' ? sample : null;
            if (epoch !== ignitionEpoch) observeFlap();
        }
    }
    // Preview is separate from the confirmed control status and expires
    // even if the diagnostic screen stops refreshing.
    let preview = 0, expiry = null, readStatus = 'NOT READ', readSession = 0, reading = false;
    let testing = false, readTaps = 0;
    function testVisible(open) {
        testing = open;
        if (!open) {
            readTaps = 0;
            clearTests();
        }
        sync();
    }
    function testBlock() {
        if (!enabled('exhaustEnabled')) return 'EXHAUST DISABLED';
        if (!testing || !checkVisible) return 'TEST SCREEN INACTIVE';
        if (!liveSession() || starting) return 'SESSION NOT READY';
        if (nativeSignals && !ignitionKnownOn) return 'IGNITION NOT CONFIRMED';
        return '';
    }
    function endPreview() {
        clearTimeout(expiry);
        preview = 0;
    }
    function clearTests(reason) {
        endPreview();
        if (reason) exhaust.lastDrive = null;
        readSession++;
        // Keep only the reason, never an old DME value or a pending request.
        if (!reason || !readTaps) readStatus = 'NOT READ';
        else if (!/^(BLOCKED|CANCELLED|CLEARED)/.test(readStatus)) {
            readStatus = (readStatus === 'READING' ? 'CANCELLED / ' : 'CLEARED / ') + reason;
        }
    }
    function previewIcon(alpha) {
        endPreview();
        if ((alpha === 1 || alpha === 0.5) && enabled('cluster') && !testBlock() && !exhaust.pending && !exhaust.requested) {
            preview = alpha;
            expiry = setTimeout(() => { endPreview(); cluster(); }, 10000);
        }
        cluster();
    }
    function readBlock() {
        return testBlock() || (exhaust.pending ? 'CONTROL BUSY' : exhaust.requested ? 'EXHAUST ON' : '');
    }
    async function readFlap() {
        readTaps++;
        if (reading) return;
        const blocked = readBlock();
        if (blocked) {
            readStatus = 'BLOCKED / ' + blocked;
            return;
        }
        if (preview) { endPreview(); cluster(); }
        displayObservation(null);
        const session = ++readSession;
        const ready = () => session === readSession && !readBlock();
        // A single manual sample never starts polling or establishes ownership.
        const sample = open => {
            if (!ready()) return;
            displayObservation(open);
        };
        const finish = value => {
            if (session !== readSession) return;
            const reason = readBlock();
            readStatus = reason ? 'CANCELLED / ' + reason : value;
        };
        reading = true;
        readStatus = 'READING';
        try {
            const result = flapLink && flapLink.probe ? await flapLink.probe(ready, false, sample) : 'NO NATIVE LINK';
            finish(result);
            debug.event('exhaust.check', { result });
        } catch (_) {
            finish('NO RESPONSE');
        } finally {
            reading = false;
            scheduleObservation();
        }
    }
    function outputReady(widget) {
        return liveSession() && (!starting || widget.hasImage());
    }
    let lastShiftReason, lastShiftLog = 0;
    function diagnoseShift() {
        const reason = lights.reason || 'active';
        const now = Date.now();
        if (reason === lastShiftReason || (lastShiftLog && now - lastShiftLog < 1500)) return;
        lastShiftReason = reason;
        lastShiftLog = now;
        init('Shift ' + reason + ' raw=' + model.rawRpm + ' rpm=' + lights.rpm + ' program=' + lights.mode +
            ' MAP=' + panel.value + ' HUD=' + enabled('hud'));
    }

    // Ambient HUD ownership follows power and settings only.
    function hudAllowed() {
        return enabled('hud') && outputReady(hud);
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
            updateCheck(model.vehicle);
        }
        if (!changed) return;
        if (!cameras.get('cluster')) isolated('MAP', ctx.log, () => panel.refreshLight(), () => panel.close());
        isolated('HUD', ctx.log, () => hud.setFrame(hudLight()), () => hud.close());
    }

    function paint() {
        isolated('HUD', ctx.log, renderMode, () => hud.close());
        if (listener) isolated('CID', ctx.log, () => listener(liveSession() ? model.driveMode : null));
    }

    function renderMode() {
        const current = liveSession() ? model.driveMode : null;
        const on = hudAllowed();
        const view = hudView(on && enabled('hudModeEnabled'), current, settings.get('hudModePreview'));
        const icon = !view ? null : view.preview ? hud.modeSprite(view.preview) : hud.visual(view.mode);
        const frame = hudLight();
        if (hud.value && !on) line('HUD', 'release: ' + (!enabled('hud') ? hudOffReason() :
            !liveSession() ? 'session inactive' : 'startup'));
        if (on) hud.render(icon, frame);
        else hud.render(null, null, null);
        if (debug.ready) debug.event('output.hud', { mode: icon, frame, reason: lights.reason }, null, 'hudFrame');
    }

    // Never enqueue an image in a timeout. Even a callback that was already
    // runnable must still own this exact transition (including N -> P -> N).
    const LETTER_HOLD_MS = 500;
    let candidate = null;
    function settleLetter(position) {
        const letter = /^[PRN]$/.test(position) ? position : null;
        if (candidate && candidate.letter === letter) return !candidate.ready;
        if (candidate && candidate.ticket != null) clearImmediate(candidate.ticket);
        if (candidate && candidate.timer !== null) {
            clearTimeout(candidate.timer);
            debug.event('gear.cancel', { letter: candidate.letter, next: letter });
        }
        candidate = null;
        if (!letter) return false;

        const job = { letter, ready: false, ticket: null, timer: null };
        candidate = job;
        debug.event('gear.wait', { letter, delay: LETTER_HOLD_MS });
        const current = () => candidate === job && liveSession() && !starting;
        // Let pending signal callbacks run before committing the frame.
        job.timer = setTimeout(() => {
            if (!current()) return;
            job.timer = null;
            job.ticket = setImmediate(commitLetter);
        }, LETTER_HOLD_MS);
        function commitLetter() {
            job.ticket = null;
            if (!current()) return;
            job.ready = true;
            debug.event('gear.stable', { letter });
            cluster();
        }
        return true;
    }

    function previewParked(view) {
        return !!benchSample || (view.position === 'P' && (!nativeSignals || ignitionKnownOn));
    }

    // The settings row only reads existing state. Never request a HUD slot from the menu.
    function liveTbtStatus() {
        if (!enabled('hudTbtEnabled')) return 'Live OFF';
        if (!hudAllowed()) return 'HUD OFF';
        if (navCut) return 'NAV CUT';
        if (!guidance.active) return 'No active route';
        if (!guidance.sample) return 'Await maneuver';
        if (hud.frame !== null || (hud.strip.camera && hud.strip.camera.visible)) return 'Warning active';
        if (!hud.client) return 'Connecting';
        return hud.mockKey === 'live' && hud.strip.layers.has('hud_box') ? 'Live ON' : 'Pending';
    }

    function tbtStatus() {
        if (!enabled('hud')) return 'HUD OFF';
        if (!liveSession() || starting) return 'Starting';
        if (mapRoute === 'Active') return 'Guidance active';
        if (!previewParked(snapshot(model, model.driveMode))) return 'Park in P';
        if (!enabled('hudBoxTbtPreview')) return 'Mock OFF';
        if (hud.frame !== null) return 'Shift Light';
        if (hud.strip.camera && hud.strip.camera.visible) return 'Speed Camera';
        if (!hud.client) return 'Connecting';
        return hud.mockFrame && hud.strip.layers.has('hud_box') ? 'Mock ON' : 'No image';
    }

    function cluster() {
        const view = snapshot(model, model.driveMode);
        const changedRoute = mapRoute !== view.guidance;
        mapRoute = view.guidance;
        if (guidance.active && enabled('hudBoxTbtPreview')) settings.set('hudBoxTbtPreview', false, 'app');
        if (guidance.active && enabled('hudBoxPreview')) settings.set('hudBoxPreview', false, 'app');
        if (changedRoute) {
            // Never revive a pending calibration tile after guidance takes ownership.
            if (hud.mockKey === 'tbt') settings.set('hudBoxTbtPreview', false, 'app');
            line('NAV', 'route ' + mapRoute);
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
        if (testing && readTaps && !/^(BLOCKED|CANCELLED|CLEARED)/.test(readStatus)) {
            const reason = testBlock();
            if (reason) clearTests(reason);
        }
        if (preview && (testBlock() || !enabled('cluster') || exhaust.requested || exhaust.pending)) endPreview();
        view.flapPreview = preview;
        // The icon reports a verified TARO override. OEM feedback stays in diagnostics.
        const verified = exhaust.requested && exhaust.owner &&
            exhaust.confirmed === 'OPEN' && exhaust.message === 'OPEN';
        view.flap = !enabled('exhaustEnabled') ? 'DISABLED' : verified ? 'OPEN' : 'UNKNOWN';
        model.vehicle = view;
        const on = outputReady(panel) && enabled('cluster');
        const previous = panel.value;
        isolated('MAP', ctx.log, () => panel.render(on, model.driveMode, view), () => panel.close());
        if (debug.ready) debug.event('output.cluster', { layout: panel.value, on, mode: model.driveMode && model.driveMode.name,
            gear: view.gear, engine: view.engine, engineSource: view.engineLabel, steering: view.steering, suspension: view.suspension,
            visible: panel.hasImage() }, null, 'clusterFrame');
        if (previous !== panel.value) line('MAP', (panel.value || 'off') + ' / ' +
            (!on ? 'master or session off' : !detail() ? 'icon only' :
            mapRoute === 'Active' ? 'guidance' : 'normal ' + mapRoute));
        if (previous !== panel.value) init('MAP layout=' + panel.value + ' subscribed VI=' + active.has('VI') +
            ' MD=' + active.has('MD') + ' FES=' + active.has('FES'));
        diagnoseShift();
        const hudOn = hudAllowed();
        const routing = hudOn && !starting && guidance.enabled && guidance.active;
        cameras.turns(routing ? guidance : null);
        const instruction = routing ? guidance.sample : null;
        if (instruction) {
            isolated('HUD', ctx.log, () => hud.setGuidance(instruction), () => hud.close());
        } else if (enabled('hudBoxPreview') || enabled('hudBoxTbtPreview') || hud.boxActive) {
            // Only wait for the very first VI delivery. A conflicting selector
            // or a lost live P must not arm the next parking event.
            const fields = model.VI.fields;
            const received = fields.slice(0, 2).some((field) => field.live && field.sample);
            const parked = previewParked(view);
            const mock = enabled('hudBoxTbtPreview');
            const requested = mock || enabled('hudBoxPreview');
            const available = hudOn && !starting && (!mock || mapRoute !== 'Active');
            const cancel = requested && (!available || (!parked && (received || hud.boxActive)));
            isolated('HUD', ctx.log, () => hud.setBox(requested && available && parked, mock), () => hud.close());
            if (cancel) {
                if (mock) settings.set('hudBoxTbtPreview', false, 'app');
                if (enabled('hudBoxPreview')) settings.set('hudBoxPreview', false, 'app');
            }
        }
        let mark = null;
        const letterPreview = enabled('hudGearPreview');
        const calibrating = letterPreview || enabled('hudDriveLogicPreview');
        if (!benchSample && view.position !== 'P' && calibrating) {
            for (const key of ['hudDriveLogicPreview', 'hudGearPreview']) {
                if (enabled(key)) settings.set(key, false, 'app');
            }
        }
        if (benchSample && calibrating && hudOn && !starting) {
            mark = benchSample(letterPreview, view);
        } else if (hudOn && !starting) {
            // Only a confirmed P permits a calibration sample on a vehicle.
            if (view.position === 'P' && calibrating) mark = letterPreview ? 'P' : '3';
            else mark = hudIndicator(view, settings);
        }
        if (mark && !enabled(/^[PRN]$/.test(mark) ? 'hudGearEnabled' : 'hudDriveLogicEnabled')) mark = null;
        if (view.letterPending && !(calibrating && benchSample) && mark === view.position) {
            hud.preloadLetters();
            mark = null;
        }
        isolated('HUD', ctx.log, () => hud.setFrame(hudLight(), mark), () => hud.close());
        if (nativeSignals && on && !model.driveMode && !panel.value && (detail() || enabled('clusterIcon'))) {
            isolated('MAP', ctx.log, () => panel.prepare(), () => panel.close());
        }
        model.outputs.hud = hud.value;
        model.outputs.cluster = panel.value;
        if (checkVisible) isolated('CHECK', ctx.log, () => updateCheck(view));
    }

    const updateCheck = require('./summary_view').summary(model, specs, lights, panel, hudLight, cameras);
    // Correlate raw VI events with renderer requests on the same USB clock.
    hud.traceLetter = (action, letter) => debug.event('hud.letter', { action, letter });

    const guidance = new (require('./tbt_guidance').LiveGuidance)(output.request);
    const sink = require('./receiver').receiver(store, debug, init, cameras, cameraIndex, nativeSignals, output.request, line, guidance);
    // Defer reconciliation until the registry has finished starting/stopping
    // the current proxy. A notification may arrive inside subscribe().
    let pendingView = null;
    sink.viewChanged = () => {
        if (stopped || pendingView) return;
        pendingView = setImmediate(() => {
            pendingView = null;
            if (stopped) return;
            if (settings.get('hudMOnly')) sync();
            debug.event('hud.policy', { view: model.hudView, configured: settings.get('hud'),
                effective: hudMode(), connected: !!hud.client, content: hud.value || null });
        });
    };
    sink.navLinks = navLinks;
    const { fes } = sink;

    // Session-only passive comparison. Leaving CID focus does not change
    // subscriptions. The HUD must be active before isolating.
    let navCut = false;
    function canCut() {
        return checkVisible && enabled('developerMode') && enabled('hud') &&
            liveSession() && !starting;
    }
    function toggleNavigation() {
        if (!canCut()) return;
        navCut = !navCut;
        line('NAV', navCut ? 'TRACE B / suppress readers' : 'TRACE A / restore feature demand');
        sync();
    }

    let outputDemand = null;
    function reconcileCapture(demand, recording) {
        outputDemand = demand;
        const raw = !!(nativeSignals && liveSession() && !starting && recording !== false && debug.ready && debug.level === 'RAW');
        debug.probes.enable(raw);
        const extra = raw ? { FES: true, MD: true, MYCAR: true } : null;
        registryOwner.reconcile(extra ? Object.assign({}, demand, extra) : demand);
    }
    debug.captureChanged = (recording) => {
        if (outputDemand && !stopped) reconcileCapture(outputDemand, recording);
        else debug.probes.enable(false);
    };

    function sync() {
        const live = liveSession();
        if (!live || starting || !enabled('hud') || !enabled('developerMode')) navCut = false;
        if (!live || starting) {
            model.hudView = 'Unknown';
            model.hudCode = null;
        }
        const hudLive = live && enabled('hud');
        if (!hudLive && (hud.client || hud.value)) {
            line('HUD', 'release: ' + (!live ? 'session inactive' : hudOffReason()));
            isolated('HUD', ctx.log, () => hud.render(null, null, null), () => hud.close());
        }
        if (!checkVisible) diag.resume();
        const demand = requirements(ctx, live, starting, live && detail(), benchSample, cameras, nativeSignals, navCut, model.hudView);
        if (!demand.VIEW && live && !starting) {
            model.hudView = 'Unknown';
            model.hudCode = null;
        }
        if (!demand.TBT) cameras.turns(null);
        guidance.enabled = demand.TBT;
        if (!guidance.enabled) {
            guidance.active = false;
            guidance.clear();
        } else {
            guidance.sync(model);
        }
        reconcileCapture(demand);
        output.cancel();
        paint();
        cluster();
    }

    function stop() {
        settleLetter(null);
        if (stopped) return;
        stopped = true;
        forgetObservation();
        if (pendingView) clearImmediate(pendingView);
        guidance.enabled = guidance.active = false;
        guidance.clear();
        output.stop();
        debug.probes.enable(false);
        hmiTrace.stop();
        debug.stop();
        clearTests();
        exhaust.reset();
        for (const watch of monitors) {
            watch.then((sub) => sub && sub.shutdown()).catch((e) => ctx.log.warn(String(e)));
        }
        listener = null;
        process.removeListener('exit', stop);
        sync();
        guidance.clear();
        registryOwner.dispose();
        hud.dispose();
        panel.dispose();
    }

    // A calibration tile must never override a disabled output.
    const previews = {
        hudModePreview: 'hudModeEnabled', hudGearPreview: 'hudGearEnabled',
        hudDriveLogicPreview: 'hudDriveLogicEnabled', hudCameraPreview: 'hudCameraEnabled',
        hudShiftPreview: 'hudShiftEnabled',
    };
    ctx.settings.onChange((key) => {
        if (stopped) return;
        if (key === 'developerMode') {
            if (navCut) sync();
            return;
        }
        const axis = key && settings.item(key);
        if (axis && Number.isInteger(axis.origin) && !axis.steps.includes(settings.get(key))) {
            const input = settings.get(key);
            const value = Number.isFinite(input) ? Math.max(axis.origin - 50, Math.min(axis.origin + 50, Math.round(input))) : axis.origin;
            return settings.set(key, value, 'app');
        }
        // The switch mirrors the controller; direct settings edits cannot arm it.
        if (key === 'debugFolder' || key === 'debugLevel') return;
        if (key === 'exhaustFlap' && settings.get(key) !== exhaust.requested) {
            return settings.set(key, exhaust.requested, 'app');
        }
        if (key === 'exhaustEnabled' || !key) {
            if (!enabled('exhaustEnabled')) {
                forgetObservation();
                clearTests('EXHAUST DISABLED');
                if (exhaust.requested) exhaust.request(false);
            } else if (key) observeFlap();
            if (key) return cluster();
        }
        if (key === 'hudTbtEnabled') return sync();
        if (key && (key.startsWith('hudTbt') || ['hudBoxDin', 'hudBoxStreet', 'hudBoxHangul'].includes(key))) {
            if (hud.mockKey) isolated('HUD', ctx.log, () => hud.invalidateMock(key), () => hud.close());
            return;
        }
        if (key && key.startsWith('hudBox')) {
            if (key === 'hudBoxPreview' || key === 'hudBoxTbtPreview') {
                const other = key === 'hudBoxPreview' ? 'hudBoxTbtPreview' : 'hudBoxPreview';
                if (enabled(key) && enabled(other)) return settings.set(other, false, 'app');
                return sync();
            }
            if (hud.boxActive) return hud.present();
            return;
        }
        if (!key || key === 'cluster') {
            if (enabled('cluster')) observeFlap();
            else forgetObservation();
        }
        if (!key || ['signalCapture', 'hudMOnly', 'hud', 'cluster', 'clusterDetail', 'clusterIcon', 'clusterAuto'].includes(key)) return sync();
        if (previews[key] && !enabled(previews[key])) {
            const off = key === 'hudModePreview' ? 'off' : false;
            if (settings.get(key) !== off) return settings.set(key, off, 'app');
        }
        if (key && key.startsWith('hud') && key.endsWith('Enabled') && !enabled(key)) {
            isolated('HUD', ctx.log, () => hud.releaseFeature(key), () => hud.close());
            const preview = Object.keys(previews).find((name) => previews[name] === key);
            if (preview) {
                const off = preview === 'hudModePreview' ? 'off' : false;
                if (settings.get(preview) !== off) return settings.set(preview, off, 'app');
            }
        }
        if (key === 'hudModeEnabled' || (key === 'hudModePreview' && !enabled('hudModeEnabled'))) return sync();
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
        if (key === 'clusterBackgroundEnabled' || key === 'clusterBackgroundImage') return panel.reposition();
        const moveMode = modeOffsets.indexOf(key) >= 0;
        if (!moveMode && !['clusterX', 'clusterY', 'hudX', 'hudY'].includes(key)) return;
        const accepted = coordinate(settings, key);
        if (accepted !== settings.get(key)) return settings.set(key, accepted, 'app');
        if (moveMode) panel.reposition();
        else if (key.indexOf('hud') === 0) hud.place();
    });
    if (ctx.app) ctx.app.on('shutdown', stop);
    process.once('exit', stop);
    function restart(reason) {
        line('HUD', 'session ' + reason);
        debug.event('session', { reason, live: liveSession(), sleeping, paused, ignitionOff, starting });
        if (!liveSession() || starting) {
            debug.appLog.hide();
            forgetObservation();
            clearTests('SESSION NOT READY');
            exhaust.reset();
            if (!stopped) stopCalibration();
        }
        init(reason + ' cluster=' + enabled('cluster') + ' detail=' + detail() + ' hud=' + enabled('hud'));
        sync();
        observeFlap();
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
                forgetObservation();
                clearTests('IGNITION SIGNAL LOST');
                exhaust.reset();
                cluster();
                return;
            }
            ignitionKnownOn = n === 7 || n === 10;
            if (!ignitionKnownOn) forgetObservation();
            if (!ignitionKnownOn && (preview || exhaust.lastDrive !== null || reading || readStatus !== 'NOT READ')) { clearTests('IGNITION NOT CONFIRMED'); cluster(); }
            if (!ignitionKnownOn && exhaust.requested) exhaust.reset();
            const off = n <= 5 || n === 12;
            const hold = n === 8;
            if (ignitionOff === off && starting === hold) {
                if (ignitionKnownOn) observeFlap();
                if (enabled('hudBoxPreview') || enabled('hudBoxTbtPreview')) cluster();
                return;
            }
            ignitionOff = off;
            starting = hold;
            restart('vehicle=' + n);
        }, { strict: true }));
    }
    debug.snapshot = () => {
        hmiTrace.snapshot();
        debug.event('hud.view', { view: model.hudView || 'Unknown', code: model.hudCode, source: 'snapshot',
            follow: enabled('hudMOnly'), effective: hudMode() });
        debug.event('app.session', { live: liveSession(), mode: model.driveMode && model.driveMode.name,
            active: Array.from(active.keys()), hud: enabled('hud'), cluster: enabled('cluster') });
        debug.event('settings.snapshot', debug.settingsSnapshot());
        for (const id of active.keys()) {
            const service = model[id];
            if (!service) continue;
            debug.event('service.snapshot', { id, status: service.availability,
                fields: service.fields.map((f) => ({ name: f.name, eventId: f.event, status: f.status, sync: f.sync })) });
        }
        const current = snapshot(model, model.driveMode);
        debug.event('gear.snapshot', { position: current.position, selector: current.selector, step: current.step,
            mode: current.mode, shift: current.shift, gear: current.gear, guidance: current.guidance });
        for (const id of ['FES', 'VI', 'NAV', 'VIEW', 'MD', 'MYCAR']) {
            if (!model[id] || !active.has(id)) continue;
            model[id].fields.forEach((f, i) => {
                if (f.live && f.sample != null) events.received(debug, id, f.name || String(i),
                    f.sample, 'snapshot', true, f.event, f.iface, f.rxAt);
            });
        }
    };
    restart('startup');
    function traceRows() {
        const navState = model.NAV, f = navState.fields[0];
        const time = (ms) => ms ? new Date(ms).toTimeString().slice(0, 8) : '--';
        const last = (name) => history[name].slice(0, 6).map((e) => [name + '   ' + time(e.at), e.message]);
        const layout = (widget) => {
            const connection = !widget.client ? 'closed' : widget.blocked ? 'blocked' : widget.client.ready ? 'ready' : 'connecting';
            return [connection, widget.hasImage() ? 'layers' : 'empty', widget.value || '-'].join(' / ');
        };
        const reason = !enabled('hud') ? hudOffReason() : !liveSession() ? 'session inactive' :
            starting ? 'starting' :
            hud.client ? hudMode() + ' / ' + hud.components() : 'no content';
        const watching = ['NAV', 'CP', 'AA'].filter((key) => active.has(key));
        const test = navCut ? 'B  NAV CUT' : enabled('hud') ? 'A  HUD ON' : 'HUD OFF';
        const result = [
            ['Guidance.guidanceState', navState.availability + ' / ' + (active.has('NAV') ? (f.sync || 'waiting') : 'unsubscribed')],
            ['BMW raw / received', String(f.lastValue === undefined ? '--' : f.lastValue).slice(0, 36) + ' / ' + time(f.receivedAt) + ' / ' + (f.live ? 'live' : 'invalid')],
            ['CarPlay / Android Auto', ['CP', 'AA'].map((id) => {
                const status = store.routes[id];
                return status.normalized + ' ' + time(status.receivedAt);
            }).join(' / ')],
            ['MAP route / layout', mapRoute + ' / ' + (panel.value || '-')],
            ['HUD / ' + reason, layout(hud)],
            ['MAP / ' + (detail() ? 'detail requested' : 'detail off'), layout(panel)],
            [test + ' / ' + time(Date.now()), (watching.join('+') || 'no route feeds') +
                (cameras.stopQuery ? ' + list' : '') + ' / ' + navLinks.status()],
        ];
        const packet = navState.fields[cameraIndex];
        result.push(['TBT Live / last RX', liveTbtStatus() + ' / ' + time(packet && packet.receivedAt) +
            ' / ' + guidance.source + ' ' + (guidance.sample ? guidance.sample.current : '-')]);
        const laneId = guidance.routeKey === 'CP' || guidance.routeKey === 'AA' ? 'LANES' : 'NAV';
        const road = model[laneId].fields[laneId === 'NAV' ? cameraIndex + 1 : 0];
        const counts = guidance.rows.map(r => r.lanes.length).join('+') || '0';
        result.push(['TBT lanes / RX', (guidance.routeKey || '-') + ' / ' + (guidance.provider || '?') +
            ' / ' + model[laneId].availability + ' / ' + (road.sync || '-') + ' / ' +
            time(road.receivedAt) + ' / ' + counts]);
        result.push(['BMW HUD / TARO', (model.hudView || 'Unknown') + ' / ' + String(model.hudCode) + ' / ' + hudMode()]);
        result.push(['Camera / Flap', (cameras.stopQuery ? 'list' : 'off') + ' / ' + exhaust.message]);
        result.push(['TARO layers only', 'HUD ambient / MAP overlay / no OEM mode command']);
        for (const id of Object.keys(store.routes)) {
            const source = store.routes[id];
            const raw = source.lastValue === undefined ? '--' : String(source.lastValue).slice(0, 24);
            result.push([id + ' / ' + model[id].availability, raw + ' ' + time(source.receivedAt) + ' / ' +
                source.validity + ' / ' + (source.sync || '-')]);
        }
        for (const name of ['HUD', 'NAV', 'MAP']) {
            const rows = last(name);
            result.push(...rows);
        }
        return result;
    }
    return {
        stop, debug, traceRows, tbtStatus, liveTbtStatus, check: diag,
        toggleNavigation,
        navigationCut() { return canCut() ? navCut : null; },
        flush: output.flush,
        overview() {
            return {
                hud: enabled('hud') ? hudMode() + ' / ' + (hud.client ? hud.components() : 'no content') : hudOffReason(),
                map: mapRoute + ' / ' + (panel.value || '-'),
            };
        },
        flapHistory() {
            const rows = history.flap.map((e) => [new Date(e.at).toTimeString().slice(0, 8), e.message]);
            return [['Native / control link', (nativeSignals ? 'native' : 'mock') + ' / ' + (flapLink ? 'present' : 'unavailable')],
                ['Controller / reply', exhaust.message + ' / ' + exhaust.confirmed],
                ['Preconditions', 'ignition=' + (ignitionKnownOn ? 'on' : '?') + ' live=' + exhaustLive() + ' pending=' + exhaust.pending],
                ['Last sample / travel', trace.feedback + ' / travel unverified'],
                ['Last return', trace.handBack],
                ['First issue / tap', trace.firstFailure || linkIssue || '--']].concat(rows);
        },
        cameraAxis,
        checking(visible) {
            if (!visible && testing) testVisible(false);
            model.debug.visible = checkVisible = visible;
            if (!visible) { testing = false; clearTests(); }
            debug.event('check.visible', { visible });
            if (!visible) diag.resume();
            else updateCheck(snapshot(model, model.driveMode));
        },
        hmiTrace, exhaust,
        flapTest() {
            const reason = readBlock();
            return {
                status: exhaust.message, requested: exhaust.requested,
                ready: !reason, reason, preview,
                readStatus, readTaps,
                cluster: enabled('cluster'),
                mode: !panel.value ? 'No MAP' : panel.value === 'detail' ? 'Detail' : 'Compact',
            };
        },
        previewIcon, readFlap, testVisible,
        toggleExhaust() {
            if (!enabled('exhaustEnabled')) return;
            trace.firstFailure = '';
            history.flap.length = 0;
            if (!exhaust.requested) trace.feedback = '--';
            trace.handBack = exhaust.requested ? 'Awaiting hand-back' : 'No return ACK for this tap';
            line('flap', 'MAIN: click');
            if (exhaust.pending && !exhaust.requested) {
                trace.firstFailure = 'BUSY';
                line('flap', trace.firstFailure);
            }
            debug.event('exhaust.user', { request: exhaust.requested ? 'OEM' : 'OPEN' });
            // Hand-back never needs a gear, screen or prior check-page visit.
            if (exhaust.requested) return exhaust.request(false);
            if (!flapLink) {
                trace.firstFailure = linkIssue || 'NO NATIVE LINK';
                line('flap', trace.firstFailure);
                if (nativeSignals) exhaust.publish('UNKNOWN', 'NO NATIVE LINK');
                return;
            }
            if (reading || !exhaustLive()) {
                trace.firstFailure = reading ? 'READ IN PROGRESS' : 'IGNITION UNKNOWN';
                line('flap', trace.firstFailure);
                return exhaust.publish('UNKNOWN', trace.firstFailure);
            }
            endPreview();
            exhaust.request(true);
        },
        observe(fn) { listener = fn; fn(model.driveMode); },
    };
}

mgu.run({
    background,
    start(ctx) {
        const drive = ctx.background || background(ctx);
        drive.hmiTrace.attach(ctx.ui);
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
        require('./native_menu')(ctx, drive);
    },
});
