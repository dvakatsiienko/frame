import { expect, test } from 'claude-code/testing';

import {
    TICKET_SCOPE,
    capLine,
    roundChunkOf,
    roundLine,
    roundOf,
    severeOf,
} from '../hooks/parse.ts';
import {
    type LaneRounds,
    planSliceKey,
    roundAlarm,
    roundKeyFor,
    roundOpen,
    roundTaken,
    roundsSince,
    ticketOpen,
} from '../hooks/rounds.ts';

// clio's read (FRM-727, 3 Dec 18:06): the herdr codie's «round 3 on 9e7dcf9a (on origin): …» named no ticket after its
// «round 2 on 1f5a6e15 (FRM-582, on origin)», and counted as «round 6 … 5 unknown» on the record's FRM-654
test('a round past 1 naming no ticket counts on the lane key counted last since the dispatch', () => {
    const rounds = {
        'herdr-lane-3 | FRM-582': { at: 1796313000000, count: 2, shas: ['a'] },
        'herdr-lane-3 | FRM-620 slice 7': { at: 1796312e6, count: 3, shas: [] },
        'herdr-lane-3 | FRM-654': { at: 1796310000000, count: 5, shas: ['b'] },
        'mods-lane-9 | FRM-703': { at: 1796314000000, count: 1, shas: ['c'] },
    };
    const at = (
        line: string,
        dispatchedAt = 1796299016622,
        kept: Record<string, LaneRounds> = rounds,
    ) => {
        const round = roundOf(line);
        return roundKeyFor(
            kept,
            'herdr-lane-3',
            { ...round, chunk: roundChunkOf(line), n: round?.n ?? 0 },
            { dispatchedAt, ticket: 'FRM-654' },
        );
    };
    expect([
        at('round 3 on 9e7dcf9a (on origin): herdr/ftr/chat.md only'),
        at('final on 9e7dcf9a'),
        at('round 2 on d0bcf908 (FRM-722)'),
        at('round 1 on d0bcf908'),
        at('round 3 on 9e7dcf9a', 1796313500000),
        at('round 2 on 9e7dcf9a', 0, {}),
        roundKeyFor(
            rounds,
            'herdr-lane-3',
            { chunk: {}, n: 3 },
            { ticket: 'FRM-654' },
        ),
    ]).toEqual([
        'herdr-lane-3 | FRM-582',
        'herdr-lane-3 | FRM-582',
        'herdr-lane-3 | FRM-722',
        'herdr-lane-3 | FRM-654',
        'herdr-lane-3 | FRM-654',
        'herdr-lane-3 | FRM-654',
        'herdr-lane-3 | FRM-654',
    ]);
});

// sixth sense round 1 on 15e92d66: this lane's «final on 15e92d66 (FRM-727, FRM-717)» joined FRM-727's 1 Dec key and
// read «round 3 … 2 unknown»; a key last counted before the dispatch opens fresh, one counted since keeps its count
test('a ticket back for a new chunk counts its rounds fresh from the dispatch', () => {
    const dispatchedAt = 1796299012948;
    const before: LaneRounds = {
        at: 1796140000000,
        count: 2,
        severe: 1,
        shas: ['4b8708e1'],
        unknown: 1,
    };
    const final = roundOf('final on 15e92d66 (FRM-727, FRM-717)');
    const taken = (kept: LaneRounds, sha = '15e92d66') =>
        roundTaken(
            roundsSince(kept, dispatchedAt),
            { isFinal: final?.isFinal, n: final?.n ?? 0, sha },
            undefined,
            dispatchedAt + 1,
        );
    const after = taken(before);
    expect([
        after && roundOpen(after),
        taken({ ...before, at: dispatchedAt + 1 })?.count,
        taken(before, '4b8708e1'),
        roundsSince(before),
    ]).toEqual([{ open: 1, severe: 0, unknown: 1 }, 3, undefined, before]);
});

