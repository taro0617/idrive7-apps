'use strict';

const { Widget } = require('./widget');
const { layout } = require('./layout');
const { icons } = require('./presentation');
const { sprites, hudTiles } = require('./gear');
const { ImageLayers, ShiftLights } = require('./detail');
const openPack = require('./binary');

function opacityScale(value) {
    return Number.isInteger(value) && value >= 0 && value <= 100 ? value / 100 : 1;
}

function intersects(a, b) {
    return b && a.x < b.x + b.w && b.x < a.x + a.w &&
        a.y < b.y + b.h && b.y < a.y + a.h;
}

class Hud extends Widget {
    constructor(log, settings, lights) {
        super('hud', log, settings);
        this.boxActive = false;
        this.mockKey = null;
        this.mockRevision = 0;
        this.mockClock = null;
        this.mockScene = null;
        this.mockFrame = null;
        this.cache = new Map();
        this.lights = lights || new ShiftLights(settings);
        this.strip = new ImageLayers('hud', settings, this.lights);
        this.frame = null;
        this.mark = null;
        this.markLayers = new Set();
        this.modeIcon = null;
    }

    visual(name) {
        if (icons[name] === 'comfort' && this.settings.get('hudComfortEnabled') === false) return null;
        return this.modeSprite(icons[name]);
    }

    modeSprite(mode) {
        if (!mode) return null;
        if (!this.cache.size) {
            try {
                const read = openPack('gear');
                for (const key of ['comfort', 'eco', 'sport', 'sport_plus', 'sport_individual']) {
                    const pixels = read('hud_mode_' + key + '.rgba');
                    if (pixels.length !== this.iw * this.ih * 4) throw new Error(key);
                    this.cache.set(key, pixels);
                }
            } catch (err) {
                this.cache.clear();
                this.log.warn('HUD Drive Mode: ' + err);
                return null;
            }
        }
        return this.cache.has(mode) ? mode : null;
    }

    update(state) {
        const icon = state && state.quality === 'valid' ? this.visual(state.name) : null;
        this.render(icon, this.frame);
    }

    preloadLetters() {
        if (this.tiles) return;
        try {
            this.tiles = sprites(true);
        } catch (err) {
            this.log.warn('HUD gear preload: ' + err);
        }
    }

    components() {
        const parts = [];
        if (this.ref) parts.push('Mode');
        if (this.markLayers.size) parts.push(/^[PRN]$/.test(this.mark) ? 'PRN' : 'DL');
        if (this.strip.light) parts.push('Shift');
        if (this.strip.layers.has('hud_box')) parts.push(this.mockKey ? 'TBT Mock' : 'Box');
        if (this.strip.camera && this.strip.camera.visible) parts.push('Camera');
        return (parts.join('+') || 'waiting') + ' refs=' + (this.strip.layers.size + (this.ref ? 1 : 0));
    }

    // Hidden sprites are reusable during normal driving. An explicit OFF
    // also retires every parked ref of this feature, including blink phases.
    releaseFeature(key) {
        if (!this.client) return;
        if (key === 'hudModeEnabled') {
            super.drop();
            this.lastIcon = null;
            return;
        }
        const layers = this.strip.layers;
        for (const [id, layer] of layers) {
            if (key === 'hudGearEnabled' && /^[PRN]$/.test(id) ||
                key === 'hudDriveLogicEnabled' && id.startsWith('hud_dl') ||
                key === 'hudCameraEnabled' && id.startsWith('camera_') ||
                key === 'hudShiftEnabled' && id.startsWith('shift_light_hud_')) {
                this.client.drop(layer.ref);
                this.markLayers.delete(id);
                layers.delete(id);
            }
        }
        if (key === 'hudCameraEnabled') this.strip.hideCamera();
        if (key === 'hudShiftEnabled') this.strip.stopLight(this.client);
    }

    hideMark(id) {
        const cached = this.strip.layers.get(id);
        if (cached && cached.visible && this.client && this.client.ready) {
            this.client.set(cached.ref, { visible: false });
            cached.visible = false;
            if (this.traceLetter && /^[PRN]$/.test(id)) this.traceLetter('hide', id);
        }
        this.markLayers.delete(id);
    }

