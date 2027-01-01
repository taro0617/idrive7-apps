'use strict';

// Run against the actual Kit-packed application after ./build.sh.
const assert = require('assert');
const dir = '../../dist/taro_drive_mode/source/javascript/';
const { TbtPreview } = require(dir + 'tbt_preview');
const { TbtClock, interval } = require(dir + 'tbt_clock');
const { MAX_CACHE, BlockCache } = require(dir + 'tbt_cache');
const { laneWindow } = require(dir + 'tbt_lanes');
const { planLayers } = require(dir + 'tbt_policy');
const app = require('../../apps/taro_drive_mode/app.json');
const values = {};
for (const field of app.settings) values[field.key] = field.default;
const settings = { get: key => values[key] };
assert.deepStrictEqual([values.hudTbtFace, values.hudBoxDin, values.hudBoxStreet, values.hudTbtStreetSize,
    values.hudTbtStreetMax], ['din', '400', 'kr400', 21, 30]);
for (const [key, expected] of Object.entries({
    Turn: [160, 45, 68, 68, 65], Now: [239, 77, 85, 28, 95],
    Arrow: [230, 43, 30, 30, 55], NextDist: [257, 43, 67, 34, 85],
    Lane1: [0, 143, 330, 30, 90], Lane2: [0, 122, 330, 25, 85], Street: [322, 3, 320, 22, 90],
})) {
    assert.deepStrictEqual(['X', 'Y', 'W', 'H', 'Opacity'].map(k => values['hudTbt' + key + k]), expected, key);
}

assert.deepStrictEqual([0, 100, 101, 300, 301, null].map(interval), [200, 200, 300, 300, 400, 400]);
const pending = [];
const clock = new TbtClock({
    now: () => 1, later: (fn, delay) => pending.push({ fn, delay }), cancel: id => { pending[id - 1].cancelled = true; }
});
clock.commit();
for (let i = 0; i < 100; i++) clock.request(350, assert.fail);
assert.strictEqual(pending.length, 1);
assert.strictEqual(pending[0].delay, 400);
clock.request(95, assert.fail);
assert.strictEqual(pending[1].delay, 200);
clock.stop();
pending.forEach(task => { assert(task.cancelled); task.fn(); });

for (let count = 4; count <= 24; count++) {
    for (let cap = 3; cap <= 15; cap++) {
        for (let index = 0; index < count; index++) {
            const lanes = Array.from({ length: count }, (_, i) => ({ kind: i === index ? 'best' : 'normal', follow: [] }));
            const ids = laneWindow(lanes, cap);
            assert.strictEqual(ids.length, Math.min(cap, count));
            assert(ids.includes(index));
            const actual = ids.filter(id => id !== null);
            assert.strictEqual(ids[0] === null, actual[0] > 0);
            assert.strictEqual(ids[ids.length - 1] === null, actual[actual.length - 1] < count - 1);
        }
    }
}

