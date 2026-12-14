import {
    EVEN,
    HELD,
    LANES,
    MIN,
    codiePeer,
    held,
    laneCard,
    logOf,
    ping,
    say,
    start,
    stored,
    world,
} from './quiet-helpers.ts';
import { expect, test } from './shared-boot.ts';

test("clio cd'd out of ~/frame/_clio still holds an untagged ping", async ($, on) => {
    const w = world(on, { cwd: '/home/frame/home/.claude/plugin-x/mods' });
    await start($);
    await ping($, 'step 2 landed');
    expect(w.queued).toEqual([]);
});

test('a session the registry names other than clio passes an untagged ping, even in her dir', async ($, on) => {
    const w = world(on, { name: '☕️ 🔧 codie: mods' });
    await start($);
    await ping($, 'step 2 landed');
    expect(w.queued).toHaveLength(1);
});

test("the held pings reach the store for clio's sessions row", async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, 'a');
    await ping($, 'b');
    expect(stored(w).map((p) => [p.from, p.text])).toEqual([
        ['☕️ 🔧 codie: mods', 'a'],
        ['☕️ 🔧 codie: mods', 'b'],
    ]);
});

// B1-4 of the FRM-703 hunt: the pings his prompt took were lost, and logged flushed, when a lower hook dropped it
test('a held ping his dropped prompt took joins his next one', async ($, on) => {
    let isDropped = true;
    const w = world(on, { dropSubmit: (t) => isDropped && t === 'next' });
    await start($);
    await ping($, 'step 2 landed');
    await say($, 'next');
    const kept = stored(w).length;
    isDropped = false;
    await say($, 'again');
    expect([kept, held(w).join('\n')]).toEqual([
        1,
        expect.stringContaining('step 2 landed'),
    ]);
});

/* the envelope */

test('a held list that does not save passes the ping, failed-open, nothing held', async ($, on) => {
    let isBroken = false;
    const w = world(on, {
        refuseSet: (key) => isBroken && key.startsWith('held:'),
    });
    await start($);
    isBroken = true;
    await ping($, 'step 2 landed');
    expect([w.queued.length, logOf(w).map((l) => l.verdict)]).toEqual([
        1,
        ['failed-open'],
    ]);
});

test('a message whose hold did not save is never delivered again', async ($, on) => {
    let isBroken = false;
    const w = world(on, {
        refuseSet: (key) => isBroken && key.startsWith('held:'),
    });
    await start($);
    isBroken = true;
    await ping($, 'once only');
    isBroken = false;
    await say($, 'status?');
    expect(held(w)).toEqual([]);
});

test('a list that will not empty waits, and reaches the prompt after once', async ($, on) => {
    let isBroken = false;
    const w = world(on, {
        refuseSet: (key) => isBroken && key.startsWith('held:'),
    });
    await start($);
    await ping($, 'once only');
    isBroken = true;
    await say($, 'one');
    const during = held(w);
    isBroken = false;
    await say($, 'two');
    const reached = held(w).join('\n');
    await say($, 'three');
    expect([during, reached.includes('once only'), held(w)]).toEqual([
        [],
        true,
        [],
    ]);
});

/* the late push (FRM-727): a riding line waits like an untagged one, and past its wait it is pushed once instead of appended hidden */
const NOTE_HEAD = 'held member ping';

// a [done] held while its kind is off, then switched back on: a held line of a riding kind
async function heldDone(
    w: ReturnType<typeof world>,
    $: Parameters<typeof start>[0],
) {
    w.store.set('quiet-done', false);
    await start($);
    await ping($, '[done] FRM-1 landed');
    await ping($, 'step 2 landed');
    w.store.set('quiet-done', true);
}

test('a riding line past its wait while clio is idle pushes once: a turn, no hidden row', async ($, on) => {
    const w = world(on);
    await heldDone(w, $);
    await w.clock.advance(11 * MIN);
    const flushed = logOf(w).filter((l) => l.verdict === 'flushed');
    expect([
        w.submitted.filter((s) => s.includes(NOTE_HEAD)),
        w.appended,
        stored(w),
        flushed.map((l) => [l.tag, l.why, l.startedTurn]),
    ]).toEqual([
        [expect.stringMatching(/\[done\] FRM-1 landed[\s\S]*step 2 landed/)],
        [],
        [],
        [
            ['done', 'late', true],
            ['none', undefined, false],
        ],
    ]);
});

test('the hidden row never takes a riding line short of its own wait; it pushes at its own', async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, 'step 2 landed');
    await w.clock.advance(9 * MIN);
    await ping($, '[answer] the cap is per chunk, or per slice?');
    await w.clock.advance(MIN + 1_000);
    const atTen = [
        w.appended.filter((a) => a.includes('step 2 landed')).length,
        stored(w).map((m) => m.text),
    ];
    await w.clock.advance(MIN);
    expect([
        atTen,
        w.submitted.filter((s) => s.includes('[answer] the cap')).length,
        w.appended.some((a) => a.includes('[answer]')),
    ]).toEqual([
        [1, ['[answer] the cap is per chunk, or per slice?']],
        1,
        false,
    ]);
});

