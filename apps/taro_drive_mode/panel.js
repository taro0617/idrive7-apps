'use strict';

const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const pack = require('./kit/pack');
const { Widget } = require('./widget');
const { layout } = require('./layout');

const icons = Object.freeze({
    COMFORT: 'comfort', COMFORT_PLUS: 'comfort', COMFORT_INDIVIDUAL: 'comfort',
    ECO_PRO_EFFICIENT: 'eco', ECO_PRO_PLUS: 'eco', ECO_PRO_INDIVIDUAL: 'eco',
    SPORT_DYNAMIC: 'sport', SPORT_EXPERT: 'sport_plus', SPORT_INDIVIDUAL: 'sport_individual',
    PHEV_SPORT_STANDARD: 'sport', PHEV_SPORT_PLUS: 'sport_plus', PHEV_SPORT_INDIVIDUAL: 'sport_individual',
    PHEV_HYBRID_ECO: 'eco', PHEV_HYBRID_COMFORT: 'comfort',
});

// Kit's JSON reader cannot return raw binary entries. Use the same pack
// header and per-file deflate index, with one read and no open file handles.
function loadIcons() {
    const { width, height } = layout.panel;
    const file = fs.readFileSync(path.join(__dirname, 'panel_icons.pack'));
    if (file.toString('latin1', 0, 8) !== pack.MAGIC) throw new Error('Invalid panel icon pack');
    const base = 12 + file.readUInt32LE(8);
    const index = JSON.parse(zlib.inflateRawSync(file.slice(12, base)).toString('utf8'));
    const cache = new Map();
    new Set(Object.values(icons)).forEach((name) => {
        const rel = name + '.rgba';
        const entry = index.files[rel];
        if (!entry) throw new Error('Missing ' + rel);
        const offset = base + entry[0];
        const bytes = zlib.inflateRawSync(file.slice(offset, offset + entry[1]));
        if (bytes.length !== width * height * 4) throw new Error('Bad length: ' + rel);
        cache.set(name, bytes);
    });
    return cache;
}

class Panel extends Widget {
    constructor(log, settings) {
        super('panel', log, settings);
        try { this.cache = loadIcons(); }
        catch (err) { log.warn('Panel icons: ' + err); }
    }

    visual(name) {
        return (this.cache && icons[name]) || null;
    }
}

module.exports = { Panel, icons, loadIcons };
