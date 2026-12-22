import { describe, expect, test } from 'vitest';

import { createKeyPress } from '../_shared/keypress.js';
import {
    READ_STALL_MS,
    askRounds,
    cardPaint,
    createSerial,
    hotOf,
    hotPresses,
    steerKeyAct,
    tickAll,
    tickAllTakes,
} from './orbit.js';
import { phasesOf } from './phase-rules.js';
import { isPitched, next, pressState } from './press.js';
import { type Ask, asksOf } from './session-state.js';
import { withPending } from './ticks-file.js';

/** the reload chain on a fake clock, each run timed by it */
function serialOn(clock: ReturnType<typeof fakeClock>) {
    const chain = createSerial(clock.now);
    return Object.assign(
        (run: Parameters<typeof chain>[0]) => chain(run, clock.after),
        { state: chain.state },
    );
}

/** a clock that moves only when a test says so: each timer fires once `pass` reaches it */
function fakeClock() {
    let now = 0;
    const timers = new Set<{ at: number; fire: () => void }>();
    return {
        after(ms: number, fire: () => void) {
            const timer = { at: now + ms, fire };
            timers.add(timer);
            return { cancel: () => timers.delete(timer) };
        },
        armed: () => timers.size,
        now: () => now,
        pass(ms: number) {
            now += ms;
            for (const timer of [...timers])
                if (timer.at <= now) {
                    timers.delete(timer);
                    timer.fire();
                }
        },
    };
}

const SID = 's1';
const ask: Ask = {
    area: null,
    areaEmoji: null,
    asked: null,
    before: null,
    body: null,
    id: 'o1',
    isLocked: false,
    kind: null,
    link: null,
    mark: null,
    origin: null,
    pick: 'yes',
    round: null,
    text: 'push FRM-1',
    title: null,
};

describe('the panel reads the state file the stash writes', () => {
    test('an open ask shows with its id, text and pick', () => {
        const state = { asks: [{ id: 'o1', pick: 'yes', text: 'push FRM-1' }] };
        expect(asksOf(state)).toEqual([ask]);
    });

    test('an ask’s link comes with it: the linked look card he opens', () => {
        const state = {
            asks: [
                {
                    id: 'o2',
                    kind: 'look',
                    link: '/Users/dima/.local/state/looks/FRM-638/look.md',
                    text: 'look: the new chat',
                },
            ],
        };
        expect(asksOf(state)[0]?.link).toBe(
            '/Users/dima/.local/state/looks/FRM-638/look.md',
        );
    });

    test('a link that is no string is none', () => {
        const state = { asks: [{ id: 'o3', link: 7, text: 'x' }] };
        expect(asksOf(state)[0]?.link).toBeNull();
    });

    test('a session with no state file yet has no asks and no phases', () => {
        expect(asksOf(null)).toEqual([]);
        expect(phasesOf(null)).toEqual([]);
    });

    test('the phases come from the plan the stash wrote', () => {
        expect(phasesOf({ plan: { lines: ['now: a', 'next: b'] } })).toEqual([
            'now: a',
            'next: b',
        ]);
        expect(phasesOf({ plan: null })).toEqual([]);
    });
});

describe('a keep-hot button on each deck row (dima, 23:16)', () => {
    const now = new Date(2026, 10, 10, 23, 0).getTime();
    const since = new Date(2026, 10, 10, 22, 20).getTime();

    test('a row reads hot from its state file, its tooltip the time it went on', () => {
        expect(hotOf({ since }, undefined, now)).toEqual({
            isOn: true,
            isPending: false,
            tip: 'keep hot: on since 22:20',
        });
        expect(hotOf(null, undefined, now)).toEqual({
            isOn: false,
            isPending: false,
            tip: 'keep hot',
        });
    });

    test('a press not answered yet draws the state it asked for, until a minute passes', () => {
        expect(hotOf(null, { at: now - 1000, on: true }, now)).toMatchObject({
            isOn: true,
            isPending: true,
        });
        expect(hotOf(null, { at: now - 61_000, on: true }, now).isOn).toBe(
            false,
        );
        expect(
            hotOf({ since }, { at: now - 1000, on: true }, now).isPending,
        ).toBe(false);
    });
});

