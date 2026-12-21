import {
    WORKING,
    busy,
    codie,
    parked,
    parkedWorld,
    pass,
    sixth,
} from './parked-world.ts';
import { EVEN, MIN, SID, steps } from './quiet-helpers.ts';
import { expect, test } from './shared-boot.ts';
import { recordOf } from './threads.ts';

/* FRM-692:W4, the probe: the idle stretches of 23 Nov 2026 as `docs/knowledge/fleet-stories/lane-members-idle-and-waste-time/story.md` names
   them, minute by minute. four nobody was told of, each one wake now; four that were fine, each none */

const at = (h: number, m: number, s = 0) =>
    new Date(2026, 10, 23, h, m, s).getTime();
const speakCodie = codie({
    name: '🌗 🔧 speak | FRM-683',
    sid: 'speak001-codie',
});
const speakSixth = sixth({ name: '🌗 🔎 speak | #168', sid: 'speak001-sixth' });
const modsCodie = codie({
    name: '⚡ 🔧 mods | FRM-596',
    sid: 'mods0001-codie',
});
const modsSixth = sixth({
    name: '⚡ 🔎 mods | FRM-596',
    sid: 'mods0001-sixth',
});
const DONE = { current: 2, ...steps('BYT-168', 'BYT-168') };

test('15:39, the speak codie on a finished card: one wake inside 11 min', async ($, on) => {
    const w = parkedWorld(on, [{ ...speakCodie, at: at(15, 39) }], {
        card: { ...DONE, title: 'speak' },
        now: at(15, 39),
    });
    expect([
        await parked($, w, 9),
        (await pass($, w, 2, 30), w.wakes()),
    ]).toEqual([
        [],
        [
            expect.stringContaining(
                'finished, nothing queued for 🌗 🔧 speak | FRM-683',
            ),
        ],
    ]);
});

test('16:18, the mods card near its end, FRM-658 signed and not dispatched: one wake inside 11 min', async ($, on) => {
    const w = parkedWorld(
        on,
        [
            { ...modsCodie, at: at(16, 18) },
            { ...modsSixth, at: at(16, 17) },
        ],
        {
            card: steps('FRM-596', 'FRM-596', 'FRM-658'),
            now: at(16, 18),
            store: busy({ ...modsCodie, at: at(16, 18) }),
            tickets: { 'FRM-658': { labels: ['agent', 'signed'] } },
        },
    );
    expect([await parked($, w, 9), (await pass($, w, 2), w.wakes())]).toEqual([
        [],
        [
            expect.stringContaining(
                '2 steps left in FRM-596; next chunk FRM-658 is signed, not dispatched',
            ),
        ],
    ]);
});

test('16:17, the mods sixth sense beside a working codie, pings at 17:07 and 17:57: one wake inside 31 min', async ($, on) => {
    const reply = `reply:${modsSixth.sid}`;
    const w = parkedWorld(
        on,
        [
            { ...modsCodie, ...WORKING },
            { ...modsSixth, at: at(16, 17) },
        ],
        {
            card: steps('FRM-658', 'FRM-658', 'FRM-658', 'FRM-658'),
            now: at(16, 17),
            store: { [reply]: { at: at(16, 17) } },
        },
    );
    const ping = (pingedAt: number) => {
        w.store.set(reply, { at: at(16, 17), pingedAt });
        w.wrote.set(modsSixth.sid, pingedAt + 2000);
    };
    const early = await parked($, w, 29);
    await pass($, w, 2, 19);
    ping(at(17, 7));
    await pass($, w, 50);
    ping(at(17, 57));
    await pass($, w, 4);
    expect([early, w.wakes()]).toEqual([
        [],
        [expect.stringContaining('⚡ 🔎 mods | FRM-596 idle 30 min')],
    ]);
});

test('18:32:33, the speak codie on a second wind that never fired: one wake inside 4 min', async ($, on) => {
    const ended = at(18, 32, 33);
    const w = parkedWorld(on, [{ ...speakCodie, at: ended, status: 'shell' }], {
        card: steps('FRM-683', 'FRM-683', 'FRM-683'),
        handoffs: ['speak-hunt-2'],
        now: ended,
        store: {
            [`reply:${speakCodie.sid}`]: {
                at: ended,
                tasks: [{ description: 'the pr', id: 'm', type: 'monitor' }],
                wait: 'waiting on the pr',
            },
            [`wind:${speakCodie.sid}`]: {
                at: ended,
                blocked: 'a watch («the pr»)',
                slug: 'speak-hunt-2',
                state: 'refused',
            },
        },
    });
    const early = await parked($, w, 2);
    await pass($, w, 2, 3);
    // 18:39:35, the mod reloaded in every session: a row in its transcript, no word of its own
    w.wrote.set(speakCodie.sid, at(18, 39, 35));
    await pass($, w, 2);
    expect([early, w.wakes()]).toEqual([
        [],
        [
            expect.stringContaining(
                'said second wind «speak-hunt-2» 3 min ago, it never fired: held by a watch («the pr»)',
            ),
        ],
    ]);
});

