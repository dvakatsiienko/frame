import { describe, expect, test } from 'vitest';

import { type Reads, fired } from './reminders-check.ts';

const TODAY = '2026-12-02';

function reads(over: Partial<Reads> = {}): Reads {
    return {
        check: () => false,
        issue: () => 'open',
        tickets: (ids) => new Map(ids.map((id) => [id, 'started'])),
        ...over,
    };
}

const done = (closedIds: string[]): Partial<Reads> => ({
    tickets: (ids) =>
        new Map(
            ids.map((id) => [
                id,
                closedIds.includes(id) ? 'completed' : 'started',
            ]),
        ),
});

describe('reminders-check', () => {
    test('a line whose every ticket closed is red', () => {
        const { reds } = fired(
            '⏰ 🦉 when FRM-501 and FRM-505 land: sync the habits',
            reads(done(['FRM-501', 'FRM-505'])),
            TODAY,
        );
        expect(reds).toEqual([
            expect.stringContaining('FRM-501, FRM-505 closed'),
        ]);
    });

    test('a line with one ticket still open stays quiet', () => {
        const { reds } = fired(
            '⏰ when FRM-501 and FRM-505 land',
            reads(done(['FRM-501'])),
            TODAY,
        );
        expect(reds).toEqual([]);
    });

    test('a closed github issue is red', () => {
        const { reds } = fired(
            '⏰ 🦉👁️ pr auto-fix — [cc#1](https://github.com/anthropics/claude-code/issues/90751)',
            reads({ issue: () => 'closed' }),
            TODAY,
        );
        expect(reds).toEqual([
            expect.stringContaining('anthropics/claude-code#90751 closed'),
        ]);
    });

    test('a ticket beside a date is context, never the trigger', () => {
        const { reds } = fired(
            '⏰ due: 2026-12-07 — the audit, false reds repointed to FRM-712',
            reads(done(['FRM-712'])),
            TODAY,
        );
        expect(reds).toEqual([]);
    });

    test('a wish id is never a trigger', () => {
        const { reds, yellows } = fired(
            '⏰ wishkeeper, later (FRM-491:W1787): offer one round',
            reads(done(['FRM-491'])),
            TODAY,
        );
        expect([reds, yellows.length]).toEqual([[], 1]);
    });

    test('a date that came is red', () => {
        const { reds } = fired('⏰ re-run · due: 2026-12-02', reads(), TODAY);
        expect(reds).toEqual([expect.stringContaining('due 2026-12-02')]);
    });

    test('a check that exits 0 is red', () => {
        const { reds } = fired(
            '⏰ tart · check: `brew install tart`',
            reads({ check: () => true }),
            TODAY,
        );
        expect(reds).toEqual([expect.stringContaining('check exits 0')]);
    });

    test('a line with no trigger is yellow, unless it waits on dima', () => {
        const { yellows } = fired(
            '⏰ b-roll, when dima next makes a video\n⏰ his retro before every halt · trigger: dima',
            reads(),
            TODAY,
        );
        expect(yellows).toEqual([expect.stringContaining('b-roll')]);
    });

    test('a line waiting on dima ignores its closed tickets', () => {
        const { reds } = fired(
            '⏰ the M-chunk trial, FRM-383 the likely first · trigger: dima',
            reads(done(['FRM-383'])),
            TODAY,
        );
        expect(reds).toEqual([]);
    });

    test('a line with no trigger set over 14 days ago is long-shelf', () => {
        const { yellows } = fired(
            '⏰ b-roll, next video · trigger: dima — set 2026-10-02\n⏰ fresh thing · trigger: dima — set 2026-11-25',
            reads(),
            TODAY,
        );
        expect(yellows).toEqual([expect.stringContaining('long-shelf')]);
    });

    test('legend lines are not reminders', () => {
        expect(fired('- ⏰ — ordinary', reads(), TODAY).count).toBe(0);
    });
});
