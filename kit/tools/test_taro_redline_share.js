'use strict';

const assert = require('assert'), fs = require('fs'), path = require('path');
const EventEmitter = require('events');
const js = path.resolve(__dirname, '../../dist/taro_drive_mode/source/javascript');
const helper = require(path.join(js, 'log_redline'));
const { AppLog } = require(path.join(js, 'app_log'));
const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'taro-report-'));
const dir = path.join(tmp, 'data');
fs.mkdirSync(dir);
const report = path.join(dir, 'report.txt');
const local = new AppLog(dir, 'taro_drive_mode');
const wifi = { wlan_bridge: [{ family: 'IPv4', address: '192.168.0.10' }] };
const idle = { listening: false, report: false, rule: null };
const ready = { listening: true, logs: false, report: true, rule: 'on',
    urls: [{ url: 'http://192.168.0.10:18889/' }] };
const wait = () => new Promise(resolve => setTimeout(resolve, 5));

async function scenario(run) {
    const socket = new EventEmitter();
    const writes = [];
    socket.write = data => writes.push(JSON.parse(data));
    socket.setEncoding = socket.destroy = () => {};
    socket.end = socket.write;
    let result;
    const link = helper.open(dir, local.files, s => { result = s; }, () => socket, wifi);
    function send(share) {
        const line = JSON.stringify({ t: 'lead', share }) + '\n';
        socket.emit('data', line.slice(0, 5));
        socket.emit('data', line.slice(5));
    }
    try {
        for (let i = 0; i < 100 && !socket.listenerCount('data') && !result; i++) await wait();
        run(link, send, writes, () => result);
    } finally { link.close('STOPPED'); }
}

async function test() {
    const data = ['{"seq":1}\n', '{"seq":2}\n'];
    data.forEach((line, i) => fs.writeFileSync(path.join(dir, 'taro_debug_00000000000' + i + '.jsonl'), line, { mode: 0o600 }));
    await local.scan();
    const log = { event() {}, appMode: true, appLog: local };
    function screen() {
        const targets = {}, noop = () => {};
        const cv = { clear: noop, text: noop, fillRect: noop, roundRect: noop,
            target(x, y, w, h, click, id) { targets[id] = click; } };
        require(path.join(js, 'debug_ui')).draw(cv, {}, log, noop, noop, noop, noop);
        return targets;
    }
    log.enabled = true;
    assert(!screen().AppRedline);
    log.enabled = false;
    screen().AppRedline();
    screen().ReportCancel();
    assert(!fs.existsSync(report));
    screen().AppRedline();
    const real = local.shareRedline;
    local.shareRedline = part => assert.strictEqual(part, 0);
    screen().ReportStart();
    local.shareRedline = real;
    local.hide();
    assert.deepStrictEqual(helper.parts(Array.from({ length: 10 }, () => ({ size: 1000000 }))).map(a => a.length), [8, 2]);
    await scenario((link, send, writes) => {
        assert.strictEqual(fs.readFileSync(report, 'utf8'), data.join(''));
        send(idle);
        assert.deepStrictEqual(writes, [{ t: 'cmd', share: true, dir, logs: false, report: true }]);
        send(Object.assign({}, ready, { rule: null }));
        assert(!link.code);
        send(ready);
        assert.strictEqual(link.url, 'http://192.168.0.10:18889/report');
        assert(link.code.size && typeof link.code.get === 'function');
        const qr = link.code;
        send(ready);
        assert.strictEqual(qr, link.code);
        if (process.argv[2]) {
            const dataFromLogs = data.join('');
            const setup = require(path.resolve(process.argv[2]));
            const share = { dir, report: true, readPlain: fs.readFileSync, read: () => null };
            const res = { writeHead(code) { assert.strictEqual(code, 200); }, end(data) {
                assert(Buffer.isBuffer(data) && data.includes(Buffer.from('report.txt')));
                const offset = 30 + data.readUInt16LE(26) + data.readUInt16LE(28);
                const entry = data.slice(offset, offset + data.readUInt32LE(18));
                const raw = data.readUInt16LE(8) === 8 ? require('zlib').inflateRawSync(entry) : entry;
                assert.strictEqual(raw.toString(), dataFromLogs);
            } };
            setup.serve(share, { method: 'GET' }, res, 'report/file');
        }
        local.transfer = link;
        screen().AppStopQr();
        local.transfer = null;
        assert.deepStrictEqual(writes[1], { t: 'cmd', share: false });
        assert(!fs.existsSync(report));
    });
    await scenario((link, send, writes, status) => {
        send(ready);
        assert.strictEqual(status(), 'REDLINE BUSY');
        assert.strictEqual(writes.length, 0);
    });
    await scenario((link, send, writes, status) => {
        send(idle);
        send(Object.assign({}, ready, { urls: [{ url: 'http://203.0.113.2:8888/' }] }));
        assert.strictEqual(status(), 'NO REDLINE WIFI IP');
        assert(!link.code);
    });
    fs.writeFileSync(report, 'keep');
    await scenario((link, send, writes, status) => {
        assert.strictEqual(status(), 'REPORT EXISTS');
        assert.strictEqual(fs.readFileSync(report, 'utf8'), 'keep');
    });
    console.log('PASS Redline report, QR, rotation groups, cleanup, busy, invalid IP, existing file');
}
test().catch(e => { console.error(e); process.exitCode = 1; }).then(() => {
    fs.readdirSync(dir).forEach(n => fs.unlinkSync(path.join(dir, n)));
    fs.rmdirSync(dir);
    fs.rmdirSync(tmp);
});
