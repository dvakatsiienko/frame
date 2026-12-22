import { describe, expect, test, vi } from 'vitest';

vi.mock('herdr', () => ({}));

import { hasLandedSince } from './send-landed.js';

// the rows as cc 2.1.346 wrote them, the picture's bytes cut
const picture = (n: number) => ({
    message: {
        content: [
            { text: `[Image #${n}]`, type: 'text' },
            { source: { type: 'base64' }, type: 'image' },
        ],
        role: 'user',
    },
    type: 'user',
});
const sources = (...paths: string[]) => ({
    isMeta: true,
    message: {
        content: paths.map((path) => ({
            text: `[Image: source: ${path}]`,
            type: 'text',
        })),
        role: 'user',
    },
    type: 'user',
});
const prompt = (content: string) => ({
    message: { content, role: 'user' },
    type: 'user',
});

describe('a message of files alone', () => {
    test.each<[string, string, object[], true | null]>([
        [
            'its picture is named',
            '/s/a.png',
            [picture(1), sources('/s/a.png')],
            true,
        ],
        [
            'a path with spaces is named',
            '/s/Shot\\ 1\\ at\\ 2.jpg',
            [picture(1), sources('/s/Shot 1 at 2.jpg')],
            true,
        ],
        [
            'both of two are named',
            '/s/a.png\n/s/b.png',
            [picture(1), sources('/s/a.png', '/s/b.png')],
            true,
        ],
        [
            'a plain file stands as its path',
            '/s/a.txt',
            [prompt('/s/a.txt')],
            true,
        ],
        [
            'one of two is missing',
            '/s/a.png\n/s/b.png',
            [sources('/s/a.png')],
            null,
        ],
        [
            'another picture went',
            '/s/a.png',
            [picture(1), sources('/s/b.png')],
            null,
        ],
        ['only its token stands', '/s/a.png', [picture(1)], null],
        ['nothing was written', '/s/a.png', [], null],
    ])('%s', (_what, message, rows, landed) => {
        const lines = [...rows.map((r) => JSON.stringify(r)), '{"type":'];
        expect(hasLandedSince(lines, message)).toBe(landed);
    });
});

test('words are matched as before, a file beside them left out', () => {
    const lines = [JSON.stringify(prompt('look\n/s/a.png'))];
    expect(hasLandedSince(lines, 'look\n/s/a.png')).toBe(true);
    expect(hasLandedSince(lines, 'look again')).toBe(false);
});