const HUNT = steps('FRM-683', 'FRM-683', 'FRM-683', 'FRM-683');
for (const [why, member, over] of [
    ['a member at work', { ...speakCodie, ...WORKING, ago: 12 }, {}],
    ['a member idle under the row', { ...speakCodie, ago: 2 }, {}],
    [
        'a member idle 12 min on a 🔭 line naming its sixth sense',
        { ...speakCodie, ago: 5 },
        {
            store: {
                [`reply:${speakCodie.sid}`]: {
                    at: at(18, 0) - 5 * MIN,
                    wait: 'waiting on 🔎 sixth sense',
                },
            },
        },
    ],
    [
        'an ended card',
        { ...speakCodie, ago: 12 },
        { card: { ...DONE, endedAt: at(17, 50) } },
    ],
] as const)
    test(`23 Nov, ${why}: no wake`, async ($, on) => {
        const w = parkedWorld(on, [member], {
            card: HUNT,
            now: at(18, 0),
            store: busy(member, at(18, 0)),
            ...over,
        });
        expect(await parked($, w, 7)).toEqual([]);
    });

test('a finished card and a second member on a stuck wind: one wake naming both, then none', async ($, on) => {
    const w = parkedWorld(
        on,
        [
            { ...speakCodie, ago: 9 },
            { ...speakSixth, ago: 9 },
        ],
        {
            card: DONE,
            handoffs: ['speak-hunt-2'],
            now: at(18, 40),
            store: {
                [`wind:${speakSixth.sid}`]: {
                    at: at(18, 38),
                    blocked: 'a watch («the pr»)',
                    slug: 'speak-hunt-2',
                    state: 'refused',
                },
            },
        },
    );
    await parked($, w, 1, 1, 1);
    await pass($, w, 20);
    const all = w.wakes();
    expect([all.length, all.join(' ')]).toEqual([
        1,
        expect.stringMatching(
            /finished, nothing queued for 🌗 🔧 speak.*said second wind «speak-hunt-2»/,
        ),
    ]);
});

/* FRM-729:W26: a pace park or stop is a wait the fleet chose; hang-heal says nothing while it stands */

const HOLDS = '/home/.claude/shelf/parked-holds/clio-main.json';
const rungOf = (rung: string, resetsAt = EVEN + 3 * 60 * MIN, sid = SID) => ({
    [`waker-rung:${sid}`]: { resetsAt, rung },
});
const parkedPaceLane = (
    on: Parameters<typeof parkedWorld>[0],
    store: Record<string, unknown>,
    opts: Parameters<typeof parkedWorld>[2] = {},
) =>
    parkedWorld(
        on,
        [
            { ...modsCodie, ago: 0 },
            { ...modsSixth, ago: 0 },
        ],
        {
            card: steps('FRM-596', 'FRM-596', 'FRM-596'),
            store,
            ...opts,
        },
    );

for (const rung of ['park-over', 'park-used', 'stop'])
    test(`main's rung ${rung}: a lane idle past the row says nothing, its holds empty`, async ($, on) => {
        const w = parkedPaceLane(on, rungOf(rung));
        expect(await parked($, w, 15, 20)).toEqual([]);
        expect(JSON.parse(w.files[HOLDS] ?? '{}').holds).toEqual([]);
    });

for (const [why, store] of [
    ['a resume', rungOf('resume')],
    [
        'a park reached while dima was here',
        {
            [`waker-rung:${SID}`]: {
                isMuted: true,
                resetsAt: EVEN + 3 * 60 * MIN,
                rung: 'park-used',
            },
        },
    ],
    ['a park from a past window', rungOf('park-over', EVEN - MIN)],
    [
        'a park of a seat no longer live',
        rungOf('park-over', undefined, 'gone-wing'),
    ],
] as const)
    test(`${why} quiets nothing: the idle lane wakes`, async ($, on) => {
        const w = parkedPaceLane(on, store, {
            threads: [
                {
                    pid: 999,
                    sessionId: 'gone-wing',
                    ...recordOf('🦉🪽 clio: wing 2'),
                },
            ],
        });
        expect((await parked($, w, 15, 20)).length).toBeGreaterThan(0);
    });

// the control first: the wing's own lane wakes with no park, so the quiet below is the park's
for (const isParked of [false, true])
    test(`a wing's lane ${isParked ? 'stays quiet while' : 'wakes with no park, nor'} main's rung is parked`, async ($, on) => {
        const main = {
            name: '🦉 clio',
            pid: 555,
            sessionId: 'main0001',
            status: 'idle',
        };
        const w = parkedWorld(
            on,
            [
                { ...modsCodie, ago: 0 },
                { ...modsSixth, ago: 0 },
            ],
            {
                card: {
                    ...steps('FRM-596', 'FRM-596', 'FRM-596'),
                    runner: '🦉🪽 clio: wing 1',
                },
                name: '🦉🪽 clio: wing 1',
                sessions: [main],
                store: isParked
                    ? rungOf('park-over', undefined, 'main0001')
                    : {},
                threads: [
                    { pid: 555, sessionId: 'main0001', ...recordOf('🦉 clio') },
                ],
            },
        );
        expect((await parked($, w, 15, 20)).length > 0).toBe(!isParked);
    });

// the want line: 40 parked minutes, no idle line; the rung moves to resume, and the idle lane wakes within one poll
test('a 40-minute pace park says nothing, the resume wakes an idle lane at the next poll', async ($, on) => {
    const w = parkedPaceLane(on, rungOf('park-over'));
    const parkedFor40 = await parked($, w, 10, 10, 10, 10);
    w.store.set(`waker-rung:${SID}`, {
        resetsAt: EVEN + 3 * 60 * MIN,
        rung: 'resume',
    });
    await pass($, w, 2);
    expect([parkedFor40, w.wakes().length > 0]).toEqual([[], true]);
});
