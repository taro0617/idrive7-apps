'use strict';

const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const pack = require('./kit/pack');
// Kit's JSON reader cannot return raw binary entries. Use the same pack
// header and per-file deflate index, with one read and no open file handles.
function openPack(name) {
    const file = fs.readFileSync(path.join(__dirname, name + '.pack'));
    if (file.toString('latin1', 0, 8) !== pack.MAGIC) throw new Error('Invalid pack: ' + name);
    const base = 12 + file.readUInt32LE(8);
    const index = JSON.parse(zlib.inflateRawSync(file.slice(12, base)).toString('utf8'));
    return (key) => {
        const entry = index.files[key];
        if (!entry) throw new Error('Missing ' + key);
        const offset = base + entry[0];
        return zlib.inflateRawSync(file.slice(offset, offset + entry[1]));
    };
}

module.exports = function preview(ctx) {
    const ui = ctx.ui;
    if (ui.id8 || !ui.comp || !ui.image) return;
    const items = ctx.spec.screens[0].items.filter(item => item[3] && item[3].preview);
    let read, current, focused, visible = false, stopped = false;

    async function render(file) {
        if (stopped || !visible || file === current) return;
        current = file;
        try {
            if (!read) read = openPack('assets');
            const sent = await ui.image('MAIN_PREVIEW', read(file), 'Illustration');
            if (sent === false && current === file) current = null;
        } catch (err) {
            if (current === file) current = null;
            ctx.log.warn('Passenger preview: ' + err.message);
        }
    }
    items.forEach(item => {
        const row = ui.comp(item[1]);
        if (row && row.on) row.on('focus', event => {
            if (stopped || !event || event.value !== true) return;
            focused = item[3].preview;
            render(focused);
        });
    });
    function show(name, on) {
        if (name !== 'MAIN' || stopped || visible === on) return;
        visible = on;
        current = null;
        if (on && items.length) render(focused || items[0][3].preview);
    }
    ui.onVisible(show);
    if (ui.isVisible('MAIN')) show('MAIN', true);
    if (ctx.app) ctx.app.on('shutdown', () => {
        stopped = true;
        read = null;
    });
};