const scene = new TbtPreview();
assert(values.hudTbtNowX + values.hudTbtNowW <= values.hudBoxWidth, 'current distance fits the HUD box');
const draws = [];
const draw = scene.draw.bind(scene);
scene.draw = part => { draws.push(part.id); return draw(part); };
const render = changes => {
    draws.length = 0;
    Object.assign(values, changes);
    return scene.compose(settings);
};
// Each lane priority uses its own alpha before applying row opacity.
for (const n of [1, 2]) {
    const key = 'hudTbtLane' + n;
    const defaults = planLayers(scene.doc, scene.state.sample, settings).find(p => p.id === (n === 1 ? 'roadOne' : 'roadTwo'));
    assert.strictEqual(defaults.payload.rule, n === 1);
    const plain = Object.assign({}, defaults, { payload: Object.assign({}, defaults.payload, { rule: false }) });
    const original = scene.draw(plain), withRule = scene.draw(defaults);
    const changedRows = [];
    const stride = original.iw * 4;
    for (let y = 0; y < original.ih; y++) {
        const start = y * stride;
        if (!original.rgba.slice(start, start + stride).equals(withRule.rgba.slice(start, start + stride))) changedRows.push(y);
    }
    assert.deepStrictEqual(changedRows, n === 1 ? [1, 2] : []);
    const style = defaults.payload.options;
    assert.strictEqual(style.Fill, '#98a2a5');
    assert.strictEqual(style.FillAlpha, 80);
    assert.strictEqual(style.PriorityAlpha, n === 1 ? 75 : 85);
    assert.strictEqual(style.InkAlpha, 85);
    assert.strictEqual(values[key + 'Center'], true);
    assert.strictEqual(style.Ink, '#00ffb0');
    const drawStyle = changes => scene.draw(Object.assign({}, defaults, {
        payload: Object.assign({}, defaults.payload, { options: Object.assign({}, style, changes) })
    }));
    const tile = scene.draw(defaults);
    const arrows = drawStyle({ FillAlpha: 0 });
    const withoutBest = drawStyle({ InkAlpha: 0 });
    let gray = false, mint = false, blended = false;
    for (let i = 0; i < tile.rgba.length; i += 4) {
        if (tile.rgba[i + 3] && tile.rgba.readUIntBE(i, 3) === 0x98a2a5) gray = true;
        if (arrows.rgba[i + 3] && arrows.rgba.readUIntBE(i, 3) === 0x00ffb0) {
            mint = true;
            if (tile.rgba.readUInt32BE(i) !== withoutBest.rgba.readUInt32BE(i)) blended = true;
        }
    }
    assert(gray && mint && blended, 'gray gradient and visible mint arrow on row ' + n);
    const opts = { Count: '0', Limit: 12, Fill: '#ffffff', FillAlpha: 0,
        Ink: '#38bdf8', InkAlpha: 70, PriorityAlpha: 40 };
    const masks = new (require(dir + 'tbt_lanes').LaneRows)({ 'straight:straight': Buffer.alloc(4096, 255).toString('base64') });
    const row = { lanes: ['priority', 'best', 'normal'].map(kind => ({ kind, follow: ['straight'], others: [] })), lines: [] };
    const box = { width: 90, height: 30 };
    const backdrop = masks.draw(row, { width: 90, height: defaults.rect.height },
        Object.assign({}, style, { PriorityAlpha: 0, InkAlpha: 0 }), false);
    for (const x of [15, 45]) {
        const opacity = y => backdrop.rgba[(y * backdrop.iw + x) * 4 + 3];
        assert.strictEqual(opacity(0), 0);
        const visible = Array.from({ length: backdrop.ih }, (_, y) => y).filter(y => opacity(y));
        // Original pixel spans were 13..29 and 11..24. Trim the bottom and lift by one.
        const [first, last] = n === 1 ? [12, 27] : [10, 22];
        assert.deepStrictEqual(visible, Array.from({ length: last - first + 1 }, (_, i) => first + i));
        assert(opacity(visible[visible.length - 1]) > opacity(Math.floor(backdrop.ih / 2)), 'bottom-up gradient row ' + n);
    }
    const pixels = masks.draw(row, box, opts, false);
    const alpha = tile => [15, 45, 75].map(x => tile.rgba[(15 * 90 + x) * 4 + 3]);
    assert.deepStrictEqual(alpha(pixels), [102, 179, 255]);
    assert.deepStrictEqual(alpha(masks.draw(row, box, Object.assign({}, opts, {PriorityAlpha: 0, InkAlpha: 100}), false)),
        [0, 255, 255]);
    const prefs = Object.assign({}, values, { [key + 'PriorityAlpha']: 40, [key + 'InkAlpha']: 70 });
    const part = planLayers(scene.doc, scene.state.sample, {get: k => prefs[k]}).find(v => v.id === (n === 1 ? 'roadOne' : 'roadTwo'));
    assert.strictEqual(part.payload.options.PriorityAlpha, 40);
    assert.strictEqual(part.payload.options.InkAlpha, 70);
}
console.log('PASS independent priority and best lane arrows on both rows');
const first = render({});
{
    const preview = new TbtPreview();
    const prefs = Object.assign({}, values, { hudTbtPreset: '95', hudTbtNextMode: 'both',
        hudBoxHangul: true, hudTbtNext: true });
    const opts = { get: key => prefs[key] };
    const layers = () => planLayers(preview.doc, preview.state.sample, opts);
    const base = layers();
    const name = '우회전 좌회전 유턴 초월이편한세상 뽀록이';
    for (const [key, digits, unit] of [['km', '999.9', 'km'], ['m', '999', 'm']]) {
        prefs.hudTbtTemplate = key;
        const plan = layers();
        assert.deepStrictEqual(plan.map(v => v.id), base.map(v => v.id));
        for (const part of plan) {
            const original = base.find(v => v.id === part.id);
            assert.deepStrictEqual(part.rect, original.rect);
            if (part.id === 'street') assert.strictEqual(part.payload.text, name);
            else if (part.id === 'distanceNow' || part.id === 'distanceNext')
                assert.deepStrictEqual(part.payload.formatted, { digits, unit });
            else assert.deepStrictEqual(part, original);
        }
        const frame = preview.compose(opts);
        assert(frame && frame === preview.compose(opts));
        for (const id of ['distanceNow', 'distanceNext', 'street'])
            assert(preview.cache.items.get(id).tile.rgba.some(Boolean), id);
    }
    prefs.hudTbtTemplate = 'json';
    assert.deepStrictEqual(layers(), base);
    console.log('PASS preview templates share Korean text, exact distances, unchanged layout and cache');
}
const initialPixels = Buffer.from(first.rgba);
assert.strictEqual(first.rgba.length, 224400);
assert.strictEqual(draws.length, 7);
assert.strictEqual(render({}), first);
assert.deepStrictEqual(draws, []);
const seen = new Set();
for (const name of ['over', 'under', 'tunnel', 'json']) {
    const out = render({ hudTbtSampleIcon: name });
    assert.deepStrictEqual(draws, ['turnNow']);
    if (name === 'json') assert.deepStrictEqual(out.rgba, initialPixels);
    else {
        const icon = scene.images[name];
        assert.deepStrictEqual([icon.iw, icon.ih], [126, 126]);
        assert(!out.rgba.equals(initialPixels));
        seen.add(require('crypto').createHash('sha256').update(out.rgba).digest('hex'));
    }
}
assert.strictEqual(seen.size, 3);
console.log('PASS TBT over/under/tunnel, 126px assets, one changed block and default restoration');
assert.notStrictEqual(render({ hudTbtLane1X: -4, hudTbtStreetOpacity: 60 }), first);
assert.deepStrictEqual(draws, []);
render({ hudTbtPreset: '95' });
assert.deepStrictEqual(draws, ['distanceNow']);
render({ hudTbtLane2Visible: false, hudTbtNextMode: 'icon' });
assert.deepStrictEqual(draws, ['roadOne']);
assert(!scene.cache.items.has('roadTwo') && !scene.cache.items.has('distanceNext'));
render({ hudTbtCount: '24', hudTbtLimit: 13, hudTbtLane2Visible: true });
assert.deepStrictEqual(draws, ['roadOne', 'roadTwo']);
for (const weight of ['kr400', 'kr500', 'kr700']) {
    render({ hudBoxHangul: true, hudBoxStreet: weight });
    assert.deepStrictEqual(draws, ['street']);
    assert(scene.cache.items.has('street'));
    const keys = Array.from(scene.text.pages.keys());
    assert(keys.length <= 6 && keys.some(k => k.startsWith(weight)));
    assert(keys.every(k => !k.startsWith('kr') || k.startsWith(weight)));
    const loc = { weight, size: values.hudTbtStreetSize, maximum: 30 };
    const glyph = scene.text.glyph(weight, '가');
    assert.strictEqual(glyph.size, 21);
    assert.strictEqual(glyph.size, loc.size);
    const step = glyph.advance + 1;
    const box = { width: step + Math.max(glyph.left + glyph.w, glyph.advance), height: 22 };
    const line = scene.text.street('가가', box, loc);
    const top = Math.round((box.height - glyph.h) / 2);
    for (let y = 0; y < glyph.h; y++) {
        for (let x = 0; x < glyph.w; x++) {
            const i = (y + top) * box.width + glyph.left + x;
            const alpha = glyph.mask[y * glyph.w + x];
            assert.strictEqual(line.rgba[4 * i + 3], alpha);
            assert.strictEqual(line.rgba[4 * (i + step) + 3], alpha);
        }
    }
    assert.deepStrictEqual(scene.text.street('가가가가', box, loc), scene.text.street('가…', box, loc));
}
for (const weight of ['300', '400', '500']) {
    for (const [block, size, unit] of [['Now', 25, 15], ['NextDist', 18, 11]]) {
        assert.strictEqual(values['hudTbt' + block + 'Size'], size);
        const box = { width: values['hudTbt' + block + 'W'], height: values['hudTbt' + block + 'H'] };
        const face = 'din' + weight;
        const cases = [[800, '800', 'm'], [88800, '88.8', 'km']];
        if (block === 'Now') {
            cases.push([999900, '999.9', 'km'], [888800, '888.8', 'km'], [444400, '444.4', 'km']);
        }
        for (const [metres, digits, suffixText] of cases) {
            const tile = scene.text.distance(metres, box, size, Number(weight), false, 'din');
            const glyphs = Array.from(digits + suffixText, (ch, i) =>
                scene.text.glyph(face, ch, i < digits.length ? size : unit));
            const top = Math.min(...glyphs.map(g => g.top));
            const bottom = Math.max(...glyphs.map(g => g.top + g.h));
            const y = Math.round((box.height - top - bottom) / 2);
            const advance = glyphs.slice(0, digits.length).reduce((a, g) => a + g.advance, 0);
            const reserve = Math.max(advance, 3 * glyphs[0].advance);
            const suffix = glyphs.slice(digits.length).reduce((a, g) => a + g.advance, 0);
            const gap = Math.round(size * .2);
            assert(reserve + gap + suffix <= box.width, 'native digits and unit must fit without reducing spacing');
            let x = Math.floor((box.width - reserve - gap - suffix) / 2) + reserve - advance;
            const expected = Buffer.alloc(box.width * box.height);
            glyphs.forEach((g, i) => {
                if (i === digits.length) x += gap;
                for (let j = 0; j < g.h; j++) for (let k = 0; k < g.w; k++) {
                    const index = (y + g.top + j) * box.width + x + g.left + k;
                    expected[index] = Math.max(expected[index], g.mask[j * g.w + k]);
                }
                x += g.advance;
            });
            for (let i = 0; i < expected.length; i++) {
                assert.strictEqual(tile.rgba[4 * i + 3], expected[i], block + ' native ' + weight);
            }
        }
        assert(scene.text.distance(999999, box, size, Number(weight), false, 'din'));
    }
    render({ hudBoxDin: weight, hudTbtNextMode: 'both' });
    assert(scene.cache.items.has('distanceNow') && scene.cache.items.has('distanceNext'));
    assert(!draws.includes('street'));
}
const epoch = scene.state.epoch;
const sample = scene.state.sample;
scene.begin('new', { currentMetres: 1200 });
assert(!scene.state.accept(epoch, sample));
assert.deepStrictEqual(planLayers(scene.doc, scene.state.sample, settings).map(p => p.id), ['distanceNow', 'street']);
scene.clear();
assert.strictEqual(render({}), null);
assert.strictEqual(scene.cache.bytes + scene.text.pages.size + scene.rows.masks.size, 0);
assert(!scene.state.accept(scene.state.epoch, sample));
const cache = new BlockCache();
for (let i = 0; i < 7; i++) {
    cache.tile(i, 'memo', () => ({ rgba: Buffer.alloc(224400) }));
    assert(cache.bytes <= MAX_CACHE);
}
console.log('PASS TBT timing, stale callbacks, lane windows, cache, fonts, layout, route epochs');


