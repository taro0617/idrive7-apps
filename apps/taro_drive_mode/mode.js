'use strict';

// Reference enum names and evidence: docs/INTERFACES.md §3.1. Never group a variant by colour.
const modes = [
    [1, 'SPORT_DYNAMIC', 'SPORT'],
    [2, 'SPORT_EXPERT', 'SPORT+'],
    [3, 'SPORT_INDIVIDUAL', 'SPORT INDIVIDUAL'],
    [4, 'COMFORT', 'COMFORT'],
    [5, 'COMFORT_PLUS', 'COMFORT+'],
    [6, 'COMFORT_INDIVIDUAL', 'COMFORT INDIVIDUAL'],
    [7, 'ECO_PRO_EFFICIENT', 'ECO PRO'],
    [8, 'ECO_PRO_PLUS', 'ECO PRO+'],
    [9, 'ECO_PRO_INDIVIDUAL', 'ECO PRO INDIVIDUAL'],
    [10, 'ADAPTIVE', 'ADAPTIVE'],
    [15, 'PHEV_SPORT_STANDARD', 'PHEV SPORT'],
    [16, 'PHEV_SPORT_INDIVIDUAL', 'PHEV SPORT INDIVIDUAL'],
    [17, 'PHEV_HYBRID_STANDARD', 'HYBRID'],
    [18, 'PHEV_HYBRID_ECO', 'HYBRID ECO'],
    [19, 'PHEV_HYBRID_COMFORT', 'HYBRID COMFORT'],
    [20, 'PHEV_ELECTRIC_STANDARD', 'ELECTRIC'],
    [21, 'PHEV_ELECTRIC_INDIVIDUAL', 'ELECTRIC INDIVIDUAL'],
    [22, 'PHEV_BATTERYCONTROL', 'BATTERY CONTROL'],
    [23, 'PHEV_SPORT_PLUS', 'PHEV SPORT+'],
    [28, 'BOOST', 'BOOST'],
];
const names = new Map();
modes.forEach(([code, name, label]) => {
    const mode = { code, name, label };
    names.set(code, mode);
    names.set(name, mode);
    // PHEV-only variants must retain their exact source, even for shared labels.
    if (code <= 10) {
        names.set(label, mode);
        names.set(label.replace(/ /g, '_'), mode);
    }
});

function decode(raw) {
    if (raw && typeof raw === 'object') raw = raw.name === undefined ? raw.value : raw.name;
    let key = raw;
    if (typeof raw === 'string') {
        key = raw.trim().toUpperCase();
        if (/^[0-9]+$/.test(key)) key = Number(key);
    }
    const mode = names.get(key);
    return { raw, code: mode ? mode.code : null, name: mode ? mode.name : null,
        value: mode ? mode.label : null, quality: mode ? 'valid' : 'unknown' };
}

module.exports = { decode, iface: 'de.bmw.infotainment.drivingexcitement.FES',
    field: 'statusFESVehicleDynamicSwitchHMI', member: 'actualValueModeDrivingExperience' };
