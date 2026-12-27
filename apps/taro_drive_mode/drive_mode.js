'use strict';

const { layout } = require('./layout');

const modes = {
    efficient: [1, 'blue'], efficient_individual: [2, 'blue'],
    comfort: [1, 'red'], sport: [2, 'red'], sportplus: [3, 'red'], sport_individual: [3, 'red'],
};
// Only the three columns below the bar use these dimensions.
const normal = {
    engineSpacing: 117, steeringSpacing: 123, barGap: 13, // Former 17px interval, measured relative to the bar, not the legacy panel icon.
    iconGap: 16,
};
const compactIconHeight = 46;
const compactLabelHeight = 18; // Shared horizontal ink height at alpha >= 128.

function addModes(next, images, settings, engine, compact) {
    if (!engine) return;
    function setting(key, fallback) {
        const n = settings.get('cluster' + key);
        return Number.isInteger(n) ? n : fallback;
    }
    const delta = (part, axis) => settings.get('cluster' + part + axis) || 0;

    function component(part, mode, cx, top) {
        const prefix = part + ':';
        function place(slot, asset, x, y, w, h, opacity) {
            const key = 'mode_' + asset;
            next.set(prefix + slot + ':' + key, { asset: key, x, y, w, h, opacity });
        }
        function icon(name, height) {
            const src = images['mode_' + name];
            const w = Math.round(src.iw * height / src.ih);
            const ink = src.ink;
            return {
                w, h: height,
                mid: Math.round((ink.left + ink.right) * w / (2 * src.iw)),
                right: Math.round(ink.right * w / src.iw),
                bottom: Math.round(ink.bottom * height / src.ih),
                centerY: Math.round((ink.top + ink.bottom) * height / (2 * src.ih)),
            };
        }

        const label = mode + (compact ? '_horizontal' : '');
        const text = images['mode_' + label];
        const ink = text.ink;
        if (!compact) {
            cx += delta(part, 'X');
            top += delta(part, 'Y');
            const name = part.toLowerCase();
            // Keep both textures at native resolution. Anchor the visible
            // artwork so transparent margins do not change the gap.
            const pic = images['mode_' + name];
            const baseline = top + 48;
            const iconMid = Math.round((pic.ink.left + pic.ink.right) / 2);
            const labelMid = Math.floor((ink.left + ink.right) / 2);
            place('icon', name, cx - iconMid, baseline - pic.ink.bottom, pic.iw, pic.ih, 1);
            const labelY = baseline + setting('IconTextGap', normal.iconGap) - ink.top;
            place('label', label, cx - labelMid, labelY, text.iw, text.ih, 1);
            return;
        }

        const x = layout.map.x + delta(part, 'X');
        const y = layout.map.y + delta(part, 'Y');
        const pic = icon('engine', compactIconHeight);
        const source = images.mode_block;
        const width = setting('BlockWidth', source.iw);
        const scale = width / source.iw;
        const height = Math.round(source.ih * scale);
        // A pitch of 80 leaves one alpha=1 fringe pixel in common. Use
        // 81 at native width to separate even that pixel on these sources.
        const pitch = source.iw - setting('BlockOverlap', 5);
        const first = x + pic.right + 2 + delta('CompactBlock', 'X');
        const start = x + pic.right + 8 + setting('CompactTextX', 2);
        const labelTop = y + 10 + setting('CompactTextY', -4);
        const blockTop = y + 10 + compactLabelHeight + 3 + delta('CompactBlock', 'Y');
        const topEdge = Math.min(labelTop, blockTop + Math.round(source.ink.top * scale));
        const lowerEdge = Math.max(labelTop + compactLabelHeight, blockTop + Math.round(source.ink.bottom * scale));
        const center = Math.floor((topEdge + lowerEdge - 1) / 2);
        place('icon', 'engine', x, center - pic.centerY, pic.w, pic.h, 1);
        place('label', label, start - ink.left, labelTop - ink.top, text.iw, text.ih, 1);
        const style = modes[mode];
        for (let i = 0; i < 3; i++) {
            const active = i < style[0];
            place(i, active ? 'block_' + style[1] : 'block',
                first + Math.round(i * pitch * scale), blockTop, width, height, active ? 1 : 0.5);
        }
    }

    if (compact) return component('CompactMode', engine);
    const bar = next.get('bar');
    const x = bar.x + Math.floor(bar.w / 2) + delta('ModeGroup', 'X');
    const y = bar.y + bar.h + normal.barGap + delta('ModeGroup', 'Y');
    component('Engine', engine, x - normal.engineSpacing, y);
    // Fixed preview choices. Neither is inferred from FES.
    component('Suspension', 'sport', x, y);
    component('Steering', 'comfort', x + normal.steeringSpacing, y);
}

module.exports = { addModes };