    // A single transparent calibration overlay. Never request a new HUD mode.
    invalidateMock(key) {
        if (!this.mockKey || !this.mockScene || !this.mockClock) return;
        if (key === 'hudBoxStreet') {
            this.mockScene.text.selectFace(this.settings.get(key));
            this.mockScene.cache.release('street');
        }
        // Let the user see the next arrow change while calibrating in P.
        // Live navigation still follows the distance-based update budget.
        if (this.mockKey === 'tbt' && key === 'hudTbtArrowOpacity') {
            this.mockDirty = true;
            return this.present();
        }
        const scene = this.mockScene;
        this.mockClock.request(scene.metres(this.settings), () => {
            if (!this.mockKey || this.mockScene !== scene) return;
            this.mockDirty = true;
            this.present();
        });
    }

    clearMock() {
        if (this.mockClock) this.mockClock.stop();
        this.mockClock = null;
        this.mockDirty = false;
        this.mockFrame = null;
        if (this.mockScene) this.mockScene.clear();
        this.mockScene = null;
    }

    setGuidance(sample) {
        if (this.mockKey !== 'live') {
            this.setBox(true, true, sample);
            return;
        }
        if (this.liveSample === sample) return;
        this.liveSample = sample;
        if (this.mockScene) {
            this.mockScene.updateLive(sample);
            this.invalidateMock('live');
        } else this.present();
    }

    setBox(active, mock, sample) {
        this.liveSample = sample || null;
        const key = sample ? 'live' : active && mock ? 'tbt' : null;
        if (this.boxActive === active && this.mockKey === key) return;
        if (this.mockKey !== key) {
            this.dropBox();
            this.clearMock();
            this.mockKey = key;
        }
        this.boxActive = active;
        if (!active) this.dropBox();
        const previous = this.value;
        this.render(this.modeIcon, this.frame, this.mark);
        if (active && this.value === previous) this.present();
    }

    dropBox() {
        const layer = this.strip.layers.get('hud_box');
        if (!layer) return;
        if (this.client) this.client.drop(layer.ref);
        this.strip.layers.delete('hud_box');
    }

    drawBox(cr) {
        if (!this.boxActive) return;
        const area = layout.hud.window;
        const read = (axis, low, high) => {
            const key = 'hudBox' + axis;
            const n = this.settings.get(key);
            return Number.isInteger(n) && n >= low && n <= high ? n : this.settings.item(key).default;
        };
        const w = read('Width', 4, area.width), h = read('Height', 4, area.height);
        const x = area.x + Math.min(area.width - w, read('X', 0, area.width - 4));
        const y = area.y + Math.min(area.height - h, read('Y', 0, area.height - 4));
        if (this.mockKey) {
            // Never keep a calibration image over a warning or shift indication.
            if (this.frame !== null || (this.strip.camera && this.strip.camera.visible)) return this.dropBox();
            if (this.mockFrame && (this.mockFrame.place.w !== w || this.mockFrame.place.h !== h)) {
                this.dropBox();
                this.mockFrame = null;
            }
            if (!this.mockFrame || this.mockDirty) {
                if (!this.mockScene) {
                    const { TbtPreview } = require('./tbt_preview');
                    const { TbtClock } = require('./tbt_clock');
                    this.mockScene = new TbtPreview(this.liveSample);
                    this.mockClock = new TbtClock();
                }
                const pixels = this.mockScene.compose(this.settings, { width: w, height: h });
                this.mockDirty = false;
                if (!pixels) {
                    this.mockFrame = null;
                    return this.dropBox();
                }
                if (this.mockFrame && this.mockFrame.pixels === pixels) return;
                this.mockFrame = require('./tbt_output').frameAt({ x: x - area.x, y: y - area.y }, pixels, area,
                    ++this.mockRevision);
            }
            const frame = this.mockFrame;
            const prior = this.strip.layers.get('hud_box');
            if (frame.place.x !== x || frame.place.y !== y) {
                frame.place.x = x;
                frame.place.y = y;
                if (prior) {
                    cr.set(prior.ref, { x, y });
                    prior.x = x;
                    prior.y = y;
                }
            }
            if (prior && prior.token === frame.token && prior.visible) return;
            if (!require('./tbt_output').upload(this.strip, cr, frame)) this.dropBox();
            else this.mockClock.commit();
            return;
        }
        const old = this.strip.layers.get('hud_box');
        if (old && old.w === w && old.h === h) {
            if (old.x !== x || old.y !== y) {
                cr.set(old.ref, { x, y });
                old.x = x;
                old.y = y;
            }
            return;
        }
        // Image texture size is immutable. Rebuild only on resize or reconnect.
        this.dropBox();
        const rgba = Buffer.alloc(w * h * 4);
        rgba.fill(255, 0, w * 4);
        rgba.fill(255, (h - 1) * w * 4);
        for (let row = 1; row < h - 1; row++) {
            const p = row * w * 4;
            rgba.writeUInt32LE(0xffffffff, p);
            rgba.writeUInt32LE(0xffffffff, p + (w - 1) * 4);
        }
        const ok = this.strip.show(cr, 'hud_box', { x, y, w, h, opacity: 1 },
            { iw: w, ih: h, rgba }, w + 'x' + h);
        if (!ok) this.dropBox();
    }

