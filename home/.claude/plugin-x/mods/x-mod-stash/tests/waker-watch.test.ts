import { type Engine, expect, test } from './shared-boot.ts';
import {
    AWAY,
    HOUR,
    LEFT,
    MEMBER,
    METER,
    MIN,
    NOW,
    POLL,
    SID,
    WATCH,
    band,
    endTurn,
    paces,
    rungs,
    seat,
    settings,
    start,
    world,
} from './waker-world.ts';

/* a met limit */

// rows as Claude Code wrote them on 21 Dec, cut to the keys read
const graceRow = (at: number) =>
    JSON.stringify({
        isMeta: true,
        message: {
            content:
                "[Usage limit reached; a short grace allowance remains, then this turn is cut off without warning. Judge what's left",
            role: 'user',
        },
        timestamp: new Date(at).toISOString(),
        type: 'user',
        usageLimitNote: 'grace',
    });
const cutRow = (rateLimitType: string, resetsAt: number) =>
    JSON.stringify({
        error: 'rate_limit',
        message: {
            content: [{ text: "- You've hit your limit", type: 'text' }],
        },
        quotaLimits: {
            rateLimitType,
            resetsAt: resetsAt / 1000,
            status: 'rejected',
        },
        timestamp: new Date(NOW).toISOString(),
        type: 'assistant',
    });
const RESET = NOW + 2 * HOUR;
const QUIET = { [`hot:${SID}`]: { off: true } };
const newWindows = (w: ReturnType<typeof world>) =>
    rungs(w).filter((r) => r === 'new window').length;
// the park line starts a turn, and its end leaves the rows; then the burn line's own turn ends
async function metLimit(
    $: Engine,
    w: ReturnType<typeof world>,
    rows: string,
    reason: 'answer' | 'error' = 'answer',
) {
    w.meter(91, 2 * HOUR);
    await start($);
    await w.clock.advance(MIN);
    w.state.limitRows = rows;
    await endTurn($, reason);
}
async function toResetLessMinute($: Engine, w: ReturnType<typeof world>) {
    await w.skip(HOUR + 6 * MIN);
    await endTurn($);
    await w.clock.set(RESET - MIN);
}

for (const [what, rows, reason] of [
    ['ended cleanly inside the grace', graceRow(NOW), 'answer'],
    ['was cut by the limit', cutRow('five_hour', RESET), 'error'],
] as const)
    test(`a thread whose turn ${what} gets one new window line within a minute of the reset`, async ($, on) => {
        const w = world(
            on,
            { ...WATCH, [`hot:${SID}`]: { off: true } },
            NOW,
            MIN,
        );
        await metLimit($, w, rows, reason);
        await toResetLessMinute($, w);
        const before = newWindows(w);
        await w.skip(2 * MIN);
        const after = newWindows(w);
        await w.skip(10 * MIN);
        expect([before, after, newWindows(w)]).toEqual([0, 1, 1]);
    });

for (const [what, rows, weekly] of [
    ['no limit row', '', 40],
    ['the weekly limit’s row', cutRow('seven_day', RESET), 40],
    ['a grace row with the week spent', graceRow(NOW), 100],
    ['a grace row of an older window', graceRow(NOW - 6 * HOUR), 40],
] as const)
    test(`${what} owes no new window line`, async ($, on) => {
        const w = world(
            on,
            { ...WATCH, [`hot:${SID}`]: { off: true } },
            NOW,
            MIN,
        );
        w.state.weekly = weekly;
        await metLimit($, w, rows);
        await toResetLessMinute($, w);
        await w.skip(3 * MIN);
        expect(newWindows(w)).toBe(0);
    });

test('a reload before the reset leaves the one line owed', async ($, on) => {
    const w = world(on, { ...WATCH, [`hot:${SID}`]: { off: true } }, NOW, MIN);
    await metLimit($, w, graceRow(NOW));
    w.state.limitRows = '';
    await start($);
    await toResetLessMinute($, w);
    await w.skip(5 * MIN);
    expect(newWindows(w)).toBe(1);
});

