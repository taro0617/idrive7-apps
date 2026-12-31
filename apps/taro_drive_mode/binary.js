'use strict';

const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const pack = require('./kit/pack');
// Kit's JSON reader cannot return raw binary entries. Use the same pack
// header and per-file deflate index, with one read and no open file handles.
function openPack(name) {
    const file = fs.readFileSync(path.join(__dirname, name + '.pack'));
    if (file.toString('latin1', 0, 8) !== pack.MAGIC) throw new Error('Invalid pack: ' + name);
    const base = 12 + file.readUInt32LE(8);
    const index = JSON.parse(zlib.inflateRawSync(file.slice(12, base)).toString('utf8'));
    return (key) => {
        const entry = index.files[key];
        if (!entry) throw new Error('Missing ' + key);
        const offset = base + entry[0];
        return zlib.inflateRawSync(file.slice(offset, offset + entry[1]));
    };
}

// Large mask collections must never be retained as one file buffer.
// The Kit already deflates each two-character JSON partition independently.
// Read its range without populating the Kit's shared JSON part cache.
function paged(name) {
    const filename = path.join(__dirname, name + '.pack');
    function part(start, length) {
        const fd = fs.openSync(filename, 'r');
        try {
            const bytes = Buffer.alloc(length);
            let done = 0;
            while (done < length) {
                const n = fs.readSync(fd, bytes, done, length - done, start + done);
                if (!n) throw Error('Truncated ' + name);
                done += n;
            }
            return bytes;
        } finally { fs.closeSync(fd); }
    }
    const header = part(0, 12);
    if (header.toString('latin1', 0, 8) !== pack.MAGIC) throw Error('Bad header: ' + name);
    const length = header.readUInt32LE(8);
    if (length > 131072) throw Error('Invalid Kit pack index');
    const index = JSON.parse(zlib.inflateRawSync(part(12, length)).toString('utf8'));
    return (file, id) => {
        const data = index.files[index.split[file] ? file + '#' + id : file];
        if (!data) return null;
        return JSON.parse(zlib.inflateRawSync(part(12 + length + data[0], data[1])).toString('utf8'))[id];
    };
}

module.exports = openPack;
module.exports.paged = paged;
