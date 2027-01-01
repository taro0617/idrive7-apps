'use strict';

// Native CID presentation only. The custom MAIN canvas and the background
// remain in the same application and share the same Kit Settings instance.
module.exports = function nativeMenu(ctx, drive) {
    const ui = ctx.ui, settings = ctx.settings;
    const pages = ctx.spec.screens.filter(s => s.name === 'ROOT');
    if (!pages.length) return;
    const rows = new Map();
    let active = null, stopped = false, queued = false;
    function allowed(name) {
        const get = key => settings.get(key) === true;
        switch (name) {
        case 'FLAP_OPEN':
        case 'FLAP_AUTO': return get('exhaustEnabled');
        case 'MAP_BACKGROUND': return get('clusterDetail');
        case 'MAP_AUTO': return get('clusterIcon');
        case 'H_COMFORT': return get('hudModeEnabled');
        case 'H_DISTANCE': return get('hudTbtEnabled') && get('hudTbtNext') && get('hudTbtArrowVisible');
        case 'H_NEXT':
        case 'H_LANES1':
        case 'H_LANES2':
        case 'H_LOCATION':
        case 'H_LIMIT': return get('hudTbtEnabled');
        default: return true;
        }
    }

    function value(row) {
        const item = row.binding;
        if (item.flap) {
            const flap = drive.exhaust;
            if (!allowed(row.name)) return false;
            // These choices show the accepted request. Feedback is separate.
            if (item.flap === 'open') return flap.requested;
            return !flap.requested && !flap.owner &&
                (flap.confirmed === 'OEM' || (!flap.pending && flap.message === 'OFF'));
        }
        const v = settings.get(item.key);
        if (row.name === 'H_NEXT') return v && settings.get('hudTbtArrowVisible');
        if (row.name === 'H_DISTANCE') return v && settings.get('hudTbtNextMode') === 'both';
        return v;
    }

    function update(row, force) {
        if (row.binding.open) return;
        const name = row.name;
        const enabled = allowed(name);
        const now = value(row);
        if (force || enabled !== row.enabled) {
            row.enabled = enabled;
            ui.enabled(name, enabled);
        }
        if (!force && row.last === now) return;
        row.last = now;
        if (row.binding.values) {
            const unit = row.name === 'SL_INTERVAL' ? ' ms' : '';
            ui.text(name, row.label + '  ' + now + unit);
        } else ui.checked(name, now === true);
    }
    function refresh() {
        if (stopped || !active || queued) return;
        queued = true;
        Promise.resolve().then(() => {
            queued = false;
            if (!stopped && active) rows.get(active).forEach(row => update(row, false));
        }).catch(e => ctx.log.warn('RHMI menu refresh: ' + e.message));
    }
    const user = (key, v) => {
        if (settings.get(key) !== v) settings.set(key, v, 'user');
    };
    function activate(page, row) {
        if (stopped || active !== page.name || (ui.hasFocus && !ui.hasFocus(page.name))) return;
        const item = row.binding;
        if (!allowed(row.name)) return update(row, true);
        if (item.open) return ui.open(item.open);
        if (item.flap) {
            const asked = item.flap === 'open';
            if (asked !== drive.exhaust.requested) drive.toggleExhaust();
            // Restore both native ticks even when the user taps the same choice.
            // Only the existing controller can change the requested mode.
            rows.get(page.name).forEach(peer => {
                if (peer.binding.flap) update(peer, true);
            });
            return;
        }
        if (item.values) {
            const index = (item.values.indexOf(value(row)) + 1) % item.values.length;
            user(item.key, item.values[index]);
            return update(row, false);
        }
        const on = !value(row);
        if (row.name === 'H_NEXT' && on) user('hudTbtArrowVisible', true);
        if (row.name === 'H_DISTANCE' && on) user('hudTbtNextMode', 'both');
        user(item.key, on);
        update(row, true);
    }
    function show(name) {
        if (name === active || stopped) return;
        active = name;
        if (!name) return;
        const group = rows.get(name);
        group.forEach(row => update(row, true));
    }
    const visible = [];
    pages.forEach(page => {
        const group = [];
        rows.set(page.name, group);
        page.items.forEach(entry => {
            if (!entry[3]) return;
            const row = { label: entry[2], name: entry[1], binding: entry[3] };
            group.push(row);
            ui.onClick(row.name, () => activate(page, row));
        });
    });
    function visibility(name, shown) {
        const i = visible.indexOf(name);
        if (i !== -1) visible.splice(i, 1);
        if (shown) visible.push(name);
        const top = visible[visible.length - 1];
        show(rows.has(top) ? top : null);
    }
    ui.onVisible(visibility);
    ctx.spec.screens.forEach(s => { if (ui.isVisible(s.name)) visibility(s.name, true); });
    settings.onChange(refresh);
    const previous = drive.exhaust.changeUI;
    drive.exhaust.changeUI = () => {
        if (previous) previous();
        if (active) refresh();
    };
    if (ctx.app) ctx.app.on('shutdown', () => {
        stopped = true;
        active = null;
        drive.exhaust.changeUI = previous;
    });
};