    render(icon, stage, mark = this.mark) {
        // A fully transparent tile must not keep a HUD surface reserved.
        if (icon && this.modeOpacity() === 0) icon = null;
        const old = this.modeIcon, previous = this.frame;
        this.modeIcon = icon;
        this.frame = stage;
        const changed = this.mark !== mark;
        // present() can be deferred while the target is parked. Invalidate
        // our previous letter immediately so it cannot return on release.
        if (changed && /^[PRN]$/.test(this.mark)) {
            this.hideMark(this.mark);
            this.drawnMark = null;
        }
        this.mark = mark;
        const next = icon || (stage !== null ? 'shift' : mark ? 'gear' : this.boxActive ? 'box' : null);
        if (this.value !== next) return this.setVisual(next);
        if (changed || old !== icon || previous !== stage) this.present();
    }

    setFrame(stage, mark = this.mark) {
        if (mark && /^[123]$/.test(mark) && !this.logicOpacity()) mark = null;
        if (this.frame !== stage || mark !== this.mark) return this.render(this.modeIcon, stage, mark);
        const cameras = this.lights.cameras;
        if (stage !== null && cameras && (this.lastCamera !== cameras.get('hud') ||
            this.cameraRevision !== cameras.revision)) this.present();
    }

    loadStrip() {
        const read = openPack('gear');
        const sizes = JSON.parse(read('sizes.json').toString('utf8'));
        const sprites = {};
        for (const part of Object.keys(sizes)) {
            if (part.indexOf('shift_light_hud_') !== 0) continue;
            const rgba = read(part + '.rgba');
            if (rgba.length !== 402 * 35 * 4) throw new Error('Bad HUD sprite: ' + part);
            sprites[part] = { iw: 402, ih: 35, rgba };
        }
        return sprites;
    }

    placeLight() {
        const scale = this.settings.get('hudShiftScale') / 100;
        const w = Math.round(402 * scale), h = Math.round(35 * scale);
        const box = layout.hud.window;
        const cx = this.settings.get('hudShiftX'), cy = this.settings.get('hudShiftY');
        // Local centre anchor. Keep the whole scaled image in the visible
        // window. Below the top strip only the right lane clears HUD_BMW.
        const x = box.x + Math.max(0, Math.min(box.width - w, cx - Math.round(w / 2)));
        const bottom = x < 350 ? 235 : box.y + box.height;
        const y = Math.max(box.y, Math.min(bottom - h, box.y + cy - Math.round(h / 2)));
        this.strip.lightLayout = {
            x, y,
            w, h, opacity: 1,
        };
    }

    pauseLight() { this.strip.hideCamera(); this.strip.stopLight(this.client); }
    owns(ref) { return super.owns(ref) || this.strip.owns(ref); }
    hasImage() { return this.strip.layers.has('hud_box') || this.markLayers.size > 0 || !!this.ref || !!this.strip.light || !!(this.strip.camera && this.strip.camera.visible); }

    place() {
        super.place();
        this.moveIndicator();
    }

    modeOpacity() {
        return opacityScale(this.settings.get('hudModeOpacity'));
    }

    logicOpacity() {
        return opacityScale(this.settings.get('hudDriveLogicOpacity'));
    }

    updateModeOpacity() {
        if (!this.ref || !this.client || !this.client.ready) return;
        this.client.set(this.ref, { opacity: this.modeOpacity() });
    }

    moveIndicator() {
        this.drawnMark = null;
        if (this.mark) this.present();
    }

