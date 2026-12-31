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

// Guidance speedCameraInfo.cameraIcon is a ResourceID. The catalogue
// does not enumerate this HU's IDs. Only verified point-camera IDs belong here.
const combinedIds = new Set();
function cameraIcon(event) {
    const icon = event && event.speedCameraInfo && event.speedCameraInfo.cameraIcon;
    if (!icon || icon.valid !== true || typeof icon.id !== 'string') return null;
    // Never record URLs, paths, arbitrary text, coordinates or VINs.
    if (!/^[A-Za-z0-9_.-]{1,64}$/.test(icon.id) || /^[A-HJ-NPR-Z0-9]{17}$/i.test(icon.id)) return null;
    return icon.id;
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
    const icon = cameraIcon(point);
    const decoded = { kind: icon && combinedIds.has(icon) ? 'combined' : kind, limit, distance };
    if (icon) decoded.iconId = icon;
    return decoded;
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

const { poll } = require('./camera_query');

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
            this.stopQuery = poll(signals, (v, issue) => this.input('list', v, issue), this.debug, { names, query, nearest, links: this.navLinks });
        }
        this.compute();
    }

    clear() {
        if (this.debug && this.previousKind) this.debug.event('camera.transition', { from: this.previousKind, state: 'reset' });
        this.previousKind = null;
        clearTimeout(this.expiry);
        this.expiry = null;
        this.lastCameraIcon = null;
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
            if (sample && sample.iconId) this.lastCameraIcon = sample.iconId;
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
const { Widget } = require('./hud_camera');

module.exports = { combinedIds, cameraIcon, Cameras, Widget, nearest, event, metres, readSpeed, speedInput, names, query };