test('before its wait a riding line goes nowhere', async ($, on) => {
    const w = world(on);
    await heldDone(w, $);
    await w.clock.advance(9 * MIN);
    expect([w.submitted, w.appended, stored(w).length]).toEqual([[], [], 2]);
});

test("a switched-off kind's line never pushes: it lands in the hidden row", async ($, on) => {
    const w = world(on);
    w.store.set('quiet-done', false);
    await start($);
    await ping($, '[done] FRM-1 landed');
    await w.clock.advance(11 * MIN);
    expect([w.submitted, w.appended.length]).toEqual([[], 1]);
});

test('a refused late push is not tried again: the hidden row takes it', async ($, on) => {
    const w = world(on, { dropSubmit: (text) => text.includes(NOTE_HEAD) });
    await heldDone(w, $);
    await w.clock.advance(13 * MIN);
    expect([
        w.submitted.filter((s) => s.includes(NOTE_HEAD)).length,
        w.appended.filter((a) => a.includes(NOTE_HEAD)).length,
        stored(w),
    ]).toEqual([1, 1, []]);
});

test('an [answer] and a [progress] are held, and join her next turn named by their kinds', async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, '[answer] the cap is per chunk');
    await ping($, '[progress] slice B landed');
    await say($, 'next');
    expect([w.queued, held(w).join('\n')]).toEqual([
        [],
        expect.stringMatching(
            /\(answer\): \[answer\][\s\S]*\(progress\): \[progress\]/,
        ),
    ]);
});

// FRM-748: a late flush pushes only a line that needs clio; the comms run's 13 late wakes were mostly status lines. an
// [answer] asking nothing and a parked [done] never push; a [progress] pushes, late, at 30 min (clio's call on round 2)
test('an [answer] asking nothing and a parked [done] take the hidden row, a [progress] pushes at 30 min', async ($, on) => {
    const w = world(on);
    w.store.set('quiet-done', false);
    await start($);
    await ping($, '[done] slice 2 landed; parked until your greenlight');
    await ping($, '[progress] slice B landed');
    await ping($, '[answer] the cap is per chunk');
    w.store.set('quiet-done', true);
    await w.clock.advance(11 * MIN);
    const atEleven = [
        w.submitted.filter((s) => s.includes(NOTE_HEAD)).length,
        w.appended,
    ];
    await w.clock.advance(20 * MIN);
    expect([
        atEleven,
        w.submitted.filter((s) => s.includes(NOTE_HEAD)),
    ]).toEqual([
        [0, [expect.stringMatching(/parked[\s\S]*the cap/)]],
        [expect.stringMatching(/\[progress\] slice B landed/)],
    ]);
});

test('an [answer] asking back is pushed past 2 min, the [progress] before it riding along', async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, '[progress] slice B landed');
    await w.clock.advance(3 * MIN);
    const atThree = w.submitted.length;
    await ping($, '[answer] the cap is per chunk; per slice too?');
    await w.clock.advance(3 * MIN);
    expect([
        atThree,
        w.submitted.filter((s) => s.includes(NOTE_HEAD)),
        w.appended,
    ]).toEqual([
        0,
        [
            expect.stringMatching(
                /\[progress\] slice B landed[\s\S]*\[answer\] the cap/,
            ),
        ],
        [],
    ]);
});

test('a refused late push keeps the push of a riding line not due yet', async ($, on) => {
    const w = world(on, { dropSubmit: (text) => text.includes(NOTE_HEAD) });
    await start($);
    await ping($, '[progress] crow: his question waits');
    await w.clock.advance(90_000);
    await ping($, '[answer] the cap is per chunk?');
    await w.clock.advance(31_000);
    const marks = (
        w.store.get(HELD) as { messages: { isPushed?: true; text: string }[] }
    ).messages.map((m) => [m.text.slice(0, 10), m.isPushed ?? false]);
    expect(marks).toEqual([
        ['[progress]', true],
        ['[answer] t', false],
    ]);
});

/* the middle done (FRM-727): a lane codie's bare [done] waits while its chunk has build steps left; «final», or any other
sender, pushes */

const SENSE = {
    hostSessionId: 'local_sense',
    name: '⚡ 🔎 sixth sense: mods',
    pid: 72,
    sessionId: 'sense-sid',
};
const WING = {
    hostSessionId: 'local_wing',
    name: '🦉🪽 clio: wing 2',
    pid: 73,
    sessionId: 'wing-sid',
};
const DESIGNER = {
    hostSessionId: 'local_designer',
    name: '🎨 designer: speak',
    pid: 74,
    sessionId: 'designer-sid',
};
const CODIE = codiePeer.name;
// slice A done, slice B on, the close last; the next chunk's ticket after it
const laneAt = (current: number, isBuilt = false) => ({
    [LANES]: JSON.stringify({
        lanes: [
            laneCard({
                current,
                items: [
                    { isDone: true, text: 'A', ticket: 'FRM-1' },
                    { isDone: isBuilt, text: 'B', ticket: 'FRM-1' },
                    {
                        isDone: false,
                        text: 'reviewed and closed',
                        ticket: 'FRM-1',
                    },
                    { isDone: false, text: 'A', ticket: 'FRM-2' },
                ],
                members: { codie: CODIE, 'sixth-sense': SENSE.name },
            }),
        ],
    }),
});

