'use strict';

// Native CID presentation only. The custom MAIN canvas and the background
// remain in the same application and share the same Kit Settings instance.
module.exports = function nativeMenu(ctx, drive) {
    const ui = ctx.ui, settings = ctx.settings;
    const pages = ctx.spec.screens.filter(s => s.kind === 'list');
    if (!pages.length) return;
    const rows = new Map();
    let active = null, stopped = false, queued = false;
    function allowed(name) {
        const get = key => settings.get(key) === true;
        switch (name) {
        case 'FLAP_OPEN':
        case 'FLAP_AUTO': return get('exhaustEnabled');
        case 'MAP_BACKGROUND_IMAGE':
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
            // Selected mode is independent of the ECU's hand-back acknowledgement.
            return item.flap === 'open' ? flap.requested : !flap.requested;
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
            if (!stopped && active && active !== 'FLAP') rows.get(active).forEach(row => update(row, false));
        }).catch(e => ctx.log.warn('RHMI menu refresh: ' + e.message));
    }
    const user = (key, v) => {
        if (settings.get(key) !== v) settings.set(key, v, 'user');
    };
    function activate(page, row, event) {
        if (stopped || active !== page.name || (ui.hasFocus && !ui.hasFocus(page.name))) return;
        const item = row.binding;
        if (!allowed(row.name)) return update(row, true);
        if (item.open) {
            // Some ID7 controllers also deliver scroll/edit actions on a menu row.
            const action = event && event.subType;
            if (action !== undefined && ([4, 5, 6, 8, 10].includes(Number(action)) ||
                /^(increase|decrease|toggleedit|currentvalue|abort|scroll)$/i.test(String(action).replace(/[ _-]/g, '')))) return;
            return ui.open(item.open);
        }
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
        if (item.key === 'exhaustEnabled') {
            rows.get(page.name).forEach(peer => update(peer, true));
            return;
        }
        update(row, true);
    }
    // ID7 selects the pane via the focused row's Preview property. The Kit
    // serializes image uploads and retains only the latest pending frame.
    let readPreview, currentImage;
    function preview(file) {
        if (stopped || active !== 'ROOT' || ui.id8 || !ui.image || file === currentImage) return;
        currentImage = file;
        if (!file) return;
        try {
            if (!readPreview) readPreview = require('./binary')('assets');
            ui.image('ROOT_PREVIEW', readPreview(file), 'Illustration').then(sent => {
                if (sent === false && currentImage === file) currentImage = null;
            }).catch(err => {
                if (currentImage === file) currentImage = null;
                ctx.log.warn('Menu preview: ' + err.message);
            });
        } catch (err) {
            currentImage = null;
            ctx.log.warn('Menu preview: ' + err.message);
        }
    }
    function show(name) {
        if (name === active || stopped) return;
        active = name;
        currentImage = null;
        if (!name) return;
        const group = rows.get(name);
        group.forEach(row => update(row, true));
        if (group.length && group[0].binding.preview) preview(group[0].binding.preview);
    }
    const visible = [];
    pages.forEach(page => {
        const group = [];
        rows.set(page.name, group);
        page.items.forEach(entry => {
            if (!entry[3]) return;
            const row = { label: entry[2], name: entry[1], binding: entry[3] };
            group.push(row);
            if (page.name === 'ROOT' && !ui.id8 && ui.comp) {
                const component = ui.comp(row.name);
                if (component && component.on) component.on('focus', event => {
                    if (event && event.value === true) preview(row.binding.preview);
                });
            }
            ui.onClick(row.name, event => activate(page, row, event));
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
    // FLAP takes a snapshot on entry. Only local clicks update its controls.
    settings.onChange(key => {
        if (active === 'FLAP' || key === 'exhaustEnabled' || key === 'exhaustFlap') return;
        refresh();
    });
    if (ctx.app) ctx.app.on('shutdown', () => {
        stopped = true;
        readPreview = null;
        active = null;
    });
};
