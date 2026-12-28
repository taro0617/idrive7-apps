'use strict';

// App-only decoder: no provider names, values or units are inferred from the
// current FES, phone, speed-limit sign, average speed, guide icon or route.
const { Canvas } = require('./kit/canvas');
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
function poll(signals, receive) {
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
            const late = Date.now() - began > 1000;
            tracking = !late && !!value;
            receive(tracking ? value : null, late ? 'late reply' : tracking ? 'query' : reason);
        } catch (_) {
            if (closed) return;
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
        if (this.reasons[key] === status) return;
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
            this.stopQuery = poll(signals, (v, issue) => this.input('list', v, issue));
        }
        this.compute();
    }

    clear() {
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
        const validSpeed = Number.isFinite(this.speed) && now - this.speedAt < 1500;
        const excess = data && validSpeed ? this.speed - data.limit : null;
        const old = this.live, oldMap = this.mapLive;
        // HUD retains its own distance filter and user thresholds. A measured
        // zero is a final MAP sample only, never a fabricated arrival.
        this.live = this.sample(old, data, data && data.distance > 0 &&
            data.distance <= this.settings.get('CameraWarning'), excess !== null && excess >= this.settings.get('CameraThreshold'));
        this.mapLive = this.sample(oldMap, data, data && data.distance <= 600, excess !== null && excess >= 4);
        const changed = old !== this.live || oldMap !== this.mapLive;
        const flash = (this.live && this.live.flash) || (this.mapLive && this.mapLive.flash);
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
        const period = surface.prefix === 'cluster' ? 500 : this.settings.get('CameraInterval');
        if (this.outputs.has(surface) && surface.period === period) return;
        const now = Date.now();
        surface.period = period;
        surface.next = now + period;
        surface.red = true;
        this.outputs.add(surface);
        this.scheduleFlash(now);
    }

    // One deadline for both targets. The normal HUD setting is 500 ms,
    // but a saved HUD rate must not change the MAP cadence.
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

// Cache only the small source sprites. Compose changed digit runs into two
// independent textures. The two ring textures never contain the numbers.
let sprites;
function assets() {
    if (sprites !== undefined) return sprites;
    const load = openPack('gear'), sizes = JSON.parse(load('sizes.json').toString());
    const out = {};
    for (const id of Object.keys(sizes)) {
        if (!id.startsWith('camera_')) continue;
        const size = sizes[id];
        const rgba = load(id + '.rgba');
        const image = { iw: size[0], ih: size[1], rgba };
        if (/\d$/.test(id)) {
            image.alpha = new Uint8Array(size[0] * size[1]);
            image.atlasW = size[0];
            for (let i = 0; i < image.alpha.length; i++) image.alpha[i] = rgba[i * 4 + 3];
        }
        out[id.slice(7)] = image;
    }
    sprites = out.on && out.off && Object.keys(out).length === 22 ? out : null;
    return sprites;
}

function digits(images, key, number, h, gap, maxWidth) {
    const glyphs = String(number).split('').map((n) => images[key + n]);
    const ratio = glyphs.reduce((w, g) => w + g.iw / g.ih, 0);
    const spaces = gap * (glyphs.length - 1);
    h = Math.max(1, Math.min(h, Math.floor((maxWidth - spaces) / ratio)));
    const widths = glyphs.map((g) => Math.max(1, Math.round(g.iw * h / g.ih)));
    return {
        width: widths.reduce((w, v) => w + v, spaces),
        paint(cv, x, y) {
            glyphs.forEach((g, i) => {
                const ink = key === 'limit' ? [0, 0, 0, 255] : [255, 255, 255, 255];
                cv._blit(g, 0, 0, g.iw, g.ih, Math.round(x), Math.round(y - h / 2), h / g.ih, ink);
                x += widths[i] + gap;
            });
        },
    };
}

const ids = ['camera_on', 'camera_off', 'camera_limit', 'camera_distance'];
class Widget {
    constructor(surface) {
        if (surface.target === 'map') return new (require('./map_camera').MapCamera)(surface);
        this.surface = surface;
        this.model = surface.lights.cameras;
        this.prefix = 'hud';
        this.visible = false;
    }

    show(key, box, source, token) {
        const s = this.surface, old = s.layers.get(key);
        if (old && (old.w !== box.w || old.h !== box.h)) {
            this.cr.drop(old.ref);
            s.layers.delete(key);
        }
        if (!source && !s.layers.has(key)) return false;
        return s.show(this.cr, key, Object.assign({ opacity: 1 }, box), source, token);
    }

    conceal(key) {
        const layer = this.surface.layers.get(key);
        if (layer && layer.visible && this.cr) {
            this.cr.set(layer.ref, { visible: false });
            layer.visible = false;
        }
    }

    hide() {
        this.model.leave(this);
        if (this.visible) ids.forEach((id) => this.conceal(id));
        this.visible = false;
        this.last = null;
    }