// Route data is independent of every parked override. Unknown enum values
// retain information without promising a direction.
{
    const { decodeDart, LiveGuidance } = require(dir + 'tbt_guidance');
    const { names } = require(dir + 'camera');
    const raw = (value) => ({ [names.cell]: { intersection: {
        direction: value, description: { elements: [{ text: '한강대로' }] },
        [names.formatted]: { distance: '1.2 km', unit: 1 }
    } } });
    const decoded = decodeDart(raw(5));
    assert.strictEqual(decoded.current, 'RIGHT');
    assert.strictEqual(decoded.currentMetres, 1200);
    assert.strictEqual(decoded.street, '한강대로');
    assert.strictEqual(decodeDart(raw(255)).current, 'FOLLOW');
    assert.strictEqual(decodeDart({ [names.cell]: { speedCamera: {} } }), null);
    const live = new TbtPreview(decoded);
    const reference = require('../../apps/redline/nav');
    const compare = (kind, key, size) => {
        for (let i = 0; i <= size; i++) {
            const transmitted = { [names.cell]: { [kind]: { [key]: i, [names.formatted]: { distance: '100', unit: 4 } } } };
            const ref = reference.decodeDart(transmitted);
            const value = decodeDart(transmitted);
            assert(ref && value);
            const same = ref.dir === 'NONE' || !ref.dir ? 'FOLLOW' : ref.dir;
            const expected = same === 'OVERPASS' ? 'over' : same === 'UNDERPASS' ? 'under' : same;
            assert.strictEqual(value.current, expected, kind + ' ' + i);
            assert(live.images[value.current], value.current);
        }
    };
    // The catalogue contains two U-turns. Sharpness belongs to the normal
    // turn enum. Reuse a U-turn across geometry variations but retain its side.
    for (const side of ['LEFT', 'RIGHT']) {
        const u = 'UTURN_' + side;
        const bend = 'HARD_' + side;
        for (const code of [u, side === 'LEFT' ? 9 : 8, { name: u }, { value: side === 'LEFT' ? 9 : 8 }]) {
            const actual = raw(code);
            actual[names.cell].intersection.detailedGeometry = 255;
            assert.strictEqual(decodeDart(actual).current, u);
        }
        assert.strictEqual(decodeDart(raw(bend)).current, bend);
        assert.notDeepStrictEqual(live.images[bend], live.images[u]);
        assert.notDeepStrictEqual(live.images[side], live.images[u]);
    }
    assert.notDeepStrictEqual(live.images.UTURN_LEFT, live.images.UTURN_RIGHT);
    console.log('PASS same-side U-turn variants share a sprite, hard turns and opposite sides stay distinct');
    compare('intersection', 'direction', 10);
    compare('branch', 'branchType', 16);
    console.log('PASS local Redline turn and branch decode comparison including unmapped values');
    const style = { get: key => ({ hudTbtSampleIcon: 'tunnel', hudTbtPreset: '25', hudTbtTemplate: 'm', hudBoxHangul: true }[key]) };
    const blocks = planLayers(live.doc, decoded, style);
    assert.strictEqual(live.metres(style), 1200);
    assert.strictEqual(blocks.find(p => p.id === 'turnNow').payload.artwork, 'RIGHT');
    assert.strictEqual(blocks.find(p => p.id === 'street').payload.text, decoded.street);
    assert(!blocks.some(p => /Next|^lane/.test(p.id)));
    for (const index of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 255]) {
        const next = decodeDart(raw(index));
        live.updateLive(next);
        assert(live.images[next.current]);
        assert(live.compose(style));
    }
    live.clear();
    const callbacks = [];
    let expire;
    const state = new LiveGuidance(() => callbacks.push(1), {
        later(run, ms) { assert.strictEqual(ms, 3000); expire = run; return run; },
        cancel() { expire = null; }
    });
    state.enabled = true;
    state.receive(raw('LEFT'));
    assert.strictEqual(state.sample, null);
    const cold = expire;
    state.route(true);
    assert.strictEqual(state.sample.current, 'LEFT');
    cold();
    assert(state.sample && state.timer === null, 'keeping the same BMW Dart while stopped');
    const list = rows => ({ [names.view]: [{ [names.events]: rows }] });
    const revision = state.revision;
    const count = callbacks.length;
    state.receive(raw('LEFT'));
    assert.strictEqual(callbacks.length, count, 'same notification');
    state.list(list([{ laneGuiding: {} }, { speedCamera: {} }, raw('RIGHT'), raw('LEFT')]), revision);
    assert.strictEqual(state.sample.current, 'RIGHT');
    assert.strictEqual(state.source, 'List');
    const nearby = (direction, uid, distance, remaining) => {
        const event = raw(direction);
        const turn = event[names.cell].intersection;
        turn.uid = uid;
        turn.distanceToDestination = remaining;
        turn[names.formatted] = { unit: 4, distance: String(distance) };
        return event;
    };
    for (const pair of [[8, 10, 830, 700, 'LEFT', 130], [8, 9, 830, 665, undefined, undefined],
        [8, 3, 830, 785, undefined, undefined], [4, 5, null, null, 'LEFT', null]]) {
        const [a, b, first, then, direction, gap] = pair;
        state.list(list([nearby('RIGHT', a, 85, first), { laneGuiding: {} }, nearby('LEFT', b, 175, then)]), revision);
        assert.strictEqual(state.sample.next, direction);
        assert.strictEqual(state.sample.nextMetres, gap);
    }
    state.list(list([raw('RIGHT')]), revision);
    const beforeRepeat = callbacks.length;
    const retired = expire;
    state.list(list([raw('RIGHT')[names.cell]]), revision);
    retired();
    assert.strictEqual(state.sample.current, 'RIGHT');
    assert.strictEqual(callbacks.length, beforeRepeat);
    state.receive(raw('STRAIGHT_ON'));
    assert.strictEqual(state.sample.current, 'RIGHT');
    expire();
    assert.strictEqual(state.sample.current, 'STRAIGHT_ON');
    assert.strictEqual(state.source, 'Dart');
    state.list(list([raw('LEFT')]), revision);
    const pending = expire;
    state.route(false);
    assert.strictEqual(state.sample, null);
    assert.strictEqual(state.timer, null);
    state.receive(raw('LEFT'));
    state.route(true);
    state.list(list([raw('LEFT')]), revision);
    pending();
    assert.strictEqual(state.sample, null, 'no previous-route state');
    state.receive(raw('RIGHT'));
    state.offline();
    assert(!state.active && !state.sample);
    state.receive(raw('LEFT'));
    expire();
    state.route(true);
    assert(!state.sample, 'cannot resurrect expired pre-route input');
    state.receive(raw('RIGHT'));
    state.list(list([]), state.revision);
    assert.strictEqual(state.sample.current, 'RIGHT');
    state.receive(null);
    assert.strictEqual(state.sample, null);
    state.route(false);
    const unknown = { [names.cell]: { futureTurn: { [names.formatted]: { distance: '1,100 m', unit: 4 } } } };
    assert.strictEqual(decodeDart(unknown).current, 'FOLLOW');
    assert.strictEqual(decodeDart(unknown).currentMetres, 1100);
    assert.strictEqual(decodeDart({ [names.cell]: { trafficEvent: unknown[names.cell].futureTurn } }), null);
    assert.strictEqual(decodeDart({ [names.cell]: { intersection: { direction: 'LEFT', [names.invalid]: true } } }), null);
    console.log('PASS Redline stopped traffic, startup order, list union, Dart fallback, expiry, offline, old route rejection');
    console.log('PASS live decoder, unknown follow dot, Korean text, metric conversion, preview isolation and route cleanup');
}

