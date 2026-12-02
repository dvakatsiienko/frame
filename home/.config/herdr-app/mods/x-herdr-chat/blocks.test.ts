import { describe, expect, test } from 'vitest';

import { splitBlocks } from './blocks.js';
import { paragraphText } from './triple-copy.js';

describe('a reply cut into blocks', () => {
    test('a closed fence is a code block holding exactly its text, no trailing newline', () => {
        const blocks = splitBlocks(
            'run this:\n\n```bash\nls -la\npwd\n```\n\ndone',
        );
        expect(blocks[1]).toEqual({
            isClosed: true,
            kind: 'code',
            lang: 'bash',
            text: 'ls -la\npwd',
        });
    });

    test('a fence still streaming is open, so no copy button draws', () => {
        const blocks = splitBlocks('run this:\n\n```bash\nls -la');
        expect(blocks[1]).toMatchObject({ isClosed: false, kind: 'code' });
    });

    test.each([
        'this thread',
        'this session',
        'This Thread',
        'terminal',
        'herdr terminal',
        'next session',
        'codie',
        'clio',
        'wing 1',
        'this thread later',
    ])('a fence under a «copy → %s» ribbon stays a copy block', (to) => {
        const blocks = splitBlocks(
            `📋 **copy → ${to}** 📋\n\n\`\`\`\nx lane push\n\`\`\`\n\n✂️ **end** ✂️`,
        );
        expect(blocks).toEqual([
            { isClosed: true, kind: 'code', lang: '', text: 'x lane push' },
        ]);
    });

    test('a ribbon with prose before its fence leaves the fence a code block', () => {
        const blocks = splitBlocks(
            '📋 **copy → codie** 📋\n\nsome words\n\n```\nhi\n```',
        );
        expect(blocks.at(-1)).toMatchObject({ kind: 'code', text: 'hi' });
    });
});

// FRM-723: a triple click lands in one text view and herdr tells no words for it, so each view must be one paragraph
describe('a reply’s prose cut per paragraph and list item', () => {
    const reply =
        'First paragraph,\nwrapped.\n\nSecond paragraph:\n- a bullet\n- another\n  - nested under it\n\n1. one\n2. two\n\n## a heading\nunder it';

    test('each paragraph and each list item is its own text view, nested items with theirs', () => {
        expect(splitBlocks(reply)).toEqual([
            { kind: 'text', text: 'First paragraph,\nwrapped.' },
            { gap: 'paragraph', kind: 'text', text: 'Second paragraph:' },
            { gap: 'paragraph', kind: 'text', text: '- a bullet' },
            {
                gap: 'item',
                kind: 'text',
                text: '- another\n  - nested under it',
            },
            { gap: 'paragraph', kind: 'text', text: '1. one' },
            { gap: 'item', kind: 'text', text: '2. two' },
            { gap: 'paragraph', kind: 'text', text: '## a heading\nunder it' },
        ]);
    });

    test.each([
        [
            'an item’s indented second paragraph stays with it',
            '- a\n\n  more of a',
            ['- a\n\n  more of a'],
        ],
        [
            'a nested list after a blank line stays with its item',
            '- a\n\n  - nested',
            ['- a\n\n  - nested'],
        ],
        [
            'a number that cannot start a list stays in its paragraph',
            'the total came to\n2026. Then we left',
            ['the total came to\n2026. Then we left'],
        ],
        [
            'a lazily numbered list numbers on as one view did',
            '1. a\n1. b\n1. c',
            ['1. a', '2. b', '3. c'],
        ],
        [
            'a numbered list reaching 10 stays one view, its marker column shared',
            `intro\n${[...Array(10).keys()].map((i) => `1. item ${i}`).join('\n')}`,
            [
                'intro',
                [...Array(10).keys()]
                    .map((i) => `${i + 1}. item ${i}`)
                    .join('\n'),
            ],
        ],
        [
            'a loose lazy list numbers on across its blank lines',
            '1. a\n\n1. b\n\n1. c',
            ['1. a', '2. b', '3. c'],
        ],
        [
            'prose between two lists starts the second from its own number',
            '1. a\n\nthen\n\n1. b',
            ['1. a', 'then', '1. b'],
        ],
        [
            'another delimiter starts a new list from its own number',
            '1. a\n1) b',
            ['1. a', '1) b'],
        ],
        [
            'a list reaching 10 stays one view when another delimiter follows it',
            `${[...Array(10).keys()].map((i) => `${i + 1}. item`).join('\n')}\n1) next`,
            [
                [...Array(10).keys()].map((i) => `${i + 1}. item`).join('\n'),
                '1) next',
            ],
        ],
        [
            'a numbered list of nine stays cut, its markers one digit wide',
            [...Array(9).keys()].map((i) => `${i + 1}. item`).join('\n'),
            [...Array(9).keys()].map((i) => `${i + 1}. item`),
        ],
        [
            'prose holding a reference definition stays one view',
            'see [docs][1]\n\n[1]: https://x.dev',
            ['see [docs][1]\n\n[1]: https://x.dev'],
        ],
    ])('%s', (_what, reply, texts) => {
        expect(splitBlocks(reply).map((b) => b.text)).toEqual(texts);
    });

    test('a triple on a numbered list reaching 10, kept one view, copies no paragraph', () => {
        const list = [...Array(10).keys()]
            .map((i) => `${i + 1}. item`)
            .join('\n');
        const [view] = splitBlocks(`${list}\n1) next`);
        expect(paragraphText(view?.text ?? '')).toBeNull();
    });

    test('a triple on any paragraph or plain list item copies its words', () => {
        expect(splitBlocks(reply).map((b) => paragraphText(b.text))).toEqual([
            'First paragraph, wrapped.',
            'Second paragraph:',
            'a bullet',
            null,
            'one',
            'two',
            null,
        ]);
    });
});
