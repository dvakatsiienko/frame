import { describe, expect, test } from 'vitest';

import {
    asksOf,
    originOf,
    psStartArgs,
    runningThreads,
    stateOfPid,
} from './session-state.js';

describe('a card finds its state file by pid', () => {
    test('after a /clear the newest file of that pid wins', () => {
        const old = { at: 1, pid: 7, sid: 'a' };
        const now = { at: 2, pid: 7, sid: 'b' };
        const other = { at: 3, pid: 8, sid: 'c' };
        expect(stateOfPid([now, other, old], 7)).toBe(now);
        expect(stateOfPid([old, now], 7)).toBe(now);
    });

    test('a pid with no state file has none', () => {
        expect(stateOfPid([{ at: 1, pid: 8, sid: 'c' }], 7)).toBeNull();
    });
});

// FRM-570: a crashed bg session leaves the deck at the next refresh, not when some session rewrites the store
describe('runningThreads: a row stays only while its own process runs (FRM-601)', () => {
    const at = 'Fri Nov 13 12:56:27 2026';
    const threads = [
        { pid: 101, procStart: at },
        { pid: 202, procStart: at },
        { pid: 303 },
    ];
    const pids = (out: string | null) =>
        runningThreads(threads, out)?.map((t) => t.pid) ?? null;

    test('a live idle thread stays, its start time matching', () => {
        expect(pids(`  101 ${at}\n  303 ${at}\n`)).toEqual([101, 303]);
    });

    test('a thread whose process ended leaves', () => {
        expect(pids(`  303 ${at}\n`)).toEqual([303]);
        expect(pids('')).toEqual([]);
    });

    test('a pid reused by another process leaves', () => {
        expect(pids(`  101 Fri Nov 13 14:59:01 2026\n  202 ${at}\n`)).toEqual([
            202,
        ]);
    });

    test('ps padding a one-digit day still matches', () => {
        const rows = [{ pid: 7, procStart: 'Mon Nov 3 09:00:00 2026' }];
        expect(
            runningThreads(rows, '    7 Mon Nov  3 09:00:00 2026\n')?.length,
        ).toBe(1);
    });

    test("ps reads start times in utc and the c locale, the store's own form", () => {
        expect(psStartArgs([101, 202])).toEqual([
            'LC_ALL=C',
            'TZ=UTC',
            'ps',
            '-o',
            'pid=,lstart=',
            '-p',
            '101,202',
        ]);
    });

    test('no answer from ps lists nothing new: the deck keeps its last rows', () => {
        expect(pids(null)).toBeNull();
    });
});

// FRM-620 slice 3 (W16, W18): look and 🧪 test cards pin first, hazards second, the rest keep the store's order; the draw
// sorts, never the store
describe('pinned asks draw first', () => {
    const ids = (asks: { id: string; text: string }[]) =>
        asksOf({ asks }).map((a) => a.id);

    test('look and test cards first in their order, a ⚠️ ask next, the plain asks after in their own order', () => {
        expect(
            ids([
                { id: 'o1', text: 'push FRM-1' },
                { id: 'o2', text: 'rename the band' },
                { id: 'o3', text: 'look: the new chat' },
                { id: 'o4', text: '⚠️ merge #9' },
                { id: 'o5', text: 'test: the dock with a long name' },
            ]),
        ).toEqual(['o3', 'o5', 'o4', 'o1', 'o2']);
    });

    test('an ask opening «test:» is a test card, one opening «try» or «tests» is not', () => {
        expect(
            ids([
                { id: 'o1', text: 'try a) or b)?' },
                { id: 'o2', text: 'test: the quill keeps its text' },
                { id: 'o3', text: 'Test: a drag' },
                { id: 'o4', text: 'tests ran' },
            ]),
        ).toEqual(['o2', 'o3', 'o1', 'o4']);
    });

    test('two ⚠️ asks keep their order among themselves, two look cards too', () => {
        expect(
            ids([
                { id: 'o1', text: 'look: the tabs' },
                { id: 'o2', text: '⚠️ push main' },
                { id: 'o3', text: 'look: the dock' },
                { id: 'o4', text: '⚠️ merge #9' },
            ]),
        ).toEqual(['o1', 'o3', 'o2', 'o4']);
    });

    test('a bare ⚠, a leading space and a capital Look: pin too', () => {
        expect(
            ids([
                { id: 'o1', text: 'push FRM-1' },
                { id: 'o2', text: 'Look: the dock' },
                { id: 'o3', text: '  ⚠ push main' },
            ]),
        ).toEqual(['o2', 'o3', 'o1']);
    });

    test('a ticked pinned ask keeps its place', () => {
        expect(
            asksOf({
                asks: [
                    { id: 'o1', text: 'push FRM-1' },
                    { id: 'o2', mark: 'accepted', text: '⚠️ merge #9' },
                ],
            }).map((a) => a.id),
        ).toEqual(['o2', 'o1']);
    });

    test('an ask keeps its round only from round two on', () => {
        expect(
            asksOf({
                asks: [
                    { id: 'o1', round: 1, text: 'push FRM-1' },
                    {
                        asked: 'quieter',
                        before: { pick: 'yes', text: 'the start screen' },
                        id: 'o2',
                        round: 2,
                        text: 'the start screen, quieter',
                    },
                ],
            }).map((a) => [a.round, a.before?.text ?? null, a.asked]),
        ).toEqual([
            [null, null, null],
            [2, 'the start screen', 'quieter'],
        ]);
    });

    test('a word that only starts like look pins nothing', () => {
        expect(
            ids([
                { id: 'o1', text: 'push FRM-1' },
                { id: 'o2', text: 'lookup the cap' },
            ]),
        ).toEqual(['o1', 'o2']);
    });

    test('the state the stash wrote keeps its order', () => {
        const asks = [
            { id: 'o1', text: 'push FRM-1' },
            { id: 'o2', text: '⚠️ merge #9' },
        ];
        asksOf({ asks });
        expect(asks.map((a) => a.id)).toEqual(['o1', 'o2']);
    });
});

// FRM-620 step 164 (FRM-670:W5–W8): under an ask, who asks and why
describe('an ask’s origin line', () => {
    // dima, 26 Nov 18:22: only a relayed ask says who started it, its area and ticket; never the why
    test('a relayed ask names its starter, area and ticket; a session’s own ask none, its why never', () => {
        const origin = (from: unknown) =>
            asksOf({ asks: [{ from, id: 'o1', text: 'x', why: 'a why' }] })[0]
                ?.origin;
        expect([
            origin({ line: '🐦‍⬛ crow', who: 'crow' }),
            origin({
                lane: 'herdr',
                line: '🔧 herdr | FRM-569',
                ticket: 'FRM-569',
                who: 'codie',
            }),
            origin(null),
            origin({ line: '  ' }),
        ]).toEqual(['🐦‍⬛ crow', '🔧 herdr | FRM-569', null, null]);
    });

    test('an ask updated in place takes its new starter', () => {
        expect(
            ['🐬 wishkeeper', '🐦‍⬛ crow'].map((line) => originOf({ line })),
        ).toEqual(['🐬 wishkeeper', '🐦‍⬛ crow']);
    });
});
