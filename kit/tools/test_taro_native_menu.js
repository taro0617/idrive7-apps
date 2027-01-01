'use strict';

// Run after ./build.sh. Read the packaged descriptions and real packed assets.
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const EventEmitter = require('events');
const source = path.resolve(__dirname, '../../dist/taro_drive_mode/source');
const js = path.join(source, 'javascript');
const spec = require(path.join(js, 'kit/app-spec.json'));
const states = require(path.join(source, 'rhmiData/uiDescriptions/ID7/uiDescription.json')).containers;
const pages = spec.screens.filter(s => s.name === 'ROOT');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function test() {
    const components = new Map(), values = new Map(), enabled = {}, checked = {};
    const app = new EventEmitter();
    const settings = {
        get: key => values.get(key),
        set(key, value) {
            assert(spec.settings.some(s => s.key === key), key);
            values.set(key, value);
            app.emit('change');
        },
        onChange: fn => app.on('change', fn)
    };
    const comp = id => {
        if (!components.has(id)) components.set(id, new EventEmitter());
        return components.get(id);
    };
    const titles = {};
    let opened, requests = 0;
    const ui = {
        comp, isVisible: () => false,
        onVisible: fn => app.on('visible', fn),
        onClick: (id, fn) => comp(id).on('action', fn),
        open(name) { opened = name; app.emit('visible', name, true); },
        enabled(id, v) { enabled[id] = v; },
        checked(id, v) { checked[id] = v; },
        text(id, label) { titles[id] = label; },
    };
    const drive = { exhaust: { requested: false }, toggleExhaust() { requests++; this.exhaust.requested = !this.exhaust.requested; } };
    spec.settings.forEach(s => values.set(s.key, s.default));
    require(path.join(js, 'native_menu'))({ spec, ui, settings, app, log: { warn: assert.fail } }, drive);
    assert.strictEqual(spec.screens[0].name, 'ROOT');
    assert.strictEqual(pages.length, 1);
    const icon = path.join(source, 'rhmiData/variantGroups/Common/images', spec.id + '_icon.png');
    const logo = path.resolve(__dirname, '../../apps/taro_drive_mode/assets/m_drive_plus_logo.png');
    assert(fs.readFileSync(icon).equals(fs.readFileSync(logo)), 'launcher logo');
    let countRows = 0;
    for (const page of pages) {
        const state = Object.values(states).find(s => s.name === page.name);
        assert(!state.properties || !state.properties.Preview);
        assert(!Object.values(state.components).some(c => /preview|dropdownmenu/i.test(c.type)));
        settings.set('hudTbtEnabled', true);
        ui.open(page.name);
        await tick();
        for (const [kind, id, label, item] of page.items) {
            if (!item) continue;
            const c = Object.values(state.components).find(component => component.name === id);
            assert(c && !item.png);
            countRows++;
            if (item.values) {
                assert.strictEqual(c.type, 'button');
                const initial = settings.get(item.key);
                const start = item.values.indexOf(initial);
                assert(start >= 0);
                for (let n = 1; n <= item.values.length; n++) {
                    comp(id).emit('action', {});
                    const expected = item.values[(start + n) % item.values.length];
                    assert.strictEqual(settings.get(item.key), expected);
                    assert(titles[id].includes(String(expected)), id);
                }
            }
        }
        app.emit('visible', page.name, false);
    }
    assert.strictEqual(countRows, 33);
    assert.strictEqual(requests, 0);
    ui.open('ROOT');
    comp('MD_HUD').emit('action');
    assert.strictEqual(checked.MD_HUD, settings.get('hud'));
    assert.strictEqual(opened, 'ROOT');
    settings.set('hudTbtEnabled', false);
    await tick();
    assert.strictEqual(enabled.H_NEXT, false);
    assert.strictEqual(enabled.H_DISTANCE, false);
    comp('H_GUIDANCE').emit('action');
    await tick();
    assert.strictEqual(enabled.H_NEXT, true);
    settings.set('hudTbtNext', false);
    await tick();
    assert.strictEqual(enabled.H_DISTANCE, false);
    comp('H_NEXT').emit('action');
    await tick();
    assert.strictEqual(enabled.H_DISTANCE, true);
    comp('MD_DEVELOPER').emit('action');
    assert.strictEqual(opened, 'MAIN');
    app.emit('visible', 'MAIN', false);
    settings.set('exhaustEnabled', false);
    comp('FLAP_OPEN').emit('action');
    assert.strictEqual(requests, 0);
    settings.set('exhaustEnabled', true);
    drive.exhaust.message = 'OEM FAILED';
    drive.exhaust.changeUI();
    await tick();
    assert.strictEqual(checked.FLAP_AUTO, false);
    drive.exhaust.confirmed = 'OEM';
    drive.exhaust.changeUI();
    await tick();
    assert.strictEqual(checked.FLAP_AUTO, true);
    comp('FLAP_OPEN').emit('action');
    assert.deepStrictEqual([checked.FLAP_OPEN, checked.FLAP_AUTO], [true, false]);
    comp('FLAP_OPEN').emit('action');
    assert.strictEqual(requests, 1);
    comp('FLAP_AUTO').emit('action');
    assert.deepStrictEqual([checked.FLAP_OPEN, checked.FLAP_AUTO], [false, true]);
    comp('FLAP_AUTO').emit('action');
    assert.strictEqual(requests, 2);
    app.emit('shutdown');
    comp('FLAP_OPEN').emit('action');
    assert.strictEqual(requests, 2);
    console.log('PASS ID7 menu, 1 flat list, 33 rows / no preview or dropdown, settings, navigation, disabled controls, shutdown');
}
test().catch(e => { console.error(e); process.exitCode = 1; });
