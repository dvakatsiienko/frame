import {
    blend,
    differenceCiede2000,
    formatHex,
    parse,
    wcagContrast,
} from 'culori';
import { describe, expect, test } from 'vitest';

import { markColor } from './note-marks.js';

// his two themes' own values, from `~/.config/herdr-app/themes/itrout-light.json` and `egg-basket.json`, 10 Dec
const THEMES = [
    [
        'itrout-light',
        {
            accent: '#ff8a00',
            ansi1: '#c0392f',
            ansi2: '#22803c',
            ansi4: '#2563eb',
            blocked: '#ff8a00',
            raised: '#ffffff',
            working: '#2fa8e0',
        },
        1.6,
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
            expect(Math.min(...pairs)).toBeGreaterThanOrEqual(12);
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
