import {
    CLIO,
    CODIE,
    CODIE_NAME,
    FILE,
    type KeptLane,
    PID,
    SID,
    type Step,
    codieAt,
    create,
    kept,
    keptLane,
    lane,
    marked,
    plant,
    poll,
    say,
    shelf,
    start,
    world,
} from './lane-world.ts';
import { expect, test } from './shared-boot.ts';
import { THREADS_FILE, recordOf, threadsFile } from './threads.ts';

/* FRM-602: a dispatch opens its lane's card — x's thread record names the lane, the stash draws the card */
const DISPATCHED = '/home/.local/state/x/lanes/mods-lane-9/lane-plan.md';
const dispatched = (
    codies: {
        sessionId: string;
        pid: number;
        lane?: string;
        coordinator?: string;
        dispatchedBy?: string;
        at?: number;
        dispatchedAt?: number;
        ticket?: string;
    }[],
    self = recordOf(CLIO),
) => ({
    files: {
        [THREADS_FILE]: threadsFile([
            { pid: PID, sessionId: SID, ...self },
            ...codies.map((c) => ({
                dispatchedBy: 'clio-main',
                ...c,
                role: 'codie',
            })),
        ]),
    },
    peers: codies.map((c) => codieAt(c.sessionId, { pid: c.pid })),
});
const titled = (w: ReturnType<typeof world>, steps: Step[]) => {
    plant(w, steps, DISPATCHED);
    w.files[DISPATCHED] = `# mods lane 9 — lane plan\n\n${w.files[DISPATCHED]}`;
};

test('a live codie dispatched into a lane with a plan opens its card on the next poll, codie linked', async ($, on) => {
    const w = world(
        on,
        dispatched([{ lane: 'mods-lane-9', pid: 5001, sessionId: CODIE }]),
    );
    titled(w, marked('x  '));
    await start($);
    await poll(w);
    const cards = kept(w).filter((l) => !l.endedAt);
    expect(cards.map((l) => [l.title, l.plan, l.members.codie])).toEqual([
        [
            'mods lane 9',
            '~/.local/state/x/lanes/mods-lane-9/lane-plan.md',
            CODIE_NAME,
        ],
    ]);
    expect(cards[0]?.items.map((i) => [i.text, i.isDone])).toEqual([
        ['step 1', true],
        ['step 2', false],
        ['step 3', false],
    ]);
});

// FRM-649 exit 2 (FRM-616:W36–W38), W39: the card's title is the lane record's «<scope> — <ticket> <what>», the ticket the
// codie runs, never the plan's heading
test("a dispatched lane's card reads «<scope> — <ticket> <what>» from x lane show, the heading only when the record has none", async ($, on) => {
    const w = world(
        on,
        dispatched([
            {
                lane: 'mods-lane-9',
                pid: 5001,
                sessionId: CODIE,
                ticket: 'FRM-9',
            },
        ]),
    );
    titled(w, marked('x  '));
    w.shows['mods-lane-9'] = {
        lane: 'mods-lane-9',
        members: { [CODIE]: 'codie' },
        scope: 'mods',
        what: 'one ask counter, cards from the lane record',
    };
    await start($);
    await poll(w);
    // the card opens under its record's title, never the heading first
    const opened = kept(w).find((l) => !l.endedAt)?.title;
    await poll(w);
    const cards = kept(w).filter((l) => !l.endedAt);
    expect([
        opened,
        cards.map((l) => [l.title, l.ticket, l.members.codie]),
        w.showRuns,
    ]).toEqual([
        'mods — FRM-9 one ask counter, cards from the lane record',
        [
            [
                'mods — FRM-9 one ask counter, cards from the lane record',
                'FRM-9',
                CODIE_NAME,
            ],
        ],
        // read once for the dispatch, never each poll
        ['mods-lane-9'],
    ]);
});

test('the sixth sense x lane show names joins the card beside the codie, once it runs', async ($, on) => {
    const SIXTH_SID = 'sx6sx6sx-sixth';
    const setup = dispatched([
        { lane: 'mods-lane-9', pid: 5001, sessionId: CODIE },
    ]);
    const w = world(on, {
        ...setup,
        peers: [
            ...setup.peers,
            codieAt(SIXTH_SID, { name: '⚡ 🔎 mods | FRM-9', pid: 5002 }),
        ],
    });
    titled(w, marked('x  '));
    w.shows['mods-lane-9'] = {
        lane: 'mods-lane-9',
        members: { [CODIE]: 'codie', [SIXTH_SID]: 'sixth-sense' },
        scope: 'mods',
        what: 'one ask counter',
    };
    await start($);
    await poll(w);
    await poll(w);
    const card = kept(w).find((l) => !l.endedAt);
    expect([card?.members.codie, card?.members['sixth-sense']]).toEqual([
        CODIE_NAME,
        '⚡ 🔎 mods | FRM-9',
    ]);
});

