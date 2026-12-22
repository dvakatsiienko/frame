import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';

import { fixture } from '../_shared/emoji-fixture.ts';
import { holdEmoji } from '../_shared/emoji-names.js';
import type { FleetState, ThreadState } from './band.js';
import {
    bandButtons,
    bandOf,
    isMeterOver,
    meterMarks,
    meterNumber,
    meterParts,
    meterTip,
    overrideOf,
    pendingOf,
    pressesWaiting,
    stateLine,
    stateParts,
    statesShown,
    turnClock,
    weekOf,
} from './band.js';
import { PENDING_MS, pressLine } from './band-press.js';
import { THREADS_STALE_MS } from './thread-facts.js';
import { appliedOf, autoWindOf, windOf } from './wind-lines.js';

vi.mock('herdr', () => ({ home: () => '/nowhere' }));

const deck = {
    at: 1000,
    threads: { '7': { context: 40, wait: 'waiting on 🦉 clio', week: 57 } },
};

describe('the band reads its own thread from the deck', () => {
    test("the chat's thread gets its three facts, fresh", () => {
        expect(bandOf(deck, 7, 1000)).toEqual({
            context: 40,
            isStale: false,
            wait: 'waiting on 🦉 clio',
            week: 57,
        });
    });

    test('another thread in the deck never shows here', () => {
        expect(bandOf(deck, 8, 1000).wait).toBeNull();
    });

    test('nothing published yet, or no thread pid known, draws empty rows', () => {
        const empty = { context: null, isStale: false, wait: null, week: null };
        expect(bandOf(undefined, 7, 1000)).toEqual(empty);
        expect(bandOf(deck, null, 1000)).toEqual(empty);
    });

    test('facts the deck stopped publishing past two beats read stale', () => {
        expect(bandOf(deck, 7, 1000 + THREADS_STALE_MS).isStale).toBe(false);
        expect(bandOf(deck, 7, 1001 + THREADS_STALE_MS).isStale).toBe(true);
    });

    test('a malformed value draws empty, never a guess', () => {
        expect(
            bandOf({ at: 'x', threads: { '7': { context: 'big' } } }, 7, 1000)
                .context,
        ).toBeNull();
        expect(
            bandOf({ at: 1000, threads: { '7': { context: 'big' } } }, 7, 1000)
                .context,
        ).toBeNull();
    });
});

