'use strict';

// Client of redline-lead's report-only sharing mode. No local HTTP listener.
const fs = require('fs');
const path = require('path');
const net = require('net');
const { addresses } = require('./log_transfer');
const SOCKET = '/run/redline-lead/lead.sock';
const MAX = 8 * 1024 * 1024;

function parts(files) {
    const groups = [];
    let bytes = 0;
    for (const file of files) {
        if (!file.size) continue;
        if (!groups.length || bytes + file.size > MAX) {
            groups.push([]);
            bytes = 0;
        }
        groups[groups.length - 1].push(file);
        bytes += file.size;
    }
    return groups;
}

function open(dir, files, done, connect = name => net.createConnection(name), interfaces) {
    const report = path.join(dir, 'report.txt');
    const link = { redline: true, stage: 'Preparing report', expires: Date.now() + 120000, ip: '' };
    let socket, input, output, identity, closed = false, requested = false, buffer = '';
    const expiry = setTimeout(() => close('EXPIRED'), 120000);
    let startup = setTimeout(() => close('REDLINE TIMEOUT'), 15000);
    link.close = close;

    function close(status) {
        if (closed) return;
        closed = true;
        clearTimeout(expiry);
        clearTimeout(startup);
        link.code = null;
        if (socket && !socket.destroyed) {
            if (requested) socket.end(JSON.stringify({ t: 'cmd', share: false }) + '\n');
            else socket.destroy();
        }
        if (input) input.destroy();
        if (output && !output.finished) output.destroy();
        if (identity) {
            try {
                const st = fs.lstatSync(report);
                if (st.ino === identity.ino && st.dev === identity.dev) fs.unlinkSync(report);
                else status = 'REPORT CHANGED';
            } catch (e) { if (e.code !== 'ENOENT') status = 'REPORT CLEANUP FAILED'; }
        }
        done(status);
    }

    function status(s) {
        if (!requested) {
            if (s.listening || s.rule) return close('REDLINE BUSY');
            if (s.listening !== false || typeof s.report !== 'boolean') return close('UPDATE REDLINE LEAD');
            requested = true;
            link.stage = 'Waiting for Redline';
            socket.write(JSON.stringify({ t: 'cmd', share: true, dir, logs: false, report: true }) + '\n');
            return;
        }
        if (s.error) return close('REDLINE SHARE FAILED');
        if (!s.listening) {
            if (link.code) {
                requested = false;
                close('REDLINE ENDED');
            }
            return;
        }
        if (!s.report || s.logs !== false || s.setup || s.screen || s.cams || (s.gif && s.gif.on)) {
            requested = false;
            return close('REDLINE BUSY');
        }
        if (s.rule && s.rule !== 'on') return close('REDLINE NETWORK ERROR');
        if (s.rule !== 'on') return;
        const key = JSON.stringify(s.urls);
        if (link.code && key === link.network) return;
        link.network = key;
        const ips = addresses(interfaces);
        const urls = [];
        for (const entry of s.urls || []) {
            const match = /^http:\/\/([0-9.]+):(\d{1,5})\/$/.exec(entry.url);
            if (match && ips.includes(match[1]) && +match[2] > 0 && +match[2] <= 65535)
                urls.push({ ip: match[1], port: +match[2], url: entry.url + 'report' });
        }
        if (!urls.length) return close('NO REDLINE WIFI IP');
        clearTimeout(startup);
        link.stage = 'Redline report ZIP';
        link.urls = urls;
        if (!urls.some(u => u.url === link.url)) select(0);
    }

    function select(index) {
        const item = link.urls[index];
        link.ip = item.ip;
        link.port = item.port;
        link.url = item.url;
        link.code = require('./kit/qr').encode(Buffer.from(item.url), { version: 6, ecl: 'M' });
    }
    link.next = () => select((link.urls.findIndex(u => u.url === link.url) + 1) % link.urls.length);

    function start() {
        if (closed) return;
        link.stage = 'Connecting to Redline';
        try { socket = connect(SOCKET); } catch (e) { return close('REDLINE UNAVAILABLE'); }
        socket.on('error', e => close('REDLINE ' + (e.code || 'ERROR')));
        socket.on('close', () => close('REDLINE DISCONNECTED'));
        socket.setEncoding('utf8');
        socket.on('data', chunk => {
            if (closed) return;
            buffer += chunk;
            if (buffer.length > 524288) return close('REDLINE MESSAGE SIZE');
            let end;
            while (!closed && (end = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, end);
                buffer = buffer.slice(end + 1);
                try {
                    const packet = JSON.parse(line);
                    if (packet.t === 'lead' && packet.share) status(packet.share);
                } catch (e) { return close('REDLINE PROTOCOL ERROR'); }
            }
        });
    }

    // Reserve the helper's fixed filename exclusively. Never replace an existing report.
    function prepare() {
        if (closed) return;
        try {
            if (!files.length || files.reduce((n, r) => n + r.size, 0) > MAX ||
                fs.readdirSync(dir).some(n => n.indexOf('road-alerts.log') === 0)) return close('REPORT CONFLICT');
            const fd = fs.openSync(report, 'wx', 0o600);
            identity = fs.fstatSync(fd);
            output = fs.createWriteStream(report, { fd });
            output.on('error', () => close('REPORT WRITE FAILED'));
            output.on('close', start);
            let i = 0;
            function copy() {
                if (closed) return;
                if (i === files.length) return output.end();
                const file = files[i++];
                try {
                    if (!/^taro_debug_\d{12}\.jsonl$/.test(file.name) || path.join(dir, file.name) !== file.file)
                        return close('INVALID APP LOG');
                    const source = fs.openSync(file.file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
                    input = fs.createReadStream(file.file, { fd: source, highWaterMark: 16384, end: file.size - 1 });
                    input.on('error', () => close('REPORT READ FAILED'));
                    if (require('./app_log').check(fs.fstatSync(source)) !== file.size) return close('LOG CHANGED');
                    input.on('end', copy);
                    input.pipe(output, { end: false });
                } catch (e) { close('REPORT READ FAILED'); }
            }
            copy();
        } catch (e) { close(e.code === 'EEXIST' ? 'REPORT EXISTS' : 'REPORT WRITE FAILED'); }
    }
    setImmediate(prepare);
    return link;
}

module.exports = { open, parts };
