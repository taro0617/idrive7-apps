'use strict';

// Plain schema projection shared by the Kit sheet and the local BENCH adapter.
module.exports = function sections(schema, target) {
    const hud = target === 'hud';
    const prefix = hud ? '[H] ' : '[C] ';
    // Gear axes have sheetSteps even when the entire feature menu is parked.
    const gearMenu = hud && schema.some(s => s.key === 'hudGearEnabled' && !s.hidden);
    const buckets = new Map();
    for (const item of schema) {
        const k = item.key;
        if (item.group === 'Gear Display' && !gearMenu) continue;
        const shared = /^clusterShift(Test|Auto|Manual|P|Start|Red|Flash|Interval)$/.test(k);
        if (!k.startsWith(target) && !shared) continue;
        if (k === 'clusterX' || k === 'clusterY' || /^clusterCamera.*Height$/.test(k)) continue;
        const tbt = hud && (k.startsWith('hudTbt') || k === 'hudBoxTbtPreview' || /^TBT - /.test(item.group));
        if (item.hidden && !tbt && !item.sheetSteps) continue;
        let name = item.group || 'Drive Mode';
        if (k === target) name = '';
        else if (tbt) name = 'TBT';
        else if (name === 'HUD Box') name = 'Box (P)';
        else if (/^hud(?:Mode|Comfort|[XY]$)/.test(k)) name = 'Drive Mode';
        if (!buckets.has(name)) buckets.set(name, []);
        buckets.get(name).push(item);
    }
    const order = ['', 'TBT', 'Drive Mode', 'Drive Logic', 'Gear Display', 'Shift Light', 'Speed Camera', 'Box (P)'];
    const result = [];
    for (const name of order.concat(Array.from(buckets.keys()).filter(k => !order.includes(k)))) {
        const fields = buckets.get(name);
        if (!fields) continue;
        function priority(field) {
            if (field.key === 'hudTbtEnabled') return 0;
            if (field.key === 'hudBoxTbtPreview' || /Enabled$/.test(field.key)) return 1;
            return field.type === 'bool' ? 2 : 3;
        }
        // Stable for equal priorities even on old V8.
        const blocks = [[], [], [], []];
        for (const field of fields) blocks[priority(field)].push(field);
        result.push({ title: name ? prefix + name : '', fields: [].concat.apply([], blocks) });
    }
    return result;
};
