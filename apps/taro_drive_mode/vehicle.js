'use strict';

const Car = require('./kit/car');
const { services, program, logic, invalid } = require('./gearbox');
const { iface, field, member, decode } = require('./mode');

const sources = [
    { id: 'FES', iface, fields: [field], usable: (v) => decode(v && v[member]).quality === 'valid' },
    { id: 'VI', iface: 'de.bmw.infrastructure.VehicleInformation', fields: ['statusGearboxDrive', 'DataPowerTrain2'] },
    { id: 'NAV', iface: 'de.bmw.infotainment.navigation.guiding.Guidance',
        instance: 'Main_Instance', fields: ['guidanceState'], usable: (v) => [0, 1, 2, 'INACTIVE', 'ACTIVE', 'CALCULATING_ROUTE'].includes(v) },
    { id: 'CP', iface: 'de.bmw.infotainment.a4a.carplay.CarPlayManager',
        instance: 'CarPlayManagerInst1', fields: ['projectedGuidanceActive'], usable: (v) => typeof v === 'boolean' },
    { id: 'AA', iface: 'de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager',
        instance: 'AndroidAutoProjectedManagerInst1', fields: ['projectedGuidanceActive'], usable: (v) => typeof v === 'boolean' },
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

function route(native, cp, aa) {
    if (cp === true || aa === true || native === 'ACTIVE' || native === 2) return 'Active';
    return (native === 'INACTIVE' || native === 0) && cp === false && aa === false ? 'Idle' : 'Unknown';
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

function gearInfo(actual, backup, md, selector) {
    const position = confirmedPosition(actual, backup);
    const n = actual && Car.gearOf(actual.statusActualGearDrive);
    const code = md && md[program];
    const stage = md && !invalid(code) ? step(md[logic]) : '';
    if (position === 'P' || position === 'R' || position === 'N') {
        return { gear: position, mode: position, shift: '', program: '', step: position === 'P' ? stage : '' };
    }
    const forward = backup && Car.selectionOf(backup.statusGearSelectionDrive);
    const number = n === undefined && position === 'D' && forward && forward.stage === 'D' ? forward.gear : n;
    const gear = Number.isInteger(number) && number > 0 && number <= 8 ? String(number) : '--';
    let drive = '';
    if (position === 'D') {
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
    const dl = mode === 'Unknown' || mode === 'S' ? '' : stage;
    return { gear, mode, shift: mode === 'Unknown' ? '' : drive + dl, program: drive, step: dl };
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
    const a = leverGate(actual, model.VI.fields[0].schema);
    const b = leverGate(backup, model.VI.fields[1].schema);
    // Absent contract: keep legacy program handling. A known but invalid,
    // disconnected or conflicting selector must not resurrect a manual mode.
    let selector = a === undefined ? b : a;
    if (a !== undefined && b !== undefined && a !== b) selector = null;
    const position = confirmedPosition(actual, backup);
    const gear = gearInfo(actual, backup, read('MD'), selector);
    const settings = setup(read('MD', 1), model.MD.fields[1].schema);
    const native = enumName(read('NAV'), model.NAV.fields[0].schema) || read('NAV');
    const carplay = read('CP'), android = read('AA');
    const guidance = route(native, carplay, android);
    const engine = settings.engine !== '--';
    return {
        selector, position, gear: gear.gear, shift: gear.shift, mode: gear.mode, step: gear.step, guidance, native, carplay, android,
        engineLabel: engine ? 'ENGINE' : 'FES',
        engine: engine ? settings.engine : (state && state.value) || '--',
        steering: settings.steering, suspension: settings.suspension,
    };
}

function definitions() {
    return sources.concat(services, { id: 'RPM', iface: 'de.bmw.infotainment.vehicle.CDS', fields: ['statusEngineSpeed2'] });
}

module.exports = { sources, definitions, step, enumName, route, leverGate, confirmedPosition, gearInfo, setup, snapshot };
