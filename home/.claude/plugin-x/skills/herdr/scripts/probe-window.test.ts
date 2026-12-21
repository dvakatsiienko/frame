import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
    afkLine,
    clickPoint,
    endHold,
    heldAround,
    isInside,
    parseProbeArgs,
    probePlace,
    readAfkLine,
    sendDo,
    shotPoint,
    sideScreen,
    threadsUnder,
} from './probe-window.ts';

describe('the side screen a probe opens on', () => {
    const side = sideScreen(
        'main 0 0 1920 1080 9c2b external\nside -1728 0 1728 1117 37d8 builtin\n',
    );

    it('refuses to open with only the main screen', () => {
        expect(() =>
            probePlace(sideScreen('main 0 0 1920 1080 9c2b external\n'), null),
        ).toThrow('side screen only');
    });

    it('opens at the side screen’s own place, or a place asked that fits it', () => {
        expect(probePlace(side, null).at).toEqual([28, 60, 1500, 950]);
        expect(probePlace(side, [0, 0, 800, 600]).at).toEqual([0, 0, 800, 600]);
    });

    it('refuses a place asked that does not fit the side screen', () => {
        expect(() => probePlace(side, [0, 0, 1920, 1080])).toThrow(
            'does not fit',
        );
    });

    it('places the window inside the side screen, left of the main one', () => {
        expect(
            sideScreen(
                'main 0 0 1920 1080 9c2b external\nside -1728 0 1728 1117 37d8 builtin\n',
            ),
        ).toEqual({
            display: '37d8',
            place: [28, 60, 1500, 950],
            screen: [-1728, 0, 1728, 1117],
        });
    });

    it('takes the MacBook screen over another side screen listed before it', () => {
        expect(
            sideScreen(
                'main 0 0 1920 1080 9c2b external\nside 1920 0 2560 1440 aa11 external\nside -1728 0 1728 1117 37d8 builtin\n',
            )?.display,
        ).toBe('37d8');
    });

    it('takes the first other screen when the MacBook screen is the main one', () => {
        expect(
            sideScreen(
                'main 0 0 1728 1117 37d8 builtin\nside 1728 0 1920 1080 9c2b external\n',
            )?.display,
        ).toBe('9c2b');
    });

    it('has no place with only the main screen', () => {
        expect(sideScreen('main 0 0 1920 1080 9c2b external\n')).toBeNull();
    });

    it('reads a window filling the side screen as inside, a point past its edge as off', () => {
        const screen = [-1728, 0, 1728, 1117];
        expect(isInside(screen, screen)).toBe(true);
        expect(isInside([-1727, 0, 1728, 1117], screen)).toBe(false);
        expect(isInside([-1728, 0, 1728, 1118], screen)).toBe(false);
    });

    it('reads a window it could not find as off the side screen', () => {
        expect(isInside([], [-1728, 0, 1728, 1117])).toBe(false);
    });

    it('reads a window on the main screen as off the side one', () => {
        expect(isInside([0, 40, 1100, 1100], [-1728, 0, 1728, 1117])).toBe(
            false,
        );
    });
});

