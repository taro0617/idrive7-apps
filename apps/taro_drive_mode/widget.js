'use strict';

const { coordinate, layout } = require('./layout');
const { ClusterRender } = require('./cluster_render_client');

// A configured output may finish the hello before any signal arrives.
// No visible layer is claimed until both the target and content are ready.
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
        this.setVisual(value);
    }

    setVisual(value) {
        if (value === this.value) {
            if (!value && this.client) this.close();
            return;
        }
        this.repaired = null;
        this.value = value;
        if (!value) {
            this.close();
            return;
        }
        if (!this.client) this.prepare();
        else if (this.client.ready && !this.blocked) this.present();
    }

    present() {
        if (!this.value || !this.client || !this.client.ready || this.blocked) return;
        const first = !this.hasImage();
        // ready/target/replay arrive outside the application's dispatch turn.
        // A failed asset on one surface must not unwind another surface's RX.
        try { this.draw(); }
        catch (error) {
            this.log.warn(this.target + ' presentation: ' + error.message);
            this.close();
            return;
        }
        if (first && this.hasImage() && this.audit) this.audit(this.target === 'hud' ? 'HUD' : 'MAP',
            'request ' + this.value + ' / yield=1 guide_hold=0');
        if (first && this.hasImage()) this.trace('first frame queued');
    }

    hasImage() { return !!this.ref; }

    trace(message) {
        if (this.log && this.log.info) this.log.info('[DriveInit] ' + Date.now() + ' ' + this.target + ' ' + message);
    }

    prepare() {
        if (this.disposed) return;
        if (this.client) return;
        this.blocked = false;
        if (this.audit) this.audit(this.target === 'hud' ? 'HUD' : 'MAP', 'connect / ' + (this.value || 'waiting'));
        this.trace('connect');
        const cr = this.client = new ClusterRender('taro_drive_mode', process.env.HUD_CLUSTER_SOCKET);
        // One deferred replay per layout. Never request vehicle data on a
        // renderer rejection or retry a surface parked by native guidance.
        const repair = (ref) => {
            if (!this.owns(ref)) return;
            this.drop();
            if (this.repaired === this.value) return;
            this.repaired = this.value;
            if (this.replay != null) clearImmediate(this.replay);
            this.replay = setImmediate(() => {
                this.replay = null;
                if (cr === this.client && !this.hasImage()) this.present();
            });
        };
        cr.on('ready', () => {
            if (cr !== this.client) return;
            if (this.debug) this.debug.event('renderer.ready', { target: this.target });
            this.repaired = null;
            this.blocked = false;
            this.trace('ready ' + (this.value ? 'state cached' : 'awaiting data'));
            if (!this.hasImage()) this.present();
        });
        cr.on('layer', (ref, status) => {
            if (cr !== this.client) return;
            if (this.audit && this.owns(ref)) this.audit(this.target === 'hud' ? 'HUD' : 'MAP', 'layer #' + ref + ' ' + status);
            if (this.debug && this.debug.ready) this.debug.event('renderer.layer', { target: this.target, ref, status },
                status === 'error' ? 'error' : null, this.target + ':' + ref);
            if (!this.owns(ref)) return;
            if ((!this.debug || !this.debug.enabled) && (this.target !== 'hud' || status === 'error')) this.log.info(this.target + ' overlay: ' + status);
            if (status === 'error') repair(ref);
        });
        cr.on('target', (name, status, holder, reason, guideDisabled, disabled) => {
            if (cr !== this.client) return;
            if (name !== this.target) return;
            if (this.audit) this.audit(this.target === 'hud' ? 'HUD' : 'MAP',
                'target ' + status + ' guideOff=' + Number(!!guideDisabled) + ' ' + String(reason || '').slice(0, 32));
            if (this.debug) this.debug.event('renderer.target', { name, status, disabled }, disabled ? 'error' : null, name);
            // The target event describes our surface, not the visibility of the car's BC widget.
            if ((!this.debug || !this.debug.enabled) && (name !== 'hud' || disabled || this.blocked || status !== 'active')) this.log.info(name + ' target: ' + status + ' ' + (reason || ''));
            if (disabled || status === 'unavailable' || status === 'parked' || status === 'waiting') {
                this.blocked = true;
                if (this.pauseLight) this.pauseLight();
                // Parked and waiting refs must be retained to receive the release.
                if (disabled || status === 'unavailable') this.drop();
            } else if (this.blocked) {
                this.blocked = false;
                this.present();
            }
        });
        // Forget replay data before the next hello, which can advertise different sizes.
        cr.on('disconnected', () => {
            if (cr !== this.client) return;
            if (this.audit) this.audit(this.target === 'hud' ? 'HUD' : 'MAP', 'socket disconnected');
            if (this.debug) this.debug.event('renderer.disconnected', { target: this.target }, 'error');
            this.trace('disconnected');
            this.drop();
        });
        cr.on('refused', (op, ref, reason) => {
            if (cr !== this.client) return;
            if (this.debug) this.debug.event('renderer.refused', { target: this.target, op, ref }, 'error');
            this.log.warn(this.target + ': ' + op + ' refused: ' + reason);
            repair(ref);
        });
        cr.connect();
    }

    x() { return coordinate(this.settings, this.prefix + 'X'); }
    y() { return coordinate(this.settings, this.prefix + 'Y'); }
    height() { return this.ih; }
    modeOpacity() { return 1; }

    place() {
        if (!this.ref) return;
        const x = this.x(), y = this.y(), h = this.height();
        if (x === this.lastX && y === this.lastY && h === this.lastH) return;
        const changes = {};
        if (x !== this.lastX) changes.x = x;
        if (y !== this.lastY) changes.y = y;
        if (h !== this.lastH) changes.h = h;
        this.client.set(this.ref, changes);
        if (this.debug && this.debug.ready) require('./debug_events').layer(this.debug, this.target, this.value,
            { x, y, w: this.width, h }, 'set');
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
                target: this.target, klass: this.target === 'hud' ? 'ambient' : 'overlay', z: -1000, opacity: this.modeOpacity(),
                x: this.lastX, y: this.lastY, w: this.width, h: this.lastH, iw: this.iw, ih: this.ih,
                exclusive: false, contend: false, yield: true, guide_hold: false,
            });
        }
        if (!this.ref) {
            if (this.debug) this.debug.event('render.allocate', { target: this.target, image: this.value }, 'error');
            return;
        }
        const sent = cr.pixels(this.ref, null, this.cache.get(this.value));
        if (this.debug && this.debug.ready) require('./debug_events').layer(this.debug, this.target,
            this.value, { x: this.lastX, y: this.lastY, w: this.width, h: this.lastH }, sent ? 'submitted' : 'failed');
        if (!sent) this.drop();
    }

    drop() {
        if (this.ref) {
            if (this.debug) this.debug.event('renderer.drop', { target: this.target, ref: this.ref });
            this.client.drop(this.ref);
            if (this.target !== 'hud') this.log.info(this.target + ' overlay: dropped');
        }
        this.ref = 0;
    }

    dispose() {
        this.disposed = true;
        this.close();
        if (this.cache) this.cache.clear();
    }

    close() {
        if (this.replay != null) clearImmediate(this.replay);
        this.replay = null;
        if (!this.client) return;
        this.drop();
        this.client.removeAllListeners();
        this.client.close();
        this.client = null;
        if (this.audit) this.audit(this.target === 'hud' ? 'HUD' : 'MAP', 'release / drop + close');
    }
}

module.exports = { Widget };
