'use strict';

const { Canvas } = require('./kit/canvas');
const { plan, sprites } = require('./gear');

// MAP-local coordinates. Keep these boxes independent of the gauge mask.
// X4M is a plain type sample, not an OEM logo. No active RPM / shift-light layer.
const blocks = {
    logo:       { x: 394, y: 75, w: 300, h: 65, size: 39, align: 'center', text: 'X4M' },
    engine:     { x: 314, y: 325, w: 150, h: 75, size: 25, labelSize: 17, align: 'center' },
    steering:   { x: 469, y: 325, w: 150, h: 75, size: 25, labelSize: 17, align: 'center' },
    suspension: { x: 624, y: 325, w: 150, h: 75, size: 25, labelSize: 17, align: 'center' },
};
const idle = '#a6b9cb', white = '#f3f5fc';

function text(canvas, box, str, size, y, tint) {
    const opt = { align: box.align, font: 'bold', literal: true };
    const width = canvas.textWidth(str, size, opt);
    if (width > box.w - 6) size = Math.floor(size * (box.w - 6) / width);
    canvas.text(str, box.align === 'left' ? 3 : box.w / 2, y, size, tint, opt);
}

function raster(box, value, label) {
    const cv = new Canvas(box.w, box.h);
    if (box.labelSize) {
        text(cv, box, label, box.labelSize, 18, idle);
        text(cv, box, value, box.size, 51, value === '--' ? idle : white);
    } else if (value) text(cv, box, value, box.size, box.h / 2, white);
    return Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.byteLength);
}

class Detail {
    constructor(settings, log) {
        this.settings = settings;
        this.log = log;
        this.sprites = null;
        this.active = new Set();
        this.layers = new Map();
        this.textures = new Map();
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
            const ref = cr.image({
                target: 'map', klass: 'overlay', z: -1000, opacity: box.opacity,
                x: box.x, y: box.y, w: box.w, h: box.h, iw: src.iw, ih: src.ih,
                exclusive: false, contend: false, yield: true, guide_hold: false,
            });
            if (!ref) return false;
            layer = { ref, visible: true, x: box.x, y: box.y, opacity: box.opacity };
            this.layers.set(key, layer);
        } else {
            let change;
            for (const prop of ['x', 'y', 'opacity']) {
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

    changed(view) {
        const old = this.previous;
        if (old && old.mode === view.mode && old.gear === view.gear && old.step === view.step) return false;
        this.previous = view;
        return true;
    }

    draw(cr, view) {
        if (!this.sprites) {
            try { this.sprites = sprites(); }
            catch (err) {
                this.log.warn('MAP gear: ' + err);
                this.sprites = {};
            }
        }
        if (this.sprites.bar && this.changed(view)) {
            const next = plan(view, this.sprites, this.settings);
            for (const key of this.active) {
                if (next.has(key)) continue;
                const layer = this.layers.get(key);
                cr.set(layer.ref, { visible: false });
                layer.visible = false;
            }
            this.active.clear();
            for (const [key, rect] of next) {
                if (!this.show(cr, key, rect, this.sprites[key], key)) return this.drop(cr);
                this.active.add(key);
            }
        }
        for (const key of Object.keys(blocks)) {
            const box = blocks[key];
            const label = key === 'engine' ? view.engineLabel : key.toUpperCase();
            const value = box.text || view[key] || '';
            const token = key + ':' + label + ':' + value;
            const layer = this.layers.get(key);
            if (layer && layer.token === token) continue;
            let rgba = this.textures.get(token);
            if (!rgba) {
                rgba = raster(box, value, label);
                if (this.textures.size >= 28) this.textures.delete(this.textures.keys().next().value);
                this.textures.set(token, rgba);
            }
            const source = { iw: box.w, ih: box.h, rgba };
            if (!this.show(cr, key, Object.assign({ opacity: 1 }, box), source, token)) return this.drop(cr);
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
        this.textures.clear();
    }
}

module.exports = { blocks, Detail };
