'use strict';

const Car = require('./kit/car');
const { services, program, logic, invalid } = require('./gearbox');
const { iface, field, member, decode } = require('./mode');

const sources = [
    { id: 'FES', iface, fields: [field], usable: (v) => decode(v && v[member]).quality === 'valid' },
    { id: 'VI', iface: 'de.bmw.infrastructure.VehicleInformation', fields: ['statusGearboxDrive', 'DataPowerTrain2'] },
    { id: 'NAV', iface: 'de.bmw.infotainment.navigation.guiding.Guidance',
        instance: 'Main_Instance', fields: ['guidanceState'] },
    { id: 'CP', iface: 'de.bmw.infotainment.a4a.carplay.CarPlayManager',
        instance: 'CarPlayManagerInst1', fields: ['projectedGuidanceActive'] },
    { id: 'AA', iface: 'de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager',
        instance: 'AndroidAutoProjectedManagerInst1', fields: ['projectedGuidanceActive'] },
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
    return native === 'INACTIVE' && cp === false && aa === false ? 'Idle' : 'Unknown';
}

function gearInfo(actual, backup, md) {
    let position, n;
    if (actual) {
        const raw = actual.statusActualStageDrive;
        const pos = { 1: 'P', 2: 'R', 3: 'N', 4: 'D', P: 'P', R: 'R', N: 'N', D: 'D' };
        if (Object.prototype.hasOwnProperty.call(pos, raw)) position = pos[raw];
        n = Car.gearOf(actual.statusActualGearDrive);
    }
    const other = backup && Car.selectionOf(backup.statusGearSelectionDrive);
    // Do not infer a position from a blank MDrive program. An explicit P/R/N wins.
    if (other && (!position || (position === 'D' && other.stage !== 'D'))) position = other.stage;
    const code = md && md[program];
    const stage = md && !invalid(code) ? step(md[logic]) : '';
    if (position === 'P' || position === 'R' || position === 'N') {
        return { gear: position, mode: position, shift: '', program: '', step: position === 'P' ? stage : '' };
    }
    if (!actual && other && other.stage === 'D') n = other.gear;
    const gear = Number.isInteger(n) && n > 0 && n <= 8 ? String(n) : '--';
    let drive = '';
    if (position === 'D') {
        if (code === 'M_MINUS_PROGRAMM') drive = 'M';
        if (code === 'S_MINUS_PROGRAMM') drive = 'S';
        if (code === 'DUNKELSCHALTUNG') drive = 'D';
    }
    const dl = drive === 'M' || drive === 'D' ? stage : '';
    return { gear, mode: drive || 'Unknown', shift: drive + dl, program: drive, step: dl };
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
    const gear = gearInfo(read('VI'), read('VI', 1), read('MD'));
    const settings = setup(read('MD', 1), model.MD.fields[1].schema);
    const native = enumName(read('NAV'), model.NAV.fields[0].schema) || read('NAV');
    const carplay = read('CP'), android = read('AA');
    const guidance = route(native, carplay, android);
    const engine = settings.engine !== '--';
    return {
        gear: gear.gear, shift: gear.shift, mode: gear.mode, step: gear.step, guidance, native, carplay, android,
        engineLabel: engine ? 'ENGINE' : 'FES',
        engine: engine ? settings.engine : (state && state.value) || '--',
        steering: settings.steering, suspension: settings.suspension,
    };
}

function definitions() {
    return sources.concat(services);
}

module.exports = { sources, definitions, step, enumName, route, gearInfo, setup, snapshot };
