'use strict';

const { rows, label } = require('./setup');
const tabs = ['Drive Mode', 'Sport Individual', 'Drivelogic'];
const groups = { engine: 'Engine', steering: 'Steering', suspension: 'Suspension' };
const ink = '#f1f6fb', muted = '#a0b2c4', blue = '#50c5ff', green = '#6de4bd', amber = '#ffc476';

function draw(cv, model, controls) {
    const { page, values, last, reading, services } = model;
    const busy = !!(last && last.pending);
    const text = (str, x, y, size, color, align) => cv.text(str, x, y, size, color, { align: align || 'left', literal: true });
    function button(x, y, w, h, str, key, run, selected, size) {
        cv.roundRect(x, y, w, h, 9, selected ? '#0e4665' : run ? '#1a293b' : '#111b27');
        if (selected) {
            cv.fillRect(x + 1, y + 13, 6, h - 26, blue);
            cv.circle(x + 26, y + h / 2, 6, blue);
        }
        text(str, x + w / 2, y + h / 2 + 11, size || 32, selected ? ink : run ? '#deebf5' : '#7f92a6', 'center');
        if (run) cv.target(x, y, w, h, run, key, 9);
    }
    function choices(key, y, x, available, height, offset, count, program) {
        const width = Math.floor((available - 16 * (count - 1)) / count);
        const selected = !program || values.program === program;
        rows[key].slice(offset, offset + count).forEach(([value, name], i) => {
            const id = (program || key) + '-' + value;
            const run = selected && !busy ? () => controls.press(key, value, program) : null;
            button(x + (width + 16) * i, y, width, height, program ? program + value : name,
                id, run, selected && values[key] === value, program ? 42 : 32);
        });
    }

    cv.clear('#080f19');
    // Keep the first 38 px clear for the Kit's full-screen title strip.
    const nav = [48, 366, 785];
    const widths = [302, 403, 314];
    tabs.forEach((title, i) => {
        const x = nav[i], w = widths[i];
        text(title, x + 8, 90, 35, i === page ? ink : muted);
        if (page === i) cv.fillRect(x + 8, 108, w - 35, 5, blue);
        cv.target(x, 40, w, 78, () => controls.page(i), 'page-' + i, 8);
    });
    button(1320, 48, 231, 64, reading ? 'Reading...' : 'Refresh', 'refresh',
        reading ? null : controls.refresh, false, 28);
    cv.fillRect(52, 120, 1496, 2, '#2c4054');
    const mode = label('mode', values.mode);
    const provider = (key, fields) => {
        if (services[key] !== 'Online') return services[key] || 'Connecting';
        const failed = fields.find(field => services[field]);
        return failed ? failed.toUpperCase() + ' / ' + services[failed] : 'Online';
    };
    if (page === 0) {
        text('Current mode', 55, 179, 30, muted);
        text(mode, 300, 179, 35, blue);
        text(provider('fes', ['mode']), 1545, 179, 26, muted, 'right');
        choices('mode', 207, 54, 1492, 105, 0, 3);
        choices('mode', 328, 54, 1492, 105, 3, 3);
    } else if (page === 1) {
        Object.keys(groups).forEach((key, i) => {
            const y = 139 + i * 104;
            text(groups[key], 55, y + 38, 32, ink);
            text(label(key, values[key]), 56, y + 75, 24, blue);
            choices(key, y, 445, 1100, 86, 0, rows[key].length);
        });
    } else {
        const stage = values.logic || '--';
        const active = values.program;
        text('Gearbox', 55, 178, 29, muted);
        text((active || values.position || '--') + '    /    DL ' + stage, 245, 178, 33, blue);
        text('M control   ' + (values.control || '--'), 1000, 178, 28, muted);
        text(provider('md', ['gearbox', 'control']), 1545, 178, 26, muted, 'right');
        ['D', 'S'].forEach((program, i) => {
            const y = 203 + i * 119;
            text(i ? 'Sequential' : 'Drive', 56, y + 61, 35, program === active ? ink : muted);
            choices('logic', y, 445, 1100, 101, 0, 3, program);
        });
    }
    cv.fillRect(52, 452, 1496, 2, '#243547');
    if (last) {
        text(last.name, 55, 498, 27, ink);
        text(last.reply, 685, 498, 26, last.error ? amber : muted);
        text(last.observed ? 'Target observed' : last.expired ? 'No matching value' : last.error ? 'Not confirmed' : 'Awaiting feedback',
            1545, 498, 28, last.observed ? green : amber, 'right');
    } else {
        const hint = page === 2 ? (services.vi !== 'Online' ? 'Waiting for gearbox position.  /  VI: ' + (services.vi || 'Connecting') :
            !values.program ? 'Waiting for a confirmed D or S program.' :
            'Stage only. D and S follow the gear selector.') :
            page === 1 ? 'Individual settings   /   Active mode: ' + mode + '   /   ' + provider('fes', ['strategy', 'dynamics']) : 'Select a mode to request a change.';
        text(hint, 55, 498, 28, muted);
    }
    return cv;
}
module.exports = { draw };
