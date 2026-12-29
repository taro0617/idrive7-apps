'use strict';

const { folders, levels } = require('./usb_debug');

function draw(ctx, log, refresh, backToMain, showCheck) {
    const cv = ctx.canvas(1600, 520).clear('#0a1019');
    const blue = '#60d6ff', white = '#f3f5fc';
    function label(s, x, y, color) {
        cv.text(s, x, y, 29, color || white, { literal: true });
    }
    function button(key, title, x, width, action, active, y = 427) {
        cv.roundRect(x, y, width, 76, 12, active ? '#17394c' : '#162332');
        cv.text(title, x + width / 2, y + 39, 30, active ? blue : white, { align: 'center', literal: true });
        cv.target(x, y, width, 76, () => {
            log.event('panel.click', { key, x, y, w: width, h: 76 });
            action();
            log.event('panel.action', { key, result: 'handled' });
            if (action !== backToMain) refresh();
        }, key, 10);
    }
    const path = (log.root || '[USB]') + '/' + log.folder + '/';
    label('TARO   /   USB DEBUG', 56, 49, blue);
    label(log.enabled ? 'ON   /   ' + log.level : 'OFF', 1110, 49, blue);
    const writable = log.access === 'Writable';
    const checking = log.access === 'Checking';
    const tint = writable ? '#60e4a3' : checking ? '#a2b9cb' : '#ffbd64';
    label('USB   /   ' + log.access, 650, 49, tint);
    if (log.files) {
        const files = log.files;
        label('Log files    /    ' + path, 56, 110, white);
        label('Bytes', 1050, 110, blue);
        label('Page  ' + (files.page + 1) + ' / ' + files.pages, 1330, 110, blue);
        if (files.state) label(files.state, 56, 240, white);
        files.rows.forEach((file, i) => {
            const y = 169 + i * 55;
            const current = log.ready && file.name === log.filename && files.mount === log.mount && files.folder === log.folder;
            label(file.name, 56, y, current ? blue : white);
            label(String(current ? log.size : file.size).replace(/\B(?=(\d{3})+(?!\d))/g, ','), 1050, y);
            if (current) label('REC', 1330, y, blue);
            cv.line(50, y + 25, 1550, y + 25, 1, '#223344');
        });
        button('FilesBack', 'Back', 50, 200, backToMain);
        button('FilesDebug', 'DEBUG', 270, 250, () => { log.files = null; });
        button('FilesRefresh', 'Refresh', 540, 330, () => log.browse(0));
        if (files.page) button('FilesPrev', '< Prev', 890, 310, () => log.browse(files.page - 1));
        if (files.page + 1 < files.pages) button('FilesNext', 'Next >', 1220, 330, () => log.browse(files.page + 1));
        return ctx.ui.image('CHECK_GFX', cv);
    }
    button('DebugFiles', 'Files', 1320, 230, () => log.browse(0), false, 10);
    const items = [
        ['USB path / stage / code', log.probe ? [log.probe.root, log.probe.stage, log.probe.code].join('  /  ') : log.root || '-'],
        ['Logging', log.state + (!log.enabled && log.lost ? '    /    queue cleared' : '')],
        ['Directory', path], ['Current file', log.ready ? log.filename : '-'],
        ['Size', log.size + ' B   /   8 MiB'],
        ['Written / Queued / Lost', log.written + '  /  ' + log.queue.length + '  /  ' + log.lost]
    ];
    items.forEach((row, i) => {
        const y = 109 + i * 53;
        label(row[0], 56, y, '#a2b9cb');
        label(row[1], 500, y);
        cv.line(50, y + 26, 1550, y + 26, 1, '#223344');
    });
    function cycle(key, values, current) {
        ctx.settings.set(key, values[(values.indexOf(current) + 1) % values.length], 'user');
    }
    button('DebugBack', 'Back', 50, 200, backToMain);
    button('DebugCheck', 'CHECK', 270, 180, showCheck);
    button('DebugPower', 'Debug ' + (log.enabled ? 'ON' : 'OFF'), 470, 260, () => log.toggle(), log.enabled);
    button('DebugLevel', 'Level   /   ' + log.level, 750, 305, () => cycle('debugLevel', levels, log.level));
    button('DebugPath', 'Folder   /   ' + log.folder, 1075, 475, () => cycle('debugFolder', folders, log.folder));
    return ctx.ui.image('CHECK_GFX', cv);
}
module.exports = { draw };
