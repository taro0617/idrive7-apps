'use strict';

const fs = require('fs');
const call = (name, ...args) => new Promise((resolve, reject) => {
    fs[name](...args, (err, value) => err ? reject(err) : resolve(value));
});
const folders = ['TARO/debug', 'TARO/debug/gear', 'TARO/debug/camera', 'TARO/debug/system'];
const levels = ['NORMAL', 'RAW', 'ERROR'];
const fdPath = (fd) => '/proc/self/fd/' + fd;
const flags = fs.constants;
const dirFlags = flags.O_RDONLY | flags.O_DIRECTORY | flags.O_NOFOLLOW;
const failure = (code) => Object.assign(new Error(code), { code });
const close = (fd) => call('close', fd).catch(() => {});
const read = (path) => call('readFile', path, 'utf8');

// Both the visible mount and each opened descriptor must belong to this
// exact kernel mount. A removed stick must never expose the directory below.
async function checked(fd, mount) {
    const info = await read('/proc/self/fdinfo/' + fd);
    const id = /^mnt_id:\s*(\d+)/m.exec(info);
    if (!id || id[1] !== mount.id) throw failure('MOUNT_CHANGED');
}
async function detect() {
    if (process.platform !== 'linux') throw failure('UNSUPPORTED_OS');
    if (!flags.O_NOFOLLOW || !flags.O_DIRECTORY || !flags.O_EXCL || !flags.O_CREAT ||
        typeof fs.fdatasync !== 'function') throw failure('USB_API_UNAVAILABLE');
    const rows = (await read('/proc/self/mountinfo')).split('\n');
    let blocked = null;
    for (const row of rows) {
        const cols = row.split(' ');
        const root = cols[4], dev = cols[2], sep = cols.indexOf('-');
        if (!/^\/media\/usb\d*$/.test(root) || cols[3] !== '/' || sep < 6 ||
            !/^\/dev\/sd[a-z]+\d*$/.test(cols[sep + 2]) || !/^\d+:\d+$/.test(dev)) continue;
        const device = await call('realpath', '/sys/dev/block/' + dev);
        if (!/\/usb\d+\//.test(device)) continue;
        const mount = { root, id: cols[0], writable: [cols[5], cols[sep + 3]].every((v) => v && v.split(',').includes('rw')) };
        if (mount.writable) return mount;
        blocked = mount;
    }
    return blocked;
}

const filePattern = /^taro_debug_\d{8}_\d{6}\.jsonl$/;
const pageSize = 5;

async function directory(mount, folder, writing, action, missing) {
    if (!folders.includes(folder)) throw failure('PATH');
    // Never mkdir the mountpoint. Keep every operation anchored to a pinned
    // directory descriptor even across hot-unplug, remount and path changes.
    let dir = await call('open', mount.root, dirFlags);
    try {
        await checked(dir, mount);
        for (const part of folder.split('/')) {
            const path = fdPath(dir) + '/' + part;
            if (writing) {
                try { await call('mkdir', path, 0o700); }
                catch (e) { if (e.code !== 'EEXIST') throw e; }
            }
            let child;
            try { child = await call('open', path, dirFlags); }
            catch (err) {
                // For a new stick verify the closest existing parent only.
                // Never create a test folder or file while Debug is OFF.
                if (missing && err.code === 'ENOENT') return await missing(fdPath(dir));
                throw err;
            }
            await close(dir);
            dir = child;
            await checked(dir, mount);
        }
        return await action(fdPath(dir));
    } finally { await close(dir); }
}

async function verifyAccess(mount, folder) {
    const check = (path) => call('access', path, flags.W_OK | flags.X_OK);
    return directory(mount, folder, false, check, check);
}

async function create(mount, folder, filename) {
    if (!filePattern.test(filename)) throw failure('PATH');
    return directory(mount, folder, true, async (path) => {
        await call('access', path, flags.W_OK);
        const file = await call('open', path + '/' + filename,
            flags.O_WRONLY | flags.O_CREAT | flags.O_EXCL | flags.O_NOFOLLOW, 0o600);
        try { await checked(file, mount); }
        catch (e) { await close(file); throw e; }
        return file;
    });
}

// No scans on the writer's hot path. Read metadata only for the visible rows.
async function list(mount, folder, page) {
    return directory(mount, folder, false, async (path) => {
        const names = (await call('readdir', path)).filter((name) => filePattern.test(name)).sort().reverse();
        const pages = Math.max(1, Math.ceil(names.length / pageSize));
        const current = Math.max(0, Math.min(page, pages - 1));
        const start = current * pageSize;
        const rows = [];
        for (const name of names.slice(start, start + pageSize)) {
            const stat = await call('lstat', path + '/' + name);
            if (stat.isFile()) rows.push({ name, size: stat.size });
        }
        return { rows, page: current, pages };
    });
}

const usb = {
    detect, create, close, list, verifyAccess,
    async write(fd, buffer) {
        let offset = 0;
        while (offset < buffer.length) {
            const n = await call('write', fd, buffer, offset, buffer.length - offset, null);
            if (!n) throw failure('EIO');
            offset += n;
        }
        await call('fdatasync', fd);
    },
};

function stamp(ms) {
    return new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '_');
}

