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

function stamp(image, glyphs, size, x, baseline, color, gap = 0) {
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
                    const alpha = scale === 1 ? glyph.mask[j * w + i] : coverage(glyph, i, j, w, h);
                    if (alpha <= image.rgba[at + 3]) continue;
                    image.rgba[at] = color[0];
                    image.rgba[at + 1] = color[1];
                    image.rgba[at + 2] = color[2];
                    image.rgba[at + 3] = alpha;
                }
            }
        }
        pen += glyph.advance * scale + gap;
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

    glyph(face, ch, pixels) {
        const code = ch.codePointAt(0);
        if (!this.faces[face] || code > 65535) return null;
        this.selectFace(face);
        const page = ('0' + (pixels || (code >> 8)).toString(16)).slice(-2).toUpperCase();
        const key = face + page;
        if (!this.pages.has(key)) {
            const encoded = this.readPage(face + '.json', page);
            if (!encoded) return null;
            const decoded = pageGlyphs(zlib.inflateSync(Buffer.from(encoded, 'base64')));
            for (const g of decoded.values()) g.size = pixels || this.faces[face].size;
            if (this.pages.size === 6) this.pages.delete(this.pages.keys().next().value);
            this.pages.set(key, decoded);
        }
        return this.pages.get(key).get(code);
    }

    distance(metres, box, height, weight, dim, family) {
        const value = typeof metres === 'number' ? formatDistance(metres) : metres;
        if (!value || ![300, 400, 500].includes(weight)) return null;
        const face = 'din' + weight;
        const image = tile(box);
        const color = dim ? gray : white;
        const run = (text, px) => Array.from(text, ch => this.glyph(face, ch, px));
        if (family === 'system') {
            const digits = run(value.digits, 25), unit = run(value.unit, 25);
            if (!digits.every(Boolean) || !unit.every(Boolean)) return null;
            const gap = Math.max(3, Math.round(height * .2));
            // Reserve three digits even at 9 m. Use actual font metrics so the
            // unit stays anchored without scaling short distances into a wide km grid.
            const digit = this.glyph(face, '8', 25);
            const digitWidth = Math.max(width(digits, 1), digit ? 3 * digit.advance / digit.size : 0);
            const natural = digitWidth * height * 1.25 + gap + width(unit, height * .62);
            const scale = Math.min(1, box.width / natural, box.height / height);
            const font = height * 1.25 * scale, small = height * .62 * scale;
            const right = (box.width - natural * scale) / 2 + digitWidth * font;
            const bottom = (box.height + height * scale) / 2 + font * .13;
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
        // Use the nearest original HUD face and scale from its metrics.
        // The native presets still go through stamp's direct mask path.
        const native = height <= 21 ? 18 : 25;
        const digits = run(value.digits, native), unit = run(value.unit, Math.round(native * .6));
        if (!digits.every(Boolean) || !unit.every(Boolean)) return null;
        const reserve = Math.max(width(digits, 1), 3 * this.glyph(face, '8', native).advance / native);
        const gap = Math.max(3, Math.round(height * .2));
        const small = Math.round(height * .6);
        const required = reserve * height + gap + width(unit, small);
        const bounds = digits.concat(unit).map((g, i) => {
            const ratio = (i < digits.length ? height : small) / g.size;
            const top = Math.round(g.top * ratio);
            return [top, top + Math.round(g.h * ratio)];
        });
        const top = Math.min(...bounds.map(b => b[0]));
        const bottom = Math.max(...bounds.map(b => b[1]));
        const fit = Math.min(1, box.width / required, box.height / (bottom - top));
        const baseline = Math.round((box.height - (top + bottom) * fit) / 2);
        const right = Math.floor((box.width - required * fit) / 2) + reserve * height * fit;
        stamp(image, digits, height * fit, right - width(digits, height * fit), baseline, color);
        stamp(image, unit, small * fit, right + gap * fit, baseline, color);
        return image;
    }

    street(text, box, location) {
        if (typeof text !== 'string' || !['kr400', 'kr500', 'kr700'].includes(location.weight)) return null;
        const full = text.normalize('NFC').replace(/\s+/g, ' ').trim();
        const chars = Array.from(full).slice(0, location.maximum);
        const run = chars.map(c => this.glyph(location.weight, c));
        if (!run.length || !run.every(Boolean)) return null;
        // Keep the selected size for long names. Shorten the string instead.
        const size = Number(location.size);
        // Measure both the advance and the ink: a hinted glyph can extend
        // past its advance by one pixel. Do not add tracking after the last glyph.
        const gap = 1;
        const span = (px = size) => {
            let pen = 0, edge = 0;
            for (const g of run) {
                const scale = px / g.size;
                edge = Math.max(edge, Math.round(pen + g.left * scale) + Math.round(g.w * scale));
                pen += g.advance * scale + gap;
            }
            return Math.max(edge, Math.ceil(pen - gap));
        };
        if (span() > box.width) {
            const dots = this.glyph(location.weight, '…');
            if (!dots) return null;
            while (run.length) {
                run[run.length - 1] = dots;
                if (span() <= box.width) break;
                run.pop();
            }
            if (!run.length) return null;
        }
        const image = tile(box);
        const top = Math.min(...run.map(g => Math.round(g.top * size / g.size)));
        const bottom = Math.max(...run.map(g => Math.round(g.top * size / g.size) + Math.round(g.h * size / g.size)));
        const fitted = size * Math.min(1, box.height / (bottom - top));
        const baseline = Math.round((box.height - (top + bottom) * fitted / size) / 2);
        stamp(image, run, fitted, box.width - span(fitted), baseline, white, gap);
        return image;
    }
}

module.exports = { HudText, formatDistance };