test('a mac asleep 8 h past the reset gets its line, and the mark is gone', async ($, on) => {
    const w = world(on, { ...WATCH, [`hot:${SID}`]: { off: true } }, NOW, MIN);
    await metLimit($, w, graceRow(NOW));
    await toResetLessMinute($, w);
    await w.clock.set(RESET + 8 * HOUR);
    await w.clock.advance(2 * MIN);
    expect([newWindows(w), w.store.get(`waker-limit:${SID}`)]).toEqual([
        1,
        undefined,
    ]);
});

// the want of FRM-765: each seat stopped by the same limit, its key never written
for (const [name, line] of [
    ['🦉 clio', '🔋 new 5h window: 0 % used'],
    ['🪼 tilde', '🔋 new 5h window: 0 % used'],
    [MEMBER, undefined],
] as const)
    test(`${name} stopped by the 5h limit hears at the reset: ${line ?? 'nothing'}`, async ($, on) => {
        const w = world(on, { [`hot:${SID}`]: { off: true } }, NOW, MIN);
        seat(w, name);
        await metLimit($, w, cutRow('five_hour', RESET), 'error');
        await toResetLessMinute($, w);
        const before = w.turns.length;
        await w.skip(5 * MIN);
        expect([newWindows(w), w.turns.slice(before)]).toEqual(
            line ? [1, [line]] : [0, []],
        );
    });

// the refused row names 16:00 sharp, the meter a few minutes later: one reset, one line
test('a meter whose reset trails the limit’s owes no second line and no alarm', async ($, on) => {
    const w = world(on, { ...WATCH, ...QUIET }, NOW, MIN);
    w.meter(99.5, 2 * HOUR + 5 * MIN);
    await start($);
    await w.clock.advance(MIN);
    w.state.limitRows = cutRow('five_hour', RESET);
    await endTurn($, 'error');
    await w.clock.set(RESET);
    await w.clock.advance(MIN);
    await endTurn($);
    await w.clock.advance(2 * MIN);
    await endTurn($);
    await w.clock.advance(5 * MIN);
    expect([rungs(w), paces(w)[1]]).toEqual([
        ['alarm', 'new window'],
        '🔋 new 5h window: 0 % used',
    ]);
});

test('an older window’s refusal leaves a newer window’s reading alone', async ($, on) => {
    const w = world(on, QUIET, NOW, MIN);
    w.meter(3, 5 * HOUR);
    await start($);
    w.state.limitRows = cutRow('five_hour', RESET);
    await endTurn($, 'error');
    expect(
        JSON.parse(w.files[METER] ?? '{}').rate_limits.five_hour
            .used_percentage,
    ).toBe(3);
});

test('a reload inside the turn the line started sends no second line', async ($, on) => {
    const w = world(
        on,
        { ...WATCH, ...QUIET, [`waker-limit:${SID}`]: NOW + MIN },
        NOW,
        MIN,
    );
    let open = () => {};
    w.state.gate = new Promise<void>((resolve) => {
        open = resolve;
    });
    await start($);
    await w.clock.advance(2 * MIN);
    const sent = rungs(w);
    await start($);
    await w.clock.advance(2 * MIN);
    const r = (await $.tool.call({
        command: 'ls',
        tool: 'Bash',
    } as never)) as { context?: string[] };
    open();
    expect([
        sent,
        rungs(w),
        r.context?.filter((c) => c.startsWith('🔋')) ?? [],
    ]).toEqual([['new window'], ['new window'], []]);
});

test('a member cut while the meter still reads 91 % marks the shared window spent', async ($, on) => {
    const w = world(on, QUIET, NOW, MIN);
    seat(w, MEMBER);
    await metLimit($, w, cutRow('five_hour', RESET), 'error');
    const five = JSON.parse(w.files[METER] ?? '{}').rate_limits.five_hour;
    expect([
        five.used_percentage,
        typeof five.refused_at,
        five.resets_at * 1000,
    ]).toEqual([100, 'number', RESET]);
});