class UsbDebug {
    constructor(io, limit) {
        this.io = io || usb;
        this.limit = limit || 8 * 1024 * 1024;
        this.folder = folders[0];
        this.level = levels[0];
        this.written = this.lost = this.size = this.bytes = 0;
        this.queue = [];
        this.last = new Map();
        this.state = 'OFF';
        this.access = 'Checking';
        this.generation = 0;
        this.boot = Date.now();
        this.stopping = false;
        this.session = 0;
        this.ready = false;
        this.enabled = this.visible = false;
    }

    bind(settings, spec) {
        const values = Object.create(null);
        spec.forEach((item) => {
            if (/^(?:hud|cluster|exhaust|debug|gear|camera|drive|auto|compact|bar)/i.test(item.key)) {
                values[item.key] = settings.get(item.key);
            }
        });
        this.settingsSnapshot = () => Object.assign({}, values);
        const update = () => {
            const level = settings.get('debugLevel'), folder = settings.get('debugFolder');
            this.configure(this.enabled, levels.includes(level) ? level : levels[0],
                folders.includes(folder) ? folder : folders[0]);
        };
        update();
        settings.onChange((key) => {
            if (!Object.prototype.hasOwnProperty.call(values, key)) return;
            const before = values[key], after = settings.get(key);
            values[key] = after;
            if (this.ready && key !== 'debugFolder' && key !== 'debugLevel') {
                this.event('setting', { key, before, after });
            }
            if (key === 'debugLevel' || key === 'debugFolder') update();
        });
    }

    configure(on, level, folder) {
        if (this.stopping) return;
        if (!folders.includes(folder) || !levels.includes(level)) {
            on = false;
            folder = folders[0];
            level = levels[0];
        }
        if (on === this.enabled && this.folder === folder && this.level === level) return;
        if (on && !this.enabled) this.session++;
        this.enabled = on;
        const previous = { level: this.level, folder: this.folder };
        this.level = level;
        this.folder = folder;
        this.previous = previous;
        this.reset();
        this.size = 0;
        this.state = on ? 'Checking' : 'OFF';
        this.access = 'Checking';
        this.schedule(0);
    }

    reset() {
        this.generation++;
        this.ready = false;
        this.lost += this.queue.length;
        this.queue = [];
        this.bytes = 0;
        this.last.clear();
    }

    event(topic, data, kind, key) {
        if (!this.ready || (this.level === 'ERROR' && kind !== 'error')) return;
        if (this.queue.length >= 1024 || this.bytes >= 262144) { this.lost++; return; }
        try {
            if (key && this.level !== 'RAW' && kind !== 'error') {
                const value = JSON.stringify(data);
                if (this.last.get(key) === value) return;
                if (this.last.size >= 256) this.last.clear();
                this.last.set(key, value);
            }
            const time = process.hrtime();
            const line = JSON.stringify({ timestamp: new Date().toISOString(),
                session: this.session, monotonicMs: time[0] * 1000 + Math.floor(time[1] / 1e6), topic,
                level: kind === 'error' ? 'ERROR' : this.level, data }) + '\n';
            const n = Buffer.byteLength(line);
            if (this.bytes + n > 262144 || n > Math.min(16384, this.limit)) {
                this.lost++;
                return;
            }
            this.bytes += n;
            this.queue.push({ line, n });
        } catch (_) { this.lost++; }
    }

    page(open) {
        if (open && !this.enabled) this.access = 'Checking';
        this.visible = open;
        if (!open) this.files = null;
        this.schedule(0);
    }

    async browse(page) {
        const mount = this.mount, folder = this.folder;
        const files = this.files = { state: 'Reading...', mount, folder, page, rows: [], pages: 1 };
        try {
            const device = await this.io.detect();
            if (!device || device.id !== mount) throw failure('NO_USB');
            const data = await this.io.list(device, folder, page);
            if (this.files !== files) return;
            Object.assign(files, data);
            files.state = data.rows.length ? '' : 'No log files';
        } catch (err) {
            files.state = err.code === 'ENOENT' ? 'No log files' : err.code === 'NO_USB' ? 'No USB' : 'Cannot read directory';
        }
    }

    toggle() {
        this.configure(!this.enabled, this.level, this.folder);
    }

    schedule(ms) {
        clearTimeout(this.timer);
        if (this.stopping || this.busy || (!this.enabled && !this.visible && this.fd === undefined)) return;
        this.timer = setTimeout(() => this.tick(), ms);
        if (this.timer.unref) this.timer.unref();
    }

