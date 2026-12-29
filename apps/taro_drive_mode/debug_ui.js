'use strict';

const { folders, levels } = require('./usb_debug');

function draw(ctx, log, refresh, back) {
    const cv = ctx.canvas(1600, 520).clear('#0a1019');
    const blue = '#60d6ff', white = '#f3f5fc';
    function label(s, x, y, color) {
        cv.text(s, x, y, 29, color || white, { literal: true });
    }
    function button(key, title, x, width, action, active) {
        const y = 427;
        cv.roundRect(x, y, width, 76, 12, active ? '#17394c' : '#162332');
        cv.text(title, x + width / 2, y + 39, 30, active ? blue : white, { align: 'center', literal: true });
        cv.target(x, y, width, 76, () => {
            log.event('panel.click', { key, x, y, w: width, h: 76 });
            action();
            log.event('panel.action', { key, result: 'handled' });
            refresh();
        }, key, 10);
    }
    const path = (log.root || '[USB]') + '/' + log.folder + '/';
    label('TARO   /   USB DEBUG', 56, 49, blue);
    label(log.enabled ? 'ON   /   ' + log.level : 'OFF', 1110, 49, blue);
    const items = [
        ['USB', log.root ? log.root + (log.ready ? '    /    writable' : '') : 'No verified mount'],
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
    button('DebugBack', 'Back', 50, 200, back);
    button('DebugPower', 'Debug ' + (log.enabled ? 'ON' : 'OFF'), 270, 330, () => log.toggle(), log.enabled);
    button('DebugLevel', 'Level   /   ' + log.level, 620, 370, () => cycle('debugLevel', levels, log.level));
    button('DebugPath', 'Folder   /   ' + log.folder, 1010, 540, () => cycle('debugFolder', folders, log.folder));
    return ctx.ui.image('CHECK_GFX', cv);
}
module.exports = { draw };
