'use strict';

// In-memory USB transport only. Never open a local substitute log file.
const assert = require('assert');
const path = require('path');
const js = path.resolve(__dirname, '../../dist/taro_drive_mode/source/javascript');
const { UsbDebug, folders, usb } = require(path.join(js, 'usb_debug'));
const { received, queryResult } = require(path.join(js, 'debug_events'));
const { names, event } = require(path.join(js, 'camera'));
const { member } = require(path.join(js, 'mode'));

async function kernel() {
    // Exercise the real mount parser and fd-relative creation code, including
    // the race where a mount disappears between discovery and directory open.
    const fs = require('fs');
    const fake = { constants: Object.assign({}, fs.constants, { O_NOFOLLOW: 1024, O_DIRECTORY: 2048 }) };
    let id = '321', device = '/sys/devices/usb1/1-5/host2/block/sda/sda1';
    let table = '321 10 8:1 / /media/usb0 rw - vfat /dev/sda1 rw';
    const made = [];
    let localTable = '';
    let mounts = '', visibleDev = 2049, fdDev = 2049, idAvailable = true;
    fake.readFile = (name, enc, done) => {
        if (name === '/proc/self/mounts') return done(null, localTable);
        if (name === '/proc/mounts') return done(null, mounts);
        if (name === '/proc/self/mountinfo') return done(null, table);
        done(null, idAvailable ? 'mnt_id:\t' + id : 'pos:\t0');
    };
    fake.lstat = (name, next) => next(null, { dev: visibleDev, isDirectory: () => true });
    fake.stat = (name, next) => next(null, { dev: 1 });
    fake.fstat = (file, next) => next(null, { dev: fdDev });
    fake.realpath = (name, done) => done(null, device);
    fake.mkdir = (name, mode, done) => { made.push(name); done(); };
    fake.fdatasync = (n, done) => done();
    fake.close = (n, done) => done();
    fake.access = (name, mode, done) => done();
    let fd = 10;
    fake.open = (name, flags, ...args) => {
        assert(flags & fake.constants.O_NOFOLLOW);
        if (flags & fake.constants.O_CREAT) {
            assert(flags & fake.constants.O_EXCL);
            made.push(name);
        }
        args.pop()(null, fd++);
    };
    const source = fs.readFileSync(path.join(js, 'usb_storage.js'), 'utf8');
    const context = { module: { exports: {} }, process: { platform: 'linux' }, require(name) {
        assert.strictEqual(name, 'fs');
        return fake;
    } };
    require('vm').runInNewContext(source, context);
    const backend = context.module.exports.usb;
    const mount = await backend.detect();
    assert(mount.writable && mount.id === '321');
    id = '1';
    const filename = 'taro_debug_20261229_010203.jsonl';
    await assert.rejects(backend.create(mount, folders[0], filename), /MOUNT_CHANGED/);
    assert.deepStrictEqual(made, []);
    id = '321';
    await backend.create(mount, folders[0], filename);
    assert.deepStrictEqual(made, ['/proc/self/fd/11/TARO', '/proc/self/fd/12/debug', '/proc/self/fd/13/' + filename]);
    const open = fake.open;
    fake.open = (file, flags, ...args) => {
        if (file.endsWith('/TARO')) return args.pop()(Object.assign(new Error(), { code: 'ELOOP' }));
        return open(file, flags, ...args);
    };
    await assert.rejects(backend.create(mount, folders[0], filename), (e) => e.code === 'ELOOP');
    assert.strictEqual(made.filter((path) => path.endsWith('jsonl')).length, 1);
    fake.open = open;
    const attempts = made.length;
    await backend.verifyAccess(mount, folders[0]);
    fake.access = (name, mode, done) => done(Object.assign(new Error(), { code: 'EACCES' }));
    await assert.rejects(backend.verifyAccess(mount, folders[0]), (err) => err.code === 'EACCES');
    fake.access = (name, mode, done) => done();
    fake.open = (name, flags, ...args) => {
        if (name.endsWith('/TARO')) return args.pop()(Object.assign(new Error(), { code: 'ENOENT' }));
        return open(name, flags, ...args);
    };
    await backend.verifyAccess(mount, folders[0]);
    assert.strictEqual(made.length, attempts);
    fake.open = open;
    const before = made.length;
    fake.readdir = (name, next) => next(null, ['other.txt', 'notes.jsonl', '../' + filename].concat(
        Array.from({ length: 7 }, (_, n) => filename.replace('010203', '01020' + n))));
    const directoryStat = fake.lstat;
    fake.lstat = (name, next) => next(null, { isFile: () => !name.endsWith('010200.jsonl'), size: 2345 });
    const first = await backend.list(mount, folders[0], 0);
    assert(first.pages === 2 && first.rows.length === 5 && first.rows[0].name.endsWith('010206.jsonl'));
    assert(first.rows.every((row) => row.size === 2345));
    const second = await backend.list(mount, folders[0], 1);
    assert.strictEqual(second.rows.length, 1);
    assert.strictEqual(made.length, before);
    await assert.rejects(backend.list(mount, '../../', 0), /PATH/);
    fake.lstat = directoryStat;
    fake.readdir = (dir, done) => done(null, []);
    table = table.replace('rw -', 'ro -');
    assert(!(await backend.detect()).writable);
    device = '/sys/devices/platform/soc/mmc0';
    assert.strictEqual(await backend.detect(), null);
    table = '';
    await assert.rejects(backend.detect(), /MOUNT_TABLE/);
    mounts = '/dev/root / ext4 rw 0 0';
    assert.strictEqual(await backend.detect(), null);
    // A readable but incomplete global table must not mask the process view.
    device = "/sys/devices/usb1/1-1/host0/block/sdb/sdb1";
    table = '321 10 8:1 / /media/usb1 rw - texfat /dev/sdb1 rw';
    const infoOnly = await backend.detect();
    assert(infoOnly && infoOnly.root === '/media/usb1' && infoOnly.id === '321');
    table = '';
    localTable = '/dev/sda1 /media/usb1 texfat rw 0 0';
    assert.strictEqual((await backend.detect()).root, '/media/usb1');
    localTable = '';
    mounts = '';
    table = '321 10 8:1 / /mnt/usb0 rw - vfat /dev/sda1 rw';
    device = '/sys/devices/platform/controller/usb2/2-1/host2/block/sda/sda1';
    const other = await backend.detect();
    assert(other && other.root === '/mnt/usb0' && other.writable);
    await backend.verifyAccess(other, folders[0]);
    device = '/sys/devices/platform/soc/host2/block/sda/sda1';
    assert.strictEqual(await backend.detect(), null);
    device = '/sys/devices/platform/controller/usb2/2-1/host2/block/sda/sda1';
    // LocalSend-style visible media with a filtered process mount namespace.
    const readDir = fake.readdir;
    fake.readdir = (root, cb) => {
        assert.strictEqual(root, '/media');
        cb(null, ['usb1', 'usb-backup', '../invalid']);
    };
    mounts = '/dev/root / ext4 rw 0 0';
    table = '42 1 8:1 / /private/data rw - ext4 /dev/sda1 rw';
    assert.strictEqual(await backend.detect(), null);
    table = '42 1 0:1 / / ro - rootfs rootfs ro';
    const hidden = await backend.detect();
    assert(hidden && hidden.root === '/media/usb1' && hidden.device === 2049);
    await backend.verifyAccess(hidden, folders[0]);
    fdDev = 1;
    await assert.rejects(backend.create(hidden, folders[0], filename), /MOUNT_CHANGED/);
    fdDev = 2049;
    device = '/sys/devices/platform/ufs/block/sda/sda1';
    assert.strictEqual(await backend.detect(), null);
    device = '/sys/devices/platform/controller/usb2/2-1/host2/block/sda/sda1';
    fake.readdir = (root, cb) => cb(null, ['TARO']);
    assert.strictEqual((await backend.detect()).root, '/media/TARO');
    const originalRealpath = fake.realpath;
    fake.realpath = (root, cb) => cb(Object.assign(new Error(), { code: 'EACCES' }));
    let why;
    assert.strictEqual(await backend.detect(v => { why = v; }), null);
    assert.strictEqual(why.code, 'EACCES');
    assert.strictEqual(why.root, '/media/[label]');
    fake.realpath = originalRealpath;
    fake.readdir = (root, cb) => cb(null, ['usb0']);
    const priorRead = fake.readFile;
    fake.readFile = (root, enc, cb) => cb(Object.assign(new Error(), { code: 'EACCES' }));
    assert.strictEqual((await backend.detect()).root, '/media/usb0');
    fake.readFile = priorRead;
    fake.readdir = readDir;
    console.log('PASS filtered mount tables, media labels, USB ancestry, inaccessible sysfs and pinned device');
    mounts = '';
    table = '321 10 8:1 / /mnt/usb0 rw - vfat /dev/sda1 rw';
    const portTable = table;
    table = '200 1 8:1 / /data rw - ext4 /dev/sda1 rw';
    let detail;
    assert.strictEqual(await backend.detect(v => { detail = v; }), null);
    assert.strictEqual(detail.stage, 'scan');
    assert(detail.code.includes('disk 1 / media 0'));
    table = String.raw`321 10 8:1 / /media/My\040Disk rw - exfat /dev/sda1 rw`;
    const volume = await backend.detect();
    assert.strictEqual(volume.root, '/media/My Disk');
    await backend.verifyAccess(volume, folders[0]);
    device = '/sys/devices/platform/soc/host2/block/sda/sda1';
    assert.strictEqual(await backend.detect(), null);
    device = '/sys/devices/platform/controller/usb2/2-1/host2/block/sda/sda1';
    table = portTable;
    visibleDev = 1;
    await assert.rejects(backend.detect(), /MOUNT_CHANGED/);
    visibleDev = 2049;
    table = table.replace('8:1 / ', '8:1 /subdir ');
    assert.strictEqual(await backend.detect(), null);
    table = '';
    console.log('PASS partial proc tables, process mounts, USB transport verification, internal disk and bind denial');
    // Real Live Data path contract: no sysfs, no mountinfo, no fdinfo.
    mounts = '/dev/sdb1 /media/usb0 texfat rw,nosuid 0 0';
    fake.realpath = (name, done) => done(Object.assign(new Error(), { code: 'EACCES' }));
    table = '321 10 8:1 / /media/TARO rw - texfat /dev/sda1 rw';
    const standard = mounts;
    mounts = '';
    assert.strictEqual(await backend.detect(v => { detail = v; }), null);
    assert.strictEqual(detail.code, 'EACCES');
    table = '';
    mounts = standard;
    const fallback = await backend.detect();
    assert(fallback && fallback.writable && fallback.root === '/media/usb0');
    await backend.verifyAccess(fallback, folders[0]);
    const prior = made.length;
    fdDev = 1;
    await assert.rejects(backend.create(fallback, folders[0], filename), /MOUNT_CHANGED/);
    assert.strictEqual(made.length, prior);
    visibleDev = 1;
    await assert.rejects(backend.detect(), /MOUNT_CHANGED/);
    visibleDev = fdDev = 2049;
    mounts = '/dev/sdb1 /media/usb texfat ro,nosuid 0 0\n/dev/disk/by-label/TARO /media/usb2 texfat rw,nosuid 0 0';
    table = '340 10 8:1 / /media/usb2 rw - texfat /dev/disk/by-label/TARO rw';
    const alias = await backend.detect();
    assert(alias && alias.root === '/media/usb2' && alias.writable);
    idAvailable = false;
    await backend.verifyAccess(alias, folders[0]);
    mounts = '/dev/sdb1 /media/usb texfat ro,nosuid 0 0';
    assert(!(await backend.detect()).writable);
    mounts = '/dev/sdb1 /media/usb-backup vfat rw 0 0';
    assert.strictEqual(await backend.detect(), null);
    let probe;
    table = '';
    mounts = '/dev/sdb1 /mnt/usb0 exfat rw 0 0';
    assert.strictEqual(await backend.detect((v) => { probe = v; }), null);
    assert(probe.root === '/mnt/usb0' && probe.stage === 'path filter');
    mounts = '';
    await assert.rejects(backend.detect((v) => { probe = v; }), /MOUNT_TABLE/);
    assert(probe.stage === 'mount table');
    console.log('PASS Live Data proc mounts, texfat, aliases, multiple sticks, missing sysfs/mnt_id, internal path rejection');
    console.log('PASS mock mountinfo, sysfs, access flags and detach before mkdir; no fallback');
}

