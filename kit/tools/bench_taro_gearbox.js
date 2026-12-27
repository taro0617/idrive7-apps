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
        // Synthetic schema confined to the host. Exercise the production
        // schema decoder without assigning a BMW field name or wire number.
        if (unit.id === 'VI') fields.statusGearboxDrive.schema = {
            e: [{ n: 'mockLever', t: 'Enum', e: { D: 'D', MS: 'MS' } }],
        };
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

// The following two functions run inside the local BENCH page. Use its
// existing pushSignals()/values() path, including any slider changes.
function driveControls() {
    const field = (id) => document.getElementById(id);
    const group = field('taro-fixtures');
    const route = field('taro-route'), program = field('taro-program'), stage = field('taro-stage');
    const grid = field('taro-grid');
    const position = field('taro-position');
    const reset = field('taro-reset');
    reset.onclick = async () => {
        reset.disabled = true;
        try {
            for (const item of layoutSettings) {
                if (settingVals[item.key] === item.default) continue;
                const response = await fetch('/setting', {
                    method: 'POST', body: JSON.stringify({ key: item.key, value: item.default }),
                });
                if (!response.ok) throw new Error(item.key);
            }
        } catch (err) {
            window.alert('Reset failed: ' + err.message);
        } finally {
            reset.disabled = false;
        }
    };
    let layoutSettings = [];
    function settings(schema) {
        layoutSettings = schema.filter((item) => item.type === 'number' || item.key === 'clusterBackgroundEnabled' || item.group === 'Shift Light');
        reset.disabled = !layoutSettings.length;
    }
    grid.onchange = () => { dirty = true; };
    // Keep the signal selectors next to the MAP instead of below all settings.
    const signals = group.closest('section');
    signals.parentElement.prepend(signals);
    field('drive').style.flexWrap = 'wrap';
    group.onchange = (event) => {
        event.target.dataset.changed = '1';
        pushSignals();
    };
    function frame(values) {
        const sample = { exhaust: field('taro-exhaust').value };
        if (route.value || route.dataset.changed) {
            sample.NAV = { guidanceState: route.value || null };
            sample.CP = { projectedGuidanceActive: false };
            sample.AA = { projectedGuidanceActive: false };
        }
        if (position.value || program.value || stage.value || position.dataset.changed || program.dataset.changed || stage.dataset.changed) {
            const selected = position.value || (position.dataset.changed ? null : 'D');
            const n = selected === 'D' && values.gear;
            sample.VI = { statusGearboxDrive: {
                statusActualStageDrive: selected, statusActualGearDrive: n ? 'G' + n : 'DUNKELSCHALTUNG',
            } };
            // Selector and display program are independent fixture inputs.
            // Both manual cases deliberately send the same program and VI stage.
            const paddle = program.value === 'paddle';
            sample.VI.statusGearboxDrive.mockLever = selected === 'D' && (program.value === 'M_MINUS_PROGRAMM' ||
                program.value === 'S_MINUS_PROGRAMM') ? 'MS' : selected;
            sample.MD = { dataDisplayGearbox: {
                displayProgramGearbox: paddle ? 'M_MINUS_PROGRAMM' : program.value || 'DUNKELSCHALTUNG',
                displayDriveLogicGearbox: stage.value || 'DUNKELSCHALTUNG',
            } };
        }
        if (Object.keys(sample).length) values.gearbox = sample;
        return values;
    }
    function gridLines() {
        if (!grid.checked || view !== 'map') return;
        ctx.save();
        ctx.strokeStyle = 'rgba(115,178,226,.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 4; x < VW; x += 20) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, VH); }
        for (let y = 0; y < VH; y += 20) { ctx.moveTo(0, y + .5); ctx.lineTo(VW, y + .5); }
        ctx.stroke();
        ctx.strokeStyle = '#74d7be';
        ctx.strokeRect(286.5, 72.5, 504, 368);
        ctx.restore();
    }
    return { frame, gridLines, settings };
}

