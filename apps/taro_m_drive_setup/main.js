'use strict';

const mgu = require('./kit/mgu');
const { create } = require('./controller');
const { draw } = require('./view');

function start(ctx) {
    let dirty = true, closed = false;
    const controller = create(ctx.signals, () => {
        if (closed) return;
        dirty = true;
        loop.kick();
    });
    const loop = ctx.loop('MAIN', 4, () => {
        if (closed || !dirty) return;
        dirty = false;
        const cv = draw(ctx.canvas(1600, 520), controller.snapshot(), controller);
        return ctx.ui.image('MAIN_GFX', cv);
    });
    ctx.ui.onVisible((screen, visible) => {
        if (screen === 'MAIN' && visible) { dirty = true; loop.kick(); }
    });
    ctx.onLayout(() => { dirty = true; loop.kick(); });
    if (ctx.app) ctx.app.on('shutdown', () => {
        closed = true;
        loop.stop();
        return controller.stop();
    });
    controller.start();
}
mgu.run({ start });
