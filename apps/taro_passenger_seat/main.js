'use strict';

const mgu = require('./kit/mgu');
const { Diag } = require('./kit/diag');
const parked = require('./kit/parked');
const { connect } = require('./seat');
const { controller, directions } = require('./controller');

function menu(ui) {
    const previous = Object.create(null);
    return function draw(state) {
        const action = state.active;
        Object.keys(directions).forEach(id => {
            const selected = !!action && action.key === id;
            if (previous[id] !== selected) ui.checked(id, selected);
            previous[id] = selected;
        });
        if (previous.picking !== state.picking) {
            previous.picking = state.picking;
            ui.text('BTN_MEMSAVE', state.picking ? 'Cancel' : 'Save to memory');
            for (const n of [1, 2]) ui.text('BTN_MEM' + n, (state.picking ? 'Save to memory ' : 'Memory ') + n);
        }
        const text = state.status;
        if (text !== previous.TXT_STATUS) {
            ui.text('TXT_STATUS', text);
            previous.TXT_STATUS = text;
            ui.visible('TXT_STATUS', !!text);
        }
    };
}

async function start(ctx) {
    require('./preview')(ctx);
    const diag = new Diag(ctx.signals, ctx.log);
    diag.quiet = true;
    await diag.init();
    const draw = menu(ctx.ui);
    if (!diag.p) {
        ctx.ui.text('TXT_STATUS', 'No diagnostic link');
        return;
    }
    const speed = parked.watch(ctx, ctx.log);
    const controls = controller(ctx, connect(diag, ctx.log), speed.moving, draw);
    ctx.spec.screens[0].items.forEach(item => {
        if (item[0] === 'checkbox' || item[0] === 'button') {
            ctx.ui.onClick(item[1], () => controls.click(item[1]));
        }
    });
}
mgu.run({ start });