// BMW GuidingTypes, not the parked JSON. A lane-only notification has to
// invalidate the appropriate HUD tile even when the turn did not change.
{
    const { decodeRows } = require(dir + 'tbt_lane_input');
    const { LiveGuidance } = require(dir + 'tbt_guidance');
    const { names } = require(dir + 'camera');
    const right = { directionToFollow: 5, otherDirections: [1, 5], isHighlighted: true };
    const row = { lanes: [{ otherDirections: [2] }, right, { directionsToFollow: ['RIGHT'], isHighlighted: true }],
        recommendedCarPositionLaneIndex: 1, laneMarkers: [1, 2, 'DASHED', 'SOLID'] };
    const both = { rows: [row, { lanes: [{ additionalLaneInfo: 1 }, { additionalLaneInfo: 9 }] }] };
    const decoded = decodeRows(both);
    assert.deepStrictEqual(decoded[0].lines, ['solid', 'dashed', 'dashed', 'solid']);
    assert.deepStrictEqual(decoded[0].lanes[1], {kind: 'best', follow: ['right'], others: ['straight']});
    assert.deepStrictEqual(decoded[1].lanes.map(l => l.kind), ['ellipsis', 'blocked']);
    assert.strictEqual(decodeRows({rows:[{lanes:[]},row]}).length, 0);
    assert.strictEqual(decodeRows({rows:[{lanes:[{directionToFollow:255}]}]}).length, 0);
    const own = { rows: [{ lanes: [{directionsToFollow: [9], isHighlighted: true},
        {directionsToFollow: [9], isHighlighted: false}], recommendedCarPositionLaneIndex:255 }] };
    assert.deepStrictEqual(decodeRows(own)[0].lanes.map(l => l.kind), ['best','priority']);
    let updates = 0;
    const stream = new LiveGuidance(() => updates++);
    const model = {};
    ['NAV', 'CP', 'AA'].forEach(id => { model[id] = {fields:[{normalized:'Idle',receivedAt:1}]}; });
    const turn = uid => ({ [names.cell]: { intersection: { uid, direction: 'RIGHT',
        [names.formatted]: { distance: '120', unit: 4 } } } });
    stream.enabled = true;
    model.NAV.fields[0].normalized = 'Active';
    stream.sync(model);
    stream.lanes(false, both);
    assert.strictEqual(stream.sample, null);
    stream.receive(turn(3));
    assert.deepStrictEqual(stream.sample.laneRows, decoded);
    const live = new TbtPreview(stream.sample);
    const style = { get: key => key === 'hudTbtCount' ? '24' : settings.get(key) };
    const scene = live.compose(style);
    const beforeLanes = Buffer.from(scene.rgba);
    assert(live.rows.masks.size > 0);
    assert.strictEqual(live.compose(style), scene);
    const { LaneRows } = require(dir + 'tbt_lanes');
    const tiles = new LaneRows(require('../../apps/taro_drive_mode/tbt/lanes.json'));
    const variants = Object.keys(tiles.data.layouts);
    assert.strictEqual(variants.length, 127);
    for (const shape of variants) {
        for (const branch of shape.split('/')) {
            const mask = tiles.mask(shape + ':' + branch + ':stem');
            assert(mask && mask.some(v => v > 140), shape + ' -> ' + branch);
            assert(tiles.masks.size <= 96);
        }
    }
    const previous = updates;
    stream.lanes(false, both);
    stream.receive(turn(3));
    assert.strictEqual(updates, previous);
    stream.lanes(false, {rows:[]});
    assert.deepStrictEqual(stream.sample.laneRows, []);
    live.updateLive(stream.sample);
    assert.notDeepStrictEqual(live.compose(style).rgba, beforeLanes);
    stream.lanes(false, own);
    stream.receive(turn(4));
    assert.strictEqual(stream.sample.laneRows.length, 0);
    const revision = stream.revision;
    model.CP.fields[0].normalized = 'Active';
    stream.sync(model);
    stream.changeProvider('CAR_PLAY');
    assert.strictEqual(stream.sample, null);
    stream.receive(turn(5));
    stream.lanes(false, own);
    assert.strictEqual(stream.sample.laneRows.length, 0);
    stream.lanes(true, both);
    assert.strictEqual(stream.sample.laneRows.length, 2);
    stream.list({}, revision);
    stream.resetLanes();
    assert.strictEqual(stream.sample.laneRows.length, 0);
    model.CP.fields[0].normalized = model.NAV.fields[0].normalized = 'Idle';
    stream.sync(model);
    stream.lanes(true, both);
    assert.strictEqual(stream.sample, null);
    const fresh = new LiveGuidance(() => {});
    fresh.enabled = true;
    fresh.lanes(true, both);
    fresh.receive(turn(10));
    model.AA.fields[0].normalized = 'Active';
    fresh.sync(model);
    assert.strictEqual(fresh.sample.laneRows.length, 2, 'projected initial getter before the route getter');
    fresh.changeProvider('CAR_PLAY');
    assert.strictEqual(fresh.sample.laneRows.length, 0);
    fresh.lanes(true, both);
    assert.strictEqual(fresh.sample.laneRows.length, 0);
    fresh.changeProvider('ANDROID_AUTO');
    fresh.lanes(true, both);
    assert.strictEqual(fresh.sample.laneRows.length, 2);
    fresh.offline();
    assert.strictEqual(fresh.sample, null);
    assert.strictEqual(fresh.rows.length, 0);
    live.clear();
    console.log('PASS Live native and projected lane rows, lane-only updates, two-row composition and cancellation');
}

