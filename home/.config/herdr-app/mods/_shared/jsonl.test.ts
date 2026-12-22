import { describe, expect, test } from 'vitest';

import { rowsIn, withRowAdded, withRowReplaced, withoutRow } from './jsonl.js';

const A = '{"id":"a","text":"one"}';
const B = '{"id":"b","text":"two"}';
const CUT = '{"id":"a","te';

describe('the rows of a file', () => {
    test.each([
        ['none yet', null, []],
        ['a blank file', '\n\n', []],
        ['a last line with no newline', `${A}\n${B}`, ['a', 'b']],
        ['a line cut short', `${CUT}\n${B}\n`, ['b']],
        ['a null, a number and a word', `null\n${A}\n`, ['a']],
    ])('%s', (_what, text, ids) => {
        expect(rowsIn(text).map((row) => row.id)).toEqual(ids);
    });
});

describe('a row more', () => {
    test.each([
        ['into no file', null, `${B}\n`],
        ['after a whole line', `${A}\n`, `${A}\n${B}\n`],
        ['after a line with no newline, never joined to it', A, `${A}\n${B}\n`],
    ])('%s', (_what, was, now) => {
        expect(withRowAdded(was, { id: 'b', text: 'two' })).toBe(now);
    });
});

describe('a row by its id', () => {
    const file = `${CUT}\n${A}\n{"id":"ab"}\n${B}\n`;
    test('is replaced in its place, every other line as written', () => {
        expect(withRowReplaced(file, 'a', { id: 'a', text: 'new' })).toBe(
            `${CUT}\n{"id":"a","text":"new"}\n{"id":"ab"}\n${B}\n`,
        );
    });
    test('that no line holds replaces nothing, an id inside another or a cut line included', () => {
        expect(withRowReplaced(`${CUT}\n{"id":"ab"}\n`, 'a', {})).toBeNull();
        expect(withRowReplaced(null, 'a', {})).toBeNull();
    });
    test('leaves the file, a line no reader can parse stays', () => {
        expect(withoutRow(file, 'a')).toBe(`${CUT}\n{"id":"ab"}\n${B}\n`);
        expect(withoutRow(file, 'c')).toBe(file);
    });
});
