'use strict';

// Optional read-only event observers. Reuse all existing FES, MD and MYCAR proxies.
// No vehicle writes, polling, control requests or UI state in this module.
const sources = [
    { id: 'FES', iface: 'de.bmw.infotainment.drivingexcitement.FES',
        shared: true,
        fields: ['statusFESDisplay', 'statusFESDriveDynamics', 'statusFESDriveStrategy', 'statusFESInterior'] },
    { id: 'MD', iface: 'de.bmw.infotainment.misc.MDrive',
        shared: true,
        fields: ['controlDisplayMSystemsMDrive', 'statusMConfigurationMDrive', 'statusMSystem'] },
    { id: 'MYCAR', iface: 'de.bmw.infotainment.controlelements.MyCarButton',
        shared: true,
        fields: ['operationMyCarButton'] },
    { id: 'FRONT', iface: 'de.bmw.infotainment.controlelements.FrontCCU',
        fields: ['statusPushButtonsState'] },
    { id: 'ECO', iface: 'de.bmw.infotainment.drivingexcitement.Efficiencytainment',
        fields: ['backchannelDrivingmodeDxp', 'operationPushButtonDSC'] },
    { id: 'MSA', iface: 'de.bmw.infotainment.vehicle.CDS2',
        fields: ['statusPushButtonMSA2'] },
    { id: 'MODES', iface: 'de.bmw.infotainment.fesmodeavailability.FesModeAvailability',
        fields: ['fesModeAvailabilities'] },
    { id: 'CID', iface: 'de.bmw.infotainment.hmi.hmicontext.HMIContext',
        instance: 'HMI_CID',
        fields: ['currentActiveApplication', 'currentGraphicalContext'] },
    { id: 'CID2', iface: 'de.bmw.infotainment.hmi.hmicontext2.HMIContext2',
        fields: ['currentGraphicalContext'] },
];
const route = {
    iface: sources[0].iface, instance: '1', serviceId: 0xb50d,
    referenceTarget: 'fesVehicleDynamicSwitchHMI', observedField: 'statusFESVehicleDynamicSwitchHMI',
    responseEventId: 0x8025, requestObserved: false, caller: 'Unknown', evidence: 'catalog + reference app only'
};

