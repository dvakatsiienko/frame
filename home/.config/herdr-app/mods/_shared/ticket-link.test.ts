import { describe, expect, test } from 'vitest';

import { linkOf, ticketUrl } from './ticket-link.js';

describe('an ask’s link, as the card draws it', () => {
    test.each([
        ['https://github.com/a/b/pull/9', { kind: 'web', label: 'github.com' }],
        [
            '/Users/dima/.local/state/looks/FRM-638/look.md',
            { kind: 'file', label: 'look.md' },
        ],
        ['/Users/dima/look card.md', { kind: 'file', label: 'look card.md' }],
        ['obsidian://open?vault=x&file=y', { kind: 'web', label: 'obsidian' }],
        ['~/notes/a.md', { kind: 'file', label: 'a.md' }],
        ['file:///tmp/a.md', { kind: 'file', label: 'a.md' }],
    ])('%s', (link, shown) => {
        expect(linkOf(link)).toEqual(shown);
    });

    test.each([
        '',
        '   ',
        'just words',
        null,
        'shortcuts://run-shortcut?name=x',
        'obsidian://advanced-uri?commandid=x',
    ])('«%s» draws no link', (link) => {
        expect(linkOf(link)).toBeNull();
    });
});

describe('the glide card names its running ticket (FRM-649:W39)', () => {
    test('a ticket id opens its linear page; anything else draws no link', () => {
        expect(ticketUrl('FRM-555')).toBe(
            'https://linear.app/x-com/issue/FRM-555',
        );
        for (const odd of [
            undefined,
            null,
            '',
            'frm-555',
            'FRM-555 x',
            'FRM-',
            42,
        ])
            expect(ticketUrl(odd)).toBeNull();
    });
});
