import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { cardLines } from './siesta-gate.ts';
import { fixtureHome } from './siesta-gate-world.ts';

describe('the card’s chore lines', () => {
    test('pocket writes by hand count clio’s own pocket writes today, never a read or a chore sent to starry', () => {
        const home = fixtureHome();
        const t = join(home, 'clio.jsonl');
        const use = (
            input: object,
            name: string,
            timestamp = new Date().toISOString(),
        ) =>
            JSON.stringify({
                message: { content: [{ input, name, type: 'tool_use' }] },
                timestamp,
                type: 'assistant',
            });
        writeFileSync(
            t,
            [
                use(
                    { command: 'node script/pocket-add.ts "a" --size s' },
                    'Bash',
                ),
                use(
                    {
                        file_path:
                            '/Users/dima/frame/_clio/pocket/tasks/pk-1.md',
                    },
                    'Edit',
                ),
                use(
                    { command: "backlog task edit 307 --append-notes 'x'" },
                    'Bash',
                ),
                use(
                    { command: 'backlog task list --plain --sort ordinal' },
                    'Bash',
                ),
                use(
                    {
                        file_path:
                            '/Users/dima/frame/_clio/pocket/tasks/pk-1.md',
                    },
                    'Read',
                ),
                use(
                    { message: 'pocket-write PK-9 fields …', to: '⭐ starry' },
                    'SendMessage',
                ),
                use(
                    { command: 'node script/pocket-add.ts "b"' },
                    'Bash',
                    '2026-01-01T10:00:00Z',
                ),
            ].join('\n'),
        );
        expect(cardLines(t)).toContain('pocket writes by hand: 3');
    });

    test('a re-appended row or a read of the pocket script counts nothing more', () => {
        const home = fixtureHome();
        const t = join(home, 'clio.jsonl');
        const now = new Date().toISOString();
        const row = (id: string, command: string) =>
            JSON.stringify({
                message: {
                    content: [
                        {
                            id,
                            input: { command },
                            name: 'Bash',
                            type: 'tool_use',
                        },
                    ],
                },
                timestamp: now,
                type: 'assistant',
                uuid: `u-${id}`,
            });
        writeFileSync(
            t,
            [
                row('t1', 'node script/pocket-add.ts "a"'),
                row('t1', 'node script/pocket-add.ts "a"'),
                row('t2', 'sed -n 40,110p script/pocket-add.ts | grep ordinal'),
                row('t3', 'rg -n backlog task edit _clio/memory'),
                row('t4', 'for p in 288 291; do backlog task archive $p; done'),
            ].join('\n'),
        );
        expect(cardLines(t)).toContain('pocket writes by hand: 2');
    });
});
