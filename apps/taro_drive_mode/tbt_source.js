'use strict';

// Local file transport. No Signal subscription or route decision in this adapter.
function loadFixture(db, live) {
    const doc = db.json('preview.json');
    const art = live ? { layers: db.json('live.json') } : db.json('mock.json');
    if (doc.schema !== 'taro.hud.tbt' || doc.version !== 3 ||
        doc.canvas.origin !== 'box-top-left' || doc.canvas.unit !== 'px') throw Error('TBT preset');
    return { doc, art, masks: db.json('lanes.json') };
}

function decodeSample(sample) {
    if (!sample || typeof sample !== 'object') return null;
    return {
        current: sample.current, next: sample.next, currentMetres: sample.currentMetres,
        nextMetres: sample.nextMetres, laneRows: sample.laneRows || [], street: sample.street
    };
}

module.exports = { loadFixture, decodeSample };
