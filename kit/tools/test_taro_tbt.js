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

assert.deepStrictEqual([0, 100, 101, 300, 301, null].map(interval), [200, 200, 300, 300, 400, 400]);
const pending = [];
const clock = new TbtClock({
    now: () => 1, later: (fn, delay) => pending.push({ fn, delay }), cancel: id => { pending[id - 1].cancelled = true; }
});
clock.commit();
for (let i = 0; i < 100; i++) clock.request(350, assert.fail);
assert.strictEqual(pending.length, 1);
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
const draws = [];
const draw = scene.draw.bind(scene);
scene.draw = part => { draws.push(part.id); return draw(part); };
const render = changes => {
    draws.length = 0;
    Object.assign(values, changes);
    return scene.compose(settings);
};
const first = render({});
assert.strictEqual(first.rgba.length, 224400);
assert.strictEqual(draws.length, 7);
assert.strictEqual(render({}), first);
assert.deepStrictEqual(draws, []);
const seen = new Set();
for (const name of ['over', 'under', 'tunnel', 'json']) {
    const out = render({ hudTbtSampleIcon: name });
    assert.deepStrictEqual(draws, ['turnNow']);
    if (name === 'json') assert.deepStrictEqual(out.rgba, first.rgba);
    else {
        const icon = scene.images[name];
        assert.deepStrictEqual([icon.iw, icon.ih], [126, 126]);
        assert(!out.rgba.equals(first.rgba));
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
}
for (const weight of ['300', '400', '500']) {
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
