'use strict';

const { coordinate, layout } = require('./layout');
const { ClusterRender } = require('./cluster_render_client');

// Each output owns its socket and its own refs. An idle or invalid widget owns neither.
class Widget {
    constructor(target, log, settings) {
        this.target = target;
        this.log = log;
        this.settings = settings;
        const box = layout[target];
        this.viewport = box.size;
        this.prefix = target === 'hud' ? 'hud' : 'cluster';
        this.width = box.width;
        this.iw = box.width;
        this.ih = box.height;
        this.client = null;
        this.value = null;
        this.ref = 0;
    }

    // Map to the final visual key before comparing. Different raw enums can
    // use the same pixels, and a settings change may only move the quad.
    update(state) {
        const value = state && state.quality === 'valid' ? this.visual(state.name) : null;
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
            if (!this.owns(ref)) return;
            if (this.target !== 'hud') this.log.info(this.target + ' overlay: ' + status);
            if (status === 'error') this.drop();
        });
        cr.on('target', (name, status, holder, reason, guideDisabled, disabled) => {
            if (name !== this.target) return;
            // The target event describes our surface, not the visibility of the car's BC widget.
            if (name !== 'hud') this.log.info(name + ' target: ' + status + ' ' + (reason || ''));
            if (disabled || status === 'unavailable') this.drop();
        });
        // Forget replay data before the next hello, which can advertise different sizes.
        cr.on('disconnected', () => this.drop());
        cr.on('refused', (op, ref, reason) => {
            this.log.warn(this.target + ': ' + op + ' refused: ' + reason);
            if (this.owns(ref)) this.drop();
        });
        cr.connect();
    }

    x() { return coordinate(this.settings, this.prefix + 'X'); }
    y() { return coordinate(this.settings, this.prefix + 'Y'); }
    height() { return this.ih; }

    place() {
        if (!this.ref) return;
        const x = this.x(), y = this.y(), h = this.height();
        if (x === this.lastX && y === this.lastY && h === this.lastH) return;
        const changes = {};
        if (x !== this.lastX) changes.x = x;
        if (y !== this.lastY) changes.y = y;
        if (h !== this.lastH) changes.h = h;
        this.client.set(this.ref, changes);
        this.lastX = x;
        this.lastY = y;
        this.lastH = h;
    }

    owns(ref) { return !!this.ref && this.ref === ref; }

    supports(cr) {
        const t = String(cr.targets || '').split(',').find((s) => s.split(':')[0] === this.target);
        if (t !== this.target + ':' + this.viewport && !(cr.backend === 'bench' && t === this.target)) {
            this.log.warn('Unsupported viewport: ' + (t || this.target + ' missing'));
            return false;
        }
        return true;
    }

    draw() {
        const cr = this.client;
        if (!this.ref) {
            if (!this.supports(cr)) return this.drop();
            this.lastX = this.x();
            this.lastY = this.y();
            this.lastH = this.height();
            this.ref = cr.image({
                // Order within the renderer only. Keep alerts above the icon.
                target: this.target, klass: this.target === 'hud' ? 'ambient' : 'overlay', z: -1000, opacity: 1,
                x: this.lastX, y: this.lastY, w: this.width, h: this.lastH, iw: this.iw, ih: this.ih,
                exclusive: false, contend: false, yield: true, guide_hold: false,
            });
        }
        if (this.ref && !cr.pixels(this.ref, null, this.cache.get(this.value))) this.drop();
    }

    drop() {
        if (this.ref) {
            this.client.drop(this.ref);
            if (this.target !== 'hud') this.log.info(this.target + ' overlay: dropped');
        }
        this.ref = 0;
    }

    dispose() {
        this.close();
        if (this.cache) this.cache.clear();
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
