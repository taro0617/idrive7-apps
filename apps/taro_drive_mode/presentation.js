'use strict';

const icons = Object.freeze({
    COMFORT: 'comfort', COMFORT_PLUS: 'comfort', COMFORT_INDIVIDUAL: 'comfort',
    ECO_PRO_EFFICIENT: 'eco', ECO_PRO_PLUS: 'eco', ECO_PRO_INDIVIDUAL: 'eco',
    SPORT_DYNAMIC: 'sport', SPORT_EXPERT: 'sport_plus', SPORT_INDIVIDUAL: 'sport_individual',
    PHEV_SPORT_STANDARD: 'sport', PHEV_SPORT_PLUS: 'sport_plus', PHEV_SPORT_INDIVIDUAL: 'sport_individual',
    PHEV_HYBRID_ECO: 'eco', PHEV_HYBRID_COMFORT: 'comfort',
});

function hudView(available, current, preview) {
    if (!available) return null;
    if (preview && preview !== 'off') return { preview };
    return current && current.quality === 'valid' ? { mode: current.name } : null;
}

function mapView(on, state, view, settings, lights) {
    const preview = on && settings.get('clusterShiftPreview') === true;
    const requested = on && (preview || settings.get('clusterDetail') === true);
    const idle = view.guidance !== 'Active';
    // Ignore an empty startup snapshot, even if guidance synchronizes first.
    const allowed = requested && idle && (preview || view.gear !== '--' || view.engine !== '--' || view.mode !== 'Unknown' || !!view.step);
    const compact = on && settings.get('clusterIcon') !== false &&
        (!requested || (!idle && settings.get('clusterAuto') !== false));
    const family = state && state.quality === 'valid' && icons[state.name];
    const engine = !family ? null : state.name === 'ECO_PRO_INDIVIDUAL' ? 'efficient_individual' :
        family === 'eco' ? 'efficient' : family === 'sport_plus' ? 'sportplus' : family;
    const value = allowed ? 'detail' : compact && engine ? 'compact' :
        on && lights.cameras && lights.cameras.get('cluster') ? 'camera' : null;
    return { value, engine };
}

module.exports = { hudView, mapView, icons };
