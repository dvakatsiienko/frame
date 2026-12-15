import { describe, expect, test } from 'vitest';

import {
    askText,
    attachmentsOf,
    cardFiles,
    pressPicture,
    viewerOf,
} from './pictures.js';

const WHERE = { cwd: null, home: '/Users/dima', inRepo: () => null };
const HOME = WHERE.home;
const ask = (text: string, link: string | null = null) => ({ link, text });

describe("an ask's files: its link first, then the paths its text names (FRM-676)", () => {
    test('a png link and a jpg in the text are two pictures in that order, a pdf is a file', () => {
        expect(
            attachmentsOf(
                ask(
                    'compare with /tmp/b.jpg, notes in /tmp/c.pdf',
                    '/tmp/a.png',
                ),
                WHERE,
            ),
        ).toEqual([
            {
                isLink: true,
                isPicture: true,
                isSpan: false,
                name: 'a.png',
                path: '/tmp/a.png',
            },
            {
                isLink: false,
                isPicture: true,
                isSpan: false,
                name: 'b.jpg',
                path: '/tmp/b.jpg',
            },
            {
                isLink: false,
                isPicture: false,
                isSpan: false,
                name: 'c.pdf',
                path: '/tmp/c.pdf',
            },
        ]);
    });

    test('a ~ link opens under his home, and the text naming it again adds nothing', () => {
        expect(
            attachmentsOf(ask('the shot ~/s/a.png', '~/s/a.png'), WHERE),
        ).toEqual([
            {
                isLink: true,
                isPicture: true,
                isSpan: false,
                name: 'a.png',
                path: '/Users/dima/s/a.png',
            },
        ]);
    });

    test('a web link is no file, and an ask with no path has none', () => {
        expect(
            attachmentsOf(ask('see it', 'https://x.dev/a.png'), WHERE),
        ).toEqual([]);
        expect(attachmentsOf(ask('pick one'), WHERE)).toEqual([]);
    });

    test('jpeg, gif and webp are pictures too, any case', () => {
        expect(
            attachmentsOf(ask('/tmp/a.JPEG /tmp/b.gif /tmp/c.webp'), WHERE).map(
                (a) => a.isPicture,
            ),
        ).toEqual([true, true, true]);
    });
});

describe('what the card draws for each file', () => {
    const files = attachmentsOf(
        ask('/tmp/b.jpg and /tmp/c.pdf and /tmp/gone.md', '/tmp/a.png'),
        WHERE,
    );

    test('a found picture previews from its cut thumb, a found file is a pill, a missing one says so', () => {
        const found = new Map<string, unknown>([
            [
                '/tmp/a.png',
                { rel: 'data/p/a.png', thumb: 'data/p/thumb-a.png' },
            ],
            [
                '/tmp/b.jpg',
                { rel: 'data/p/b.png', thumb: 'data/p/thumb-b.png' },
            ],
            ['/tmp/c.pdf', true],
            ['/tmp/gone.md', false],
        ]);
        expect(cardFiles(files, found)).toEqual([
            {
                isLink: true,
                kind: 'picture',
                name: 'a.png',
                path: '/tmp/a.png',
                rel: 'data/p/thumb-a.png',
            },
            {
                isLink: false,
                kind: 'picture',
                name: 'b.jpg',
                path: '/tmp/b.jpg',
                rel: 'data/p/thumb-b.png',
            },
            { isLink: false, kind: 'file', name: 'c.pdf', path: '/tmp/c.pdf' },
            {
                isLink: false,
                kind: 'missing',
                name: 'gone.md',
                path: '/tmp/gone.md',
            },
        ]);
    });

    test('a link that names a missing file is «not found», never an error', () => {
        expect(
            cardFiles(
                attachmentsOf(ask('look', '/tmp/nope.png'), WHERE),
                new Map([['/tmp/nope.png', false]]),
            ),
        ).toEqual([
            {
                isLink: true,
                kind: 'missing',
                name: 'nope.png',
                path: '/tmp/nope.png',
            },
        ]);
    });

    test('a file not looked at yet draws as reading', () => {
        expect(cardFiles(files.slice(0, 1), new Map())).toEqual([
            {
                isLink: true,
                kind: 'reading',
                name: 'a.png',
                path: '/tmp/a.png',
            },
        ]);
    });
});

describe("a click opens the viewer on that picture, ← → through the ask's others", () => {
    const shown = cardFiles(
        attachmentsOf(ask('/tmp/c.pdf /tmp/b.jpg', '/tmp/a.png'), WHERE),
        new Map<string, unknown>([
            ['/tmp/a.png', { rel: 'r/a', thumb: 'r/a' }],
            ['/tmp/b.jpg', { rel: 'r/b', thumb: 'r/b' }],
            ['/tmp/c.pdf', true],
        ]),
    );

    test('the files are the pictures alone, at the one clicked', () => {
        expect(viewerOf(shown, '/tmp/b.jpg', false)).toEqual({
            at: 1,
            files: ['/tmp/a.png', '/tmp/b.jpg'],
            isDesktop: false,
        });
    });

    test('⌘ held asks for his desktop app', () => {
        expect(viewerOf(shown, '/tmp/a.png', true)).toEqual({
            at: 0,
            files: ['/tmp/a.png', '/tmp/b.jpg'],
            isDesktop: true,
        });
    });
});

describe("a preview's press brings the chat into view, then asks its viewer", () => {
    const shown = cardFiles(
        attachmentsOf(ask('/tmp/b.jpg', '/tmp/a.png'), WHERE),
        new Map<string, unknown>([
            ['/tmp/a.png', { rel: 'r/a', thumb: 'r/a' }],
            ['/tmp/b.jpg', { rel: 'r/b', thumb: 'r/b' }],
        ]),
    );

    test('a click selects the chat, then writes the ask with its time', () => {
        const calls: unknown[] = [];
        pressPicture(shown, '/tmp/b.jpg', false, 42, {
            askView: (v) => calls.push(['ask', v]),
            selectChat: () => calls.push(['select']),
        });
        expect(calls).toEqual([
            ['select'],
            [
                'ask',
                {
                    at: 1,
                    files: ['/tmp/a.png', '/tmp/b.jpg'],
                    isDesktop: false,
                    time: 42,
                },
            ],
        ]);
    });

    test('⌘-click asks for the desktop app through the same door', () => {
        let asked: unknown = null;
        pressPicture(shown, '/tmp/a.png', true, 7, {
            askView: (v) => {
                asked = v;
            },
            selectChat: () => {},
        });
        expect(asked).toMatchObject({ at: 0, isDesktop: true });
    });
});

describe("a path in an ask's text reads as its file name, its button under the text", () => {
    test('a ~ path and a full path shrink to their names', () => {
        expect(
            askText(
                'look: previews ~/.local/state/looks/a.png and /tmp/notes/b.md now',
                HOME,
            ),
        ).toBe('look: previews a.png and b.md now');
    });

    test('a quoted path with spaces shrinks too', () => {
        expect(askText('open "/tmp/Clean Shot.png" now', HOME)).toBe(
            'open "Clean Shot.png" now',
        );
    });

    test('text with no path stays as written', () => {
        expect(askText('pick a) or b)?', HOME)).toBe('pick a) or b)?');
    });
});