function mapPage(html) {
    const marker = 'function pushSignals()';
    if (!html.includes(marker) || !html.includes('values: values()') || !html.includes('function renderSettings(m) {')) {
        throw new Error('BENCH Vehicle signals hook changed');
    }
    const controls = [
        ['exhaust', 'Exhaust Flap (preview)', [['UNKNOWN', 'UNKNOWN'], ['OPEN', 'OPEN'], ['OEM', 'OEM']]],
        ['position', 'Gear Position', [['', 'No sample'], ['D', 'D'], ['P', 'P'], ['R', 'R'], ['N', 'N']]],
        ['route', 'Navigation Route Guidance', [['', 'Unknown'], ['INACTIVE', 'OFF'], ['ACTIVE', 'ON']]],
        ['program', 'Gear Program', [['', 'No sample'], ['DUNKELSCHALTUNG', 'Auto D'], ['paddle', 'Auto D + Paddle Manual'], ['M_MINUS_PROGRAMM', 'Manual D'], ['S_MINUS_PROGRAMM', 'Sport S']]],
        ['stage', 'Drive Logic', [['', 'Hidden'], ['_1', 'DL 1'], ['_2', 'DL 2'], ['_3', 'DL 3']]],
    ].map(([id, title, options]) =>
        '<label class="srow">' + title + '<select id="taro-' + id + '">' +
        options.map(([value, label]) => '<option value="' + value + '">' + label + '</option>').join('') +
        '</select></label>').join('');
    return html.replace('<div id="sliders">', '<div id="taro-fixtures">' + controls +
        '<button type="button" id="taro-reset" disabled>Reset Layout Defaults</button></div><div id="sliders">')
        .replace('>Manual</button>', '>Manual (RPM slider)</button>')
        .replace('function renderSettings(m) {', 'function renderSettings(m) { taroFixtures.settings(m.schema);')
        .replace('<span id="fps">', '<label class="chk"><input id="taro-grid" type="checkbox"> MAP Grid</label><span id="fps">')
        .replace('</button></div>\n      <div id="taro-fixtures">', '</button><button data-v="3">SPORT IND</button><button data-v="9">ECO IND</button></div>\n      <div id="taro-fixtures">')
        .replace(marker, 'const taroFixtures = (' + driveControls.toString() + ')();\n  ' + marker)
        .replace("['rpm', 0, 8000, 50, 900]", "['rpm', 0, 8000, 1, 900]")
        .replace('values: values()', 'values: taroFixtures.frame(values())')
        .replace('frames++;', 'taroFixtures.gridLines(); frames++;');
}

// Only the existing BENCH child for this app gets the adapter. No native builds,
// shared Kit changes, listening ports, files or fallback samples.
const entry = process.argv[1];
// Scope the page extension to this server process and its exact HTML file.
// Leave the adjacent BENCH checkout and the shipped app untouched.
if (entry && path.basename(entry) === 'server.js' && process.argv[2] === 'taro_drive_mode' &&
    ['map', 'hud'].includes(process.env.BENCH_TARGET)) {
    const fs = require('fs');
    const page = path.resolve(path.dirname(entry), 'page.html');
    const open = fs.createReadStream;
    const html = mapPage(fs.readFileSync(page, 'utf8'));
    fs.createReadStream = function (file) {
        if (file === page) return require('stream').Readable.from([html]);
        return open.apply(this, arguments);
    };
}

if (entry && path.basename(entry) === 'run-app.js' && path.basename(process.argv[2] || '') === 'taro_drive_mode') {
    const stub = require(path.resolve(path.dirname(entry), '../kit/tools/hu-stub'));
    const create = stub.headUnit;
    stub.headUnit = function (stage, opts) {
        // Older BENCH includes the same decoder but does not export it.
        // Expose the exact BASE helper on this child only, never edit its Kit.
        const Car = require(path.join(stage, 'source/javascript/kit/car'));
        if (!Car.gearOf) Car.gearOf = require('../../kit/runtime/car').gearOf;
        // Start MAP tuning from the app defaults, preserving other BENCH preferences.
        const manifest = require('../../apps/taro_drive_mode/app.json');
        const keys = new Set([
            'clusterX', 'clusterY', 'clusterGearModeX', 'clusterGearModeY',
            'clusterGearNumberX', 'clusterGearNumberY', 'clusterDrivelogicX', 'clusterDrivelogicY',
            'clusterBottomBarY', 'autoGearDigitGap', 'manualDriveLogicGap', 'driveLogicSegmentGap',
            'clusterAutoDigitHeight', 'clusterLogicWidth', 'clusterIconTextGap', 'clusterBlockOverlap',
            'clusterExhaustX', 'clusterExhaustY', 'clusterExhaustWidth',
            'clusterBlockWidth', 'clusterCompactTextX', 'clusterCompactTextY', 'hudX', 'hudY', 'hudThickness',
        ]);
        const sets = Object.assign({}, opts.sets);
        for (const item of manifest.settings) {
            if (keys.has(item.key) || item.group === 'Background') sets[item.key] = item.default;
        }
        const hu = create(stage, Object.assign({}, opts, { sets }));
        const bench = fixture(hu);
        // Host-only preview. Never create a native diagnostic client in this process.
        const exhaust = require(path.join(stage, 'source/javascript/exhaust'));
        let preview;
        const Base = exhaust.Exhaust;
        exhaust.linkFor = () => null;
        exhaust.Exhaust = class extends Base {
            constructor(link, change) { super(null, change); preview = this; }
        };
        let lastFlap;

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
            if (preview && frame.exhaust !== lastFlap && ['UNKNOWN', 'OPEN', 'OEM'].includes(frame.exhaust)) {
                lastFlap = frame.exhaust;
                preview.publish(lastFlap, 'BENCH ' + lastFlap);
            }
            // Reuse BENCH's manual RPM slider with the Kit CDS wire scale.
            const rpm = message.values.rpm;
            frame.RPM = { statusEngineSpeed2: { actualValueRPMEngineCrankshaft:
                message.mode === 'manual' && Number.isFinite(rpm) ? Math.round(rpm * 4) : 65535 } };
            bench.inject(frame);
            if (frame.button) {
                const target = (hu.display.pageTargets || []).find((item) => item.key === frame.button);
                if (target) target.run();
            }
        });
        return hu;
    };
}