    ring(red) {
        const key = red ? ids[0] : ids[1];
        if (!this.show(key, this.box, red ? sprites.on : sprites.off, key)) {
            this.model.note(this.prefix + ' layer', 'ring upload failed');
            return this.hide();
        }
        this.conceal(red ? ids[1] : ids[0]);
    }

    draw(cr, anchor, data) {
        if (!data || !anchor) return this.hide();
        if (this.last === data && this.anchor === anchor && this.revision === this.model.revision &&
            this.cr === cr && this.surface.layers.has(ids[2]) && this.surface.layers.has(ids[3])) return;
        const hud = this.prefix === 'hud';
        const opt = (key) => this.surface.settings.get(this.prefix + 'Camera' + key);
        let img;
        try { img = assets(); }
        catch (err) { this.model.note(this.prefix + ' assets', String(err)); return this.hide(); }
        if (!img) { this.model.note(this.prefix + ' assets', 'incomplete pack'); return this.hide(); }
        this.cr = cr;
        const h = opt('Height') || anchor.h;
        const dh = Math.round(h * opt('DistanceHeight') / 100);
        const uh = Math.round(dh * opt('UnitHeight') / 100);
        const gap = opt('DistanceGap');
        const count = Math.max(3, String(this.surface.settings.get('CameraWarning')).length);
        const cell = Math.max.apply(null, Array.from('0123456789', (i) => {
            const g = img['metres' + i];
            return Math.round(dh * g.iw / g.ih);
        }));
        const area = count * cell + gap * (count - 1);
        const unit = Math.ceil(Math.max(uh, new Canvas(1, 1).textWidth('m', uh)));
        const width = area + opt('UnitGap') + unit;
        const total = h + opt('IconGap') + width;
        const left = hud ? 120 : 286, right = hud ? 680 : 790;
        const top = hud ? 100 : 72;
        const edge = opt('X') ? opt('X') + (hud ? left : 0) : anchor.x + anchor.w;
        const x = Math.max(left, Math.min(right, edge) - total);
        const bottom = hud ? (x < 350 ? 235 : 380) : 440;
        const cy = opt('Y') ? opt('Y') + (hud ? top : 0) : anchor.y + anchor.h / 2;
        const half = Math.max(h / 2, dh / 2 + Math.abs(opt('DistanceY')), uh / 2 + Math.abs(opt('UnitY')));
        if (total > right - left || half * 2 > bottom - top) {
            this.model.note(this.prefix + ' layout', 'outside viewport');
            return this.hide();
        }
        const y = Math.round(Math.max(top + half, Math.min(bottom - half, cy)));
        this.box = { x, y: y - Math.floor(h / 2), w: h, h };
        const layer = (id, box, key, paint) => {
            const old = this.surface.layers.get(id);
            const token = key.join('/');
            if (old && old.w === box.w && old.h === box.h && old.token === token) return this.show(id, box, null, token);
            const cv = new Canvas(box.w, box.h);
            paint(cv);
            return this.show(id, box, { iw: box.w, ih: box.h, rgba: Buffer.from(cv.d.buffer) }, token);
        };
        this.visible = true;
        const lh = Math.round(h * opt('LimitHeight') / 100);
        const lg = opt('LimitGap');
        const sign = Object.assign({}, this.box, {
            x: Math.max(left, Math.min(right - h, x + opt('LimitX'))),
            y: Math.max(top, Math.min(bottom - h, this.box.y + opt('LimitY'))),
        });
        const line = { x: x + h + opt('IconGap'), y: y - Math.floor(half), w: width, h: Math.ceil(half * 2) };
        if (!layer(ids[2], sign, [data.limit,h,lh,lg], (cv) => {
            const run = digits(img, 'limit', data.limit, lh, lg, h * 0.64);
            run.paint(cv, (h - run.width) / 2, h / 2);
        }) || !layer(ids[3], line, [data.distance,width,line.h,dh,gap,uh,opt('UnitGap'),opt('DistanceY'),opt('UnitY')], (cv) => {
            const run = digits(img, 'metres', data.distance, dh, gap, area);
            run.paint(cv, area - run.width, Math.floor(half) + opt('DistanceY'));
            cv.text('m', width, Math.floor(half) + Math.round(uh * 0.3) + opt('UnitY'), uh, '#ffffff',
                { align: 'right', font: 'label', literal: true });
        })) {
            this.model.note(this.prefix + ' layer', 'digit upload failed');
            return this.hide();
        }
        this.last = data;
        this.anchor = anchor;
        this.revision = this.model.revision;
        if (data.flash) this.model.join(this);
        else this.model.leave(this);
        this.ring(!data.flash || this.red);
        this.model.note(this.prefix + ' layer', this.visible ? 'queued ' + data.kind : 'ring upload failed');
    }
}
module.exports = { Cameras, Widget, nearest, event, metres, readSpeed, speedInput, names, query };
