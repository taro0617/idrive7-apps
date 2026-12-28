'use strict';

const Car = require('./kit/car');
const { services, program, logic, invalid } = require('./gearbox');
const { iface, field, member, decode } = require('./mode');

function readRpm(v) {
    const n = v && v.actualValueRPMEngineCrankshaft;
    if (!Number.isInteger(n) || n < 0 || n >= 65535) return null;
    const rpm = n * 0.25;
    return rpm < 400 ? 0 : rpm;
}

function validGear(v, index) {
    if (!v) return false;
    if (index) return !!Car.selectionOf(v.statusGearSelectionDrive);
    const position = confirmedPosition(v);
    return !!position && (position !== 'D' || Car.gearOf(v.statusActualGearDrive) > 0);
}

const sources = [
    { id: 'FES', iface, fields: [field], usable: (v) => decode(v && v[member]).quality === 'valid' },
    { id: 'VI', validSample: validGear, iface: 'de.bmw.infrastructure.VehicleInformation', fields: ['statusGearboxDrive', 'DataPowerTrain2'] },
    { id: 'NAV', iface: 'de.bmw.infotainment.navigation.guiding.Guidance',
        instance: 'Main_Instance', fields: ['guidanceState'], usable: (v) => [0, 1, 2, 'INACTIVE', 'ACTIVE', 'CALCULATING_ROUTE'].includes(v) },

];

// Only the three observed wire symbols are DL stages. A backend may supply
// Enum.name instead. Never equate an ordinal (even 1,2,3) with a stage.
function step(v) {
    return typeof v === 'string' && /^_[123]$/.test(v) ? v.slice(1) : '';
}
function enumName(value, schema) {
    if (value && typeof value === 'object') value = value.name === undefined ? value.value : value.name;
    if (typeof value === 'string' && !/^\d+$/.test(value)) return value;
    if (!schema || schema.t !== 'Enum' || !schema.e) return undefined;
    return Object.keys(schema.e).find((name) => schema.e[name] === value);
}

function route(native) {
    if (native === 'ACTIVE' || native === 2) return 'Active';
    return (native === 'INACTIVE' || native === 0) ? 'Idle' : 'Unknown';
}

// Only accept a dedicated, self-describing lever enum in the active HU
// schema. Do not infer a gate from generic drive, sport or manual flags.
function leverGate(payload, schema) {
    if (!schema || !Array.isArray(schema.e)) return undefined;
    let result;
    for (const def of schema.e) {
        if (!def || def.t !== 'Enum' || !def.e || !/lever|wahlhebel/i.test(def.n)) continue;
        if (/paddle|button|request|direction|intervention|event/i.test(def.n)) continue;
        const names = Object.keys(def.e);
        if (names.indexOf('D') < 0 || !names.some((s) => /^(MS|M_S|S|DS)$/.test(s))) continue;
        const key = payload && enumName(payload[def.n], def);
        if (!Object.prototype.hasOwnProperty.call(def.e, key)) return null;
        const gate = key === 'D' ? 'D' : /^(MS|M_S|S|DS|M)$/.test(key) ? 'MS' : null;
        if (!gate || (result && gate !== result)) return null;
        result = gate;
    }
    return result;
}

// selector is an independent, normalized lever observation. The existing VI
// forward stage and the PT display position do not establish the M/S gate.
// The two VI fields use different wire enums. Keep the explicit position
// separate from a forward gear number (Kit selectionOf also supplies a
// synthetic D for _1.._9). Neither a program nor a ratio can prove D.
function confirmedPosition(actual, backup) {
    const raw = actual && actual.statusActualStageDrive;
    const selected = backup && backup.statusGearSelectionDrive;
    const positions = { 1: 'P', 2: 'R', 3: 'N', 4: 'D', P: 'P', R: 'R', N: 'N', D: 'D' };
    const explicit = (v) => Number.isInteger(v) || (typeof v === 'string' && /^[PRND]$/.test(v));
    const primary = explicit(raw) && Object.prototype.hasOwnProperty.call(positions, raw) ? positions[raw] : null;
    const other = (explicit(selected) || (typeof selected === 'string' && /^(NP|_[1-9])$/.test(selected))) && Car.selectionOf(selected);
    if (actual && !primary) return undefined;
    if (other && other.stage === 'D') return primary === 'D' ? 'D' : undefined;
    if (other && other.stage) return !primary || primary === other.stage ? other.stage : undefined;
    if (other && !other.stage && primary !== 'P' && primary !== 'N') return undefined;
    return primary || undefined;
}

