'use strict';

// App-only decoder: no provider names, values or units are inferred from the
// current FES, phone, speed-limit sign, average speed, guide icon or route.
const { layout } = require('./layout');
const openPack = require('./binary');
const names = {
    dart: 'conclusiveDart',
    query: 'queryContent',
    speedKey: 'statusCarSpeed2',
    speedAttr: 'speedVehicleCentreOfGravity',
    config: 'viewConfigs',
    error: 'GuidanceEventListError',
    view: 'viewContent',
    events: 'eventsInView',
    cell: 'maneuver',
    point: 'speedCamera',
    section: 'speedSectionCamera',
    limit: 'speedLimitAssistInfo',
    formatted: 'formattedDistance',
    length: 'formattedLength',
    inside: 'isInsideEvent',
    invalid: 'unreliable',
    speedUnit: 'speedUnit',
    kmh: 'KM_P_H',
    meter: 'METER',
    guidance: 'de.bmw.infotainment.navigation.guiding.Guidance',
    list: 'de.bmw.infotainment.navigation.guiding.GuidanceEventList',
    instance: 'Main_Instance',
    vehicle: 'de.bmw.infotainment.vehicle.Vehicle2',
    unitKmh: 1
};
const speedInput = { validSample: (v) => readSpeed(v) !== null, id: 'SPEED', iface: names.vehicle, fields: [names.speedKey] };
const speedScale = 0.015625;
function query() {
    return { viewConfigs: [{
        viewport: { startPoint: { anchorPoint: { standardReferencePoint: 'CCP' }, offsets: [] }, maxElementCount: 8, endPoints: [],
            includedTypes: ['INCLUDE_SPEED_CAMERA'] },
        options: [], minimumUpdateIntervalMs: 1000, segmentItemRasterLength: 100,
    }] };
}

function metres(value) {
    if (!value || typeof value.distance !== 'string') return null;
    const unit = value.unit;
    const factor = unit === names.meter || unit === 4 ? 1 :
        unit === 'KM' || unit === 1 ? 1000 : null;
    // rawDistance's base unit isn't specified. Use the co-located formatted
    // magnitude and explicit unit. Never parse a localized thousands separator.
    const suffix = factor === 1000 ? /\s*km$/i : /\s*m$/i;
    const n = value.distance.trim().replace(suffix, '');
    if (factor === 1 && n === '0') return 0;
    if (factor === 1 && /[.,]/.test(n)) return null;
    if (!factor || !/^\d{1,5}(?:[.,]\d{1,2})?$/.test(n)) return null;
    const result = Number(n.replace(',', '.')) * factor;
    return Number.isFinite(result) && result > 0 ? Math.ceil(result) : null;
}

function event(union, issue) {
    if (!union || typeof union !== 'object') return null;
    const point = union[names.point], section = union[names.section];
    const obj = point || section;
    if (!obj) return null;
    function reject(message) {
        if (issue) issue(message);
        return null;
    }
    if ((point && section) || obj[names.invalid]) return reject('unreliable event');
    if (!obj[names.formatted]) return reject('no distance');
    const opt = obj[names.limit];
    if (!opt || Object.prototype.hasOwnProperty.call(opt, 'nil')) return reject('no limit');
    const value = opt.value;
    const info = value && value.reason && value.reason.speedLimitInfo;
    if (!info || (info.speedUnit !== names.kmh && info.speedUnit !== names.unitKmh)) return reject('limit schema/unit');
    const limit = info.speedLimit;
    if (!Number.isInteger(limit) || limit <= 0 || limit > 999) return reject('invalid limit');
    const distance = metres(obj[names.formatted]);
    if (distance === null) return reject('invalid distance/unit');
    // A range has only one orientation at a time. Inside the event the
    // countdown must be a reported remaining distance, never a full length.
    if (section && typeof section[names.inside] !== 'boolean') return null;
    const kind = point ? 'point' : section[names.inside] ? 'end' : 'start';
    if (kind === 'end') {
        const length = metres(section[names.length]);
        if (length && distance > length) return null;
    }
    return { kind, limit, distance };
}