/* the 95 % alarm */

// the 5h window's end is near, and what is left must keep the fleet warm

type World = ReturnType<typeof world>;
// the meter as the fleet's next reading, then one poll and the end of the turn a line may have started
async function reads($: Engine, w: World, used: number, resetsAt: number) {
    const now = w.clock.now();
    w.meter(used, resetsAt - now, 0, now);
    await w.clock.advance(MIN);
    await endTurn($);
}
const refuse = (w: World) => {
    const file = JSON.parse(w.files[METER] ?? '{}');
    file.rate_limits.five_hour.refused_at = file.written_at;
    w.files[METER] = JSON.stringify(file);
};
for (const [name, whose] of [
    ['🦉 clio', "park everyone but tilde's members NOW"],
    ['🪼 tilde', 'park your own members NOW'],
    [MEMBER, undefined],
] as const)
    test(`${name} idle at 95 % ${whose ? `is told «${whose}», once more at 96 %, never at 97 %` : 'hears nothing'}`, async ($, on) => {
        const w = world(on, QUIET, NOW, MIN);
        seat(w, name);
        await start($);
        await reads($, w, 95, RESET);
        await reads($, w, 96, RESET);
        const early = paces(w).length;
        await reads($, w, 95.5, RESET);
        await w.skip(4 * MIN);
        const still = paces(w).length;
        await reads($, w, 96, RESET);
        await w.skip(6 * MIN);
        await reads($, w, 97, RESET);
        await w.skip(6 * MIN);
        const alarms = paces(w);
        expect([
            early,
            still,
            alarms.length,
            alarms.every((t) => t.includes(whose ?? '')),
        ]).toEqual(whose ? [1, 1, 2, true] : [0, 0, 0, true]);
    });

test('a running turn carries the alarm at its next tool call, once more 5 minutes later', async ($, on) => {
    const w = world(on, QUIET, NOW, MIN);
    await start($);
    await $.prompt.submit({
        origin: { kind: 'peer' } as never,
        text: 'go',
        wait: false,
    });
    const carried: number[] = [];
    for (const used of [95, 95, 96, 97]) {
        w.meter(used, RESET - w.clock.now(), 0, w.clock.now());
        const r = (await $.tool.call({
            command: 'ls',
            tool: 'Bash',
        } as never)) as { context?: string[] };
        carried.push(
            r.context?.filter(
                (c) => c.startsWith('🚨 95 %') || c.startsWith('🚨 96 %'),
            ).length ?? 0,
        );
        if (carried.length > 1) await w.skip(6 * MIN);
    }
    expect([carried, w.turns]).toEqual([[1, 0, 1, 0], []]);
});

test('95 % with 20 minutes left sends the alarm, no burn', async ($, on) => {
    const w = world(on, QUIET, NOW, MIN);
    await start($);
    await reads($, w, 95, NOW + 20 * MIN);
    await reads($, w, 95, NOW + 20 * MIN);
    expect(rungs(w)).toEqual(['alarm']);
});

test('a lower reading after the alarm says nothing', async ($, on) => {
    const w = world(on, QUIET, NOW, MIN);
    await start($);
    await reads($, w, 95, RESET);
    await reads($, w, 94, RESET);
    await reads($, w, 95, RESET);
    expect(rungs(w)).toEqual(['alarm']);
});

/* 💨 decides who hears a park */

for (const name of ['🦉 clio', '🪼 tilde'])
    test(`with dima here ${name} hears no park, and 95 % ${name === '🦉 clio' ? 'is one line that names none' : 'neither'}`, async ($, on) => {
        const w = world(on, { ...QUIET, afk: { on: false } }, NOW, MIN);
        seat(w, name);
        await start($);
        for (const used of [70, 90, 94]) await reads($, w, used, RESET);
        const below = w.turns.length;
        await reads($, w, 95, RESET);
        await w.skip(6 * MIN);
        await reads($, w, 97, RESET);
        expect([below, w.turns]).toEqual([
            0,
            name === '🦉 clio'
                ? [
                      '🔋 95 % of the 5h window, dima is here: nobody parks, tell him in one line',
                  ]
                : [],
        ]);
    });

