import { spawnSync } from 'node:child_process';
import {
    copyFileSync,
    mkdirSync,
    mkdtempSync,
    rmSync,
    utimesSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import {
    citedIds,
    draftSections,
    followMoved,
    itemsForTicket,
    missingText,
    movedStub,
    movedWhole,
    normalize,
    prefixWish,
    repeatedIds,
    sectionsFor,
    uncovered,
    uncoveredSince,
    unwrapIds,
    weekDrafts,
    wishBlock,
    wishLines,
} from './wish-cover.ts';

const item = [
    '## Description',
    '- W1 hunt what feels off',
    '- W2 ❓ can it tour the x cli source?',
    '- W3 plain words, no tech overload',
    '- W4 you gain too',
].join('\n');

describe('sectionsFor', () => {
    const spec = [
        'wish: FRM-450',
        'chunk one',
        '',
        'wish: FRM-452',
        'chunk two',
    ].join('\n');

    test('an id gets only the sections under its own wish line', () => {
        expect(sectionsFor(spec, 'FRM-452')).toBe('wish: FRM-452\nchunk two');
        expect(sectionsFor(spec, 'frm-450')).not.toContain('chunk two');
    });

    test('a wish line written as a ticket link opens its own section', () => {
        const linked = [
            'wish: FRM-450',
            'chunk one',
            'wish: [FRM-452](https://linear.app/x-com/issue/FRM-452)',
            'chunk two',
        ].join('\n');
        expect(sectionsFor(linked, 'FRM-452')).toBe(
            'wish: [FRM-452](https://linear.app/x-com/issue/FRM-452)\nchunk two',
        );
        expect(sectionsFor(linked, 'FRM-450')).toBe(
            'wish: FRM-450\nchunk one\n',
        );
    });

    test('a BYT id splits like an FRM one, and a draft without wish lines stays whole', () => {
        expect(sectionsFor('wish: BYT-9\nx\nwish: FRM-1\ny', 'BYT-9')).toBe(
            'wish: BYT-9\nx\n',
        );
        expect(sectionsFor('no wish line', 'FRM-1')).toBe('no wish line');
    });
});

describe('repeatedIds', () => {
    test('names a W number a joined wish reused', () => {
        expect(repeatedIds(`${item}\n- W3 a joined ask of his`)).toEqual([
            'W3',
        ]);
    });

    test('a block numbered once passes', () => {
        expect(repeatedIds(item)).toEqual([]);
    });

    test('one prompt recorded twice under its own stamp is one wish', () => {
        const stamp = 'PK-3:W1 (2026-11-07 16:14, dima)';
        expect(repeatedIds(`${stamp}: their ask\n${stamp}: thier ask`)).toEqual(
            [],
        );
    });
});

describe('wish-cover', () => {
    test('passes a cited line copied verbatim', () => {
        expect(missingText(item, ['Q1 W1 hunt what feels off — why?'])).toEqual(
            [],
        );
    });

    test('reds a cited line that is paraphrased', () => {
        expect(
            missingText(item, ['W1 look for things that seem wrong']).map(
                ([id]) => id,
            ),
        ).toEqual(['W1']);
    });

    test('normalizes quotes, whitespace and case', () => {
        const quoted = '- W1 she said «Go   Now» and “stop”';
        expect(
            missingText(quoted, ['W1 SHE said "go\nnow" and "stop"']),
        ).toEqual([]);
    });

    test('a bulleted line cites its id', () => {
        expect([...citedIds('- W3 plain words, no tech overload')]).toEqual([
            'W3',
        ]);
    });

    test('a source tag is not part of the wish text', () => {
        const tagged = '- W5 (Q1) keep my voice';
        expect(missingText(tagged, ['- W5 keep my voice'])).toEqual([]);
    });

    test("another item's id is not cited as this item's", () => {
        expect([...citedIds('from PK-159:W3, and W4 here')]).toEqual(['W4']);
    });

    test('a range cites nothing', () => {
        expect([...citedIds('settles W1–W3, W2-W4')]).toEqual([]);
    });

    test('a bullet under a line ending in a digit is still cited', () => {
        expect([...citedIds('wish: FRM-450\n- W3 his words')]).toEqual(['W3']);
    });

    test('single ids across a draft are all cited', () => {
        expect([...citedIds('(W1, W2) and W4')]).toEqual(['W1', 'W2', 'W4']);
    });

    test('--all reds a line no draft cites', () => {
        expect(uncovered(item, ['W1 W2', 'W4']).map(([id]) => id)).toEqual([
            'W3',
        ]);
    });

    test.each([
        ['a → home note', 'W3 plain words → FRM-1', []],
        ['a → home note with its line', 'W3 plain words → FRM-1:W9', []],
        [
            'a → moved to home note',
            'W3 plain words → moved to FRM-1:W9 (30 Nov)',
            [],
        ],
        ['a → with no home', 'W3 plain words →', ['W3']],
        ['a home with no →', 'W3 plain words, see FRM-1', ['W3']],
        ['a → to a word, not a home', 'W3 plain words → later', ['W3']],
        ['a → inside his «quote»', 'W3 his «words → FRM-1 here»', ['W3']],
        ['a → inside his "quote"', 'W3 his "words → FRM-1 here"', ['W3']],
        ['a → after his «quote»', 'W3 his «words» → FRM-1', []],
        ['a (→ home) at the line end', 'W3 his words (→ FRM-1)', []],
    ])('--all passes a line settled elsewhere: %s', (_name, line, red) => {
        expect(
            uncovered(`- W1 a\n- W2 b\n- ${line}`, ['W1 W2']).map(([id]) => id),
        ).toEqual(red);
    });

    describe('--since', () => {
        const block = [
            '- W1 (2026-11-20 inbox, dima) cited words',
            '- W2 (2026-11-25 12:32, dima): recent words',
            '- W3 (2026-11-10 inbox, dima) old words',
            '- W4 (2026-11-25 inbox, dima) settled words → FRM-1',
            '- W5 no stamp words',
            '- W6 (2026-11-18, dima) edge words',
        ].join('\n');
        const left = (draft: string, since = '2026-11-18') =>
            uncoveredSince(since, block, [draft]);

        test('an uncited line stamped on or after the date is named', () => {
            expect(left('W1')).toEqual(['W2', 'W6']);
        });

        test('an uncited line stamped before the date is not', () => {
            expect(left('W1')).not.toContain('W3');
            expect(left('W1', '2026-11-26')).toEqual([]);
        });

        test('a line settled elsewhere is not', () => {
            expect(left('W1')).not.toContain('W4');
        });

        test('a cited line is not', () => {
            expect(left('W1 W2 W6')).toEqual([]);
        });

        test('a line with no stamp is not a recent wish', () => {
            expect(left('W1')).not.toContain('W5');
        });
    });

    test('an FRM id finds the pocket items whose ticket line names it', () => {
        const items: [string, string][] = [
            ['pk-7 - a.md', 'ticket: FRM-40 (lane 1)'],
            ['pk-8 - b.md', 'ticket: FRM-403'],
            ['pk-9 - c.md', 'see FRM-40 in passing'],
        ];
        expect(itemsForTicket(items, 'FRM-40')).toEqual(['PK-7']);
    });

    test('reds a cited id the item does not hold', () => {
        expect(missingText(item, ['W9 made up']).map(([id]) => id)).toEqual([
            'W9',
        ]);
    });

    test('an id inside a copied W-line is its words, not a cite', () => {
        const moved = '- W1 can rows fold? (moved here as its W17)';
        expect(
            missingText(moved, ['W1 can rows fold? (moved here as its W17)']),
        ).toEqual([]);
    });

    test('a «moved to linear:» line links a pocket item to its ticket', () => {
        const items: [string, string][] = [
            ['pk-7 - a.md', 'moved to linear: FRM-366, a live input'],
            ['pk-8 - b.md', 'ticket: FRM-367'],
        ];
        expect(itemsForTicket(items, 'FRM-366')).toEqual(['PK-7']);
    });

    test('a bulleted ticket line links a pocket item to its ticket', () => {
        const items: [string, string][] = [
            ['pk-7 - a.md', 'body\n  - ticket: FRM-366'],
        ];
        expect(itemsForTicket(items, 'FRM-366')).toEqual(['PK-7']);
    });

    test.each([
        ['a bare url', 'https://a.dev/x'],
        ['an angle-bracket link', '[https://a.dev/x](<https://a.dev/x>)'],
        ['a plain markdown link', '[https://a.dev/x](https://a.dev/x)'],
        ['an autolink', '<https://a.dev/x>'],
    ])('a url W-line matches %s in a linear body, both ways', (_, form) => {
        expect(
            missingText('- W1 see https://a.dev/x now', [`W1 see ${form} now`]),
        ).toEqual([]);
        expect(
            missingText(`- W1 see ${form} now`, ['W1 see https://a.dev/x now']),
        ).toEqual([]);
    });

    test('a ticket body gives its W-lines from the wish block only', () => {
        const body = [
            '## goal',
            '* W1 not in the block',
            '## wish',
            '',
            'PK-103 settles:',
            '* W13 the board first',
            '* W14 topic to review',
            '## notes',
            '* W15 after the block',
        ].join('\n');
        expect([...wishLines(wishBlock(body))]).toEqual([
            ['W13', 'the board first'],
            ['W14', 'topic to review'],
        ]);
    });

    test('a body with no wish block holds no W-lines', () => {
        expect(wishLines(wishBlock('## goal\n* W1 x')).size).toBe(0);
    });

    test('a stamp and its colon are not part of the wish text', () => {
        const stamped = '- W1 (2026-10-25 13:47, dima): ❓ why is it so';
        expect(wishLines(stamped).get('W1')).toBe('❓ why is it so');
        expect(missingText(stamped, ['W1 — ❓ why is it so'])).toEqual([]);
    });

    describe('the cli, on a copy with a stubbed x', () => {
        const here = import.meta.dirname;
        const ticketItem = (n: number, ticket: string, wish: string) =>
            `---\nid: PK-${n}\n---\nticket: ${ticket}\n- ${wish}\n`;
        const run = (
            ticketBody: string,
            draft: string,
            owners = 2,
            flags: string[] = [],
        ) => {
            const root = mkdtempSync(join(tmpdir(), 'wish-cover-'));
            try {
                mkdirSync(join(root, 'script'));
                for (const file of [
                    'wish-cover.ts',
                    'flyway-done.ts',
                    'flyway-notes.ts',
                    'pocket-check.ts',
                    'prompt-groom.ts',
                    'chat-lines.ts',
                    'session-registry.ts',
                ])
                    copyFileSync(join(here, file), join(root, 'script', file));
                const tasks = join(root, 'pocket', 'tasks');
                mkdirSync(tasks, { recursive: true });
                mkdirSync(join(root, 'pocket', 'archive', 'tasks'), {
                    recursive: true,
                });
                writeFileSync(
                    join(tasks, 'pk-1 - a.md'),
                    ticketItem(1, 'FRM-9', 'W1 pocket words'),
                );
                if (owners > 1)
                    writeFileSync(
                        join(tasks, 'pk-2 - b.md'),
                        ticketItem(2, 'FRM-9', 'W1 other pocket words'),
                    );
                mkdirSync(join(root, 'bin'));
                writeFileSync(
                    join(root, 'bin', 'x'),
                    `#!/bin/sh\ncat <<'EOF'\n${JSON.stringify({ data: { tickets: [{ description: ticketBody }] } })}\nEOF\n`,
                    { mode: 0o755 },
                );
                writeFileSync(join(root, 'draft.md'), draft);
                return spawnSync(
                    process.execPath,
                    [
                        join(root, 'script', 'wish-cover.ts'),
                        'FRM-9',
                        ...flags,
                        join(root, 'draft.md'),
                    ],
                    {
                        encoding: 'utf8',
                        env: {
                            ...process.env,
                            PATH: `${join(root, 'bin')}:${process.env.PATH}`,
                        },
                        timeout: 10_000,
                    },
                );
            } finally {
                rmSync(root, { force: true, recursive: true });
            }
        };

        test('several pocket items carrying the ticket do not block', () => {
            const result = run(
                '## wish\n\n* W1 ticket words\n',
                'W1 ticket words',
            );
            expect(result.status).toBe(0);
        });

        test('the ticket block wins over the one pocket item that carries it', () => {
            const result = run(
                '## wish\n\n* W1 ticket words\n',
                'W1 ticket words',
                1,
            );
            expect(result.status).toBe(0);
        });

        test('--since prints one line naming the recent uncited ids and exits 0', () => {
            const body =
                '## wish\n\n* W1 (2026-11-01 inbox, dima) cited\n* W2 (2026-11-24 inbox, dima) left\n* W3 (2026-11-25 inbox, dima) left too\n* W4 (2026-10-01 inbox, dima) old\n';
            const result = run(body, 'W1 cited', 2, ['--since', '2026-11-18']);
            expect(result.status).toBe(0);
            expect(result.stdout).toBe('• not in the draft: W2, W3\n');
        });

        test('--since prints nothing and exits 0 when none is left out, or the ticket has no W-lines', () => {
            const body = '## wish\n\n* W1 (2026-11-25 inbox, dima) cited\n';
            const since = ['--since', '2026-11-18'];
            expect(run(body, 'W1 cited', 2, since)).toMatchObject({
                status: 0,
                stdout: '',
            });
            expect(run('## wish\n\nnone\n', 'plain', 0, since)).toMatchObject({
                status: 0,
                stdout: '',
            });
        });

        test('a block with no W-lines exits 2 even when the draft cites none', () => {
            const result = run('## wish\n\nno W-lines here\n', 'plain draft');
            expect(result.status).toBe(2);
            expect(result.stderr).toContain(
                'wish block into FRM-9:W1… lines first',
            );
        });
    });

    test('reds a cited W-line with empty text', () => {
        expect(
            missingText('- W7\n- W8 real words', ['W7 W8 real words']),
        ).toEqual([['W7', '']]);
    });
});

describe('normalize, against linear’s rewrites of a body', () => {
    test('an autolinked domain reads as the word that was written', () => {
        expect(normalize('the [draw.io](<http://draw.io>) mini flow')).toBe(
            normalize('the draw.io mini flow'),
        );
    });
    test('a bare issue url linear linked as its id reads as written', () => {
        expect(
            normalize(
                'tilde FRM-368 ([FRM-368](https://linear.app/x-com/issue/FRM-368)). not today.',
            ),
        ).toBe(
            normalize(
                'tilde FRM-368 (https://linear.app/x-com/issue/FRM-368). not today.',
            ),
        );
    });
    test('an escaped bracket or tilde reads as written', () => {
        expect(normalize('W201 (13:34) \\[pasted\\] the \\~35 % loss')).toBe(
            normalize('W201 (13:34) [pasted] the ~35 % loss'),
        );
    });
});

describe('wish ids in both shapes', () => {
    test.each([
        [
            'an old line',
            '- W1 hunt what feels off',
            [['W1', 'hunt what feels off']],
        ],
        [
            'a full-id line',
            'PK-3:W1 (2026-11-06 10:00, dima): new words',
            [['W1', 'new words']],
        ],
        [
            'a bulleted full-id line',
            '* FRM-9:W2 (2026-11-06 10:00, dima): more words',
            [['W2', 'more words']],
        ],
    ])('wishLines reads %s', (_name, block, want) => {
        expect([...wishLines(block)]).toEqual(want);
    });

    test('repeatedIds names a number used once bare and once full', () => {
        expect(
            repeatedIds('* W1 old\n* PK-3:W1 (2026-11-06 10:00, dima): new'),
        ).toEqual(['W1']);
    });

    test.each([
        ['bare ids', 'W1 and W2', [], ['W1', 'W2']],
        ['an own-home prefix', 'PK-3:W1 ok', ['PK-3'], ['W1']],
        ['a home matched case-insensitively', 'PK-3:W1', ['pk-3'], ['W1']],
        ['another home is ignored', 'PK-4:W2 PK-3:W1', ['PK-3'], ['W1']],
        ['a prefixed cite with no homes', 'PK-3:W1', [], []],
        [
            'both range shapes cite nothing',
            'W1–W3 PK-3:W5–PK-3:W7',
            ['PK-3'],
            [],
        ],
        ['a range end beside a single id', 'W1–W3 W5', [], ['W5']],
        ['a colon-glued word', 'foo:W3', ['PK-3'], []],
    ])('citedIds reads %s', (_name, draft, homes, want) => {
        expect([...citedIds(draft, homes)]).toEqual(want);
    });

    test('unwrapIds unwraps a linked id before :W4 and leaves a linked id elsewhere', () => {
        expect(
            unwrapIds('[FRM-9](https://linear.app/x/issue/FRM-9):W4 words'),
        ).toBe('FRM-9:W4 words');
        const elsewhere =
            'see [FRM-9](https://linear.app/x/issue/FRM-9) for W4';
        expect(unwrapIds(elsewhere)).toBe(elsewhere);
    });

    test('wishBlock hands back a linked id plain', () => {
        expect(
            wishBlock('## wish\n\n* [FRM-9](https://x.io/FRM-9):W4 a\n\n## b'),
        ).toContain('* FRM-9:W4 a');
    });

    test('prefixWish gives a bare head its home and leaves a full head alone', () => {
        expect(prefixWish('* W1 (x): y', 'PK-3')).toBe('* PK-3:W1 (x): y');
        expect(prefixWish('PK-4:W1 (x): y', 'PK-3')).toBe('PK-4:W1 (x): y');
    });

    test('a head from another home is a quote, never this item line', () => {
        const item = 'PK-329:W9 (x): theirs\nPK-323:W9 (x): mine\n';
        expect(wishLines(item, ['PK-323']).get('W9')).toBe('mine');
        expect(repeatedIds(item, ['PK-323'])).toEqual([]);
    });

    test('an owner item cite never collides with the ticket line of that number', () => {
        const block =
            '* FRM-9:W1 (x): ticket words\n* FRM-9:W7 (x): moved words\n';
        expect(
            missingText(
                block,
                ['FRM-9:W1 ticket words\nPK-3:W1 a paraphrase'],
                ['FRM-9'],
            ),
        ).toEqual([]);
        expect(citedIds('PK-3:W1 a paraphrase', ['FRM-9']).size).toBe(0);
    });

    test('a linked or lowercase own cite counts', () => {
        expect([
            ...citedIds('[FRM-9](https://x.y/z):W4 words', ['FRM-9']),
        ]).toEqual(['W4']);
        expect([...citedIds('frm-9:W4 words', ['FRM-9'])]).toEqual(['W4']);
    });

    test('a full-id line is covered by a draft citing it under its home', () => {
        const block = '* PK-3:W1 (2026-11-06 10:00, dima): the words';
        expect(missingText(block, ['PK-3:W1 the words'], ['PK-3'])).toEqual([]);
        expect(uncovered(block, ['PK-4:W1 the words'], ['PK-3'])).toEqual([
            ['W1', 'the words'],
        ]);
    });
});

describe('the weekly audit', () => {
    test('a week finds fresh grills, briefs and specs, never an older one or a plain note', () => {
        const root = mkdtempSync(join(tmpdir(), 'audit-week-'));
        const dir = join(root, '.scratch/lane');
        mkdirSync(dir, { recursive: true });
        for (const name of [
            'grill-1-proposal.md',
            'brief.md',
            'spec.md',
            'notes.md',
            'old-brief.md',
        ])
            writeFileSync(join(dir, name), 'wish: PK-1\n');
        const old = new Date(Date.now() - 9 * 24 * 60 * 60 * 1000);
        utimesSync(join(dir, 'old-brief.md'), old, old);
        expect(weekDrafts([root]).map((f) => f.slice(dir.length + 1))).toEqual([
            'brief.md',
            'grill-1-proposal.md',
            'spec.md',
        ]);
    });

    test('a later chunk section past line 12 is its own home', () => {
        const filler = Array.from({ length: 15 }, (_, i) => `line ${i}`).join(
            '\n',
        );
        const spec = `# lane\n\nwish: FRM-1\nfirst\n${filler}\n## FRM-2\nwish: FRM-2\nsecond\n`;
        const sections = draftSections(spec);
        expect(sections).toBeInstanceOf(Map);
        if (!(sections instanceof Map)) return;
        expect([...sections.keys()]).toEqual(['FRM-1', 'FRM-2']);
        expect(sections.get('FRM-1')).toContain('# lane');
        expect(sections.get('FRM-2')).toContain('second');
        expect(sections.get('FRM-2')).not.toContain('first');
    });

    test('an id beside another on one wish line is checked against the whole draft', () => {
        const draft = 'wish: PK-1, FRM-2\nbody\n';
        const sections = draftSections(draft);
        expect(sections instanceof Map && sections.get('FRM-2')).toBe(draft);
    });

    test.each([
        ['wish: none — a mechanical chore\n', 'none'],
        ['# a title with no wish line\n', undefined],
        ['wish: none\nlater\nwish: FRM-3\n', 'map'],
    ])('a draft «%s» reads as %s', (draft, want) => {
        const got = draftSections(draft);
        expect(got instanceof Map ? 'map' : got).toBe(want);
    });
});

describe('a wish that moved', () => {
    test.each([
        ['moved → FRM-585:W19', { home: 'FRM-585', id: 'W19' }],
        ['moved to pk-3:W2 (his tick)', { home: 'PK-3', id: 'W2' }],
        ['moved -> BYT-7:W1', { home: 'BYT-7', id: 'W1' }],
        ['moved on from here', null],
        ['real words that mention moved → FRM-1:W2', null],
    ])('the stub «%s» reads as %j', (text, want) => {
        expect(movedStub(text)).toEqual(want);
    });

    test('a ranged close line names the new home, a plain one none', () => {
        const ranged =
            'ticket: FRM-616\nclose: 22:08 PK-363:W1–W1166 moved to FRM-616 (his tick)\n';
        expect(movedWhole(ranged, 'PK-363')).toBe('FRM-616');
        expect(movedWhole(ranged, 'PK-364')).toBeUndefined();
        expect(
            movedWhole('close: 22:18 PK-363 lines live in FRM-616\n', 'PK-363'),
        ).toBeUndefined();
    });

    const there = new Map([['FRM-585:W19', 'the new words']]);
    const lookup = (home: string, id: string) => there.get(`${home}:${id}`);

    test('a stub whose new home carries the words in the draft is followed', () => {
        expect(
            followMoved(
                [['W1', 'moved → FRM-585:W19']],
                'the new words',
                lookup,
            ),
        ).toEqual({ rest: [], unchecked: [] });
    });

    test('a stub whose new words the draft dropped stays red, naming the new line', () => {
        expect(
            followMoved([['W1', 'moved → FRM-585:W19']], 'other words', lookup),
        ).toEqual({
            rest: [['W1', 'FRM-585:W19 the new words']],
            unchecked: [],
        });
    });

    test.each([
        ['an unreadable home', 'moved → FRM-9:W1'],
        ['a line the new home lacks', 'moved → FRM-585:W99'],
    ])('%s is not re-checked, never green or red', (_name, stub) => {
        const home = stub.slice(stub.indexOf('→') + 2).split(':')[0];
        expect(followMoved([['W1', stub]], 'x', lookup)).toEqual({
            rest: [],
            unchecked: [home],
        });
    });

    test('a stub that is itself a stub stops after one hop', () => {
        const chain = (home: string, id: string) =>
            home === 'FRM-585' && id === 'W19'
                ? 'moved → FRM-700:W1'
                : undefined;
        expect(
            followMoved([['W1', 'moved → FRM-585:W19']], 'x', chain).unchecked,
        ).toEqual(['FRM-585']);
    });

    test('a line that is not a stub stays as it was', () => {
        expect(followMoved([['W2', 'plain words']], 'x', lookup)).toEqual({
            rest: [['W2', 'plain words']],
            unchecked: [],
        });
    });
});

describe('the cli on a moved wish, with an x that answers by ticket', () => {
    const here = import.meta.dirname;
    const wish = (...lines: string[]) => `## wish\n\n${lines.join('\n')}\n`;
    const run = (
        id: string,
        tickets: Record<string, string>,
        draft: string,
        pocket: Record<string, string> = {},
        flags: string[] = [],
    ) => {
        const root = mkdtempSync(join(tmpdir(), 'wish-moved-'));
        try {
            mkdirSync(join(root, 'script'));
            for (const file of [
                'wish-cover.ts',
                'flyway-done.ts',
                'flyway-notes.ts',
                'pocket-check.ts',
                'prompt-groom.ts',
                'chat-lines.ts',
                'session-registry.ts',
            ])
                copyFileSync(join(here, file), join(root, 'script', file));
            mkdirSync(join(root, 'pocket', 'tasks'), { recursive: true });
            mkdirSync(join(root, 'pocket', 'archive', 'tasks'), {
                recursive: true,
            });
            for (const [name, text] of Object.entries(pocket))
                writeFileSync(join(root, 'pocket', 'tasks', name), text);
            mkdirSync(join(root, 'bin'));
            mkdirSync(join(root, 'tickets'));
            for (const [ticket, body] of Object.entries(tickets))
                writeFileSync(
                    join(root, 'tickets', `${ticket}.json`),
                    JSON.stringify({
                        data: { tickets: [{ description: body }] },
                    }),
                );
            writeFileSync(
                join(root, 'bin', 'x'),
                '#!/bin/sh\nf="$(dirname "$0")/../tickets/$3.json"\n[ -f "$f" ] && cat "$f" || exit 1\n',
                { mode: 0o755 },
            );
            writeFileSync(join(root, 'draft.md'), draft);
            return spawnSync(
                process.execPath,
                [
                    join(root, 'script', 'wish-cover.ts'),
                    id,
                    ...flags,
                    join(root, 'draft.md'),
                ],
                {
                    encoding: 'utf8',
                    env: {
                        ...process.env,
                        PATH: `${join(root, 'bin')}:${process.env.PATH}`,
                    },
                    timeout: 10_000,
                },
            );
        } finally {
            rmSync(root, { force: true, recursive: true });
        }
    };

    test('a stub is followed to its new home and the words are found there', () => {
        const done = run(
            'FRM-1',
            {
                'FRM-1': wish('* FRM-1:W1 moved → FRM-2:W5'),
                'FRM-2': wish('* FRM-2:W5 the new words'),
            },
            'FRM-1:W1 the new words',
        );
        expect(done.status).toBe(0);
    });

    test('a stub whose new words the draft lacks is red', () => {
        const done = run(
            'FRM-1',
            {
                'FRM-1': wish('* FRM-1:W1 moved → FRM-2:W5'),
                'FRM-2': wish('* FRM-2:W5 the new words'),
            },
            'FRM-1:W1 reworded',
        );
        expect(done.status).toBe(1);
        expect(done.stdout).toContain('text missing: FRM-2:W5 the new words');
    });

    test('a stub whose new home cannot be read is the third state, exit 3', () => {
        const done = run(
            'FRM-1',
            { 'FRM-1': wish('* FRM-1:W1 moved → FRM-2:W5') },
            'FRM-1:W1 anything',
        );
        expect(done.status).toBe(3);
        expect(done.stdout).toContain('moved, not re-checked: FRM-2');
    });

    test.each([
        ['a cited line reworded', 'PK-7:W1 reworded words'],
        ['no line cited', 'plain draft, no cite'],
    ])(
        'a pocket item closed whole as moved, %s, is the third state',
        (_name, draft) => {
            const done = run('PK-7', {}, draft, {
                'pk-7 - old.md':
                    'PK-7:W1 the old words\nclose: 22:08 PK-7:W1–W9 moved to FRM-616 (his tick)\n',
            });
            expect(done.status).toBe(3);
            expect(done.stdout).toContain('moved, not re-checked: FRM-616');
        },
    );

    test('a pocket item closed whole as moved that still checks green stays green', () => {
        const done = run('PK-7', {}, 'PK-7:W1 the old words', {
            'pk-7 - old.md':
                'PK-7:W1 the old words\nclose: 22:08 PK-7:W1–W9 moved to FRM-616 (his tick)\n',
        });
        expect(done.status).toBe(0);
    });

    test('a pocket item closed whole as moved is the third state, never a red', () => {
        const done = run('PK-7', {}, 'PK-7:W1 the old words', {
            'pk-7 - old.md':
                'PK-7:W1 the old words\nPK-7:W1 the old words again\nclose: 22:08 PK-7:W1–W9 moved to FRM-616 (his tick)\n',
        });
        expect(done.status).toBe(3);
        expect(done.stdout).toContain('moved, not re-checked: FRM-616');
    });
});

describe('the cli on a ticket whose wish block holds PK-prefixed lines', () => {
    const here = import.meta.dirname;
    const wish = (...lines: string[]) => `## wish\n\n${lines.join('\n')}\n`;
    const run = (
        body: string,
        draft: string,
        flags: string[] = [],
        pocket: Record<string, string> = {},
    ) => {
        const root = mkdtempSync(join(tmpdir(), 'wish-pk-'));
        try {
            mkdirSync(join(root, 'script'));
            for (const file of [
                'wish-cover.ts',
                'flyway-done.ts',
                'flyway-notes.ts',
                'pocket-check.ts',
                'prompt-groom.ts',
                'chat-lines.ts',
                'session-registry.ts',
            ])
                copyFileSync(join(here, file), join(root, 'script', file));
            mkdirSync(join(root, 'pocket', 'tasks'), { recursive: true });
            mkdirSync(join(root, 'pocket', 'archive', 'tasks'), {
                recursive: true,
            });
            for (const [name, text] of Object.entries(pocket))
                writeFileSync(join(root, 'pocket', 'tasks', name), text);
            mkdirSync(join(root, 'bin'));
            writeFileSync(
                join(root, 'ticket.json'),
                JSON.stringify({ data: { tickets: [{ description: body }] } }),
            );
            writeFileSync(
                join(root, 'bin', 'x'),
                '#!/bin/sh\ncat "$(dirname "$0")/../ticket.json"\n',
                { mode: 0o755 },
            );
            writeFileSync(join(root, 'draft.md'), draft);
            return spawnSync(
                process.execPath,
                [
                    join(root, 'script', 'wish-cover.ts'),
                    'FRM-7',
                    ...flags,
                    join(root, 'draft.md'),
                ],
                {
                    encoding: 'utf8',
                    env: {
                        ...process.env,
                        PATH: `${join(root, 'bin')}:${process.env.PATH}`,
                    },
                    timeout: 10_000,
                },
            );
        } finally {
            rmSync(root, { force: true, recursive: true });
        }
    };
    const block = wish(
        '* FRM-7:W1 its own words',
        '* PK-349:W1263 a folded pocket line',
    );

    test('--all counts both kinds and exits 0 when the draft cites both', () => {
        const done = run(
            block,
            'FRM-7:W1 its own words\nPK-349:W1263 a folded pocket line',
            ['--all'],
        );
        expect(done.stdout).toContain('every cited W-line');
        expect(done.status).toBe(0);
    });

    test('a block of PK-prefixed lines alone is read, not refused with exit 2', () => {
        const done = run(
            wish('* PK-349:W1263 a folded pocket line'),
            'PK-349:W1263 a folded pocket line',
            ['--all'],
        );
        expect(done.status).toBe(0);
    });

    test('--all names the uncited PK line by its own prefix, exit 1', () => {
        const done = run(block, 'FRM-7:W1 its own words', ['--all']);
        expect(done.status).toBe(1);
        expect(done.stdout).toContain('PK-349:W1263 uncited');
    });

    test('a PK line cited with other words is reworded, exit 1', () => {
        const done = run(block, 'FRM-7:W1 its own words\nPK-349:W1263 changed');
        expect(done.status).toBe(1);
        expect(done.stdout).toContain('PK-349:W1263 text missing');
    });

    // 20 Nov, FRM-618: its block holds PK-424:W1–W4 and PK-349 lines beside its own W1–W4, each keeping its prefix
    test('lines of two pocket homes numbered W1 are separate lines, never «numbered twice»', () => {
        const joined = wish(
            '* FRM-7:W1 its own words',
            '* PK-349:W1 folded from one item',
            '* PK-424:W1 folded from another',
        );
        const draft =
            'FRM-7:W1 its own words\nPK-349:W1 folded from one item\nPK-424:W1 folded from another';
        const done = run(joined, draft, ['--all']);
        expect(done.stdout).not.toContain('numbered twice');
        expect(done.status).toBe(0);
        const missed = run(
            joined,
            'FRM-7:W1 its own words\nPK-424:W1 folded from another',
            ['--all'],
        );
        expect(missed.status).toBe(1);
        expect(missed.stdout).toContain('PK-349:W1 uncited');
    });

    test("a line of another ticket quoted in the block is still not this block's", () => {
        const done = run(
            wish(
                '* FRM-7:W1 its own words',
                '* FRM-9:W5 someone else',
                '* FRM-567:W1 a quote',
            ),
            'FRM-7:W1 its own words',
            ['--all'],
        );
        expect(done.stdout).not.toContain('FRM-9');
        expect(done.status).toBe(0);
    });

    test("a pocket item standing in for an empty block keeps another home's quoted line a quote", () => {
        const done = run(
            wish('no numbered lines here'),
            'FRM-7:W1 its own words',
            ['--all'],
            {
                'pk-9 - item.md':
                    'ticket: FRM-7\n\n- W1 its own words\n- PK-55:W3 a quote of another item\n',
            },
        );
        expect(done.stdout).not.toContain('PK-55');
        expect(done.status).toBe(0);
    });

    test('a W number twice under one home is still numbered twice', () => {
        const done = run(
            wish('* FRM-7:W1 a', '* FRM-7:W1 b', '* PK-424:W1 c'),
            'FRM-7:W1 a',
        );
        expect(done.stdout).toContain('W1 numbered twice');
    });
});

describe('the cli on a pocket item whose notes moved to its archive', () => {
    const here = import.meta.dirname;
    const run = (draft: string) => {
        const root = mkdtempSync(join(tmpdir(), 'wish-archived-'));
        try {
            mkdirSync(join(root, 'script'));
            for (const file of [
                'wish-cover.ts',
                'flyway-done.ts',
                'flyway-notes.ts',
                'pocket-check.ts',
                'prompt-groom.ts',
                'chat-lines.ts',
                'session-registry.ts',
            ])
                copyFileSync(join(here, file), join(root, 'script', file));
            for (const dir of ['tasks', 'archive/tasks', 'archive/notes'])
                mkdirSync(join(root, 'pocket', dir), { recursive: true });
            writeFileSync(
                join(root, 'pocket', 'tasks', 'pk-1 - flyway.md'),
                'PK-1:W1 (2026-11-25 10:00, dima): live words\n',
            );
            writeFileSync(
                join(root, 'pocket', 'archive', 'notes', 'pk-1.md'),
                'PK-1:W2 (2026-11-20 10:00, dima): archived words\n',
            );
            writeFileSync(join(root, 'draft.md'), draft);
            return spawnSync(
                process.execPath,
                [
                    join(root, 'script', 'wish-cover.ts'),
                    'PK-1',
                    join(root, 'draft.md'),
                ],
                { encoding: 'utf8', timeout: 10_000 },
            );
        } finally {
            rmSync(root, { force: true, recursive: true });
        }
    };

    test('an archived W-line is found, and a draft that drops its words reds', () => {
        const red = run('PK-1:W2 other words');
        expect(red.stdout).toContain('PK-1:W2 text missing');
        expect(red.status).toBe(1);
    });

    test('a draft carrying the archived words is green', () => {
        expect(run('PK-1:W2 archived words').status).toBe(0);
    });
});
