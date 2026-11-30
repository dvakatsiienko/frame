import { expect, test } from 'vitest';

import { tripleVerdict } from './probe-triple-report.ts';

const press = (at: number, clicks: number) => ({ at, clicks, what: 'press' });
const report = (at: number, words: string | null) => ({
    at,
    what: 'report',
    words,
});

test.each([
    [
        'words told after the triple click',
        [press(1, 1), press(2, 2), press(3, 3), report(14, 'Second paragraph')],
        'reports',
    ],
    [
        'no report after the triple click',
        [press(1, 1), press(2, 2), press(3, 3)],
        'silent',
    ],
    ['only an empty report after it', [press(3, 3), report(9, null)], 'silent'],
    [
        'only a double click’s word told after it',
        [press(1, 1), press(2, 2), press(3, 3), report(4, 'triple')],
        'silent',
    ],
    [
        'words told before it only',
        [press(1, 2), report(2, 'double'), press(3, 3)],
        'silent',
    ],
    ['no triple click at all', [press(1, 1), report(2, 'x')], 'invalid'],
])('a probe log with %s reads %s', (_what, lines, verdict) => {
    expect(tripleVerdict(lines)).toBe(verdict);
});