function nearest(result, issue) {
    // GuidanceEventListError extends GenericListError (NO_ERROR = 0).
    const code = result && result[names.error];
    if (code !== undefined && code !== 0 && code !== 'NO_ERROR') {
        if (issue) issue('query error ' + String(code).slice(0, 32));
        return null;
    }
    const views = result && result[names.view];
    if (!Array.isArray(views)) {
        if (issue) issue('missing view');
        return null;
    }
    let best = null;
    for (const view of views) {
        const rows = view && view[names.events];
        if (!Array.isArray(rows)) continue;
        for (const item of rows) {
            const union = item && (item[names.cell] || item);
            const next = event(union, issue);
            if (next && (!best || next.distance < best.distance)) best = next;
        }
    }
    return best;
}

function readSpeed(v) {
    const n = v && v[names.speedAttr];
    return Number.isInteger(n) && n >= 0 && n < 65535 ? n * speedScale : null;
}

// One optional read-only proxy. A request is never queued behind another
// camera read. The timer is armed only while one of the targets is enabled.
function poll(signals, receive, debug) {
    let nextRead = 0, tracking = false;
    function wake() {
        if (!closed && !busy && failures < 3 && online !== false && !timer && Date.now() >= nextRead) ask();
    }
    let closed = false, proxy = null, timer, busy = false, epoch = 0, online = null, failures = 0;
    function cancel(p) {
        if (p && p.shutdown) Promise.resolve().then(() => p.shutdown()).catch(() => {});
    }
    function schedule(ms) {
        clearTimeout(timer);
        if (!closed) timer = setTimeout(() => { timer = null; ask(); }, ms);
    }
    function availability(p, up) {
        if (closed || proxy !== p || online === up) return;
        online = up;
        epoch++;
        if (!up) {
            clearTimeout(timer);
            timer = null;
            receive(null, 'offline');
        } else {
            failures = 0;
            if (!busy) schedule(0);
        }
    }
    async function ask() {
        if (closed || busy || online === false) return;
        busy = true;
        let delay = 1000;
        try {
            if (!proxy) {
                const p = await signals.proxy(names.list, names.instance);
                if (closed) return cancel(p);
                proxy = p;
                if (signals.onAvailable) await signals.onAvailable(p, (up) => availability(p, !!up));
                if (closed) return;
                if (online === null && p.isAvailable && p.isAvailable()) availability(p, true);
                if (online === false) return;
            }
            const revision = epoch, began = Date.now();
            const reply = await signals.call(proxy, names.query, query(), 900);
            if (closed || revision !== epoch) return;
            failures = 0;
            delay = Math.max(0, 1000 - (Date.now() - began));
            let reason = 'no camera in view';
            const value = nearest(reply, (why) => { reason = why; });
            if (debug && debug.ready) {
                try { require('./debug_events').queryResult(debug, reply, value, reason); }
                catch (_) { debug.event('camera.projection.failed', {}, 'error'); }
            }
            const late = Date.now() - began > 1000;
            if (debug && late) debug.event('camera.timeout', { method: names.query, ms: Date.now() - began }, 'error');
            tracking = !late && !!value;
            receive(tracking ? value : null, late ? 'late reply' : tracking ? 'query' : reason);
        } catch (_) {
            if (closed) return;
            if (debug) debug.event('camera.query.failed', { method: names.query }, 'error');
            receive(null, 'failed');
            tracking = false;
            if (++failures >= 3) {
                const stale = proxy;
                proxy = null;
                online = null;
                epoch++;
                cancel(stale);
                receive(null, 'retry limit');
            } else delay = 2000;
        } finally {
            busy = false;
            nextRead = Date.now() + delay;
            if (!closed && online !== false && (tracking || (failures > 0 && failures < 3))) schedule(delay);
        }
    }
    ask();
    const stop = () => {
        closed = true;
        clearTimeout(timer);
        const current = proxy;
        proxy = null;
        cancel(current);
    };
    stop.wake = wake;
    return stop;
}

const preview = { kind: 'preview', limit: 80, distance: 600, flash: false };

class Cameras {
    constructor(settings, refresh, log) {
        this.log = log || (() => {});
        this.reasons = Object.create(null);
        this.lastLog = Object.create(null);
        this.settings = settings;
        this.refresh = refresh;
        this.outputs = new Set();
        this.timer = null;
        this.speed = null;
        this.mapLive = this.live = null;
        this.session = false;
    }

