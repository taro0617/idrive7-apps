'use strict';

// Keep saved ON and Basic selections compatible with ambient HUD output.
function hudOutput(settings, view) {
    if (settings.get('hudMOnly') === true && view !== 'M') return 'off';
    const value = settings.get('hud');
    return value === 'basic' ? 'basic' : value === true ? 'on' : 'off';
}

// Count feature consumers, never screen visibility.
function demandFor(flags) {
    const gear = flags.detail || flags.record;
    return {
        VIEW: flags.view,
        FES: flags.outputs || flags.record,
        VI: gear || flags.logic || flags.position || flags.hudRpm,
        MD: gear || flags.logic || flags.hudRpm,
        PT: flags.record,
        MYCAR: flags.record,
        // Only Live needs manoeuvres. A parked preview reads route state to yield.
        NAV: flags.route || flags.camera || flags.tbt || flags.fixture,
        TBT: !!flags.tbt,
        LANES: !!flags.tbt,
        // Share route flags with MAP. A phone connection alone is never a route.
        CP: flags.route || !!flags.tbt,
        AA: flags.route || !!flags.tbt,
        SPEED: flags.camera, RPM: flags.rpm
    };
}

// Shared feeds follow feature ownership, never CID focus.
function requirements(ctx, live, starting, expanded, benchSample, cameras, nativeSignals, suppressNav, view) {
    const policy = hudOutput(ctx.settings, view);
    const enabled = (name) => name === 'hud' ? policy !== 'off' : ctx.settings.get(name) === true;
    const recording = live && enabled('signalCapture');
    const readCamera = (target) => enabled(target) && cameras.enabled(target);
    const needCamera = !suppressNav && live && !starting && (readCamera('hud') || readCamera('cluster'));
    for (const key of ['hud', 'cluster']) {
        const calibration = enabled(key + 'CameraPreview');
        cameras.note(key, suppressNav ? 'trace test' : !live || starting ? 'suspended' : !enabled(key) ? 'master off' :
            calibration ? 'preview' : cameras.enabled(key) ? 'listening' : 'disabled');
    }
    cameras.start(ctx.signals, nativeSignals, live && !suppressNav, needCamera);

    const hudRpm = live && enabled('hud') && enabled('hudShiftEnabled') && !enabled('hudShiftPreview');
    const hudLive = live && enabled('hud');
    const canPreview = live && (benchSample || hudLive);
    const hudLogic = (hudLive && enabled('hudDriveLogicEnabled')) ||
        (canPreview && benchSample && enabled('hudDriveLogicPreview'));
    const hudPosition = (hudLive && enabled('hudGearEnabled')) ||
        (canPreview && (enabled('hudGearPreview') || enabled('hudDriveLogicPreview')));
    const mapRpm = expanded && enabled('clusterShiftEnabled') && !enabled('clusterShiftPreview');
    const needRpm = (mapRpm || hudRpm) &&
        (enabled('clusterShiftAuto') || enabled('clusterShiftManual') || enabled('clusterShiftP'));
    cameras.note('rpm subscription', needRpm ? 'requested' : 'outputs or mode gates off / preview');

    return demandFor({
        view: live && !starting && (enabled('hudMOnly') || recording),
        detail: expanded, record: recording,
        outputs: live && ((enabled('hud') && enabled('hudModeEnabled')) || enabled('cluster')),
        route: !suppressNav && live && expanded && enabled('clusterAuto') && enabled('clusterIcon'),
        tbt: !suppressNav && !starting && hudLive && enabled('hudTbtEnabled'),
        fixture: !suppressNav && hudLive && enabled('hudBoxTbtPreview'),
        camera: needCamera, rpm: needRpm, logic: hudLogic,
        position: hudPosition || (hudLive && !benchSample && (enabled('hudBoxPreview') || enabled('hudBoxTbtPreview'))), hudRpm,
    });
}

module.exports = { demandFor, requirements, hudOutput };
