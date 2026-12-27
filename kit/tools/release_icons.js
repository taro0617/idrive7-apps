'use strict';

// Release-only artwork. Use the Kit's font atlas and the standard WebP compiler.
const { Canvas } = require('../runtime/canvas');
const { execFileSync } = require('child_process');
const path = require('path');
const labels = { comfort: 'C', eco: 'E', sport: 'S', sport_individual: 'SI', sport_plus: 'S+' };
const header = Buffer.from('P7\nWIDTH 51\nHEIGHT 49\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n');

for (const name of Object.keys(labels)) {
    const canvas = new Canvas(51, 49);
    const color = name === 'comfort' ? '#ffffff' : name === 'eco' ? '#00a6e8' : '#d51000';
    canvas.text(labels[name], 25, 35, 32, '#ffffff', { font: 'bold', align: 'center' });
    canvas.fillRect(7, 41, 37, 3, color);
    const file = path.join(process.argv[2], name + '.webp');
    execFileSync('cwebp', ['-quiet', '-lossless', '-exact', '-o', file, '--', '-'], {
        input: Buffer.concat([header, Buffer.from(canvas.d)])
    });
}

// Store-only substitutes. No private sprite file is read into the Store stage.
const fs = require('fs');
const out = path.join(process.argv[2], 'cluster/main');
fs.mkdirSync(out, { recursive: true });
function glyph(key, w, h, text) {
    const cv = new Canvas(w, h);
    if (text) cv.text(text, w / 2, h / 2, h - 3, '#ffffff', { font: 'bold', align: 'center' });
    else cv.fillRect(0, 0, w, h, '#ffffff');
    const header = Buffer.alloc(8);
    header.writeUInt32LE(w, 0);
    header.writeUInt32LE(h, 4);
    fs.writeFileSync(path.join(out, key + '.rgba'), Buffer.concat([header, Buffer.from(cv.d)]));
}
for (const ch of 'PRND') glyph(ch, 98, 78, ch);
for (const ch of '0123456789-') glyph(ch, 86, 64, ch);
for (let n = 1; n <= 8; n++) glyph('auto' + n, 42, 44, String(n));
[9, 16, 21].forEach((h, i) => glyph('dl' + (i + 1), 48, h));
glyph('bar', 510, 10);
glyph('exhaust', 84, 72, 'EX');

// Only Kit text and rectangles in the donor-free stage.
for (const item of [['engine', 'E'], ['steering', 'ST'], ['suspension', 'SU']]) {
    glyph('mode_' + item[0], 62, 62, item[1]);
}
for (const name of ['block', 'block_red', 'block_blue']) glyph('mode_' + name, 86, 8);
for (const row of [['efficient','ECO'],['efficient_individual','ECO IND'],['comfort','COMFORT'],
    ['sport','SPORT'],['sportplus','SPORT+'],['sport_individual','SPORT IND']]) {
    glyph('mode_' + row[0], 150, 31, row[1]);
    glyph('mode_' + row[0] + '_horizontal', 210, 36, row[1]);
}
