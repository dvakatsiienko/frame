import { describe, expect, it } from 'vitest';

import {
    type ProbeRun,
    clickRefusal,
    doRefusal,
    keyRefusal,
} from './probe-guard.ts';

const run: ProbeRun = { dialogFor: null, made: ['tbProbe'] };
const close = (o: Partial<Parameters<typeof doRefusal>[0]>) =>
    doRefusal({
        args: {},
        command: 'tab.close',
        expect: 'tbProbe',
        run,
        targetTab: 'tbProbe',
        ...o,
    });

describe('a closing command in the probe', () => {
    it('refuses a tab of his', () => {
        expect(
            close({
                args: { id: 'tbWing' },
                expect: 'tbWing',
                targetTab: 'tbWing',
            }),
        ).toMatch(/is not one/);
    });

    it('allows a tab this run made', () => {
        expect(close({ args: { id: 'tbProbe' } })).toBeNull();
    });

    it('refuses a focus read with no expected tab', () => {
        expect(
            close({ command: 'x-herdr-tab-pills.close', expect: null }),
        ).toMatch(/needs --expect/);
    });

    it('refuses when the focus sits on his tab, not the expected one', () => {
        expect(
            close({ command: 'x-herdr-tab-pills.close', targetTab: 'tbWing' }),
        ).toMatch(/would act on tab «tbWing»/);
    });

    it('lets a command that closes nothing through', () => {
        expect(
            close({ command: 'tab.new', expect: null, targetTab: null }),
        ).toBeNull();
    });
});

describe('tab.select in the probe', () => {
    it('stops on an empty id lookup', () => {
        expect(close({ args: { id: '' }, command: 'tab.select' })).toMatch(
            /empty lookup stops the run/,
        );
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

describe('a click on an open dialog', () => {
    it('is refused when no guarded close opened it for a probe-made tab', () => {
        expect(
            clickRefusal({ focusedTab: 'tbProbe', overlayCount: 1, run }),
        ).toMatch(/no guarded close/);
    });

    it('goes when a guarded close opened it for a probe-made tab', () => {
        expect(
            clickRefusal({
                focusedTab: 'tbWing',
                overlayCount: 1,
                run: { ...run, dialogFor: 'tbProbe' },
            }),
        ).toBeNull();
    });

    it('is refused with no dialog while the focus sits on his tab', () => {
        expect(
            clickRefusal({ focusedTab: 'tbWing', overlayCount: 0, run }),
        ).toMatch(/not one this run made/);
    });
});