function gearInfo(actual, backup, md, selector, position = confirmedPosition(actual, backup)) {
    const n = actual ? Car.gearOf(actual.statusActualGearDrive) : undefined;
    const code = md && md[program];
    const stage = md && !invalid(code) ? step(md[logic]) : '';
    if (position === 'P' || position === 'R' || position === 'N') {
        return { gear: position, mode: position, shift: '', program: '', step: '' };
    }
    const forward = backup && Car.selectionOf(backup.statusGearSelectionDrive);
    // A VI selection is evidence of a forward gear, not a selector position.
    // Keep it out of position-dependent controls, previews and shift lights.
    const primaryNumberOnly = actual && actual.statusActualStageDrive === undefined &&
        n > 0 && (!backup || (forward && forward.gear === n));
    const allowNumber = !actual || position === 'D' || primaryNumberOnly;
    const number = n === undefined && forward ? forward.gear : n;
    const gear = allowNumber && Number.isInteger(number) &&
        number > 0 && number <= 8 ? String(number) : '--';
    const forwardSample = position === 'D' || gear !== '--';
    let drive = '';
    if (forwardSample) {
        if (code === 'M_MINUS_PROGRAMM') drive = 'M';
        if (code === 'S_MINUS_PROGRAMM') drive = 'S';
        if (code === 'DUNKELSCHALTUNG') drive = 'D';
    }
    // A manual display program alone does not identify the source of a shift.
    // Keep the previous M display on HUs without a verified selector decoder.
    let mode = drive || 'Unknown';
    if (drive === 'M' && selector !== undefined) {
        if (selector === 'D') mode = 'Paddle';
        else if (selector !== 'MS') mode = 'Unknown';
    }
    // Program and DL validity are independent of the PT comparison feed.
    const dl = forwardSample && (mode !== 'Unknown' || code === undefined) ? stage : '';
    const shift = mode === 'Unknown' ? '' : drive + (mode === 'S' ? '' : dl);
    return { gear, mode, shift, program: drive, step: dl };
}

function setup(value, schema) {
    const result = { engine: '--', steering: '--', suspension: '--' };
    if (!value) return result;
    // Only the engine has a published numeric mapping. Other axes require
    // explicit semantic names in the installed structure AND named enum data.
    const members = schema && Array.isArray(schema.e) ? schema.e : [];
    const modes = { KOMFORT: 'COMFORT', SPORT: 'SPORT', SPORT_PLUS: 'SPORT+' };
    const engine = value.controlDisplayEngineMode;
    const code = engine && typeof engine === 'object' ? (engine.name || engine.value) : engine;
    const verified = { 1: 'COMFORT', 2: 'SPORT', 3: 'SPORT+' };
    if (Object.prototype.hasOwnProperty.call(modes, code)) result.engine = modes[code];
    else if (Object.prototype.hasOwnProperty.call(verified, code)) result.engine = verified[code];
    for (const def of members) {
        if (!def || def.t !== 'Enum' || !def.e || !def.n) continue;
        const key = def.n.replace(/^controlDisplay/, '').replace(/Mode$/, '').toLowerCase();
        if (key !== 'steering' && key !== 'suspension') continue;
        const name = enumName(value[def.n], def);
        if (Object.prototype.hasOwnProperty.call(def.e, name) && modes[name]) result[key] = modes[name];
    }
    return result;
}

