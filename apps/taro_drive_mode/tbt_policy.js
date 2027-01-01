'use strict';

const { formatDistance } = require('./tbt_text');

function read(settings, name, original) {
    const v = settings && settings.get('hudTbt' + name);
    return v === undefined ? original : v;
}

function block(doc, settings, id, prefix, boxWidth) {
    const r = doc.blocks[id];
    const option = (suffix, fallback) => read(settings, prefix + suffix, fallback);
    const width = option('W', r.width), height = option('H', r.height);
    let x = option('X', r.x);
    if (r.anchor === 'top-right') x -= width;
    if (r.centerX && option('Center', r.centerX)) x += (boxWidth - width) / 2;
    return {
        x: Math.round(x), y: option('Y', r.y), width, height,
        visible: id === 'turnNow' || id === 'distanceNow' || option('Visible', r.visible), opacity: option('Opacity', r.opacity)
    };
}

// Exact display fixtures bypass the live 5 m rounding rule.
const templates = {
    km: { metres: 999900, formatted: { digits: '999.9', unit: 'km' } },
    m: { metres: 999, formatted: { digits: '999', unit: 'm' } }
};
function mockTemplate(settings, sample) {
    if (sample.live) return null;
    const key = settings.get('hudTbtTemplate');
    return key === 'km' || key === 'm' ? templates[key] : null;
}

function distanceOf(settings, sample) {
    if (sample.live) return sample.currentMetres;
    const template = mockTemplate(settings, sample);
    if (template) return template.metres;
    const value = settings.get('hudTbtPreset');
    return !value || value === 'json' ? sample.currentMetres : Number(value);
}

function planLayers(doc, sample, settings, boxWidth = doc.canvas.box.width) {
    const { styles, location } = doc;
    const template = mockTemplate(settings, sample);
    const plan = [];
    const get = (name, fallback) => read(settings, name, fallback);
    function add(id, rect, payload) {
        if (!rect.visible || !rect.opacity) return;
        const token = JSON.stringify([rect.width, rect.height, payload]);
        plan.push({ id, rect, token, payload });
    }
    function turn(id, tag, direction) {
        if (sample.live) {
            if (direction) add(id, block(doc, settings, id, tag), { direction,
                artwork: (id === 'turnNow' ? sample.artwork : sample.nextArtwork) || direction,
                exitNo: id === 'turnNow' ? sample.exitNo : sample.nextExit });
            return;
        }
        const icon = get('SampleIcon', 'json');
        if (id === 'turnNow' && ['over', 'under', 'tunnel'].includes(icon)) {
            return add(id, block(doc, settings, id, tag), { direction: icon, artwork: icon });
        }
        if (!direction || direction !== doc.sample[id === 'turnNow' ? 'current' : 'next']) return;
        add(id, block(doc, settings, id, tag), { direction });
    }
    function distance(id, tag, metres, defaultSize, gray) {
        const value = template ? template.formatted : formatDistance(metres);
        if (!value) return;
        add(id, block(doc, settings, id, tag), {
            formatted: value, size: get(tag + 'Size', defaultSize), gray,
            face: get('Face', 'din'), weight: Number(settings.get('hudBoxDin'))
        });
    }
    turn('turnNow', 'Turn', sample.current);
    distance('distanceNow', 'Now', distanceOf(settings, sample), styles.currentHeight, false);
    if (get('Next', true) && sample.next) {
        turn('turnNext', 'Arrow', sample.next);
        if (get('NextMode', 'both') === 'both')
            distance('distanceNext', 'NextDist', sample.nextMetres, styles.nextHeight, styles.nextGray);
    }
    const ids = ['roadOne', 'roadTwo'];
    const rows = ids.map((id, i) => {
        const prefix = 'Lane' + (i + 1);
        const rect = block(doc, settings, id, prefix, boxWidth);
        const row = sample.laneRows[i];
        if (!rect.visible || !rect.opacity || !row || !row.lanes.length) return null;
        const options = { Count: sample.live ? '0' : get('Count', '0'), Limit: get('Limit', 15) };
        for (const k of ['Fill', 'FillAlpha', 'Ink', 'InkAlpha', 'PriorityAlpha']) options[k] = get(prefix + k);
        return { rect, row, options };
    });
    rows.forEach((item, i) => {
        if (!item) return;
        const { row, options } = item;
        add(ids[i], item.rect, { row, options, rule: !i && !!rows[1] });
    });
    const street = block(doc, settings, 'street', 'Street');
    const maximum = get('StreetMax', location.maximum);
    const name = template ? '우회전 좌회전 유턴 초월이편한세상 뽀록이' :
        !sample.live && settings.get('hudBoxHangul') ? '테헤란로 (삼성역) · 올림픽대로' : sample.street;
    const text = Array.from((name || '').normalize('NFC').replace(/\s+/g, ' ').trim()).slice(0, maximum).join('');
    if (text) add('street', street, {
        text, size: get('StreetSize', Number(location.size)), weight: settings.get('hudBoxStreet')
    });
    return plan;
}

module.exports = { planLayers, distanceOf };