    note(key, status, values) {
        if (this.debug && /layer|assets/.test(key)) this.debug.event('camera.error', { key }, 'error');
        if (this.reasons[key] === status) return;
        if (this.debug && this.debug.ready && /^(?:hud|cluster|display|speed)$/.test(key)) {
            this.debug.event('camera.status', { key, status }, /failed|invalid|timeout/.test(status) ? 'error' : null);
        }
        this.reasons[key] = status;
        const now = Date.now();
        if (this.lastLog[key] && now - this.lastLog[key] < 3000) return;
        this.lastLog[key] = now;
        this.log('Camera ' + key + '=' + status + (values || ''));
    }

    enabled(prefix) {
        return this.settings.get(prefix + 'CameraEnabled') === true;
    }

    get(prefix) {
        if (!this.session) return null;
        if (this.settings.get(prefix + 'CameraPreview') === true) {
            if (prefix !== 'cluster') return preview;
            const metres = this.settings.get('clusterCameraPreviewDistance');
            const distance = Number.isInteger(metres) && metres >= 0 && metres <= 600 ? metres : preview.distance;
            if (!this.mapPreview || this.mapPreview.distance !== distance) {
                this.mapPreview = Object.assign({}, preview, { distance });
            }
            return this.mapPreview;
        }
        if (!this.enabled(prefix)) return null;
        return prefix === 'cluster' ? this.mapLive : this.live;
    }

    start(signals, native, active, actual) {
        this.revision = (this.revision || 0) + 1;
        this.session = active;
        this.actual = actual;
        if (!actual) {
            const stop = this.stopQuery;
            this.stopQuery = null;
            if (stop) stop();
            this.clear();
            return;
        }
        if (!this.stopQuery && native && signals.proxy && signals.call) {
            this.stopQuery = poll(signals, (v, issue) => this.input('list', v, issue), this.debug);
        }
        this.compute();
    }

    clear() {
        if (this.debug && this.previousKind) this.debug.event('camera.transition', { from: this.previousKind, state: 'reset' });
        this.previousKind = null;
        clearTimeout(this.expiry);
        this.expiry = null;
        this.dart = this.list = this.mapLive = this.live = this.speed = null;
        this.nextWake = this.speedAt = 0;
        this.until = 0;
        this.stopFlash();
    }

    input(source, data, reason) {
        if (!this.actual) return;
        const now = Date.now();
        if (source === 'speed') {
            const v = readSpeed(data);
            if (v > 0 && this.stopQuery && now >= (this.nextWake || 0)) {
                this.nextWake = now + 1000;
                this.stopQuery.wake();
            }
            const fresh = now - this.speedAt < 1500;
            this.speedAt = now;
            if (fresh && v === this.speed) return;
            this.speed = v;
            this.note('speed', v === null ? 'invalid/offline' : 'received', v === null ? '' : ' km/h=' + v);
        } else {
            let status = reason || 'no camera';
            const sample = source === 'dart' ? event(data && data[names.cell], (why) => { status = why; }) : data;
            if (this.debug && this.debug.ready) this.debug.event('camera.parse',
                { source, sample, status: sample ? 'valid' : status },
                !sample && /error|late|failed|limit$|unreliable|offline|invalid/.test(status) ? 'error' : null, 'parse/' + source);
            this[source] = sample ? { value: sample, until: now + 2250 } : null;
            // Independent providers. An empty list cannot cancel a fresh Dart.
            this.note(source, sample ? sample.kind : status, sample ?
                ' limit=' + sample.limit + ' distance=' + sample.distance : '');
        }
        if (this.compute()) this.refresh();
    }