test('with dima here a wobble under 95 % says the line no second time', async ($, on) => {
    const w = world(on, { ...QUIET, afk: { on: false } }, NOW, MIN);
    await start($);
    for (const used of [95, 94, 95]) await reads($, w, used, RESET);
    expect(w.turns.length).toBe(1);
});

for (const name of ['🦉 clio', '🪼 tilde'])
    test(`💨 on past the line sends ${name} the alarm, off lifts it once, the reset still speaks`, async ($, on) => {
        const w = world(on, { ...QUIET, afk: { on: false } }, NOW, MIN);
        seat(w, name);
        await start($);
        await reads($, w, 96, RESET);
        const here = w.turns.length;
        w.store.set('afk', AWAY);
        await reads($, w, 96, RESET);
        w.store.set('afk', { on: false });
        await reads($, w, 96, RESET);
        await reads($, w, 97, RESET);
        await w.clock.set(RESET + MIN);
        await w.clock.advance(MIN);
        expect(rungs(w).slice(here)).toEqual([
            'alarm',
            'dima is back',
            'new window',
        ]);
    });

test('💨 off after a park tells the window as it stands', async ($, on) => {
    const w = world(on, QUIET, NOW, MIN);
    await start($);
    await reads($, w, 91, RESET);
    w.store.set('afk', { on: false });
    await reads($, w, 92, RESET);
    expect(paces(w).at(-1)).toBe(
        '🔋 dima is back: 92 % of the 5h window used, resets 16:00',
    );
});

test('a usage file two windows old names no share of the new one', async ($, on) => {
    const w = world(
        on,
        { ...WATCH, ...QUIET, [`waker-limit:${SID}`]: NOW + MIN },
        NOW,
        MIN,
    );
    w.meter(60, -5 * HOUR, 6 * HOUR);
    await start($);
    await w.clock.advance(2 * MIN);
    expect(paces(w)).toEqual(['🔋 new 5h window: 0 % used']);
});

test('a new window a peer already read names its own share and reset', async ($, on) => {
    const w = world(
        on,
        { ...WATCH, ...QUIET, [`waker-limit:${SID}`]: NOW + MIN },
        NOW,
        MIN,
    );
    w.meter(2, 5 * HOUR);
    await start($);
    await w.clock.advance(2 * MIN);
    expect(paces(w)).toEqual(['🔋 new 5h window: 2 % used, resets 19:00']);
});

test('💨 off lifts a park told below the alarm', async ($, on) => {
    const w = world(on, QUIET, NOW, MIN);
    await start($);
    await reads($, w, 91, RESET);
    w.store.set('afk', { on: false });
    await reads($, w, 91, RESET);
    await reads($, w, 92, RESET);
    expect(rungs(w)).toEqual(['park', 'dima is back']);
});

test('his own stored 92 is where the alarm goes', async ($, on) => {
    const w = world(on, { ...QUIET, 'waker-stop': 92 }, NOW, MIN);
    await start($);
    await reads($, w, 92, RESET);
    expect(rungs(w)).toEqual(['alarm']);
});

for (const name of ['🦉 clio', '🪼 tilde'])
    test(`a member's refused request alarms an idle ${name} at once and owes one new window line, however late`, async ($, on) => {
        const w = world(on, QUIET, NOW, MIN);
        seat(w, name);
        w.meter(100, 2 * HOUR);
        refuse(w);
        await start($);
        await w.clock.advance(MIN);
        await endTurn($);
        const atOnce = rungs(w);
        const mark = w.store.get(`waker-limit:${SID}`);
        await w.clock.set(RESET + 8 * HOUR);
        await w.clock.advance(MIN);
        await endTurn($);
        await w.skip(5 * MIN);
        expect([atOnce, mark, rungs(w)]).toEqual([
            ['alarm'],
            RESET,
            ['alarm', 'new window'],
        ]);
    });

