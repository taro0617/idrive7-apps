'use strict';

// The application owns a parked fixture session. No timers, sockets, or screen ownership here.
const { HudText } = require('./tbt_text');
const { loadFixture, decodeSample } = require('./tbt_source');
const { GuidanceState } = require('./tbt_state');
const { BlockCache } = require('./tbt_cache');
const { LaneRows } = require('./tbt_lanes');
const { planLayers, distanceOf } = require('./tbt_policy');
const { flatten } = require('./tbt_composite');

function fitArrow(image, box) {
    if (!image) return null;
    const side = Math.min(box.width, box.height, image.iw);
    if (side === image.iw && side === image.ih) {
        return { iw: side, ih: side, rgba: image.rgba, x: Math.floor((box.width - side) / 2),
            y: Math.floor((box.height - side) / 2) };
    }
    const rgba = Buffer.alloc(side * side * 4);
    for (let y = 0; y < side; y++) {
        const offset = Math.floor((y + .5) * image.ih / side) * image.iw;
        for (let x = 0; x < side; x++) {
            const src = (offset + Math.floor((x + .5) * image.iw / side)) * 4;
            rgba.writeUInt32LE(image.rgba.readUInt32LE(src), (y * side + x) * 4);
        }
    }
    return { iw: side, ih: side, rgba, x: Math.floor((box.width - side) / 2), y: Math.floor((box.height - side) / 2) };
}

const digits = ['111101101101111', '010110010010111', '111001111100111', '111001111001111',
    '101101111001001', '111100111001111', '111100111101111', '111001001001001',
    '111101111101111', '111101111001111'].map(s => parseInt(s, 2));

class TbtPreview {
    constructor(live) {
        this.text = new HudText();
        const db = this.text.data;
        const { doc, art, draft, masks } = loadFixture(db, !!live);
        this.doc = doc;
        this.draft = draft;
        this.glyphs = new Map();
        this.circles = new Map();
        this.rows = new LaneRows(masks);
        this.cache = new BlockCache();
        this.state = new GuidanceState();
        if (live) {
            this.state.begin('live');
            this.updateLive(live);
        } else this.begin('mock', Object.assign({}, doc.sample, { street: doc.location.text }));
        this.images = {};
        const layers = art.layers;
        for (const name of Object.keys(layers)) {
            const layer = layers[name];
            if (layer.zipped) {
                this.images[name] = layer;
                continue;
            }
            const rgba = Buffer.from(layer.pixels, 'base64');
            if (rgba.length !== layer.width * layer.height * 4) throw Error('TBT asset: ' + name);
            this.images[name] = { iw: layer.width, ih: layer.height, rgba, x: layer.x, y: layer.y };
        }
    }

    updateLive(sample) {
        if (this.state.route === 'live') this.state.accept(this.state.epoch, sample);
    }

    begin(id, raw) {
        this.clear();
        const epoch = this.state.begin(id);
        this.state.accept(epoch, decodeSample(raw));
        return epoch;
    }

    clear() {
        this.state.stop();
        this.cache.clear();
        this.rows.masks.clear();
        this.circles.clear();
        this.glyphs.clear();
        this.text.pages.clear();
        this.last = null;
        this.signature = null;
    }

    circle(key, rect, exitNo) {
        if (!this.circles.has(key)) {
            const image = this.images[key];
            if (!image) return null;
            const bytes = require('zlib').inflateSync(Buffer.from(image.zipped, 'base64'));
            if (bytes.length !== 80 * 80 * 4) throw Error('TBT circle');
            if (this.circles.size === 4) this.circles.delete(this.circles.keys().next().value);
            this.circles.set(key, { iw: 80, ih: 80, rgba: bytes });
        }
        const tile = fitArrow(this.circles.get(key), rect);
        return this.number(tile, exitNo);
    }

    number(tile, exitNo) {
        if (!tile || !exitNo || tile.iw < 40) return tile;
        // Never write a number into a shared glyph.
        tile.rgba = Buffer.from(tile.rgba);
        // Small plain exit numerals. No font page or new sprite per exit.
        const chars = String(exitNo);
        const size = Math.max(1, Math.floor(tile.iw / 40));
        const x = Math.round((tile.iw - size * (chars.length * 4 - 1)) / 2);
        const y = Math.round(tile.ih * 37 / 80 - 2.5 * size);
        for (let col = 0; col < chars.length; col++) {
            const bits = digits[Number(chars[col])];
            for (let i = 0; i < 15; i++) {
                if (!(bits & (1 << (14 - i)))) continue;
                for (let j = 0; j < size; j++) {
                    const offset = x + (col * 4 + i % 3) * size + (y + Math.floor(i / 3) * size + j) * tile.iw;
                    tile.rgba.fill(255, offset * 4, (offset + size) * 4);
                }
            }
        }
        return tile;
    }

    // Live and stationary preview both resolve private art by manoeuvre,
    // never by the position of an entry in the event list.
    draftIcon(id, name) {
        if (!this.draft || !name) return null;
        const key = (id === 'turnNow' ? 'A:' : 'B:') + name;
        if (this.glyphs.has(key)) return this.glyphs.get(key);
        const tile = this.draft[key];
        if (!Array.isArray(tile) || !Number.isInteger(tile[0]) || tile[0] < 1 || tile[0] > 160 ||
            typeof tile[1] !== 'string' || tile[1].length > 140000) return null;
        const n = tile[0], rgba = Buffer.from(tile[1], 'base64');
        if (rgba.length !== 4 * n * n) return null;
        const image = { iw: n, ih: n, rgba };
        if (this.glyphs.size === 6) this.glyphs.delete(this.glyphs.keys().next().value);
        this.glyphs.set(key, image);
        return image;
    }

    draw(part) {
        const { id, payload: p, rect } = part;
        if (p.direction) {
            const key = p.artwork || String(p.direction).toUpperCase();
            const personal = this.draftIcon(id, key);
            if (personal) return this.number(fitArrow(personal, rect), p.exitNo);
            if (key.indexOf('CIRCLE_') === 0) return this.circle(key, rect, p.exitNo);
        }
        if (p.direction) return fitArrow(this.images[p.artwork] || this.images[p.direction] ||
            (!p.artwork && this.images[id]), rect);
        if (p.formatted) return this.text.distance(p.formatted, rect, p.size, p.weight, p.gray, p.face);
        if (p.row) return this.rows.draw(p.row, rect, p.options, p.rule);
        if (id === 'street') return this.text.street(p.text, rect, p);
        throw Error('Unknown TBT component ' + id);
    }

    compose(settings, box) {
        const sample = this.state.sample;
        if (!sample) return null;
        box = box || this.doc.canvas.box;
        const plan = planLayers(this.doc, sample, settings, box.width);
        if (this.last && (this.last.iw !== box.width || this.last.ih !== box.height)) {
            this.last = null;
            this.signature = null;
        }
        const signature = JSON.stringify(plan.map(p => [p.id, p.token, p.rect.x, p.rect.y, p.rect.opacity]));
        if (this.signature === signature) return this.last;
        const active = new Set(plan.map(part => part.id));
        for (const id of this.cache.items.keys()) if (!active.has(id)) this.cache.release(id);
        this.last = !plan.length ? null : flatten(box, plan, part =>
            this.cache.tile(part.id, part.token, () => this.draw(part)), this.last);
        this.signature = signature;
        return this.last;
    }

    metres(settings) {
        return this.state.sample ? distanceOf(settings, this.state.sample) : null;
    }
}

module.exports = { TbtPreview };