test("a lane's next dispatch retitles its open card from the record", async ($, on) => {
    const w = world(
        on,
        dispatched([{ lane: 'mods-lane-9', pid: 5001, sessionId: CODIE }]),
    );
    titled(w, marked('x  '));
    w.shows['mods-lane-9'] = {
        lane: 'mods-lane-9',
        members: { [CODIE]: 'codie' },
        scope: 'mods',
        what: 'the first chunk',
    };
    await start($);
    await poll(w);
    // the next dispatch rewrites the codie's record: a new time, the next ticket
    w.shows['mods-lane-9'] = {
        lane: 'mods-lane-9',
        members: { [CODIE]: 'codie' },
        scope: 'mods',
        what: 'the next chunk',
    };
    Object.assign(
        w.files,
        dispatched([
            {
                at: 2,
                dispatchedAt: 2,
                lane: 'mods-lane-9',
                pid: 5001,
                sessionId: CODIE,
            },
        ]).files,
    );
    await poll(w);
    expect(
        kept(w)
            .filter((l) => !l.endedAt)
            .map((l) => l.title),
    ).toEqual(['mods — the next chunk']);
});

test('an x lane show that fails is read again on the next poll', async ($, on) => {
    const w = world(
        on,
        dispatched([{ lane: 'mods-lane-9', pid: 5001, sessionId: CODIE }]),
    );
    titled(w, marked('x  '));
    await start($);
    await poll(w);
    w.shows['mods-lane-9'] = {
        lane: 'mods-lane-9',
        members: { [CODIE]: 'codie' },
        scope: 'mods',
        what: 'read on the second try',
    };
    await poll(w);
    expect([
        kept(w)
            .filter((l) => !l.endedAt)
            .map((l) => l.title),
        w.showRuns,
    ]).toEqual([
        ['mods — read on the second try'],
        ['mods-lane-9', 'mods-lane-9'],
    ]);
});

test("a title clio gave the card by hand stands until the lane's records change", async ($, on) => {
    const w = world(
        on,
        dispatched([{ lane: 'mods-lane-9', pid: 5001, sessionId: CODIE }]),
    );
    titled(w, marked('x  '));
    w.shows['mods-lane-9'] = {
        lane: 'mods-lane-9',
        members: { [CODIE]: 'codie' },
        scope: 'mods',
        what: 'the record title',
    };
    await start($);
    await poll(w);
    const id = kept(w).find((l) => !l.endedAt)?.id;
    await lane($, { act: 'edit', id, title: 'mods — her own words' });
    // x's sync moves `at` on every live record, with no dispatch
    const records = JSON.parse(w.files[THREADS_FILE] ?? '{}');
    for (const t of records.threads) t.at = 900;
    w.files[THREADS_FILE] = JSON.stringify(records);
    await poll(w);
    expect(
        kept(w)
            .filter((l) => !l.endedAt)
            .map((l) => l.title),
    ).toEqual(['mods — her own words']);
});

test('a sixth sense x records after the dispatch joins the card on a later poll', async ($, on) => {
    const SIXTH_SID = 'sx6sx6sx-sixth';
    const setup = dispatched([
        { lane: 'mods-lane-9', pid: 5001, sessionId: CODIE },
    ]);
    const w = world(on, {
        ...setup,
        peers: [
            ...setup.peers,
            codieAt(SIXTH_SID, { name: '⚡ 🔎 mods | FRM-9', pid: 5002 }),
        ],
    });
    titled(w, marked('x  '));
    w.shows['mods-lane-9'] = {
        lane: 'mods-lane-9',
        members: { [CODIE]: 'codie' },
        scope: 'mods',
        what: 'one ask counter',
    };
    await start($);
    await poll(w);
    // the summon of the sixth sense writes its record into the lane; the codie's stays as it was
    w.files[THREADS_FILE] = threadsFile([
        { pid: PID, sessionId: SID, ...recordOf(CLIO) },
        {
            dispatchedBy: 'clio-main',
            lane: 'mods-lane-9',
            pid: 5001,
            role: 'codie',
            sessionId: CODIE,
        },
        {
            lane: 'mods-lane-9',
            pid: 5002,
            role: 'sixth-sense',
            sessionId: SIXTH_SID,
        },
    ]);
    w.shows['mods-lane-9'] = {
        lane: 'mods-lane-9',
        members: { [CODIE]: 'codie', [SIXTH_SID]: 'sixth-sense' },
        scope: 'mods',
        what: 'one ask counter',
    };
    await poll(w);
    await poll(w);
    expect(kept(w).find((l) => !l.endedAt)?.members['sixth-sense']).toBe(
        '⚡ 🔎 mods | FRM-9',
    );
});

