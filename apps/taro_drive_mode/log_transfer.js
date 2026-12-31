'use strict';

// Only an explicitly selected Wi-Fi interface. Never bind a wildcard, a
// diagnostic link-local interface, cellular data or a public address.
function addresses(interfaces) {
    const all = interfaces || require('os').networkInterfaces();
    const found = [];
    for (const name of Object.keys(all)) {
        if (!/^(?:wlan|wl|wifi|ap|swlan|softap|uap|en)\w*$/i.test(name)) continue;
        for (const entry of all[name]) {
            const ip = entry.address;
            if (entry.internal || !(entry.family === 'IPv4' || entry.family === 4)) continue;
            if (!/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip)) continue;
            if (!found.includes(ip)) found.push(ip);
        }
    }
    return found;
}

// The QR points to a page, never an attachment. Scanner prefetch, HEAD
// probes and browser reloads must not consume the one-shot download.
function landing(files, action) {
    const bytes = files.reduce((n, f) => n + f.size, 0);
    return '<!doctype html><html lang="en"><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>TARO | App logs</title><style>body{background:#0a1019;color:#e5eef7;' +
        'font:17px system-ui;margin:12vh auto;padding:0 22px;max-width:30em}' +
        'button{background:#60d6ff;color:#071825;border:0;border-radius:9px;' +
        'padding:16px;font:inherit;font-weight:bold;width:100%}p{line-height:1.5}</style>' +
        '<main><h1>TARO Drive Mode</h1><p>App logs · ' + files.length + ' files · ' +
        (bytes / 1000000).toFixed(2) + ' MB before compression</p>' +
        '<form method="post" action="' + action + '"><button type="submit">Download logs (.gz)</button></form>' +
        '<p>One download. Keep Share QR open in the vehicle until the file is saved.</p></main></html>';
}

function open(files, address, done, interfaces, signals) {
    if (!addresses(interfaces).includes(address)) throw new Error('NO WIFI');
    const fs = require('fs'), http = require('http'), crypto = require('crypto');
    const { check, LIMIT, COUNT } = require('./app_log');
    if (!Array.isArray(files) || !files.length || files.length > COUNT) throw Error('NO FILES');
    const token = '/' + crypto.randomBytes(20).toString('hex') + '/';
    const download = token + 'taro_debug.jsonl.gz';
    const page = landing(files, download);
    const peers = new Set();
    let closed = false, used = false, stream = null, gzip = null, timeout;
    const share = { close, expires: Date.now() + 120000, ip: address, port: null, stage: 'STARTING', reached: false };
    function close(status, finished) {
        if (closed) return;
        closed = true;
        clearTimeout(timeout);
        share.code = null;
        if (server.listening) server.close();
        if (stream) stream.destroy();
        if (gzip) gzip.destroy();
        for (const socket of peers) {
            if (socket === finished) socket.end();
            else socket.destroy();
        }
        if (status === 'EXPIRED') {
            if (!share.reached) status = 'NO TCP CONNECTION';
            else if (used) status = 'TRANSFER TIMED OUT';
            else if (share.stage === 'LISTENING') status = 'NO VALID LINK';
            else status = 'NO DOWNLOAD';
        }
        done(status);
    }
    const server = http.createServer((req, res) => {
        res.setHeader('Connection', 'close');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        const host = address + ':' + share.port;
        const pageRequest = req.url === token && (req.method === 'GET' || req.method === 'HEAD');
        const downloadRequest = req.url === download && req.method === 'POST';
        if (closed || used || Date.now() >= share.expires || req.headers.host !== host ||
            (!pageRequest && !downloadRequest)) {
            res.writeHead(404);
            return res.end();
        }
        if (pageRequest) {
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
            res.setHeader('X-Frame-Options', 'DENY');
            res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
            if (share.stage !== 'PAGE SERVED') share.stage = 'PAGE REQUEST';
            res.once('finish', () => {
                if (!used && req.method === 'GET') share.stage = 'PAGE SERVED';
            });
            return res.end(req.method === 'HEAD' ? undefined : page);
        }
        if ((req.headers.origin && req.headers.origin !== 'http://' + host) ||
            (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] === 'cross-site')) {
            res.writeHead(403);
            return res.end();
        }
        used = true;
        share.code = null;
        share.stage = 'SENDING';
        res.once('close', () => { if (!res.finished) close('INTERRUPTED'); });
        res.once('finish', () => close('SENT', req.socket));
        // One gzip member over consecutive JSONL files. Backpressure flows
        // all the way from the phone through zlib to the active file.
        try {
            gzip = require('zlib').createGzip({ level: 1, chunkSize: 16384, windowBits: 13, memLevel: 5 });
        } catch (_) { return close('GZIP UNAVAILABLE'); }
        res.setHeader('Content-Type', 'application/gzip');
        res.setHeader('Content-Disposition', 'attachment; filename="taro_debug.jsonl.gz"');
        gzip.on('error', () => close('COMPRESSION FAILED'));
        res.on('error', () => close('SEND FAILED'));
        gzip.pipe(res);
        let cursor = 0;
        function next() {
            if (closed) return;
            if (cursor === files.length) return gzip.end();
            const item = files[cursor++];
            fs.open(item.file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, (err, fd) => {
                if (err) return close('OPEN FAILED');
                fs.fstat(fd, (error, stat) => {
                    try {
                        if (error || closed || check(stat) !== item.size || item.size > LIMIT)
                            throw Error('FILE CHANGED');
                        if (!item.size) return fs.close(fd, next);
                        stream = fs.createReadStream(item.file, { fd, end: item.size - 1, highWaterMark: 16384 });
                        stream.on('error', () => close('READ FAILED'));
                        stream.once('close', next);
                        stream.pipe(gzip, { end: false });
                    } catch (_) {
                        fs.close(fd, () => {});
                        close('FILE UNAVAILABLE');
                    }
                });
            });
        }
        next();
    });
    server.maxConnections = 3;
    server.on('connection', socket => {
        if (closed) return socket.destroy();
        share.reached = true;
        peers.add(socket);
        socket.setTimeout(10000, () => socket.destroy());
        socket.once('close', () => peers.delete(socket));
    });
    server.on('error', e => close(e.code || 'LISTEN FAILED'));
    server.listen(0, address, () => {
        if (closed) return server.close();
        share.port = server.address().port;
        share.stage = 'LISTENING';
        share.portStatus = 'MGU port list: checking';
        require('./log_port_status').check(signals, share.port).then(result => {
            if (!closed) share.portStatus = result;
        });
        try {
            const url = 'http://' + address + ':' + share.port + token;
            share.code = require('./kit/qr').encode(Buffer.from(url), { version: 6, ecl: 'M' });
        } catch (_) { close('QR FAILED'); }
    });
    timeout = setTimeout(() => close('EXPIRED'), 120000);
    return share;
}

module.exports = { addresses, open };
