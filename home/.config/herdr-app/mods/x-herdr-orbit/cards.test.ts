import { describe, expect, test } from 'vitest';

import { cardText } from './orbit.js';

// FRM-620 slice 3b (W21–W28): a look card reads as a look at a glance, 👀 first, a 🧪 card with 🧪, never «pinned»
describe('a card opens with its kind', () => {
    test.each([
        ['look', 'look: the dock', '👀 look: the dock'],
        ['test', '  test: the quill', '🧪 test: the quill'],
        // crow 15:24 (FRM-673 rider): an emoji a thread led with is skipped
        ['test', '🧪 test: the quill', '🧪 test: the quill'],
        ['look', '👀 look: the tints', '👀 look: the tints'],
    ] as const)('a %s card, «%s»', (kind, text, drawn) => {
        expect(cardText({ kind, text })).toBe(drawn);
    });

    test('a plain ask keeps its text, whatever word it opens with', () => {
        const plain = ['push FRM-1', 'trying the dock', 'look at it'];
        expect(plain.map((text) => cardText({ kind: null, text }))).toEqual(
            plain,
        );
    });
});