    async release() {
        const fd = this.fd;
        this.fd = undefined;
        if (fd !== undefined) await this.io.close(fd);
    }

    async tick() {
        if (this.busy || this.stopping) return;
        clearTimeout(this.timer);
        this.busy = true;
        const version = this.generation;
        let batch = 0;
        try {
            if (!this.ready) await this.release();
            if (version !== this.generation) return;
            if (!this.enabled && !this.visible) return;
            const mount = await this.io.detect();
            if (version !== this.generation) return;
            if (!mount || !mount.writable || this.mount !== mount.id) {
                if (this.ready) {
                    this.reset();
                    this.disconnected = Date.now();
                    await this.release();
                }
                this.mount = mount && mount.id;
                if (this.files && this.visible) this.browse(0);
                this.root = mount && mount.root;
                this.state = !mount ? 'No USB' : !mount.writable ? 'Read only' : 'OFF';
                this.access = !mount ? 'No USB' : !mount.writable ? 'Read only' : 'Checking';
                if (!mount || !mount.writable) return;
            }
            if (version !== this.generation) return;
            if (!this.enabled) {
                try {
                    await this.io.verifyAccess(mount, this.folder);
                    if (version === this.generation) this.access = 'Writable';
                } catch (err) {
                    if (version === this.generation) this.access = err.code === 'EROFS' ? 'Read only' : 'No access';
                }
                return;
            }
            if (this.fd !== undefined && this.queue.length && this.size + this.queue[0].n > this.limit) {
                await this.release();
            }
            if (version !== this.generation) return;
            if (this.fd === undefined) {
                const name = 'taro_debug_' + stamp(Date.now()) + '.jsonl';
                this.fd = await this.io.create(mount, this.folder, name);
                if (version !== this.generation) return;
                this.filename = name;
                if (this.files && this.visible) this.browse(0);
                this.size = 0;
                this.ready = true;
                this.state = 'Logging';
                this.access = 'Writable';
                if (!this.queue.length) {
                    if (this.ioError) {
                        this.event('usb.failure', { code: this.ioError, lost: this.lost }, 'error');
                        this.ioError = null;
                    }
                    this.event('usb.connected', {
                        startedAt: this.boot, disconnectedAt: this.disconnected, lost: this.lost,
                        previous: this.previous, level: this.level, folder: this.folder
                    });
                    if (this.snapshot) {
                        try { this.snapshot(); } catch (_) { this.event('snapshot.error', {}, 'error'); }
                    }
                }
            }
            if (this.lost !== this.reported && this.lost) {
                const count = this.queue.length;
                this.event('system.loss', { lost: this.lost }, 'error');
                if (this.queue.length > count) this.reported = this.lost;
            }
            let bytes = 0;
            while (batch < this.queue.length && bytes + this.queue[batch].n <= Math.min(65536, this.limit - this.size)) {
                bytes += this.queue[batch++].n;
            }
            if (!batch) return;
            const buffer = Buffer.from(this.queue.splice(0, batch).map((x) => x.line).join(''));
            this.bytes -= bytes;
            await this.io.write(this.fd, buffer);
            this.written += batch;
            if (version === this.generation) this.size += bytes;
        } catch (err) {
            this.lost += batch;
            if (!err || err.code !== 'EEXIST') this.disconnected = Date.now();
            this.reset();
            const code = err && err.code;
            this.state = !this.enabled ? 'OFF' : /^[A-Z_0-9]{1,24}$/.test(code) ? code : 'USB error';
            if (code !== 'EEXIST') {
                this.access = code === 'ENOSPC' ? 'Full' : code === 'EROFS' ? 'Read only' :
                    /^(EACCES|EPERM)$/.test(code) ? 'No access' : 'Unavailable';
                this.root = null;
                this.mount = null;
                this.ioError = this.state;
            }
            await this.release();
        } finally {
            if (!this.enabled) await this.release();
            this.busy = false;
            this.schedule(version !== this.generation ? 500 : this.ready ? 500 : 2000);
        }
    }

    stop() {
        if (this.stopping) return;
        this.stopping = true;
        this.event('app.stop', {});
        this.visible = false;
        this.files = null;
        this.enabled = false;
        clearTimeout(this.timer);
        if (this.busy) return this.reset();
        // Best effort at orderly shutdown; never drain to another mount.
        const fd = this.fd;
        this.fd = undefined;
        this.ready = false;
        if (fd !== undefined) {
            const count = this.queue.length;
            const lines = this.queue.map((r) => r.line).join('');
            const flush = lines && this.size + this.bytes <= this.limit ?
                this.io.detect().then((mount) => {
                    if (mount && mount.writable && mount.id === this.mount) return this.io.write(fd, Buffer.from(lines));
                    this.lost += count;
                }) : Promise.resolve();
            flush.catch(() => {}).then(() => this.io.close(fd));
        }
        this.reset();
    }
}

module.exports = { UsbDebug, folders, levels, usb };
