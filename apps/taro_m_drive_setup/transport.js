'use strict';

const { services, fields } = require('./wire');

// Instance 1. The two display-only event fields have no getter on this HU.
const feeds = {
    fes: ['mode', 'strategy', 'dynamics'],
    md: ['gearbox', 'control'],
    vi: ['position']
};
const getters = ['mode', 'strategy', 'dynamics', 'control'];

function connect(signals, receive, changed) {
    const peers = {};
    let closed = false, sequence = 0;
    const current = peer => !closed && peers[peer.id] === peer;
    function publish(peer, field, value, started) {
        peer.revision[field]++;
        receive(field, value, started || ++sequence);
    }
    async function read(peer, field) {
        const before = peer.revision[field], epoch = peer.epoch, started = ++sequence;
        try {
            const value = await peer.proxy.getValue(fields[field], 3000);
            if (current(peer) && epoch === peer.epoch && before === peer.revision[field]) publish(peer, field, value, started);
        } catch (e) {
            if (current(peer) && epoch === peer.epoch && before === peer.revision[field]) {
                publish(peer, field, null);
            }
        }
    }
    function refresh(peer) {
        if (!current(peer) || !peer.up) return Promise.resolve();
        if (peer.reading) return peer.reading;
        const epoch = peer.epoch;
        peer.reading = Promise.all(feeds[peer.id].filter(f => getters.includes(f)).map(f => read(peer, f)))
            .then(() => { if (epoch === peer.epoch) peer.reading = null; });
        return peer.reading;
    }
    function availability(peer, up) {
        if (!current(peer) || peer.up === up) return;
        peer.up = up;
        peer.epoch++;
        peer.reading = null;
        if (!up) feeds[peer.id].forEach(f => publish(peer, f, null));
        changed(peer.id, up);
        if (up && peer.ready) refresh(peer);
    }
    function closeProxy(p) {
        if (p && p.shutdown) return Promise.resolve().then(() => p.shutdown()).catch(() => {});
    }
    async function start(id) {
        const peer = peers[id] = { id, epoch: 0, revision: {}, up: null };
        try {
            const p = await signals.proxy(services[id], '1');
            if (!current(peer)) return closeProxy(p);
            peer.proxy = p;
            for (const field of feeds[id]) {
                peer.revision[field] = 0;
                try {
                    await signals.on(p, fields[field], v => {
                        if (!current(peer) || peer.up === false) return;
                        publish(peer, field, v);
                        if (peer.up === null) availability(peer, true);
                    });
                } catch (e) {
                    if (current(peer)) changed(id, peer.up, field);
                }
                if (!current(peer)) return;
            }
            // Subscribe first. If initial events arrived synchronously, the
            // remaining getters must still be issued after all handlers exist.
            peer.ready = true;
            if (peer.up) refresh(peer);
            await signals.onAvailable(p, up => availability(peer, up));
        } catch (e) {
            availability(peer, false);
        }
    }
    return {
        start: () => Promise.all(Object.keys(feeds).map(start)),
        refresh: () => Promise.all(Object.keys(peers).map(id => refresh(peers[id]))),
        sequence: () => sequence,
        send(command) {
            const peer = peers[command.service];
            if (closed || !peer || !peer.up) return Promise.reject(new Error('Offline'));
            return signals.set(peer.proxy, command.field, command.data, 4000);
        },
        stop() {
            closed = true;
            return Promise.all(Object.keys(peers).map(id => closeProxy(peers[id].proxy)));
        }
    };
}
module.exports = { connect, feeds };
