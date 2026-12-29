'use strict';

// Domain. Never infer guidance from a projection session, provider, arrow
// image, GPS, camera distance or phone attachment.
function parseRoute(value) {
    if (value && typeof value === 'object') value = value.name === undefined ? value.value : value.name;
    if (value === 'ACTIVE' || value === 2 || value === '2') return 'Active';
    if (value === 'INACTIVE' || value === 0 || value === '0') return 'Idle';
    return 'Unknown';
}

function navigation(fields) {
    return { routeStatus: fields.NAV.normalized };
}

module.exports = { parseRoute, navigation };
