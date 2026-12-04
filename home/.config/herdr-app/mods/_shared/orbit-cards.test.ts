import { describe, expect, test } from 'vitest';

import { CARD_DEFAULTS, cardLooks, isOneEmoji } from './orbit-cards.js';

// FRM-654 B: a card's emoji row takes one emoji, a joined, skin-toned or flag one included
describe('one emoji', () => {
    test('a joined, gendered, selector, skin-toned or flag emoji is one', () => {
        expect(
            ['🐦‍🔥', '🧞‍♂️', '❤️', '👍🏽', '🇺🇦', '🔍'].filter(isOneEmoji),
        ).toHaveLength(6);
    });

    test('letters, two emoji or nothing are not one', () => {
        expect(
            ['abc', 'a', '👀👀', '', ' 👀', '👀a'].filter(isOneEmoji),
        ).toEqual([]);
    });
});

describe('the cards he set', () => {
    test('an empty or unreadable file draws today’s cards', () => {
        expect([cardLooks(null), cardLooks({})]).toEqual([
            CARD_DEFAULTS,
            CARD_DEFAULTS,
        ]);
    });

    test('a row that does not fit is its kind’s default, the others stay his', () => {
        expect(
            cardLooks({
                'orbit.look.color': 'ansi9',
                'orbit.test.color': 'ansi4',
                'stash.orbit.look.emoji': 'abc',
                'stash.orbit.test.emoji': '🐦‍🔥',
            }),
        ).toEqual({
            look: CARD_DEFAULTS.look,
            test: { color: 'ansi4', emoji: '🐦‍🔥' },
        });
    });
});
