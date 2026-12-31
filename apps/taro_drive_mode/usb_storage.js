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

// Live Data's usbStick() uses the HU's /media/usb[N] mount convention.
// Keep the /proc/mounts probe separate from the descriptor checks below.
const stickPath = /^\/media\/usb\d*$/;
// Alternate numbered HU ports require positive kernel USB ancestry.
// Label mounts also need mountinfo, a whole filesystem and verified USB ancestry.
const alternate = /^\/(?:media|mnt|fs)\/usb(?:[_-]?\d+)?(?:\/\d+)?$/i;
const internal = /^(?:\/dev\/(?:mmcblk|nvme|loop|ram|zram)|tmpfs$|rootfs$|overlay$)/;
const sourcePath = (path) => stickPath.test(path) || alternate.test(path);
const rw = (options) => (options || '').split(',').includes('rw');
async function optional(path, report) {
    try { return await read(path); }
    catch (e) {
        if (report) report(e);
        if (!/^(ENOENT|EPERM|EACCES)$/.test(e.code)) throw e;
        return '';
    }
}

async function checked(fd, mount) {
    if (mount.kernelId) {
        const info = await optional('/proc/self/fdinfo/' + fd);
        const id = /^mnt_id:\s*(\d+)/m.exec(info);
        if (id) {
            if (id[1] !== mount.kernelId) throw failure('MOUNT_CHANGED');
            return;
        }
    }
    // Older kernels omit mnt_id. Check the pinned descriptor, not a
    // second lookup of the mountpoint that might now resolve to internal flash.
    const stat = await call('fstat', fd);
    if (!Number.isSafeInteger(mount.device) || stat.dev !== mount.device) throw failure('MOUNT_CHANGED');
}

// Some sandboxes expose the media directory but filter the mount tables.
// A directory name alone never authorizes a write. Verify the visible device
// and pin its identity again at open, just as for a proc-discovered stick.
async function mediaPort(info, probe) {
    let names;
    try { names = await call('readdir', '/media'); }
    catch (e) { probe('/media', 'readdir', e.code); return null; }
    const ports = names.filter(name => stickPath.test('/media/' + name));
    // LocalSend also sees volume labels. Restrict this path to immediate,
    // non-hidden children and require the same sysfs evidence for labels.
    const labels = names.filter(name => name && !/^[.]|[\x00-\x1f/\\]|^usb(?:\d*|[-_]?backup)$/i.test(name));
    probe('/media', 'ports', names.length + ' entries / ' + ports.length + ' ports');
    let blocked = null;
    for (const name of ports.concat(labels).slice(0, 12)) {
        const root = '/media/' + name;
        const shown = stickPath.test(root) ? root : '/media/[label]';
        try {
            const stats = await call('lstat', root);
            if (!stats.isDirectory() || !Number.isSafeInteger(stats.dev)) continue;
            const dev = stats.dev;
            const major = Math.floor(dev / 256) % 4096;
            const minor = dev % 256 + Math.floor(dev / 1048576) * 256;
            const id = major + ':' + minor;
            if (!major || dev === (await call('stat', '/media')).dev || dev === (await call('stat', '/')).dev) {
                probe(shown, 'device', 'not mounted');
                continue;
            }
            if (info.split('\n').some(row => row.split(' ')[2] === id)) {
                probe(shown, 'device', 'other mount');
                continue;
            }
            probe(shown, 'USB check ' + id, 'checking');
            const device = await call('realpath', '/sys/dev/block/' + id);
            if (!/\/usb\d+\//.test(device)) {
                probe(shown, 'USB check ' + id, 'no USB parent');
                continue;
            }
            const mount = { root, device: dev, id: root + ':' + dev, writable: true };
            try { await call('access', root, flags.W_OK); }
            catch (err) {
                if (err.code !== 'EROFS') throw err;
                mount.writable = false;
            }
            if (mount.writable) return mount;
            blocked = mount;
        } catch (err) { probe(shown, 'media access', err.code || 'ERROR'); }
    }
    return blocked;
}

