'use strict';

const { Widget } = require('./widget');
const { layout, coordinate } = require('./layout');
const { icons } = require('./panel');
const { ImageLayers, ShiftLights } = require('./detail');
const openPack = require('./binary');

// Most frequent fully opaque RGB in the original Eco and Sport tiles.
// A 1x1 straight-alpha texel fills the image quad at the requested size.
class Hud extends Widget {
    constructor(log, settings, lights) {
        super('hud', log, settings);
        this.iw = this.ih = 1;
        this.cache = new Map();
        this.lights = lights || new ShiftLights(settings);
        this.strip = new ImageLayers('hud', settings, this.lights);
        this.frame = null;
        this.bar = null;
    }

    visual(name) {
        let color;
        switch (icons[name]) {
        case 'eco': color = '00a6e8ff'; break;
        case 'sport':
        case 'sport_plus':
        case 'sport_individual': color = 'd51000ff'; break;
        default: return null;
        }
        if (!this.cache.has(color)) this.cache.set(color, Buffer.from(color, 'hex'));
        return color;
    }

    update(state) {
        const color = state && state.quality === 'valid' ? this.visual(state.name) : null;
        this.render(color, this.frame);
    }

    render(color, stage) {
        const old = this.bar, previous = this.frame;
        this.bar = color;
        this.frame = stage;
        const next = color || (stage !== null ? 'shift' : null);
        if (this.value !== next) return this.setVisual(next);
        if (old !== color || previous !== stage) this.present();
    }

    setFrame(stage) {
        if (this.frame !== stage) return this.render(this.bar, stage);
        const cameras = this.lights.cameras;
        if (stage !== null && cameras && (this.lastCamera !== cameras.get('hud') ||
            this.cameraRevision !== cameras.revision)) this.present();
    }

    loadStrip() {
        const read = openPack('gear');
        const sizes = JSON.parse(read('sizes.json').toString('utf8'));
        const sprites = {};
        for (const part of Object.keys(sizes)) {
            if (part.indexOf('shift_light_hud_') !== 0) continue;
            const rgba = read(part + '.rgba');
            if (rgba.length !== 402 * 35 * 4) throw new Error('Bad HUD sprite: ' + part);
            sprites[part] = { iw: 402, ih: 35, rgba };
        }
        return sprites;
    }

    placeLight() {
        const scale = this.settings.get('hudShiftScale') / 100;
        const w = Math.round(402 * scale), h = Math.round(35 * scale);
        const box = layout.hud.window;
        const cx = this.settings.get('hudShiftX'), cy = this.settings.get('hudShiftY');
        // Local centre anchor. Keep the whole scaled image in the visible
        // window. Below the top strip only the right lane clears HUD_BMW.
        const x = box.x + Math.max(0, Math.min(box.width - w, cx - Math.round(w / 2)));
        const bottom = x < 350 ? 235 : box.y + box.height;
        const y = Math.max(box.y, Math.min(bottom - h, box.y + cy - Math.round(h / 2)));
        this.strip.lightLayout = {
            x, y,
            w, h, opacity: 1,
        };
    }

    pauseLight() { this.strip.hideCamera(); this.strip.stopLight(this.client); }
    owns(ref) { return super.owns(ref) || this.strip.owns(ref); }
    hasImage() { return !!this.ref || !!this.strip.light || !!(this.strip.camera && this.strip.camera.visible); }

    draw() {
        const cr = this.client;
        if (!this.supports(cr)) return this.drop();
        if (this.bar && (!this.ref || this.lastBar !== this.bar)) {
            super.draw();
            this.lastBar = this.bar;
        } else if (!this.bar && this.ref) super.drop();
        if (this.frame === null) return this.pauseLight();
        if (this.lastOutput !== this.frame) {
            if (this.frame === 'camera' || this.lastOutput === 'camera') this.trace('overlay ' + this.frame);
            this.lastOutput = this.frame;
        }
        const cameras = this.lights.cameras;
        this.lastCamera = cameras && cameras.get('hud');
        this.cameraRevision = cameras && cameras.revision;
        if (this.lastCamera && !this.strip.lightLayout) this.placeLight();
        if (this.lastCamera) this.strip.drawCamera(cr);
        else this.strip.hideCamera();
        if (this.frame === 'camera') return this.strip.stopLight(cr);
        if (!this.strip.sprites) {
            try { this.strip.sprites = this.loadStrip(); }
            catch (e) {
                this.log.warn('HUD Shift Light: ' + e);
                this.strip.sprites = {};
            }
        }
        if (!this.strip.sprites.shift_light_hud_red) {
            if (this.lights.cameras) this.lights.cameras.note('hud shift layer', 'missing pack');
            return this.strip.stopLight(cr);
        }
        if (!this.strip.lightLayout) this.placeLight();
        this.strip.displayLight(cr, this.frame);
    }

    drop() {
        if (this.client) this.strip.drop(this.client);
        super.drop();
    }

    dispose() {
        super.dispose();
        this.strip.sprites = null;
    }

    // cluster-render expects target pixels. Both image() and set() go
    // through these accessors, always starting from the saved local values.
    x() { return layout.hud.window.x + super.x(); }
    y() { return layout.hud.window.y + super.y(); }
    height() { return coordinate(this.settings, 'hudThickness'); }
}

module.exports = { Hud };