describe('the deck follows a press made on the band (dima, 23:42)', () => {
    const now = 1_000_000;
    const file = [
        { at: now - 5000, button: 'hot', on: true, sid: 'a' },
        { at: now - 3000, button: 'hot', on: false, sid: 'a' },
        { at: now - 2000, button: 'wind', on: true, sid: 'a' },
        { at: now - 1000, button: 'hot', on: true, sid: 'b' },
    ]
        .map((l) => `${JSON.stringify(l)}\n`)
        .join('');

    test("each thread's newest hot press, from whichever band wrote it", () => {
        expect(hotPresses(file)).toEqual(
            new Map([
                ['a', { at: now - 3000, on: false }],
                ['b', { at: now - 1000, on: true }],
            ]),
        );
    });

    test('a press waits for the stash past its slow shelf write (about 16 s)', () => {
        expect(
            hotOf({ since: 1 }, { at: now - 17_000, on: false }, now).isOn,
        ).toBe(false);
    });
});

describe("«tick all» ticks one thread's open asks (FRM-589)", () => {
    const open = (id: string): Ask => ({
        ...ask,
        id,
        text: `ask ${id}`,
    });
    function shelf(files: Record<string, string | null>) {
        return {
            read: async (path: string) => files[path] ?? null,
            write: async (path: string, text: string) => {
                files[path] = text;
                return null;
            },
        };
    }
    const none = () => undefined;
    const allOpen = () => 'ready' as const;
    const lines = (text: string | null | undefined) =>
        (text ?? '')
            .trimEnd()
            .split('\n')
            .filter(Boolean)
            .map((l) => JSON.parse(l));

    test("a press on A writes three tick lines in A's file, B's file unchanged", async () => {
        const files: Record<string, string | null> = { 't/B.jsonl': 'b\n' };
        const rows = [
            { asks: [open('o1'), open('o2')], sid: 'B', taken: 0 },
            { asks: [open('o1'), open('o2'), open('o3')], sid: 'A', taken: 0 },
        ];
        await tickAll(shelf(files), 't', rows, 'A', allOpen, none, 7);
        expect(lines(files['t/A.jsonl'])).toEqual(
            ['o1', 'o2', 'o3'].map((id, i) => ({
                at: 7 + i,
                id,
                pick: 'yes',
                text: `ask ${id}`,
                verdict: 'tick',
            })),
        );
        expect(files['t/B.jsonl']).toBe('b\n');
    });

    test('an ask with no pick writes its text alone (FRM-661)', async () => {
        const files: Record<string, string | null> = {};
        const rows = [
            { asks: [{ ...open('o1'), pick: null }], sid: 'A', taken: 0 },
        ];
        await tickAll(shelf(files), 't', rows, 'A', allOpen, none, 1);
        expect(lines(files['t/A.jsonl'])[0]).not.toHaveProperty('pick');
    });

    test('an ask already ticked or replayed is left as it is', () => {
        const shown = new Map([
            ['o1', 'pitch' as const],
            ['o2', 'pitch' as const],
        ]);
        const asks = [open('o1'), open('o2'), open('o3')];
        expect(
            tickAllTakes(asks, (id) => shown.get(id) ?? 'ready').map(
                (a) => a.id,
            ),
        ).toEqual(['o3']);
    });

    test("a steer typed in an ask's box rides its tick", async () => {
        const files: Record<string, string | null> = {};
        const rows = [{ asks: [open('o1')], sid: 'A', taken: 0 }];
        await tickAll(shelf(files), 't', rows, 'A', allOpen, () => ' go b ', 1);
        expect(lines(files['t/A.jsonl'])[0].steer).toBe('go b');
    });

    test('a thread with no open ask writes nothing', async () => {
        const files: Record<string, string | null> = {};
        const rows = [
            { asks: [{ ...open('o1'), id: null }], sid: 'A', taken: 0 },
        ];
        expect(
            await tickAll(shelf(files), 't', rows, 'A', allOpen, none, 1),
        ).toEqual([]);
        expect(
            await tickAll(shelf(files), 't', rows, 'Z', allOpen, none, 1),
        ).toEqual([]);
        expect(files).toEqual({});
    });
});

// FRM-620 W1, W2, W13: an ask clio updates under the same id clears his old steer and shows «updated»
describe('an ask updated under its id', () => {
    const row = (text: string, pick = 'yes') => [
        { asks: [{ id: 'o1', pick, text }], sid: 's' },
    ];

    test('an ask seen the first time is not an update', () => {
        expect(askRounds({}, row('ship it?')).updated).toEqual([]);
    });

    test('a new text under the same id is an update', () => {
        const { seen } = askRounds({}, row('ship it?'));
        expect(askRounds(seen, row('ship it now?')).updated).toEqual(['s:o1']);
    });

    test('a new pick under the same id is an update too', () => {
        const { seen } = askRounds({}, row('ship it?'));
        expect(askRounds(seen, row('ship it?', 'no')).updated).toEqual([
            's:o1',
        ]);
    });

    test('an unchanged ask is no update, and an ask that left is forgotten', () => {
        const { seen } = askRounds({}, row('ship it?'));
        expect(askRounds(seen, row('ship it?')).updated).toEqual([]);
        expect(askRounds(seen, []).seen).toEqual({});
    });
});

