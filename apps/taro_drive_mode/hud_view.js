'use strict';

// Local HU catalog: the selector is independent of the sport display and FES.
const member = 'statusSelectionRadiobuttonHUD';
const codes = {
    "BEDIENUNG_RADIOBUTTON_ALL_ON": 1,
    "BEDIENUNG_RADIOBUTTON_BERUHIGTER_MODUS": 0,
    "BEDIENUNG_RADIOBUTTON_INDIVIDUAL": 2,
    "BEDIENUNG_RADIOBUTTON_M_ANSICHT": 3,
    "KEINE_AENDERUNG": 6,
    "SIGNAL_UNBEFUELLT": 7
};

function selection(payload) {
    const item = payload && payload[member];
    const raw = item && typeof item === 'object' ? (item.name == null ? item.value : item.name) : item;
    if (Number.isInteger(raw)) return raw;
    if (typeof raw !== 'string') return null;
    if (/^[0-7]$/.test(raw)) return Number(raw);
    return Object.prototype.hasOwnProperty.call(codes, raw) ? codes[raw] : null;
}

function view(code) {
    if (code === 3) return 'M';
    if (code === 0 || code === 1 || code === 2) return 'Standard';
    return 'Unknown';
}

module.exports = { selection, view, member };