describe("the band's buttons, as his crop showed them (FRM-565 slice 2)", () => {
    const now = Date.parse('2026-11-10T21:00:00Z');
    const off = { isDeckShown: true, override: { isOn: false } };
    const keys = (state: Parameters<typeof bandButtons>[0]) =>
        bandButtons(state).map((b) => [b.key, b.isOn, b.isLive]);
    const thread: ThreadState = { hot: null, wind: null };
    const fleet: FleetState = {
        afk: { at: null, on: false },
    };

    test('with no state file yet the four thread buttons stay greyed', () => {
        expect(keys(off)).toEqual([
            ['wind', false, false],
            ['auto', false, false],
            ['hot', false, false],
            ['afk', false, false],
            ['override', false, true],
            ['settings', false, true],
            ['board', true, true],
        ]);
    });

    test("with the thread's state file and fleet.json, wind, hot and AFK are live", () => {
        expect(keys({ ...off, fleet, thread }).slice(0, 4)).toEqual([
            ['wind', false, true],
            ['auto', false, false],
            ['hot', false, true],
            ['afk', false, true],
        ]);
    });

    test('each reads on from the state the stash wrote, never from a press', () => {
        const on = bandButtons({
            ...off,
            fleet: {
                afk: { at: 5, on: true },
            },
            thread: { hot: { since: 5 }, wind: 'writing' },
        });
        expect(
            on
                .filter((b) => b.key !== 'auto')
                .slice(0, 3)
                .map((b) => b.isOn),
        ).toEqual([true, true, true]);
    });

    test('a wind the stash cancelled or refused reads off', () => {
        for (const wind of ['cancelled', 'refused'])
            expect(
                bandButtons({ ...off, fleet, thread: { hot: null, wind } })[0]
                    ?.isOn,
            ).toBe(false);
    });

    test('a tooltip names the button, with no press explanation (dima, 23:08)', () => {
        const since = new Date(2026, 10, 10, 22, 20).getTime();
        const tips = (state: Parameters<typeof bandButtons>[0]) =>
            bandButtons(state).map((b) => b.tip);
        expect(tips(off)).toEqual([
            'second wind',
            'second wind auto',
            'keep hot',
            'afk',
            'operator override',
            'settings',
            'deck',
        ]);
        expect(
            tips({
                ...off,
                fleet: { afk: { at: 5, on: true } },
                override: { isOn: true, since: 'x' },
                pending: { afk: { at: 1, on: false } },
                thread: { hot: { since }, wind: null },
            }).slice(2, 5),
        ).toEqual(['keep hot: on since 22:20', 'afk', 'operator override']);
    });

    test("the wind button draws the cc band's lifecycle emoji for the thread's wind", () => {
        const emoji = (wind: string | null) =>
            bandButtons({ ...off, fleet, thread: { hot: null, wind } })[0]
                ?.emoji;
        expect(
            [
                null,
                'asked',
                'writing',
                'refreshing',
                'cancelled',
                'refused',
            ].map(emoji),
        ).toEqual(['🐦‍🔥', '🥚', '✍️', '🌀', '↩️', '🛑']);
    });

    test("the 🐦‍🔥, 🔥 and 💨 are the emoji store's", () => {
        holdEmoji({ afk: '🍇', 'keep-hot': '🌶️', 'second-wind': '🦅' });
        const drawn = bandButtons({
            ...off,
            fleet,
            thread: { hot: null, wind: null },
        });
        holdEmoji(fixture);
        expect(
            ['wind', 'hot', 'afk'].map(
                (key) => drawn.find((b) => b.key === key)?.emoji,
            ),
        ).toEqual(['🦅', '🌶️', '🍇']);
    });

    test('a wind press waiting on the stash draws the state it asked for', () => {
        const wind = (on: boolean, was: string | null) =>
            bandButtons({
                ...off,
                fleet,
                pending: { wind: { at: 1, on } },
                thread: { hot: null, wind: was },
            })[0]?.emoji;
        expect(wind(true, null)).toBe('🥚');
        expect(wind(false, 'asked')).toBe('🐦‍🔥');
    });

    test('a press waiting on the stash shows its new state until the stash answers', () => {
        const pending = { hot: { at: 1, on: true } };
        expect(
            bandButtons({ ...off, fleet, pending, thread })[2],
        ).toMatchObject({ isOn: true, isPending: true });
    });

    test('the board reads off while the deck is hidden', () => {
        expect(keys({ ...off, isDeckShown: false })[6]).toEqual([
            'board',
            false,
            true,
        ]);
    });

    test('an override granted and not yet past its until reads on, since its time', () => {
        const store = { prs: { at: '2026-11-10T14:37:38Z', by: 'word' } };
        expect(overrideOf(store, now)).toEqual({
            isOn: true,
            since: '2026-11-10T14:37:38Z',
        });
    });

    test('an override past its until, or with no one behind it, reads off', () => {
        expect(
            overrideOf(
                { prs: { at: 'x', by: 'word', until: '2026-11-10T20:00:00Z' } },
                now,
            ).isOn,
        ).toBe(false);
        expect(overrideOf({ prs: { at: 'x', by: '' } }, now).isOn).toBe(false);
        expect(overrideOf(null, now).isOn).toBe(false);
    });
});

describe('the 🔓 is his to press (o95)', () => {
    const off = { isDeckShown: true, override: { isOn: false } };
    const lock = (state: Parameters<typeof bandButtons>[0]) =>
        bandButtons(state).find((b) => b.key === 'override');

    test('it is live with no state file, since the store is read directly', () => {
        expect(lock(off)?.isLive).toBe(true);
    });

    test('a press the store has not answered shows the state it asked for, pending', () => {
        expect(
            lock({ ...off, pending: { override: { at: 1, on: true } } }),
        ).toMatchObject({ isOn: true, isPending: true });
    });

    test('with no press waiting it reads the store', () => {
        expect(
            lock({ ...off, override: { isOn: true, since: 'x' } }),
        ).toMatchObject({ isOn: true, isPending: false });
    });
});

describe('the band follows a press made on the deck (dima, 23:42)', () => {
    const now = 1_000_000;
    const file = [
        { at: now - 30_000, button: 'hot', on: true, sid: 'me' },
        { at: now - 3000, button: 'hot', on: false, sid: 'me' },
        { at: now - 2000, button: 'hot', on: true, sid: 'other' },
        { at: now - 1000, button: 'afk', on: true },
    ]
        .map((l) => `${JSON.stringify(l)}\n`)
        .join('');

    test("the press file's newest press per button is pending, its thread's only", () => {
        expect(pendingOf(file, 'me', now)).toEqual({
            afk: { at: now - 1000, on: true },
            hot: { at: now - 3000, on: false },
        });
    });

    test('a 🔓 press from another chat is pending here too, so a click here never repeats it', () => {
        const press = { at: now - 1000, button: 'override', on: true };
        expect(pendingOf(JSON.stringify(press), 'me', now)).toEqual({
            override: { at: now - 1000, on: true },
        });
    });

    test('a press past the wait is no longer pending', () => {
        expect(pendingOf(file, 'me', now + 60_000)).toEqual({});
    });

    test('a deck press draws on the band before the state file reads it', () => {
        const hot = bandButtons({
            fleet: {
                afk: { at: null, on: false },
            },
            isDeckShown: true,
            override: { isOn: false },
            pending: pendingOf(file, 'me', now),
            thread: { hot: { since: 5 }, wind: null },
        })[2];
        expect(hot).toMatchObject({ isOn: false, isPending: true });
    });
});