// FRM-649 step 119: a card ended before the lane's next dispatch leaves the plan free for a new card; one ended after it
// holds, so a lane clio closed never comes back. x's sync moves the record's `at` each poll (here 400, after every end),
// so the end is read against `dispatchedAt` (200) alone (flyway f57); the end is per lane, never per thread
for (const [name, endedAt, plan, open] of [
    ['ended before the dispatch opens a new card', 100, 'mods-lane-9', 1],
    [
        'ended after the dispatch, its record synced since, opens none',
        300,
        'mods-lane-9',
        0,
    ],
    ['of another lane leaves this lane its card', 300, 'mods-lane-8', 1],
] as const)
    test(`a lane card ${name}`, async ($, on) => {
        const d = dispatched([
            {
                at: 400,
                dispatchedAt: 200,
                lane: 'mods-lane-9',
                pid: 5001,
                sessionId: CODIE,
            },
        ]);
        const w = world(on, {
            ...d,
            files: {
                ...d.files,
                ...shelf(
                    keptLane({
                        endedAt,
                        plan: `~/.local/state/x/lanes/${plan}/lane-plan.md`,
                    }),
                ),
            },
        });
        titled(w, marked('x  '));
        await start($);
        await poll(w);
        expect(kept(w).filter((l) => !l.endedAt).length).toBe(open);
    });

// FRM-527:W139: one lane, one card. a hand card linked to a codie of the lane takes the plan once the dispatch (200) is
// newer than her last move of it; a link is no move of hers
const OLD_CODIE = 'd0d0d0d0-older';
for (const [name, over, want] of [
    [
        'her last move older takes the plan, its title kept',
        [{ id: 'l1', movedByHand: 100 }],
        [['l1', 'mods-lane-9', 'speak — by hand']],
    ],
    ...(['create', 'edit', 'step'] as const).map(
        (act) =>
            [
                `her ${act} newer stays a hand card, alone`,
                [{ act, id: 'l1', movedByHand: 300 }],
                [['l1', undefined, 'speak — by hand']],
            ] as const,
    ),
    [
        'linked to an id its codie cleared from takes the plan',
        [{ codie: 'e0e0e0e0-cleared', id: 'l1', movedByHand: 100 }],
        [['l1', 'mods-lane-9', 'speak — by hand']],
    ],
    [
        "her codie's followed step newer takes the plan",
        [{ act: 'step', by: CODIE_NAME, id: 'l1', movedByHand: 300 }],
        [['l1', 'mods-lane-9', 'speak — by hand']],
    ],
    [
        'linked by name alone takes the plan',
        [{ codie: CODIE_NAME, id: 'l1', movedByHand: 100, name: CODIE_NAME }],
        [['l1', 'mods-lane-9', 'speak — by hand']],
    ],
    [
        "linked to the lane's older codie takes the plan",
        [{ codie: OLD_CODIE, id: 'l1', movedByHand: 100 }],
        [['l1', 'mods-lane-9', 'speak — by hand']],
    ],
    [
        'linked to another codie is left, and the lane opens its own',
        [{ codie: 'f0f0f0f0-other', id: 'l1', movedByHand: 100 }],
        [
            ['l1', undefined, 'speak — by hand'],
            ['l2', 'mods-lane-9', 'mods — lane 9'],
        ],
    ],
    [
        "that follows another lane's plan is left",
        [{ id: 'l1', movedByHand: 100, plan: 'speak-hunt' }],
        [
            ['l1', 'speak-hunt', 'speak — by hand'],
            ['l2', 'mods-lane-9', 'mods — lane 9'],
        ],
    ],
    [
        'two of them: the newest takes the plan',
        [
            { id: 'l1', movedByHand: 100 },
            { id: 'l2', movedByHand: 100, title: 'starry — by hand' },
        ],
        [
            ['l1', undefined, 'speak — by hand'],
            ['l2', 'mods-lane-9', 'starry — by hand'],
        ],
    ],
    [
        'ended is never taken',
        // ended a week or less before the world's clock, so the archive keeps it in the file
        [
            {
                endedAt: new Date(2026, 9, 11, 18, 0).getTime(),
                id: 'l1',
                movedByHand: 100,
            },
        ],
        [
            ['l1', undefined, 'speak — by hand'],
            ['l2', 'mods-lane-9', 'mods — lane 9'],
        ],
    ],
    [
        'a wing opened takes the plan',
        [{ id: 'l1', movedByHand: 100, runner: '🦉🪽 clio: wing 1' }],
        [['l1', 'mods-lane-9', 'speak — by hand']],
    ],
] as const)
    test(`a dispatch and a hand card ${name}`, async ($, on) => {
        const planOf = (lane: string) =>
            `~/.local/state/x/lanes/${lane}/lane-plan.md`;
        const d = dispatched([
            {
                at: 400,
                dispatchedAt: 200,
                lane: 'mods-lane-9',
                pid: 5001,
                sessionId: CODIE,
            },
            {
                at: 50,
                dispatchedAt: 50,
                lane: 'mods-lane-9',
                pid: 5002,
                sessionId: OLD_CODIE,
            },
        ]);
        const cards = over.map(
            ({ act, by, codie, movedByHand, name, plan, ...rest }: HandCard) =>
                keptLane({
                    history: [
                        { act: 'create', at: 100, current: 0, done: 0 },
                        {
                            act: act ?? 'edit',
                            at: movedByHand,
                            ...(by ? { by } : {}),
                            current: 0,
                            done: 0,
                        },
                        { act: 'link codie', at: 900, current: 0, done: 0 },
                    ],
                    linkedIds: { codie: codie ?? CODIE },
                    members: name ? { codie: name } : {},
                    title: 'speak — by hand',
                    ...rest,
                    ...(plan ? { plan: planOf(plan) } : {}),
                }),
        );
        const w = world(on, {
            ...d,
            files: { ...d.files, ...shelf(...cards) },
        });
        w.store.set('succ:e0e0e0e0-cleared', {
            at: w.clock.now(),
            sid: CODIE,
        });
        titled(w, marked('x  '));
        plant(w, marked('x  '), planOf('speak-hunt').replace('~', '/home'));
        w.shows['mods-lane-9'] = {
            lane: 'mods-lane-9',
            members: { [CODIE]: 'codie' },
            scope: 'mods',
            what: 'lane 9',
        };
        await start($);
        await poll(w);
        const records = JSON.parse(w.files[THREADS_FILE] ?? '{}');
        for (const t of records.threads) t.at = 900;
        w.files[THREADS_FILE] = JSON.stringify(records);
        await poll(w);
        expect(
            kept(w).map((l) => [l.id, l.plan?.split('/').at(-2), l.title]),
        ).toEqual(want as never);
    });

