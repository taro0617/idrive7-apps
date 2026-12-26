'use strict';

const { Widget } = require('./widget');
const { layout, coordinate } = require('./layout');
const { icons } = require('./panel');

// Most frequent fully opaque RGB in the original Eco and Sport tiles.
// A 1x1 straight-alpha texel fills the image quad at the requested size.
class Hud extends Widget {
    constructor(log, settings) {
        super('hud', log, settings);
        this.iw = this.ih = 1;
        this.cache = new Map();
    }

    visual(name) {
        let color;
        switch (icons[name]) {
        case 'eco': color = '00a6e8ff'; break;
        case 'sport':
        case 'sport_plus':
        case 'sport_individual': color = 'd51000ff'; break;
        default: return null;
        }
        if (!this.cache.has(color)) this.cache.set(color, Buffer.from(color, 'hex'));
        return color;
    }

    // cluster-render expects target pixels. Both image() and set() go
    // through these accessors, always starting from the saved local values.
    x() { return layout.hud.window.x + super.x(); }
    y() { return layout.hud.window.y + super.y(); }
    height() { return coordinate(this.settings, 'hudThickness'); }
}

module.exports = { Hud };
