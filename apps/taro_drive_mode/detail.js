'use strict';

const { Canvas } = require('./kit/canvas');
const { addModes } = require('./drive_mode');
const { plan, sprites } = require('./gear');

// MAP-local coordinates. Keep these boxes independent of the gauge mask.
// X4M is a plain type sample, not an OEM logo.
const blocks = {
    logo: { x: 394, y: 72, w: 300, h: 44, size: 39, align: 'center', text: 'X4M' },
};

function raster(box) {
    const cv = new Canvas(box.w, box.h);
    cv.text(box.w / 2, box.h / 2, box.text, box.size, '#f3f5fc', { align: box.align, font: 'bold', literal: true });
    return Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.byteLength);
}

// One CDS sample and one flash phase per app. Only active, flashing
// surfaces join the clock, so neither previews nor hidden targets tick.
class ShiftLights {
    constructor(settings) {
        this.settings = settings;
        this.rpm = null;
        this.mode = 'Unknown';
        this.clients = new Set();
        this.timer = null;
        this.phase = 'red';
        this.stage = null;
    }

    calculate() {
        const rpm = this.rpm;
        if (!Number.isFinite(rpm)) return null;
        const gate = this.mode === 'P' ? 'P' :
            this.mode === 'M' || this.mode === 'Paddle' ? 'Manual' :
                this.mode === 'D' || this.mode === 'S' ? 'Auto' : null;
        if (!gate || !this.settings.get('clusterShift' + gate)) return null;
        const start = this.settings.get('clusterShiftStart');
        const red = this.settings.get('clusterShiftRed');
        const flash = this.settings.get('clusterShiftFlash');
        if (!(start < red && red < flash && rpm >= start)) return null;
        if (rpm >= flash) return 'flash';
        if (rpm >= red) return 'red';
        return Math.floor(9 * (rpm - start) / (red - start));
    }

    sample(rpm, mode) {
        this.rpm = rpm;
        this.mode = mode;
        const next = this.calculate();
        if (this.stage === next) return false;
        this.stage = next;
        return true;
    }

    output(prefix) {
        if (this.settings.get(prefix + 'ShiftPreview')) return 0;
        return this.settings.get(prefix + 'ShiftEnabled') ? this.stage : null;
    }

    leave(strip) {
        if (!this.clients.delete(strip) || this.clients.size) return;
        clearInterval(this.timer);
        this.timer = null;
        this.phase = 'red';
    }

    join(strip) {
        this.clients.add(strip);
        const interval = this.settings.get('clusterShiftInterval');
        if (this.timer && this.interval === interval) return;
        if (this.timer) clearInterval(this.timer);
        this.interval = interval;
        this.timer = setInterval(() => {
            this.phase = this.phase === 'red' ? 0 : 'red';
            for (const client of this.clients) client.lightFrame(client.renderer, this.phase);
        }, interval);
    }
}

class ImageLayers {
    constructor(target, settings, lights) {
        this.target = target;
        lights[target] = this;
        this.settings = settings;
        this.lights = lights;
        this.layers = new Map();
        this.sprites = null;
        this.light = null;
    }

    owns(ref) {
        for (const layer of this.layers.values()) if (ref === layer.ref) return true;
        return false;
    }

    reclaim(cr) {
        for (const [id, cached] of this.layers) {
            if (cached.visible || id === 'shift_light_red' || id === 'shift_light_0' ||
                id === 'shift_light_hud_red' || id === 'shift_light_hud_0') continue;
            cr.drop(cached.ref);
            this.layers.delete(id);
            return true;
        }
        return false;
    }

    reserve(cr) {
        const other = this.lights[this.target === 'map' ? 'hud' : 'map'];
        // The BENCH limit is 32 total, including the independent HUD line.
        // Prefer a hidden non-light layer from our own connection.
        if (this.layers.size + (other ? other.layers.size : 0) < 31 &&
            (this.target !== 'map' || this.layers.size < 30)) return true;
        if (this.reclaim(cr)) return true;
        return !!(other && other.connection && other.reclaim(other.connection));
    }