// the newer codie (dispatched 200) and the older (50) of one lane, l1 on the plan and linked to the older
const twoCodies = (on: Parameters<typeof world>[0], ...cards: KeptLane[]) => {
    const d = dispatched([
        {
            at: 400,
            dispatchedAt: 200,
            lane: 'mods-lane-9',
            pid: 5001,
            sessionId: CODIE,
        },
        {
            at: 50,
            dispatchedAt: 50,
            lane: 'mods-lane-9',
            pid: 5002,
            sessionId: OLD_CODIE,
        },
    ]);
    const w = world(on, { ...d, files: { ...d.files, ...shelf(...cards) } });
    titled(w, marked('x  '));
    return w;
};
const handCard = (id: string, codie: string, movedAt: number) =>
    keptLane({
        history: [{ act: 'create', at: movedAt, current: 0, done: 0 }],
        id,
        linkedIds: { codie },
        title: 'speak — by hand',
    });

// an older codie that cleared since its card was linked: the card holds the id it left
for (const linked of [OLD_CODIE, 'e0e0e0e0-cleared'])
    test(`the older codie's card ends once a hand card links the newer one, linked as ${linked}`, async ($, on) => {
        const w = twoCodies(
            on,
            keptLane({
                id: 'l1',
                linkedIds: { codie: linked },
                plan: '~/.local/state/x/lanes/mods-lane-9/lane-plan.md',
            }),
            handCard('l2', CODIE, 410),
        );
        w.store.set('succ:e0e0e0e0-cleared', {
            at: w.clock.now(),
            sid: OLD_CODIE,
        });
        await start($);
        await poll(w);
        await poll(w);
        expect(
            kept(w).map((l) => [l.id, Boolean(l.endedAt), l.linkedIds?.codie]),
        ).toEqual([
            ['l1', true, linked],
            ['l2', false, CODIE],
        ]);
    });

test('her move landing while x reads the plan keeps her card a hand card', async ($, on) => {
    const w = twoCodies(on, handCard('l1', CODIE, 100));
    w.planRead.during = () => {
        const store = JSON.parse(w.files[FILE] ?? '{}');
        store.lanes[0].history.push({
            act: 'edit',
            at: 300,
            current: 0,
            done: 0,
        });
        w.files[FILE] = JSON.stringify(store);
    };
    await start($);
    await poll(w);
    expect(kept(w).map((l) => [l.plan, l.history.map((h) => h.act)])).toEqual([
        [undefined, ['create', 'edit']],
    ]);
});

// FRM-703 slice D round 2: the take is decided again on the card as the lanes lock holds it
test('her move landing as the take waits on the lanes lock keeps her card a hand card', async ($, on) => {
    const held: { w?: ReturnType<typeof twoCodies> } = {};
    on('process.run', (_$, e, next) => {
        const w = held.w;
        if (
            w &&
            e.argv[0] === 'mkdir' &&
            String(e.argv.at(-1)).endsWith('lanes.json.lock')
        ) {
            const store = JSON.parse(w.files[FILE] ?? '{}');
            store.lanes[0].history.push({
                act: 'edit',
                at: 300,
                current: 0,
                done: 0,
            });
            w.files[FILE] = JSON.stringify(store);
            held.w = undefined;
        }
        return next(e);
    });
    const w = twoCodies(on, handCard('l1', CODIE, 100));
    held.w = w;
    await start($);
    await poll(w);
    expect(kept(w).map((l) => [l.plan, l.history.map((h) => h.act)])).toEqual([
        [undefined, ['create', 'edit']],
    ]);
});

