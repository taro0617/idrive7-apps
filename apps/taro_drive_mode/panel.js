'use strict';

const openPack = require('./binary');
const { Widget } = require('./widget');
const { layout } = require('./layout');

const icons = Object.freeze({
    COMFORT: 'comfort', COMFORT_PLUS: 'comfort', COMFORT_INDIVIDUAL: 'comfort',
    ECO_PRO_EFFICIENT: 'eco', ECO_PRO_PLUS: 'eco', ECO_PRO_INDIVIDUAL: 'eco',
    SPORT_DYNAMIC: 'sport', SPORT_EXPERT: 'sport_plus', SPORT_INDIVIDUAL: 'sport_individual',
    PHEV_SPORT_STANDARD: 'sport', PHEV_SPORT_PLUS: 'sport_plus', PHEV_SPORT_INDIVIDUAL: 'sport_individual',
    PHEV_HYBRID_ECO: 'eco', PHEV_HYBRID_COMFORT: 'comfort',
});

function loadIcons() {
    const { width, height } = layout.panel;
    const read = openPack('panel_icons');
    const cache = new Map();
    new Set(Object.values(icons)).forEach((name) => {
        const rel = name + '.rgba';
        const bytes = read(rel);
        if (bytes.length !== width * height * 4) throw new Error('Bad length: ' + rel);
        cache.set(name, bytes);
    });
    return cache;
}

const { Detail } = require('./detail');

class Panel extends Widget {
    constructor(log, settings) {
        super('map', log, settings);
        this.detail = new Detail(settings, log);
    }

    render(on, state, view) {
        const requested = on && this.settings.get('clusterDetail') === true;
        const idle = view.guidance === 'Idle';
        const allowed = requested && idle;
        const compact = on && this.settings.get('clusterIcon') !== false &&
            (!requested || this.settings.get('clusterAuto') !== false || view.guidance === 'Unknown');
        this.view = view;
        const family = state && state.quality === 'valid' && icons[state.name];
        const engine = !family ? null : state.name === 'ECO_PRO_INDIVIDUAL' ? 'efficient_individual' :
            family === 'eco' ? 'efficient' : family === 'sport_plus' ? 'sportplus' : family;
        const value = allowed ? 'detail' : compact && engine ? 'compact' : null;
        if (value !== this.value && this.value) this.drop();
        this.engine = engine;
        if (value !== this.value) this.update(value && { quality: 'valid', name: value });
        else if (value && this.client && this.client.ready) this.draw();
    }

    reposition() {
        this.detail.previous = null;
        if (this.value && this.client && this.client.ready) this.draw();
    }

    owns(ref) { return super.owns(ref) || this.detail.owns(ref); }

    draw() {
        if (!this.supports(this.client)) return this.drop();
        this.detail.draw(this.client, this.view, this.engine, this.value === 'compact');
    }

    drop() {
        if (this.client) this.detail.drop(this.client);
        super.drop();
    }

    dispose() {
        super.dispose();
        this.detail.dispose();
        this.view = null;
    }

    visual(name) { return name; }
}

module.exports = { Panel, icons, loadIcons };
