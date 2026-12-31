'use strict';

const { raw } = require('./gearbox');

function summary(model, specs, lights, panel, hudLight, cameras) {
    function updateCheck(view) {
        const rows = [];
        rows.push(['Shift raw / RPM / program', [model.rawRpm, lights.rpm, lights.mode].map((v) => v == null ? '?' : String(v)).join(' / ')]);
        rows.push(['Shift / MAP / HUD', [lights.reason, panel.value, hudLight()].map((v) => v == null ? '-' : String(v)).join(' / ')]);
        rows.push(['Camera list / Dart', [cameras.reasons.list, cameras.reasons.dart].map((v) => v || '--').join(' / ')]);
        rows.push(['Limit / speed km/h / m', [cameras.live && cameras.live.limit, cameras.speed,
            cameras.live && cameras.live.distance].map((v) => v == null ? '--' : Math.round(v)).join(' / ')]);
        rows.push(['Guidance / BMW', view.guidance + '   ' + (view.native === undefined ? '?' : String(view.native))]);
        rows.push(['Last camera icon ID', cameras.lastCameraIcon || '--']);
        rows.push(['Gear   /   Program + DL', view.gear + '   /   ' + (view.shift || '--')]);
        const actual = model.VI.fields[0], backup = model.VI.fields[1];
        const vi = (f, key) => f.live && f.sample ? raw(f.sample[key]) : 'No sample';
        rows.push(['VI stage / gear / selection', [vi(actual, 'statusActualStageDrive'),
            vi(actual, 'statusActualGearDrive'), vi(backup, 'statusGearSelectionDrive')].join(' / ')]);
        rows.push(['Lever gate / display', (view.selector === undefined ? 'No field' : view.selector || '?') + ' / ' +
            (view.mode === 'Paddle' ? 'Paddle' : view.mode)]);
        rows.push([view.engineLabel + ' / STEERING / SUSPENSION',
            [view.engine, view.steering, view.suspension].join('   /   ')]);
        specs.forEach((def) => {
            const svc = model[def.id];
            const status = svc.fields.map((r) => r.status + ' / ' + (r.sync || '-')).join('    ');
            rows.push([def.id + '    ' + svc.availability, status]);
        });
        model.cluster = { mode: view.mode, position: view.position, rows };
    }

    return updateCheck;
}

module.exports = { summary };
