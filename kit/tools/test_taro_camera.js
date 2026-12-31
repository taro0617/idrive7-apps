'use strict';

// Uses the production decoder, Kit speed scale, image cache and layer client contract.
const assert = require('assert');
const path = require('path');
const root = path.resolve(__dirname, '../../dist/taro_drive_mode/source/javascript');
const { cameraSample } = require('./bench_taro_gearbox');
const { combinedIds, Cameras, Widget, names, event, nearest, query, metres } = require(path.join(root, 'camera'));
const { ShiftLights, ImageLayers } = require(path.join(root, 'detail'));
const unit = require('../../apps/taro_drive_mode/app.json');
const values = Object.fromEntries(unit.settings.map((v) => [v.key, v.default]));
const settings = { get: (key) => values[key] };
const fixture = (type, distance, speed, limit = 80) => cameraSample({ type, limit, distance, speed });
const point = fixture('point', 600, 83);
const dart = (sample) => sample.NAV[names.dart];
const decode = (sample) => event(dart(sample)[names.cell]);
const reply = (items) => ({ [names.view]: [{ [names.events]: items.map(dart) }] });

function decoding() {
    const combinedSample = fixture('combined', 233, 84);
    assert.strictEqual(decode(combinedSample).kind, 'point', 'No assumed production icon IDs');
    combinedIds.add('BENCH_COMBINED');
    assert.strictEqual(decode(combinedSample).kind, 'combined');
    assert.strictEqual(nearest(reply([combinedSample])).kind, 'combined');
    const icon = dart(combinedSample)[names.cell][names.point].speedCameraInfo.cameraIcon;
    icon.valid = false;
    assert.strictEqual(decode(combinedSample).kind, 'point');
    icon.valid = true;
    icon.id = 'https://example.invalid/private';
    assert(!decode(combinedSample).iconId);
    assert.strictEqual(decode(combinedSample).kind, 'point');
    // Lock both the source contract and the filter, independently of fixtures.
    assert(!/carplay|androidauto|projected|navigationstatus/i.test(JSON.stringify(names)));
    assert(names.guidance.endsWith('.navigation.guiding.Guidance'));
    assert.strictEqual(names.list, names.guidance + 'EventList');
    assert(unit.signals[names.guidance][names.dart].includes('s'));
    assert.deepStrictEqual(unit.signals[names.list]._methods, ['queryContent']);
    assert.deepStrictEqual(query().viewConfigs[0].viewport.includedTypes, ['INCLUDE_SPEED_CAMERA']);
    assert.strictEqual(query().viewConfigs[0].viewport.startPoint.anchorPoint.standardReferencePoint, 'CCP');

    assert.strictEqual(metres({ distance: '0', unit: names.meter }), 0);
    assert.strictEqual(metres({ distance: '0,6', unit: 'KM' }), 600);
    for (const v of ['1,000', '-1', '450 ft', '', '999999']) {
        assert.strictEqual(metres({ distance: v, unit: names.meter }), null);
    }
    for (const type of ['point', 'start', 'end']) {
        assert.deepStrictEqual(decode(fixture(type, 233, 40)), { kind: type, limit: 80, distance: 233 });
    }
    assert.strictEqual(metres({ distance: '450 m', unit: names.meter }), 450);
    assert.strictEqual(metres({ distance: '0,5 km', unit: 'KM' }), 500);
    assert.strictEqual(metres({ distance: '450 km', unit: names.meter }), null);
    const success = reply([point]);
    success[names.error] = 'NO_ERROR';
    assert.strictEqual(nearest(success).limit, 80);
    const last = fixture('end', 9, 84, 100);
    assert.strictEqual(nearest(reply([point, last])).distance, 9);
    for (const v of [null, {}, { [names.error]: 2 }, { [names.view]: [] }]) assert.strictEqual(nearest(v), null);
    const sign = dart(last)[names.cell][names.section];
    sign[names.length] = { distance: '8', unit: names.meter };
    assert.strictEqual(decode(last), null);
    for (const change of [{[names.limit]: null}, {[names.invalid]: true}, {[names.formatted]: null}]) {
        assert.strictEqual(event({ [names.point]: Object.assign({}, dart(point)[names.cell][names.point], change) }), null);
    }
    assert.strictEqual(decode(fixture('point', 1, 100, 0)), null);
    const duplicate = reply([point, fixture('point', 600, 88, 90)]);
    let rejected;
    assert.strictEqual(nearest(duplicate, why => { rejected = why; }), null);
    assert.strictEqual(rejected, 'conflicting limits');
    assert.strictEqual(nearest(reply([point, fixture('point', 600, 86, 90), last])), null);
    assert.strictEqual(nearest(reply([point, fixture('point', 600, 86, 90), fixture('point', 500, 86, 70)])).distance, 500);
    assert.strictEqual(nearest(reply(Array(9).fill(point))), null);
    assert.strictEqual(nearest({ [names.view]: [success[names.view][0], success[names.view][0]] }), null);
    assert.strictEqual(nearest({ [names.error]: 1, [names.view]: success[names.view] }), null);
    const body = dart(point)[names.cell][names.point];
    assert.strictEqual(event({[names.point]: body, intersection:{}}), null);
    assert.strictEqual(event({[names.point]:body, [names.section]:body}), null);
    assert.strictEqual(nearest({ [names.view]: [{ [names.events]: [{ [names.cell]:null, [names.point]:body }] }] }), null);
    const partial = Object.assign({}, body);
    delete partial[names.inside];
    assert.strictEqual(event({[names.section]: partial}), null);
    const mixed = fixture('point', 150, 83);
    dart(mixed)[names.cell][names.point][names.limit].value.reason.speedLimitSign = {};
    assert.strictEqual(decode(mixed), null);
    assert.strictEqual(metres({distance:'0'.repeat(60) + '600',unit:names.meter}), null);
    assert.strictEqual(metres({distance:'0.6',unit:1}), 600);
    const sink = new Cameras(settings, () => {});
    sink.start(null, false, true, true);
    sink.input('list', null, 'failed', false);
    assert.strictEqual(sink.rx.list, 0);
    sink.input('list', null, 'no camera in view', true);
    sink.input('dart', { [names.cell]: { intersection: {} } });
    assert.strictEqual(sink.rx.dart, 1);
    assert.strictEqual(sink.rx.accepted, 0);
    sink.input('speed', point.SPEED[names.speedKey]);
    sink.input('dart', dart(point));
    assert.strictEqual(sink.rx.accepted, 1);
    assert.strictEqual(sink.rx.last.limit, 80);
    sink.input('list', nearest(success), 'query', true);
    sink.input('dart', dart(fixture('point', 600, 82, 90)));
    assert(!sink.live && !sink.mapLive, 'do not choose between conflicting providers at the same distance');
    sink.input('dart', null, 'offline');
    assert.strictEqual(sink.live.limit, 80);
    sink.input('list', null, 'no camera in view', true);
    assert.strictEqual(sink.live, null);
    assert.strictEqual(sink.rx.last.distance, 600);
    assert.deepStrictEqual([sink.rx.list, sink.rx.dart, sink.rx.speed, sink.rx.accepted], [3, 3, 1, 3]);
    sink.start(null, false, false, false);
    assert.strictEqual(sink.rx.last, null);
    assert.strictEqual(sink.rx.accepted, 0);
    console.log('PASS camera reply count, non-camera Dart, mixed union/limit, ties, bounded page, provider isolation, no historical replay');
    console.log('PASS camera point/section, units, invalid and nearest event');
}

