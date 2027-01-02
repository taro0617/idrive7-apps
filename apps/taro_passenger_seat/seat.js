'use strict';

// Passenger ECU contract: docs/EXHAUST_FLAP_AND_GENTLEMAN.md §G.
const { replyTo, NRC, hex } = require('./kit/diag');
const ECU = 0x6e;
const FORWARD = 1, BACKWARD = 2, STOP = 0;
const valid = value => Number.isInteger(value) && value >= 8192 && value <= 57344;

function decode(bytes) {
    if (!bytes || bytes.length < 9 || bytes[0] !== 0x62 || bytes[1] !== 0xd7 || bytes[2] !== 2) return null;
    return [3, 5, 7].map(i => bytes[i] * 256 + bytes[i + 1]);
}

function connect(diag, log) {
    let extended = false;
    function exchange(service, payload) {
        return diag.physical(ECU, service, payload, 2000, replyTo(service, payload));
    }
    function check(reply, service, payload) {
        if (!reply) throw new Error('No response from passenger seat');
        if (!replyTo(service, payload)(reply)) throw new Error('Unexpected seat response');
        if (reply[0] === 0x7f) throw new Error(NRC[reply[2]] || 'Seat refused: ' + hex(reply[2]));
    }
    async function session() {
        const state = await exchange(0x22, [0xf1, 0x86]);
        if (state && state[0] === 0x62 && state[3] === 3) return;
        check(await exchange(0x10, [3]), 0x10, [3]);
    }
    async function command(axis, direction, cancelled) {
        const bytes = [0xd7, 8, axis, direction, direction === STOP ? 0 : 100];
        for (let attempt = 0; attempt < 2; attempt++) {
            if (!extended) {
                await session();
                extended = true;
            }
            if (cancelled && cancelled()) return;
            const reply = await exchange(0x2e, bytes);
            if (reply && reply[0] === 0x7f && (reply[2] === 0x7e || reply[2] === 0x7f)) {
                extended = false;
                if (!attempt) continue;
            }
            check(reply, 0x2e, bytes);
            return;
        }
    }
    return {
        async position() {
            return decode(await exchange(0x22, [0xd7, 2]));
        },
        command,
        async stop(axis) {
            for (let i = 0; i < 3; i++) {
                try {
                    await command(axis, STOP);
                    return;
                } catch (err) {
                    log.warn('Seat stop: ' + err.message);
                }
            }
            throw new Error('Stop not confirmed');
        }
    };
}
module.exports = { connect, decode, valid, FORWARD, BACKWARD };
