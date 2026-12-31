'use strict';

const openPack = require('./binary');

// Native MAP pixels. Rectangles are half-open, in 1234567890 atlas order.
// Include both sets of antialiased extremes (notably the left edge of 4).
const LIMIT = [[135,13], [0,8], [11,13], [26,13], [41,15],
    [58,13], [73,13], [88,13], [103,14], [119,13]];
const DISTANCE = [90, 0, 10, 20, 30, 40, 50, 60, 70, 80];
const W = 300, H = 62, BAR = 239, CAP = 18;
// sample.png: the reference bar is ~192 of the 386 displayed pixels.
// On its 239px source, that leaves 119px at 600m and 120px to advance.
const MIN = 119;
function cameraFrame(settings, anchor) {
    const scale = (settings.get('clusterCameraScale') || 100) / 100;
    const w = Math.round(W * scale), h = Math.round(H * scale);
    const edge = settings.get('clusterCameraX') || anchor.x + anchor.w;
    const centre = settings.get('clusterCameraY') || anchor.y + anchor.h / 2;
    return {
        x: Math.max(286, Math.min(790 - w, edge - w)),
        y: Math.max(0, Math.min(440 - h, Math.round(centre - h / 2))),
        w, h,
    };
}

function cameraAxis(frame, key) {
    if (key === 'clusterCameraX') return { current: frame.x + frame.w, min: 286 + frame.w, max: 790 };
    const half = Math.floor(frame.h / 2);
    return { current: frame.y + half, min: half, max: 440 - frame.h + half };
}

function length(m) {
    return MIN + Math.round((BAR - MIN) * (600 - m) / 600);
}

let cache;
function load() {
    if (cache) return cache;
    const read = openPack('gear');
    function variant(red) {
        const bg = red ? 'red' : 'white', fg = red ? 'white' : 'black';
        function readImage(name, color, width, height) {
            const key = 'speed_' + name + '_' + color;
            const bytes = read(key + '.rgba');
            if (bytes.length !== width * height * 4) throw new Error('Invalid MAP sprite: ' + key);
            return bytes;
        }
        return {
            base: readImage('background', bg, W, H), bar: readImage('bar', bg, BAR, 36),
            icon: readImage('camera', fg, 28, 20), unit: readImage('meter_m', fg, 15, 12),
            limit: readImage('number', fg, 148, 22), digits: readImage('meter_number_small', fg, 100, 17),
        };
    }
    const marker = read('cluster_blinker.rgba');
    if (marker.length !== 28 * 12 * 4) throw Error('Invalid MAP blinker');
    // Blend once into each face. Transparent pixels let the bar below show through.
    function combinedFace(base) {
        const face = Buffer.from(base);
        for (let y = 0; y < 12; y++) {
            for (let x = 0; x < 28; x++) {
                const src = (y * 28 + x) * 4, dst = ((y + (H - 12) / 2) * W + 246 + x) * 4;
                const alpha = marker[src + 3];
                if (!alpha) continue;
                const behind = face[dst + 3] * (1 - alpha / 255);
                for (let c = 0; c < 3; c++) {
                    face[dst+c] = Math.round((marker[src+c] * alpha + face[dst+c] * behind) / (alpha + behind));
                }
                face[dst+3] = Math.round(alpha + behind);
            }
        }
        return face;
    }
    cache = [variant(false), variant(true)];
    for (const image of cache) image.combined = combinedFace(image.base);
    return cache;
}

// Image layers expose dirty rectangles, not UV coordinates. The client owns
// the full texture after pixels(). Stage only the changed source rows here.
class Tile {
    constructor(key, w, h) {
        this.key = key;
        this.iw = w;
        this.ih = h;
        this.rgba = Buffer.alloc(w * h * 4);
        this.rects = [{ x: 0, y: 0, w, h }];
        this.box = { x: 0, y: 0, w, h, opacity: 1 };
    }

    copy(source, stride, sx, w, h, x, y) {
        let from = sx * 4, to = (y * this.iw + x) * 4;
        for (let row = 0; row < h; row++) {
            source.copy(this.rgba, to, from, from + w * 4);
            from += stride * 4;
            to += this.iw * 4;
        }
    }