for (const [why, body, from, files, isPushing] of [
    [
        "a lane codie's bare [done] with a build step left is held",
        '[done] slice A landed',
        CODIE,
        laneAt(1),
        false,
    ],
    [
        "a lane codie's bare [done] with only the close left pushes",
        '[done] slice B landed',
        CODIE,
        laneAt(2, true),
        true,
    ],
    [
        'a [done] naming final pushes',
        '[done] FRM-1 final: clean on main',
        CODIE,
        laneAt(1),
        true,
    ],
    [
        "a lane's sixth sense's [done] pushes",
        '[done] FRM-1 is clean',
        SENSE.name,
        laneAt(1),
        true,
    ],
    [
        "a wing's bare [done] pushes",
        '[done] the sweep is in',
        WING.name,
        laneAt(1),
        true,
    ],
    [
        "a designer's bare [done] pushes",
        '[done] three takes on the canvas',
        DESIGNER.name,
        laneAt(1),
        true,
    ],
    [
        'a «final» in a code span is no final',
        '[done] slice A, `final` next',
        CODIE,
        laneAt(1),
        false,
    ],
] as const)
    test(`${why}, and the quiet log keeps its tag`, async ($, on) => {
        const w = world(on, {
            files,
            peers: [codiePeer, SENSE, WING, DESIGNER],
        });
        await start($);
        await ping($, body, from);
        expect([
            w.queued.length,
            logOf(w).map((l) => [l.tag, l.verdict]),
        ]).toEqual([
            isPushing ? 1 : 0,
            [['done', isPushing ? 'passed' : 'held']],
        ]);
    });

// FRM-748: a [done] whose sender already has an ask on dima's board needs nothing of clio: it rides her next prompt and never
// pushes, late or at once; a «final» one still pushes (the comms run's #73, #76, #86, #137, #139)
// the ask published a minute before the [done], unless `at` says otherwise
const onBoard = (
    w: ReturnType<typeof world>,
    mark?: string,
    sid = DESIGNER.sessionId,
    at = EVEN - MIN,
) =>
    w.store.set(`asks:${sid}`, {
        asks: ['look: FRM-591 round four'],
        at,
        items: [
            {
                id: 'o1',
                text: 'look: FRM-591 round four',
                ...(mark ? { mark } : {}),
            },
        ],
        label: 'designer',
    });

test("a [done] whose next step sits on dima's board rides, and its late flush pushes nothing", async ($, on) => {
    const w = world(on, { peers: [codiePeer, DESIGNER] });
    onBoard(w);
    await start($);
    await ping($, '[done] FRM-591 round four is on the canvas', DESIGNER.name);
    await w.clock.advance(11 * MIN);
    expect([
        w.queued.length,
        w.submitted.filter((s) => s.includes(NOTE_HEAD)),
        w.appended.filter((a) => a.includes('round four')).length,
    ]).toEqual([0, [], 1]);
});

for (const [why, body, mark] of [
    [
        'a final [done] pushes beside an open ask',
        '[done] FRM-591 final: round four',
        undefined,
    ],
    [
        'a [done] pushes once dima ticked the ask',
        '[done] FRM-591 round four',
        'tick',
    ],
    [
        'a [done] asking clio pushes beside an open ask',
        '[done] FRM-591 round four; land it now or after the siesta?',
        undefined,
    ],
    [
        'a [done] beside an ask on another ticket pushes',
        '[done] FRM-592 dock icons redrawn',
        undefined,
    ],
    [
        'a [done] naming no ticket pushes beside an open ask',
        '[done] the dock icons are redrawn',
        undefined,
    ],
    [
        'a [done] beside an ask published long before it pushes',
        '[done] FRM-591 dock icons redrawn',
        'old',
    ],
] as const)
    test(why, async ($, on) => {
        const w = world(on, { peers: [codiePeer, DESIGNER] });
        if (mark === 'old') onBoard(w, undefined, undefined, EVEN - 40 * MIN);
        else onBoard(w, mark);
        await start($);
        await ping($, body, DESIGNER.name);
        expect(w.queued.length).toBe(1);
    });

test("a lane's sixth sense's [done] pushes beside an open ask of its own", async ($, on) => {
    const w = world(on, {
        files: laneAt(1),
        peers: [codiePeer, SENSE, WING, DESIGNER],
    });
    onBoard(w, undefined, SENSE.sessionId);
    await start($);
    await ping($, '[done] FRM-591 is clean', SENSE.name);
    expect(w.queued.length).toBe(1);
});
