'use strict';

const { Canvas } = require('./kit/canvas');
const { addModes } = require('./drive_mode');
const { plan, sprites } = require('./gear');
const { mapShiftLayout } = require('./layout');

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
        this.reason = 'RPM unavailable';
        if (!Number.isFinite(rpm)) return null;
        const gate = this.mode === 'P' ? 'P' :
            this.mode === 'M' || this.mode === 'Paddle' ? 'Manual' :
                this.mode === 'D' || this.mode === 'S' ? 'Auto' : null;
        if (!gate || !this.settings.get('clusterShift' + gate)) {
            this.reason = gate ? gate + ' disabled' : 'unknown or excluded program';
            return null;
        }
        // Test Mode substitutes thresholds without changing the saved RPMs.
        const test = this.settings.get('clusterShiftTest') === true;
        const start = test ? 500 : this.settings.get('clusterShiftStart');
        const red = test ? 1000 : this.settings.get('clusterShiftRed');
        const flash = test ? 1200 : this.settings.get('clusterShiftFlash');
        if (!(start < red && red < flash)) { this.reason = 'threshold order'; return null; }
        if (rpm < start) { this.reason = 'below start'; return null; }
        this.reason = 'active';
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

    display(prefix) {
        const stage = this.output(prefix);
        if (prefix === 'hud' && stage !== null) return stage;
        return this.cameras && this.cameras.get(prefix) ? 'camera' : stage;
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

function zOrder(key) {
    if (key === 'background') return -1000;
    if (key.startsWith('camera_bar_')) return -998;
    if (key.startsWith('camera_digits_')) return -996;
    if (key === 'camera_on' || key === 'camera_off') return -1000;
    if (key.startsWith('camera_')) return -997;
    return -999;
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
            if (this.camera && this.camera.visible && id.startsWith('camera_')) continue;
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
        // A fully warmed HUD (bar + two warning phases + DL + RPM) must
        // fit on the same connection. Only evict hidden cached refs.
        if (this.target === 'hud' && this.layers.size >= 7 && this.reclaim(cr)) return true;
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
            if (!this.reserve(cr)) {
                if (this.debug) this.debug.event('render.capacity', { target: this.target, key }, 'error');
                return false;
            }
            const ref = cr.image({
                target: this.target, klass: this.target === 'hud' ? 'ambient' : 'overlay',
                z: zOrder(key), opacity: box.opacity,
                x: box.x, y: box.y, w: box.w, h: box.h, iw: src.iw, ih: src.ih,
                exclusive: false, contend: false, yield: true, guide_hold: false,
            });
            if (!ref) {
                if (this.debug) this.debug.event('render.allocate', { target: this.target, key }, 'error');
                return false;
            }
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
            if (change) {
                cr.set(layer.ref, change);
                if (this.debug && this.debug.ready) require('./debug_events').layer(this.debug, this.target, key, box, 'set');
            }
        }
        if (layer.token === token) return true;
        const sent = cr.pixels(layer.ref, null, src.rgba);
        if (this.debug && this.debug.ready) require('./debug_events').layer(this.debug, this.target,
            box.asset || key, box, sent ? 'submitted' : 'failed');
        if (!sent) return false;
        layer.token = token;
        return true;
    }

    hideLight(cr) {
        if (!this.light) return;
        const layer = this.layers.get(this.light);
        if (layer && layer.visible) {
            cr.set(layer.ref, { visible: false });
            if (this.debug) this.debug.event('render.hide', { target: this.target, ref: layer.ref });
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
            if (this.lights.cameras) this.lights.cameras.note(this.target + ' shift layer', 'sprite or upload failed');
            const failed = this.layers.get(key);
            if (failed) cr.drop(failed.ref);
            this.layers.delete(key);
            return this.stopLight(cr);
        }
        if (this.lights.cameras) this.lights.cameras.note(this.target + ' shift layer', 'queued');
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

    hideCamera() {
        if (this.camera) this.camera.hide();
    }

    drawCamera(cr) {
        if (!this.camera) this.camera = new (require('./camera').Widget)(this);
        this.camera.draw(cr, this.lightLayout, this.lights.cameras.get(this.target === 'map' ? 'cluster' : 'hud'));
    }

    drop(cr) {
        this.hideCamera();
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
        const v2 = this.settings.get('clusterBackgroundImage') === 'V2';
        const key = v2 ? 'background_v2' : 'background';
        const src = this.sprites[key];
        const prefix = v2 ? 'clusterBackgroundV2' : 'clusterBackground';
        const get = field => this.settings.get(prefix + field);
        const enabled = !compact && src && this.settings.get('clusterBackgroundEnabled') && get('Opacity') > 0;
        const layer = this.layers.get('background');
        if (!enabled) {
            if (layer && layer.visible) {
                cr.set(layer.ref, { visible: false });
                if (this.debug) this.debug.event('render.hide', { target: this.target, image: key, ref: layer.ref });
                layer.visible = false;
            }
            return;
        }
        // Renderer textures have immutable dimensions. Replace just the background
        // when switching profiles; reuse it for position, opacity and size edits.
        if (layer && layer.token !== key) {
            cr.drop(layer.ref);
            this.layers.delete('background');
        }
        // Fit inside the requested box without stretching the source.
        const scale = Math.min(get('Width') / src.iw, get('Height') / src.ih);
        const box = { x: get('X'), y: get('Y'), w: Math.max(1, Math.round(src.iw * scale)),
            h: Math.max(1, Math.round(src.ih * scale)), opacity: get('Opacity') / 100 };
        if (!this.show(cr, 'background', box, src, key)) {
            const failed = this.layers.get('background');
            if (failed) cr.drop(failed.ref);
            this.layers.delete('background');
        }
    }

    changed(view, engine, compact) {
        const old = this.previous;
        if (old && this.compact === compact && this.engine === engine && this.flap === view.flap && old.flapPreview === view.flapPreview && (compact || (old.letterPending === view.letterPending && old.position === view.position && old.mode === view.mode && old.gear === view.gear && old.step === view.step))) return false;
        this.flap = view.flap;
        this.compact = compact;
        this.previous = view;
        this.engine = engine;
        return true;
    }

    // The upper slot is shared with the optional model label. Keep the
    // real gear in place and suppress only the label while it overlaps.
    logoVisible(cr, visible) {
        const logo = this.layers.get('logo');
        if (!logo || logo.visible === visible) return;
        cr.set(logo.ref, { visible });
        logo.visible = visible;
    }

    updateLight(cr, compact) {
        const stage = compact ? null : this.lights.output('cluster');
        const camera = this.lights.cameras && this.lights.cameras.get('cluster');
        if (!camera) this.hideCamera();
        if (!camera && stage === null) {
            this.stopLight(cr);
            return this.logoVisible(cr, true);
        }
        if (camera && this.light) this.stopLight(cr);
        if (camera && !this.sprites) {
            try { this.sprites = sprites(); } catch (_) { return; }
        }
        if (!this.sprites || !this.sprites.shift_light_red) {
            if (this.lights.cameras) this.lights.cameras.note('map shift layer', 'missing pack');
            return;
        }
        if (!this.lightLayout) {
            this.lightLayout = mapShiftLayout(this.settings, this.sprites.shift_light_red, cr.backend);
        }
        if (camera) this.drawCamera(cr);
        else this.displayLight(cr, stage);
        if (camera) {
            const ring = this.camera && this.camera.box;
            const logo = blocks.logo;
            return this.logoVisible(cr, !ring || ring.y >= logo.y + logo.h || ring.y + ring.h <= logo.y);
        }
        const light = this.light && this.lightLayout;
        const logo = blocks.logo;
        this.logoVisible(cr, !light || light.y >= logo.y + logo.h || light.y + light.h <= logo.y);
    }

    draw(cr, view, engine, compact) {
        if (!this.sprites) {
            try { this.sprites = sprites(); }
            catch (err) {
                this.log.warn('MAP gear: ' + err);
                this.sprites = {};
            }
        }
        if (this.previous && !compact) {
            for (const key of this.active) {
                const layer = this.layers.get(key);
                if (!layer || !layer.visible) {
                    if (layer) this.layers.delete(key);
                    if (this.log && this.log.warn) this.log.warn('MAP missing sprite: ' + key);
                    this.previous = null;
                    break;
                }
            }
        }
        if (this.sprites.bar && this.changed(view, engine, compact)) {
            this.background(cr, compact);
            const next = compact ? new Map() : plan(view, this.sprites, this.settings);
            addModes(next, this.sprites, this.settings, engine, compact);
            const testing = view.flapPreview === 1 || view.flapPreview === 0.5;
            const alpha = testing ? view.flapPreview : view.flap === 'OPEN' ? 1 : 0.5;
            if (view.flap !== 'DISABLED' && this.sprites.exhaust) {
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
                if (!layer) continue;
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
        this.updateLight(cr, compact);
    }

    drop(cr) {
        super.drop(cr);
        this.active.clear();
        this.lightLayout = null;
        this.previous = null;
    }

    dispose() {
        this.sprites = null;
        this.logo = null;
    }
}

module.exports = { blocks, Detail, ShiftLights, ImageLayers };