// A field-specific allowlist: Driving contains "vin". Never relax the general privacy filter.
// Only UI state IDs are retained, never list contents, account data or navigation text.
const permitted = {
    statusFESDisplay: [
        'statusECOValueThresholdECOspeedDrivingExperience',
        'statusECOFunctionECOspeedDrivingExperience',
        'statusECOFunctionForesightAssistantDrivingExperience',
        'statusECOFunctionECOtipsDrivingExperience',
        'statusECOValueUnitOfMeasurementThresholdECOspeedDrivingExperience',
        'statusECOValueMinimumThresholdECOspeedDrivingExperience',
        'statusECOValueMaximumThresholdECOspeedDrivingExperience',
        'availibilityECOFunctionForesightAssistantDrivingExperience',
    ],
    statusFESDriveDynamics: [
        'statusSportClusterGroupVerticalDynamicsDrivingExperience',
        'statusSportClusterGroupHandlingDrivingExperience',
        'statusECOClusterGroupVerticalDynamicsDrivingExperience',
        'statusECOClusterGroupHandlingDrivingExperience',
        'statusComfortClustergroupHandlingDrivingexperience',
        'statusComfortClustergroupVerticalDynamicsDrivingexperience',
        'statusSportFunctionBrakePedalDrivingExperience',
        'statusSportClusterGroupDrivingDynamicsDrivingExperience',
    ],
    statusFESDriveStrategy: [
        'statusECOFunctionSailingDrivingExperience',
        'statusECOFunctionMSADrivingExperience',
        'statusSportFunctionShiftAssistantDrivingExperience',
        'statusSportClusterRPMPathDrivingExperience',
        'statusSportClusterGroupEngineDrivingExperience',
        'statusAdjustSailingVehicle',
        'statusAdjustEngineSoundVehicle',
        'driverConfigurationIntelligentRangeDisplay',
        'statusSetupPreferenceElectricDriveDriving',
        'statusSetupBatteryControl',
        'statusSetupElectricMode',
    ],
    statusFESInterior: [
        'statusECOClusterLampVisibilityDrivingExperience',
        'statusECOFunctionECOclimateDrivingExperience',
        'statusECOClusterSeatClimateDrivingExperience',
        'statusSportFunctionAdjustmentBackrestWidthDrivingExperience',
    ],
    controlDisplayMSystemsMDrive: [
        'controlDisplayMSystemsDisclaimerMDrive',
        'controlDisplayMSystemsModustafelMDrive',
        'controlDisplayMSystemsENGMDrive',
        'controlDisplayMSystemsEPSMDrive',
        'controlDisplayMSystemsVDCMDrive',
        'controlDisplayMSystemsADRMDrive',
        'controlDisplayMSystemsTRCLMDrive',
        'controlDisplayMSystemsBBLMDrive',
        'controlDisplayMSystemsAWMDrive',
        'controlDisplayMSystemsBRPDMDrive',
        'controlDisplayMSystemsRECUMDrive',
        'controlDisplayMSystemsFahrmodusMDrive',
        'controlDisplayMSystemsSOUMDrive',
        'controlDisplayMSystemsDLMDrive',
        'controlDisplayMSystemsPOPUPINFOMDrive',
        'controlDisplayMSystemsPOPUPINQYMDrive',
        'controlDisplayMSystemsMSymbolMDrive',
    ],
    statusMConfigurationMDrive: [
        'statusMConfigurationIDXMDrive',
        'statusMConfigurationRQAUDMDrive',
        'statusMConfigurationSOUMDrive',
        'statusMConfigurationMSAMDrive',
        'statusMConfigurationADRMDrive',
        'statusMConfigurationTRCLMDrive',
        'statusMConfigurationBBLMDrive',
        'statusMConfigurationBRPDMDrive',
        'statusMConfigurationDSCMDrive',
        'statusMConfigurationAWMDrive',
        'statusMConfigurationGRBMDrive',
        'statusMConfigurationENGMDrive',
        'statusMConfigurationEPSMDrive',
        'statusMConfigurationVDCMDrive',
        'statusMConfigurationEPOWMDrive',
        'statusMConfigurationRECUMDrive',
        'statusMConfigurationELCMDrive',
    ],
    statusMSystem: [
        'statusAllWheelSetup',
        'qualifierFunctionAllWheel',
        'statusBrakePedalSetup',
        'qualifierFunctionBrakePedal',
        'statusMControlPlusDriftSetup',
        'statusDriftSupportLevelSetup',
        'statusMControlPlusTractionLevelSetup',
        'statusMControlPlusBrakeBalanceLevelSetup',
    ],
    operationMyCarButton: [
        'operationMyCarButton',
    ],
    statusPushButtonsState: [
        'frontOperationButton1',
        'frontOperationButton2',
        'frontOperationButton3',
        'frontOperationButton4',
        'frontOperationButton5',
        'frontOperationButton6',
        'frontOperationButton7',
        'frontOperationButton8',
    ],
    backchannelDrivingmodeDxp: [
        'backchannelDrivingmodeDxpStruct',
        'statusAvailabilityBatteryControlDrivingExperience',
        'statusMSASetting',
        'statusMSAAvailability',
        'availabilityToggleBatteryControl',
        'availabilityToggleElectricMode',
    ],
    operationPushButtonDSC: [
        'operationPushButtonDSC',
    ],
    statusPushButtonMSA2: [
        'statusFunctionMSA',
    ],
    fesModeAvailabilities: [
        'affectedMode',
        'availability',
        'reason',
    ],
    currentActiveApplication: [],
    currentGraphicalContext: [
        'VisualContext',
        'StateID',
        'AppletID',
    ],
    controlDisplayMSystems: [
        'controlDisplayASRMode',
        'controlDisplayDrivingMode',
        'controlDisplayListDrivingMode',
        'controlDisplayPopUpInstrumentPackInquiry',
        'controlDisplayPopUpInstrumentPackInformation',
        'controlDisplayCID',
        'controlDisplayEPASMode',
        'controlDisplayElectronicDamperControlMode',
        'controlDisplayEngineMode',
    ],
};

const byId = new Map(sources.map(s => [s.id, s]));
const fesStatus = route.observedField;
const fesMembers = [
    'actualValueModeDrivingExperience',
    'requestSwitchDrivingExperienceMMIDisplay',
    'requestSwitchDrivingExperienceInstrumentPackDisplay',
    'statusSetupStartUpModusDrivingExperience',
    'displayAvailibilityModeDrivingExperience',
    'displayModeDrivingExperience',
    'displayModeDrivingExperience2',
];
const aliases = /^(?:name|value)$/;
const modeButton = 'operationModeButtons';

function supports(id, field) {
    const spec = byId.get(id);
    return !!spec && (spec.fields.includes(field) || (id === 'FES' && field === fesStatus) ||
        (id === 'MD' && field === 'controlDisplayMSystems'));
}