async function detect(report) {
    const probe = (root, stage, code) => {
        if (report) report({ root, stage, code });
    };
    probe('-', 'mount table', 'scan');
    if (process.platform !== 'linux') throw failure('UNSUPPORTED_OS');
    if (!flags.O_NOFOLLOW || !flags.O_DIRECTORY || !flags.O_EXCL || !flags.O_CREAT ||
        typeof fs.fdatasync !== 'function') throw failure('USB_API_UNAVAILABLE');
    let tableError;
    let table = await optional('/proc/mounts', e => { tableError = e.code; });
    let infoError;
    const info = await optional('/proc/self/mountinfo', e => { infoError = e.code; });
    // Some HU profiles expose only the per-process tables. Do not read
    // the alias on the normal path with a visible port.
    if (!/\s\/(?:media|mnt|fs)\/usb/i.test(table) && !/\s\/(?:media|mnt|fs)\/usb/i.test(info)) {
        const local = await optional('/proc/self/mounts', e => { tableError = tableError || e.code; });
        if (local && local !== table) table = table ? table + '\n' + local : local;
    }

    const entries = new Map(), metadata = new Map();
    const labels = new Map();
    const decode = path => (path || '').replace(/\\(040|134)/g, (_, octal) => String.fromCharCode(parseInt(octal, 8)));
    let otherPort = false, disks = 0, volumes = 0;
    function candidate(path) {
        if (sourcePath(path)) return true;
        if (/^\/(?:mnt|media|fs|tmp)\/usb/i.test(path)) otherPort = true;
        return false;
    }
    for (const row of table.split('\n')) {
        const cols = row.split(/\s+/);
        cols[1] = decode(cols[1]);
        if (candidate(cols[1]) && cols[3]) entries.set(cols[1], { source: cols[0], writable: rw(cols[3]) });
    }
    const tableHasPort = entries.size > 0 || otherPort;
    for (const row of info.split('\n')) {
        const cols = row.split(/\s+/), root = decode(cols[4]), sep = cols.indexOf('-');
        if (sep < 6 || !cols[sep + 3] || !/^\d+$/.test(cols[0]) || !/^\d+:\d+$/.test(cols[2])) continue;
        const m = { kernelId: cols[0], dev: cols[2], top: cols[3], source: cols[sep + 2],
            writable: rw(cols[5]) && rw(cols[sep + 3]) };
        if (candidate(root)) metadata.set(root, m);
        else if (/^\/dev\/sd[a-z]+\d*$/.test(m.source) || /^(vfat|exfat|texfat|ntfs|fuseblk)$/.test(cols[sep + 1])) {
            disks++;
            if (!/^\/(media|mnt|fs|run\/media)\//.test(root) ||
                /[\x00-\x1f\\]|\/(?:\.{1,2}|usb[-_]?backup)(\/|$)/i.test(root)) continue;
            volumes++;
            if (labels.size < 12) labels.set(root, m);
        }
    }
    // Do not resurrect a removed port from an older view when the
    // normal table already identifies a stick, even a read-only one.
    if (!tableHasPort) {
        if (!metadata.size) {
            for (const [root, meta] of labels) metadata.set(root, meta);
        }
        for (const [root, meta] of metadata) entries.set(root, meta);
    }
    if (!entries.size) {
        const port = await mediaPort(info, probe);
        if (port) return port;
        if (!table && !info) {
            probe('-', 'mount table', tableError || infoError || 'MOUNT_TABLE');
            throw failure(tableError || infoError || 'MOUNT_TABLE');
        }
        if (otherPort) probe('-', 'path filter', 'USB name hidden');
        else if (!disks && !volumes) return null;
        else probe('-', 'scan', 'mounts ' + (table ? table.trim().split('\n').length : tableError || 0) +
            ' / info ' + (info ? info.trim().split('\n').length : infoError || 0) +
            ' / disk ' + disks + ' / media ' + volumes);
    }
    let blocked = null, issue = null;
    for (const [root, entry] of entries) {
        probe(root, 'mount filter', 'rejected');
        const meta = metadata.get(root);
        if (meta && meta.top !== '/') { probe(root, 'mount filter', 'subtree'); continue; }
        if (internal.test(entry.source) || (meta && internal.test(meta.source))) continue;
        const strict = !stickPath.test(root);
        if (strict && !meta) { probe(root, 'path filter', 'need mountinfo'); continue; }
        try {
            const mount = { root, writable: entry.writable && (!meta || meta.writable) };
            if (meta) {
                mount.kernelId = mount.id = meta.kernelId;
                // A sandbox can hide sysfs and a USB proxy can expose a
                // virtual block device. Reject a positively identified internal disk.
                let device;
                let deviceError;
                try { device = await call('realpath', '/sys/dev/block/' + meta.dev); }
                catch (err) { deviceError = err.code; }
                if (strict && (!device || !/\/usb\d+\//.test(device))) {
                    probe('-', 'USB check ' + meta.dev, deviceError || 'no USB parent');
                    continue;
                }
                if (device && /\/(?:mmc_host|mmc\d+|nvme\d*|ata\d+|ufs)(?:\/|$)/.test(device) &&
                    !/\/usb\d+\//.test(device)) continue;
            }
            probe(root, 'path', 'checking');
            const stats = await call('lstat', root);
            if (!stats.isDirectory() || !Number.isSafeInteger(stats.dev)) throw failure('MOUNT_CHANGED');
            if (strict || !tableHasPort) {
                // Match the transport evidence to the actual st_dev, including
                // on older kernels without fdinfo.mnt_id. Linux new_encode_dev.
                const parts = meta.dev.split(':').map(Number);
                const number = parts[0] * 256 + (parts[1] % 256) + Math.floor(parts[1] / 256) * 1048576;
                if (stats.dev !== number) throw failure('MOUNT_CHANGED');
            }
            mount.device = stats.dev;
            if (!meta) {
                // Fail closed when only /proc/mounts is visible and the
                // underlying mountpoint or an internal bind is exposed.
                const parent = await call('stat', '/media');
                const system = await call('stat', '/');
                if (stats.dev === parent.dev || stats.dev === system.dev) throw failure('MOUNT_CHANGED');
                mount.id = root + ':' + stats.dev;
            }
            if (mount.writable) return mount;
            blocked = mount;
        } catch (e) { issue = { root, error: e }; }
    }
    if (!blocked && issue) {
        probe(issue.root, 'path', issue.error.code || 'ERROR');
        throw issue.error;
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


module.exports = { usb, folders, levels, failure };