{
    const { decodeDart, LiveGuidance } = require(dir + 'tbt_guidance');
    const { names } = require(dir + 'camera');
    const circle = (angle, side, n) => ({ [names.cell]: { roundabout: {
        exitAngle: angle, driveDirection: side, exitNumber: n,
        [names.formatted]: { distance: '70', unit: 4 }
    } } });
    const stream = new LiveGuidance(() => {});
    stream.enabled = true;
    stream.route(true);
    stream.receive(circle(91, 2, 3));
    assert.strictEqual(stream.sample.current, 'CIRCLE_RIGHT_90');
    const live = new TbtPreview(stream.sample);
    assert(live.compose(settings));
    const first = Buffer.from(live.compose(settings).rgba);
    stream.receive(circle(91, 'RIGHT', 4));
    live.updateLive(stream.sample);
    assert(!live.compose(settings).rgba.equals(first));
    for (const side of [1,2]) {
        for (let angle = 0; angle < 360; angle += 15) {
            const data = decodeDart(circle(angle, side, 11));
            assert(live.images[data.current]);
            live.updateLive(data);
            assert(live.compose(settings));
            assert(live.circles.size <= 4);
        }
    }
    assert.strictEqual(decodeDart(circle(65535, 1, 255)).current, 'FOLLOW');
    assert.strictEqual(decodeDart(circle(90, 0, 3)).current, 'FOLLOW');
    assert.strictEqual(decodeDart(circle(90, 1, 255)).exitNo, null);
    live.clear();
    assert.strictEqual(live.circles.size, 0);
    console.log('PASS native roundabout sides, angles, exit-number dirty key, invalid values and bounded circle cache');
}