    send(widget, dx, dy, changed, rect) {
        // Scale shared edges together, keeping the original pixel buffers.
        const b = widget.box;
        const left = Math.round(dx * b.w / W), top = Math.round(dy * b.h / H);
        const x = b.x + left, y = b.y + top;
        const w = Math.round((dx + this.iw) * b.w / W) - left;
        const h = Math.round((dy + this.ih) * b.h / H) - top;
        const s = widget.surface, cr = widget.cr, box = this.box;
        const layer = s.layers.get(this.key);
        if (!layer || layer.token !== this) {
            Object.assign(box, { x, y, w, h });
            return s.show(cr, this.key, box, this, this);
        }
        if (layer.x !== x || layer.y !== y || layer.w !== w || layer.h !== h) {
            layer.x = box.x = x;
            layer.y = box.y = y;
            layer.w = box.w = w;
            layer.h = box.h = h;
            cr.set(layer.ref, { x, y, w, h });
        }
        if (!changed) return true;
        if (!rect) return cr.pixels(layer.ref, null, this.rgba);
        // The scratch is shared between both colours. pixels() copies synchronously.
        if (!widget.patch) widget.patch = Buffer.alloc(BAR * 36 * 4);
        const stride = this.iw * 4, bytes = rect.w * 4;
        let off = rect.y * stride + rect.x * 4;
        for (let row = 0; row < rect.h; row++, off += stride) {
            this.rgba.copy(widget.patch, row * bytes, off, off + bytes);
        }
        this.rects[0] = rect;
        return cr.pixels(layer.ref, this.rects, widget.patch.subarray(0, bytes * rect.h));
    }
}

class Phase {
    constructor(red, image) {
        const suffix = red ? 'on' : 'off';
        this.image = image;
        this.fill = new Tile('camera_bar_' + suffix, BAR, 36);
        this.face = new Tile('camera_face_' + suffix, W, H);
        this.sign = new Tile('camera_digits_' + suffix, 62, 22);
        this.tiles = [this.fill, this.face, this.sign];
        this.tail = { x: 0, y: 0, w: 0, h: 36 };
        this.line = { x: 106, y: 25, w: 32, h: 17 };
    }

    // Keep the complete right semicircle. The omitted columns are all
    // from the uniform middle. A shrinking tail also clears the previous tip.
    progress(width) {
        const from = this.width ? Math.min(this.width, width) - CAP : 0;
        const to = Math.max(this.width || 0, width);
        const src = this.image.bar;
        const dst = this.fill.rgba;
        for (let y = 0; y < 36; y++) {
            const row = y * BAR * 4, end = row + width * 4;
            src.copy(dst, row + from * 4, row + from * 4, end - CAP * 4);
            src.copy(dst, end - CAP * 4, row + (BAR - CAP) * 4, row + BAR * 4);
            if (to > width) dst.fill(0, end, row + to * 4);
        }
        this.tail.x = from;
        this.tail.w = to - from;
    }

    number(value, gap) {
        const run = String(value);
        let width = gap * (run.length - 1);
        for (let i = 0; i < run.length; i++) width += LIMIT[run[i]][1];
        let x = Math.round((62 - width) / 2);
        this.sign.rgba.fill(0);
        for (let i = 0; i < run.length; i++) {
            const glyph = LIMIT[run[i]];
            this.sign.copy(this.image.limit, 148, glyph[0], glyph[1], 22, x, 0);
            x += glyph[1] + gap;
        }
    }

