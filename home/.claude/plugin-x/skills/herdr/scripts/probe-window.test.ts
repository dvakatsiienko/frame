import { describe, expect, it } from 'vitest';

import { parseProbeArgs } from './probe-window.ts';

describe('parseProbeArgs', () => {
    it('takes a launch with its layout, mods, the growth mod and a place', () => {
        expect(
            parseProbeArgs([
                'launch',
                '--layout',
                'probe.json',
                '--mods',
                'x-herdr-chat',
                '--grow',
                '--at',
                '100,100,1600,900',
            ]),
        ).toEqual({
            at: [100, 100, 1600, 900],
            hasGrow: true,
            layout: 'probe.json',
            mods: ['x-herdr-chat'],
            verb: 'launch',
        });
    });

    it('takes a right double click in the window’s own points', () => {
        expect(parseProbeArgs(['click', '300', '72', 'right', '2'])).toEqual({
            button: 'right',
            count: 2,
            verb: 'click',
            x: 300,
            y: 72,
        });
    });

    it.each([
        [[]],
        [['launch']],
        [['launch', '--layout']],
        [['launch', '--layout', 'p.json', '--at', '1,2,3']],
        [['launch', '--layout', 'p.json', '--at', '1,2,x,4']],
        [['click', 'x', '2']],
        [['click', '1', '2', 'middle']],
        [['click', '1', '2', 'right', 'abc']],
        [['click', '1', '2', 'left', '0']],
        [['launch', '--layout', '--grow']],
        [['shot']],
        [['kill']],
    ])('refuses %j', (argv) => {
        expect(parseProbeArgs(argv)).toBeNull();
    });
});