function project(field, sample, scalar) {
    const keys = field === fesStatus ? fesMembers : Object.prototype.hasOwnProperty.call(permitted, field) && permitted[field];
    if (!keys) return undefined;
    function item(value, depth) {
        if (!value || typeof value !== 'object') return scalar(value);
        if (!depth || Buffer.isBuffer(value)) return undefined;
        if (Array.isArray(value)) return value.slice(0, 8).map(v => item(v, depth - 1));
        const out = {};
        for (const key of Object.keys(value).slice(0, 48)) {
            if (keys.indexOf(key) < 0 && !aliases.test(key)) continue;
            const v = item(value[key], depth - 1);
            if (v !== undefined) out[key] = v;
        }
        return out;
    }
    return item(sample, 4);
}

// Observe the diagnostic channels on the owning service connection. Switch
// capture without closing an active gearbox or mode subscription.
function capture(signals, log, emit) {
    let active = false, run = 0, sequence = 0, lost = 0;
    const owners = new Map(), counts = new Map();

    function record(topic, data) {
        if (!active || !log.ready || log.level !== 'RAW') return;
        log.event(topic, data);
    }
    function status(spec, field, state, eventId) {
        record('probe.status', { id: spec.id, iface: spec.iface, instance: spec.instance || '1', field, state, eventId });
    }
    // A getter, initial notification and cached sample are separate evidence.
    function measure(row) {
        if (!active || row.cached || !byId.has(row.id)) return;
        const key = row.id + '.' + row.field;
        const stat = counts.get(key);
        if (!stat) return;
        row.sequence = ++sequence;
        row.instance = byId.get(row.id).instance || '1';
        if (row.source !== 'Notification') {
            if (row.source === 'Getter') stat.getters++;
            return;
        }
        const raw = JSON.stringify(row.raw);
        const now = process.hrtime();
        const ms = now[0] * 1000 + Math.floor(now[1] / 1e6);
        if (stat.previousMs != null) row.intervalMs = ms - stat.previousMs;
        if (stat.last !== undefined && raw !== stat.last) stat.changes++;
        if (!stat.events) stat.firstMs = ms;
        row.index = ++stat.events;
        stat.previousMs = stat.lastMs = ms;
        stat.last = raw;
    }
    function release(peer, token) {
        if (!peer.unsubscribe || !Number.isInteger(token) || token < 0) return false;
        Promise.resolve().then(() => peer.unsubscribe(token)).catch(() => {});
        return true;
    }
    function close(owner) {
        if (!owner || owners.get(owner.spec.id) !== owner) return;
        owners.delete(owner.spec.id);
        if (!owner.spec.shared && owner.peer) {
            Promise.resolve().then(() => owner.peer.shutdown()).catch(() => {});
        }
    }

    function receive(owner, field, job, v, source) {
        if (owners.get(owner.spec.id) !== owner || (owner.up === false && owner.wasOnline) || !active || !log.ready || log.level !== 'RAW') return;
        const spec = owner.spec;
        job.revision++;
        if (owner.up !== true) {
            job.seenEpoch = owner.epoch + 1;
            availability(owner, true);
        }
        job.seenEpoch = owner.epoch;
        emit(log, spec.id, field, v, source, v != null, job.eventId, spec.iface, Date.now());
    }

    function read(owner, name, job) {
        if (!active || owner.up !== true || !job.getter || job.seenEpoch === owner.epoch || job.read === owner.epoch || !job.installed) return;
        const epoch = job.read = owner.epoch, revision = job.revision, session = run;
        const current = () => active && session === run && owners.get(owner.spec.id) === owner &&
            epoch === owner.epoch && revision === job.revision;
        Promise.resolve().then(() => current() && owner.peer.getValue(name, 3000)).then(v => {
            if (current()) receive(owner, name, job, v, 'Getter');
        }).catch(() => { if (current()) status(owner.spec, name, 'getter.failed', job.eventId); });
    }

    function availability(owner, up) {
        if (owners.get(owner.spec.id) !== owner || owner.up === up) return;
        if (active && !up) {
            for (const stat of counts.values()) {
                if (stat.id === owner.spec.id) {
                    stat.last = undefined;
                    stat.previousMs = null;
                }
            }
        }
        if (up) owner.wasOnline = true;
        owner.up = up;
        owner.epoch++;
        status(owner.spec, null, up ? 'online' : 'offline');
        if (up && active) owner.jobs.forEach((job, name) => read(owner, name, job));
    }

    async function subscribe(owner, field) {
        const spec = owner.spec, peer = owner.peer;
        if (!peer || !active || owners.get(spec.id) !== owner) return;
        let job = owner.jobs.get(field);
        if (job) {
            if (job.installed) {
                status(spec, field, 'subscribed', job.eventId);
                read(owner, field, job);
            }
            return;
        }
        const cfg = owner.cfg.fields && owner.cfg.fields[field];
        const event = cfg && cfg.event || owner.cfg.events && owner.cfg.events[field];
        if (!event || event.id === 0) return status(spec, field, 'unsupported');
        job = { revision: 0, getter: !!(cfg && cfg.getter && cfg.getter.id), eventId: event.id };
        owner.jobs.set(field, job);
        try {
            job.token = await signals.on(peer, field, (v) => {
                if (owner.jobs.get(field) !== job) return;
                receive(owner, field, job, v, 'Notification');
            });
        } catch (_) {
            owner.jobs.delete(field);
            if (owners.get(spec.id) === owner) status(spec, field, 'subscription.failed', event.id);
            return;
        }
        if (owners.get(spec.id) !== owner) return;
        job.installed = true;
        if (!active) return unbind(owner, field, job);
        status(spec, field, 'subscribed', event.id);
        read(owner, field, job);
    }

    function unbind(owner, field, job) {
        job.read = job.seenEpoch = null;
        if (!job.installed || !release(owner.peer, job.token)) return;
        owner.jobs.delete(field);
    }
    async function observe(owner) {
        const spec = owner.spec, session = run;
        const current = () => active && owners.get(spec.id) === owner && session === run;
        if (!spec.shared) {
            try {
                owner.cfg = signals.loadConfig(spec.iface);
                owner.peer = await signals.proxy(spec.iface, spec.instance || '1');
                if (!current()) return owner.peer.shutdown();
            } catch (_) {
                if (current()) status(spec, null, owner.cfg ? 'proxy.failed' : 'unsupported');
                return;
            }
        }
        if (!current()) return;
        status(spec, null, owner.up == null ? 'unknown' : owner.up ? 'online' : 'offline');
        for (const field of spec.fields) {
            if (!current()) return;
            await subscribe(owner, field);
        }
        if (!spec.shared && current()) {
            try {
                await signals.onAvailable(owner.peer, up => availability(owner, up));
                if (current() && owner.up == null && owner.peer.isAvailable) availability(owner, !!owner.peer.isAvailable());
            }
            catch (_) { if (current()) status(spec, null, 'availability.failed'); }
        }
    }
    function connect(spec, peer, cfg, up) {
        const owner = { spec, peer, cfg, up, wasOnline: up === true, epoch: 0, jobs: new Map() };
        owners.set(spec.id, owner);
        if (active) observe(owner).catch(() => status(spec, null, 'observe.failed'));
        return owner;
    }

    // A shared proxy stays under subscription.js ownership, including shutdown.
    function bind(id, peer, cfg, up) {
        const spec = byId.get(id);
        if (!spec || !spec.shared) return null;
        const owner = connect(spec, peer, cfg, up);
        return { available: next => availability(owner, next), detach: () => close(owner) };
    }
    function enable(on) {
        if (active === on) return;
        run++;
        if (!on) {
            for (const stat of counts.values()) {
                const { id, field, events, changes, getters, firstMs, lastMs } = stat;
                record('probe.summary', { id, field, events, changes, getters, firstMs, lastMs });
            }
            record('probe.end', { received: sequence, lost: log.lost - lost });
            active = false;
            counts.clear();
            for (const owner of owners.values()) {
                if (!owner.spec.shared) close(owner);
                else owner.jobs.forEach((job, field) => unbind(owner, field, job));
            }
            return;
        }
        active = true;
        sequence = 0;
        lost = log.lost;
        record('probe.route', route);
        for (const spec of sources) {
            const existing = owners.get(spec.id);
            const base = spec.id === 'FES' ? [fesStatus] : spec.id === 'MD' ?
                ['statusActivationMIKO', modeButton, 'controlDisplayMSystems'] : spec.id === 'MYCAR' ? [modeButton] : [];
            for (const field of spec.fields.concat(base)) {
                counts.set(spec.id + '.' + field, { id: spec.id, field, events: 0, changes: 0, getters: 0,
                    firstMs: null, lastMs: null });
            }
            if (!spec.shared) connect(spec);
            else if (existing) observe(existing).catch(() => status(spec, null, 'observe.failed'));
            else status(spec, null, 'await.shared');
        }
    }
    return { bind, enable, measure };
}

module.exports = { capture, project, supports, sources, route };
