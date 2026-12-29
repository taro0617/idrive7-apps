'use strict';

const openPack = require('./binary');
const { Widget } = require('./widget');
const { layout } = require('./layout');

const { mapView, icons } = require('./presentation');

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

const { Detail, ShiftLights } = require('./detail');

class Panel extends Widget {
    constructor(log, settings, lights) {
        super('map', log, settings);
        this.lights = lights || new ShiftLights(settings);
        this.detail = new Detail(settings, log, this.lights);
    }

    pauseLight() {
        this.detail.hideCamera();
        this.detail.stopLight(this.client);
    }

    render(on, state, view) {
        this.view = view;
        this.lights.sample(this.lights.rpm, view.mode);
        const { value, engine } = mapView(on, state, view, this.settings, this.lights);
        if (value !== this.value && this.value) this.drop();
        this.engine = engine;
        if (value !== this.value) this.update(value && { quality: 'valid', name: value });
        else if (value && this.client && this.client.ready && !this.blocked) this.draw();
        else if (!value && !on) this.close();
    }

    setRpm(rpm) {
        if (this.lights.sample(rpm, this.lights.mode)) this.refreshLight();
    }

    adjustLight() {
        this.lights.sample(this.lights.rpm, this.lights.mode);
        this.detail.lightLayout = null;
        this.refreshLight();
    }

    refreshLight() {
        if (this.value === 'detail' && this.client && this.client.ready && !this.blocked) {
            this.detail.updateLight(this.client);
        }
    }

    reposition() {
        this.detail.previous = null;
        this.detail.lightLayout = null;
        this.present();
    }

    hasImage() { return this.detail.active.size > 0 || !!(this.detail.camera && this.detail.camera.visible); }

    owns(ref) { return super.owns(ref) || this.detail.owns(ref); }

    draw() {
        if (!this.supports(this.client)) return this.drop();
        if (this.value === 'camera') return this.detail.updateLight(this.client, true);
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
