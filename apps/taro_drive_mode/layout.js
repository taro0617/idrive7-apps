'use strict';

// Legacy panel geometry remains solely for validating saved settings.
const layout = {
    // Y 672..675 extends below the 720px viewport. Preserve 1:1 and the
    // selected top-left anchor. The target clips the bottom at the edge.
    panel: { size: '1920x720', width: 51, height: 49 },
    // MAP local pixels. The compact tile is outside the detail safe area by design.
    map: { size: '1088x480', x: 309, y: 411, width: 51, height: 49,
        safe: { x: 286, y: 72, width: 504, height: 368 } },
    hud: { size: '800x480', width: 128, window: { x: 120, y: 100, width: 560, height: 280 } },
};

const parts = ['GearGroup', 'GearMode', 'GearNumber', 'Drivelogic', 'BottomBar'];
const gapDefaults = {
    autoGearDigitGap: 12, autoDriveLogicGap: 6, manualDriveLogicGap: 4, driveLogicSegmentGap: 2,
};
const gearTuning = ['clusterAutoDigitX', 'clusterAutoDigitY', 'clusterAutoDigitHeight', 'clusterLogicWidth',
    'clusterLogic3Y', 'clusterLogic2Y', 'clusterLogic1Y'];
const modeTuning = ['clusterIconTextGap', 'clusterCompactTextX', 'clusterCompactTextY',
    'clusterCompactBlockX', 'clusterCompactBlockY', 'clusterBlockOverlap', 'clusterBlockWidth'];
const offsets = Object.keys(gapDefaults).concat(gearTuning);
const modeOffsets = modeTuning.concat(['clusterBackgroundX', 'clusterBackgroundY', 'clusterBackgroundWidth',
    'clusterBackgroundHeight', 'clusterBackgroundOpacity', 'clusterExhaustX', 'clusterExhaustY', 'clusterExhaustWidth']);
for (const part of ['ModeGroup', 'Engine', 'Steering', 'Suspension', 'CompactMode']) {
    modeOffsets.push('cluster' + part + 'X', 'cluster' + part + 'Y');
}
parts.forEach((part) => offsets.push('cluster' + part + 'X', 'cluster' + part + 'Y'));

function coordinate(settings, key) {
    const spec = settings.item(key);
    // A source-manifest consumer can load the compact range directly.
    if (spec.stepRange && (!spec.steps || !spec.steps.length)) {
        const start = spec.stepRange[0], end = spec.stepRange[1];
        spec.steps = Array.from({ length: end - start + 1 }, (v, i) => start + i);
    }
    let n = settings.get(key);
    if (!Number.isInteger(n)) return spec.default;
    // 0.1.3 stored absolute pixels. Old and new ranges are disjoint on
    // each axis, so even a partially migrated file is safe to read again.
    if (key === 'hudX' && n >= 150 && n <= 200) n -= layout.hud.window.x;
    if (key === 'hudY' && n >= 300 && n <= 350) n -= layout.hud.window.y;
    return n >= spec.steps[0] && n <= spec.steps[spec.steps.length - 1] ? n : spec.default;
}

// A 0.1.2 settings file can contain coordinates in the former upper strip.
// Repair each invalid axis independently. Leave the user's two switches alone.
function normalize(settings) {
    for (const key of ['clusterX', 'clusterY', 'hudX', 'hudY', 'hudThickness'].concat(offsets, modeOffsets)) {
        const value = coordinate(settings, key);
        if (value !== settings.get(key)) settings.set(key, value, 'app');
    }
}

module.exports = { layout, coordinate, normalize, offsets, modeOffsets, gapDefaults };