for (const name of ['🦉 clio', '🪼 tilde'])
    test(`with no 5h window in the usage file a new ${name} hears nothing past an old reset`, async ($, on) => {
        const w = world(on, QUIET, NOW, MIN);
        seat(w, name);
        w.files[METER] = JSON.stringify({
            rate_limits: {
                five_hour: null,
                seven_day: { used_percentage: 40 },
            },
            written_at: NOW / 1000,
        });
        await start($);
        await w.clock.set(RESET + MIN);
        await w.clock.advance(5 * MIN);
        expect([w.store.get(`waker:${SID}`), w.turns]).toEqual([
            { on: true },
            [],
        ]);
    });

/* the old name's keys, moved once at a start */

test('the old numbers, the off and the switch stand under the new keys, and an old ⏰ turns nothing on', async ($, on) => {
    const w = world(on, {
        [`pace:${SID}`]: { off: true },
        'pace-park': 92,
        shown: { 'stash.pace-watch': false },
        waker: { on: true },
    });
    await start($);
    expect([
        w.store.get(`waker:${SID}`),
        w.store.get(`pace:${SID}`),
        w.store.get('waker-park'),
        (w.store.get('shown') as Record<string, boolean>)['stash.waker-watch'],
        w.store.get('waker'),
    ]).toEqual([{ off: true }, undefined, 92, false, { on: true }]);
});

test('an old off whose move failed at the start still stands after the first turn', async ($, on) => {
    const w = world(on, { [`pace:${SID}`]: { off: true } });
    w.state.refusedKey = `waker:${SID}`;
    await start($);
    await endTurn($);
    expect(w.store.get(`waker:${SID}`)).toEqual({ off: true });
});

test('a met limit under the old name still wakes the thread at the reset', async ($, on) => {
    const w = world(
        on,
        {
            ...QUIET,
            [`pace:${SID}`]: { on: true },
            [`pace-limit:${SID}`]: RESET,
        },
        NOW,
        MIN,
    );
    await start($);
    await w.clock.set(RESET + MIN);
    await w.clock.advance(MIN);
    expect(rungs(w)).toEqual(['new window']);
});

test('a thread reloaded late never puts an old value over one changed since', async ($, on) => {
    const w = world(on, {
        [`pace:${SID}`]: { off: true },
        'pace-park': 92,
        shown: { 'stash.pace-watch': false, 'stash.waker-watch': true },
        [`waker:${SID}`]: { on: true },
        'waker-park': 80,
    });
    await start($);
    expect([
        w.store.get(`waker:${SID}`),
        w.store.get('waker-park'),
        (w.store.get('shown') as Record<string, boolean>)['stash.waker-watch'],
    ]).toEqual([{ on: true }, 80, true]);
});

/* a shift */

test('a start with no end expires when its window resets', async ($, on) => {
    const w = world(on);
    w.meter(30, 20 * MIN);
    await start($);
    w.store.set(`waker:${SID}`, { since: NOW });
    await w.clock.advance(POLL);
    await w.skip(21 * MIN);
    expect(w.store.get(`waker:${SID}`)).toEqual({ on: true });
});

test('a shift its window ends sends the line that reset owes before its key goes', async ($, on) => {
    const w = world(on, {
        'waker-burn': 0,
        [`waker-rung:${SID}`]: { resetsAt: NOW + 20 * MIN, rung: 'park-used' },
    });
    seat(w, MEMBER);
    w.meter(92, 20 * MIN);
    await start($);
    w.store.set(`waker:${SID}`, { since: NOW });
    await w.clock.advance(POLL);
    w.state.isRefused = true;
    await w.skip(21 * MIN);
    const held = w.store.get(`waker:${SID}`) !== undefined;
    w.state.isRefused = false;
    await w.skip(2 * MIN);
    expect([held, rungs(w).at(-1), w.store.get(`waker:${SID}`)]).toEqual([
        true,
        'new window',
        undefined,
    ]);
});

