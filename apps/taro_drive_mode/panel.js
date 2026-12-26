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

const width = 51, height = 49;
const panel = layout.panel;
const viewport = panel.size.split('x').map(Number);
const [left, top, right, bottom] = panel.bounds;
function position(settings) {
    function axis(key, origin, min, max) {
        const n = settings.get(key);
        return Number.isInteger(n) && n >= min && n <= max ? n : origin;
    }
    return {
        x: axis('clusterX', panel.x, Math.max(left, 0), Math.min(right, viewport[0]) - width),
        y: axis('clusterY', panel.y, Math.max(top, 0), Math.min(bottom, viewport[1]) - height),
    };
}

// Kit's JSON reader cannot return raw binary entries. Use the same pack
// header and per-file deflate index, with one read and no open file handles.
function loadIcons() {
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
        super('panel', log);
        this.point = position(settings);
        try { this.cache = loadIcons(); }
        catch (err) { log.warn('Panel icons: ' + err); }
    }

    update(settings, state) {
        const next = position(settings);
        const moved = this.point.x !== next.x || this.point.y !== next.y;
        this.point = next;
        const name = panel.visible && this.cache && state && state.quality === 'valid' && icons[state.name];
        const previous = this.ref;
        this.show(name || null);
        if (moved && previous && previous === this.ref) this.client.set(this.ref, next);
    }

    draw() {
        const cr = this.client;
        const target = String(cr.targets || '').split(',').find((s) => s.split(':')[0] === 'panel');
        if (target !== 'panel:' + panel.size && !(cr.backend === 'bench' && target === 'panel')) {
            this.log.warn('Unsupported panel viewport: ' + target);
            return this.drop();
        }
        if (!this.ref) {
            this.ref = cr.image({
                target: 'panel', klass: 'ambient', z: -1000, opacity: 1,
                x: this.point.x, y: this.point.y, w: width, h: height, iw: width, ih: height,
                exclusive: false, contend: false, yield: true, guide_hold: false,
            });
        }
        if (this.ref && !cr.pixels(this.ref, null, this.cache.get(this.value))) this.drop();
    }

    dispose() {
        this.close();
        if (this.cache) this.cache.clear();
    }
}

module.exports = { Panel, icons, position, loadIcons };
