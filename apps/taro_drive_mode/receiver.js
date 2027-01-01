'use strict';

const { readRpm, leverGate } = require('./vehicle');
const { readSpeed } = require('./camera');

// Domain input boundary. No references to renderers or UI handles.
const events = require('./debug_events');
const { decode, member, field } = require('./mode');

function receiver(store, debug, init, cameras, cameraIndex, nativeSignals, request, line, guidance) {
    const hud = require('./hud_view');
    const { logic, program } = require('./gearbox');
    function updateView(receiver, code, source) {
        // An incremental "no change" cannot establish a new session's view.
        if (code === 6) return;
        const before = model.hudView || 'Unknown';
        const next = hud.view(code);
        const oldCode = model.hudCode;
        model.hudCode = code;
        model.hudView = next;
        if (before === next && oldCode === code) return;
        line('HUD', 'BMW ' + before + ' -> ' + next + ' / ' + source);
        debug.event('hud.view', { before, view: next, code, source });
        if (before !== next && receiver.viewChanged) receiver.viewChanged();
    }
    function fes(payload, issue) {
        if (issue) debug.event('mode.error', { quality: issue }, 'error');
        const next = issue ? { value: null, quality: issue } :
            decode(payload && typeof payload === 'object' ? payload[member] : undefined);
        if (debug.ready && !nativeSignals) events.received(debug, 'FES', field, payload, 'mock', !issue);
        next.updatedAt = Date.now();
        const changed = !model.driveMode || next.name !== model.driveMode.name || next.quality !== model.driveMode.quality;
        if (changed && debug.ready) {
            const previous = model.driveMode;
            debug.event('drive.mode', { from: previous && previous.name, to: next.name,
                code: next.code, quality: next.quality, source: model.FES.fields[0].sync });
        }
        model.driveMode = next;
        diag.fes(next.value);
        if (changed) {
            init('FES state=' + (next.name || next.quality));
            request('mode');
            request('vehicle');
        }
    }

    const { model, diag } = store;
    return {
        model, debug, fes, log: init,
        data(id, index, payload, valid) {
            const stamp = model[id].fields[index];
            const oldRoute = model.navigation;
            store.receive(id, index, payload, valid);
            if (id === 'VIEW') {
                stamp.sample = payload;
                const code = hud.selection(payload);
                stamp.normalized = hud.view(code);
                stamp.live = true;
                return updateView(this, code, stamp.sync);
            }
            if (id === 'SPEED') {
                stamp.normalized = readSpeed(payload);
                return cameras.input('speed', payload);
            }
            if (guidance && guidance.enabled) {
                const raw = valid === false ? null : payload;
                if (id === 'LANES') return guidance.lanes(true, raw);
                if (id === 'NAV' && index === cameraIndex + 1) return guidance.lanes(false, raw);
                if (id === 'NAV' && index === cameraIndex + 2) return guidance.changeProvider(raw);
                if (id === 'NAV' && index === cameraIndex) guidance.receive(raw);
                else if (store.routes[id]) guidance.sync(model);
            }
            if (id === 'NAV' && index === cameraIndex) return cameras.input('dart', payload);
            if (id === 'RPM') {
                // Same raw counter and invalid sentinel as Kit Car's CDS rpm decoder.
                model.rawRpm = payload && payload.actualValueRPMEngineCrankshaft;
                model.rpm = stamp.normalized = readRpm(payload);
                request('rpm');
                return;
            }
            if (id === 'FES') {
                fes(payload);
                stamp.normalized = model.driveMode.name;
                if (model.driveMode.quality !== 'valid') stamp.validity = 'invalid';
                return;
            }
            const f = model[id].fields[index];
            if (store.routes[id]) {
                line('NAV', id + ' ' + f.sync + ' ' + String(f.lastValue).slice(0, 33));
            }
            if (id === 'MD' || id === 'PT') {
                const old = f.changes, wasLive = f.live;
                const prior = debug.ready && !index && id === 'MD' && wasLive ? f.data[logic] : undefined;
                diag.data(id, index, payload);
                if (debug.ready && id === 'MD' && !index && prior !== f.data[logic]) {
                    debug.event('drive.logic', { from: prior === undefined ? null : prior,
                        to: f.data[logic] === undefined ? null : f.data[logic],
                        program: f.data[program], mode: model.driveMode && model.driveMode.name, source: f.sync });
                }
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
            if (store.routes[id] && oldRoute.routeStatus === model.navigation.routeStatus) return;
            request('vehicle');
        },
        availability(id, value) {
            if (store.routes[id]) line('NAV', id + ' ' + value);
            if (value !== 'Online') store.disconnect(id);
            model[id].availability = value;
            if (id === 'VIEW') {
                if (value !== 'Online') updateView(this, null, value);
                return;
            }
            debug.event('service', { id, value }, /Failed|Unsupported|Offline/.test(value) ? 'error' : null, id);
            if (id === 'MYCAR') return;
            if (id === 'SPEED') {
                if (value !== 'Online') cameras.input('speed', null);
                return;
            }
            if (guidance && value !== 'Online') {
                if (id === 'LANES') {
                    if (guidance.early) guidance.early[1] = null;
                    if (guidance.routeKey === 'CP' || guidance.routeKey === 'AA') guidance.resetLanes();
                }
                if (id === 'CP' || id === 'AA') guidance.sync(model);
            }
            if (id === 'NAV' && value !== 'Online') {
                if (guidance) guidance.offline();
                cameras.input('dart', null, 'offline');
            }
            if (id === 'RPM') {
                init('RPM availability=' + value);
                if (value !== 'Online') { model.rawRpm = null; model.rpm = null; request('rpm'); }
                return;
            }
            if (id === 'MD' || id === 'PT') diag.availability(id, value);

            if (id === 'VI' && value !== 'Online') model.VI.selectionOlder = false;
            if (id === 'FES' && value === 'Closed') fes(null, 'closed');
            else if (id === 'FES' && value !== 'Online') fes(null, 'disconnected');
            request('vehicle');
        },
    };
}

module.exports = { receiver };
