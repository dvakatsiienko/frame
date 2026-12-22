import { describe, expect, test } from 'vitest';

import {
    bandPressLines,
    herdrTicks,
    joinRows,
} from '../../../../.claude/plugin-x/mods/x-mod-stash/hooks/orbit.ts';
import { breaks, contract } from '../_shared/contract-schema.ts';
import { clockPressLine, pressLine } from './band-press.js';
import { reactionRow } from './his-reactions.js';
import { appendJoin, joinKindOf } from './joins.js';
import { rowsIn, textOfRows } from './jsonl.js';
import { planPress, pressOf } from './ticks-file.js';

// herdr writes these rows, x-mod-stash reads them, and neither sees the other's code: each row as herdr writes it fits
// herdr-rows.schema.json, and the stash's own reader takes it whole
const { bandPress, join, reaction, tick } = contract(
    'herdr-rows.schema.json',
).$defs;

describe('a band press', () => {
    test.each([
        ['his AFK', pressLine('afk', true, null, 5)],
        ['the idle clock’s AFK', clockPressLine(false, 5)],
        ['🔓', pressLine('override', true, null, 5)],
        ['🐦‍🔥', pressLine('wind', true, 's1', 5)],
        ['🍃', pressLine('auto', false, 's1', 5)],
        ['🔥', pressLine('hot', true, 's1', 5)],
        ['🔥 with its own hours', pressLine('hot', true, 's1', 5, 6)],
        ['🔥 back to its default', pressLine('hot', true, 's1', 5, null)],
    ])('%s', (_what, line) => {
        expect(breaks(bandPress, line)).toEqual([]);
        expect(bandPressLines(textOfRows([line]), 0, 9)).toEqual([line]);
    });
});

describe('a press on an ask', () => {
    const ask = { id: 'o1', pick: 'yes', text: 'push it' };
    test.each([
        ['a tick with a steer', pressOf(ask, 'tick', 5, 'now'), 'accepted'],
        ['a replay', pressOf({ ...ask, pick: null }, 'replay', 5), 'rejected'],
        ['an untick', pressOf(ask, 'untick', 5, ''), undefined],
        ['the whole plan', planPress(['a', 'b'], 'tick', 5), 'accepted'],
    ])('%s', (_what, line, mark) => {
        expect(breaks(tick, line)).toEqual([]);
        const { last, marks } = herdrTicks(textOfRows([line]), 0);
        expect([last, marks[line.id]?.mark, marks[line.id]?.text]).toEqual([
            5,
            mark,
            line.text,
        ]);
    });
});

describe('a join row', () => {
    /** the row herdr leaves in the join file */
    const written = async (
        text: string,
        note: { grade?: string; level?: string },
    ) => {
        let file = '';
        const io = {
            lock: async () => true,
            now: () => 0,
            read: async () => file,
            unlock: async () => {},
            write: async (_path: string, next: string) => {
                file = next;
            },
        };
        await appendJoin(io as never, '/j', 'a1', text, joinKindOf(note));
        return rowsIn(file)[0];
    };

    test.each([
        ['typed words', 'go on', {}, 'typed'],
        ['a slash command', '/compact', {}, 'slash'],
        ['a note', 'dima on "x": why?', {}, 'annotation'],
        ['a grade', 'good', { grade: 'up' }, 'grade'],
        ['a siesta grade', 'fix', { grade: 'down', level: 'siesta' }, 'grade'],
        ['a hot grade', 'fix', { grade: 'down', level: 'hot' }, 'grade-hot'],
    ])('%s', async (_what, text, note, kind) => {
        const row = await written(text, note);
        expect(breaks(join, row)).toEqual([]);
        expect(joinRows(textOfRows([row]))).toMatchObject([
            { id: 'a1', kind, text },
        ]);
    });

    test('a reaction', () => {
        const row = reactionRow(
            {
                at: 5,
                emoji: '🚄',
                firstWords: 'I can',
                isLatest: true,
                messageId: 'm1',
                op: 'add',
            },
            'rx-1',
        );
        expect(breaks(reaction, row)).toEqual([]);
        expect(joinRows(textOfRows([row]))).toMatchObject([
            { id: 'rx-1', kind: 'reaction', reaction: { at: 5, emoji: '🚄' } },
        ]);
    });
});
