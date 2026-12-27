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

module.exports = openPack;