describe('the state card over the quill (PK-384)', () => {
    test('a working thread reads what it does, else «Working…»', () => {
        expect(stateLine({ isWorking: true, msg: 'Adding the line' })).toBe(
            'Adding the line',
        );
        expect(stateLine({ isWorking: true, msg: null })).toBe('working…');
    });

    test('an idle thread reads its wait line, the old wait row folded in', () => {
        expect(
            stateLine({ isWorking: false, wait: 'waiting on 🦉 clio' }),
        ).toBe('🔭 waiting on 🦉 clio');
        expect(stateLine({ isWorking: false, wait: null })).toBe('idle');
    });

    test('a wait that already leads with 🔭 keeps one', () => {
        expect(
            stateLine({ isWorking: false, wait: '🔭 waiting on 🦉 clio' }),
        ).toBe('🔭 waiting on 🦉 clio');
    });

    test('a thread asking him says so, never «Idle»', () => {
        expect(
            stateLine({ isBlocked: true, isWorking: false, wait: null }),
        ).toBe('waiting on you');
    });

    test('a stuck turn says why Stop does nothing', () => {
        expect(stateLine({ isStuck: true, isWorking: true })).toMatch(
            /background task/,
        );
    });
});

describe('the status in the text box’s bottom bar (FRM-610)', () => {
    test('an idle thread draws a ring, no clock, no Stop', () => {
        expect(
            stateParts({ hasTurnAt: false, isStuck: false, status: 'idle' }),
        ).toEqual({ hasClock: false, hasStop: false, mark: 'ring' });
    });

    test('a working thread spins, its turn clock and Stop beside the line', () => {
        expect(
            stateParts({ hasTurnAt: true, isStuck: false, status: 'working' }),
        ).toEqual({ hasClock: true, hasStop: true, mark: 'spinner' });
    });

    test('a stuck turn hides Stop, which would do nothing', () => {
        expect(
            stateParts({ hasTurnAt: true, isStuck: true, status: 'working' })
                .hasStop,
        ).toBe(false);
    });
});

describe('the meters: no words, the numbers in a tooltip (PK-384)', () => {
    const wind = { must: 55, notice: 45 };
    const hues = (row: {
        name: string;
        pct: number | null;
        isOver?: boolean;
    }) => meterParts(row, wind).map((p) => [p.hue, p.from, p.to]);

    test('🧠 turns amber at the heads-up line and coral at the must line', () => {
        expect(hues({ name: 'ctx', pct: 61 })).toEqual([
            ['lilac', 0, 45],
            ['amber', 45, 55],
            ['coral', 55, 61],
        ]);
    });

    test('⛽ over the pace turns its whole fill coral', () => {
        expect(hues({ isOver: true, name: '5h', pct: 31 })).toEqual([
            ['coral', 0, 31],
        ]);
    });

    test('an empty or unread meter draws no fill', () => {
        expect(hues({ name: 'week', pct: 0 })).toEqual([]);
        expect(hues({ name: 'ctx', pct: null })).toEqual([]);
    });

    test('🧠 marks the wind lines on the seams, a pixel further left each', () => {
        expect(meterMarks({ name: 'ctx', pct: 20 }, wind)).toEqual([
            { at: 45, ink: '9e', shift: -1 },
            { at: 55, ink: '9e', shift: -2 },
        ]);
    });

    test('the number turns red past its own limit', () => {
        expect(isMeterOver({ name: 'ctx', pct: 61 }, wind, 80)).toBe(true);
        expect(isMeterOver({ name: 'ctx', pct: 50 }, wind, 80)).toBe(false);
        expect(isMeterOver({ name: 'week', pct: 80 }, wind, 80)).toBe(true);
        expect(
            isMeterOver({ isOver: true, name: '5h', pct: 31 }, wind, 80),
        ).toBe(true);
    });

    test('the week number rounds up as the usage page does, the context to nearest', () => {
        expect([
            meterNumber('week', 92.4),
            meterNumber('week', 93),
            meterNumber('ctx', 28.4),
            meterNumber('week', null),
        ]).toEqual(['93%', '93%', '28%', '—']);
    });

    test('the tooltip names what the meter measures, in his words', () => {
        expect(meterTip('ctx', 28.4)).toBe('thread context');
        expect(meterTip('5h', 24)).toBe('usage: 5-hour window');
        expect(meterTip('week', null)).toBe('usage: weekly: not read yet');
    });
});