test('a card that took the plan keeps its title on a fresh read of the record', async ($, on) => {
    const plan = '~/.local/state/x/lanes/mods-lane-9/lane-plan.md';
    const d = dispatched([
        { dispatchedAt: 200, lane: 'mods-lane-9', pid: 5001, sessionId: CODIE },
    ]);
    const took = [{ act: 'take', at: 250, current: 0, done: 0 }];
    const w = world(on, {
        ...d,
        files: {
            ...d.files,
            ...shelf(
                keptLane({ history: took, plan, title: 'speak — by hand' }),
            ),
        },
    });
    titled(w, marked('x  '));
    w.shows['mods-lane-9'] = {
        lane: 'mods-lane-9',
        members: { [CODIE]: 'codie' },
        scope: 'mods',
        what: 'lane 9',
    };
    await start($);
    await poll(w);
    expect(kept(w).map((l) => l.title)).toEqual(['speak — by hand']);
});

for (const [name, steps] of [
    ['no numbered step', []],
    ['a step with no ticket', [['x', undefined, 'step 1']]],
] as const)
    test(`a hand card never takes a plan that holds ${name}`, async ($, on) => {
        const d = dispatched([
            {
                dispatchedAt: 200,
                lane: 'mods-lane-9',
                pid: 5001,
                sessionId: CODIE,
            },
        ]);
        const w = world(on, {
            ...d,
            files: {
                ...d.files,
                ...shelf(keptLane({ linkedIds: { codie: CODIE } })),
            },
        });
        titled(w, steps as unknown as Step[]);
        await start($);
        await poll(w);
        expect(kept(w).map((l) => [l.id, l.plan])).toEqual([['l1', undefined]]);
    });

test("a wing's dispatch takes the wing's own hand card", async ($, on) => {
    const wing = '🦉🪽 clio: wing 2';
    const d = dispatched(
        [
            {
                dispatchedAt: 200,
                dispatchedBy: 'clio-wing-2',
                lane: 'mods-lane-9',
                pid: 5001,
                sessionId: CODIE,
            },
        ],
        recordOf(wing),
    );
    const w = world(on, {
        ...d,
        files: {
            ...d.files,
            ...shelf(keptLane({ linkedIds: { codie: CODIE }, runner: wing })),
        },
        name: wing,
    });
    titled(w, marked('x  '));
    await start($);
    await poll(w);
    expect(kept(w).map((l) => [l.id, !!l.plan])).toEqual([['l1', true]]);
});

test('a dispatch opens no card for a gone codie, a record with no lane, or a lane with no plan', async ($, on) => {
    const w = world(on, {
        ...dispatched([
            { lane: 'mods-lane-9', pid: 5001, sessionId: CODIE },
            { pid: 5002, sessionId: 'n0n0n0n0-no-lane' },
            { lane: 'mods-lane-10', pid: 5003, sessionId: 'p0p0p0p0-no-plan' },
        ]),
        peers: [
            codieAt('n0n0n0n0-no-lane', { pid: 5002 }),
            codieAt('p0p0p0p0-no-plan', { pid: 5003 }),
        ],
    });
    titled(w, marked('   '));
    await start($);
    await poll(w);
    expect(kept(w)).toEqual([]);
});

test('a session that is not the coordinator opens no card from a dispatch', async ($, on) => {
    const w = world(on, {
        ...dispatched(
            [{ lane: 'mods-lane-9', pid: 5001, sessionId: CODIE }],
            {},
        ),
        name: '⚡ 🔧 herdr | FRM-1',
    });
    titled(w, marked('   '));
    await start($);
    await poll(w);
    expect(kept(w)).toEqual([]);
});

test('a second dispatch into the lane keeps one card and links its codie', async ($, on) => {
    const w = world(on, {
        ...dispatched([{ lane: 'mods-lane-9', pid: 5001, sessionId: CODIE }]),
        peers: [
            codieAt(CODIE),
            codieAt('j0j0j0j0-joiner', {
                name: '⚡ 🔧 mods | FRM-9',
                pid: 5002,
            }),
        ],
    });
    titled(w, marked('   '));
    await start($);
    await poll(w);
    // the first codie lives on and keeps its record, listed after the joiner: only the newest dispatch holds the link
    w.files[THREADS_FILE] = threadsFile([
        { pid: PID, sessionId: SID, ...recordOf(CLIO) },
        {
            at: 2,
            dispatchedBy: 'clio-main',
            lane: 'mods-lane-9',
            pid: 5002,
            role: 'codie',
            sessionId: 'j0j0j0j0-joiner',
        },
        {
            at: 1,
            dispatchedBy: 'clio-main',
            lane: 'mods-lane-9',
            pid: 5001,
            role: 'codie',
            sessionId: CODIE,
        },
    ]);
    titled(w, marked('    '));
    await poll(w);
    const links = () =>
        kept(w)[0]?.history.filter((h) => h.act === 'link codie').length;
    const after = links();
    await poll(w);
    await poll(w);
    const cards = kept(w).filter((l) => !l.endedAt);
    expect(cards.map((l) => [l.members.codie, l.items.length])).toEqual([
        ['⚡ 🔧 mods | FRM-9', 4],
    ]);
    expect(links()).toBe(after);
});

