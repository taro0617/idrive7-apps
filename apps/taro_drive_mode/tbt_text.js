'use strict';

// Alpha masks are baked off-board. The pack reader inflates just the requested
// Unicode page. Bound the decoded working set even for a long sequence of roads.
const zlib = require('zlib');
const path = require('path');
const pack = require('./kit/pack');

function formatDistance(metres) {
    if (!Number.isInteger(metres) || metres < 0 || metres > 999999) return null;
    if (metres >= 1000) return { digits: Math.floor(metres / 1000) + '.' + Math.floor(metres / 100) % 10, unit: 'km' };
    return { digits: String(metres < 100 ? metres : Math.floor(metres / 5) * 5), unit: 'm' };
}

function pageGlyphs(bytes) {
    const glyphs = new Map();
    for (let i = 0; i < bytes.length;) {
        const code = bytes.readUInt16LE(i);
        const w = bytes[i + 2], h = bytes[i + 3];
        const end = i + 8 + w * h;
        if (end > bytes.length || glyphs.has(code)) throw Error('Invalid TBT glyph page');
        glyphs.set(code, {
            w, h, left: bytes.readInt8(i + 4), top: bytes.readInt8(i + 5),
            advance: bytes.readUInt16LE(i + 6) / 64, mask: bytes.slice(i + 8, end)
        });
        i = end;
    }
    return glyphs;
}

// Average source coverage at small sizes instead of thresholding thin strokes.
function coverage(g, i, j, w, h) {
    const x = i * g.w / w, y = j * g.h / h;
    const endX = (i + 1) * g.w / w, endY = (j + 1) * g.h / h;
    let total = 0;
    for (let v = Math.floor(y); v < endY; v++) {
        const dy = Math.min(endY, v + 1) - Math.max(y, v);
        for (let u = Math.floor(x); u < endX; u++) {
            total += g.mask[v * g.w + u] * dy * (Math.min(endX, u + 1) - Math.max(x, u));
        }
    }
    return Math.round(total / ((endX - x) * (endY - y)));
}

function stamp(image, glyphs, size, x, baseline, color) {
    let pen = x;
    for (const glyph of glyphs) {
        const scale = size / glyph.size;
        const dx = Math.round(pen + glyph.left * scale), dy = baseline + Math.round(glyph.top * scale);
        const w = Math.max(1, Math.round(glyph.w * scale)), h = Math.max(1, Math.round(glyph.h * scale));
        if (glyph.w && glyph.h) {
            for (let j = 0; j < h; j++) {
                if (dy + j < 0 || dy + j >= image.ih) continue;
                for (let i = 0; i < w; i++) {
                    if (dx + i < 0 || dx + i >= image.iw) continue;
                    const at = ((dy + j) * image.iw + dx + i) * 4;
                    const alpha = coverage(glyph, i, j, w, h);
                    if (alpha <= image.rgba[at + 3]) continue;
                    image.rgba[at] = color[0];
                    image.rgba[at + 1] = color[1];
                    image.rgba[at + 2] = color[2];
                    image.rgba[at + 3] = alpha;
                }
            }
        }
        pen += glyph.advance * scale;
    }
}

const white = [255, 255, 255];
const gray = [152, 162, 165];
function width(run, size) {
    return run.reduce((sum, g) => sum + g.advance * size / g.size, 0);
}

function tile(box) {
    return { iw: box.width, ih: box.height, rgba: Buffer.alloc(box.width * box.height * 4) };
}

class HudText {
    constructor(data) {
        this.data = data || pack.open(path.join(__dirname, 'tbt'));
        this.faces = this.data.json('faces.json');
        this.pages = new Map();
        this.readPage = data || !this.data.packed ? (file, id) => this.data.get(file, id) : require('./binary').paged('tbt');
    }

    selectFace(face) {
        const script = face.slice(0, 2);
        if (this[script] === face) return;
        // No cross-weight mask retention. The rendered frame owns its own pixels.
        for (const key of this.pages.keys()) {
            if (key.slice(0, 2) === script) this.pages.delete(key);
        }
        this[script] = face;
    }

