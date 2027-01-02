'use strict';

// Legacy panel geometry remains solely for validating saved settings.
const layout = {
    // Y 672..675 extends below the 720px viewport. Preserve 1:1 and the
    // selected top-left anchor. The target clips the bottom at the edge.
    panel: { size: '1920x720', width: 51, height: 49 },
    // MAP local pixels. The compact tile is outside the detail safe area by design.
    map: { size: '1088x480', viewportWidth: 1088, x: 309, y: 411, width: 51, height: 49,
        safe: { x: 286, y: 72, width: 504, height: 368 } },
    hud: { size: '800x480', width: 36, height: 4, window: { x: 120, y: 100, width: 560, height: 280 } },
};

const modeTuning = ['clusterIconTextGap', 'clusterCompactTextX', 'clusterCompactTextY',
    'clusterCompactBlockX', 'clusterCompactBlockY', 'clusterBlockOverlap', 'clusterBlockWidth'];
const modeOffsets = modeTuning.concat(['clusterGearNumberOffsetX', 'clusterGearModeOffsetX', 'clusterLogicOffsetX',
    'clusterBackgroundX', 'clusterBackgroundY', 'clusterBackgroundWidth',
    'clusterBackgroundHeight', 'clusterBackgroundOpacity',
    'clusterBackgroundV2X', 'clusterBackgroundV2Y', 'clusterBackgroundV2Width',
    'clusterBackgroundV2Height', 'clusterBackgroundV2Opacity', 'clusterExhaustX', 'clusterExhaustY', 'clusterExhaustWidth',
    'clusterCompactModeX', 'clusterCompactModeY']);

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
    if (Number.isInteger(spec.origin)) return spec.steps.includes(n) ? n : spec.origin;
    if (key === 'hudX' && n >= 150 && n <= 200) n -= layout.hud.window.x;
    if (key === 'hudY' && n >= 300 && n <= 350) n -= layout.hud.window.y;
    return n >= spec.steps[0] && n <= spec.steps[spec.steps.length - 1] ? n : spec.default;
}

// A 0.1.2 settings file can contain coordinates in the former upper strip.
// Repair each invalid axis independently. Leave the user's two switches alone.
function normalize(settings, legacyOnly) {
    for (const key of ['clusterX', 'clusterY', 'hudX', 'hudY'].concat(modeOffsets)) {
        if (legacyOnly && modeOffsets.includes(key) && /[XY]$/.test(key) && Number.isSafeInteger(settings.get(key))) continue;
        const value = coordinate(settings, key);
        if (value !== settings.get(key)) settings.set(key, value, 'app');
    }
}

// Only a production MAP target advertises id7/id8 in the renderer hello.
// The 65% apparent-size observation is a display calibration, not a saved
// setting migration. BENCH and unknown backends retain the image's 1:1 size.
function mapShiftLayout(settings, image, backend) {
    const vehicle = backend === 'id7' || backend === 'id8';
    const requested = settings.get('clusterShiftScale') / (vehicle ? 65 : 100);
    const scale = Math.min(requested, layout.map.viewportWidth / image.iw);
    const w = Math.round(image.iw * scale), h = Math.round(image.ih * scale);
    const cx = settings.get('clusterShiftX'), cy = settings.get('clusterShiftY');
    // Keep all segments in the MAP texture and one row clear of the gear (157).
    const x = Math.max(0, Math.min(layout.map.viewportWidth - w, cx - Math.round(w / 2)));
    const y = Math.max(0, Math.min(156 - h, cy - Math.round(h / 2)));
    return { x, y, w, h, opacity: 1 };
}

module.exports = { layout, coordinate, normalize, modeOffsets, mapShiftLayout };
