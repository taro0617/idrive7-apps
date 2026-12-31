'use strict';

// Optional read-only fallback. No registration, view changes or renderer ownership.
const service = 'de.bmw.infotainment.navigation.guiding.GuidanceRenderedContent';
const registered = 'registeredViews';
const instance = 'Main_Instance';
const success = result => result && (result.GenericListError === 0 || result.GenericListError === 'NO_ERROR');

function viewReader(signals, links) {
    let proxy, pending = false, stopped = false, next = 0, epoch = 0;
    function release() {
        epoch++;
        const old = proxy;
        proxy = null;
        if (old && links) links.release(old);
        else if (old && old.shutdown) Promise.resolve().then(() => old.shutdown()).catch(() => {});
    }
    async function read(reader, route) {
        const run = epoch;
        const fresh = () => !stopped && run === epoch && reader.revision === route && reader.needsView();
        const began = Date.now();
        if (pending || began < next || !fresh()) return;
        pending = true;
        next = began + 2000;
        try {
            if (!proxy) {
                // In an optional-interface build the Kit can omit the proxy.
                if (signals.loadConfig && !signals.loadConfig(service)) {
                    next = Date.now() + 30000;
                    return;
                }
                const open = () => signals.proxy(service, instance);
                proxy = await (links ? links.acquire(open) : open());
                if (!fresh()) return release();
            }
            if (!proxy || typeof proxy.getValue !== 'function') {
                next = Date.now() + 30000;
                return;
            }
            if (proxy.isAvailable && !proxy.isAvailable()) return;
            const views = await proxy.getValue(registered, 900);
            if (!fresh() || Date.now() - began > 2000) return;
            if (!Array.isArray(views) || views.length > 8) return reader.view(null, route);
            let match = null;
            for (const viewId of new Set(views)) {
                if (typeof viewId !== 'string' || !viewId.length || viewId.length > 128) return reader.view(null, route);
                const config = await signals.call(proxy, 'getViewConfig', { viewId }, 800);
                if (!fresh() || Date.now() - began > 2000) return;
                const target = config && config.viewConfig && config.viewConfig.targetUI;
                if (!success(config) || (target !== 3 && target !== 'HUD') ||
                    !Number.isInteger(config.configSequenceId)) continue;
                const reply = await signals.call(proxy, 'getViewContent', { viewId }, 800);
                if (!fresh() || Date.now() - began > 2000) return;
                const body = reply && reply.viewContent;
                const type = body && body.type && body.type.contentType;
                if (!success(reply) || !body || body.configSequenceId !== config.configSequenceId ||
                    (type !== 1 && type !== 'HIGH_GUIDING') ||
                    !Number.isInteger(body.ramsesSceneId) || body.ramsesSceneId <= 0) continue;
                const event = body.associatedEvent;
                if (!event || typeof event !== 'object') continue;
                if (match && JSON.stringify(event) !== JSON.stringify(match)) return reader.view(null, route);
                match = event;
            }
            if (fresh()) reader.view(match, route);
        } catch (_) {
            if (fresh()) {
                reader.view(null, route);
                next = Date.now() + 15000;
            }
            release();
        } finally { pending = false; }
    }
    return { read, reset: release, stop() { stopped = true; release(); } };
}

module.exports = { viewReader, service, registered, instance };