describe('🍃 second wind auto sits right of 🐦‍🔥 (FRM-625)', () => {
    const base = {
        fleet: null,
        isDeckShown: true,
        override: { isOn: false },
        thread: { hot: null, wind: null },
    };
    const leaf = (state: Parameters<typeof bandButtons>[0]) =>
        bandButtons(state)[1];

    test('it follows the wind button, named by its hover, lit while the key reads on', () => {
        expect(bandButtons({ ...base, autoWind: true })[0]?.key).toBe('wind');
        expect(leaf({ ...base, autoWind: true })).toMatchObject({
            emoji: '🍃',
            isLive: true,
            isOn: true,
            key: 'auto',
            tip: 'second wind auto',
        });
        expect(leaf({ ...base, autoWind: false })).toMatchObject({
            isLive: true,
            isOn: false,
        });
    });

    test('with auto second wind switched off for the fleet, 🍃 is not on the band', () => {
        expect(
            bandButtons({ ...base, autoWind: true, hasAutoWind: false }).map(
                (b) => b.key,
            ),
        ).toEqual(['wind', 'hot', 'afk', 'override', 'settings', 'board']);
    });

    test('with no thread, or one missing from the store, it stays greyed', () => {
        expect(leaf({ ...base, autoWind: null })?.isLive).toBe(false);
        expect(leaf({ ...base, autoWind: true, thread: null })?.isLive).toBe(
            false,
        );
    });

    test("another thread's state never stays on the band once the shown thread changed", () => {
        const fleet = {
            afk: { at: 1, on: false },
        };
        const states = {
            fleet,
            presses: { wind: { at: 1, on: true } },
            thread: { hot: { since: 5 }, sid: 'thread-a', wind: 'asked' },
        };
        expect(statesShown(states, false)).toEqual({
            fleet,
            presses: {},
            thread: null,
        });
        expect(statesShown(states, true)).toBe(states);
    });

    // his AFK turns clio's 🍃 on though she pressed it off, and only the store says so
    test("it is the thread's own as the stash applies it, unknown for a thread its store does not hold", () => {
        const applied = appliedOf(
            JSON.stringify({
                applied: {
                    sessions: {
                        s1: { auto: true, pid: 1 },
                        s2: { auto: false, pid: 2 },
                    },
                },
            }),
        );
        expect(
            ['s1', 's2', 's3', null].map((sid) => autoWindOf(applied, sid)),
        ).toEqual([true, false, null, null]);
        expect(
            [null, 'not json', '{"applied":4}'].map((text) =>
                autoWindOf(appliedOf(text), 's1'),
            ),
        ).toEqual([null, null, null]);
    });

    test('a press shows at once, on its own thread alone, until the store holds it', () => {
        const now = 1_000_000;
        const line = JSON.stringify(pressLine('auto', false, 's1', now - 1000));
        const read = bandButtons({ ...base, autoWind: true });
        const pending = pressesWaiting(
            {},
            pendingOf(line, 's1', now),
            read,
            now,
        );
        expect([
            leaf({ ...base, autoWind: true, pending })?.isOn,
            pendingOf(line, 's2', now),
            pressesWaiting(
                pending,
                {},
                bandButtons({ ...base, autoWind: false }),
                now,
            ),
        ]).toEqual([false, {}, {}]);
    });
});