    glyph(face, ch) {
        const code = ch.codePointAt(0);
        if (!this.faces[face] || code > 65535) return null;
        this.selectFace(face);
        const page = ('0' + (code >> 8).toString(16)).slice(-2).toUpperCase();
        const key = face + page;
        if (!this.pages.has(key)) {
            const encoded = this.readPage(face + '.json', page);
            if (!encoded) return null;
            const decoded = pageGlyphs(zlib.inflateSync(Buffer.from(encoded, 'base64')));
            for (const g of decoded.values()) g.size = this.faces[face].size;
            if (this.pages.size === 6) this.pages.delete(this.pages.keys().next().value);
            this.pages.set(key, decoded);
        }
        return this.pages.get(key).get(code);
    }

    distance(metres, box, height, weight, dim, family) {
        const value = typeof metres === 'number' ? formatDistance(metres) : metres;
        if (!value || ![300, 400, 500].includes(weight)) return null;
        const face = 'din' + weight;
        const run = text => Array.from(text, ch => this.glyph(face, ch));
        const digits = run(value.digits), unit = run(value.unit);
        if (!digits.every(Boolean) || !unit.every(Boolean)) return null;
        const image = tile(box);
        const gap = Math.max(3, Math.round(height * .2));
        // Reserve three digits even at 9 m. Use actual font metrics so the
        // unit stays anchored without scaling short distances into a wide km grid.
        const digit = this.glyph(face, '8');
        const digitWidth = Math.max(width(digits, 1), digit ? 3 * digit.advance / digit.size : 0);
        const natural = digitWidth * height * 1.25 + gap + width(unit, height * .62);
        const scale = Math.min(1, box.width / natural, box.height / height);
        const font = height * 1.25 * scale, small = height * .62 * scale;
        const right = (box.width - natural * scale) / 2 + digitWidth * font;
        const bottom = (box.height + height * scale) / 2 + font * .13;
        const color = dim ? gray : white;
        if (family === 'system') {
            const { Canvas } = require('./kit/canvas');
            const cv = new Canvas(box.width, box.height);
            cv.clear([0, 0, 0, 0]);
            const opts = { font: {300: 'light', 400: 'label', 500: 'bold'}[weight], literal: true };
            const ink = [color[0], color[1], color[2], 255];
            cv.text(value.digits, right, Math.round(bottom - font * .13), font, ink,
                Object.assign({ align: 'right' }, opts));
            cv.text(value.unit, right + gap * scale, Math.round(bottom - small * .13), small, ink, opts);
            image.rgba = Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.byteLength);
            return image;
        }
        stamp(image, digits, font, right - width(digits, font), Math.round(bottom - font * .13), color);
        stamp(image, unit, small, right + gap * scale, Math.round(bottom - small * .13), color);
        return image;
    }

    street(text, box, location) {
        if (typeof text !== 'string' || !['kr400', 'kr500', 'kr700'].includes(location.weight)) return null;
        const full = text.normalize('NFC').replace(/\s+/g, ' ').trim();
        const chars = Array.from(full).slice(0, location.maximum);
        const run = chars.map(c => this.glyph(location.weight, c));
        if (!run.length || !run.every(Boolean)) return null;
        // Keep the selected size for long names. Shorten the string instead.
        const size = Math.min(Number(location.size), box.height);
        if (width(run, size) > box.width) {
            const dots = this.glyph(location.weight, '…');
            if (!dots || width([dots], size) > box.width) return null;
            while (width(run, size) + width([dots], size) > box.width) run.pop();
            run.push(dots);
        }
        const image = tile(box);
        const top = Math.min(...run.map(g => Math.round(g.top * size / g.size)));
        const bottom = Math.max(...run.map(g => Math.round(g.top * size / g.size) + Math.round(g.h * size / g.size)));
        const baseline = Math.round((box.height - top - bottom) / 2);
        stamp(image, run, size, box.width - Math.ceil(width(run, size)), baseline, white);
        return image;
    }
}

module.exports = { HudText, formatDistance };
