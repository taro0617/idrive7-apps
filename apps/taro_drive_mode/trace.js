'use strict';

function observe(debug, state) {
    // Small, volatile CHECK trace. Keep this independent of the USB queue and
    // never forward SDK payloads, diagnostic packets or addresses to the UI.
    let firstFailure = '', feedback = '--', handBack = 'No return ACK this session';
    const history = { HUD: [], MAP: [], NAV: [], flap: [] };
    const issue = /NRC|TIMEOUT|INVALID SAMPLE|NO VALID|ERROR|UNAVAILABLE|CONFLICT|LOST|UNSUPPORTED|FAILED|BUSY|REFUSED/;
    const line = (topic, message) => {
        const rows = history[topic];
        if (!rows || (rows.length && rows[0].message === message)) return;
        rows.unshift({ at: Date.now(), message });
        if (rows.length > 12) rows.pop();
    };
    // Observe existing controller events even with the disk writer disabled.
    debug.observeExhaust = (topic, data) => {
        let note;
        if (topic === 'exhaust.request') note = 'request ' + data.operation;
        else if (topic === 'exhaust.response') note = data.operation + ' ' +
            (data.negativeCode !== undefined ? 'NRC ' + data.negativeCode : data.valid ? 'ACK' : 'NO VALID REPLY');
        else if (topic === 'exhaust.feedback') {
            const valid = Number.isFinite(data.percent) && data.percent >= 0 && data.percent <= 100;
            note = data.family + (valid ? ' sample ' + data.percent.toFixed(1) + '%' : ' INVALID SAMPLE');
        }
        else if (topic === 'exhaust.error') note = data.timeout ? 'TIMEOUT' : 'TRANSPORT ERROR';
        else note = data.stage || data.status || data.request || data.result;
        if (!note) return;
        if (topic === 'exhaust.feedback') feedback = note;
        if (topic === 'exhaust.feedback' || topic === 'exhaust.response' || topic === 'exhaust.request') {
            const key = topic === 'exhaust.feedback' ? 'feedback' : topic === 'exhaust.response' ? 'reply' : 'request';
            state().exhaust[key] = { value: note, receivedAt: Date.now(), source: topic };
        }
        if (data.operation === 'OEM' && topic === 'exhaust.request') handBack = 'Waiting for OEM reply';
        if (data.operation === 'OEM' && topic === 'exhaust.response') handBack = note;
        if (topic === 'exhaust.state' && data.status === 'OEM FAILED') handBack = 'OEM unconfirmed';
        if (topic === 'exhaust.state' && data.status === 'OFF' && handBack === 'Awaiting hand-back') handBack = 'No confirmed return';
        if (topic === 'exhaust.state' && data.state === 'OEM') handBack = 'OEM ACK (control only)';
        if (topic === 'exhaust.state' && data.status === 'LINK LOST') handBack = 'Link lost / unconfirmed';
        const rejected = topic === 'exhaust.state' && data.state === 'UNKNOWN' &&
            !['CHECKING', 'RETURNING', 'OFF'].includes(data.status);
        if (!firstFailure && (rejected || issue.test(note))) firstFailure = note;
        line('flap', note);
    };
    return { history, line, get firstFailure() { return firstFailure; }, set firstFailure(value) { firstFailure = value; },
        get feedback() { return feedback; }, set feedback(value) { feedback = value; },
        get handBack() { return handBack; }, set handBack(value) { handBack = value; } };
}

module.exports = { observe };
