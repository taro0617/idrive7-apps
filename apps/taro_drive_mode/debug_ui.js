'use strict';

const { folders, levels, USB_LOGGING } = require('./usb_debug');
const { LIMIT, COUNT } = require('./app_log');

function draw(cv, settings, log, refresh, backToMain, showCheck, present, header, files) {
    cv.clear('#0a1019');
    const blue = '#60d6ff', white = '#f3f5fc';
    function label(s, x, y, color) {
        cv.text(s, x, y, 29, color || white, { literal: true });
    }
    function button(key, title, x, width, action, active, y = 427) {
        cv.roundRect(x, y, width, 76, 12, active ? '#17394c' : '#162332');
        cv.text(title, x + width / 2, y + 39, 30, active ? blue : white, { align: 'center', literal: true });
        cv.target(x, y, width, 76, () => {
            log.event('panel.click', { key, x, y, w: width, h: 76 });
            const result = action();
            log.event('panel.action', { key, result: 'handled' });
            if (action !== backToMain) refresh();
            return result;
        }, key, 10);
    }
    if (log.appMode) {
        const local = log.appLog;
        const link = local.transfer;
        const busy = local.pending || local.stream || link;
        if (link) {
            label('TARO   /   APP LOG', 56, 49, blue);
            if (link.code) {
                const q = link.code, step = Math.floor(391 / (q.size + 8));
                cv.fillRect(56, 75, (q.size + 8) * step, (q.size + 8) * step, '#ffffff');
                for (let y = 0; y < q.size; y++) {
                    for (let x = 0; x < q.size;) {
                        if (!q.get(x, y)) { x++; continue; }
                        let end = x + 1;
                        while (end < q.size && q.get(end, y)) end++;
                        cv.fillRect(56 + (x + 4) * step, 75 + (y + 4) * step, (end - x) * step, step, '#000000');
                        x = end;
                    }
                }
            }
            label(link.code ? (link.redline ? 'Scan QR, then tap the ZIP download button' : 'Scan QR, then tap Download logs on your phone') : link.stage, 555, 121, blue);
            label(link.redline ? 'Private Wi-Fi only   /   HTTP   /   Shared until stopped' : 'Private Wi-Fi only   /   HTTP   /   One download', 555, 182);
            label(link.ip + (link.port ? ':' + link.port : '') + '    /    ' +
                Math.max(0, Math.ceil((link.expires - Date.now()) / 1000)) + ' s', 555, 240);
            label(link.stage + (link.redline ? '' : link.reached ? '   /   TCP reached' : '   /   Waiting for phone'), 555, 298, blue);
            if (link.redline) {
                label('Stop sharing after saving the ZIP.', 555, 354);
                if (link.urls && link.urls.length > 1) button('RedlineIp', 'Next IP', 990, 275, link.next);
            } else label(link.portStatus || 'Port check unavailable', 555, 354);
            button('AppStopQr', 'Stop sharing', 550, 410, () => local.hide());
            return present(cv);
        }
        header();
        label(local.status, 56, 150, blue);
        if (!busy && local.files.length) button('AppFiles', 'Files', 1310, 224, files, false, 133);
        label(local.files.length + ' / ' + COUNT + ' files   (1 MB each)', 56, 198);
        label((local.size / LIMIT).toFixed(2) + ' / ' + COUNT + ' MB', 600, 198);
        const w = Math.floor(1470 * Math.min(1, local.size / (LIMIT * COUNT)));
        cv.fillRect(56, 222, 1470, 8, '#27384c');
        if (w) cv.fillRect(56, 222, w, 8, blue);
        label('Written / Lost', 56, 262);
        label(log.written + ' / ' + log.lost, 600, 262);
        if (local.reportPart != null && !busy && !log.enabled && local.size) {
            const groups = require('./log_redline').parts(local.files);
            label('Redline ZIP: anyone on the network can download for up to 120 s.', 56, 306);
            label('Use trusted Wi-Fi only. HTTP, no password. Part ' + (local.reportPart + 1) + ' / ' + groups.length, 56, 369, blue);
            button('ReportCancel', 'Cancel', 50, 250, () => { local.reportPart = null; });
            if (groups.length > 1) button('ReportNext', 'Next part', 325, 270, () => {
                local.reportPart = (local.reportPart + 1) % groups.length;
            });
            button('ReportStart', 'Start sharing', 615, 315, () => local.shareRedline(local.reportPart));
            return present(cv);
        }
        if (local.ips) {
            label('Choose the vehicle Wi-Fi address on your phone network', 56, 310);
            label(local.ips[local.pick], 595, 372, blue);
            button('IpCancel', 'Cancel', 50, 250, () => { local.ips = null; });
            button('IpNext', 'Next IP', 325, 270, () => { local.pick = (local.pick + 1) % local.ips.length; });
            button('IpShare', 'Show QR', 615, 315, () => {
                const ip = local.ips[local.pick];
                local.ips = null;
                local.share(ip);
            });
            return present(cv);
        }
        if (local.confirm) {
            label('Delete all TARO app logs? This cannot be undone.', 56, 330);
            button('AppKeep', 'Cancel', 50, 260, () => { local.confirm = false; });
            button('AppErase', 'Delete logs', 330, 300, () => { local.confirm = false; local.erase(); });
            return present(cv);
        }
        label(log.enabled ? 'Auto-rotate: oldest log replaced at 10 files. Stop to share or delete.' :
            'Share on trusted Wi-Fi only. HTTP is unencrypted.', 56, 316);
        button('AppBack', 'Back', 50, 200, backToMain);
        button('AppCheck', 'Summary', 270, 180, showCheck);
        if (local.dir && !local.pending && (!local.stream || log.enabled)) {
            button('AppPower', log.enabled ? 'Debug ON' : 'Debug OFF', 470, 260, () => log.toggle(), log.enabled);
        }
        if (log.enabled) label('Level / ' + log.level, 760, 466, blue);
        if (!busy) {
            if (USB_LOGGING) button('AppUsb', 'USB', 1320, 230, () => log.selectApp(false), false, 10);
            button('AppLevel', 'Level / ' + log.level, 750, 280, () =>
                settings.set('debugLevel', levels[(levels.indexOf(log.level) + 1) % levels.length], 'user'));
            if (local.size && !log.enabled) {
                button('AppRedline', 'Redline QR', 1050, 262, () => { local.reportPart = 0; }, false, 277);
                button('AppShare', 'Share QR', 1050, 262, () => {
                    try {
                        const ips = require('./log_transfer').addresses();
                        if (!ips.length) { local.status = 'NO WIFI IP'; return; }
                        if (ips.length === 1) local.share(ips[0]);
                        else { local.ips = ips; local.pick = 0; }
                    } catch (e) { local.status = e.code || 'NETWORK ERROR'; }
                });
                button('AppDelete', 'Delete', 1330, 220, () => { local.confirm = true; });
            }
        }
        return present(cv);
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
        return present(cv);
    }
    if (!log.enabled && log.appLog) button('DebugApp', 'App Logs', 1000, 291, () => log.selectApp(true), false, 10);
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
        settings.set(key, values[(values.indexOf(current) + 1) % values.length], 'user');
    }
    button('DebugBack', 'Back', 50, 200, backToMain);
    button('DebugCheck', 'CHECK', 270, 180, showCheck);
    button('DebugPower', 'Debug ' + (log.enabled ? 'ON' : 'OFF'), 470, 260, () => log.toggle(), log.enabled);
    button('DebugLevel', 'Level   /   ' + log.level, 750, 305, () => cycle('debugLevel', levels, log.level));
    button('DebugPath', 'Folder   /   ' + log.folder, 1075, 475, () => cycle('debugFolder', folders, log.folder));
    return present(cv);
}
module.exports = { draw };
