'use strict';

const { layout } = require('./layout');
const openPack = require('./binary');


// untrimmed 42px cells, including their original transparent margins.
const SIGN_W = 51, SIGN_H = 53;
const phases = ['camera_off', 'camera_on'];
let sprites;
function hudAssets() {
    if (sprites) return;
    const read = openPack('gear');
    const image = (name) => read('camera_speed_' + name + '.rgba');
    sprites = {
        cells: JSON.parse(read('hud_cells.json').toString()),
        backgrounds: [image('background_hud_black'), image('background_hud_red')],
        combined: [image('background_hud_blinker_black'), image('background_hud_blinker_red')],
        limits: [image('number_hud_black'), image('number_hud_white')],
        digits: image('meter_number_hud_black'), unit: image('meter_m_hud_black'),
    };
}

function over(dst, src, stride, sx, sy, w, h, dx, dy) {
    for (let row = 0; row < h; row++) {
        let i = ((row + sy) * stride + sx) * 4, j = ((row + dy) * SIGN_W + dx) * 4;
        for (let col = 0; col < w; col++, i += 4, j += 4) {
            const alpha = src[i + 3];
            if (!alpha) continue;
            const under = dst[j + 3] * (255 - alpha) / 255;
            const total = alpha + under;
            for (let c = 0; c < 3; c++) dst[j + c] = Math.round((src[i + c] * alpha + dst[j + c] * under) / total);
            dst[j + 3] = Math.round(total);
        }
    }
}

// 0..9, in the supplied 1234567890 sheet. The 1 has a narrower cell.
const digitX = [71, 0, 7, 15, 23, 31, 39, 47, 55, 63];
function distanceLine(dst, img, metres) {
    const run = String(metres);
    let width = 11 + run.length - 1; // 1px before the 10px unit
    for (let i = 0; i < run.length; i++) width += run[i] === '1' ? 5 : 7;
    let x = Math.floor((SIGN_W - width) / 2);
    for (let i = 0; i < run.length; i++) {
        const digit = Number(run[i]), w = digit === 1 ? 5 : 7;
        over(dst, img.digits, 78, digitX[digit], 0, w, 11, x, 40);
        x += w + 1;
    }
    over(dst, img.unit, 10, 0, 0, 10, 8, x, 43);
}

class Widget {
    constructor(surface) {
        if (surface.target === 'map') return new (require('./map_camera').MapCamera)(surface);
        this.surface = surface;
        this.model = surface.lights.cameras;
        this.visible = false;
        this.frames = [];
        this.box = { w: SIGN_W, h: SIGN_H, opacity: 1 };
    }

    conceal(key) {
        const layer = this.surface.layers.get(key);
        if (layer && layer.visible) {
            this.cr.set(layer.ref, { visible: false });
            layer.visible = false;
        }
    }

    hide() {
        this.model.leave(this);
        if (this.visible && this.model.debug) this.model.debug.event('camera.hidden', { target: 'hud' });
        if (this.visible) phases.forEach((id) => this.conceal(id));
        this.visible = false;
    }

    ring(red) {
        const index = red ? 1 : 0;
        let frame = this.frames[index];
        if (!frame) {
            frame = this.frames[index] = { iw: SIGN_W, ih: SIGN_H, rgba: Buffer.alloc(SIGN_W * SIGN_H * 4) };
        }
        const img = sprites, data = this.data;
        const combined = data.kind === 'combined';
        if (frame.limit !== data.limit || frame.distance !== data.distance || frame.combined !== combined) {
            const cell = img.cells[data.limit / 5 - 1];
            (combined ? img.combined : img.backgrounds)[index].copy(frame.rgba);
            over(frame.rgba, img.limits[index], 504, cell[0], cell[1], 42, 42, 4, 5);
            distanceLine(frame.rgba, img, data.distance);
            frame.combined = combined;
            frame.limit = data.limit;
            frame.distance = data.distance;
            frame.token = (combined ? 'combined:' : 'speed:') + data.limit + ':' + data.distance;
        }
        if (!this.surface.show(this.cr, phases[index], this.box, frame, frame.token)) {
            this.model.note('hud layer', 'camera upload failed');
            return this.hide();
        }
        if (this.model.debug && this.model.debug.ready) this.model.debug.event('camera.frame', {
            target: 'hud', image: phases[index], preview: this.model.settings.get('hudCameraPreview'),
            limit: this.data.limit, metres: this.data.distance, x: this.box.x, y: this.box.y, result: 'submitted'
        }, null, 'hudCamera');
        this.conceal(phases[1-index]);
        this.visible = true;
    }

    draw(cr, anchor, data) {
        if (!data) return this.hide();
        if (this.visible && this.cr === cr && this.anchor === anchor &&
            this.data === data && this.revision === this.model.revision) return;
        try { hudAssets(); }
        catch (err) {
            this.model.note('hud assets', String(err));
            return this.hide();
        }
        const settings = this.surface.settings;
        const left = settings.get('hudCameraX');
        const centre = settings.get('hudCameraY');
        const win = layout.hud.window;
        // Keep the saved one-based origin; 0 is one pixel left of the window.
        const offset = (Number.isInteger(left) ? left : 2) - 1;
        this.box.x = Math.max(0, win.x + Math.min(win.width - SIGN_W, offset));
        // Y is local to the visible window. Allow signed calibration on the
        // full HUD target; visibility on the windshield varies by vehicle.
        const bottom = 480;
        this.box.y = win.y + (Number.isInteger(centre) ? centre : 253) - Math.floor(SIGN_H / 2);
        // Prefer the requested location. When a calibrated shift strip crosses it,
        // keep the sign below that strip or alongside it inside the HUD window.
        if (anchor && this.box.x < anchor.x + anchor.w && this.box.x + SIGN_W > anchor.x &&
            this.box.y < anchor.y + anchor.h && this.box.y + SIGN_H > anchor.y) {
            if (anchor.y + anchor.h + SIGN_H <= bottom) this.box.y = anchor.y + anchor.h;
            else if (anchor.y >= SIGN_H) this.box.y = anchor.y - SIGN_H;
            else if (anchor.x - SIGN_W >= win.x) this.box.x = anchor.x - SIGN_W;
            else if (anchor.x + anchor.w + SIGN_W <= win.x + win.width) this.box.x = anchor.x + anchor.w;
            else return this.hide();
        }
        this.cr = cr;
        this.anchor = anchor;
        this.data = data;
        this.revision = this.model.revision;
        if (data.flash) this.model.join(this);
        else this.model.leave(this);
        this.ring(data.flash && this.red);
    }
}


module.exports = { Widget };
