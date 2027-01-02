'use strict';

// Host-only. Load with NODE_OPTIONS=--require=... in the existing BENCH.
// Its /signals endpoint already forwards values to run-app.js over IPC.
const path = require('path');
const laneFields = require('../../dist/taro_drive_mode/source/javascript/services');
const { definitions } = laneFields;
const camera = require('../../dist/taro_drive_mode/source/javascript/camera');
const services = definitions().filter((s) => s.id !== 'FES').map((s) => s.id === 'NAV' ?
    Object.assign({}, s, { fields: s.fields.concat(camera.names.dart, laneFields.lanes, laneFields.provider) }) : s);
services.push(camera.speedInput);

// Only in the local HU fixture. Send the actual field shapes through the registered handlers.
function cameraSample({ type, distance, limit, speed }) {
    const n = camera.names;
    const obj = {
        [n.formatted]: { distance: String(distance), unit: n.meter },
        [n.limit]: { value: { reason: { speedLimitInfo: { speedLimit: limit, speedUnit: n.kmh } } } },
        [n.inside]: type === 'end',
    };
    if (type === 'combined') obj.speedCameraInfo = { cameraIcon: { valid: true, id: 'BENCH_COMBINED' } };
    const cell = type === 'off' ? {} : { [type === 'point' || type === 'combined' ? n.point : n.section]: obj };
    return {
        NAV: { [n.dart]: { [n.cell]: cell } },
        SPEED: { [n.speedKey]: { [n.speedAttr]: Math.round(speed * 64) } },
    };
}

