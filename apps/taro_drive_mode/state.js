'use strict';

const { diagnostics } = require('./gearbox');
const { parseRoute, navigation } = require('./navigation');

function createStore(specs, native, clock) {
    const diag = diagnostics(clock);
    const model = diag.model;
    const fields = Object.create(null);
    for (const service of specs) {
        const id = service.id;
        if (!model[id]) model[id] = { availability: 'Unknown', fields: [] };
        service.fields.forEach((name, index) => {
            const list = model[id].fields;
            if (!list[index]) list[index] = { status: 'Waiting' };
            const field = list[index];
            field.source = service.iface + '.' + name;
            field.validity = 'missing';
            field.receivedAt = null;
            if (service.routeState === name) {
                fields[id] = field;
                field.normalized = 'Unknown';
            }
        });
    }
    model.navigation = navigation(fields);
    model.settings = Object.create(null);
    model.outputs = {};
    model.exhaust = { requested: false, reply: null, feedback: null, ownership: 'UNKNOWN' };
    model.vehicle = {};
    function receive(id, index, raw, valid) {
        const signal = model[id].fields[index];
        signal.receivedAt = clock();
        signal.validity = valid === false || raw == null ? 'invalid' : 'valid';
        if (!fields[id] || index !== 0) return;
        signal.lastValue = raw && typeof raw === 'object' ?
            (raw.name === undefined ? raw.value : raw.name) : raw;
        const value = valid === false ? 'Unknown' : parseRoute(raw, id);
        signal.normalized = value;
        if (value === 'Unknown') signal.validity = 'invalid';
        model.navigation = navigation(fields);
    }

    function disconnect(id) {
        for (const f of model[id].fields) {
            f.validity = f.receivedAt === null ? 'disconnected' : 'previous session';
            f.live = false;
            f.sample = null;
        }
        if (!fields[id]) return;
        fields[id].normalized = 'Unknown';
        model.navigation = navigation(fields);
    }
    return { diag, model, receive, disconnect, routes: fields };
}

module.exports = { createStore };
