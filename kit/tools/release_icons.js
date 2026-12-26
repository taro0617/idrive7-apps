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