test('a shift waits for a park whose reset trails its own by minutes', async ($, on) => {
    const w = world(
        on,
        {
            ...QUIET,
            [`waker-rung:${SID}`]: {
                resetsAt: NOW + 25 * MIN,
                rung: 'park-used',
            },
            [`waker:${SID}`]: { since: NOW, until: NOW + 20 * MIN },
        },
        NOW,
        MIN,
    );
    seat(w, MEMBER);
    await start($);
    await w.clock.advance(23 * MIN);
    const isHeld = w.store.has(`waker:${SID}`);
    await w.clock.advance(5 * MIN);
    await endTurn($);
    await w.clock.advance(2 * MIN);
    expect([isHeld, rungs(w), w.store.has(`waker:${SID}`)]).toEqual([
        true,
        ['new window'],
        false,
    ]);
});

test('an old meter at the start never ends the shift it just began', async ($, on) => {
    const w = world(on);
    w.meter(30, -HOUR, 2 * HOUR);
    await start($);
    w.store.set(`waker:${SID}`, { since: NOW });
    await w.clock.advance(MIN);
    expect(w.store.get(`waker:${SID}`)).toBeDefined();
});

test('a start with no meter takes its expiry from a later poll', async ($, on) => {
    const w = world(on);
    await start($);
    w.store.set(`waker:${SID}`, { since: NOW });
    await w.clock.advance(POLL);
    w.meter(30, 30 * MIN, 0, w.clock.now());
    await w.skip(35 * MIN);
    expect(w.store.get(`waker:${SID}`)).toEqual({ on: true });
});

test('a member’s start with no end leaves no key when its window resets', async ($, on) => {
    const w = world(on);
    seat(w, MEMBER);
    w.meter(30, 20 * MIN);
    await start($);
    w.store.set(`waker:${SID}`, { since: NOW });
    await w.clock.advance(POLL);
    await w.skip(21 * MIN);
    expect(w.store.get(`waker:${SID}`)).toBeUndefined();
});

test(
    'a refused line leaves keep-hot armed',
    { timeoutMs: 10_000 },
    async ($, on) => {
        const w = world(on, { ...WATCH, [`hot:${SID}`]: { since: NOW } });
        w.meter(46, LEFT);
        w.state.isRefused = true;
        await start($);
        // keep-hot counts from the last turn end it can read (FRM-729:W13)
        await endTurn($);
        await w.clock.advance(POLL);
        w.state.isRefused = false;
        w.store.delete(`waker:${SID}`);
        await w.skip(51 * MIN);
        expect(w.turns.some((t) => t.includes('keep-hot'))).toBe(true);
    },
);

test('the 🎛️ row flips this session’s key', async ($, on) => {
    const w = world(on);
    w.meter(30, LEFT);
    await start($);
    const ui = await settings($);
    await ui.press({ key: 'knob:waker-watch' });
    const onAfter = (w.store.get(`waker:${SID}`) as { off?: boolean }).off;
    await ui.press({ key: 'knob:waker-watch' });
    expect([onAfter, w.store.get(`waker:${SID}`)]).toEqual([
        true,
        { on: true },
    ]);
});

test('the part off draws no row', async ($, on) => {
    const w = world(on, { shown: { 'stash.waker-watch': false } });
    w.meter(30, LEFT);
    await start($);
    const ui = await settings($);
    expect(
        await ui.find({ key: 'knob:waker-watch', type: 'Button' }),
    ).toBeUndefined();
});

/* 🔋 on main clio's seat and tilde's */

