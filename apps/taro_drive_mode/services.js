'use strict';

// Communication. One definition per service and instance, no vehicle writes.
const { iface, field, member, decode } = require('./mode');
const { program, logic } = require('./gearbox');
const { validGear, validMDrive, readRpm } = require('./vehicle');
const { parseRoute } = require('./navigation');

const services = [
    { id: 'PT', iface: 'de.bmw.powertrain.Powertrain', fields: ['dataDisplayGearboxSecure'] },
    { id: 'MD', iface: 'de.bmw.infotainment.misc.MDrive', fields: ['dataDisplayGearbox', 'controlDisplayMSystems'],
        usable: (v, i) => v && typeof v === 'object' && (i ? Object.keys(v).length > 0 :
            v[program] !== undefined || v[logic] !== undefined) },
];
const lanes = 'currentLaneGuiding', provider = 'guidingProvider';
const hudSelection = require('./hud_view');
const sources = [
    { id: 'FES', iface, fields: [field], usable: (v) => decode(v && v[member]).quality === 'valid' },
    { id: 'MYCAR', iface: 'de.bmw.infotainment.controlelements.MyCarButton', fields: ['operationModeButtons'] },
    { id: 'VIEW', iface: 'de.bmw.infotainment.KombiIF', fields: ['statusHUDSelection'],
        validSample: (v) => hudSelection.view(hudSelection.selection(v)) !== 'Unknown' },
    { id: 'VI', validSample: validGear, iface: 'de.bmw.infrastructure.VehicleInformation', fields: ['statusGearboxDrive', 'DataPowerTrain2'] },
    { id: 'NAV', iface: 'de.bmw.infotainment.navigation.guiding.Guidance',
        instance: 'Main_Instance', fields: ['guidanceState'], routeState: 'guidanceState', usable: (v) => parseRoute(v) !== 'Unknown' },
    { id: 'CP', iface: 'de.bmw.infotainment.a4a.carplay.CarPlayManager',
        instance: 'CarPlayManagerInst1', fields: ['projectedGuidanceActive'],
        routeState: 'projectedGuidanceActive', usable: (v) => typeof v === 'boolean' },
    { id: 'AA', iface: 'de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager',
        instance: 'AndroidAutoProjectedManagerInst1', fields: ['projectedGuidanceActive'],
        routeState: 'projectedGuidanceActive', usable: (v) => typeof v === 'boolean' },
    { id: 'LANES', iface: 'de.bmw.infotainment.navigation.projectedmodeguiding.ProjectedModeGuiding',
        instance: 'Main_Instance', fields: [lanes] },
];

function definitions() {
    return sources.concat(services.map((s) => s.id === 'MD' ?
        Object.assign({}, s, {
            // Keep the two gearbox diagnostic slots and share their existing proxy.
            fields: s.fields.concat('statusActivationMIKO', 'operationModeButtons'),
            validSample: validMDrive,
        }) : s), { id: 'RPM', validSample: (v) => readRpm(v) !== null, iface: 'de.bmw.infotainment.vehicle.CDS', fields: ['statusEngineSpeed2'] });
}

// A source has a single owner even when several displays consume it.
function registry(specs, speed, dart, subscribe, record) {
    const active = new Map();
    const nav = specs.find((s) => s.id === 'NAV');
    const cameraIndex = nav.fields.length;
    const combined = Object.assign({}, nav, { fields: nav.fields.concat(dart),
        usable: (v, i) => i === cameraIndex ? !!v && typeof v === 'object' : nav.usable(v) });
    const live = Object.assign({}, combined, { fields: combined.fields.concat(lanes, provider),
        usable: (v, i) => i > cameraIndex ? v != null : combined.usable(v, i) });
    const list = specs.concat(speed);
    const modules = new Map();
    let disposed = false;

    function register(spec) {
        if (disposed || modules.has(spec.id)) throw new Error('Duplicate or closed source: ' + spec.id);
        // One transport owner per service instance. Add shared fields to
        // that owner (like Guidance), never a second proxy.
        const module = {
            initialize() {
                const key = spec.iface + ':' + (spec.instance || '1');
                if (owners.has(key)) throw new Error('Duplicate owner: ' + key);
                owners.add(key);
                modules.set(spec.id, module);
            },
            start(source) {
                if (disposed) return;
                const last = active.get(spec.id);
                if (last && last.source === source) return;
                module.stop();
                record(spec.id, source.fields);
                const end = subscribe(source);
                active.set(spec.id, { source, end });
            },
            stop() {
                const last = active.get(spec.id);
                if (!last) return;
                active.delete(spec.id);
                last.end();
            },
            dispose() {
                module.stop();
                modules.delete(spec.id);
            }
        };
        module.initialize();
    }
    const owners = new Set();
    list.forEach(register);
    function reconcile(demand) {
        if (disposed) return;
        for (const spec of list) {
            const module = modules.get(spec.id);
            if (demand[spec.id]) {
                let source = spec;
                if (spec === nav) {
                    if (demand.TBT) source = live;
                    else if (demand.SPEED) source = combined;
                }
                module.start(source);
            }
            else module.stop();
        }
    }
    function dispose() {
        disposed = true;
        for (const module of modules.values()) module.dispose();
        owners.clear();
    }
    return { dispose, active, cameraIndex, reconcile, list: list.map((d) => d === nav ? live : d) };
}

// Volatile counts for the current diagnostic comparison, no signal payloads.
// A completed Kit shutdown does not prove that an OEM surface was restored.
function navigationLinks() {
    let pending = 0, open = 0, failed = false;
    async function acquire(create) {
        pending++;
        try {
            const proxy = await create();
            if (proxy) open++;
            return proxy;
        } finally { pending--; }
    }
    function release(proxy) {
        if (!proxy) return;
        if (typeof proxy.shutdown !== 'function') { failed = true; return; }
        Promise.resolve().then(() => proxy.shutdown()).then(() => { open--; }, () => { failed = true; });
    }
    function status() {
        if (failed) return 'RELEASE ERROR';
        if (pending || open) return 'handles ' + open + '  pending ' + pending;
        return 'no local handles';
    }
    return { acquire, release, status };
}

module.exports = { lanes, provider, navigationLinks, registry, definitions, sources, services };