// FRM-757:W5, W6, W9: Enter and ⌘ act as in the quill, ⌥ makes it a replay
describe('a chord in a steer box against where the ask stands', () => {
    const CHORDS = {
        'alt-enter': { isPush: false, verdict: 'replay' },
        'cmd-alt-enter': { isPush: true, verdict: 'replay' },
        'cmd-enter': { isPush: true, verdict: 'tick' },
        enter: { isPush: false, verdict: 'tick' },
    } as const;
    const back = { isPush: false, verdict: 'untick' };
    const on = (verdict: 'tick' | 'replay', isPush = false) => ({
        isPush,
        phase: 'read' as const,
        verdict,
    });
    const { enter } = CHORDS;
    const alt = CHORDS['alt-enter'];
    const cmd = CHORDS['cmd-enter'];
    const both = CHORDS['cmd-alt-enter'];
    test.each([
        ['nothing pressed', null, enter, cmd, alt, both],
        ['a pitched tick', on('tick'), back, cmd, alt, both],
        ['a pitched replay', on('replay'), enter, cmd, back, both],
        ['a pushed tick', on('tick', true), null, null, alt, both],
        ['a pushed replay', on('replay', true), enter, cmd, null, null],
        [
            'a caught ask',
            { phase: 'catch' as const, verdict: 'tick' as const },
            null,
            null,
            null,
            null,
        ],
    ])('%s', (_what, press, ...want) => {
        const rows = [{ asks: [{ ...ask }], sid: SID }];
        const act = (chord: (typeof CHORDS)[keyof typeof CHORDS]) =>
            steerKeyAct(rows, `${SID}:o1`, chord, () => press)?.act;
        expect([enter, cmd, alt, both].map(act)).toEqual(want);
    });
});