describe('the AFK line a press prints (FRM-747)', () => {
    it('reads his yes from fleet.json when AFK is on by his press, with no ask', () => {
        expect(
            afkLine(JSON.stringify({ afk: { at: 1, by: 'hand', on: true } })),
        ).toMatch(/^AFK on: .*his yes, no ask/);
    });
    it('reads no yes when the clock turned AFK on, or nobody is named', () => {
        for (const by of ['clock', undefined, null])
            expect(
                afkLine(JSON.stringify({ afk: { at: 1, by, on: true } })),
            ).toBe(
                'AFK on, but not by his press: no yes of his, this click waits for his hands still 30 s',
            );
    });
    it('a press reads the file fresh: on, then off once he is back, then a missing file', () => {
        const file = join(
            mkdtempSync(join(tmpdir(), 'probe-afk-')),
            'fleet.json',
        );
        writeFileSync(
            file,
            JSON.stringify({ afk: { at: 1, by: 'hand', on: true } }),
        );
        const away = readAfkLine(file);
        writeFileSync(file, JSON.stringify({ afk: { at: 2, on: false } }));
        expect([away, readAfkLine(file), readAfkLine(`${file}.gone`)]).toEqual([
            expect.stringMatching(/^AFK on: .*his yes/),
            'AFK off: this click waits for his hands still 30 s',
            'AFK off: this click waits for his hands still 30 s',
        ]);
    });
    it('reads «AFK off» when it is off, the file is missing or torn', () => {
        expect(
            [
                JSON.stringify({ afk: { at: 1, on: false } }),
                undefined,
                '{"afk": {"on": tr',
                JSON.stringify({ afk: { on: 'true' } }),
            ].map(afkLine),
        ).toEqual(
            Array(4).fill('AFK off: this click waits for his hands still 30 s'),
        );
    });
});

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
    it('takes a launch with its layout, mods, kit probes and a place', () => {
        expect(
            parseProbeArgs([
                'launch',
                '--layout',
                'probe.json',
                '--also',
                'a/playground.json',
                '--mods',
                'x-herdr-chat',
                '--kit',
                'probe-grow,probe-aim',
                '--at',
                '100,100,1600,900',
                '--shared',
                'look.json',
            ]),
        ).toEqual({
            also: ['a/playground.json'],
            at: [100, 100, 1600, 900],
            kit: ['probe-grow', 'probe-aim'],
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

    it('takes a wheel step in a shot’s pixels', () => {
        expect(
            parseProbeArgs(['scroll', '--shot', 'a.png', '900', '500', '5']),
        ).toEqual({ lines: 5, shot: 'a.png', verb: 'scroll', x: 900, y: 500 });
    });

    it('takes a hover and where its shot goes', () => {
        expect(
            parseProbeArgs(['hover', '--shot', 'a.png', '900', '500', 'h.png']),
        ).toEqual({
            out: 'h.png',
            shot: 'a.png',
            verb: 'hover',
            x: 900,
            y: 500,
        });
    });

    it('takes a drag from one point to another', () => {
        expect(parseProbeArgs(['drag', '10', '20', '30', '40'])).toEqual({
            shot: null,
            to: { x: 30, y: 40 },
            verb: 'drag',
            x: 10,
            y: 20,
        });
    });

    it('takes words to type and the tab they are for', () => {
        expect(
            parseProbeArgs(['type', 'say "hi" \\o/', '--expect', 'tbA']),
        ).toEqual({ expect: 'tbA', text: 'say "hi" \\o/', verb: 'type' });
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
        [['click', '1', '2', '--hold', 'long']],
        [['click', '1', '2', 'middle']],
        [['click', '1', '2', 'right', 'abc']],
        [['click', '1', '2', 'left', '0']],
        [['click', '900', '760', 'left', '3', '--shot']],
        [['launch', '--layout', '--kit']],
        [['shot']],
        [['aim', 'a.png', '40']],
        [['scroll', '1', '2']],
        [['scroll', '1', '2', '0']],
        [['scroll', '1', '2', '1.5']],
        [['scroll', '1', '2', '3', '--shot']],
        [['drag', '1', '2', '3']],
        [['drag', '1', '2', '3', 'x']],
        [['hover', '1', '2']],
        [['hover', '1', 'x', 'h.png']],
        [['type']],
        [['type', '--expect', 'tbA']],
        [['type', 'ls\n', '--expect', 'tbA']],
        [['type', 'a\tb', '--expect', 'tbA']],
        [['type', 'x'.repeat(61), '--expect', 'tbA']],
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

describe('a do holds his front app around the command', () => {
    const steps: string[] = [];
    const start = () => {
        steps.push('hold');
        return {
            read: () => {
                steps.push('read');
                return '1 40';
            },
        };
    };

    it('starts the hold before the command and reads it after', () => {
        steps.length = 0;
        const out = heldAround(start, () => {
            steps.push('do');
            return 'ok';
        });
        expect([steps, out]).toEqual([
            ['hold', 'do', 'read'],
            { held: '1 40', result: 'ok' },
        ]);
    });

    it('still ends the hold when the command throws', () => {
        steps.length = 0;
        expect(() =>
            heldAround(start, () => {
                throw new Error('refused');
            }),
        ).toThrow('refused');
        expect(steps).toEqual(['hold', 'read']);
    });
});

describe('the end of a hold', () => {
    const run = (lines: string[]) => {
        const steps: string[] = [];
        let now = 0;
        const line = endHold({
            kill: () => steps.push('kill'),
            now: () => now,
            // a line, once written, stays
            out: () =>
                lines.length > 1 ? (lines.shift() ?? '') : (lines[0] ?? ''),
            sleep: (ms) => {
                now += ms;
                steps.push(`sleep ${ms}`);
            },
            stop: () => steps.push(`stop at ${now}`),
        });
        return { line, steps };
    };

    it('runs 1.5 s past the do’s own end, then stops and reads its line', () => {
        const { line, steps } = run(['', '', '1 40']);
        expect([line, steps]).toEqual([
            '1 40',
            ['sleep 1500', 'stop at 1500', 'sleep 20', 'sleep 20'],
        ]);
    });

    it('kills a hold whose line never came', () => {
        const { line, steps } = run([]);
        expect([line, steps.at(-1)]).toEqual(['', 'kill']);
    });
});

describe('a tab the probe makes goes last, behind his threads', () => {
    const sent = (command: string, args: Record<string, unknown>) => {
        const calls: unknown[] = [];
        const done = sendDo(
            (...call) => {
                calls.push(call);
                return { code: 0, out: '{"tab":"tbNew"}' };
            },
            command,
            args,
        );
        return { calls, done };
    };

    it.each([[{ name: 'p' }], [{ focus: true, name: 'p' }]])(
        'makes it unfocused for %j, then shows it in the probe',
        (args) => {
            const { calls, done } = sent('tab.new', args);
            expect(calls).toEqual([
                ['tab.new', { focus: false, name: 'p' }],
                ['tab.select', { id: 'tbNew' }],
            ]);
            expect(done).toMatchObject({ isShown: true });
        },
    );

    it('leaves it unshown when asked', () => {
        expect(sent('tab.new', { focus: false }).calls).toEqual([
            ['tab.new', { focus: false }],
        ]);
    });

    it('passes every other command as it came', () => {
        expect(sent('tab.close', { id: 'tbA' }).calls).toEqual([
            ['tab.close', { id: 'tbA' }],
        ]);
    });
});

describe('the threads a run ends at its close', () => {
    // terminal 10 is the run's: a shell, claude 12 under it; his thread 30 runs in terminal 20, both under herdr-core 5
    const parents = new Map([
        [5, 1],
        [10, 5],
        [11, 10],
        [12, 11],
        [20, 5],
        [30, 20],
    ]);
    const his = { name: 'clio', pid: 30, sessionId: 'his' };
    const probes = { name: 'wake-probe', pid: 12, sessionId: 'probe' };

    it('ends a thread its tab started and leaves one it did not alone', () => {
        expect(threadsUnder([10], [his, probes], parents)).toEqual([probes]);
    });

    it('ends nothing when its terminals are gone', () => {
        expect(threadsUnder([], [his, probes], parents)).toEqual([]);
    });
});
