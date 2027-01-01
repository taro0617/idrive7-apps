'use strict';

// Only project known signal fields. Never serialize an SDK struct, an
// exception, a diagnostic packet, a route, or a renderer pixel buffer.
const probe = require('./drive_probe');
const { member, decode } = require('./mode');
const { program, logic } = require('./gearbox');
const { names, readSpeed, cameraIcon } = require('./camera');
const { readRpm } = require('./vehicle');

function scalar(v) {
    if (typeof v === 'boolean' || Number.isFinite(v) || v === null) return v;
    if (typeof v === 'string' && /^[A-Za-z0-9_+.-]{1,64}(?: (?:m|km))?$/.test(v) && !/^[A-HJ-NPR-Z0-9]{17}$/i.test(v)) return v;
    return undefined;
}
function fields(v, allow, depth) {
    if (v === null || typeof v !== 'object') return scalar(v);
    if (!depth || Buffer.isBuffer(v)) return undefined;
    if (Array.isArray(v)) return v.slice(0, 16).map((item) => fields(item, allow, depth - 1));
    const out = {};
    const keys = Object.keys(v);
    for (const k of keys.slice(0, 64)) {
        if (!allow.test(k) || /password|credential|secret|token|address|location|route|phone|user|device|serial|vin|auth|account|identifier|destin|coordinate|latitude|longitude/i.test(k)) continue;
        if (/^(?:name|value)$/i.test(k) && keys.length > 3) continue;
        out[k] = fields(v[k], allow, depth - 1);
    }
    return out;
}
const vehicleFields = /^(?:name|value|dummy[1-8]|(?:status|actual|display|control|crc|alive|counter|gap|state|mode|selection|gear|drive|engine|suspension|steering|chassis|damper|program|shift|mSystem|flap|lever|paddle|button|drivelogic|request|transmission|schalt|wahlhebel)\w*|\w*(?:lever|gear|stage|shift|program|selector|paddle|schalt|wahlhebel)\w*)$/i;
const cameraFields = /^(?:name|value|speedCamera|speedSectionCamera|speedLimitAssistInfo|reason|speedLimitInfo|speedLimit|speedUnit|formattedDistance|formattedLength|distance|unit|isInsideEvent|unreliable|type|cameraType|rawDistance|nil|eventType)$/;
function cameraRow(row) {
    const union = row && (row[names.cell] || row);
    if (!union || (!union[names.point] && !union[names.section])) return null;
    const selected = {};
    for (const type of [names.point, names.section]) {
        if (!union[type]) continue;
        selected[type] = fields(union[type], cameraFields, 7);
        const icon = cameraIcon(union[type]);
        if (icon && selected[type]) selected[type].iconId = icon;
    }
    return selected;
}
// Read-only probes. The same operationModeButtons wrapper has two publishers.
// Preserve the SDK enum shape and never interpret a diagnostic sample as an action.
const mikoKeys = /^statusFunctionButton[23459]MIKO$/;
const modeKeys = /^operationModeButton[123]$/;
function buttonFields(id, field) {
    if (id === 'MD' && field === 'statusActivationMIKO') return mikoKeys;
    if ((id === 'MD' || id === 'MYCAR') && field === 'operationModeButtons') return modeKeys;
    return null;
}

function filtered(id, field, v, raw) {
    let sample;
    if (field === names.dart) sample = cameraRow(v);
    else if (id === 'CP' || id === 'AA') sample = typeof v === 'boolean' ? v : null;
    else if (id === 'NAV') sample = fields(v, /^(name|value)$/, 2);
    else if (id === 'VIEW') {
        const hud = require('./hud_view');
        sample = { code: hud.selection(v), selector: fields(v && v[hud.member], /^(name|value)$/, 2) };
    }
    else if (id === 'SPEED') sample = v && scalar(v[names.speedAttr]);
    else if (id === 'RPM') sample = v && scalar(v.actualValueRPMEngineCrankshaft);
    else if (id === 'PT' && !raw) sample = fields(v, /^dummy[1-8]$/, 1);
    else sample = fields(v, vehicleFields, 4);
    return sample;
}

function received(d, id, field, v, source, valid, eventId, iface, rxAt) {
    if (!d.ready || (d.level === 'ERROR' && valid !== false)) return;
    try {
        const raw = d.level === 'RAW';
        if (!raw && valid !== false && (id === 'RPM' || id === 'SPEED')) return;
        let sample;
        const buttons = buttonFields(id, field);
        if (buttons) {
            const values = {};
            for (const key of Object.keys(v || {})) {
                if (buttons.test(key)) values[key] = fields(v[key], /^(name|value)$/, 1);
            }
            const row = { id, iface, field, source, eventId, rxAt, raw: values };
            if (source === 'snapshot') row.cached = true;
            // Identical notifications are evidence too. Do not coalesce or infer presses.
            if (raw && d.probes) d.probes.measure(row);
            d.event('button.signal', row);
            return;
        }
        sample = raw && probe.supports(id, field) ?
            probe.project(field, v, scalar) : filtered(id, field, v, raw);
        const data = { id, field, raw: sample };
        if (iface) data.iface = iface;
        if (source === 'snapshot') data.cached = true;
        if (raw) {
            data.source = source;
            data.valid = valid;
            if (source === 'Notification' && Number.isInteger(eventId)) data.eventId = eventId;
        }
        if (raw && d.probes) {
            data.rxAt = rxAt;
            d.probes.measure(data);
        }
        if (id === 'FES' && (field === probe.route.observedField || v && v[member] !== undefined)) {
            const parsed = decode(v && v[member]);
            data.mode = parsed.name;
            data.code = parsed.code;
            data.label = parsed.value;
            data.quality = parsed.quality;
        }
        if (id === 'SPEED') data.kmh = readSpeed(v);
        if (id === 'RPM') data.rpm = readRpm(v);
        if (id === 'MD' && v && v[logic] !== undefined) {
            data.program = scalar(v[program]);
            data.dl = scalar(v[logic]);
        }
        d.event('signal', data, valid === false ? 'error' : null, field);
    } catch (_) { d.event('signal.error', { id, field }, 'error'); }
}

function queryResult(d, reply, parsed, reason) {
    if (!d || !d.ready) return;
    const data = { iface: names.list, method: names.query, result: parsed,
        reason: /^query error/.test(reason) ? 'query error' : scalar(reason),
        code: reply && scalar(reply[names.error]) };
    if (d.level === 'RAW') {
        data.rows = [];
        const views = reply && reply[names.view];
        if (Array.isArray(views)) for (const view of views.slice(0, 8)) {
            if (data.rows.length >= 8) break;
            const rows = view && view[names.events];
            if (Array.isArray(rows)) for (const row of rows.slice(0, 8)) {
                const item = cameraRow(row);
                if (item) data.rows.push(item);
                if (data.rows.length === 8) break;
            }
        }
    }
    d.event('camera.list', data, typeof reason === 'string' && /^query error/.test(reason) ? 'error' : null, 'list');
}

function layer(d, target, image, box, result) {
    if (!d || !d.ready) return;
    d.event('render', { target, image, x: box.x, y: box.y, w: box.w, h: box.h,
        opacity: box.opacity, visible: box.visible !== false, result }, result === 'failed' ? 'error' : null,
        target + '/' + image);
}

module.exports = { buttonFields, received, queryResult, layer, scalar };