test('a card clio opened by hand on the plan gets no second one from the dispatch', async ($, on) => {
    const w = world(
        on,
        dispatched([{ lane: 'mods-lane-9', pid: 5001, sessionId: CODIE }]),
    );
    titled(w, marked('   '));
    await start($);
    await create($, {
        items: undefined,
        plan: '~/.local/state/x/lanes/mods-lane-9/lane-plan.md',
    });
    await poll(w);
    expect(kept(w).filter((l) => !l.endedAt)).toHaveLength(1);
});

test('a lane whose card clio ended opens no new card while its codie lives on', async ($, on) => {
    const w = world(
        on,
        dispatched([{ lane: 'mods-lane-9', pid: 5001, sessionId: CODIE }]),
    );
    titled(w, marked('xxx'));
    await start($);
    await poll(w);
    await lane($, { act: 'end', id: kept(w)[0]?.id });
    await poll(w);
    expect(kept(w).filter((l) => !l.endedAt)).toEqual([]);
});

test("a lane a wing dispatched opens in that wing's session as its card, never in main's", async ($, on) => {
    const codie = {
        dispatchedBy: 'clio-wing-2',
        lane: 'mods-lane-9',
        pid: 5001,
        sessionId: CODIE,
    };
    const wing = '🦉🪽 clio: wing 2';
    const main = world(on, {
        files: {
            [THREADS_FILE]: threadsFile([
                { pid: PID, sessionId: SID, ...recordOf(CLIO) },
                { pid: 5009, sessionId: 'w1w1w1w1-wing', ...recordOf(wing) },
                { ...codie, role: 'codie' },
            ]),
        },
        peers: [
            codieAt(CODIE, { pid: 5001 }),
            { name: wing, pid: 5009, sessionId: 'w1w1w1w1-wing' },
        ],
    });
    titled(main, marked('   '));
    await start($);
    await poll(main);
    expect(kept(main)).toEqual([]);
});

test('a wing opens the card of a lane it dispatched, its runner set', async ($, on) => {
    const wing = '🦉🪽 clio: wing 2';
    const w = world(on, {
        ...dispatched(
            [
                {
                    dispatchedBy: 'clio-wing-2',
                    lane: 'mods-lane-9',
                    pid: 5001,
                    sessionId: CODIE,
                },
            ],
            recordOf(wing),
        ),
        name: wing,
    });
    titled(w, marked('   '));
    await start($);
    await poll(w);
    expect(kept(w).map((l) => [l.title, l.runner, l.members.codie])).toEqual([
        ['mods lane 9', wing, CODIE_NAME],
    ]);
});

test('a codie a summon recorded with a lane but no dispatching clio opens no card', async ($, on) => {
    const w = world(
        on,
        dispatched([
            {
                coordinator: 'clio-main',
                dispatchedBy: undefined,
                lane: 'mods-lane-9',
                pid: 5001,
                sessionId: CODIE,
            },
        ]),
    );
    titled(w, marked('   '));
    await start($);
    await poll(w);
    expect(kept(w)).toEqual([]);
});

/* FRM-767: the coordinator of a lane's codie keeps its card, tilde beside clio and a wing */