async function test() {
    await kernel();
    let stick = null, error, opened = 0, closed = 0, probes = 0;
    const files = [];
    const io = {
        async detect() { probes++; return stick; },
        async create(mount, folder, name) {
            assert(stick && mount === stick && mount.writable && folders.includes(folder));
            assert(/^taro_debug_\d{8}_\d{6}\.jsonl$/.test(name));
            files.push({ id: mount.id, text: '' });
            return opened++;
        },
        async write(fd, bytes) {
            assert(stick && stick.writable && stick.id === files[fd].id);
            if (error) throw Object.assign(new Error(), { code: error });
            files[fd].text += bytes.toString();
        },
        async close() { closed++; },
    };
    const d = new UsbDebug(io, 3000);
    const tick = () => d.tick();
    await tick();
    assert.strictEqual(probes, 0);
    d.page(true);
    await tick();
    assert.strictEqual(d.access, 'No USB');
    stick = { id: '81', root: '/media/usb0', writable: false };
    await tick();
    assert.strictEqual(d.access, 'Read only');
    stick.writable = true;
    io.verifyAccess = async () => { throw Object.assign(new Error(), { code: 'EACCES' }); };
    await tick();
    assert.strictEqual(d.access, 'No access');
    assert.deepStrictEqual([d.probe.root, d.probe.stage, d.probe.code], [stick.root, 'access', 'EACCES']);
    io.verifyAccess = async () => {};
    await tick();
    assert.strictEqual(d.access, 'Writable');
    assert.strictEqual(d.probe.stage, 'access');
    assert(!opened && !d.enabled && !d.ready);
    d.page(false);
    stick = null;
    console.log('PASS writable USB status before recording, denied/RO/absent, zero files created');
    d.toggle();
    await tick();
    assert(!d.ready && !opened);
    stick = { id: '82', root: '/media/usb0', writable: false };
    await tick();
    assert(!d.ready && !opened);
    stick.writable = true;
    await tick();
    assert(d.ready);
    const signal = { statusActualStageDrive: 'N', statusActualGearDrive: 'G4', password: 'private' };
    for (let i = 0; i < 2; i++) received(d, 'VI', 'statusGearboxDrive', signal, 'Notification', true, 32775);
    await tick();
    const rows = (i) => files[i].text.trim().split('\n').map(JSON.parse);
    assert.strictEqual(rows(0).filter((s) => s.topic === 'signal').length, 1);
    assert(!files[0].text.includes('private'));
    d.event('unplugged', {});
    stick = null;
    await tick();
    assert.strictEqual(d.access, 'No USB');
    assert(!d.ready && d.lost === 1 && closed === 1);
    stick = { id: '84', root: '/media/usb1', writable: true };
    await tick();
    assert(d.ready && d.root === stick.root);
    d.configure(true, 'RAW', folders[1]);
    await tick();
    for (let i = 0; i < 2; i++) received(d, 'VI', 'statusGearboxDrive', signal, 'Notification', true, 32775);
    received(d, 'FES', 'mode', { [member]: 4, vin: 'private' });
    const cell = { [names.point]: { [names.formatted]: { distance: '555', unit: names.meter },
        [names.limit]: { value: { reason: { speedLimitInfo: { speedUnit: names.kmh, speedLimit: 80 } } } },
        coordinates: 'private', destination: 'private', eventId: 'private' } };
    cell[names.point].speedCameraInfo = {
        cameraIcon: { valid: true, id: 'BENCH_CAM_08', url: 'private' },
        endCameraIcon: { valid: true, id: 'private' }
    };
    const row = { [names.cell]: cell, route: 'private', account: 'private' };
    const reply = { [names.view]: [{ [names.events]: [row] }] };
    const parsed = event(cell);
    assert(parsed && parsed.distance === 555);
    queryResult(d, reply, parsed);
    received(d, 'NAV', names.dart, row, 'Notification', true, 12345);
    received(d, 'NAV', 'guidanceState', { origin: 'private', destination: 'private', guidance: 'private' });
    await tick();
    const raw = rows(2);
    assert.strictEqual(raw.filter((s) => s.data.id === 'VI').length, 2);
    assert(raw.some((s) => s.data.eventId === 12345));
    assert(raw.some(s => s.data.rows && s.data.rows[0][names.point].iconId === 'BENCH_CAM_08'));
    assert(raw.some((s) => s.data.rows && s.data.rows.length && s.data.result.limit === 80));
    assert(!files[2].text.includes('private'));
    assert(raw.every((s) => Number.isFinite(s.monotonicMs) && /\.\d{3}Z$/.test(s.timestamp)));
    for (let i = 0; i < 100; i++) d.event('rotate', { i });
    for (let i = 0; i < 10 && d.queue.length; i++) await tick();
    assert(!d.queue.length && files.length > 3 && files.every((f) => Buffer.byteLength(f.text) <= 3000));
    const previous = d.written;
    error = 'ENOSPC';
    d.event('discard', {});
    await tick();
    assert(!d.ready && d.state === 'ENOSPC' && d.written === previous);
    assert.strictEqual(d.probe.code, 'ENOSPC');
    assert(d.probe.stage.includes('write'));
    error = null;
    d.configure(true, 'ERROR', folders[0]);
    await tick();
    d.event('nope', {});
    d.event('usb.fault', { status: 1 }, 'error');
    await tick();
    assert(rows(files.length - 1).every((s) => s.level === 'ERROR'));
    assert(files[files.length - 1].text.includes('usb.fault'));
    d.configure(true, 'RAW', folders[0]);
    await tick();
    for (let i = 0; i < 2000; i++) d.event('raw', { i });
    assert(d.lost > 2 && d.bytes <= 262144 && d.queue.length <= 1024);
    d.toggle();
    await tick();
    assert(!d.queue.length && !d.ready && closed === opened);
    let finish;
    io.detect = () => new Promise((resolve) => { finish = resolve; });
    d.toggle();
    const pending = tick();
    await new Promise((ok) => setImmediate(ok));
    d.toggle();
    finish(stick);
    await pending;
    assert.strictEqual(opened, closed);
    assert.strictEqual(d.ready, false);
    d.stop();
    const denied = new UsbDebug(Object.assign({}, io, {
        detect: async () => stick, create: async () => { throw Object.assign(new Error(), { code: 'EACCES' }); }
    }));
    denied.toggle();
    await denied.tick();
    assert(!denied.ready && denied.state === 'EACCES' && !denied.queue.length);
    denied.stop();
    await assert.rejects(usb.create(stick, '../internal', 'taro_debug_20261229_010203.jsonl'));
    console.log('PASS mock USB OFF, absent, RO, removal, replacement, rotation, full, queue loss, in-flight disable');
    console.log('PASS NORMAL dedup, RAW field projection, camera parser, privacy and ERROR filter');
}
test().catch((err) => { console.error(err); process.exitCode = 1; });
