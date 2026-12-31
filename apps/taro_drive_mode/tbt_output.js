'use strict';

// Only the parent HUD lifecycle owns a renderer connection. No new HUD socket,
// slot request, claim flags or guidance holds are introduced by TBT.
function frameAt(box, pixels, area, revision) {
    if (box.x < 0 || box.y < 0 || box.x + pixels.iw > area.width || box.y + pixels.ih > area.height)
        throw Error('Invalid TBT box');
    const place = { x: area.x + box.x, y: area.y + box.y, w: pixels.iw, h: pixels.ih, opacity: 1 };
    return { place, pixels, token: 'tbt:' + revision };
}

function upload(strip, client, frame) {
    const layer = strip.layers.get('hud_box');
    const patch = frame.pixels.patch;
    if (patch && layer && layer.visible && layer.tbtRevision === patch.base &&
        ['x', 'y', 'w', 'h', 'opacity'].every(key => layer[key] === frame.place[key]) &&
        client.pixels(layer.ref, patch.rects, patch.data)) {
        layer.token = frame.token;
        layer.tbtRevision = frame.pixels.revision;
        return true;
    }
    if (!strip.show(client, 'hud_box', frame.place, frame.pixels, frame.token)) return false;
    strip.layers.get('hud_box').tbtRevision = frame.pixels.revision;
    return true;
}

module.exports = { frameAt, upload };