describe('a reload lands whole and alone: a ticked ask never flips back (FRM-628)', () => {
    const row = (sid: string, asks: Ask[]) => ({
        asks,
        pending: new Map(),
        phases: [] as string[],
        sid,
        taken: 0,
    });

    test('each row comes back with its presses read before anything draws it', async () => {
        const tick = JSON.stringify({ at: 1, id: 'o1', verdict: 'tick' });
        const rows = await withPending([row(SID, [ask])], async () => tick);
        expect(rows[0]?.pending.get('o1')).toBe('tick');
    });

    // a read the chain let go as stalled still runs: it must never write into the rows the deck draws
    test('the rows it is handed stay as they were', async () => {
        const kept = row(SID, [ask]);
        const was = kept.pending;
        await withPending([kept], async () =>
            JSON.stringify({ at: 1, id: 'o1', verdict: 'tick' }),
        );
        expect(kept.pending).toBe(was);
    });

    test('a row with no asks and no plan reads no ticks file', async () => {
        const read: string[] = [];
        await withPending([row(SID, [])], async (sid) => {
            read.push(sid);
            return null;
        });
        expect(read).toEqual([]);
    });

    // FRM-648 step 113b: dima's deck sat empty at 14:41 behind a read that never settled, until a relaunch
    test('a read that never settles stalls the chain, and the next read starts', async () => {
        const clock = fakeClock();
        const serial = serialOn(clock);
        const stuck = serial(() => new Promise<void>(() => {}));
        await Promise.resolve();
        expect(serial.state().phase).not.toBe('stalled');
        clock.pass(READ_STALL_MS);
        await stuck;
        expect(serial.state().phase).toBe('stalled');
        let isRun = false;
        await serial(async () => {
            isRun = true;
        });
        expect(isRun).toBe(true);
        expect(serial.state().phase).not.toBe('stalled');
    });

    // FRM-648 round 2 (dima 15:26, «orbit shows nothing»): after a mod restart a hung read's stall timer may never fire;
    // the next read asked for past READ_STALL_MS lets it go by the clock it reads, never waiting on that timer
    test('a hung read whose stall timer never fires frees the chain for the next read asked past the stall', async () => {
        const clock = fakeClock();
        const chain = createSerial(clock.now);
        const deadTimer = () => ({ cancel: () => {} });
        void chain(() => new Promise<void>(() => {}), deadTimer);
        await Promise.resolve();
        clock.pass(READ_STALL_MS);
        let isRun = false;
        void chain(async () => {
            isRun = true;
        }, deadTimer);
        for (let i = 0; i < 10; i++) await Promise.resolve();
        expect(isRun).toBe(true);
        expect(chain.state()).toEqual({
            phase: 'idle',
            settledAt: READ_STALL_MS,
        });
    });

    // wisphunter on a633bf7f: a run let go by the clock keeps its live timer, which must never stall the run after it
    test('a let-go run’s late stall timer leaves the next run running', async () => {
        let now = 0;
        const fires: (() => void)[] = [];
        const lateTimer = (_ms: number, fire: () => void) => {
            fires.push(fire);
            return { cancel: () => {} };
        };
        const chain = createSerial(() => now);
        void chain(() => new Promise<void>(() => {}), lateTimer);
        await Promise.resolve();
        // the next read is asked past the stall, before the first run's timer fires
        now = READ_STALL_MS;
        void chain(() => new Promise<void>(() => {}), lateTimer);
        for (let i = 0; i < 10; i++) await Promise.resolve();
        expect(chain.state().phase).toBe('running');
        fires[0]!();
        expect(chain.state().phase).toBe('running');
    });

    // sixth sense round 1 (FRM-648 5b): the chain is one named state, never a running id beside a stalled flag
    test('the chain is one state: idle, running, then stalled since its last settled read', async () => {
        const clock = fakeClock();
        const serial = serialOn(clock);
        expect(serial.state()).toEqual({ phase: 'idle', settledAt: null });
        clock.pass(1_000);
        await serial(async () => {});
        expect(serial.state()).toEqual({ phase: 'idle', settledAt: 1_000 });
        const stuck = serial(() => new Promise<void>(() => {}));
        await Promise.resolve();
        await Promise.resolve();
        expect(serial.state().phase).toBe('running');
        clock.pass(READ_STALL_MS);
        await stuck;
        expect(serial.state()).toEqual({ phase: 'stalled', settledAt: 1_000 });
    });

    test('a read that fails frees the chain and keeps its last settled time', async () => {
        const clock = fakeClock();
        const serial = serialOn(clock);
        await serial(async () => {});
        await expect(
            serial(async () => {
                throw new Error('ps timed out');
            }),
        ).rejects.toThrow();
        expect(serial.state()).toEqual({ phase: 'idle', settledAt: 0 });
    });

    test('a stalled read that answers late is told it is no longer the current one', async () => {
        const clock = fakeClock();
        const serial = serialOn(clock);
        let release = () => {};
        let isCurrentLate = true;
        const stuck = serial(
            (isCurrent) =>
                new Promise<void>((resolve) => {
                    release = () => {
                        isCurrentLate = isCurrent();
                        resolve();
                    };
                }),
        );
        await Promise.resolve();
        clock.pass(READ_STALL_MS);
        await stuck;
        release();
        await Promise.resolve();
        expect(isCurrentLate).toBe(false);
        // its answer never moves the chain: still stalled, its last settled read unchanged
        expect(serial.state().phase).toBe('stalled');
    });

    test('a read that settles in time cancels its stall timer', async () => {
        const clock = fakeClock();
        const serial = serialOn(clock);
        await serial(async () => {});
        expect(clock.armed()).toBe(0);
        expect(serial.state().phase).not.toBe('stalled');
    });

    test('a reload asked for while one runs waits for it: two never overlap', async () => {
        const serial = serialOn(fakeClock());
        const log: string[] = [];
        let release = () => {};
        const first = serial(
            () =>
                new Promise<void>((resolve) => {
                    log.push('first starts');
                    release = () => {
                        log.push('first ends');
                        resolve();
                    };
                }),
        );
        // the first is under way, as a reload waiting on its `ps` is
        await Promise.resolve();
        const second = serial(async () => {
            log.push('second runs');
        });
        // the second has had its chance to start while the first still runs
        await new Promise((resolve) => setTimeout(resolve, 0));
        release();
        await Promise.all([first, second]);
        expect(log).toEqual(['first starts', 'first ends', 'second runs']);
    });

    test('of the reloads asked for meanwhile, only the newest runs', async () => {
        const serial = serialOn(fakeClock());
        const ran: string[] = [];
        let release = () => {};
        const first = serial(
            () => new Promise<void>((resolve) => (release = resolve)),
        );
        await Promise.resolve();
        const later = ['b', 'c', 'd'].map((name) =>
            serial(async () => {
                ran.push(name);
            }),
        );
        release();
        await Promise.all([first, ...later]);
        expect(ran).toEqual(['d']);
    });

    test('a reload that fails never stops the next', async () => {
        const serial = serialOn(fakeClock());
        const failed = serial(async () => {
            throw new Error('ps timed out');
        });
        await expect(failed).rejects.toThrow('ps timed out');
        let isRun = false;
        await serial(async () => {
            isRun = true;
        });
        expect(isRun).toBe(true);
    });
});

