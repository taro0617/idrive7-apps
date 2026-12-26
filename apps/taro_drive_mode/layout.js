'use strict';

// UI and saved settings use the top left of each visible area. The panel
// uses its entire viewport. The HUD has a smaller window in the target.
const layout = {
    // Y 672..675 extends below the 720px viewport. Preserve 1:1 and the
    // selected top-left anchor. The target clips the bottom at the edge.
    panel: { size: '1920x720', width: 51, height: 49 },
    hud: { size: '800x480', width: 128, window: { x: 120, y: 100, width: 560, height: 280 } },
};

function coordinate(settings, key) {
    const spec = settings.item(key);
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
    for (const key of ['clusterX', 'clusterY', 'hudX', 'hudY', 'hudThickness']) {
        const value = coordinate(settings, key);
        if (value !== settings.get(key)) settings.set(key, value, 'app');
    }
}

module.exports = { layout, coordinate, normalize };
