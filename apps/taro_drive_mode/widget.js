'use strict';

const { Canvas } = require('./kit/canvas');
const { ClusterRender } = require('./cluster_render_client');

// Small ID7 reference rectangles. No layer on an unrecognised viewport.
const boxes = {
    hud:   { size: '800x480',  x: 470, y: 135, w: 196, h: 38, font: 25 },
    panel: { size: '1920x720', x: 829, y: 122, w: 262, h: 46, font: 32 },
};

function glyphs(box, value) {
    const cv = new Canvas(box.w, box.h);
    const opts = { font: 'bold', align: 'center', literal: true };
    const size = Math.min(box.font, Math.floor((box.w - 8) * box.font / cv.textWidth(value, box.font, opts)));
    cv.text(value, box.w / 2, Math.round(box.h / 2 + size * 0.34), size, '#f4f6f8', opts);
    return Buffer.from(cv.d);
}

// Each output owns its socket and one ref. An idle or invalid widget owns neither.
class Widget {
    constructor(target, log) {
        this.target = target;
        this.log = log;
        this.client = null;
        this.value = null;
        this.ref = 0;
    }

    show(value) {
        if (value === this.value) return;
        this.value = value;
        if (!value) {
            this.close();
            return;
        }
        if (this.client) {
            if (this.client.ready) this.draw();
            return;
        }
        const cr = this.client = new ClusterRender('taro_drive_mode', process.env.HUD_CLUSTER_SOCKET);
        cr.on('ready', () => this.draw());
        cr.on('layer', (ref, status) => {
            if (this.ref === ref && status === 'error') this.drop();
        });
        cr.on('target', (name, status, holder, reason, guideDisabled, disabled) => {
            if (name === this.target && (disabled || status === 'unavailable')) this.drop();
        });
        // Forget replay data before the next hello, which can advertise different sizes.
        cr.on('disconnected', () => this.drop());
        cr.on('refused', (op, ref, reason) => {
            this.log.warn(this.target + ': ' + op + ' refused: ' + reason);
            if (this.ref && ref === this.ref) this.drop();
        });
        cr.connect();
    }

    draw() {
        const cr = this.client;
        const b = boxes[this.target];
        const target = String(cr.targets || '').split(',').find((entry) => entry.split(':')[0] === this.target);
        if (target !== this.target + ':' + b.size && !(cr.backend === 'bench' && target === this.target)) {
            this.log.warn('Unsupported viewport: ' + target);
            return;
        }
        if (!this.ref) {
            this.ref = cr.image({
                target: this.target, klass: 'ambient', z: -1000, x: b.x, y: b.y, w: b.w, h: b.h,
                exclusive: false, contend: false, yield: true, guide_hold: false,
            });
        }
        if (this.ref && !cr.pixels(this.ref, null, glyphs(b, this.value))) this.drop();
    }

    drop() {
        if (this.ref) this.client.drop(this.ref);
        this.ref = 0;
    }

    close() {
        if (!this.client) return;
        this.drop();
        this.client.removeAllListeners();
        this.client.close();
        this.client = null;
    }
}

module.exports = { Widget };