// FRM-748, the comms run's #134–#154: the FRM-591 codie's real round lines of 11 Dec, its slices A–C and E summed on one
// key to a false «round 8» that pushed five times; each slice now keys apart, and the ticket's total is read beside them.
// slice E opened at round 2, so its skipped round 1 counts as one with a P1, as any gap does
test("FRM-591's round lines key slice E apart, the ticket's total read across both keys", () => {
    const lines = [
        'round 2 on e73f4c93 (FRM-591) · P0/P1: 0, all round-1 fixes pushed',
        'round 3 on aa551124 (FRM-591) · P0/P1: 0, studio untouched',
        'round 4 on 07d15ee2 (FRM-591 A+B and C round 2) · P0/P1: 0',
        'round 2 on 4846abfe (FRM-591, A–C, main). Fixed from your regrade:',
        'round 3 on b693993e (FRM-591, A–C, main), your round 2:',
        'round 3 fix on 8259b458 (FRM-591): «changes» now wears the glyph',
        'round 6 on 74368e67 (FRM-591, main). From your round 5:',
        'round 2 on 894f210c (FRM-591, slice E), on origin.',
        'round 3 on 72d8cf22 (FRM-591, slice E), on origin: note cards',
        "round 4 on 72b0dc38 (FRM-591, slice E), on origin: dima's 16:26 reversal.",
    ];
    let rounds: Record<string, LaneRounds> = {};
    lines.forEach((line, at) => {
        const round = roundOf(line);
        if (!round) throw new Error(`no round in «${line}»`);
        const key =
            roundKeyFor(
                rounds,
                'frame-commits',
                { ...round, chunk: roundChunkOf(line) },
                { ticket: 'FRM-591' },
            ) ?? '';
        const after = roundTaken(
            rounds[key] ?? { count: 0, shas: [] },
            round,
            severeOf(line),
            at + 1,
        );
        if (after) rounds = { ...rounds, [key]: after };
    });
    const e = rounds['frame-commits | FRM-591 slice e'];
    expect([
        Object.keys(rounds),
        e && roundOpen(e),
        ticketOpen(rounds, 'frame-commits | FRM-591 slice e'),
    ]).toEqual([
        ['frame-commits | FRM-591', 'frame-commits | FRM-591 slice e'],
        { open: 4, severe: 1, unknown: 3 },
        {
            open: 9,
            severe: 2,
            ticket: 'frame-commits | FRM-591',
            unknown: 7,
        },
    ]);
});

// sixth sense's spec read: each slice comes with its own dispatch, so the total counts every key of the ticket
test('a ticket held in one key has no total apart from it, and every slice counts, whenever dispatched', () => {
    const one = { 'l | FRM-1': { at: 5, count: 4, shas: [] } };
    const two = {
        ...one,
        'l | FRM-1 slice 2': { at: 1, count: 3, shas: [] },
        'l | FRM-10 slice 1': { at: 5, count: 9, shas: [] },
    };
    expect([
        ticketOpen(one, 'l | FRM-1'),
        ticketOpen(two, 'l | FRM-1')?.open,
        ticketOpen(two, 'l | FRM-1 slice 2')?.open,
    ]).toEqual([undefined, 7, 7]);
});

// FRM-748:W1, the alarm's second half: three slices each at the cap stay under it, one round more on any reaches dima
test("a ticket's slices under their own caps reach the ticket cap together, and a chunk past its own cap still speaks first", () => {
    const at = (open: number, total: number) =>
        roundAlarm({
            lane: 'l | FRM-1 slice 3',
            open,
            severe: 0,
            total: { open: total, severe: 1, ticket: 'l | FRM-1', unknown: 0 },
            unknown: 0,
        });
    const { counted, key, scope } = at(2, 10);
    expect([
        at(3, 8).key,
        key,
        at(4, 12).key,
        roundLine(counted.open, 0, undefined, false, scope),
        roundLine(9, 0, undefined, false, TICKET_SCOPE),
        capLine(`${key}, all its slices`, 10, 'codie', 0, false, scope?.cap),
    ]).toEqual([
        'l | FRM-1 slice 3',
        'l | FRM-1',
        'l | FRM-1 slice 3',
        "round 10 with a P0 or P1 across this ticket's slices, past the cap of 9: the coordinator has the count and says go on or stop; nothing is refused, keep working",
        "round 9 with a P0 or P1 across this ticket's slices: a next one is past the cap of 9",
        '[escalate] round 10 of l | FRM-1, all its slices, past the cap of 9, from codie: ask dima «go on, or stop the lane»',
    ]);
});

// the review's rows: an article or a run of slices is no one-letter slice
for (const [line, slice] of [
    ['round 3 on abc1234 (FRM-1): slice a bit tighter', undefined],
    ['round 2 on abc1234 (FRM-591, slice A–C)', undefined],
    ['round 2 on abc1234 (FRM-591, slice A+B)', undefined],
    ['round 2 on abc1234 (FRM-591, Slice E)', 'e'],
] as const)
    test(`«${line}» keys slice ${slice ?? 'none'}`, () => {
        expect(roundChunkOf(line).slice).toBe(slice);
    });

// FRM-727 A, the plan's side: the first open, greenlit step of the key's ticket, by its place; none keeps the key
test("a round naming no slice keys on its ticket's open plan step, each lane apart", () => {
    const steps = [
        { done: true, text: 'a', ticket: 'FRM-1' },
        { done: false, text: 'old', ticket: 'FRM-2' },
        { done: false, held: true, text: 'not greenlit', ticket: 'FRM-1' },
        { done: false, text: 'b', ticket: 'FRM-1' },
    ];
    expect([
        planSliceKey('l | FRM-1', steps),
        planSliceKey('m | FRM-1 slice 2', steps),
        planSliceKey('l | FRM-3', steps),
        planSliceKey(
            'l | FRM-1',
            steps.map((s) => ({ ...s, done: true })),
        ),
    ]).toEqual([
        'l | FRM-1 slice 4',
        'm | FRM-1 slice 4',
        undefined,
        undefined,
    ]);
});
