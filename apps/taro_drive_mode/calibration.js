'use strict';

// The Kit persists private underscore keys across Reset. Persist just the
// origins, never vehicle data. Each subsequent launch reuses the same grid.
const marker = '_taroOrigins1';
// Bound edits from damaged profiles before constructing RHMI row values.
// Even a signed offset plus the full panel must remain a small integer.
const validPixel = (n) => Number.isSafeInteger(n) && Math.abs(n) <= 100000;

function adjustable(item) {
    // The V2 strip uses the full fixed range, independent of its saved position.
    if (item.key === 'clusterBackgroundV2Y') return false;
    return item.type === 'number' && /^(cluster|hud).*?[XY]$/.test(item.key) &&
        item.key !== 'clusterX' && item.key !== 'clusterY' && item.group !== 'HUD Box' && !item.key.startsWith('hudTbt');
}

function install(settings, schema, cameraAxis) {
    const saved = settings.get(marker);
    const origins = Object.assign({}, saved);
    let changed = false;
    for (const item of schema) {
        if (!adjustable(item)) continue;
        const key = item.key;
        const automatic = /^clusterCamera[XY]$/.test(key);
        if (!validPixel(origins[key])) {
            const current = settings.get(key);
            origins[key] = validPixel(current) ? current : item.default;
            if (automatic && origins[key] === 0) origins[key] = cameraAxis(key).current;
            changed = true;
        }
        const base = origins[key];
        item.factory = item.factory === undefined ? item.default : item.factory;
        const steps = Array.from({ length: 101 }, (_, i) => base - 50 + i);
        // Zero follows the shift anchor for legacy MAP camera profiles.
        if (automatic && !steps.includes(0)) steps.unshift(0);
        if (item.sheetSteps) item.sheetSteps = steps;
        item.steps = steps;
        item.default = base;
        item.origin = base;
        const target = settings.item(key);
        if (target && target !== item) Object.assign(target, item);
    }
    if (changed) settings.set(marker, origins, 'app');
}

// ID7 row labels are compiled from app.json, while actions read Settings.
// Only a migrated profile in native fallback needs its labels rewritten.
// Serial writes keep at most one pending RHMI call. Abort on page change.
async function labels(ui, fields) {
    if (ui.id8) return;
    for (const item of fields) {
        if (item.hidden || !adjustable(item) || item.factory === item.origin) continue;
        const name = 'SET_' + item.key.toUpperCase();
        for (let row = 0; row < item.steps.length; row++) {
            if (!ui.isVisible('POSITION')) return;
            await ui.text(name, String(item.steps[row]) + (item.unit ? ' ' + item.unit : ''), row, 'ItemText');
        }
    }
}

function order(items) {
    const top = [], rest = [];
    for (const item of items) {
        const enabled = item.type === 'bool' && (/Enabled$/.test(item.key) ||
            ['hud', 'cluster', 'clusterDetail', 'clusterIcon'].includes(item.key));
        (enabled ? top : rest).push(item);
    }
    return top.concat(rest);
}

module.exports = { labels, marker, adjustable, install, order };
