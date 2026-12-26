'use strict';

const { Canvas } = require('./kit/canvas');

// Destination coordinates are local to each target. The atlas is a crop in the
// current mode's transparent source tile, before scaling. No OEM art is loaded.
const tiles = {
    hud: { width: 196, height: 38, font: 25 },
};

const layout = {
    hud: {
        size: '800x480', x: 470, y: 135, width: 196, height: 38, scale: 1,
        tile: tiles.hud, atlas: { x: 0, y: 0, width: 196, height: 38 },
        opacity: 1, layer: 'ambient', z: -1000, visible: true,
        bounds: [120, 100, 680, 235],
    },
    // The panel icon stays in the strip below the camera, in panel pixels.
    panel: {
        size: '1920x720', x: 829, y: 122, visible: true,
        bounds: [720, 110, 1200, 200],
    },
};

function placement(box) {
    const a = box.atlas;
    const w = Math.round(box.width * box.scale);
    const h = Math.round(box.height * box.scale);
    const [left, top, right, bottom] = box.bounds;
    if (!box.visible || !Number.isFinite(box.scale) || ![box.x, box.y, box.width, box.height, w, h, a.x, a.y, a.width, a.height, box.z].every(Number.isInteger) ||
        !(box.opacity > 0 && box.opacity <= 1) || !['ambient', 'content'].includes(box.layer) || box.z < -1000 || box.z > 0 ||
        w <= 0 || h <= 0 || box.x < left || box.y < top || box.x + w > right || box.y + h > bottom ||
        a.x < 0 || a.y < 0 || a.width <= 0 || a.height <= 0 ||
        a.x + a.width > box.tile.width || a.y + a.height > box.tile.height) return null;
    return Object.assign({}, box, { w, h });
}

function texture(placement, value) {
    const box = placement.tile;
    const cv = new Canvas(box.width, box.height);
    const opts = { font: 'bold', align: 'center', literal: true };
    const size = Math.min(box.font, Math.floor((box.width - 8) * box.font / cv.textWidth(value, box.font, opts)));
    cv.text(value, box.width / 2, Math.round(box.height / 2 + size * 0.34), size, '#f4f6f8', opts);
    const pixels = Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.byteLength);
    const a = placement.atlas;
    if (a.width === box.width && a.height === box.height) return pixels;
    const crop = Buffer.alloc(a.width * a.height * 4);
    for (let row = 0; row < a.height; row++) {
        const offset = ((row + a.y) * box.width + a.x) * 4;
        pixels.copy(crop, row * a.width * 4, offset, offset + a.width * 4);
    }
    return crop;
}

module.exports = { layout, placement, texture };
