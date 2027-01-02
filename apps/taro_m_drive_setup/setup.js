'use strict';

const wire = require('./wire');

// UI order and codes on the status side. These are not button row numbers.
const rows = {
    mode: [[7, 'ECO PRO'], [9, 'ECO INDIVIDUAL'], [4, 'COMFORT'],
        [1, 'SPORT'], [2, 'SPORT PLUS'], [3, 'SPORT INDIVIDUAL']],
    engine: [[1, 'COMFORT'], [2, 'SPORT'], [3, 'SPORT PLUS']],
    steering: [[1, 'COMFORT'], [2, 'SPORT']],
    suspension: [[1, 'COMFORT'], [2, 'SPORT']],
    logic: [[1, '1'], [2, '2'], [3, '3']]
};
const sources = { mode: 'mode', engine: 'strategy', steering: 'dynamics', suspension: 'dynamics', logic: 'gearbox', program: 'gearbox' };
const writes = { mode: 'mode', engine: 'engine', steering: 'chassis', suspension: 'chassis', logic: 'logic' };
const bases = { mode: wire.modeBase, engine: wire.engineBase, chassis: wire.chassisBase, logic: wire.logicBase };

function decode(key, raw) {
    if (raw && typeof raw === 'object') raw = raw.name === undefined ? raw.value : raw.name;
    const codes = wire.names[key];
    for (const code of Object.keys(codes)) {
        if (codes[code] === raw || Number(code) === raw || code === raw) return Number(code);
    }
    return null;
}

function read(samples, key) {
    const data = samples[sources[key] || key];
    return data && typeof data === 'object' ? decode(key, data[wire.members[key]]) : null;
}

function current(samples) {
    const values = {};
    for (const k of Object.keys(rows)) values[k] = read(samples, k);
    const program = read(samples, 'program');
    const gear = read(samples, 'position');
    values.position = gear ? wire.names.position[gear] : '';
    // Blank is also emitted in P/R/N. Require the actual forward position for D.
    values.program = '';
    if (values.position === 'D') {
        if (program === 0) values.program = 'D';
        if (program === 1) values.program = 'S';
        if (program === 2) values.program = 'M';
    }
    const control = read(samples, 'control');
    // M Setup readback and the live gearbox display have different encodings.
    values.control = control === null ? null : [1, 2, 4].indexOf(control & 7) + 1;
    return values;
}

function label(key, value) {
    const choice = rows[key].find(pair => pair[0] === value);
    return choice ? choice[1] : '--';
}

function request(key, value, program, state) {
    if (!Object.prototype.hasOwnProperty.call(rows, key) || !rows[key].some(pair => pair[0] === value)) return null;
    const dl = key === 'logic';
    // One live stage setter, with no program selector or M1/M2 index.
    if (dl && ((program !== 'D' && program !== 'S') || state.program !== program)) return null;
    const kind = writes[key];
    const data = Object.assign({}, bases[kind]);
    data[wire.commands[key]] = dl ? wire.programs[value] : wire.names[key][value];
    return { service: dl ? 'md' : 'fes', field: wire.setters[kind], data };
}

module.exports = { rows, sources, current, request, label };
