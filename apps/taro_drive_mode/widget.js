'use strict';

const { ClusterRender } = require('./cluster_render_client');

const { layout, placement, texture } = require('./layout');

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
        if (!layout[this.target].visible) value = null;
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
        const b = placement(layout[this.target]);
        if (!b) return this.drop();
        const target = String(cr.targets || '').split(',').find((entry) => entry.split(':')[0] === this.target);
        if (target !== this.target + ':' + b.size && !(cr.backend === 'bench' && target === this.target)) {
            this.log.warn('Unsupported viewport: ' + target);
            return;
        }
        if (!this.ref) {
            this.ref = cr.image({
                target: this.target, klass: b.layer, z: b.z, opacity: b.opacity,
                x: b.x, y: b.y, w: b.w, h: b.h, iw: b.atlas.width, ih: b.atlas.height,
                exclusive: false, contend: false, yield: true, guide_hold: false,
            });
        }
        if (this.ref && !cr.pixels(this.ref, null, texture(b, this.value))) this.drop();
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