    // Ordinary image layers have no UV rectangle. Keep a ref per used
    // sprite so switching back costs only visibility/geometry commands.
    show(cr, key, box, src, token) {
        this.connection = cr;
        let layer = this.layers.get(key);
        if (!layer) {
            if (!this.reserve(cr)) return false;
            const ref = cr.image({
                target: this.target, klass: this.target === 'hud' ? 'ambient' : 'overlay',
                z: key === 'background' ? -1000 : -999, opacity: box.opacity,
                x: box.x, y: box.y, w: box.w, h: box.h, iw: src.iw, ih: src.ih,
                exclusive: false, contend: false, yield: true, guide_hold: false,
            });
            if (!ref) return false;
            layer = { ref, visible: true, x: box.x, y: box.y, w: box.w, h: box.h, opacity: box.opacity };
            this.layers.set(key, layer);
        } else {
            let change;
            for (const prop of ['x', 'y', 'w', 'h', 'opacity']) {
                if (layer[prop] === box[prop]) continue;
                if (!change) change = {};
                layer[prop] = change[prop] = box[prop];
            }
            if (!layer.visible) {
                if (!change) change = {};
                layer.visible = change.visible = true;
            }
            if (change) cr.set(layer.ref, change);
        }
        if (layer.token === token) return true;
        if (!cr.pixels(layer.ref, null, src.rgba)) return false;
        layer.token = token;
        return true;
    }

    hideLight(cr) {
        if (!this.light) return;
        const layer = this.layers.get(this.light);
        if (layer && layer.visible) {
            cr.set(layer.ref, { visible: false });
            layer.visible = false;
        }
        this.light = null;
    }

    lightFrame(cr, stage) {
        const key = (this.target === 'hud' ? 'shift_light_hud_' : 'shift_light_') + stage;
        if (this.light === key && this.lightBox === this.lightLayout) return;
        const image = this.sprites[key];
        // Queue the new image before hiding the previous one. Never
        // manufacture a blank phase between red and the stage-zero border.
        if (!image || !this.show(cr, key, this.lightLayout, image, key)) {
            const failed = this.layers.get(key);
            if (failed) cr.drop(failed.ref);
            this.layers.delete(key);
            return this.stopLight(cr);
        }
        if (this.light !== key) this.hideLight(cr);
        this.lightBox = this.lightLayout;
        this.light = key;
    }

    stopLight(cr) {
        this.lights.leave(this);
        this.renderer = null;
        this.hideLight(cr);
        this.lightBox = null;
    }

    displayLight(cr, stage) {
        if (stage === null) return this.stopLight(cr);
        if (stage === 'flash') {
            this.renderer = cr;
            this.lights.join(this);
            this.lightFrame(cr, this.lights.phase);
        } else {
            this.lights.leave(this);
            this.renderer = null;
            this.lightFrame(cr, stage);
        }
    }

    drop(cr) {
        this.stopLight(cr);
        for (const item of this.layers.values()) cr.drop(item.ref);
        this.layers.clear();
        this.connection = null;
    }
}

class Detail extends ImageLayers {
    constructor(settings, log, lights) {
        super('map', settings, lights);
        this.log = log;
        this.active = new Set();
    }

    background(cr, compact) {
        const src = this.sprites.background;
        const get = (field) => this.settings.get('clusterBackground' + field);
        const enabled = !compact && src && get('Enabled') && get('Opacity') > 0;
        const layer = this.layers.get('background');
        if (!enabled) {
            if (layer && layer.visible) {
                cr.set(layer.ref, { visible: false });
                layer.visible = false;
            }
            return;
        }
        // Fit inside the requested box without stretching the source.
        const scale = Math.min(get('Width') / src.iw, get('Height') / src.ih);
        const box = { x: get('X'), y: get('Y'), w: Math.max(1, Math.round(src.iw * scale)),
            h: Math.max(1, Math.round(src.ih * scale)), opacity: get('Opacity') / 100 };
        if (!this.show(cr, 'background', box, src, 'background')) {
            const failed = this.layers.get('background');
            if (failed) cr.drop(failed.ref);
            this.layers.delete('background');
        }
    }

    changed(view, engine, compact) {
        const old = this.previous;
        if (old && this.engine === engine && this.flap === view.flap && old.flapPreview === view.flapPreview && (compact || (old.mode === view.mode && old.gear === view.gear && old.step === view.step))) return false;
        this.flap = view.flap;
        this.previous = view;
        this.engine = engine;
        return true;
    }