function clusterPixels() {
    const read = require(path.join(root, 'binary'))('gear');
    const meta = JSON.parse(read('sizes.json').toString());
    assert.strictEqual(Object.keys(meta).filter((x) => x.startsWith('speed_')).length, 12);
    assert(!Object.keys(meta).some((key) => /sample|speed_number_.*\d$/.test(key)));
    const lights = new ShiftLights(settings);
    const model = lights.cameras = new Cameras(settings, () => {});
    const map = new ImageLayers('map', settings, lights);
    const view = new Widget(map);
    const anchor = { x: 317, y: 52, w: 454, h: 56 };
    let writes = 0, bytes = 0, edits = 0;
    const cr = {
        image(box) {
            assert.strictEqual(box.iw, box.w);
            assert.strictEqual(box.ih, box.h);
            return Object.assign({ pixels: Buffer.alloc(box.w * box.h * 4) }, box);
        },
        pixels(ref, rects, src) {
            writes++;
            bytes += src.length;
            if (!rects) src.copy(ref.pixels);
            else {
                let off = 0;
                for (const r of rects) {
                    for (let row = 0; row < r.h; row++) {
                        src.copy(ref.pixels, ((r.y + row) * ref.iw + r.x) * 4, off, off + r.w * 4);
                        off += r.w * 4;
                    }
                }
                assert.strictEqual(off, src.length);
            }
            return true;
        },
        set(ref, props) { edits++; Object.assign(ref, props); },
        drop(ref) { ref.dropped = true; },
    };
    const ref = (key) => map.layers.get('camera_' + key).ref;
    const source = (name) => read('speed_' + name + '.rgba');
    const render = (limit, distance, flash) => view.draw(cr, anchor, { limit, distance, flash });
    function region(buf, stride, x, y, w, h) {
        const out = Buffer.alloc(w * h * 4);
        for (let j = 0; j < h; j++) {
            const off = ((j + y) * stride + x) * 4;
            buf.copy(out, j * w * 4, off, off + w * 4);
        }
        return out;
    }
    const compact = source('meter_number_small_black'), white = source('bar_white');
    assert.strictEqual(values.clusterCameraScale, 100);
    const cases = [[600,119], [450,149], [300,179], [150,209], [99,219], [9,237], [0,239]];
    try {
        for (const limit of [30, 50, 80, 100, 110, 120]) {
            let sign;
            for (const [d, width] of cases) {
                render(limit, d, false);
                assert(view.visible, 'MAP image pack missing');
                const body = ref('face_off'), bar = ref('bar_off'), digits = ref('digits_off');
                assert.deepStrictEqual([body.x, body.y, body.iw, body.ih], [390,49,300,62]);
                assert.deepStrictEqual([bar.x - body.x, bar.y - body.y], [57,13]);
                for (const tile of [body, bar, digits]) {
                    assert.deepStrictEqual([tile.w, tile.h], [tile.iw, tile.ih]);
                }
                assert(bar.z < body.z && body.z < digits.z);
                assert.deepStrictEqual(region(body.pixels, 300, 70, 21, 28, 20), source('camera_black'));
                assert.deepStrictEqual(region(body.pixels, 300, 143, 30, 15, 12), source('meter_m_black'));
                const run = String(d).padStart(3, ' ');
                for (let i = 0; i < 3; i++) {
                    const letter = region(body.pixels, 300, 106 + i * 11, 24, 10, 17);
                    const col = '1234567890'.indexOf(run[i]);
                    assert.deepStrictEqual(letter, col < 0 ? Buffer.alloc(680) : region(compact, 100, col * 10, 0, 10, 17));
                }
                if (!sign) sign = Buffer.from(digits.pixels);
                assert.deepStrictEqual(digits.pixels, sign);
                assert.deepStrictEqual(region(bar.pixels, 239, width - 18, 0, 18, 36), region(white, 239, 221, 0, 18, 36));
                assert(!region(bar.pixels, 239, width, 0, 239 - width, 36).some(Boolean));
                const old = writes;
                render(limit, d, false);
                assert.strictEqual(writes, old);
            }
        }
        render(80, 600, true);
        for (const key of ['face', 'digits', 'bar']) {
            const geometry = (phase) => {
                const layer = ref(key + '_' + phase);
                return [layer.x, layer.y, layer.w, layer.h];
            };
            assert.deepStrictEqual(geometry('on'), geometry('off'));
        }
        const plain = Buffer.from(ref('face_off').pixels);
        view.draw(cr, anchor, { kind: 'combined', limit: 80, distance: 600, flash: true });
        const blinker = read('cluster_blinker.rgba');
        for (const phase of ['on','off']) {
            const pixels = ref('face_' + phase).pixels;
            for (let p = 0; p < 28 * 12; p++) {
                if (blinker[p * 4 + 3] !== 255) continue;
                const at = ((25 + Math.floor(p / 28)) * 300 + 246 + p % 28) * 4;
                assert.strictEqual(pixels.readUInt32LE(at), blinker.readUInt32LE(p * 4));
            }
        }
        render(80, 600, true);
        assert.deepStrictEqual(ref('face_off').pixels, plain);
        console.log('PASS MAP combined x246 y25 in both phases, normal restored');
        const total = writes, stable = edits;
        for (let i = 0; i < 100; i++) view.ring(i % 2 !== 0);
        assert.strictEqual(map.layers.size, 6);
        assert.strictEqual(edits - stable, 600);
        assert.strictEqual(total, writes);
        const before = bytes;
        render(80, 599, true);
        assert.strictEqual(bytes - before, 2 * 32 * 17 * 4);
        for (const phase of ['on', 'off']) {
            assert.strictEqual(ref('face_' + phase).x, 390);
            assert.strictEqual(ref('digits_' + phase).y, 69);
        }
        model.session = values.clusterCameraPreview = values.hudCameraPreview = true;
        for (const [distance, width] of cases) {
            values.clusterCameraPreviewDistance = distance;
            const sample = model.get('cluster');
            assert.strictEqual(sample.distance, distance);
            assert.strictEqual(model.get('hud').distance, 600);
            view.draw(cr, anchor, sample);
            assert.strictEqual(view.phases[0].width, width);
        }
        const uploads = writes;
        values.clusterCameraScale = 120;
        model.revision++;
        view.draw(cr, anchor, model.get('cluster'));
        assert.strictEqual(ref('face_off').w, 360);
        assert.strictEqual(writes, uploads);
        Object.assign(values, Object.fromEntries(unit.settings.map((v) => [v.key, v.default])));
        view.hide();
        assert(!model.timer);
        assert(!Array.from(map.layers.values()).some((l) => l.visible));
        console.log('PASS MAP 42 combinations, original icon/unit, aligned atlas, round 18px cap and 100 flips with 0 pixel uploads');
    } finally {
        view.hide();
    }
}

