import { describe, expect, test } from 'vitest';

import { orbitHeader } from './deck-parts.js';

// FRM-618 slice D rider 4c (his o1, 18:13): orbit's header always shows, so nothing below it moves when the last ask goes
describe("orbit's header", () => {
    test('counts the asks', () => {
        expect(orbitHeader(1)).toBe('🪐 orbit: 1 ask');
        expect(orbitHeader(3)).toBe('🪐 orbit: 3 asks');
    });

    test('at zero is the bare name, a calm line under it says there are none', () => {
        expect(orbitHeader(0)).toBe('🪐 orbit');
    });
});