    prepare(widget, data) {
        const cfg = widget.layout;
        const width = length(data.distance);
        const combined = data.kind === 'combined';
        const moved = cfg !== this.layout;
        const faceChanged = moved || this.combined !== combined;
        const bar = width !== this.width, sign = moved || data.limit !== this.limit;
        const digits = faceChanged || data.distance !== this.distance;
        if (bar) this.progress(width);
        if (sign) this.number(data.limit, cfg.limitGap);
        if (faceChanged) {
            (combined ? this.image.combined : this.image.base).copy(this.face.rgba);
            this.face.copy(this.image.icon, 28, 0, 28, 20, 70, 21);
            this.face.copy(this.image.unit, 15, 0, 15, 12, cfg.mx, cfg.my);
            this.line.x = cfg.x;
            this.line.y = cfg.y;
            this.line.w = 30 + 2 * cfg.gap;
        }
        if (digits) {
            const r = this.line;
            const run = String(data.distance);
            for (let y = r.y; y < r.y + r.h; y++) {
                const start = (y * W + r.x) * 4;
                this.face.rgba.fill(0, start, start + r.w * 4);
            }
            for (let i = 0; i < run.length; i++) {
                this.face.copy(this.image.digits, 100, DISTANCE[run[i]], 10, 17,
                    r.x + (3 - run.length + i) * (10 + cfg.gap), r.y);
            }
        }
        if (!this.fill.send(widget, 57, 13, bar, this.tail) ||
            !this.face.send(widget, 0, 0, digits, faceChanged ? null : this.line) ||
            !this.sign.send(widget, cfg.lx, 20 + cfg.ly, sign)) return false;
        this.combined = combined;
        this.layout = cfg;
        this.limit = data.limit;
        this.distance = data.distance;
        this.width = width;
        return true;
    }

    reveal(widget, visible) {
        for (const tile of this.tiles) {
            const layer = widget.surface.layers.get(tile.key);
            if (!layer || layer.visible === visible) continue;
            widget.cr.set(layer.ref, { visible });
            layer.visible = visible;
        }
    }
}

class MapCamera {
    constructor(surface) {
        this.surface = surface;
        this.model = surface.lights.cameras;
        this.prefix = 'cluster';
        this.visible = false;
        this.box = { x: 0, y: 0, w: W, h: H };
        this.phases = [];
    }

    hide() {
        if (!this.visible) return;
        this.model.leave(this);
        for (const phase of this.phases) phase.reveal(this, false);
        this.visible = false;
        if (this.model.debug) this.model.debug.event('camera.hidden', { target: 'map' });
        this.last = null;
    }

    ring(warning) {
        const index = warning ? 1 : 0;
        if (this.model.debug && this.model.debug.ready && this.last && this.phases[index]) this.model.debug.event('camera.frame', {
            target: 'map', image: this.phases[index].tiles[0].key, limit: this.last.limit, metres: this.last.distance, warning: !!warning,
            preview: this.surface.settings.get('clusterCameraPreview'), x: this.box.x, y: this.box.y, result: 'submitted'
        }, null, 'mapCamera');
        if (this.phases[index]) this.phases[index].reveal(this, true);
        if (this.phases[1 - index]) this.phases[1 - index].reveal(this, false);
    }

    position(anchor) {
        const get = (name) => this.surface.settings.get('clusterCamera' + name);
        this.box = cameraFrame(this.surface.settings, anchor);
        const x = 106 + get('IconGap') - 4, gap = get('DistanceGap');
        const next = {
            x, y: 25 + get('DistanceY'), gap,
            mx: x + 30 + 2 * gap + 1 + get('UnitGap'), my: 27 + get('UnitY'),
            lx: get('LimitX'), ly: get('LimitY'), limitGap: get('LimitGap') + 2,
        };
        if (!this.layout || Object.keys(next).some((k) => next[k] !== this.layout[k])) this.layout = next;
    }

    draw(cr, anchor, data) {
        if (!data || !anchor || data.distance > 600) return this.hide();
        if (this.last === data && this.anchor === anchor && this.cr === cr && this.revision === this.model.revision) return;
        const warning = data.flash;
        this.cr = cr;
        try {
            if (!this.phases.length) {
                const source = load();
                this.phases.push(new Phase(false, source[0]), new Phase(true, source[1]));
            }
            if (this.anchor !== anchor || this.revision !== this.model.revision) this.position(anchor);
            this.visible = true;
            if (!this.phases[0].prepare(this, data) || (warning && !this.phases[1].prepare(this, data))) {
                this.model.note('cluster layer', 'camera upload failed');
                return this.hide();
            }
        } catch (err) {
            this.model.note('cluster assets', String(err));
            return this.hide();
        }
        this.last = data;
        this.anchor = anchor;
        this.revision = this.model.revision;
        if (warning) this.model.join(this);
        else this.model.leave(this);
        this.ring(warning && this.red);
    }
}

module.exports = { MapCamera, length, cameraFrame, cameraAxis };
