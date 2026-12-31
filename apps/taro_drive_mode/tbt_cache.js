'use strict';

const MAX_CACHE = 512 * 1024;

class BlockCache {
    constructor() {
        this.items = new Map();
        this.bytes = 0;
    }
    release(id) {
        const old = this.items.get(id);
        if (!old) return;
        this.bytes -= old.tile.rgba.length;
        this.items.delete(id);
    }
    clear() {
        this.items.clear();
        this.bytes = 0;
    }
    tile(id, token, draw) {
        const entry = this.items.get(id);
        if (entry && entry.token === token) return entry.tile;
        this.release(id);
        const image = draw();
        if (!image) return null;
        const n = image.rgba.length;
        if (n > MAX_CACHE) return image;
        while (this.bytes + n > MAX_CACHE) {
            // Keep the road text through distance/routing changes.
            const victim = Array.from(this.items.keys()).find(k => k !== 'street');
            if (!victim) return image;
            this.release(victim);
        }
        this.items.set(id, { tile: image, token });
        this.bytes += n;
        return image;
    }
}

module.exports = { MAX_CACHE, BlockCache };
