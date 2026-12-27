'use strict';

// Host-only. Load with NODE_OPTIONS=--require=... in the existing BENCH.
// Its /signals endpoint already forwards values to run-app.js over IPC.
const path = require('path');
const { definitions } = require('../../dist/taro_drive_mode/source/javascript/vehicle');
const services = definitions().filter((s) => s.id !== 'FES');

function fixture(hu) {
    const peers = new Map();
    const signals = hu.ctx.signals;
    const spec = (iface) => services.find((s) => s.iface === iface);
    const subscriptions = [];
    const absent = new Set();
    const failed = new Set();
    const refused = new Set();
    signals.loadConfig = (iface) => {
        const unit = spec(iface);
        if (!unit || absent.has(unit.id)) throw new Error('BENCH missing interface');
        const fields = {};
        unit.fields.forEach((key) => { fields[key] = { event: {} }; });
        return { fields };
    };
    signals.proxy = async (iface, instance) => {
        const unit = spec(iface);
        if (instance !== (unit.instance || '1') || failed.has(unit.id)) throw new Error('BENCH proxy failure');
        const peer = {
            id: unit.id, handlers: {}, online: true,
            isAvailable() { return this.online; },
            shutdown() { if (peers.get(this.id) === this) peers.delete(this.id); },
        };
        peers.set(unit.id, peer);
        return peer;
    };
    signals.onAvailable = async (p, fn) => { p.notify = fn; fn(p.online); };
    signals.on = async (p, field, fn) => {
        if (refused.has(field)) throw new Error('BENCH field refused');
        p.handlers[field] = fn;
        subscriptions.push(field);
    };
    function inject(sample) {
        services.forEach((s) => {
            const p = peers.get(s.id), frame = sample[s.id];
            if (!frame || !p) return;
            if (typeof frame.online === 'boolean') {
                p.online = frame.online;
                if (p.notify) p.notify(frame.online);
            }
            if (!p.online) return;
            for (const name of s.fields) {
                if (p.handlers[name] && Object.prototype.hasOwnProperty.call(frame, name)) p.handlers[name](frame[name]);
            }
        });
    }
    return { inject, peers, absent, failed, refused, subscriptions };
}

module.exports = fixture;

// Only the existing BENCH child for this app gets the adapter. No native builds,
// shared Kit changes, listening ports, files or fallback samples.
const entry = process.argv[1];
if (entry && path.basename(entry) === 'run-app.js' && path.basename(process.argv[2] || '') === 'taro_drive_mode') {
    const stub = require(path.resolve(path.dirname(entry), '../kit/tools/hu-stub'));
    const create = stub.headUnit;
    stub.headUnit = function (stage, opts) {
        // Older BENCH includes the same decoder but does not export it.
        // Expose the exact BASE helper on this child only, never edit its Kit.
        const Car = require(path.join(stage, 'source/javascript/kit/car'));
        if (!Car.gearOf) Car.gearOf = require('../../kit/runtime/car').gearOf;
        const hu = create(stage, opts);
        const bench = fixture(hu);
        // This BENCH renders cluster/HUD only. Mirror the drawn CHECK strings
        // in its existing on-screen console, including FREEZE and page selection.
        const canvas = hu.ctx.canvas;
        let last = '';
        hu.ctx.canvas = function (w, h) {
            const cv = canvas.call(this, w, h);
            if (!hu.ui.isVisible('CHECK')) return cv;
            const text = cv.text, rows = [];
            cv.text = function (value, x, y) {
                if (y > 85 && y < 430) rows.push(value);
                return text.apply(this, arguments);
            };
            setImmediate(() => {
                const line = rows.join('  ');
                if (line && line !== last) opts.log.info('[MOCK CHECK] ' + line);
                last = line;
            });
            return cv;
        };
        process.on('message', (message) => {
            const frame = message.t === 'signals' && message.values && message.values.gearbox;
            if (!frame) return;
            if (frame.open) hu.ui.open('CHECK');
            if (frame.close) hu.ui.close('CHECK');
            bench.inject(frame);
            if (frame.button) {
                const target = (hu.display.pageTargets || []).find((item) => item.key === frame.button);
                if (target) target.run();
            }
        });
        return hu;
    };
}
