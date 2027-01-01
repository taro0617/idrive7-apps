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
const pages = spec.screens.filter(s => s.kind === 'list');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function test() {
    const components = new Map(), values = new Map(), enabled = {}, checked = {};
    const app = new EventEmitter();
    const settings = {
        get: key => { reads++; return values.get(key); },
        set(key, value) {
            assert(spec.settings.some(s => s.key === key), key);
            values.set(key, value);
            app.emit('change', key);
        },
        onChange: fn => app.on('change', fn)
    };
    const comp = id => {
        if (!components.has(id)) components.set(id, new EventEmitter());
        return components.get(id);
    };
    const auto = pages.find(page => page.name === 'FLAP').items.find(item => item[1] === 'FLAP_AUTO');
    assert.strictEqual(auto[2], 'AUTO');
    const titles = {};
    let opened, requests = 0, reads = 0;
    const images = [];
    const ui = {
        async image(name, png, cell) {
            assert.strictEqual(name, 'ROOT_PREVIEW');
            assert.strictEqual(cell, 'Illustration');
            images.push(png);
        },
        comp, isVisible: () => false,
        onVisible: fn => app.on('visible', fn),
        onClick: (id, fn) => comp(id).on('action', fn),
        open(name) { opened = name; app.emit('visible', name, true); },
        enabled(id, v) { enabled[id] = v; },
        checked(id, v) { checked[id] = v; },
        text(id, label) { assert.notStrictEqual(id, 'FLAP_AUTO', 'AUTO must use its static RHMI label'); titles[id] = label; },
    };
    const drive = { exhaust: { requested: false }, toggleExhaust() { requests++; this.exhaust.requested = !this.exhaust.requested; } };
    spec.settings.forEach(s => values.set(s.key, s.default));
    require(path.join(js, 'native_menu'))({ spec, ui, settings, app, log: { warn: assert.fail } }, drive);
    assert.strictEqual(spec.screens[0].name, 'ROOT');
    assert.deepStrictEqual(pages.map(page => page.name), ['ROOT', 'SHIFT', 'FLAP', 'HUD_GUIDANCE', 'CAMERA', 'CLUSTER_SETTINGS', 'HUD_SETTINGS']);
    const entries = pages[0].items;
    assert.deepStrictEqual(entries.filter(i => i[0] === 'header').map(i => i[2]), ['M Drive Configuration', 'Function', 'Settings']);
    assert.deepStrictEqual(entries.filter(i => i[0] === 'button').map(i => i[3].open),
        pages.slice(1).map(page => page.name).concat('MAIN'));
    const root = Object.values(states).find(s => s.name === 'ROOT');
    const shift = Object.values(states).find(s => s.name === 'SHIFT');
    assert.strictEqual(states[shift.properties.ParentState.value].name, 'ROOT');
    assert(!Object.values(root.components).some(c => c.name.startsWith('SL_')));
    assert.strictEqual(pages[1].items.length, 9);
    const icon = path.join(source, 'rhmiData/variantGroups/Common/images', spec.id + '_icon.png');
    const logo = path.resolve(__dirname, '../../apps/taro_drive_mode/assets/m_drive_plus_logo.png');
    assert(fs.readFileSync(icon).equals(fs.readFileSync(logo)), 'launcher logo');
    const expected = {
        MD_CLUSTER: 'cluster', MD_HUD: 'hud', MD_SHIFT: 'mdrive', MD_FLAP: 'mdrive',
        MD_GUIDANCE: 'mdrive', MD_CAMERA: 'mdrive', MD_CLUSTER_SETTINGS: 'cluster', MD_HUD_SETTINGS: 'hud'
    };
    const preview = Object.keys(root.components).find(k => root.components[k].name === 'ROOT_PREVIEW');
    assert.strictEqual(root.components[preview].type, 'preview');
    let countRows = 0;
    for (const page of pages) {
        const state = Object.values(states).find(s => s.name === page.name);
        assert(!state.properties || !state.properties.Preview);
        assert(!Object.values(state.components).some(c => /dropdownmenu/i.test(c.type) || (page !== pages[0] && c.type === 'preview')));
        settings.set('hudTbtEnabled', true);
        ui.open(page.name);
        await tick();
        for (const [kind, id, label, item] of page.items) {
            if (!item) continue;
            const c = Object.values(state.components).find(component => component.name === id);
            assert(c);
            const ref = c.properties && c.properties.Preview;
            if (expected[id]) {
                assert.strictEqual(ref.value, Number(preview));
                const file = 'rhmi_right/rhmi_' + expected[id] + '.png';
                assert.strictEqual(item.preview, file);
                const bytes = fs.readFileSync(path.resolve(__dirname, '../../apps/taro_drive_mode/assets', file));
                const before = images.length;
                comp(id).emit('focus', { value: true });
                await tick();
                assert(images[images.length - 1].equals(bytes), id);
                comp(id).emit('focus', { value: true });
                assert.strictEqual(images.length, before + (before && images[before - 1].equals(bytes) ? 0 : 1));
            } else {
                assert(!ref && !item.preview, id);
            }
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
    assert.strictEqual(images.length, 5);
    assert.strictEqual(countRows, 39);
    assert.strictEqual(requests, 0);
    ui.open('ROOT');
    comp('MD_SHIFT').emit('action', { subType: 'scroll' });
    assert.strictEqual(opened, 'ROOT');
    for (let i = 0; i < 2; i++) {
        comp('MD_SHIFT').emit('action', {});
        assert.strictEqual(opened, 'SHIFT');
        const before = settings.get('clusterShiftEnabled');
        comp('SL_CLUSTER').emit('action');
        assert.strictEqual(settings.get('clusterShiftEnabled'), !before);
        app.emit('visible', 'SHIFT', false);
        comp('SL_CLUSTER').emit('action');
        assert.strictEqual(settings.get('clusterShiftEnabled'), !before);
    }
    ui.open('ROOT');
    comp('MD_HUD').emit('action');
    assert.strictEqual(checked.MD_HUD, settings.get('hud'));
    assert.strictEqual(opened, 'ROOT');
    comp('MD_GUIDANCE').emit('action');
    assert.strictEqual(opened, 'HUD_GUIDANCE');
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
    app.emit('visible', 'HUD_GUIDANCE', false);
    comp('MD_DEVELOPER').emit('action');
    assert.strictEqual(opened, 'MAIN');
    app.emit('visible', 'MAIN', false);
    await tick();
    reads = 0;
    drive.exhaust.message = 'OEM FAILED';
    settings.set('exhaustFlap', drive.exhaust.requested);
    await tick();
    assert.strictEqual(reads, 0, 'hidden exhaust update must not refresh ROOT');
    comp('FLAP_OPEN').emit('action');
    assert.strictEqual(requests, 0);
    comp('MD_FLAP').emit('action');
    assert.strictEqual(opened, 'FLAP');
    assert.strictEqual(requests, 0);
    settings.set('exhaustEnabled', false);
    comp('FLAP_OPEN').emit('action');
    assert.strictEqual(requests, 0);
    settings.set('exhaustEnabled', true);
    drive.exhaust.message = 'OEM FAILED';
    settings.set('exhaustFlap', drive.exhaust.requested);
    await tick();
    assert.strictEqual(checked.FLAP_AUTO, true);
    assert.strictEqual(requests, 0);
    reads = 0;
    drive.exhaust.confirmed = 'OEM';
    drive.exhaust.message = 'OEM';
    settings.set('exhaustFlap', drive.exhaust.requested);
    await tick();
    assert.strictEqual(checked.FLAP_AUTO, true);
    assert.strictEqual(reads, 0, 'open page must not read settings after an ECU result');
    app.emit('visible', 'FLAP', false);
    comp('MD_FLAP').emit('action');
    comp('FLAP_OPEN').emit('action');
    assert.deepStrictEqual([checked.FLAP_OPEN, checked.FLAP_AUTO], [true, false]);
    comp('FLAP_OPEN').emit('action');
    assert.strictEqual(requests, 1);
    comp('FLAP_AUTO').emit('action');
    assert.deepStrictEqual([checked.FLAP_OPEN, checked.FLAP_AUTO], [false, true]);
    drive.exhaust.message = 'RETURNING';
    drive.exhaust.confirmed = 'UNKNOWN';
    drive.exhaust.owner = true;
    settings.set('exhaustFlap', drive.exhaust.requested);
    await tick();
    app.emit('visible', 'FLAP', false);
    comp('MD_FLAP').emit('action');
    drive.exhaust.message = 'NO CONFIRMATION';
    settings.set('exhaustFlap', drive.exhaust.requested);
    await tick();
    assert.deepStrictEqual([checked.FLAP_OPEN, checked.FLAP_AUTO], [false, true]);
    comp('FLAP_AUTO').emit('action');
    assert.strictEqual(requests, 2);
    app.emit('visible', 'FLAP', false);
    drive.exhaust.message = 'OEM';
    drive.exhaust.confirmed = 'OEM';
    drive.exhaust.owner = false;
    settings.set('exhaustFlap', drive.exhaust.requested);
    await tick();
    comp('MD_FLAP').emit('action');
    assert.strictEqual(titles.FLAP_AUTO, undefined, 'no dynamic AUTO label');
    assert.strictEqual(requests, 2, 'reentry must not repeat the request');
    app.emit('shutdown');
    comp('FLAP_OPEN').emit('action');
    assert.strictEqual(requests, 2);
    console.log('PASS ID7 menu, ROOT + six submenus, 39 rows / shared right preview, no dropdown, settings, navigation, disabled controls, shutdown');
}
test().catch(e => { console.error(e); process.exitCode = 1; });
