'use strict';

// Kit software preview only. No native timers or SDK requests.
const { iface, field } = require('./mode');
function previewFes(ctx, model, fes) {
    let ended = false, watch, timer;
    const pending = ctx.signals.watch(iface, '1', {
        [field]: (v) => { if (!ended && (!watch || watch.available && !watch.error)) fes(v); },
    }, ctx.log);
    pending.then((sub) => {
        if (ended) return;
        watch = sub;
        if (sub.error) return fes(null, 'unsupported');
        timer = setInterval(() => {
            if ((sub.error || !sub.available) && model.driveMode && model.driveMode.value) fes(null, 'disconnected');
        }, 250);
    }).catch(() => { if (!ended) fes(null, 'unknown'); });
    return () => {
        ended = true;
        clearInterval(timer);
        pending.then((sub) => sub.shutdown()).catch((err) => ctx.log.warn(String(err)));
        fes(null, 'disconnected');
    };
}


module.exports = { previewFes };
