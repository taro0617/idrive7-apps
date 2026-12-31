'use strict';

// Control messages never depend on an arrow, distance or location being present.
class GuidanceState {
    constructor() { this.stop(); }
    stop() {
        this.epoch = (this.epoch || 0) + 1;
        this.route = null;
        this.sample = null;
    }
    begin(id) {
        this.stop();
        this.route = id;
        return this.epoch;
    }
    accept(epoch, data) {
        if (this.route === null || this.epoch !== epoch || !data) return false;
        this.sample = data;
        return true;
    }
}

module.exports = { GuidanceState };
