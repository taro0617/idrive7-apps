'use strict';

const { usb, folders, levels, failure } = require('./usb_storage');

// The vehicle UI records only to App Logs. Keep the former USB writer,
// folder and file browser dormant for a future explicit restoration.
const USB_LOGGING = false;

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
        this.probe = { root: '-', stage: 'scan', code: 'waiting' };
        this.generation = 0;
        this.boot = Date.now();
        this.stopping = false;
        this.session = 0;
        this.ready = false;
        this.enabled = this.visible = this.appMode = false;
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
        if (this.appMode) {
            if (levels.includes(level) && level !== this.level) {
                if (this.ready && this.captureChanged) this.captureChanged(false);
                this.level = level;
                if (this.ready && this.captureChanged) this.captureChanged();
            }
            return;
        }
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
        if (this.observeExhaust && typeof topic === 'string' && topic.indexOf('exhaust.') === 0) {
            try { this.observeExhaust(topic, data); } catch (_) { /* diagnostics must not block the controller */ }
        }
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
            if (this.appMode) return this.appLog.append(this, line);
            this.bytes += n;
            this.queue.push({ line, n });
        } catch (_) { this.lost++; }
    }

    async selectApp(appMode) {
        if (!USB_LOGGING && !appMode) return;
        if (!this.appLog || this.enabled || this.stopping ||
            this.appLog.pending || this.appLog.stream || this.appLog.transfer) return;
        if (appMode && (this.busy || this.fd !== undefined)) {
            // Drain the old USB descriptor first, including an in-flight mount check.
            if (this.busy) { this.selectingApp = true; return; }
            await this.release();
            if (this.enabled || !this.visible || this.stopping) return;
        }
        if (this.appMode === appMode) return;
        this.appMode = appMode;
        this.written = this.lost = 0;
        this.files = null;
        this.reset();
        this.size = 0;
        clearTimeout(this.timer);
        if (appMode) this.appLog.inspect();
        else this.schedule(0);
    }

    page(open) {
        if (!open && this.appLog) this.appLog.hide();
        if (open && !this.enabled) this.access = 'Checking';
        this.visible = open;
        if (this.appMode) {
            if (open && !this.enabled) this.appLog.inspect();
            this.schedule(0);
            return;
        }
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
        if (this.appMode) {
            if (this.enabled) return this.appLog.finish(this);
            return this.appLog.record(this);
        }
        this.configure(!this.enabled, this.level, this.folder);
    }

    schedule(ms) {
        clearTimeout(this.timer);
        this.timer = null;
        if (this.stopping || this.busy) return;
        if (this.appMode ? !this.visible : (!this.enabled && !this.visible && this.fd === undefined)) return;
        this.timer = setTimeout(() => this.tick(), ms);
        if (this.timer.unref) this.timer.unref();
    }

    async release() {
        const fd = this.fd;
        this.fd = undefined;
        if (fd !== undefined) await this.io.close(fd);
    }

    // Mount discovery only. Never inspect folders or test writes in App Logs.
    async checkConnection() {
        if (!this.visible || this.busy || this.stopping) return;
        this.busy = true;
        try {
            let uncertain = false;
            const device = await this.io.detect(p => { uncertain = p.stage !== 'scan'; });
            this.access = device ? (device.writable ? 'Connected' : 'Read only') :
                (uncertain ? 'Unknown' : 'Not detected');
        } catch (_) {
            this.access = 'Unknown';
        } finally {
            this.busy = false;
            this.schedule(2000);
        }
    }

    async tick() {
        if (this.appMode) return this.checkConnection();
        if (this.busy || this.stopping) return;
        clearTimeout(this.timer);
        this.busy = true;
        const version = this.generation;
        let stage = 'scan';
        let batch = 0;
        try {
            if (!this.ready) await this.release();
            if (version !== this.generation) return;
            if (!this.enabled && !this.visible) return;
            const mount = await this.io.detect((report) => {
                if (version === this.generation) this.probe = report;
            });
            if (version !== this.generation) return;
            if (mount) this.probe = { root: mount.root, stage: 'mount', code: mount.writable ? 'rw' : 'ro' };
            else if (this.probe.stage === 'mount') this.probe = { root: '-', stage: 'scan', code: 'no USB mount' };
            if (!mount || !mount.writable || this.mount !== mount.id) {
                if (this.ready) {
                    this.reset();
                    this.disconnected = Date.now();
                    await this.release();
                }
                this.mount = mount && mount.id;
                if (this.files && this.visible) this.browse(0);
                this.root = mount && mount.root;
                const absent = this.probe.stage === 'scan' ? 'No USB' : 'Not verified';
                this.state = !mount ? absent : !mount.writable ? 'Read only' : 'OFF';
                this.access = !mount ? absent : !mount.writable ? 'Read only' : 'Checking';
                if (!mount || !mount.writable) return;
            }
            if (version !== this.generation) return;
            if (!this.enabled) {
                try {
                    stage = 'access';
                    await this.io.verifyAccess(mount, this.folder);
                    if (version === this.generation) {
                        this.access = 'Writable';
                        this.probe = { root: mount.root, stage: 'access', code: 'OK' };
                    }
                } catch (err) {
                    if (version === this.generation) this.probe = { root: mount.root, stage, code: err.code || 'ERROR' };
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
                stage = 'create';
                this.fd = await this.io.create(mount, this.folder, name);
                if (version !== this.generation) return;
                this.filename = name;
                if (this.files && this.visible) this.browse(0);
                this.size = 0;
                this.ready = true;
                this.probe = { root: mount.root, stage: 'create', code: 'OK' };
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
            stage = 'write/sync';
            await this.io.write(this.fd, buffer);
            this.written += batch;
            if (version === this.generation) this.size += bytes;
        } catch (err) {
            this.lost += batch;
            if (!err || err.code !== 'EEXIST') this.disconnected = Date.now();
            this.reset();
            const code = err && err.code;
            this.probe = { root: this.probe.root, stage: stage === 'scan' ? this.probe.stage : stage, code: code || 'ERROR' };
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
            if (this.selectingApp) {
                this.selectingApp = false;
                if (this.visible && !this.enabled && !this.stopping) this.selectApp(true);
            }
            this.schedule(version !== this.generation ? 500 : this.ready ? 500 : 2000);
        }
    }

    stop() {
        if (this.stopping) return;
        this.stopping = true;
        clearTimeout(this.timer);
        this.event('app.stop', {});
        if (this.appLog) this.appLog.hide();
        if (this.appMode) {
            this.visible = false;
            return this.appLog.finish(this);
        }
        this.visible = false;
        this.files = null;
        this.enabled = false;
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

module.exports = { UsbDebug, USB_LOGGING, folders, levels, usb };
