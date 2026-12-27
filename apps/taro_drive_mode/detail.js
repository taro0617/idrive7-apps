'use strict';

const { Canvas } = require('./kit/canvas');
const { addModes } = require('./drive_mode');
const { plan, sprites } = require('./gear');

// MAP-local coordinates. Keep these boxes independent of the gauge mask.
// X4M is a plain type sample, not an OEM logo. No active RPM / shift-light layer.
const blocks = {
    logo: { x: 394, y: 75, w: 300, h: 65, size: 39, align: 'center', text: 'X4M' },
};

function raster(box) {
    const cv = new Canvas(box.w, box.h);
    cv.text(box.w / 2, box.h / 2, box.text, box.size, '#f3f5fc', { align: box.align, font: 'bold', literal: true });
    return Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.byteLength);
}

class Detail {
    constructor(settings, log) {
        this.settings = settings;
        this.log = log;
        this.sprites = null;
        this.active = new Set();
        this.layers = new Map();
    }

    owns(ref) {
        for (const layer of this.layers.values()) if (ref === layer.ref) return true;
        return false;
    }

    // Ordinary image layers have no UV rectangle. Keep a ref per used
    // sprite so switching back costs only visibility/geometry commands.
    show(cr, key, box, src, token) {
        let layer = this.layers.get(key);
        if (!layer) {
            // Reserve room for HUD. Reclaim hidden sprites only.
            if (this.layers.size >= 30) {
                for (const [id, cached] of this.layers) {
                    if (cached.visible) continue;
                    cr.drop(cached.ref);
                    this.layers.delete(id);
                    break;
                }
            }
            const ref = cr.image({
                target: 'map', klass: 'overlay', z: -1000, opacity: box.opacity,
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

    changed(view, engine, compact) {
        const old = this.previous;
        if (old && this.engine === engine && (compact || (old.mode === view.mode && old.gear === view.gear && old.step === view.step))) return false;
        this.previous = view;
        this.engine = engine;
        return true;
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
            const next = compact ? new Map() : plan(view, this.sprites, this.settings);
            addModes(next, this.sprites, this.settings, engine, compact);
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
                if (!this.show(cr, key, rect, this.sprites[rect.asset || key], key)) return this.drop(cr);
                this.active.add(key);
            }
        }
        if (!compact && !this.layers.has('logo')) {
            const box = blocks.logo;
            if (!this.logo) this.logo = { iw: box.w, ih: box.h, rgba: raster(box) };
            if (!this.show(cr, 'logo', Object.assign({ opacity: 1 }, box), this.logo, 'logo')) this.drop(cr);
        }
    }

    drop(cr) {
        for (const l of this.layers.values()) cr.drop(l.ref);
        this.layers.clear();
        this.active.clear();
        this.previous = null;
    }

    dispose() {
        this.sprites = null;
        this.logo = null;
    }
}

module.exports = { blocks, Detail };
