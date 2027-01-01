'use strict';

const fs = require('fs');
const path = require('path');
const { Writable } = require('stream');
const LIMIT = 1000000, COUNT = 10;
const f = fs.constants;
const call = (key, ...args) => new Promise((resolve, reject) =>
    fs[key](...args, (err, result) => err ? reject(err) : resolve(result)));

function check(stat) {
    if (!stat.isFile() || stat.nlink !== 1 || (stat.mode & 0o077) ||
        (process.getuid && stat.uid !== process.getuid())) throw new Error('UNSAFE FILE');
    return stat.size;
}

// No directory supplied by the phone, arbitrary paths or fallback to another disk.
class AppLog {
    constructor(dir, id, signals) {
        this.signals = signals;
        if (dir && path.isAbsolute(dir) && (path.basename(dir) === 'data' ||
            (id === 'taro_drive_mode' && path.basename(dir) === id))) this.dir = dir;
        this.status = this.dir ? 'OFF' : 'NO APP DATA DIR';
        this.files = [];
        this.size = 0;
        this.pending = this.blocked = false;
        this.transfer = null;
    }

    async scan() {
        const root = await call('lstat', this.dir);
        if (!root.isDirectory()) throw new Error('INVALID DIRECTORY');
        const names = (await call('readdir', this.dir)).filter(n => /^taro_debug_[0-9]{12}\.jsonl$/.test(n)).sort();
        if (names.length > COUNT) throw new Error('TOO MANY FILES');
        const rows = [];
        for (const name of names) {
            const file = path.join(this.dir, name);
            const size = check(await call('lstat', file));
            if (size > LIMIT) throw new Error('OVERSIZED FILE');
            rows.push({ file, name, size });
        }
        this.files = rows;
        this.size = rows.reduce((n, r) => n + r.size, 0);
    }

    async inspect() {
        if (!this.dir || this.pending || this.stream || this.transfer) return;
        this.pending = true;
        try {
            await this.scan();
            this.status = this.size ? 'OFF' : 'EMPTY';
        } catch (err) { this.status = err.code || err.message; }
        finally { this.pending = false; }
    }

    async closeFile() {
        const fd = this.fd;
        this.fd = undefined;
        if (fd !== undefined) await call('close', fd);
    }

    async rotate() {
        await this.closeFile();
        const last = this.files[this.files.length - 1];
        const seq = last ? Number(last.name.slice(11, 23)) + 1 : 1;
        if (seq > 999999999999) throw new Error('SEQUENCE FULL');
        if (this.files.length >= COUNT) {
            const oldest = this.files[0];
            check(await call('lstat', oldest.file));
            await call('unlink', oldest.file);
            this.size -= this.files.shift().size;
        }
        const name = 'taro_debug_' + ('000000000000' + seq).slice(-12) + '.jsonl';
        const file = path.join(this.dir, name);
        this.fd = await call('open', file, f.O_WRONLY | f.O_APPEND | f.O_CREAT | f.O_EXCL | f.O_NOFOLLOW, 0o600);
        this.files.push({ name, file, size: 0 });
    }

    async writeLine(buf) {
        let tail = this.files[this.files.length - 1];
        if (!tail || tail.size + buf.length > LIMIT) {
            await this.rotate();
            tail = this.files[this.files.length - 1];
        }
        let offset = 0;
        while (offset < buf.length) {
            const n = await call('write', this.fd, buf, offset, buf.length - offset, null);
            if (!n) throw new Error('SHORT WRITE');
            offset += n;
            tail.size += n;
            this.size += n;
        }
    }

    async record(log) {
        if (!this.dir || this.pending || this.stream || this.transfer || log.enabled) return;
        this.pending = true;
        this.status = 'OPENING';
        try {
            await this.scan();
            if (log.stopping || !log.appMode || !log.visible) { this.status = 'OFF'; return; }
            const last = this.files[this.files.length - 1];
            if (last && last.size < LIMIT) {
                this.fd = await call('open', last.file, f.O_WRONLY | f.O_APPEND | f.O_NOFOLLOW | f.O_NONBLOCK);
                if (check(await call('fstat', this.fd)) !== last.size) throw new Error('FILE CHANGED');
            }
            if (log.stopping || !log.appMode || !log.visible) { this.status = 'OFF'; return; }
            // Writable serializes whole JSONL records across file boundaries.
            const out = this.stream = new Writable({
                highWaterMark: 16384,
                write: (buf, encoding, next) => this.writeLine(buf).then(() => next(), next)
            });
            const complete = err => {
                if (this.stream !== out || this.closing) return;
                this.closing = true;
                log.ready = log.enabled = false;
                if (log.captureChanged) log.captureChanged(false);
                log.last.clear();
                this.closeFile().catch(e => { err = err || e; }).then(() => {
                    this.stream = null;
                    this.closing = this.blocked = false;
                    this.status = err ? err.code || err.message : 'OFF';
                });
            };
            out.on('drain', () => { this.blocked = false; });
            out.once('finish', complete);
            out.on('error', complete);
            this.status = 'RECORDING';
            log.enabled = log.ready = true;
            log.session++;
            log.last.clear();
            log.event('app.capture', { level: log.level, limit: LIMIT, files: COUNT });
            if (log.captureChanged) log.captureChanged();
            if (log.snapshot) { try { log.snapshot(); } catch (_) { log.lost++; } }
        } catch (e) { this.status = e.code || e.message; }
        finally {
            if (!this.stream) await this.closeFile().catch(() => {});
            this.pending = false;
        }
    }

    append(log, line) {
        if (this.blocked || !this.stream) { log.lost++; return; }
        this.blocked = !this.stream.write(line, 'utf8', err => {
            if (err) log.lost++;
            else log.written++;
        });
    }

    finish(log) {
        if (log.captureChanged && log.ready) log.captureChanged(false);
        log.ready = log.enabled = false;
        log.last.clear();
        if (this.stream && this.status === 'RECORDING') {
            this.status = 'CLOSING';
            this.stream.end();
        }
    }

    async erase() {
        if (!this.dir || this.pending || this.stream || this.transfer) return;
        this.pending = true;
        try {
            await this.scan();
            while (this.files.length) {
                await call('unlink', this.files[0].file);
                this.size -= this.files.shift().size;
            }
            this.status = 'DELETED';
        } catch (err) { this.status = err.code || err.message; }
        finally { this.pending = false; }
    }

    share(address) {
        if (!this.dir || !this.size || this.pending || this.stream || this.transfer) return;
        try {
            const transfer = require('./log_transfer').open(this.files.slice(), address, status => {
                if (this.transfer !== transfer) return;
                this.transfer = null;
                this.status = status;
            }, undefined, this.signals);
            this.transfer = transfer;
            this.status = 'STARTING';
        } catch (e) { this.status = e.code || 'SHARE UNAVAILABLE'; }
    }

    shareRedline(part) {
        if (!this.dir || this.pending || this.stream || this.transfer) return;
        const helper = require('./log_redline');
        const groups = helper.parts(this.files);
        if (!groups[part]) return;
        this.reportPart = null;
        this.status = 'PREPARING';
        this.transfer = helper.open(this.dir, groups[part], status => {
            this.transfer = null;
            this.status = status;
        });
    }

    hide() {
        this.reportPart = null;
        this.confirm = false;
        this.ips = null;
        if (this.transfer) this.transfer.close('STOPPED');
    }
}
module.exports = { AppLog, LIMIT, COUNT, check };
