'use strict';

// The two BMW services publish the same CurrentLaneGuiding structure.
// Preserve road order. An unreadable row cannot be compacted into fewer lanes.
const arrows = [null, 'straight', 'left', 'slight_left', 'left', 'right',
    'slight_right', 'right', 'uturn_right', 'uturn_left'];
const turns = ['NONE', 'STRAIGHT_ON', 'LEFT', 'SLIGHT_LEFT', 'HARD_LEFT', 'RIGHT',
    'SLIGHT_RIGHT', 'HARD_RIGHT', 'UTURN_RIGHT', 'UTURN_LEFT'];
const markers = [null, 'SOLID', 'DASHED'];
const providers = ['NONE', 'CAR_PLAY', 'ANDROID_AUTO', 'CAR_LIFE', 'OTHER'];

function enumIndex(value, keys) {
    if (value && typeof value === 'object') value = value.name === undefined ? value.value : value.name;
    return Number.isInteger(value) && value >= 0 && value < keys.length ? value : keys.indexOf(value);
}

function arrowList(values) {
    if (!Array.isArray(values)) return [];
    const result = new Set();
    for (const value of values.slice(0, 10)) {
        const key = arrows[enumIndex(value, turns)];
        if (key) result.add(key);
    }
    return Array.from(result).sort();
}

const extras = ['NONE', 'ELLIPSIS', 'BUS', 'HOV', 'SCOOTER', 'BIKE', 'TOLL_ETC', 'TOLL_CASH', 'TOLL_ETC_CASH', 'BLOCKED'];
function cell(lane) {
    if (!lane || typeof lane !== 'object') return null;
    const info = enumIndex(lane.additionalLaneInfo, extras);
    if (info === 1 || info === 9) return { kind: info === 1 ? 'ellipsis' : 'blocked', follow: [], others: [] };
    const multiple = arrowList(lane.directionsToFollow);
    const follow = multiple.length ? multiple : arrowList([lane.directionToFollow]);
    const others = arrowList(lane.otherDirections).filter(key => !follow.includes(key));
    if (!follow.length && !others.length) return null;
    return { kind: lane.isHighlighted === true ? 'priority' : 'normal', follow, others };
}

function decodeRow(row) {
    if (!row || !Array.isArray(row.lanes) || !row.lanes.length || row.lanes.length > 32) return null;
    const lanes = row.lanes.map(cell);
    for (let i = 0; i < lanes.length; i++) if (!lanes[i]) return null;
    const index = row.recommendedCarPositionLaneIndex;
    const highlighted = lanes.filter(l => l.kind === 'priority');
    const preferred = Number.isInteger(index) && lanes[index];
    if (preferred && preferred.kind === 'priority' && preferred.follow.length) preferred.kind = 'best';
    else if (index === 255 && highlighted.length === 1 && highlighted[0].follow.length) {
        // Native route captures in the Korean reference use a single highlight
        // with no explicit recommended index. Only promote explicit route arrows.
        highlighted[0].kind = 'best';
        lanes.forEach((lane, i) => {
            if (lane.kind === 'normal' && Array.isArray(row.lanes[i].directionsToFollow) &&
                arrowList(row.lanes[i].directionsToFollow).length) lane.kind = 'priority';
        });
    }
    const lines = lanes.concat(null).map((_, i) => {
        const m = enumIndex(Array.isArray(row.laneMarkers) && row.laneMarkers[i], markers);
        return m === 1 ? 'solid' : m === 2 ? 'dashed' : 'none';
    });
    return { lanes, lines };
}

function decodeRows(value) {
    const result = [];
    if (value && Array.isArray(value.rows)) {
        for (const raw of value.rows.slice(0, 2)) {
            const row = decodeRow(raw);
            if (!row) break;
            result.push(row);
        }
    }
    return result;
}

// Provider selects a lane source only. Guidance activation has its own gate.
function providerName(value) { return providers[enumIndex(value, providers)] || null; }
module.exports = { turns, providerName, decodeRows };