function fixture(hu) {
    const peers = new Map();
    const signals = hu.ctx.signals;
    const spec = (iface) => services.find((s) => s.iface === iface);
    const subscriptions = [];
    // Replay each explicitly selected route field on its own proxy.
    // A camera-only Guidance sample must not replace the MAP selection.
    const routes = new Map(services.filter((s) => s.routeState).map((s) => [s.id, s.routeState]));
    const latest = new Map();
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
        if (routes.get(p.id) === field && latest.has(p.id)) fn(latest.get(p.id));
    };
    function inject(sample) {
        services.forEach((s) => {
            const p = peers.get(s.id), frame = sample[s.id];
            if (!frame) return;
            const key = routes.get(s.id);
            if (key && Object.prototype.hasOwnProperty.call(frame, key)) latest.set(s.id, frame[key]);
            if (!p) return;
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
module.exports.cameraSample = cameraSample;
module.exports.mapPage = mapPage;
module.exports.driveControls = driveControls;

// The following two functions run inside the local BENCH page. Use its
// existing pushSignals()/values() path, including any slider changes.
function driveControls(sections, target) {
    const field = (id) => document.getElementById(id);
    const group = field('taro-fixtures');
    const mapRoute = field('taro-route'), hudTbt = field('taro-hud-tbt');
    const program = field('taro-program'), stage = field('taro-stage');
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
    // Remove a key here to restore its row. Keep the complete value map
    // and the app schema intact, including the saved offsets.
    const hiddenPositions = new Set(['clusterX', 'clusterY', 'clusterExhaustWidth', 'clusterExhaustX', 'clusterExhaustY']);
    const expanded = new Set();
    const groups = new Map();
    function panel(box, name, label) {
        if (groups.has(name)) return groups.get(name);
        const group = document.createElement('details');
        const heading = document.createElement('summary');
        heading.textContent = label;
        heading.style.cssText = 'cursor:pointer;padding:8px 0;color:#80ceff;font-weight:600';
        group.appendChild(heading);
        group.open = expanded.has(name);
        group.ontoggle = () => {
            if (group.open) expanded.add(name);
            else expanded.delete(name);
        };
        groups.set(name, group);
        box.appendChild(group);
        return group;
    }
    function append(box, s, row) {
        let parent = s.section ? panel(box, s.section, s.section) : box;
        if (s.submenu) parent = panel(parent, s.section + '/' + s.submenu, s.submenu);
        row.dataset.setting = s.key;
        parent.appendChild(row);
    }
    function settings(schema, values = settingVals) {
        groups.clear();
        const visible = schema.filter((item) => !hiddenPositions.has(item.key) &&
            !/^clusterCamera.*Height$/.test(item.key));
        const panels = sections(visible, target === 'map' ? 'cluster' : 'hud');
        layoutSettings = panels.reduce((acc, p) => acc.concat(p.fields), []).filter((item) =>
            /^hudTbtLane[12](Fill|Ink)$/.test(item.key) ||
            item.type === 'number' || item.group === 'Background' || item.group === 'Shift Light' || item.group === 'Speed Camera');
        reset.disabled = !layoutSettings.length;
        const rows = [];
        for (const section of panels) {
            for (const item of section.fields) {
                if (item.when && item.when.clusterBackgroundImage &&
                    item.when.clusterBackgroundImage !== (values.clusterBackgroundImage || 'V1')) continue;
                const prefix = target === 'hud' ? '[H] ' : '[C] ';
                const sub = (item.group || '').replace(/^TBT - /, '');
                const submenu = section.title === '[H] TBT' && sub !== 'Display' ? prefix + sub : '';
                rows.push(Object.assign({}, item, { section: section.title, submenu,
                    label: prefix + item.label.replace(/^(HUD|MAP|Cluster) /, '') }));
            }
        }
        return rows;
    }
    grid.onchange = () => { dirty = true; };
    // Keep the signal selectors next to the MAP instead of below all settings.
    const signals = group.closest('section');
    signals.parentElement.prepend(signals);
    field('drive').style.flexWrap = 'wrap';
    group.onchange = (event) => {
        if (event.target === hudTbt) dirty = true;
        event.target.dataset.changed = '1';
        pushSignals();
    };
    function frame(values) {
        const sample = { exhaust: field('taro-exhaust').value };
        sample.camera = { type: field('taro-camera').value, limit: Number(field('taro-cam0').value),
            speed: Number(field('taro-cam1').value), distance: Number(field('taro-cam2').value) };
        sample.priority = field('taro-priority').value;
        // Each BENCH has its own vehicle. Never fan a MAP layout input
        // out to HUD ownership or overwrite /signals when the row is absent.
        if (mapRoute) {
            const mode = mapRoute.value;
            sample.NAV = { guidanceState: mode === 'CP' || mode === 'AA' ? 'INACTIVE' : mode || null };
            sample.CP = { projectedGuidanceActive: mode ? mode === 'CP' : null };
            sample.AA = { projectedGuidanceActive: mode ? mode === 'AA' : null };
        }
        // Simulated vehicle Guidance uses its own selector, independent of the OEM HUD drawing.
        const turn = field('taro-turn');
        if (turn && turn.value) sample.turn = { cue: turn.value, distance: Number(field('taro-metres').value) };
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
        // Paint a clearly labelled independent reference after all app
        // layers. It remains visible with zero clients; never fake an OEM
        // layer, command, renderer reply, or vehicle acknowledgement.
        if (view === 'hud' && hudTbt && hudTbt.value === 'ACTIVE') {
            ctx.save();
            ctx.lineWidth = 7;
            ctx.strokeStyle = ctx.fillStyle = '#dcf6ff';
            ctx.beginPath();
            ctx.moveTo(532, 199); ctx.lineTo(532, 159); ctx.lineTo(573, 159);
            ctx.moveTo(557, 143); ctx.lineTo(573, 159); ctx.lineTo(557, 175);
            ctx.stroke();
            ctx.font = 'bold 22px sans-serif';
            ctx.fillText('200 m', 521, 226);
            ctx.font = '12px sans-serif';
            ctx.fillText('TBT MOCK', 521, 244);
            ctx.restore();
        }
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
    function cameraInput(s, values) {
        const input = document.createElement('input');
        input.type = 'number';
        input.min = s.steps[0];
        input.max = s.steps[s.steps.length - 1];
        input.step = 1;
        // Zero follows Shift Light. Begin stepping at the resolved pixel.
        if (s.cameraAxis) {
            input.value = s.cameraAxis.current;
            input.onkeydown = (event) => {
                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                event.preventDefault();
                const next = input.valueAsNumber + (event.key === 'ArrowUp' ? 1 : -1);
                if (next >= s.cameraAxis.min && next <= s.cameraAxis.max) {
                    input.value = next;
                    input.dispatchEvent(new Event('change'));
                }
            };
        } else input.value = values[s.key];
        input.onchange = () => {
            if (s.cameraAxis && input.valueAsNumber > 0) {
                input.value = Math.max(s.cameraAxis.min, Math.min(s.cameraAxis.max, input.valueAsNumber));
            }
            if (input.value !== '' && input.checkValidity()) setSetting(s.key, input.valueAsNumber);
            else input.value = values[s.key];
        };
        return input;
    }
    return { frame, gridLines, settings, append, cameraInput };
}

function mapPage(html, target) {
    if (target === 'panel') {
        // The stock panel has a flat list. Leave its other controls intact.
        const schema = require('../../apps/taro_drive_mode/app.json').settings;
        const keys = schema.filter(s => s.hidden &&
            (['Drive Mode Spacing', 'Drive Mode Position', 'Gear X Offset', 'Gear Display'].includes(s.group) ||
                /^(cluster|hud)Shift(X|Y|Scale)$/.test(s.key))).map(s => s.key);
        return html.replace('m.schema.forEach((s) => {',
            'm.schema.filter(s => !' + JSON.stringify(keys) + '.includes(s.key)).forEach((s) => {');
    }
    const marker = 'function pushSignals()';
    if (!html.includes(marker) || !html.includes('values: values()') || !html.includes('m.schema.forEach((s) => {')) {
        throw new Error('BENCH Vehicle signals hook changed');
    }
    const controls = [
        ...(target === 'hud' ? [['turn', '[H] BMW Guidance input', [['', 'No injection'], ['INACTIVE', 'End route'],
            ['LEFT', 'Left'], ['RIGHT', 'Right'], ['STRAIGHT_ON', 'Straight'], ['SLIGHT_LEFT', 'Slight left'], ['SLIGHT_RIGHT', 'Slight right'], ['HARD_LEFT', 'Hard left (135)'],
                ['HARD_RIGHT', 'Hard right (135)'], ['UTURN_LEFT', 'U-turn left'], ['UTURN_RIGHT', 'U-turn right'], ['NONE', 'Follow route']]]] : []),
        ['camera', 'Speed Camera', [['off', 'OFF'], ['point', 'Point'], ['combined', 'Speed + Signal'], ['start', 'Section Start'], ['end', 'Section End']]],
        ['priority', 'Shift Light', [['', 'Vehicle RPM'], ['on', 'ON'], ['off', 'OFF']]],
        ['exhaust', 'Exhaust Flap (preview)', [['UNKNOWN', 'UNKNOWN'], ['OPEN', 'OPEN'], ['OEM', 'OEM']]],
        ['position', 'Gear Position', [['', 'No sample'], ['D', 'D'], ['P', 'P'], ['R', 'R'], ['N', 'N']]],
        target === 'hud' ?
            ['hud-tbt', '[H] OEM TBT sample (BENCH only)', [['INACTIVE', 'OFF'], ['ACTIVE', 'ON'], ['', 'Unknown']]] :
            ['route', '[C] Route Guidance', [['INACTIVE', 'OFF'], ['ACTIVE', 'BMW ON'],
                ['CP', 'CarPlay ON'], ['AA', 'Android Auto ON'], ['', 'Unknown']]],
        ['program', 'Gear Program', [['', 'No sample'], ['DUNKELSCHALTUNG', 'Auto D'], ['paddle', 'Auto D + Paddle Manual'], ['M_MINUS_PROGRAMM', 'Manual D'], ['S_MINUS_PROGRAMM', 'Sport S']]],
        ['stage', 'Drive Logic', [['', 'Hidden'], ['_1', 'DL 1'], ['_2', 'DL 2'], ['_3', 'DL 3']]],
    ].map(([id, title, options]) =>
        '<label class="srow">' + title + '<select id="taro-' + id + '">' +
        options.map(([value, label]) => '<option value="' + value + '">' + label + '</option>').join('') +
        '</select></label>').join('');
    return html.replace('<div id="sliders">', '<div id="taro-fixtures">' + controls +
        (target === 'hud' ? '<label class="srow">[H] TBT distance (m)<input id="taro-metres" type="number" min="0" max="99999" value="250"></label>' : '') +
        ['Limit (km/h)', 'Speed (km/h)', 'Distance (m)'].map((title, i) =>
            '<label class="srow">' + title + '<input type="number" min="0" id="taro-cam' + i +
            '" value="' + [80, 84, 600][i] + '"></label>').join('') +
        '<button type="button" id="taro-reset" disabled>Reset Layout Defaults</button></div><div id="sliders">')
        .replace('>Manual</button>', '>Manual (RPM slider)</button>')
        .replace("if (s.type === 'bool') {", "if (s.tbtRange || s.group === 'Gear X Offset' || ['hudBoxX', 'hudBoxY', 'hudBoxWidth', 'hudBoxHeight', 'clusterCameraPreviewDistance', 'clusterCameraX', 'clusterCameraY', 'hudCameraX', 'hudCameraY', 'hudDriveLogicX', 'hudDriveLogicY', 'hudGearX', 'hudGearY', 'hudX', 'hudY'].includes(s.key)) { ctl = taroFixtures.cameraInput(s, m.values); } else if (s.type === 'bool') {")
        .replace('m.schema.forEach((s) => {', 'taroFixtures.settings(m.schema, m.values || {}).forEach((s) => {')
        .replace('<span id="fps">', '<label class="chk"><input id="taro-grid" type="checkbox"> MAP Grid</label><span id="fps">')
        .replace('</button></div>\n      <div id="taro-fixtures">', '</button><button data-v="3">SPORT IND</button><button data-v="9">ECO IND</button></div>\n      <div id="taro-fixtures">')
        .replace(' MAP Grid</label>', ' [C] Grid</label>')
        .replace('box.appendChild(row);', 'taroFixtures.append(box, s, row);')
        .replace(marker, 'const taroFixtures = (' + driveControls.toString() + ')(' +
            require('../../apps/taro_drive_mode/menu_sections').toString() + ', ' + JSON.stringify(target) + ');\n  ' + marker)
        .replace("['rpm', 0, 8000, 50, 900]", "['rpm', 0, 8000, 1, 900]")
        // A browser select produces strings even when the two legacy keys
        // are actual booleans. Send the option value from the Kit schema.
        .replace("Number(ctl.value) : ctl.value", "Number(ctl.value) : s.key === 'hud' ? opts[ctl.selectedIndex][0] : ctl.value")
        .replace('values: values()', 'values: taroFixtures.frame(values())')
        .replace('frames++;', 'taroFixtures.gridLines(); frames++;');
}

// Only the existing BENCH child for this app gets the adapter. No native builds,
// shared Kit changes, listening ports, files or fallback samples.
const entry = process.argv[1];
// Older BENCH Kit generates native text for hidden rows. Project the HMI
// only, retaining the complete settings manifest for run-app and the panels.
if (entry && path.basename(entry) === 'server.js' && process.argv[2] === 'taro_drive_mode') {
    const cp = require('child_process');
    const execute = cp.execFileSync;
    const builder = path.resolve(path.dirname(entry), '../kit/tools/build.py');
    cp.execFileSync = function (exe, args, opts) {
        if (exe === 'python3' && args && args[0] === builder && args[1] === 'taro_drive_mode') {
            return execute(exe, [path.join(__dirname, 'bench_taro_ui.py')].concat(args), opts);
        }
        return execute.apply(this, arguments);
    };
}

// Scope the page extension to this server process and its exact HTML file.
// Leave the adjacent BENCH checkout and the shipped app untouched.
if (entry && path.basename(entry) === 'server.js' && process.argv[2] === 'taro_drive_mode' &&
    ['map', 'hud', 'panel'].includes(process.env.BENCH_TARGET)) {
    const fs = require('fs');
    const page = path.resolve(path.dirname(entry), 'page.html');
    const open = fs.createReadStream;
    const html = mapPage(fs.readFileSync(page, 'utf8'), process.env.BENCH_TARGET);
    fs.createReadStream = function (file) {
        if (file === page) return require('stream').Readable.from([html]);
        return open.apply(this, arguments);
    };
}

if (process.env.BENCH_TARGET !== 'panel' && entry && path.basename(entry) === 'run-app.js' && path.basename(process.argv[2] || '') === 'taro_drive_mode') {
    const stub = require(path.resolve(path.dirname(entry), '../kit/tools/hu-stub'));
    const create = stub.headUnit;
    stub.headUnit = function (stage, opts) {
        // Older BENCH includes the same decoder but does not export it.
        // Expose the exact BASE helper on this child only, never edit its Kit.
        const Car = require(path.join(stage, 'source/javascript/kit/car'));
        if (!Car.gearOf) Car.gearOf = require('../../kit/runtime/car').gearOf;
        // Never replace saved calibration values for parked rows on restart.
        const manifest = require('../../apps/taro_drive_mode/app.json');
        const keys = new Set(['clusterX', 'clusterY', 'clusterExhaustX', 'clusterExhaustY', 'clusterExhaustWidth']);
        const sets = Object.assign({}, opts.sets);
        for (const item of manifest.settings) {
            if (keys.has(item.key)) sets[item.key] = item.default;
        }
        const hu = create(stage, Object.assign({}, opts, { sets }));
        const bench = fixture(hu);
        // Display-only samples for the HUD child. Keep VI/MD, MAP and CHECK intact.
        if (process.env.BENCH_TARGET === 'hud') {
            hu.ctx.signals.hudBenchSample = (gear, view) => {
                if (gear) return ['P', 'R', 'N'].includes(view.position) ? view.position : 'P';
                return view.driveLogic || '3';
            };
        }
        const { cameraFrame, cameraAxis } = require(path.join(stage, 'source/javascript/map_camera'));
        const { mapShiftLayout } = require(path.join(stage, 'source/javascript/layout'));
        // run-app serializes the schema with each settings snapshot.
        for (const item of hu.spec.settings) {
            if (item.key !== 'clusterCameraX' && item.key !== 'clusterCameraY') continue;
            Object.defineProperty(item, 'cameraAxis', { enumerable: true, get() {
                const anchor = mapShiftLayout(hu.settings, { iw: 454, ih: 56 });
                return cameraAxis(cameraFrame(hu.settings, anchor), item.key);
            } });
        }
        // This older Kit lacks sheet-only controls. Forward their local
        // actions to the same Settings store used by the production list.
        for (const item of hu.spec.settings) {
            if (item.tbtRange || (item.stepRange && !item.steps)) {
                const [lo, hi] = item.tbtRange || item.stepRange;
                item.steps = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
            } else if (item.sheetSteps) item.steps = item.sheetSteps;
            else continue;
            hu.ui.comp('SET_' + item.key.toUpperCase()).on('action', (action) => {
                const value = item.steps[action.row];
                if (value !== undefined) hu.settings.set(item.key, value, 'user');
            });
        }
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
        const originalPreview = {};
        for (const target of ['cluster', 'hud']) originalPreview[target] = hu.settings.get(target + 'ShiftPreview');
        // Only the local adapter knows this synthetic icon. No vehicle ID is assumed.
        require(path.join(stage, 'source/javascript/camera')).combinedIds.add('BENCH_COMBINED');
        const routeField = services.find(service => service.id === 'NAV').routeState;
        let lastCamera, lastTurn, priority = '';
        const repeat = () => {
            const sample = lastCamera && cameraSample(lastCamera);
            if (!sample) return;
            if (lastTurn) {
                const { cue, distance } = lastTurn;
                const n = camera.names;
                const active = cue !== 'INACTIVE';
                sample.NAV[routeField] = active ? 'ACTIVE' : 'INACTIVE';
                sample.NAV[laneFields.provider] = 'NONE';
                sample.NAV[laneFields.lanes] = { rows: active ? [
                    { lanes: [
                        { otherDirections: ['LEFT'] },
                        { directionsToFollow: ['STRAIGHT_ON'], isHighlighted: true },
                        { directionsToFollow: ['STRAIGHT_ON'], otherDirections: ['RIGHT'], isHighlighted: true }
                    ], laneMarkers: [1, 2, 2, 1], recommendedCarPositionLaneIndex: 1 },
                    { lanes: [{directionToFollow:'LEFT', isHighlighted:true}, {otherDirections:['RIGHT']}],
                        laneMarkers: [1, 2, 1], recommendedCarPositionLaneIndex: 0 }
                ] : [] };
                sample.NAV[n.dart] = active ? { [n.cell]: { intersection: {
                    direction: cue, [n.formatted]: { distance: String(distance), unit: n.meter },
                    description: { elements: [{ text: '한강대로' }] }
                } } } : { [n.cell]: {} };
            }
            bench.inject(sample);
        };
        const heartbeat = setInterval(repeat, 700);
        heartbeat.unref();
        process.on('message', (message) => {
            const frame = message.t === 'signals' && message.values && message.values.gearbox;
            if (!frame) return;
            lastCamera = frame.camera;
            if (lastTurn && !frame.turn) bench.inject({ NAV: { [routeField]: 'INACTIVE' } });
            lastTurn = frame.turn;
            repeat();
            if (frame.priority !== undefined && frame.priority !== priority) {
                priority = frame.priority;
                for (const prefix of ['cluster', 'hud']) {
                    const on = priority ? priority === 'on' : originalPreview[prefix];
                    hu.settings.set(prefix + 'ShiftPreview', on, 'app');
                }
            }
            if (frame.open) hu.ui.open('CHECK');
            if (frame.close) hu.ui.close('CHECK');
            if (preview && frame.exhaust !== lastFlap && ['UNKNOWN', 'OPEN', 'OEM'].includes(frame.exhaust)) {
                lastFlap = frame.exhaust;
                preview.publish(lastFlap, 'BENCH ' + lastFlap);
            }
            // Reuse BENCH's manual RPM slider with the Kit CDS wire scale.
            const rpm = message.values.rpm;
            frame.RPM = { statusEngineSpeed2: { actualValueRPMEngineCrankshaft:
                priority !== 'off' && message.mode === 'manual' && Number.isFinite(rpm) ? Math.round(rpm * 4) : 65535 } };
            bench.inject(frame);
            if (frame.button) {
                const target = (hu.display.pageTargets || []).find((item) => item.key === frame.button);
                if (target) target.run();
            }
        });
        return hu;
    };
}