    drawIndicator(cr) {
        const surface = this.strip;
        const light = surface.light && surface.lightBox;
        const camera = surface.camera && surface.camera.visible && surface.camera.box;
        const warning = camera ? this.cameraRevision : null;
        if (this.drawnMark === this.mark && this.drawnLight === light &&
            this.drawnCamera === warning && this.drawnIcon === this.ref) return;
        const hide = (id) => this.hideMark(id);
        // A calibrated position may collide with a warning that appeared
        // later. Suppress only our new mark, including the whole DL stack.
        const tiles = [];
        let blocked = false;
        if (this.mark) {
            try {
                if (!this.tiles) this.tiles = sprites(true);
                const scale = /^[123]$/.test(this.mark) ? this.logicOpacity() : 1;
                hudTiles(this.mark, this.tiles, this.settings, (key, x, y, w, h, opacity) => {
                    const win = layout.hud.window;
                    const box = { x: win.x + x, y: win.y + y, w, h, opacity: opacity * scale };
                    if (intersects(box, light) || intersects(box, camera) ||
                        (this.ref && intersects(box, { x: this.lastX, y: this.lastY, w: this.width, h: this.lastH }))) {
                        blocked = true;
                    }
                    tiles.push({ key, box });
                });
            } catch (err) {
                this.markLayers.forEach(hide);
                this.log.warn('HUD gear: ' + err);
                return;
            }
        }
        if (blocked) tiles.length = 0;
        for (const id of this.markLayers) {
            if (!tiles.some((tile) => tile.key === id)) hide(id);
        }
        for (const { key, box } of tiles) {
            if (!surface.show(cr, key, box, this.tiles[key], key)) {
                hide(key);
                this.markLayers.forEach(hide);
                this.log.warn('HUD gear: unavailable ' + key);
                return;
            }
            if (this.traceLetter && /^[PRN]$/.test(key) && !this.markLayers.has(key)) {
                this.traceLetter('show-request', key);
            }
            this.markLayers.add(key);
        }
        this.drawnMark = this.mark;
        this.drawnCamera = warning;
        this.drawnLight = light;
        this.drawnIcon = this.ref;
    }

    draw() {
        const cr = this.client;
        if (!this.supports(cr)) return this.drop();
        if (this.modeIcon && (!this.ref || this.lastIcon !== this.modeIcon)) {
            super.draw();
            this.lastIcon = this.modeIcon;
        } else if (!this.modeIcon && this.ref) super.drop();
        this.drawLights(cr);
        this.drawIndicator(cr);
        this.drawBox(cr);
    }

    drawLights(cr) {
        if (this.frame === null) return this.pauseLight();
        if (this.lastOutput !== this.frame) {
            if (this.frame === 'camera' || this.lastOutput === 'camera') this.trace('overlay ' + this.frame);
            this.lastOutput = this.frame;
        }
        const cameras = this.lights.cameras;
        this.lastCamera = cameras && cameras.get('hud');
        this.cameraRevision = cameras && cameras.revision;
        if (this.lastCamera && !this.strip.lightLayout) this.placeLight();
        if (this.lastCamera) this.strip.drawCamera(cr);
        else this.strip.hideCamera();
        if (this.frame === 'camera') return this.strip.stopLight(cr);
        if (!this.strip.sprites) {
            try { this.strip.sprites = this.loadStrip(); }
            catch (e) {
                this.log.warn('HUD Shift Light: ' + e);
                this.strip.sprites = {};
            }
        }
        if (!this.strip.sprites.shift_light_hud_red) {
            if (this.lights.cameras) this.lights.cameras.note('hud shift layer', 'missing pack');
            return this.strip.stopLight(cr);
        }
        if (!this.strip.lightLayout) this.placeLight();
        this.strip.displayLight(cr, this.frame);
    }

    drop() {
        this.clearMock();
        this.drawnMark = this.drawnCamera = this.drawnLight = this.drawnIcon = null;
        this.markLayers.clear();
        this.lastIcon = null;
        if (this.client) this.strip.drop(this.client);
        super.drop();
    }

    dispose() {
        this.liveSample = null;
        this.clearMock();
        super.dispose();
        this.strip.sprites = null;
        this.tiles = null;
    }

    // cluster-render expects target pixels. Both image() and set() go
    // through these accessors, always starting from the saved local values.
    x() { return layout.hud.window.x + super.x(); }
    y() { return layout.hud.window.y + super.y() - this.ih; }
}

module.exports = { Hud };