const TILDE = '🪼 tilde';
const TILDE_PID = 5009;
const TILDE_SID = 't1t1t1t1-tilde';
const BY_TILDE = {
    coordinator: 'tilde',
    dispatchedBy: 'tilde',
    lane: 'mods-lane-9',
    pid: 5001,
    sessionId: CODIE,
};
const TAKEN = { ...BY_TILDE, dispatchedBy: 'clio-main' };
// this session under a name, one codie of the lane, and a live tilde beside when this session is not her
const seated = (
    on: Parameters<typeof world>[0],
    name: string,
    codie: typeof BY_TILDE,
    {
        cards = [] as KeptLane[],
        isTildeUp = true,
        joiner = undefined as string | undefined,
    } = {},
) => {
    const w = world(on, {
        files: {
            [THREADS_FILE]: threadsFile([
                { pid: PID, sessionId: SID, ...recordOf(name) },
                ...(name === TILDE
                    ? []
                    : [
                          {
                              pid: TILDE_PID,
                              sessionId: TILDE_SID,
                              ...recordOf(TILDE),
                          },
                      ]),
                { ...codie, dispatchedAt: 200, role: 'codie' },
                // tilde's newer codie in the same lane, its record synced earlier
                ...(joiner
                    ? [
                          {
                              ...BY_TILDE,
                              dispatchedAt: 300,
                              pid: 5002,
                              role: 'codie',
                              sessionId: joiner,
                          },
                      ]
                    : []),
            ]),
            ...(cards.length ? shelf(...cards) : {}),
        },
        name,
        peers: [
            codieAt(CODIE),
            ...(joiner
                ? [codieAt(joiner, { name: '⚡ 🔧 mods | FRM-9', pid: 5002 })]
                : []),
            ...(name !== TILDE && isTildeUp
                ? [{ name: TILDE, pid: TILDE_PID, sessionId: TILDE_SID }]
                : []),
        ],
    });
    titled(w, marked('x  '));
    return w;
};
const open = (w: ReturnType<typeof world>) => kept(w).filter((l) => !l.endedAt);
const planned = (over: Partial<KeptLane> = {}) =>
    keptLane({
        linkedIds: { codie: CODIE },
        members: { codie: CODIE_NAME },
        plan: '~/.local/state/x/lanes/mods-lane-9/lane-plan.md',
        ...over,
    });

test('a lane tilde dispatched opens its card in her session, codie linked, and she edits and ends it', async ($, on) => {
    const w = seated(on, TILDE, BY_TILDE);
    await start($);
    await poll(w);
    const [card] = open(w);
    expect([card?.runner, card?.members.codie, open(w).length]).toEqual([
        TILDE,
        CODIE_NAME,
        1,
    ]);
    const id = card?.id;
    expect([
        (await lane($, { act: 'edit', id, title: 'hers' })).deny,
        kept(w)[0]?.title,
        (await lane($, { act: 'end', id })).deny,
        open(w).length,
    ]).toEqual([undefined, 'hers', undefined, 0]);
});

test("a tilde's lane stays hers while she lives, and is main's once she is gone", async ($, on) => {
    const w = seated(on, CLIO, BY_TILDE);
    await start($);
    await poll(w);
    const beside = open(w).length;
    delete w.files[`/home/.claude/sessions/${TILDE_PID}.json`];
    await poll(w);
    expect([beside, open(w).length]).toEqual([0, 1]);
});

// the hunt's tester 17: a registry that did not read counted every session dead, so main took tilde's lanes and she lost them
for (const name of [CLIO, TILDE])
    test(`the session registry does not read: ${name} moves no card, and tilde's op says why`, async ($, on) => {
        const w = seated(on, name, BY_TILDE, { cards: [planned()] });
        await start($);
        w.pidReads.exits = Number.POSITIVE_INFINITY;
        await poll(w);
        const unread = open(w).map((l) => l.items.length);
        const r = await lane($, { act: 'edit', id: 'l1', title: 'x' });
        w.pidReads.exits = 0;
        await poll(w);
        expect([unread, r.deny, open(w).map((l) => l.items.length)]).toEqual([
            [2],
            name === TILDE
                ? expect.stringContaining('the session registry did not read')
                : undefined,
            [name === TILDE ? 3 : 2],
        ]);
    });

for (const role of ['codie', 'sixth-sense'])
    test(`a ${role} on a lane tilde runs writes no card`, async ($, on) => {
        const w = seated(on, `⚡ 🔧 mods: ${role}`, BY_TILDE, {
            cards: [planned()],
        });
        w.files[THREADS_FILE] = threadsFile([
            { lane: 'mods-lane-9', pid: PID, role, sessionId: SID },
        ]);
        await start($);
        const was = w.files[FILE];
        for (const input of [
            { act: 'create', items: [{ text: 'a' }], title: 'x' },
            { act: 'step', current: 1, id: 'l1' },
            { act: 'end', id: 'l1' },
        ])
            expect((await lane($, input)).deny).toContain('write the lanes');
        expect(w.files[FILE]).toBe(was);
    });

test("a lane tilde takes over keeps main's one card, its plan followed, its ops hers", async ($, on) => {
    const w = seated(on, TILDE, TAKEN, { cards: [planned()] });
    await start($);
    await poll(w);
    const followed = open(w).map((l) => [l.id, l.items.length, l.current]);
    const r = await lane($, { act: 'edit', id: 'l1', title: 'hers' });
    expect([followed, r.deny]).toEqual([[['l1', 3, 1]], undefined]);
});

for (const [name, links] of [
    [TILDE, ['⚡ 🔧 mods | FRM-9']],
    [CLIO, [CODIE_NAME]],
] as const)
    test(`tilde dispatches a second codie into main's lane: polled by ${name}, the card links ${links[0]}`, async ($, on) => {
        const older = { ...TAKEN, coordinator: 'clio-main' };
        const w = seated(on, name, older, {
            cards: [planned()],
            joiner: 'j0j0j0j0-joiner',
        });
        await start($);
        await poll(w);
        await poll(w);
        expect(open(w).map((l) => l.members.codie)).toEqual([...links]);
    });