    updateLight(cr) {
        const stage = this.lights.output('cluster');
        if (stage === null || !this.sprites || !this.sprites.shift_light_red) return this.stopLight(cr);
        if (!this.lightLayout) {
            const scale = this.settings.get('clusterShiftScale') / 100;
            const image = this.sprites.shift_light_red;
            const w = Math.round(image.iw * scale), h = Math.round(image.ih * scale);
            const cx = this.settings.get('clusterShiftX') + (this.settings.get('clusterGearGroupX') || 0);
            const cy = this.settings.get('clusterShiftY') + (this.settings.get('clusterGearGroupY') || 0);
            this.lightLayout = { x: cx - Math.round(w / 2),
                y: cy - Math.round(h / 2), w, h, opacity: 1 };
        }
        this.displayLight(cr, stage);
    }

    draw(cr, view, engine, compact) {
        if (!this.sprites) {
            try { this.sprites = sprites(); }
            catch (err) {
                this.log.warn('MAP gear: ' + err);
                this.sprites = {};
            }
        }
        if (this.sprites.bar && this.changed(view, engine, compact)) {
            this.background(cr, compact);
            const next = compact ? new Map() : plan(view, this.sprites, this.settings);
            addModes(next, this.sprites, this.settings, engine, compact);
            const testing = view.flapPreview === 1 || view.flapPreview === 0.5;
            const alpha = testing ? view.flapPreview : view.flap === 'OPEN' ? 1 : view.flap === 'OEM' ? 0.5 : 0;
            if (alpha && this.sprites.exhaust) {
                const spec = (axis) => this.settings.get('clusterExhaust' + axis);
                const icon = this.sprites.exhaust;
                const w = spec('Width'), h = Math.round(w * icon.ih / icon.iw);
                const x = spec('X'), y = spec('Y');
                const overlaps = Array.from(next.values()).some((r) =>
                    r.x < x + w && r.x + r.w > x && r.y < y + h && r.y + r.h > y);
                // The PNG has transparent top and bottom borders. Check the
                // actual ink against the original lower-strip limit.
                const bottom = y + Math.ceil(icon.ink.bottom * h / icon.ih);
                if (!overlaps && x >= 0 && x + w <= 790 && y >= 0 && y + h <= 480 && bottom <= 460) {
                    if (testing) {
                        const tag = { x: x + Math.round(w / 2) - 28, y: y + h - 18, w: 56, h: 18, opacity: 1 };
                        const hit = Array.from(next.values()).some((r) => r.x < tag.x + tag.w &&
                            r.x + r.w > tag.x && r.y < tag.y + tag.h && r.y + r.h > tag.y);
                        if (!hit && tag.x + tag.w <= 790) next.set('flapTest', tag);
                    }
                    if (!testing || next.has('flapTest')) next.set('exhaust', { x, y, w, h, opacity: alpha });
                }
            }
            for (const key of this.active) {
                if (next.has(key)) continue;
                const layer = this.layers.get(key);
                cr.set(layer.ref, { visible: false });
                layer.visible = false;
                // Reclaim the least recently hidden ref before a digit just
                // removed by an automatic/manual transition.
                this.layers.delete(key);
                this.layers.set(key, layer);
            }
            this.active.clear();
            for (const [key, rect] of next) {
                if (key === 'flapTest' && !this.sprites.flapTest) {
                    this.sprites.flapTest = { iw: 56, ih: 18, rgba: raster({ w: 56, h: 18, size: 16, text: 'TEST' }) };
                }
                if (key === 'exhaust' && testing && !this.active.has('flapTest')) continue;
                if (!this.show(cr, key, rect, this.sprites[rect.asset || key], key)) {
                    // A missing optional overlay cannot tear down the compact mode.
                    if (key === 'exhaust' || key === 'flapTest') {
                        const icon = this.layers.get(key);
                        if (icon) cr.drop(icon.ref);
                        this.layers.delete(key);
                        continue;
                    }
                    return this.drop(cr);
                }
                this.active.add(key);
            }
        }
        if (!compact && !this.layers.has('logo')) {
            const box = blocks.logo;
            if (!this.logo) this.logo = { iw: box.w, ih: box.h, rgba: raster(box) };
            if (!this.show(cr, 'logo', Object.assign({ opacity: 1 }, box), this.logo, 'logo')) return this.drop(cr);
        }
        if (compact) this.stopLight(cr);
        else this.updateLight(cr);
    }

    drop(cr) {
        super.drop(cr);
        this.active.clear();
        this.previous = null;
    }

    dispose() {
        this.sprites = null;
        this.logo = null;
    }
}

module.exports = { blocks, Detail, ShiftLights, ImageLayers };