// The personal Draft pack is optional. Missing artwork must resolve to the
// same stock TARO symbol as a clean source-only installation.
{
    const { decodeDart, firstTurn } = require(dir + 'tbt_guidance');
    const { names } = require(dir + 'camera');
    const signal = (direction, d) => ({ [names.cell]: { intersection: {
        direction, [names.formatted]: { distance:String(d), unit:4 }
    } } });
    const sample = firstTurn({ [names.view]: [{ [names.events]: [signal(2, 80), signal(5, 140)] }] });
    const scene = new TbtPreview(sample);
    const now = r => planLayers(scene.doc, r, settings).find(v => v.id === 'turnNow');
    const a = now(sample);
    assert(a && sample.current === 'LEFT');
    const list = planLayers(scene.doc, sample, settings);
    const then = list.find(v => v.id === 'turnNext');
    assert(then && sample.next === 'RIGHT');
    const defaultLeft = scene.images.LEFT;
    const personal = scene.draft;
    scene.draft = null;
    const generic = scene.draw(a);
    assert(generic && defaultLeft);
    scene.draft = { 'A:LEFT': [68, 'wrong size'] };
    assert.deepStrictEqual(scene.draw(a), generic);
    scene.draft = personal;
    assert(scene.draw(now(decodeDart(signal(255, 150)))), 'Unrecognised turn retains follow dot');
    if (personal) {
        for (const part of [a, then]) {
            const symbol = (part.id === 'turnNow' ? 'A:' : 'B:') + part.payload.artwork;
            const encoded = personal[symbol];
            const tile = scene.draw(part);
            assert(tile && encoded, symbol);
            assert.strictEqual(tile.iw, encoded[0]);
            assert(tile.rgba.equals(Buffer.from(encoded[1], 'base64')), symbol + ' pixel by pixel');
            assert.strictEqual(scene.draw(part).rgba, tile.rgba);
        }
        assert(!scene.draw(a).rgba.equals(generic.rgba), 'Live must not draw the procedural left arrow');
        for (const side of ['LEFT', 'RIGHT']) for (const key of Object.keys(scene.images)) {
            if (!key.startsWith('CIRCLE_' + side + '_')) continue;
            const turn = scene.draw({ id:'turnNow', rect:a.rect, payload:{direction:key, artwork:key, exitNo:3} });
            assert(turn && turn.rgba.length > 0);
            assert(scene.glyphs.size <= 6);
        }
        console.log('PASS personal Draft 02 turnNow LEFT and turnNext RIGHT exact packaged pixels, invalid/missing tiles use Kit fallback');
    }
    scene.clear();
    assert.strictEqual(scene.glyphs.size, 0);
}

