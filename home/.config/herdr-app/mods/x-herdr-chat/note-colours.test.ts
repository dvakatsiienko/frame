import {
    blend,
    differenceCiede2000,
    formatHex,
    parse,
    wcagContrast,
} from 'culori';
import { describe, expect, test } from 'vitest';

import { markColor } from './note-marks.js';

// his themes' own values, from `~/.config/herdr-app/themes/itrout-light.json`, `itrout-dark.json` (11 Dec, T7's marks)
// and `egg-basket.json` (10 Dec, no marks of its own)
const THEMES = [
    [
        'itrout-light',
        {
            accent: '#1b2024',
            ansi1: '#c0392f',
            ansi2: '#22803c',
            ansi4: '#2563eb',
            mark_parked: '#fbe38a',
            mark_taken: '#cfe8d5',
            mark_waits: '#e4e5f9',
            raised: '#ffffff',
        },
        4.5,
    ],
    [
        'itrout-dark',
        {
            accent: '#e8eaec',
            ansi1: '#c0392f',
            ansi2: '#22803c',
            ansi4: '#2563eb',
            mark_parked: '#4a3f12',
            mark_taken: '#1f3a2a',
            mark_waits: '#2c2e55',
            raised: '#2a3036',
        },
        4.5,
    ],
    [
        'egg-basket',
        {
            accent: '#3b82f6',
            ansi1: '#dc8c95',
            ansi2: '#a6bd91',
            ansi4: '#96b2d7',
            raised: '#202225',
        },
        2.5,
    ],
] as const;
const apart = differenceCiede2000();

// FRM-723:W19 W20
describe.each(THEMES)(
    'an annotation on a reply in %s',
    (_name, t, readable) => {
        const marks = (['parked', 'ready', 'joined'] as const).map((tone) =>
            formatHex(blend([t.raised, markColor(tone, t as never)])),
        );

        test('its three states and the bare bubble are told apart', () => {
            const all = [...marks, t.raised];
            const pairs = all.flatMap((a, i) =>
                all.slice(i + 1).map((b) => apart(a, b)),
            );
            // T7's palest mark, the waiting blue, stands 10.2 from the white bubble: plainly seen, a 2.3 is the eye's
            // first notice
            expect(Math.min(...pairs)).toBeGreaterThanOrEqual(10);
        });

        test('no state is painted in the accent, a link’s own colour', () => {
            const hues = (['parked', 'ready', 'joined'] as const).map((tone) =>
                formatHex({ ...parse(markColor(tone, t as never)), alpha: 1 }),
            );
            expect(hues).not.toContain(t.accent);
        });

        test('the words over each mark stay readable', () => {
            const worst = Math.min(
                ...marks.map((m) => wcagContrast(t.accent, m)),
            );
            expect(worst).toBeGreaterThanOrEqual(readable);
        });
    },
);