describe('a press waits until the state reads it', () => {
    const now = 1_000_000;
    const read = bandButtons({
        fleet: { afk: { at: null, on: true } },
        isDeckShown: true,
        override: { isOn: false },
        thread: { hot: null, wind: null },
    });

    test('a press the state already reads waits no more', () => {
        expect(
            pressesWaiting(
                { afk: { at: now - 1000, on: true } },
                {},
                read,
                now,
            ),
        ).toEqual({});
    });

    test("the newer of the band's press and the file's wins", () => {
        expect(
            pressesWaiting(
                { hot: { at: now - 3000, on: true } },
                { hot: { at: now - 1000, on: false } },
                read,
                now,
            ),
        ).toEqual({});
        expect(
            pressesWaiting(
                { hot: { at: now - 1000, on: true } },
                { hot: { at: now - 3000, on: false } },
                read,
                now,
            ),
        ).toEqual({ hot: { at: now - 1000, on: true } });
    });

    test('a 🔥 or 🐦‍🔥 press the stash took waits no more, whatever it made of it', () => {
        const own = {
            hot: { at: now - 2000, on: true },
            wind: { at: now - 1000, on: true },
        };
        expect(
            [now - 3000, now - 2000, now - 1000].map((taken) =>
                Object.keys(pressesWaiting(own, {}, read, now, taken)),
            ),
        ).toEqual([['hot', 'wind'], ['wind'], []]);
    });

    test('a 🍃 or 💨 press answered in a file of its own waits no more once that file is read', () => {
        const own = {
            afk: { at: now - 2000, on: false },
            auto: { at: now - 1000, on: false },
        };
        const drawn = bandButtons({
            autoWind: true,
            fleet: { afk: { at: null, on: true } },
            isDeckShown: true,
            override: { isOn: false },
            thread: null,
        } as never);
        const waiting = (answered: { afk?: number; auto?: number }) =>
            Object.keys(
                pressesWaiting(own, {}, drawn, now, now, answered),
            ).sort();
        expect([
            waiting({ auto: 0 }),
            waiting({}),
            waiting({ afk: now - 2000, auto: now }),
        ]).toEqual([['afk', 'auto'], ['afk'], []]);
    });

    test('a press the stash never answered waits no more after its wait', () => {
        expect(
            pressesWaiting(
                { hot: { at: now - PENDING_MS, on: true } },
                {},
                read,
                now,
            ),
        ).toEqual({});
    });
});

describe('the turn clock reads in whole minutes', () => {
    test.each([
        [20_000, '<1 min'],
        [4 * 60_000 + 59_000, '4 min'],
        [65 * 60_000, '1 h 05 min'],
    ])('%i ms reads «%s»', (ms, line) => {
        expect(turnClock(ms)).toBe(line);
    });
});

describe('the 🐦‍🔥 glows near its second wind (FRM-620:W47)', () => {
    const store = (notice: number) =>
        JSON.stringify({ applied: { 'wind-at': 65, 'wind-notice': notice } });
    const isNear = (
        context: number,
        notice: number,
        more: Partial<Parameters<typeof bandButtons>[0]> = {},
        wind: string | null = null,
    ) =>
        bandButtons({
            autoWind: true,
            isDeckShown: true,
            override: { isOn: false },
            thread: { context, hot: null, wind },
            windNotice: windOf(store(notice)).notice,
            ...more,
        })[0]?.isNear;

    test('from the heads-up line the store holds, never below it', () => {
        expect(isNear(54, 55)).toBe(false);
        expect(isNear(56, 55)).toBe(true);
        expect(isNear(56, 70)).toBe(false);
    });

    test('never with its 🍃 off, or auto off for the fleet', () => {
        expect(isNear(56, 55, { autoWind: false })).toBe(false);
        expect(isNear(56, 55, { hasAutoWind: false })).toBe(false);
    });

    test('never while a wind runs: its own emoji shows that', () => {
        for (const wind of ['asked', 'writing', 'refreshing'])
            expect(isNear(56, 55, {}, wind)).toBe(false);
    });
});

describe("every state of the stash's wind draws its own emoji", () => {
    const types = readFileSync(
        new URL(
            '../../../../.claude/plugin-x/mods/x-mod-stash/types/stash.d.ts',
            import.meta.url,
        ),
        'utf8',
    );
    const states = [
        ...(types
            .match(/type StashWind = \{\s*state:([^;]*);/)?.[1]
            ?.matchAll(/'(\w+)'/g) ?? []),
    ].map((m) => m[1] as string);

    test('its states are read from its own type', () => {
        expect(states).toContain('writing');
    });

    test.each(states)('%s', (wind) => {
        const [bird] = bandButtons({
            isDeckShown: true,
            override: { isOn: false },
        });
        const [button] = bandButtons({
            isDeckShown: true,
            override: { isOn: false },
            thread: { hot: null, wind },
        });
        expect(button?.emoji).not.toBe(bird?.emoji);
        expect(button?.tip).not.toBe(bird?.tip);
    });
});

describe("the opening screen reads the account's week", () => {
    const now = 1_797_500_000_000;
    const file = (resets_at: number) => ({
        rate_limits: { seven_day: { resets_at, used_percentage: 68 } },
    });

    test('as the usage file holds it', () => {
        expect(weekOf(file(now / 1000 + 3600), now)).toBe(68);
    });

    test('as 0 once its window reset', () => {
        expect(weekOf(file(now / 1000 - 1), now)).toBe(0);
    });
});