{
    const output = require(dir + 'tbt_output');
    const preview = new TbtPreview();
    const options = Object.assign({}, values);
    const prefs = { get: key => options[key] };
    const layers = new Map();
    let panel, patch, serial = 0;
    const strip = { layers, show(client, id, place, src, token) {
        layers.set(id, Object.assign({ ref: 1, visible: true, token }, place));
        panel = Buffer.from(src.rgba);
        return true;
    } };
    const client = { pixels(ref, rects, data) {
        patch = data.length;
        let offset = 0;
        for (const r of rects) {
            for (let y = 0; y < r.h; y++) {
                data.copy(panel, ((r.y + y) * 330 + r.x) * 4, offset, offset + r.w * 4);
                offset += r.w * 4;
            }
        }
        assert.strictEqual(offset, data.length);
        return true;
    } };
    function submit(changes) {
        Object.assign(options, changes);
        const pixels = preview.compose(prefs);
        patch = 0;
        assert(output.upload(strip, client, output.frameAt(preview.doc.canvas.box, pixels,
            { x: 0, y: 0, width: 800, height: 480 }, ++serial)));
        assert(panel.equals(new TbtPreview().compose(prefs).rgba));
    }
    submit({ hudTbtPreset: '80' });
    assert(!patch);
    submit({ hudTbtPreset: '79' });
    assert(patch && patch < panel.length);
    console.log('PASS 80m -> 79m partial upload', patch, 'of', panel.length, 'bytes');
    submit({ hudTbtPreset: '100' });
    submit({ hudTbtPreset: '99' });
    submit({ hudTbtNowX: 5, hudTbtLane2Visible: false });
    submit({ hudTbtNowX: -8, hudTbtLane2Visible: true });
    layers.clear();
    submit({ hudTbtPreset: '98' });
    assert(!patch);
    console.log('PASS partial frames match full redraw, move, hide, restore, reconnect');
}

