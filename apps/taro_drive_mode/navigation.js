'use strict';

// Domain. Never infer guidance from a projection session, provider, arrow
// image, GPS, camera distance or phone attachment.
function parseRoute(value, id) {
    if (id === 'CP' || id === 'AA') {
        if (typeof value !== 'boolean') return 'Unknown';
        return value ? 'Active' : 'Idle';
    }
    if (value && typeof value === 'object') value = value.name === undefined ? value.value : value.name;
    if (value === 'ACTIVE' || value === 2 || value === '2') return 'Active';
    if (value === 'INACTIVE' || value === 0 || value === '0') return 'Idle';
    return 'Unknown';
}

function navigation(fields) {
    // Projected guidance can be active while native guidance remains idle.
    // A missing provider never creates a route. Only three explicit idle
    // samples prove Idle; Unknown keeps the user's normal startup layout.
    const states = [fields.NAV.normalized, fields.CP.normalized, fields.AA.normalized];
    const active = states.includes('Active');
    const idle = states.every((value) => value === 'Idle');
    return { routeStatus: active ? 'Active' : idle ? 'Idle' : 'Unknown' };
}

module.exports = { parseRoute, navigation };
