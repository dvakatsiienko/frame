import { describe, expect, it } from 'vitest';

import { clickPoint, parseProbeArgs, shotPoint } from './probe-window.ts';

describe('clickPoint', () => {
    it('puts a point of the window on the screen', () => {
        expect(clickPoint([100, 50, 800, 600], 300, 72)).toEqual({
            x: 400,
            y: 122,
        });
    });

    it.each([
        [-1, 10],
        [10, -1],
        [800, 10],
        [10, 600],
    ])('refuses (%d, %d) outside an 800 × 600 window', (x, y) => {
        expect(clickPoint([100, 50, 800, 600], x, y)).toBeNull();
    });

    it('refuses a window it could not read', () => {
        expect(clickPoint([Number.NaN], 1, 1)).toBeNull();
    });
});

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
                '--shared',
                'look.json',
            ]),
        ).toEqual({
            at: [100, 100, 1600, 900],
            hasGrow: true,
            layout: 'probe.json',
            mods: ['x-herdr-chat'],
            shared: 'look.json',
            verb: 'launch',
        });
    });

    it('takes a right double click in the window’s own points', () => {
        expect(parseProbeArgs(['click', '300', '72', 'right', '2'])).toEqual({
            button: 'right',
            count: 2,
            shot: null,
            verb: 'click',
            x: 300,
            y: 72,
        });
    });

    it('takes a click in a shot’s pixels', () => {
        expect(
            parseProbeArgs([
                'click',
                '--shot',
                'a.png',
                '900',
                '760',
                'left',
                '3',
            ]),
        ).toEqual({
            button: 'left',
            count: 3,
            shot: 'a.png',
            verb: 'click',
            x: 900,
            y: 760,
        });
    });

    it('takes an aim at a shot’s pixel', () => {
        expect(parseProbeArgs(['aim', 'a.png', '40', '20'])).toEqual({
            shot: 'a.png',
            verb: 'aim',
            x: 40,
            y: 20,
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
        [['aim', 'a.png', '40']],
        [['kill']],
    ])('refuses %j', (argv) => {
        expect(parseProbeArgs(argv)).toBeNull();
    });
});

describe('shotPoint', () => {
    // 1 Dec's miss (FRM-726): a window asked for 1500 wide opened 1350 wide, shot at 2×, and a guessed 1.8 drifted 80 pt
    it('reads the scale from the shot, not the asked width', () => {
        expect(shotPoint(2700, [-1539, 85, 1350, 981], 1215, 684)).toEqual({
            x: 608,
            y: 342,
        });
    });
});
