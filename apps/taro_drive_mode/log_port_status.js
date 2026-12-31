'use strict';

// Optional, read-only snapshot. A service listing is not evidence that
// the Wi-Fi path is reachable. Never log or retain other services' entries.
const service = 'de.bmw.infotainment.DataCommunication';
const field = 'openPortList';

function listed(rows, port) {
    if (!Array.isArray(rows)) return 'MGU port list: unknown';
    let uncertain = false;
    for (const item of rows) {
        const row = item && item.openPortStructure;
        if (!row || !Number.isInteger(row.openPort)) { uncertain = true; continue; }
        if (row.openPort !== port) continue;
        const protocol = row.transportProtocol, direction = row.aclDirection;
        if (protocol === 'UDP' || protocol === 0 || direction === 'OUTBOUND' || direction === 1) continue;
        if ((protocol === 'TCP' || protocol === 1) && (direction === 'INBOUND' || direction === 0))
            return 'MGU port list: TCP port listed';
        uncertain = true;
    }
    return uncertain ? 'MGU port list: unknown' : 'MGU port list: no matching entry';
}

// On demand only, no notifier, no writes and no polling. Close the optional
// proxy even if the QR session ends before the getter returns.
async function check(signals, port) {
    if (!signals || !signals.proxy || !signals.loadConfig) return 'MGU port list: unavailable';
    let proxy;
    try {
        const config = signals.loadConfig(service);
        if (!config || !config.fields || !config.fields[field] || !config.fields[field].getter)
            return 'MGU port list: unsupported';
        proxy = await signals.proxy(service, '1');
        if (!proxy || !proxy.getValue || (proxy.isAvailable && !proxy.isAvailable()))
            return 'MGU port list: offline';
        return listed(await proxy.getValue(field, 1200), port);
    } catch (_) {
        return 'MGU port list: unavailable';
    } finally {
        if (proxy && proxy.shutdown) {
            try { await proxy.shutdown(); } catch (_) { /* optional diagnostic only */ }
        }
    }
}

module.exports = { check, listed };
