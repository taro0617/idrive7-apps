'use strict';

// Names only. The HU supplies service, instance, event and event-group IDs.
const services = [
    { id: 'PT', iface: 'de.bmw.powertrain.Powertrain', fields: ['dataDisplayGearboxSecure'] },
    { id: 'MD', iface: 'de.bmw.infotainment.misc.MDrive', fields: ['dataDisplayGearbox', 'controlDisplayMSystems'],
        usable: (v, i) => v && typeof v === 'object' && (i ? Object.keys(v).length > 0 :
            v[program] !== undefined || v[logic] !== undefined) },
];
const dummy = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => 'dummy' + i);
const program = 'displayProgramGearbox';
const logic = 'displayDriveLogicGearbox';
const programs = { S_MINUS_PROGRAMM: 'S', M_MINUS_PROGRAMM: 'M', 1: 'S', 2: 'M' };
const staleMs = 1500; // PT age only. MD fields are held until invalidated.

function invalid(v) {
    return v === 'SIGNAL_UNGUELTIG' || v === 'SIGNAL_UNBEFUELLT';
}

function quality(v) {
    if (invalid(v)) return 'Invalid';
    if (v === undefined || v === null || v === '' || v === 'DUNKELSCHALTUNG') return 'Unknown';
    return 'Received';
}

// Type-preserving, stable text for photography. Control data may be a nested struct.
function raw(v, ignoreCounters) {
    if (v === undefined) return '-';
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map((e) => raw(e, ignoreCounters)).join(', ') + ']';
    const keys = Object.keys(v).filter((key) =>
        !ignoreCounters || !/^(?:crc|aliv|alive|aliveCounter)(_|$)/i.test(key));
    return '{' + keys.sort().map((k) => JSON.stringify(k) + ': ' + raw(v[k], ignoreCounters)).join(', ') + '}';
}

function mode(power, mdrive) {
    const pos = power.dummy4;
    if (pos !== undefined && pos !== 'D') return 'Unknown';
    // Only MDrive has a numeric reference. PT evidence is symbolic.
    const ptProgram = power.dummy2;
    const a = ptProgram === 'S_MINUS_PROGRAMM' ? 'S' : ptProgram === 'M_MINUS_PROGRAMM' ? 'M' : null;
    const key = mdrive[program];
    const b = typeof key === 'number' || typeof key === 'string' ? programs[key] : null;
    // A live MDrive value is authoritative. A bad or blank program is not D by itself.
    if (invalid(mdrive[program])) return 'Unknown';
    if (b === 'S' || b === 'M') return b;
    if (invalid(power.dummy2)) return 'Unknown';
    if (a === 'S' || a === 'M') return a;
    return pos === 'D' && power.dummy2 === 'DUNKELSCHALTUNG' ? 'D (position)' : 'Unknown';
}

function emptyField() {
    return { status: 'Waiting', count: 0, changes: 0, at: null, last: null, data: {}, live: false };
}

function service() {
    return { availability: 'Unknown', fields: [emptyField(), emptyField()] };
}

function diagnostics(now) {
    const model = { PT: service(), MD: service(), history: [], count: 0, fes: null };
    model.MD.fields[0].held = model.MD.fields[1].held = true;
    let frozen = null;
    function change(source, time) {
        const pt = model.PT.fields[0], md = model.MD.fields[0];
        model.history.unshift({
            seq: ++model.count, time, source, fes: model.fes,
            pt: pt.data.dummy2, position: pt.data.dummy4, md: md.data[program], dl: md.data[logic],
            ptOld: !pt.live || time - pt.at > staleMs, mdOld: !md.live,
        });
        if (model.history.length > 20) model.history.pop();
    }
    function fes(value) {
        if (model.fes === value) return;
        model.fes = value;
        if (value !== null) change('FES', now());
    }
    function data(id, index, payload) {
        const item = model[id].fields[index];
        const value = payload && typeof payload === 'object' ? payload : {};
        const fields = id === 'PT' ? dummy : [program, logic];
        const next = {};
        if (index) {
            next.control = raw(payload);
        } else {
            for (const k of fields) next[k] = value[k];
        }
        // Copy only the diagnostic fields. CRC, alive and padding cannot create transitions.
        const identity = index ? raw(payload, true) : null;
        const different = item.at === null || (index ? item.identity !== identity :
            fields.some((k) => item.data[k] !== next[k]));
        item.count++;
        item.at = now();
        item.live = true;
        item.sample = value;
        model[id].availability = 'Online';
        if (index || different) item.data = next;
        if (!different) return;
        item.identity = identity;
        item.changes++;
        item.last = item.at;
        change(index ? 'CTRL' : id, item.at);
    }
    function availability(id, value) {
        const svc = model[id];
        svc.availability = value;
        if (value !== 'Online') svc.fields.forEach((f) => { f.live = false; f.sample = null; });
    }
    function clear() {
        const hold = !!frozen;
        model.history.length = model.count = 0;
        for (const id of ['PT', 'MD']) model[id].fields.forEach((f) => {
            f.count = f.changes = 0;
            f.last = null;
        });
        if (hold) freeze();
    }
    function freeze() {
        // Snapshot field records, never proxy handles. Data and history entries are replaced, not mutated.
        const copy = (s) => ({ availability: s.availability, fields: s.fields.map((f) => Object.assign({}, f)) });
        frozen = { cluster: model.cluster, PT: copy(model.PT), MD: copy(model.MD), history: model.history.slice(),
            count: model.count, fes: model.fes, time: now() };
    }
    return { model, data, availability, fes, clear, freeze, resume() { frozen = null; },
        view() { return frozen || model; } };
}

const { attach } = require('./subscription');
module.exports = { services, invalid, dummy, program, logic, raw, quality, mode, diagnostics, attach, staleMs };
