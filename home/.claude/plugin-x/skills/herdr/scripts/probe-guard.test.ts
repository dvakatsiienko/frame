import { describe, expect, it } from 'vitest';

import {
    type ProbeRun,
    awayRefusal,
    clickRefusal,
    doRefusal,
    keyRefusal,
} from './probe-guard.ts';

const run: ProbeRun = { dialogFor: null, made: ['tbProbe'] };
const send = (o: Partial<Parameters<typeof doRefusal>[0]>) =>
    doRefusal({
        args: {},
        command: 'tab.close',
        expect: 'tbProbe',
        focusedTab: 'tbProbe',
        run,
        ...o,
    });

describe('a command the kit does not name', () => {
    // the sixth sense's hostile calls on 02a70f9e: each acted on his shared core
    it.each([
        ['tab.settle', { id: 'tbWing' }],
        ['tab.rename', { id: 'tbWing', name: 'x' }],
        ['tab.move', { id: 'tbWing', index: 0 }],
        ['space.rename', { id: 'spFrame', name: 'x' }],
        ['space.close', {}],
        ['agent.focus', { terminal: 't1b0' }],
        ['pane.resize', {}],
        ['pane.swap', {}],
        ['pane.zoom', {}],
        ['pane.close', {}],
        ['terminal.kill', {}],
        ['app.update_core', {}],
        ['app.update', {}],
        ['app.reset', {}],
        ['layout.set', { name: 'probe' }],
    ])('%s is refused, even on a probe-made focus', (command, args) => {
        expect(send({ args, command })).toMatch(
            /is not one the probe kit passes/,
        );
    });
});

describe('an argument a named command does not take', () => {
    // the sixth sense's round 2 on f497b28e: a focus command aimed past its tab by its own argument
    it.each([
        ['pane.split', { direction: 'right', pane: 'pHis' }],
        ['overlay.close', { id: 'ovHis' }],
        ['x-herdr-tab-pills.close', { id: 'tbWing' }],
        ['tab.new', { name: 'p', space: 'spHis' }],
    ])('%s with %o is refused', (command, args) => {
        expect(send({ args, command })).toMatch(/takes no/);
    });
});

describe('a layout switch', () => {
    const planted = { ...run, layouts: ['probe', 'playground'] };
    const to = (args: object, over = planted as ProbeRun) =>
        send({ args: { ...args }, command: 'layout.switch', run: over });

    it('goes between the layouts this launch planted', () => {
        expect(to({ name: 'playground' })).toBeNull();
        expect(to({ name: 'probe' })).toBeNull();
    });

    it.each([[{ name: 'main' }], [{}], [{ name: ['probe', 'main'] }]])(
        'to %o is refused',
        (args) => {
            expect(to(args)).toMatch(/only between the layouts/);
        },
    );

    it('is refused when a run recorded none', () => {
        expect(to({ name: 'probe' }, run)).toMatch(/only between/);
    });
});

describe('a command the kit names', () => {
    it('refuses a tab of his', () => {
        expect(send({ args: { id: 'tbWing' }, expect: 'tbWing' })).toMatch(
            /is not one/,
        );
    });

    it('allows a tab this run made', () => {
        expect(send({ args: { id: 'tbProbe' } })).toBeNull();
    });

    it('refuses an id that is not the expected tab', () => {
        expect(send({ args: { id: 'tbWing' } })).toMatch(
            /would act on tab «tbWing»/,
        );
    });

    it('refuses a focus read with no expected tab', () => {
        expect(
            send({ command: 'x-herdr-tab-pills.close', expect: null }),
        ).toMatch(/needs --expect/);
    });

    it('refuses when the focus sits on his tab, not the expected one', () => {
        expect(send({ command: 'pane.split', focusedTab: 'tbWing' })).toMatch(
            /would act on tab «tbWing»/,
        );
    });

    it('lets tab.new make a tab with no target', () => {
        expect(send({ command: 'tab.new', expect: null })).toBeNull();
    });

    it('stops tab.select on an empty id lookup', () => {
        expect(
            send({ args: { id: '' }, command: 'tab.select', expect: '' }),
        ).toMatch(/empty lookup stops the run/);
    });
});

describe('a real key', () => {
    const key = (o: Partial<Parameters<typeof keyRefusal>[0]>) =>
        keyRefusal({
            expect: 'tbProbe',
            focusedTab: 'tbProbe',
            isFront: true,
            run,
            ...o,
        });

    it('is refused when the probe is not in front', () => {
        expect(key({ isFront: false })).toMatch(/not in front/);
    });

    it('is refused when the probe focuses his tab', () => {
        expect(key({ focusedTab: 'tbWing' })).toMatch(
            /focused tab is «tbWing»/,
        );
    });

    it('goes on a probe-made tab in front', () => {
        expect(key({})).toBeNull();
    });
});

describe('a click', () => {
    const asked = { ...run, dialogFor: 'tbProbe' };

    it('is refused on a dialog no guarded close opened', () => {
        expect(
            clickRefusal({ focusedTab: 'tbProbe', overlayCount: 1, run }),
        ).toMatch(/no guarded close/);
    });

    it('is refused when the focus moved since the close asked', () => {
        expect(
            clickRefusal({ focusedTab: 'tbWing', overlayCount: 1, run: asked }),
        ).toMatch(/the focus moved to «tbWing»/);
    });

    it('goes on the dialog a guarded close opened, the focus unmoved', () => {
        expect(
            clickRefusal({
                focusedTab: 'tbProbe',
                overlayCount: 1,
                run: asked,
            }),
        ).toBeNull();
    });

    it('is refused with no dialog while the focus sits on his tab', () => {
        expect(
            clickRefusal({ focusedTab: 'tbWing', overlayCount: 0, run }),
        ).toMatch(/not one this run made/);
    });
});

describe('his hands', () => {
    it('stop a key or click while they moved lately', () => {
        expect(awayRefusal({ hid: 4, sinceKit: null })).toMatch(
            /his hands moved/,
        );
    });

    it('stop it when he touched the machine after the kit’s last input', () => {
        expect(awayRefusal({ hid: 2, sinceKit: 9 })).toMatch(/his hands moved/);
    });

    it('let it go when the last input was the kit’s own', () => {
        expect(awayRefusal({ hid: 2, sinceKit: 2.3 })).toBeNull();
    });

    it('let it go after half a minute away', () => {
        expect(awayRefusal({ hid: 31, sinceKit: null })).toBeNull();
    });
});
