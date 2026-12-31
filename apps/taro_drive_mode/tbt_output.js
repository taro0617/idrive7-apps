'use strict';

// Only the parent HUD lifecycle owns a renderer connection. No new HUD socket,
// slot request, claim flags or guidance holds are introduced by mock data.
function frameAt(box, pixels, area, revision) {
    if (box.x < 0 || box.y < 0 || box.x + pixels.iw > area.width || box.y + pixels.ih > area.height)
        throw Error('Invalid TBT box');
    const place = { x: area.x + box.x, y: area.y + box.y, w: pixels.iw, h: pixels.ih, opacity: 1 };
    return { place, pixels, token: 'mock:' + revision };
}

function upload(strip, client, frame) {
    return strip.show(client, 'hud_box', frame.place, frame.pixels, frame.token);
}

module.exports = { frameAt, upload };
