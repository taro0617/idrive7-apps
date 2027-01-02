'use strict';

const fs = require('fs');
const path = require('path');
const { valid } = require('./seat');

function check(pos) {
    if (!Array.isArray(pos) || pos.length !== 3 || !pos.every(valid)) {
        throw new Error('Seat position unknown');
    }
    return pos;
}

function positions(dir) {
    const file = path.join(dir, 'memory.json');
    function read() {
        let slots;
        try { slots = JSON.parse(fs.readFileSync(file, 'utf8')); }
        catch (e) {
            if (e.code === 'ENOENT') return [null, null];
            throw new Error('Cannot read memory');
        }
        if (!Array.isArray(slots) || slots.length !== 2) throw new Error('Invalid memory file');
        return slots;
    }
    return {
        get(index) {
            const value = read()[index];
            return value === null ? null : check(value);
        },
        save(index, pos) {
            const slots = read();
            slots[index] = check(pos);
            fs.writeFileSync(file + '.new', JSON.stringify(slots));
            fs.renameSync(file + '.new', file);
        }
    };
}

module.exports = { positions, check };
