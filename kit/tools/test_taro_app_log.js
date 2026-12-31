'use strict';

// Sandbox-only file and loopback HTTP. No vehicle, physical stick or external network.
const fs = require('fs'), os = require('os'), path = require('path');
const assert = require('assert');
const js = path.resolve(__dirname, '../../dist/taro_drive_mode/source/javascript');
const { AppLog, LIMIT } = require(path.join(js, 'app_log'));
const { UsbDebug } = require(path.join(js, 'usb_debug'));
const transport = require(path.join(js, 'log_transfer'));
const portStatus = require(path.join(js, 'log_port_status'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taro-logs-'));
const dir = path.join(tmp, 'data');
const sleep = n => new Promise(r => setTimeout(r, n));
async function until(test) {
    for (let n = 0; n < 150; n++) {
        if (test()) return;
        await sleep(15);
    }
    throw Error('wait timed out');
}

async function test() {
    fs.mkdirSync(dir, { mode: 0o700 });
    const keep = path.join(dir, 'settings.json');
    fs.writeFileSync(keep, '{}');
    const log = new UsbDebug();
    log.appLog = new AppLog(dir);
    const local = log.appLog;
    assert(!new AppLog(tmp).dir);
    assert(!log.appMode && !log.enabled);
    log.visible = true;
    await log.selectApp(true);
    await until(() => !local.pending);
    assert(local.files.length === 0 && !fs.readdirSync(dir).some(n => n.endsWith(".jsonl")), 'browsing should not create a log');
    await log.toggle();
    assert(log.ready);
    log.event('exhaust.feedback', { family: 'DME8', percent: 10 });
    log.page(false);
    assert(log.ready, 'record after leaving Debug');
    log.event('state.changed', { value: 3 });
    log.page(true);
    log.toggle();
    await until(() => !local.stream && !local.pending);
    const recorded = fs.readFileSync(local.files[0].file);
    assert.strictEqual(local.size, recorded.length);
    assert(recorded.toString().includes('exhaust.feedback'));
    // Small valid older segments prove order across a process restart.
    const second = path.join(dir, 'taro_debug_000000000002.jsonl');
    fs.writeFileSync(second, '{"line":2}\n', {mode:0o600});
    const fresh = new AppLog(dir);
    await fresh.inspect();
        const combined = Buffer.concat([recorded, fs.readFileSync(second)]);
    assert.strictEqual(fresh.size, combined.length);
    assert.strictEqual(fresh.files.length, 2);
    assert.deepStrictEqual(transport.addresses({ wlan1: [{family: 'IPv4', address:'192.168.1.1'}],
        diag0: [{family:'IPv4',address:'10.8.9.10'}], wlan0: [{family:'IPv4',address:'169.254.1.1'}] }), ['192.168.1.1']);
    assert.throws(() => transport.open(fresh.files, '0.0.0.0', assert.fail, {}));
    // Local simulated getter only. A record for another port, direction
    // or transport is not a matching entry. No changes to network policy.
    const sample = (p, proto, direction) => ({ openPortStructure: {
        openPort: p, transportProtocol: proto, aclDirection: direction
    } });
    assert(portStatus.listed([sample(12345, 'TCP', 'INBOUND')], 12345).includes('port listed'));
    assert(portStatus.listed([sample(12345, 1, 0)], 12345).includes('port listed'));
    assert(portStatus.listed([sample(12345, 0, 0), sample(12345, 1, 1), sample(12346, 1, 0)], 12345).includes('no matching'));
    assert(portStatus.listed([{}], 12345).includes('unknown'));
    assert(portStatus.listed(null, 12345).includes('unknown'));
    let reads = 0, releases = 0;
    const fake = {
        loadConfig: () => ({ fields: { openPortList: { getter: { id: 16 } } } }),
        proxy: async () => ({
            getValue: async name => {
                assert.strictEqual(name, 'openPortList');
                reads++;
                return [];
            },
            shutdown() { releases++; }
        })
    };
    assert((await portStatus.check(null, 12345)).includes('unavailable'));
    assert((await portStatus.check({loadConfig: () => null, proxy: assert.fail}, 12345)).includes('unsupported'));
    assert((await portStatus.check(fake, 12345)).includes('no matching'));
    assert.deepStrictEqual([reads, releases], [1, 1]);
    console.log('PASS optional port-list status, unrelated entries ignored, one read, proxy cleanup');
    if (!process.env.TARO_NO_HTTP_TEST) {
        const http = require('http'), crypto = require('crypto');
        const original = crypto.randomBytes;
        const originalListen = require('net').Server.prototype.listen;
        const mock = { wlan0: [{family:'IPv4',address:'192.168.11.5'}] };
        const host = '192.168.11.5';
        let port;
        const serverProto = require('net').Server.prototype;
        try {
            serverProto.listen = function (n, ip, cb) {
                assert.strictEqual(ip, host);
                return originalListen.call(this, n, '127.0.0.1', () => {
                    port = this.address().port;
                    cb();
                });
            };
            crypto.randomBytes = n => Buffer.alloc(n, 1);
            const states = [];
            const transfer = transport.open(fresh.files, host, value => states.push(value), mock);
            await until(() => transfer.code || states.length);
            assert(transfer.code, states[0]);
            const get = (url, method = 'GET', overrides = {}) => new Promise((resolve, reject) => {
                http.request({ host: '127.0.0.1', port, method, path: url,
                    headers: Object.assign({Host:host+':'+port}, overrides), agent:false }, r => {
                    const parts = [];
                    r.on('data', d => parts.push(d));
                    r.on('end', () => resolve([r.statusCode, Buffer.concat(parts)]));
                }).on('error', reject).end();
            });
            assert.strictEqual((await get('/settings.json'))[0], 404);
            const url = '/' + '01'.repeat(20) + '/taro_debug.jsonl.gz';
            const start = url.slice(0, url.lastIndexOf('/') + 1);
            assert.strictEqual(transfer.port, port);
            assert.strictEqual(transfer.stage, 'LISTENING');
            assert.strictEqual((await get(start, 'HEAD'))[0], 200);
            const landing = await get(start);
            assert.strictEqual(landing[0], 200);
            assert(landing[1].toString().includes('action="' + url + '"'));
            assert(transfer.code && transfer.reached);
            assert.strictEqual(transfer.stage, 'PAGE SERVED');
            assert.strictEqual((await get(start))[0], 200);
            assert.strictEqual((await get(url))[0], 404);
            assert.strictEqual((await get(url, 'POST', {Origin:'https://unrelated.invalid'}))[0], 403);
            assert.strictEqual((await get(url, 'POST', {Host:'wrong.invalid'}))[0], 404);
            assert.strictEqual((await get('/wrong/', 'POST'))[0], 404);
            assert(transfer.code, 'previews and rejected forms must not consume the link');
            const reply = await get(url, 'POST', {Origin:'http://' + host + ':' + port});
            assert.strictEqual(reply[0], 200);
            assert(combined.equals(require('zlib').gunzipSync(reply[1])));
            assert.deepStrictEqual(states, ['SENT']);
            await assert.rejects(get(url, 'POST'));
            const stop = transport.open(fresh.files, host, value => states.push(value), mock);
            await until(() => stop.code);
            local.transfer = stop;
            log.page(false);
            local.transfer = null;
            assert.strictEqual(states.pop(), 'STOPPED');
            await assert.rejects(get(url));
            console.log('PASS QR page, HEAD/prefetch, origin, explicit POST, QR encode, gzip in order, loopback HTTP 404, one download, replay refusal and screen dismissal');
        } finally {
            serverProto.listen = originalListen;
            crypto.randomBytes = original;
        }
    }
    log.page(true);
    await until(() => !local.pending);
    // Sparse files simulate 10 full segments without allocating a 10MB buffer.
    for (let i = 1; i <= 10; i++) {
        const name = path.join(dir, 'taro_debug_' + String(i).padStart(12, '0') + '.jsonl');
        if (!fs.existsSync(name)) fs.writeFileSync(name, '', {mode:0o600});
        fs.truncateSync(name, LIMIT);
    }
    const old = local.files[0].file;
    await log.toggle();
    await until(() => local.files.length === 10 && local.files[9].size > 0 && local.size < LIMIT * 10);
    assert.strictEqual(local.status, 'RECORDING');
    assert(!fs.existsSync(old) && fs.existsSync(second));
    assert(log.enabled && local.size <= LIMIT * 10);
    log.event('after.rotation', { n: 12 });
    log.toggle();
    await until(() => !local.stream);
    assert.strictEqual(local.files.length, 10);
    assert(local.files.every(entry => fs.statSync(entry.file).size <= LIMIT));
    const lines = fs.readFileSync(local.files[9].file, 'utf8').trim().split('\n').map(JSON.parse);
    assert(lines.some(row => row.topic === 'after.rotation'));
    await local.erase();
    assert(!fs.existsSync(second) && fs.readFileSync(keep, 'utf8') === '{}');
    const trap = path.join(dir, 'taro_debug_000000000001.jsonl');
    fs.symlinkSync(keep, trap);
    await log.toggle();
    assert(!log.enabled);
    await local.erase();
    assert(fs.lstatSync(trap).isSymbolicLink());
    fs.unlinkSync(trap);
    log.stop();
    console.log('PASS app-only recording, restart, 10 x 1 MB rotation, deletion, symlink refusal, intact settings');
}
test().then(() => fs.rmSync(tmp, { recursive: true, force: true }), err => {
    console.error(err);
    process.exitCode = 1;
});