for (const name of ['🦉 clio', '🪼 tilde'])
    test(`a new ${name} session starts on and hears the crossing`, async ($, on) => {
        const w = world(on);
        seat(w, name);
        w.meter(46, LEFT);
        await start($);
        await w.clock.advance(POLL);
        expect([w.store.get(`waker:${SID}`), rungs(w)]).toEqual([
            { on: true },
            ['park'],
        ]);
    });

test('with the part off a new 🦉 clio session writes no waker key', async ($, on) => {
    const w = world(on, { shown: { 'stash.waker-watch': false } });
    await start($);
    expect(w.store.get(`waker:${SID}`)).toBeUndefined();
});

test('a seat skipped with the part off arms itself once the part is back', async ($, on) => {
    const w = world(on, { shown: { 'stash.waker-watch': false } });
    w.meter(46, LEFT);
    await start($);
    w.store.set('shown', {});
    await w.clock.advance(POLL);
    await w.clock.advance(POLL);
    expect([w.store.get(`waker:${SID}`), rungs(w)]).toEqual([
        { on: true },
        ['park'],
    ]);
});

test('the two 🔋 rows in the pane say which scope each flips', async ($, on) => {
    const w = world(on);
    w.meter(30, LEFT);
    await start($);
    const ui = await settings($);
    expect([
        (await ui.find({ key: 'part:stash.waker-watch', type: 'Button' }))
            ?.text,
        (await ui.find({ key: 'knob:waker-watch', type: 'Button' }))?.text,
    ]).toEqual(['🔋 waker: all sessions', '🔋 waker: this session']);
});

test('click off, restart with the same id, cross +5: no line', async ($, on) => {
    const w = world(on);
    w.meter(30, LEFT);
    await start($);
    const ui = await band($);
    await ui.press({ key: 'waker-watch' });
    await start($);
    w.meter(46, LEFT);
    await w.skip(5 * MIN);
    expect([w.store.get(`waker:${SID}`), w.turns]).toEqual([{ off: true }, []]);
});

test('🔋 sits between 🔥 and 💨 on tilde’s band and one click flips the key', async ($, on) => {
    const w = world(on);
    seat(w, '🪼 tilde');
    await start($);
    const ui = await band($);
    const words = async () =>
        (await ui.find({ key: 'tip:waker-watch', type: 'Box' }))?.text;
    const keys = (await ui.findAll({ type: 'Button' })).map((b) => b.key);
    const from = keys.indexOf('hot');
    const before = await words();
    await ui.press({ key: 'waker-watch' });
    expect([
        keys.slice(from, from + 3),
        before,
        w.store.get(`waker:${SID}`),
        await words(),
    ]).toEqual([
        ['hot', 'waker-watch', 'afk'],
        '🔋waker: this session',
        { off: true },
        '🔋waker: this session',
    ]);
});

test('any other seat draws no 🔋 and writes no key', async ($, on) => {
    const w = world(on);
    seat(w, MEMBER);
    await start($);
    const ui = await band($);
    expect([
        await ui.find({ key: 'waker-watch', type: 'Button' }),
        w.store.get(`waker:${SID}`),
    ]).toEqual([undefined, undefined]);
});

for (const name of ['🦉 clio', '🪼 tilde'])
    test(`the door’s off holds across a restart of ${name} like a click`, async ($, on) => {
        const w = world(on, { [`waker:${SID}`]: { off: true } });
        seat(w, name);
        w.meter(46, LEFT);
        await start($);
        await w.skip(5 * MIN);
        expect([w.store.get(`waker:${SID}`), w.turns]).toEqual([
            { off: true },
            [],
        ]);
    });

test('/clear on the coordinator seat arms a key never written', async ($, on) => {
    const w = world(on);
    await start($);
    w.store.delete(`waker:${SID}`);
    await $.command.run({
        args: '',
        command: 'clear',
        origin: { kind: 'composer' },
        presentation: { columns: 80, isFullscreen: false },
    });
    expect(w.store.get(`waker:${SID}`)).toEqual({ on: true });
});