// FRM-628's first done test (W1): with an ask's steer box focused, Enter then ⌘Enter: Replay ticked and «ready to send»
// unticked at once, every time
describe('Enter then ⌥Enter in a steer box: the replay takes over from the tick at once (FRM-628)', () => {
    const rows = [
        {
            asks: [{ ...ask, isLocked: false, mark: null }],
            pending: new Map(),
            sid: SID,
            taken: 0,
        },
    ];
    const KEY = `${SID}:o1`;

    test('each key acts on the press the one before it made, with no shelf read between', () => {
        let record = next(null, {
            isGone: false,
            isLocked: false,
            mark: null,
            pending: null,
            type: 'shelfRead',
        });
        const keys = createKeyPress();
        const states: string[] = [];
        for (const [at, isAlt] of [
            [1_000, false],
            [1_090, true],
            [1_300, true],
        ] as const) {
            keys.released();
            if (keys.pressed() === 'repeat') continue;
            const step = steerKeyAct(
                rows,
                KEY,
                { isPush: false, verdict: isAlt ? 'replay' : 'tick' },
                () => record,
            );
            if (step?.act)
                record = next(record, {
                    at,
                    type: 'pressed',
                    verdict: step.act.verdict,
                });
            states.push(
                isPitched(record, 'tick')
                    ? 'tick'
                    : isPitched(record, 'replay')
                      ? 'replay'
                      : pressState(record),
            );
        }
        // the third: ⌥Enter again takes the replay back
        expect(states).toEqual(['tick', 'replay', 'ready']);
    });

    test('a key in a box whose ask left does nothing', () => {
        expect(
            steerKeyAct(
                rows,
                `${SID}:gone`,
                { isPush: false, verdict: 'tick' },
                () => null,
            ),
        ).toBeNull();
    });
});

// FRM-591 G, T8 and T11: a card's ground and edge say what it is, its strip where it stands
describe('a card’s paint', () => {
    const paint = (over: Partial<Parameters<typeof cardPaint>[0]>) =>
        cardPaint({
            isHazard: false,
            kind: null,
            round: null,
            state: 'ready',
            ...over,
        });

    test.each([
        [
            'a plain open ask: glass, his move',
            {},
            ['ask_ground', 'panel_edge', 'blocked'],
        ],
        [
            'a look: pink, its own strip',
            { kind: 'look' },
            ['ask_look_ground', 'ask_look_edge', 'ask_look'],
        ],
        [
            'a test: green, its own strip',
            { kind: 'test' },
            ['ask_test_ground', 'ask_test_edge', 'ask_test'],
        ],
        [
            'a hazard: amber',
            { isHazard: true },
            ['ask_hazard_ground', 'ask_hazard_edge', 'blocked'],
        ],
        [
            'a look back for round two: sky blue',
            { kind: 'look', round: 2 },
            ['ask_round_ground', 'ask_round_edge', 'working'],
        ],
        [
            'a ticked one waits',
            { state: 'pitch' },
            ['ask_ground', 'panel_edge', 'note_waits'],
        ],
        [
            'a look he answered keeps its own strip',
            { kind: 'look', state: 'pitch' },
            ['ask_look_ground', 'ask_look_edge', 'ask_look'],
        ],
        [
            'a taken look goes grey',
            { kind: 'look', state: 'catch' },
            ['ask_look_ground', 'ask_look_edge', 'idle'],
        ],
        [
            'a look in his own colour',
            { kind: 'look', picked: 'ansi2' },
            ['ask_look_ground', 'ask_look_edge', 'ansi2'],
        ],
    ] as const)('%s', (_what, over, [ground, edge, strip]) => {
        expect(paint(over)).toMatchObject({ edge, ground, strip });
    });

    test('only a taken card fades', () => {
        expect(paint({ state: 'catch' }).isFaded).toBe(true);
        expect(paint({ state: 'pitch' }).isFaded).toBe(false);
    });
});
