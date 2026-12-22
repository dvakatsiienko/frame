import { describe, expect, test } from 'vitest';

import { wordsAfter } from './words-after.js';

describe('the words that left a box go, and only those', () => {
    test.each([
        ['ok', 'ok', ''],
        ['ok', 'ok and then', 'and then'],
        ['ok', 'ok\n\nmore', 'more'],
        ['ship it', 'ship it, and tests', ', and tests'],
        ['ship it', 'ship it.', '.'],
        ['open main.js', 'open main.js now', 'now'],
        ['го', 'го далі', 'далі'],
    ])('«%s» left «%s»: «%s» stays', (said, text, left) => {
        expect(wordsAfter(text, said)).toBe(left);
    });

    // his next key made another word of the last one: nothing is cut
    test.each([
        ['ok', 'okay then'],
        ['i don', "i don't want it"],
        ['wait 3', 'wait 3.5 s'],
        ['at 10', 'at 10:30'],
        ['open main', 'open main.js'],
        ['re', 're-do it'],
        ['use x', 'use x_y'],
        ['see /a/b', 'see /a/b/c'],
        ['cafe', 'cafe\u0301 now'],
        ['го', 'горить'],
        ['ok', 'not ok'],
    ])('«%s» is not what «%s» starts with', (said, text) => {
        expect(wordsAfter(text, said)).toBe(null);
    });
});