async function run() {
    {
        const { viewReader, service, registered } = require(path.join(root, 'tbt_view'));
        const { LiveGuidance } = require(path.join(root, 'tbt_guidance'));
        const { names } = require(path.join(root, 'camera'));
        const stream = new LiveGuidance(() => {});
        stream.enabled = true;
        stream.route(true);
        const record = (turn) => ({ intersection: { direction: turn, [names.formatted]: { distance: '40', unit: 4 } } });
        let close = 0, gets = 0, calls = 0, sequence = 4, ambiguous = false;
        const api = {
            proxy: async iface => {
                assert.strictEqual(iface, service);
                return { shutdown() { close++; }, getValue: async field => {
                    assert.strictEqual(field, registered);
                    gets++;
                    return ['map', 'hud', 'other'];
                } };
            },
            call: async (proxy, op, payload) => {
                calls++;
                const id = payload.viewId;
                if (op === 'getViewConfig') return { GenericListError: 0, configSequenceId: 4,
                    viewConfig: { targetUI: id === 'map' ? 2 : 3 } };
                assert.strictEqual(op, 'getViewContent');
                assert.notStrictEqual(id, 'map');
                return { GenericListError: 0, viewContent: {
                    configSequenceId: sequence, type: { contentType: 'HIGH_GUIDING' }, ramsesSceneId: 12,
                    associatedEvent: record(ambiguous && id === 'other' ? 'LEFT' : 'RIGHT')
                } };
            }
        };
        const fallback = viewReader(api);
        const revision = stream.revision;
        await Promise.all([fallback.read(stream, revision), fallback.read(stream, revision)]);
        assert.strictEqual(gets, 1);
        assert.strictEqual(calls, 5);
        assert(stream.sample && stream.sample.current === 'RIGHT');
        stream.receive({ [names.cell]: record('LEFT') });
        assert.strictEqual(stream.sample.current, 'LEFT');
        fallback.stop();
        await Promise.resolve();
        assert.strictEqual(close, 1);
        stream.receive(null);
        for (const mode of ['ambiguous','late','sequence']) {
            ambiguous = mode === 'ambiguous';
            sequence = mode === 'sequence' ? 5 : 4;
            const read = viewReader(api);
            const task = read.read(stream, stream.revision);
            if (mode === 'late') { stream.route(false); stream.route(true); }
            await task;
            assert.strictEqual(stream.sample, null);
            read.stop();
        }
        stream.route(false);
        console.log('PASS Korean HUD content fallback, current sequence, route lifetime, conflict, read-only and single request');
    }
    decoding();
    clusterPixels();
    const surfaces = [], lamps = new ShiftLights(settings);
    let updates = 0;
    const model = lamps.cameras = new Cameras(settings, () => { updates++; redraw(); });
    const cr = {
        image: (spec) => Object.assign({}, spec),
        pixels: (ref, rects, buf) => {
            const pixels = rects ? rects.reduce((sum, r) => sum + r.w * r.h, 0) : ref.iw * ref.ih;
            assert(Buffer.isBuffer(buf) && buf.length === pixels * 4);
            if (ref.target === 'hud') ref.snapshot = Buffer.from(buf);
            ref.uploads = (ref.uploads || 0) + 1;
            return true;
        },
        set(ref, patch) { Object.assign(ref, patch); },
        drop(ref) { ref.released = true; },
    };
    for (const target of ['map','hud']) {
        const surface = new ImageLayers(target, settings, lamps);
        const anchor = target === 'hud' ? { x: 289, y: 100, w: 402, h: 35 } : { x: 397, y: 110, w: 295, h: 36 };
        const prefix = target === 'map' ? 'cluster' : 'hud';
        values[prefix + 'CameraEnabled'] = true;
        values[prefix + 'ShiftEnabled'] = true;
        surfaces.push({ surface, anchor, prefix, widget: new Widget(surface) });
    }
    function redraw() {
        for (const { widget, anchor, prefix } of surfaces) widget.draw(cr, anchor, model.get(prefix));
    }
    const send = (f) => {
        model.input('speed', f.SPEED[names.speedKey]);
        model.input('dart', dart(f));
    };
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    model.start({}, false, true, true);
    try {
        send(fixture('point', 601, 83));
        assert.strictEqual(model.live, null);
        const hud = surfaces[1].surface;
        const readHud = require(path.join(root, 'binary'))('gear');
        const atlas = readHud('camera_speed_meter_number_hud_black.rgba');
        const metre = readHud('camera_speed_meter_m_hud_black.rgba');
        const cells = JSON.parse(readHud('hud_cells.json').toString());
        const limits = readHud('camera_speed_number_hud_black.rgba');
        const base = readHud('camera_speed_background_hud_black.rgba');
        const origins = [71, 0, 7, 15, 23, 31, 39, 47, 55, 63];
        for (let limit = 5; limit <= 160; limit += 5) {
            surfaces[1].widget.draw(cr, surfaces[1].anchor, { limit, distance: 600, flash: false });
            assert(surfaces[1].widget.visible);
            const frame = hud.layers.get('camera_off').ref.snapshot;
            const [sx, sy] = cells[limit / 5 - 1];
            assert.strictEqual(frame.length, 51 * 53 * 4);
            for (let y = 0; y < 42; y++) {
                for (let x = 0; x < 42; x++) {
                    const src = ((sy + y) * 504 + sx + x) * 4;
                    const dst = ((5 + y) * 51 + 4 + x) * 4;
                    if (limits[src + 3] === 255) assert.strictEqual(frame[dst], limits[src]);
                    if (limits[src + 3]) assert(5 + y < 40, 'limit must clear the distance row');
                }
            }
            // Camera glyph and its dark tile are part of the supplied background.
            assert.deepStrictEqual(frame.slice(0, 16 * 51 * 4), base.slice(0, 16 * 51 * 4));
        }
        send(fixture('point', 600, 80, 81));
        assert.strictEqual(model.live, null);
        assert.strictEqual(model.mapLive.limit, 81);
        for (const d of [600, 123, 456, 111, 78, 99, 9, 1]) {
            surfaces[1].widget.draw(cr, surfaces[1].anchor, { limit: 80, distance: d, flash: false });
            const layer = hud.layers.get('camera_off').ref;
            assert.deepStrictEqual([layer.x, layer.y, layer.w, layer.h], [121, 327, 51, 53]);
            const run = String(d);
            const width = run.length * 8 + 10 - 2 * (run.split('1').length - 1);
            let x = Math.floor((51 - width) / 2);
            for (const digit of run) {
                const w = digit === '1' ? 5 : 7;
                for (let row = 0; row < 11; row++) {
                    const src = (78 * row + origins[Number(digit)]) * 4;
                    const dst = ((40 + row) * 51 + x) * 4;
                    for (let i = 0; i < w * 4; i += 4) {
                        if (atlas[src + i + 3] === 255) assert.strictEqual(layer.snapshot[dst + i], atlas[src + i]);
                        if (!atlas[src + i + 3]) assert.strictEqual(layer.snapshot[dst + i], 255);
                    }
                }
                x += w + 1;
            }
            for (let row = 0; row < 8; row++) {
                const dst = ((43 + row) * 51 + x) * 4;
                for (let col = 0; col < 10; col++) {
                    const src = (row * 10 + col) * 4;
                    if (metre[src + 3] === 255) assert.strictEqual(layer.snapshot[dst + 4 * col], metre[src]);
                }
            }
        }
        const sign = hud.layers.get('camera_off').ref;
        const uploads = sign.uploads;
        for (const x of [1, 0, -1, -119, 2, 3, 57, 58, 504, 1]) {
            values.hudCameraX = x;
            model.revision++;
            surfaces[1].widget.draw(cr, surfaces[1].anchor, { limit: 80, distance: 1, flash: false });
            assert.strictEqual(sign.x, 120 + x - 1);
            assert.strictEqual(sign.y, 327);
            assert.strictEqual(sign.uploads, uploads);
        }
        for (const y of [-72, -1, 0, 106, 150, 280, 351]) {
            values.hudCameraY = y;
            model.revision++;
            surfaces[1].widget.draw(cr, surfaces[1].anchor, { limit: 80, distance: 1, flash: false });
            assert.strictEqual(sign.y, 100 + y - 26);
            assert.strictEqual(sign.uploads, uploads);
        }
        values.hudCameraY = 200;
        model.revision++;
        send(point);
        const cached = new Map();
        for (const { surface } of surfaces) {
            for (const layer of surface.layers.values()) cached.set(layer, layer.ref.uploads);
        }
        assert.strictEqual(model.live.flash, false);
        assert(!model.timer);
        const rings = surfaces.map((s) => s.widget.box.x);
        const old = updates;
        for (let n = 0; n < 500; n++) send(point);
        assert.strictEqual(updates, old);
        send(fixture('point', 600, 84));
        const timer = model.timer;
        assert(timer && model.period === 500 && model.outputs.size === 2);
        await wait(535);
        const face = (s) => s.target === 'map' ? 'camera_face_' : 'camera_';
        for (const { surface } of surfaces) assert(surface.layers.get(face(surface) + 'off').visible);
        await wait(500);
        for (const { surface } of surfaces) {
            assert(surface.layers.get(face(surface) + 'on').visible);
            for (const layer of surface.layers.values()) {
                assert.strictEqual(layer.ref.uploads, cached.get(layer) || 1);
            }
        }
        const warning = hud.layers.get('camera_on').ref;
        const steady = hud.layers.get('camera_off').ref;
        for (const layer of [steady, warning]) {
            assert.deepStrictEqual([layer.x, layer.y, layer.iw, layer.ih, layer.w, layer.h],
                [sign.x, sign.y, 51, 53, 51, 53]);
        }
        assert.deepStrictEqual(warning.snapshot.slice(40 * 51 * 4), steady.snapshot.slice(40 * 51 * 4));
        assert(!warning.snapshot.equals(steady.snapshot));
        // Keep the numbers identical: an icon-only transition must invalidate both phases.
        const normal = Buffer.from(steady.snapshot);
        send(fixture('combined', 600, 84));
        assert.strictEqual(model.live.kind, 'combined');
        surfaces[1].widget.ring(false);
        surfaces[1].widget.ring(true);
        for (const [layer, colour] of [[steady, 'black'], [warning, 'red']]) {
            const bg = readHud('camera_speed_background_hud_blinker_' + colour + '.rgba');
            assert.deepStrictEqual(layer.snapshot.slice(0, 4 * 51 * 4), bg.slice(0, 4 * 51 * 4));
        }
        assert(!normal.equals(steady.snapshot));
        send(fixture('point', 600, 84));
        surfaces[1].widget.ring(false);
        surfaces[1].widget.ring(true);
        assert.deepStrictEqual(steady.snapshot, normal);
        console.log('PASS HUD point -> combined -> point, unchanged limit/distance, black/red');
        const currentTimer = model.timer;
        for (const d of [101, 99, 9, 1]) {
            send(fixture('point', d, 84));
            assert.strictEqual(model.timer, currentTimer);
            assert.deepStrictEqual(surfaces.map((s) => s.widget.box.x), rings);
        }
        lamps.cameras = model;
        for (const stage of [0, 'flash', 'red', null]) {
            lamps.stage = stage;
            for (const prefix of ['hud', 'cluster']) {
                assert.strictEqual(lamps.display(prefix), prefix === 'hud' && stage !== null ? stage : 'camera');
                values[prefix + 'CameraEnabled'] = false;
                assert.strictEqual(lamps.display(prefix), stage);
                values[prefix + 'CameraPreview'] = true;
                assert.strictEqual(lamps.display(prefix), prefix === 'hud' && stage !== null ? stage : 'camera');
                values[prefix + 'CameraPreview'] = false;
                values[prefix + 'CameraEnabled'] = true;
            }
        }
        values.clusterCameraEnabled = false;
        redraw();
        assert.strictEqual(model.outputs.size, 1);
        assert(!surfaces[0].widget.visible);
        model.input('speed', null);
        assert.strictEqual(model.timer, null);
        assert.strictEqual(model.live.flash, false);
        send(fixture('off', 10, 40));
        assert.strictEqual(model.live, null);
        send(fixture('point', 0, 84));
        assert.strictEqual(model.live, null);
        assert.strictEqual(model.mapLive.distance, 0);
        send(fixture('off', 0, 0));
        assert.strictEqual(model.mapLive, null);
        console.log('PASS 601/600m, +3/+4, 500ms phases, one clock, fixed origin, HUD 32 cells and all distance glyphs, concurrent HUD shift and no redundant uploads');

        // Single event-list proxy. Live and camera are independent consumers.
        let opens = 0, releaseRead;
        const reads = [], routed = [];
        const reader = { revision: 1, list: (reply, epoch) => {
            if (epoch === reader.revision) routed.push(reply);
        } };
        const shared = new Cameras(settings, () => {});
        const link = {
            proxy: async () => { opens++; return { isAvailable: () => true, shutdown() {} }; },
            call: async (p, method, params) => {
                reads.push(params.viewConfigs[0].viewport.includedTypes);
                return new Promise(done => { releaseRead = done; });
            }
        };
        shared.start(link, true, true, true);
        await wait(15);
        assert.strictEqual(reads.length, 1);
        shared.turns(reader);
        releaseRead({});
        await wait(1050);
        assert.strictEqual(opens, 1);
        assert.strictEqual(reads.length, 2);
        assert(reads[1].includes('INCLUDE_SPEED_CAMERA') && reads[1].includes('INCLUDE_ACTIVE_MANEUVERS'));
        assert.strictEqual(routed.length, 0, 'camera-only reply not forwarded to TBT');
        shared.start(link, true, true, false);
        reader.revision++;
        shared.turns(reader);
        releaseRead({});
        await wait(1050);
        assert.strictEqual(reads.length, 3);
        assert(!reads[2].includes('INCLUDE_SPEED_CAMERA'));
        assert.strictEqual(routed.length, 0, 'late response belongs to old route');
        releaseRead({ live: true });
        await wait(20);
        assert.strictEqual(routed.length, 1);
        shared.turns(null);
        assert.strictEqual(shared.stopQuery, null);
        shared.start({}, false, false, false);
        const isolated = new Cameras(settings, () => {});
        isolated.start(link, true, true, true);
        await wait(20);
        isolated.turns(reader);
        releaseRead(reply([point]));
        await wait(1050);
        isolated.start(link, true, true, false);
        isolated.start(link, true, true, true);
        releaseRead(reply([point]));
        await wait(25);
        assert.strictEqual(isolated.live, null, 'previous camera generation cannot restore a point');
        await wait(1040);
        releaseRead({ [names.error]: 2 });
        await wait(1050);
        assert.deepStrictEqual(reads[reads.length - 1], ['INCLUDE_SPEED_CAMERA']);
        releaseRead(reply([point]));
        await wait(30);
        assert.strictEqual(isolated.live.limit, 80);
        assert.strictEqual(isolated.rx.list, 2);
        isolated.turns(null);
        isolated.start(null, false, false, false);
        assert.strictEqual(isolated.rx.list, 0);
        console.log('PASS rejected mixed filter, same proxy camera-only retry, camera epoch and teardown');

        console.log('PASS shared list, one reader, changed filters, stale reply, release');

        let calls = 0, closed = 0, release, availability;
        const signals = {
            proxy: async (iface, instance) => {
                assert.strictEqual(iface, names.list);
                assert.strictEqual(instance, names.instance);
                return { shutdown: () => { closed++; } };
            },
            onAvailable: async (_, fn) => { availability = fn; fn(true); },
            call: async (proxy, method, params) => {
                calls++;
                assert.strictEqual(method, names.query);
                assert.deepStrictEqual(params, query());
                return new Promise((r) => { release = r; });
            },
        };
        model.start(signals, true, true, true);
        model.start(signals, true, true, true);
        await wait(15);
        assert.strictEqual(calls, 1);
        availability(false);
        release(reply([point]));
        await wait(10);
        assert.strictEqual(model.live, null);
        availability(true);
        await wait(30);
        assert.strictEqual(calls, 2);
        release(reply([point]));
        await wait(20);
        assert.strictEqual(model.live.distance, 600);
        model.input('list', null, 'query');
        assert.strictEqual(model.live, null);
        send(point);
        model.input('list', null, 'no camera in view');
        assert(model.live, 'empty view must not erase a fresh notifier');
        const originalNow = Date.now;
        try {
            Date.now = () => originalNow() + 2500;
            model.compute();
            assert.strictEqual(model.live, null);
        } finally { Date.now = originalNow; }
        model.start(signals, true, false, false);
        await wait(10);
        assert.strictEqual(closed, 1);
        assert.strictEqual(model.live, null);
        // No guidance event or phone input. Empty view -> travel -> fresh list.
        let attempts = 0;
        const start = Date.now();
        let elapsed = 0;
        try {
            Date.now = () => start + elapsed;
            const bmw = {
                proxy: async (iface) => { assert.strictEqual(iface, names.list); return { shutdown() {} }; },
                call: async () => {
                    attempts++;
                    if (attempts === 1) return reply([]);
                    if (attempts < 5) throw new Error('simulated timeout');
                    return reply([point]);
                }
            };
            model.start(bmw, true, true, true);
            await wait(15);
            assert.strictEqual(model.live, null);
            elapsed = 1100;
            model.input('speed', { [names.speedAttr]: 640 });
            await wait(15);
            assert.strictEqual(attempts, 2);
            for (let i = 0; i < 2; i++) {
                elapsed += 2050;
                await wait(2050);
            }
            assert.strictEqual(attempts, 4);
            elapsed += 29000;
            model.input('speed', { [names.speedAttr]: 640 });
            assert.strictEqual(attempts, 4);
            elapsed += 1100;
            model.input('speed', { [names.speedAttr]: 640 });
            await wait(25);
            assert.strictEqual(attempts, 5);
            assert.strictEqual(model.live.distance, 600);
            console.log('PASS BMW camera feed without route, movement after empty, cooldown and recovery');
        } finally { Date.now = originalNow; }
        console.log('PASS read-only query reconnect, stale response ignored, cancellation');
    } finally {
        model.start({}, false, false, false);
        surfaces.forEach((s) => s.widget.hide());
    }
}

run().catch((err) => { console.error(err); process.exitCode = 1; });

