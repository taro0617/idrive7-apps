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

class TbtPreview {
    constructor() {
        this.text = new HudText();
        const db = this.text.data;
        const { doc, art, masks } = loadFixture(db);
        this.doc = doc;
        this.rows = new LaneRows(masks);
        this.cache = new BlockCache();
        this.state = new GuidanceState();
        this.begin('mock', Object.assign({}, doc.sample, { street: doc.location.text }));
        this.images = {};
        for (const name of Object.keys(art.layers)) {
            const layer = art.layers[name];
            const rgba = Buffer.from(layer.pixels, 'base64');
            if (rgba.length !== layer.width * layer.height * 4) throw Error('TBT asset: ' + name);
            this.images[name] = { iw: layer.width, ih: layer.height, rgba, x: layer.x, y: layer.y };
        }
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
        this.text.pages.clear();
        this.last = null;
        this.signature = null;
    }

    draw(part) {
        const { id, payload: p, rect } = part;
        if (p.direction) return fitArrow(this.images[p.artwork || id], rect);
        if (p.formatted) return this.text.distance(p.formatted, rect, p.size, p.weight, p.gray, p.face);
        if (p.row) return this.rows.draw(p.row, rect, p.options, p.rule);
        if (id === 'street') return this.text.street(p.text, rect, p);
        throw Error('Unknown TBT component ' + id);
    }

    compose(settings) {
        const sample = this.state.sample;
        if (!sample) return null;
        const plan = planLayers(this.doc, sample, settings);
        const signature = JSON.stringify(plan.map(p => [p.id, p.token, p.rect.x, p.rect.y, p.rect.opacity]));
        if (this.signature === signature) return this.last;
        const active = new Set(plan.map(part => part.id));
        for (const id of this.cache.items.keys()) if (!active.has(id)) this.cache.release(id);
        const box = this.doc.canvas.box;
        if (box.width !== 330 || box.height !== 170 || box.x !== 230 || box.y !== 80) throw Error('TBT viewport');
        this.last = !plan.length ? null : flatten(box, plan, part =>
            this.cache.tile(part.id, part.token, () => this.draw(part)));
        this.signature = signature;
        return this.last;
    }

    metres(settings) {
        return this.state.sample ? distanceOf(settings, this.state.sample) : null;
    }
}

module.exports = { TbtPreview };