    compute() {
        const now = Date.now();
        for (const source of ['dart', 'list']) {
            if (this[source] && this[source].until <= now) this[source] = null;
        }
        const latest = this.list && this.dart && this.dart.value.distance < this.list.value.distance ?
            this.dart : this.list || this.dart;
        const data = latest && latest.value;
        if (this.debug && this.debug.ready) {
            const key = data && data.kind;
            if (key !== this.previousKind) {
                this.debug.event('camera.transition', { from: this.previousKind || null, to: key || null,
                    state: data ? 'received' : 'cleared', sample: data });
                this.previousKind = key;
            }
        }
        const validSpeed = Number.isFinite(this.speed) && now - this.speedAt < 1500;
        const excess = data && validSpeed ? this.speed - data.limit : null;
        const old = this.live, oldMap = this.mapLive;
        // Only use labelled HUD cells. Never round an unsupported limit.
        this.live = this.sample(old, data, data && data.distance > 0 && data.distance <= 600 &&
            data.limit >= 5 && data.limit <= 160 && data.limit % 5 === 0, excess !== null && excess >= 4);
        this.mapLive = this.sample(oldMap, data, data && data.distance <= 600, excess !== null && excess >= 4);
        const changed = old !== this.live || oldMap !== this.mapLive;
        const flash = (this.live && this.live.flash) || (this.mapLive && this.mapLive.flash);
        if (changed && this.debug) this.debug.event('camera.display', {
            previous: oldMap || old, current: data, hud: this.live, map: this.mapLive,
            kmh: validSpeed ? this.speed : null, excess, flash: !!flash
        });
        if (changed) this.note('display', !data ? 'ended/expired' : !this.live && !this.mapLive ? 'outside warning distance' :
            !validSpeed ? 'steady: speed unavailable' : flash ? 'flash' : 'steady',
            data ? ' limit=' + data.limit + ' distance=' + data.distance + ' km/h=' + this.speed : '');
        // Same speed and distance samples extend the deadline without
        // recreating a timer or refreshing either instrument.
        const deadline = Math.min(this.list ? this.list.until : Infinity, this.dart ? this.dart.until : Infinity,
            flash ? this.speedAt + 1500 : Infinity);
        if (this.expiry && this.until > deadline) {
            clearTimeout(this.expiry);
            this.expiry = null;
        }
        if (!this.expiry && Number.isFinite(deadline)) {
            this.until = deadline;
            this.expiry = setTimeout(() => {
                this.expiry = null;
                if (this.compute()) this.refresh();
            }, Math.max(1, deadline - now));
        }
        return changed;
    }

    sample(old, data, active, flash) {
        if (!active) return null;
        if (old && old.distance === data.distance && old.limit === data.limit && old.flash === flash &&
            old.kind === data.kind) return old;
        return Object.assign({}, data, { flash });
    }

    join(surface) {
        if (this.outputs.has(surface)) return;
        const period = 500;
        const now = Date.now();
        surface.period = period;
        surface.next = now + period;
        surface.red = true;
        this.outputs.add(surface);
        this.scheduleFlash(now);
    }

    // Share one clock while allowing either display to join mid-cycle.
    scheduleFlash(now) {
        let next = Infinity;
        for (const surface of this.outputs) next = Math.min(next, surface.next);
        if (this.timer && this.deadline === next) return;
        if (this.timer) clearTimeout(this.timer);
        this.deadline = next;
        this.period = next - now;
        this.timer = setTimeout(() => {
            this.timer = null;
            const time = Date.now();
            for (const surface of this.outputs) {
                if (time < surface.next) continue;
                const ticks = 1 + Math.floor((time - surface.next) / surface.period);
                surface.next += ticks * surface.period;
                if (ticks % 2) {
                    surface.red = !surface.red;
                    surface.ring(surface.red);
                }
            }
            if (this.outputs.size) this.scheduleFlash(time);
        }, Math.max(1, this.period));
    }

    stopFlash() {
        clearTimeout(this.timer);
        this.timer = null;
        this.outputs.clear();
    }

    leave(surface) {
        if (!this.outputs.delete(surface)) return;
        surface.red = true;
        if (!this.outputs.size) this.stopFlash();
        else this.scheduleFlash(Date.now());
    }
}

// The packed HUD sheets are straight RGBA8. Coordinates refer to the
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
        if (frame.limit !== data.limit || frame.distance !== data.distance) {
            const cell = img.cells[data.limit / 5 - 1];
            img.backgrounds[index].copy(frame.rgba);
            over(frame.rgba, img.limits[index], 504, cell[0], cell[1], 42, 42, 4, 5);
            distanceLine(frame.rgba, img, data.distance);
            frame.limit = data.limit;
            frame.distance = data.distance;
            frame.token = data.limit * 1000 + data.distance;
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

module.exports = { Cameras, Widget, nearest, event, metres, readSpeed, speedInput, names, query };