function snapshot(model, state) {
    const read = (id, i) => {
        const f = model[id].fields[i || 0];
        return f.live ? f.sample : undefined;
    };
    const actual = read('VI'), backup = read('VI', 1);
    let position = confirmedPosition(actual, backup);
    // VI events are asynchronous. Only a newer explicit D plus a forward
    // gear in the same struct can supersede an old conflicting selection.
    // Never discard the selector contract used to distinguish M from paddles.
    if (!position && backup && model.VI.selectionOlder &&
        confirmedPosition(actual) === 'D' && Car.gearOf(actual.statusActualGearDrive) > 0) position = 'D';
    const a = leverGate(actual, model.VI.fields[0].schema);
    const b = leverGate(backup, model.VI.fields[1].schema);
    // Absent contract: keep legacy program handling. A known but invalid,
    // disconnected or conflicting selector must not resurrect a manual mode.
    let selector = a === undefined ? b : a;
    if (a !== undefined && b !== undefined && a !== b) selector = null;
    const md = displaySample(read('MD'), model.MD.fields[0].schema);
    const gear = gearInfo(actual, backup, md, selector, position);
    const settings = setup(read('MD', 1), model.MD.fields[1].schema);
    const native = enumName(read('NAV'), model.NAV.fields[0].schema) || read('NAV');
    const guidance = route(native);
    const engine = settings.engine !== '--';
    return {
        driveLogic: gear.step,
        selector, position, gear: gear.gear, shift: gear.shift, mode: gear.mode, step: gear.step, guidance, native,
        engineLabel: engine ? 'ENGINE' : 'FES',
        engine: engine ? settings.engine : (state && state.value) || '--',
        steering: settings.steering, suspension: settings.suspension,
    };
}

// Resolve wire ordinals only through the installed schema. Keep CHECK raw.
function displaySample(v, schema) {
    if (!v) return v;
    if (typeof v[program] === 'string' && typeof v[logic] === 'string') return v;
    const fields = schema && Array.isArray(schema.e) ? schema.e : [];
    let out = v;
    for (const key of [program, logic]) {
        const value = v[key];
        if (typeof value === 'string' || value == null) continue;
        const name = enumName(value, fields.find((field) => field && field.n === key));
        if (name === undefined) continue;
        if (out === v) out = Object.assign({}, v);
        out[key] = name;
    }
    return out;
}

function validMDrive(v, index, schema) {
    if (!v) return false;
    if (!index) {
        const sample = displaySample(v, schema);
        const code = sample[program];
        const validProgram = code === 'DUNKELSCHALTUNG' || code === 'M_MINUS_PROGRAMM' ||
            code === 'S_MINUS_PROGRAMM' || code === 1 || code === 2;
        return validProgram && (!!step(sample[logic]) || sample[logic] === 'DUNKELSCHALTUNG');
    }
    const axes = setup(v, schema);
    if (axes.engine === '--') return false;
    if (!schema || !Array.isArray(schema.e)) return true;
    return schema.e.every((entry) => {
        if (!entry || entry.t !== 'Enum' || !entry.e || !entry.n) return true;
        const key = entry.n.replace(/^controlDisplay/, '').replace(/Mode$/, '').toLowerCase();
        return (key !== 'steering' && key !== 'suspension') || axes[key] !== '--';
    });
}

function definitions() {
    const gearbox = services.map((def) => def.id === 'MD' ?
        Object.assign({}, def, { validSample: validMDrive }) : def);
    return sources.concat(gearbox, { id: 'RPM', validSample: (v) => readRpm(v) !== null, iface: 'de.bmw.infotainment.vehicle.CDS', fields: ['statusEngineSpeed2'] });
}

module.exports = { displaySample, readRpm, sources, definitions, step, enumName, route, leverGate, confirmedPosition, gearInfo, setup, snapshot };
