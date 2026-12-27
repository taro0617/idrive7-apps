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
        try { this.cache = loadIcons(); }
        catch (err) { log.warn('MAP icons: ' + err); }
    }

    render(on, state, view) {
        const requested = on && this.settings.get('clusterDetail') === true;
        const idle = view.guidance === 'Idle';
        const allowed = requested && idle;
        const compact = on && this.settings.get('clusterIcon') !== false &&
            (!requested || this.settings.get('clusterAuto') !== false || view.guidance === 'Unknown');
        this.view = view;
        if (allowed) {
            if (this.value !== 'detail') {
                super.drop();
                this.update({ quality: 'valid', name: 'detail' });
            } else if (this.client && this.client.ready) this.draw();
        } else {
            if (this.value === 'detail') this.drop();
            this.update(compact ? state : null);
        }
    }

    reposition() {
        this.detail.previous = null;
        if (this.value === 'detail' && this.client && this.client.ready) this.draw();
    }

    x() { return layout.map.x; }
    y() { return layout.map.y; }

    owns(ref) { return super.owns(ref) || this.detail.owns(ref); }

    draw() {
        if (this.value !== 'detail') return super.draw();
        if (!this.supports(this.client)) return this.drop();
        this.detail.draw(this.client, this.view);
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

    visual(name) {
        if (name === 'detail') return 'detail';
        return (this.cache && icons[name]) || null;
    }
}

module.exports = { Panel, icons, loadIcons };