{
    const layout = new TbtPreview();
    const opts = Object.assign({}, values, { hudTbtPreset: '80', hudBoxHangul: true });
    const sizes = { get: key => opts[key] };
    function inkHeight(id) {
        layout.compose(sizes);
        const tile = layout.cache.items.get(id).tile;
        let lines = 0;
        for (let y = 0; y < tile.ih; y++) {
            if (tile.rgba.slice(y * tile.iw * 4, (y + 1) * tile.iw * 4).some(Boolean)) lines++;
        }
        return lines;
    }
    for (const [id, key] of [['distanceNow', 'Now'], ['distanceNext', 'NextDist'], ['street', 'Street']]) {
        let previous = 0;
        for (const size of [12, 16, 20]) {
            opts['hudTbt' + key + 'Size'] = size;
            const height = inkHeight(id);
            assert(height > previous, id + ' size ' + size);
            previous = height;
        }
    }
    console.log('PASS adjustable current and next distances and long Korean location');
}

{
    const preview = new TbtPreview();
    const prefs = Object.assign({}, values, { hudTbtNext: true, hudTbtNextMode: 'both',
        hudTbtNextDistVisible: true, hudTbtNextDistX: 0, hudTbtNextDistY: 0,
        hudTbtLane1Visible: false, hudTbtLane2Visible: false, hudTbtStreetVisible: false });
    for (const opacity of [100, 80, 0]) {
        prefs.hudTbtNextDistOpacity = opacity;
        const frame = preview.compose({ get: key => prefs[key] });
        let peak = 0;
        for (let y = 0; y < 34; y++) {
            for (let x = 0; x < 67; x++) {
                const i = (y * frame.iw + x) * 4;
                if (!frame.rgba[i + 3]) continue;
                assert.strictEqual(frame.rgba.readUIntBE(i, 3), 0xffffff);
                peak = Math.max(peak, frame.rgba[i + 3]);
            }
        }
        assert.strictEqual(peak, Math.round(255 * opacity / 100));
    }
    console.log('PASS Next Distance white digits and units at 100%, 80%, 0%');
}