for (const [name, deny] of [
    [CLIO, undefined],
    [TILDE, expect.stringContaining('lane l1 is not one')],
] as const)
    test(`a starry card clio opened, tilde live: ${name} ${deny ? 'is refused' : 'steps it'}`, async ($, on) => {
        const starry = {
            ...BY_TILDE,
            coordinator: 'clio-main',
            dispatchedBy: 'clio-main',
            lane: 'starry-batch-3',
        };
        seated(on, name, starry, {
            cards: [planned({ plan: undefined, title: 'starry' })],
        });
        await start($);
        const r = await lane($, { act: 'step', current: 1, id: 'l1' });
        expect(r.deny).toEqual(deny);
    });

test('a codie dispatched on into another lane leaves its first card with the coordinator that ran it', async ($, on) => {
    const w = seated(
        on,
        TILDE,
        { ...TAKEN, coordinator: 'clio-main', lane: 'mods-lane-10' },
        { cards: [planned({ runner: TILDE })] },
    );
    await start($);
    const r = await lane($, { act: 'end', id: 'l1' });
    expect([r.deny, open(w)]).toEqual([undefined, []]);
});

test('a hand card with no plan is taken over too, never doubled', async ($, on) => {
    const w = seated(on, TILDE, TAKEN, {
        cards: [planned({ plan: undefined, title: 'by hand' })],
    });
    await start($);
    const r = await lane($, { act: 'step', current: 1, id: 'l1' });
    await poll(w);
    expect([r.deny, open(w).map((l) => [l.id, l.title])]).toEqual([
        undefined,
        [['l1', 'by hand']],
    ]);
});

test('a card tilde took over stays hers to end once its codie has stopped', async ($, on) => {
    const w = seated(on, TILDE, TAKEN, { cards: [planned()] });
    await start($);
    await poll(w);
    // x drops a stopped codie's record at its next sync
    w.files[THREADS_FILE] = threadsFile([
        { pid: PID, sessionId: SID, ...recordOf(TILDE) },
    ]);
    delete w.files['/home/.claude/sessions/5001.json'];
    const r = await lane($, { act: 'end', id: 'l1' });
    expect([r.deny, open(w)]).toEqual([undefined, []]);
});

test("a lane whose wing closed before its plan landed opens in main's session", async ($, on) => {
    const w = seated(on, CLIO, {
        ...BY_TILDE,
        coordinator: 'clio-wing-9',
        dispatchedBy: 'clio-wing-9',
    });
    await start($);
    await poll(w);
    expect(open(w)).toHaveLength(1);
});

test('a wing runs again the lane a tilde took from it, once she is gone', async ($, on) => {
    const wing = '🦉🪽 clio: wing 2';
    const w = seated(
        on,
        wing,
        { ...BY_TILDE, dispatchedBy: 'clio-wing-2' },
        { cards: [planned()] },
    );
    await start($);
    const whileUp = await lane($, { act: 'edit', id: 'l1', title: 'x' });
    delete w.files[`/home/.claude/sessions/${TILDE_PID}.json`];
    await poll(w);
    const after = await lane($, { act: 'edit', id: 'l1', title: 'x' });
    expect([whileUp.deny, after.deny]).toEqual([
        expect.stringContaining('lane l1 is not one'),
        undefined,
    ]);
});

test("another lane's card on the same topic refuses no dispatched card", async ($, on) => {
    const w = seated(on, TILDE, BY_TILDE, {
        cards: [keptLane({ title: 'mods lane 9 — an older one' })],
    });
    await start($);
    await poll(w);
    expect(open(w).map((l) => l.id)).toEqual(['l1', 'l2']);
});

for (const [name, codie, heard] of [
    [TILDE, BY_TILDE, 1],
    [CLIO, BY_TILDE, 0],
    [CLIO, { ...BY_TILDE, coordinator: 'clio-main' }, 1],
] as const)
    test(`a steer on a lane ${codie.coordinator} runs reaches ${name} ${heard ? 'once' : 'never'}`, async ($, on) => {
        const w = seated(on, name, codie, { cards: [planned()] });
        w.store.set('lane-steer:l1', { isTaken: true, steer: 'cut it' });
        await start($);
        await say($, 'go');
        expect(
            w.contexts.flat().filter((c) => c.includes('lane steer from dima')),
        ).toHaveLength(heard);
    });

/* Types */

type HandCard = {
    id: string;
    movedByHand: number;
    act?: string;
    by?: string;
    codie?: string;
    endedAt?: number;
    name?: string;
    plan?: string;
    runner?: string;
    title?: string;
};
