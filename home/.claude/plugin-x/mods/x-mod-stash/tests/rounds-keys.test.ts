import { expect, test } from 'claude-code/testing';

import { roundChunkOf, roundOf } from '../hooks/parse.ts';
import {
    type LaneRounds,
    roundKeyFor,
    roundOpen,
    roundTaken,
    roundsSince,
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
